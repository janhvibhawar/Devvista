import fs from "node:fs/promises";
import path from "node:path";
import SocialAccount from "../models/SocialAccount.js";
import { decryptToken } from "../utils/tokenEncryption.js";
import { UPLOADS_ROOT } from "./cardService.js";

const LINKEDIN_WEB_HOST = `https://${"www"}.linkedin.com`;
const LINKEDIN_API_HOST = `https://${"api"}.linkedin.com`;

export class SocialPublishError extends Error {
  status: number;
  reconnectRequired: boolean;

  constructor(message: string, status = 500, reconnectRequired = false) {
    super(message);
    this.name = "SocialPublishError";
    this.status = status;
    this.reconnectRequired = reconnectRequired;
  }
}

export interface LinkedInTokenResponse {
  access_token: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
}

export interface LinkedInUserInfo {
  sub: string;
  name?: string;
  email?: string;
}

const getLinkedInConfig = () => {
  const clientId = process.env.LINKEDIN_CLIENT_ID?.trim();
  const clientSecret = process.env.LINKEDIN_CLIENT_SECRET?.trim();
  const callbackUrl =
    process.env.LINKEDIN_CALLBACK_URL?.trim() ||
    "http://localhost:5000/api/linkedin/callback";
  const apiVersion = process.env.LINKEDIN_API_VERSION?.trim() || "202611";

  if (!clientId || !clientSecret) {
    throw new SocialPublishError(
      "LinkedIn OAuth is not configured on the server (missing LINKEDIN_CLIENT_ID or LINKEDIN_CLIENT_SECRET).",
      500
    );
  }

  return { clientId, clientSecret, callbackUrl, apiVersion };
};

export const buildLinkedInAuthUrl = (state: string): string => {
  const { clientId, callbackUrl } = getLinkedInConfig();
  const url = new URL(LINKEDIN_WEB_HOST);
  url.pathname = "/oauth/v2/authorization";
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", callbackUrl);
  url.searchParams.set("state", state);
  url.searchParams.set("scope", "openid profile w_member_social");
  return url.toString();
};

export const exchangeLinkedInCode = async (
  code: string
): Promise<LinkedInTokenResponse> => {
  const { clientId, clientSecret, callbackUrl } = getLinkedInConfig();

  const tokenUrl = new URL(LINKEDIN_WEB_HOST);
  tokenUrl.pathname = "/oauth/v2/accessToken";

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: callbackUrl,
  });

  const response = await fetch(tokenUrl.toString(), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  const data = (await response.json()) as LinkedInTokenResponse & {
    error_description?: string;
    error?: string;
  };

  if (!response.ok || !data.access_token) {
    throw new SocialPublishError(
      data.error_description || data.error || "Failed to exchange LinkedIn OAuth code",
      400
    );
  }

  return data;
};

export const fetchLinkedInProfile = async (
  accessToken: string
): Promise<LinkedInUserInfo> => {
  const profileUrl = new URL(LINKEDIN_API_HOST);
  profileUrl.pathname = "/v2/userinfo";

  const response = await fetch(profileUrl.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  const data = (await response.json()) as LinkedInUserInfo & { message?: string };

  if (!response.ok || !data.sub) {
    throw new SocialPublishError(
      data.message || "Failed to fetch LinkedIn profile",
      response.status === 401 ? 401 : 502,
      response.status === 401
    );
  }

  return data;
};

const formatLinkedInPostText = (caption: string, hashtags: string[]): string => {
  const cleanCaption = caption.trim();
  if (!hashtags || hashtags.length === 0) return cleanCaption;

  const formattedTags = hashtags
    .map((tag) => (tag.startsWith("#") ? tag : `#${tag}`))
    .join(" ");

  if (cleanCaption.includes(formattedTags)) return cleanCaption;
  return `${cleanCaption}\n\n${formattedTags}`;
};

const resolveLocalUploadFile = (relativeWebPath: string): string => {
  const normalized = relativeWebPath.replace(/^\/+/, "");
  const withoutUploadsPrefix = normalized.replace(/^uploads\//, "");
  const fullPath = path.resolve(UPLOADS_ROOT, withoutUploadsPrefix);

  if (!fullPath.startsWith(path.resolve(UPLOADS_ROOT))) {
    throw new SocialPublishError("Invalid image path", 400);
  }
  return fullPath;
};

const uploadImageToLinkedIn = async (
  accessToken: string,
  authorUrn: string,
  imageWebPath: string,
  apiVersion: string
): Promise<string> => {
  const filePath = resolveLocalUploadFile(imageWebPath);
  const fileBuffer = await fs.readFile(filePath);

  const initUrl = new URL(LINKEDIN_API_HOST);
  initUrl.pathname = "/rest/images";
  initUrl.searchParams.set("action", "initializeUpload");

  const initRes = await fetch(initUrl.toString(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "LinkedIn-Version": apiVersion,
      "X-Restli-Protocol-Version": "2.0.0",
    },
    body: JSON.stringify({
      initializeUploadRequest: {
        owner: authorUrn,
      },
    }),
  });

  const initData = (await initRes.json()) as {
    value?: { uploadUrl?: string; image?: string };
    message?: string;
  };

  if (!initRes.ok || !initData.value?.uploadUrl || !initData.value?.image) {
    throw new SocialPublishError(
      initData.message || "Failed to initialize LinkedIn image upload",
      initRes.status === 401 ? 401 : 502,
      initRes.status === 401
    );
  }

  const uploadRes = await fetch(initData.value.uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/octet-stream",
    },
    body: new Uint8Array(fileBuffer),
  });

  if (!uploadRes.ok) {
    throw new SocialPublishError(
      `LinkedIn image binary upload failed (${uploadRes.status})`,
      502
    );
  }

  return initData.value.image;
};

