import type { CookieOptions, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { createHash, randomBytes } from "node:crypto";

export interface JwtUserPayload {
  userId?: string;
  id?: string;
  _id?: string;
}

export const extractUserIdFromJwt = (token: string): string | null => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET is not configured");
  }

  try {
    const decoded = jwt.verify(token, secret) as JwtUserPayload | string;
    if (typeof decoded === "string") return null;
    return decoded.userId || decoded.id || decoded._id || null;
  } catch {
    return null;
  }
};

export const resolveBrowserOrHeaderUserId = (req: Request): string | null => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return extractUserIdFromJwt(token);
  }

  const queryToken =
    typeof req.query.token === "string" ? req.query.token.trim() : "";
  if (queryToken) {
    return extractUserIdFromJwt(queryToken);
  }

  return null;
};

export const getAuthenticatedUserId = (req: Request): string | null => {
  const anyReq = req as Request & {
    userId?: string;
    user?: { userId?: string; id?: string; _id?: string };
  };
  return (
    anyReq.userId ||
    anyReq.user?.userId ||
    anyReq.user?.id ||
    anyReq.user?._id ||
    null
  );
};

export const getOAuthCookieOptions = (maxAgeMs = 10 * 60 * 1000): CookieOptions => ({
  signed: true,
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: maxAgeMs,
});

export const clearOAuthStateCookie = (res: Response, cookieName: string): void => {
  const opts = getOAuthCookieOptions();
  delete opts.maxAge;
  res.clearCookie(cookieName, opts);
};

export const alignLoopbackOrigin = (
  req: Request,
  res: Response,
  callbackUrl: string
): boolean => {
  try {
    const target = new URL(callbackUrl);
    const reqHost = req.get("host") || "";
    const isTargetLocal =
      target.hostname === "localhost" || target.hostname === "127.0.0.1";
    const isReqLocal =
      reqHost.startsWith("localhost") || reqHost.startsWith("127.0.0.1");

    if (isTargetLocal && isReqLocal && reqHost !== target.host) {
      res.redirect(`${target.origin}${req.originalUrl}`);
      return true;
    }
  } catch {
    // Ignore malformed URL here; route validation handles config errors
  }
  return false;
};

export const generatePkcePair = (): {
  codeVerifier: string;
  codeChallenge: string;
} => {
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  return { codeVerifier, codeChallenge };
};

export const getFrontendConnectUrl = (): string => {
  const base =
    process.env.FRONTEND_URL?.trim().replace(/\/+$/, "") ||
    "http://localhost:5173";
  return `${base}/connect`;
};

export const redirectToConnect = (
  res: Response,
  params: Record<string, string>
): void => {
  const target = new URL(getFrontendConnectUrl());
  for (const [key, value] of Object.entries(params)) {
    target.searchParams.set(key, value);
  }
  res.redirect(target.toString());
};
