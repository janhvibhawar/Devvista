import type { ICommitSummary, IProjectLanguage } from "../models/Project.js";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const X_POST_MAX_LENGTH = 280;
const MAX_HASHTAGS = 8;

export class GeminiApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "GeminiApiError";
    this.status = status;
  }
}

export interface ProjectPromptInput {
  name: string;
  fullName: string;
  description: string;
  url: string;
  isPrivate: boolean;
  stars: number;
  languages: IProjectLanguage[];
  commitCount: number;
  recentCommits: ICommitSummary[];
}

export interface GeneratedContentDraft {
  projectSummary: string;
  linkedinCaption: string;
  xPost: string;
  hashtags: string[];
}

interface GeminiCandidatePart {
  text?: string;
}

interface GeminiResponseRaw {
  candidates?: Array<{
    content?: {
      parts?: GeminiCandidatePart[];
    };
  }>;
  error?: {
    message?: string;
    status?: string;
  };
}

const stripCodeFences = (text: string): string => {
  const trimmed = text.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch?.[1]?.trim() ?? trimmed;
};

export const normalizeHashtags = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) {
    return [];
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of raw) {
    if (typeof item !== "string") {
      continue;
    }

    const cleaned = item
      .trim()
      .replace(/^#+/, "")
      .replace(/[^A-Za-z0-9_]/g, "");

    if (!cleaned) {
      continue;
    }

    const key = cleaned.toLowerCase();
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(`#${cleaned}`);

    if (result.length >= MAX_HASHTAGS) {
      break;
    }
  }

  return result;
};

const enforceXCharacterLimit = (text: string): string => {
  const trimmed = text.trim();
  if (trimmed.length <= X_POST_MAX_LENGTH) {
    return trimmed;
  }

  const maxWithoutEllipsis = X_POST_MAX_LENGTH - 3;
  const sliced = trimmed.slice(0, maxWithoutEllipsis);
  const lastSpace = sliced.lastIndexOf(" ");
  const boundary = lastSpace > 180 ? sliced.slice(0, lastSpace) : sliced;

  return `${boundary.trimEnd()}...`;
};

const buildPrompt = (input: ProjectPromptInput): string => {
  const languageText =
    input.languages.length > 0
      ? input.languages
          .slice(0, 6)
          .map((lang) => `${lang.name} (${lang.percentage}%)`)
          .join(", ")
      : "Not reported";

  const commitLines =
    input.recentCommits.length > 0
      ? input.recentCommits
          .slice(0, 15)
          .map((commit) => `- ${commit.message}`)
          .join("\n")
      : "- No commits reported";

  return [
    "You are a technical writing assistant helping a developer showcase a real GitHub project.",
    "Use ONLY the factual metadata provided below. Do NOT invent metrics, user counts, revenue, awards, benchmarks, or features not supported by the data.",
    "Return a JSON object with exactly these keys: projectSummary, linkedinCaption, xPost, hashtags.",
    "",
    "Field requirements:",
    '- "projectSummary": 2-3 concise, recruiter-friendly sentences describing what the project is and the real tech stack used.',
    '- "linkedinCaption": A professional, engaging LinkedIn post (1-3 short paragraphs) based on the project and recent commit activity. Include the GitHub URL only if the repository is public.',
    `- "xPost": A concise, punchy post for X strictly under ${X_POST_MAX_LENGTH} characters (including spaces and any hashtags you put inside it).`,
    '- "hashtags": An array of 4 to 6 relevant hashtags (strings starting with #).',
    "",
    "Repository Metadata:",
    `- Name: ${input.name}`,
    `- Full Name: ${input.fullName}`,
    `- Visibility: ${input.isPrivate ? "Private" : "Public"}`,
    `- Description: ${input.description || "No description provided"}`,
    `- GitHub URL: ${input.isPrivate ? "(private repository - do not include URL)" : input.url}`,
    `- Stars: ${input.stars}`,
    `- Languages: ${languageText}`,
    `- Total Commits (default branch): ${input.commitCount}`,
    "- Recent Commit Messages:",
    commitLines,
  ].join("\n");
};

const parseGeneratedDraft = (rawText: string): GeneratedContentDraft => {
  const jsonText = stripCodeFences(rawText);
  let parsed: unknown;

  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new GeminiApiError(
      502,
      "AI model returned invalid JSON. Please try regenerating."
    );
  }

  if (typeof parsed !== "object" || parsed === null) {
    throw new GeminiApiError(
      502,
      "AI model returned an unexpected response format"
    );
  }

  const record = parsed as Record<string, unknown>;
  const projectSummary =
    typeof record.projectSummary === "string"
      ? record.projectSummary.trim()
      : "";
  const linkedinCaption =
    typeof record.linkedinCaption === "string"
      ? record.linkedinCaption.trim()
      : "";
  const rawXPost =
    typeof record.xPost === "string" ? record.xPost.trim() : "";
  const hashtags = normalizeHashtags(record.hashtags);

  if (!projectSummary || !linkedinCaption || !rawXPost) {
    throw new GeminiApiError(
      502,
      "AI model response was missing required content fields"
    );
  }

  return {
    projectSummary,
    linkedinCaption,
    xPost: enforceXCharacterLimit(rawXPost),
    hashtags,
  };
};

// Generate structured project content from real GitHub metadata via Gemini REST API
export const generateProjectContent = async (
  input: ProjectPromptInput
): Promise<GeneratedContentDraft> => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    throw new GeminiApiError(
      500,
      "GEMINI_API_KEY is not configured on the server"
    );
  }

  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`;

  let response: globalThis.Response;

  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: buildPrompt(input) }],
          },
        ],
        generationConfig: {
          temperature: 0.7,
          responseMimeType: "application/json",
        },
      }),
    });
  } catch (error) {
    console.error("Gemini network error:", error);
    throw new GeminiApiError(
      502,
      "Unable to reach Gemini AI service right now"
    );
  }

  const data = (await response.json().catch(() => null)) as
    | GeminiResponseRaw
    | null;

  if (!response.ok) {
    console.error(
      "Gemini API error:",
      response.status,
      data?.error?.status ?? "unknown"
    );

    if (response.status === 429) {
      throw new GeminiApiError(
        429,
        "Gemini AI rate limit exceeded. Please try again shortly."
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new GeminiApiError(
        502,
        "Gemini AI authentication failed. Please check GEMINI_API_KEY configuration."
      );
    }

    if (response.status === 404) {
      throw new GeminiApiError(
        502,
        `Configured Gemini model "${model}" was not found. Update GEMINI_MODEL in server/.env.`
      );
    }

    throw new GeminiApiError(
      502,
      data?.error?.message || "Failed to generate content with Gemini AI"
    );
  }

  const responseText = data?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("")
    .trim();

  if (!responseText) {
    throw new GeminiApiError(
      502,
      "Gemini AI returned an empty response. Please try again."
    );
  }

  return parseGeneratedDraft(responseText);
};