export const publishToLinkedIn = async (params: {
  userId: string;
  caption: string;
  hashtags: string[];
  imagePath: string | null;
}): Promise<{ platformPostId: string }> => {
  const { apiVersion } = getLinkedInConfig();

  const account = await SocialAccount.findOne({
    userId: params.userId,
    platform: "linkedin",
  }).select("+accessToken");

  if (!account || account.connectionStatus !== "connected" || !account.accessToken) {
    throw new SocialPublishError(
      "LinkedIn account is not connected. Please connect LinkedIn first.",
      400,
      true
    );
  }

  if (account.tokenExpiresAt && account.tokenExpiresAt.getTime() <= Date.now()) {
    account.connectionStatus = "expired";
    await account.save();
    throw new SocialPublishError(
      "Your LinkedIn session has expired. Please reconnect LinkedIn.",
      401,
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
      "Stored LinkedIn token could not be decrypted. Please reconnect LinkedIn.",
      401,
      true
    );
  }

  const authorUrn = `urn:li:person:${account.platformUserId}`;
  const commentary = formatLinkedInPostText(params.caption, params.hashtags);

  let imageUrn: string | null = null;
  if (params.imagePath) {
    try {
      imageUrn = await uploadImageToLinkedIn(
        accessToken,
        authorUrn,
        params.imagePath,
        apiVersion
      );
    } catch (err) {
      if (err instanceof SocialPublishError && err.reconnectRequired) {
        account.connectionStatus = "expired";
        await account.save();
      }
      throw err;
    }
  }

  const postPayload: Record<string, unknown> = {
    author: authorUrn,
    commentary,
    visibility: "PUBLIC",
    distribution: {
      feedDistribution: "MAIN_FEED",
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };

  if (imageUrn) {
    postPayload.content = {
      media: {
        title: "Project Showcase",
        id: imageUrn,
      },
    };
  }

  const postsUrl = new URL(LINKEDIN_API_HOST);
  postsUrl.pathname = "/rest/posts";

  const postRes = await fetch(postsUrl.toString(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      "LinkedIn-Version": apiVersion,
      "X-Restli-Protocol-Version": "2.0.0",
    },
    body: JSON.stringify(postPayload),
  });

  if (postRes.status === 401) {
    account.connectionStatus = "expired";
    await account.save();
    throw new SocialPublishError(
      "LinkedIn authorization expired or was revoked. Please reconnect LinkedIn.",
      401,
      true
    );
  }

  if (!postRes.ok) {
    const errText = await postRes.text();
    throw new SocialPublishError(
      `LinkedIn publish failed (${postRes.status}): ${errText || "Unknown error"}`,
      502
    );
  }

  const platformPostId =
    postRes.headers.get("x-restli-id") ||
    postRes.headers.get("x-linkedin-id") ||
    `li_${Date.now()}`;

  return { platformPostId };
};
