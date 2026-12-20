import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

const getEncryptionKey = (): Buffer => {
  const key = process.env.GITHUB_TOKEN_ENCRYPTION_KEY;

  if (!key || !/^[0-9a-fA-F]{64}$/.test(key)) {
    throw new Error(
      "Invalid GitHub token encryption key. It must be 64 hexadecimal characters."
    );
  }

  return Buffer.from(key, "hex");
};

// Encrypt GitHub access token
export const encryptToken = (token: string): string => {
  const key = getEncryptionKey();
  const iv = randomBytes(12);

  const cipher = createCipheriv("aes-256-gcm", key, iv);

  let encrypted = cipher.update(token, "utf8", "hex");
  encrypted += cipher.final("hex");

  const authTag = cipher.getAuthTag().toString("hex");

  return `${iv.toString("hex")}:${authTag}:${encrypted}`;
};

// Decrypt GitHub access token when needed
export const decryptToken = (encryptedToken: string): string => {
  const [ivHex, authTagHex, encrypted] = encryptedToken.split(":");

  if (!ivHex || !authTagHex || !encrypted) {
    throw new Error("Invalid encrypted token format");
  }

  const key = getEncryptionKey();

  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivHex, "hex")
  );

  decipher.setAuthTag(Buffer.from(authTagHex, "hex"));

  let decrypted = decipher.update(encrypted, "hex", "utf8");
  decrypted += decipher.final("utf8");

  return decrypted;
};