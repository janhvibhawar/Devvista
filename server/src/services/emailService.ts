import net from "node:net";
import tls from "node:tls";

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export interface EmailSendResult {
  configured: boolean;
  sent: boolean;
}

export const getSmtpConfig = (): SmtpConfig | null => {
  const host = process.env.SMTP_HOST?.trim() || "";
  const user = process.env.SMTP_USER?.trim() || "";
  const pass = process.env.SMTP_PASS?.trim() || "";

  if (!host || !user || !pass) {
    return null;
  }

  const parsedPort = Number.parseInt(process.env.SMTP_PORT?.trim() || "", 10);
  const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 587;
  const secureEnv = process.env.SMTP_SECURE?.trim().toLowerCase();
  const secure = secureEnv === "true" || (secureEnv !== "false" && port === 465);
  const from = process.env.SMTP_FROM?.trim() || user;

  return { host, port, secure, user, pass, from };
};

export const isSmtpConfigured = (): boolean => getSmtpConfig() !== null;

const sanitizeHeader = (value: string): string =>
  value.replace(/[\r\n]+/g, " ").trim();

const dotStuff = (body: string): string =>
  body
    .replace(/\r?\n/g, "\r\n")
    .split("\r\n")
    .map((line) => (line.startsWith(".") ? `.${line}` : line))
    .join("\r\n");

type SmtpSocket = net.Socket | tls.TLSSocket;

class SmtpSession {
  private socket: SmtpSocket;
  private buffer = "";
  private pendingLines: string[] = [];
  private waiter: {
    resolve: (value: { code: number; message: string }) => void;
    reject: (err: Error) => void;
  } | null = null;
  private closed = false;

  constructor(socket: SmtpSocket) {
    this.socket = socket;
    this.bindSocket(socket);
  }

  private bindSocket(socket: SmtpSocket): void {
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => this.handleData(chunk));
    socket.on("error", (err: Error) => this.failWaiter(err));
    socket.on("close", () => {
      this.closed = true;
      this.failWaiter(new Error("SMTP connection closed unexpectedly"));
    });
  }

  replaceSocket(nextSocket: tls.TLSSocket): void {
    this.socket.removeAllListeners("data");
    this.socket.removeAllListeners("error");
    this.socket.removeAllListeners("close");
    this.socket = nextSocket;
    this.buffer = "";
    this.pendingLines = [];
    this.bindSocket(nextSocket);
  }

  private failWaiter(err: Error): void {
    if (!this.waiter) return;
    const { reject } = this.waiter;
    this.waiter = null;
    reject(err);
  }

  private handleData(chunk: string): void {
    this.buffer += chunk;
    const lines = this.buffer.split("\r\n");
    this.buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (!line) continue;
      this.pendingLines.push(line);
      // Final line of an SMTP response has a space after the 3-digit status code
      const match = line.match(/^(\d{3}) (.*)$/);
      if (match && this.waiter) {
        const code = Number.parseInt(match[1] ?? "0", 10);
        const message = this.pendingLines.join("\n");
        this.pendingLines = [];
        const { resolve } = this.waiter;
        this.waiter = null;
        resolve({ code, message });
      }
    }
  }

  readResponse(timeoutMs = 15000): Promise<{ code: number; message: string }> {
    if (this.closed) {
      return Promise.reject(new Error("SMTP socket is closed"));
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.waiter) {
          this.waiter = null;
          reject(new Error("SMTP response timed out"));
        }
      }, timeoutMs);

      this.waiter = {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      };
    });
  }

  async command(
    line: string,
    expectedCodes: number[]
  ): Promise<{ code: number; message: string }> {
    const responsePromise = this.readResponse();
    this.socket.write(`${line}\r\n`);
    const res = await responsePromise;
    if (!expectedCodes.includes(res.code)) {
      throw new Error(`SMTP error (${res.code}): ${res.message}`);
    }
    return res;
  }

  getSocket(): SmtpSocket {
    return this.socket;
  }

  close(): void {
    if (!this.closed) {
      this.closed = true;
      this.socket.end();
      this.socket.destroy();
    }
  }
}

const openConnection = (config: SmtpConfig): Promise<SmtpSocket> =>
  new Promise((resolve, reject) => {
    const socket = config.secure
      ? tls.connect({
          host: config.host,
          port: config.port,
          servername: config.host,
        })
      : net.connect({
          host: config.host,
          port: config.port,
        });

    const onError = (err: Error) => {
      socket.destroy();
      reject(err);
    };

    socket.once("error", onError);
    socket.once(config.secure ? "secureConnect" : "connect", () => {
      socket.removeListener("error", onError);
      resolve(socket);
    });
  });

const upgradeStartTls = (
  plainSocket: net.Socket,
  host: string
): Promise<tls.TLSSocket> =>
  new Promise((resolve, reject) => {
    const tlsSocket = tls.connect({
      socket: plainSocket,
      servername: host,
    });
    const onError = (err: Error) => {
      tlsSocket.destroy();
      reject(err);
    };
    tlsSocket.once("error", onError);
    tlsSocket.once("secureConnect", () => {
      tlsSocket.removeListener("error", onError);
      resolve(tlsSocket);
    });
  });

const sendSmtpMail = async (
  config: SmtpConfig,
  to: string,
  subject: string,
  textBody: string
): Promise<void> => {
  const socket = await openConnection(config);
  const session = new SmtpSession(socket);

  try {
    const greeting = await session.readResponse();
    if (greeting.code !== 220) {
      throw new Error(`SMTP greeting failed (${greeting.code}): ${greeting.message}`);
    }

    await session.command("EHLO devvista.local", [250]);

    if (!config.secure) {
      await session.command("STARTTLS", [220]);
      const upgraded = await upgradeStartTls(
        session.getSocket() as net.Socket,
        config.host
      );
      session.replaceSocket(upgraded);
      await session.command("EHLO devvista.local", [250]);
    }

    await session.command("AUTH LOGIN", [334]);
    await session.command(Buffer.from(config.user, "utf8").toString("base64"), [334]);
    await session.command(Buffer.from(config.pass, "utf8").toString("base64"), [235]);

    const cleanFrom = sanitizeHeader(config.from);
    const cleanTo = sanitizeHeader(to);
    const cleanSubject = sanitizeHeader(subject);

    await session.command(`MAIL FROM:<${cleanFrom}>`, [250]);
    await session.command(`RCPT TO:<${cleanTo}>`, [250, 251]);
    await session.command("DATA", [354]);

    const message = [
      `From: DevVista <${cleanFrom}>`,
      `To: <${cleanTo}>`,
      `Subject: ${cleanSubject}`,
      `Date: ${new Date().toUTCString()}`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "",
      dotStuff(textBody),
      ".",
    ].join("\r\n");

    await session.command(message, [250]);
    await session.command("QUIT", [221]).catch(() => {});
  } finally {
    session.close();
  }
};

export const sendPasswordResetEmail = async (
  to: string,
  resetUrl: string
): Promise<EmailSendResult> => {
  const config = getSmtpConfig();
  if (!config) {
    return { configured: false, sent: false };
  }

  const body = [
    "Hello,",
    "",
    "We received a request to reset your DevVista password.",
    "Use the link below within 15 minutes to set a new password:",
    "",
    resetUrl,
    "",
    "If you did not request this, you can safely ignore this email.",
    "",
    "— DevVista",
  ].join("\n");

  await sendSmtpMail(config, to, "Reset your DevVista password", body);
  return { configured: true, sent: true };
};
