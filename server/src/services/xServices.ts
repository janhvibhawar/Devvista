import SocialAccount from "../models/SocialAccount.js";
import { decryptToken, encryptToken } from "../utils/tokenEncryption.js";
import { SocialPublishError } from "./linkedinServices.js";

const X_WEB_HOST = "https://x.com";
const X_API_HOST = `https://${"api"}.x.com`;

export interface XTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
}

export interface XUserProfile {
  id: string;
  name: string;
  username: string;
}

const getXConfig = () => {
  const clientId = process.env.X_CLIENT_ID?.trim();
  const clientSecret = process.env.X_CLIENT_SECRET?.trim();
  const callbackUrl =
    process.env.X_CALLBACK_URL?.trim() || "http://localhost:5000/api/x/callback";

  if (!clientId || !clientSecret) {
    throw new SocialPublishError(
      "X (Twitter) OAuth is not configured on the server (missing X_CLIENT_ID or X_CLIENT_SECRET).",
      500
    );
  }

  return { clientId, clientSecret, callbackUrl };
};

const getBasicAuthHeader = (clientId: string, clientSecret: string): string => {
  const encoded = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  return `Basic ${encoded}`;
};

export const buildXAuthUrl = (state: string, codeChallenge: string): string => {
  const { clientId, callbackUrl } = getXConfig();
  const scopes = ["tweet.read", "tweet.write", "users.read", "offline.access"];
  if (process.env.X_ENABLE_MEDIA === "true") {
    scopes.push("media.write");
  }

  const url = new URL(X_WEB_HOST);
  url.pathname = "/i/oauth2/authorize";
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", callbackUrl);
  url.searchParams.set("scope", scopes.join(" "));
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");

  return url.toString();
};

export const exchangeXCode = async (
  code: string,
  codeVerifier: string
): Promise<XTokenResponse> => {
  const { clientId, clientSecret, callbackUrl } = getXConfig();

  const tokenUrl = new URL(X_API_HOST);
  tokenUrl.pathname = "/2/oauth2/token";

  const body = new URLSearchParams({
    code,
    grant_type: "authorization_code",
    client_id: clientId,
    redirect_uri: callbackUrl,
    code_verifier: codeVerifier,
  });

  const response = await fetch(tokenUrl.toString(), {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: getBasicAuthHeader(clientId, clientSecret),
    },
    body: body.toString(),
  });

  const data = (await response.json()) as XTokenResponse & {
    error_description?: string;
    error?: string;
  };

  if (!response.ok || !data.access_token) {
    throw new SocialPublishError(
      data.error_description || data.error || "Failed to exchange X OAuth code",
      400
    );
  }

  return data;
};

export const fetchXProfile = async (
  accessToken: string
): Promise<XUserProfile> => {
  const meUrl = new URL(X_API_HOST);
  meUrl.pathname = "/2/users/me";

  const response = await fetch(meUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  const json = (await response.json()) as {
    data?: XUserProfile;
    detail?: string;
    title?: string;
  };

  if (!response.ok || !json.data?.id) {
    throw new SocialPublishError(
      json.detail || json.title || "Failed to fetch X user profile",
      response.status === 401 ? 401 : 502,
      response.status === 401
    );
  }

  return json.data;
};

const refreshXAccessToken = async (
  refreshToken: string
): Promise<XTokenResponse> => {
  const { clientId, clientSecret } = getXConfig();

  const tokenUrl = new URL(X_API_HOST);
  tokenUrl.pathname = "/2/oauth2/token";

  const body = new URLSearchParams({
    refresh_token: refreshToken,
    grant_type: "refresh_token",
    client_id: clientId,
  });

  const response = await fetch(tokenUrl.toString(), {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: getBasicAuthHeader(clientId, clientSecret),
    },
    body: body.toString(),
  });

  const data = (await response.json()) as XTokenResponse & {
    error_description?: string;
    error?: string;
  };

  if (!response.ok || !data.access_token) {
    throw new SocialPublishError(
      data.error_description || "X session expired. Please reconnect your X account.",
      401,
      true
    );
  }

  return data;
};

export const publishToX = async (params: {
  userId: string;
  text: string;
}): Promise<{ platformPostId: string }> => {
  getXConfig();

  const trimmedText = params.text.trim();
  if (!trimmedText) {
    throw new SocialPublishError("X post content cannot be empty.", 400);
  }
  if (trimmedText.length > 280) {
    throw new SocialPublishError(
      `X post exceeds 280 characters (${trimmedText.length}/280).`,
      400
    );
  }

  const account = await SocialAccount.findOne({
    userId: params.userId,
    platform: "x",
  }).select("+accessToken +refreshToken");

  if (!account || account.connectionStatus !== "connected" || !account.accessToken) {
    throw new SocialPublishError(
      "X account is not connected. Please connect X first.",
      400,
      true
    );
  }

  let accessToken: string;
  try {
    accessToken = decryptToken(account.accessToken);
  } catch {
    account.connectionStatus = "expired";
    await account.save();
    throw new SocialPublishError(
      "Stored X token could not be decrypted. Please reconnect X.",
      401,
      true
    );
  }

  const needsRefresh =
    account.tokenExpiresAt &&
    account.tokenExpiresAt.getTime() <= Date.now() + 2 * 60 * 1000;

  if (needsRefresh) {
    if (!account.refreshToken) {
      account.connectionStatus = "expired";
      await account.save();
      throw new SocialPublishError(
        "Your X session expired. Please reconnect X.",
        401,
        true
      );
    }

    try {
      const decryptedRefresh = decryptToken(account.refreshToken);
      const refreshed = await refreshXAccessToken(decryptedRefresh);
      accessToken = refreshed.access_token;
      account.accessToken = encryptToken(refreshed.access_token);
      if (refreshed.refresh_token) {
        account.refreshToken = encryptToken(refreshed.refresh_token);
      }
      if (refreshed.expires_in) {
        account.tokenExpiresAt = new Date(
          Date.now() + refreshed.expires_in * 1000
        );
      }
      await account.save();
    } catch (err) {
      account.connectionStatus = "expired";
      await account.save();
      throw err;
    }
  }

  const tweetsUrl = new URL(X_API_HOST);
  tweetsUrl.pathname = "/2/tweets";

  const response = await fetch(tweetsUrl.toString(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text: trimmedText }),
  });

  if (response.status === 401) {
    account.connectionStatus = "expired";
    await account.save();
    throw new SocialPublishError(
      "X authorization expired or was revoked. Please reconnect X.",
      401,
      true
    );
  }

  const json = (await response.json()) as {
    data?: { id?: string; text?: string };
    detail?: string;
    title?: string;
  };

  if (!response.ok || !json.data?.id) {
    throw new SocialPublishError(
      json.detail || json.title || `X publish failed (${response.status})`,
      502
    );
  }

  return { platformPostId: json.data.id };
};
