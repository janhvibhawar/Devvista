import User from "../models/User.js";
import type { ICommitSummary, IProjectLanguage } from "../models/Project.js";
import { decryptToken } from "../utils/tokenEncryption.js";

const GITHUB_API_BASE = "https://api.github.com";
const GITHUB_API_VERSION = "2022-11-28";
const RECENT_COMMITS_LIMIT = 20;

export class GitHubApiError extends Error {
  status: number;
  reconnectRequired: boolean;

  constructor(
    status: number,
    message: string,
    reconnectRequired = false
  ) {
    super(message);
    this.name = "GitHubApiError";
    this.status = status;
    this.reconnectRequired = reconnectRequired;
  }
}

interface GitHubRepoMetadataRaw {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  html_url: string;
  language: string | null;
  private: boolean;
  fork: boolean;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  default_branch: string;
  topics?: string[];
  created_at: string;
  updated_at: string;
  pushed_at: string | null;
}

interface GitHubCommitRaw {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author?: {
      name?: string;
      date?: string;
    } | null;
    committer?: {
      name?: string;
      date?: string;
    } | null;
  };
  author?: {
    login?: string;
  } | null;
}

export interface RepositoryActivity {
  repository: {
    id: number;
    name: string;
    fullName: string;
    description: string;
    url: string;
    language: string | null;
    isPrivate: boolean;
    isFork: boolean;
    stars: number;
    forks: number;
    openIssues: number;
    defaultBranch: string;
    topics: string[];
    createdAt: string;
    updatedAt: string;
    pushedAt: string | null;
  };
  languages: IProjectLanguage[];
  commitCount: number;
  recentCommits: ICommitSummary[];
  syncedAt: Date;
}

const buildHeaders = (accessToken: string): Record<string, string> => ({
  Authorization: `Bearer ${accessToken}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": GITHUB_API_VERSION,
});

const parseLastPageNumber = (linkHeader: string | null): number | null => {
  if (!linkHeader) {
    return null;
  }

  const lastLink = linkHeader
    .split(",")
    .map((part) => part.trim())
    .find((part) => part.includes('rel="last"'));

  if (!lastLink) {
    return null;
  }

  const match = lastLink.match(/[?&]page=(\d+)/);
  const pageValue = match?.[1];

  if (!pageValue) {
    return null;
  }

  const parsed = Number.parseInt(pageValue, 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
};

const handleGitHubErrorResponse = (
  response: globalThis.Response,
  context: string
): never => {
  if (response.status === 401) {
    throw new GitHubApiError(
      401,
      "Your GitHub connection has expired or been revoked. Please reconnect your GitHub account.",
      true
    );
  }

  if (
    response.status === 403 &&
    response.headers.get("x-ratelimit-remaining") === "0"
  ) {
    throw new GitHubApiError(
      429,
      "GitHub API rate limit exceeded. Please try again later.",
      false
    );
  }

  if (response.status === 404) {
    throw new GitHubApiError(
      404,
      "GitHub repository not found or access denied",
      false
    );
  }

  throw new GitHubApiError(
    response.status,
    `Failed to fetch GitHub ${context}`,
    false
  );
};

const formatLanguages = (
  rawLanguages: Record<string, number>
): IProjectLanguage[] => {
  const entries = Object.entries(rawLanguages).filter(
    ([, bytes]) => typeof bytes === "number" && bytes > 0
  );

  const totalBytes = entries.reduce((sum, [, bytes]) => sum + bytes, 0);

  if (totalBytes === 0) {
    return [];
  }

  return entries
    .sort(([, bytesA], [, bytesB]) => bytesB - bytesA)
    .map(([name, bytes]) => ({
      name,
      bytes,
      percentage: Number(((bytes / totalBytes) * 100).toFixed(2)),
    }));
};

const formatCommitSummary = (commit: GitHubCommitRaw): ICommitSummary => {
  const firstLine = (commit.commit.message ?? "").split("\n")[0]?.trim() ?? "";
  const message =
    firstLine.length > 200 ? `${firstLine.slice(0, 197)}...` : firstLine;

  const authorName =
    commit.commit.author?.name?.trim() ||
    commit.author?.login?.trim() ||
    commit.commit.committer?.name?.trim() ||
    "Unknown";

  const rawDate =
    commit.commit.author?.date || commit.commit.committer?.date;
  const parsedDate = rawDate ? new Date(rawDate) : new Date();
  const date = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  return {
    sha: commit.sha.slice(0, 7),
    message: message || "(no commit message)",
    authorName,
    date,
    url: commit.html_url,
  };
};

// Retrieve and decrypt the logged-in user's GitHub access token
export const getUserGithubAccessToken = async (
  userId: string
): Promise<string> => {
  const user = await User.findById(userId).select("+githubAccessToken");

  if (!user || !user.githubAccessToken) {
    throw new GitHubApiError(
      400,
      "Please connect your GitHub account first",
      true
    );
  }

  try {
    return decryptToken(user.githubAccessToken);
  } catch (error) {
    console.error("GitHub token decryption error:", error);
    throw new GitHubApiError(
      401,
      "Stored GitHub token could not be decrypted. Please reconnect your GitHub account.",
      true
    );
  }
};

// Fetch real repository metadata, languages, and commit activity from GitHub
export const fetchRepositoryActivity = async (
  accessToken: string,
  owner: string,
  repo: string
): Promise<RepositoryActivity> => {
  const encodedOwner = encodeURIComponent(owner);
  const encodedRepo = encodeURIComponent(repo);
  const repoBaseUrl = `${GITHUB_API_BASE}/repos/${encodedOwner}/${encodedRepo}`;
  const headers = buildHeaders(accessToken);

  const [repoResponse, languagesResponse, commitsResponse] =
    await Promise.all([
      fetch(repoBaseUrl, { headers }),
      fetch(`${repoBaseUrl}/languages`, { headers }),
      fetch(`${repoBaseUrl}/commits?per_page=${RECENT_COMMITS_LIMIT}`, {
        headers,
      }),
    ]);

  if (!repoResponse.ok) {
    handleGitHubErrorResponse(repoResponse, "repository metadata");
  }

  if (!languagesResponse.ok) {
    handleGitHubErrorResponse(languagesResponse, "repository languages");
  }

  let recentCommits: ICommitSummary[] = [];
  let commitCount = 0;

  if (commitsResponse.status === 409) {
    // GitHub returns 409 when a repository is completely empty (0 commits)
    recentCommits = [];
    commitCount = 0;
  } else if (!commitsResponse.ok) {
    handleGitHubErrorResponse(commitsResponse, "repository commits");
  } else {
    const rawCommits =
      (await commitsResponse.json()) as GitHubCommitRaw[];
    recentCommits = rawCommits.map(formatCommitSummary);

    const commitsLinkHeader = commitsResponse.headers.get("link");
    const hasMorePages =
      typeof commitsLinkHeader === "string" &&
      commitsLinkHeader.includes('rel="next"');

    if (!hasMorePages) {
      commitCount = rawCommits.length;
    } else {
      // Request 1 commit per page so GitHub's rel="last" header gives exact count
      const countResponse = await fetch(`${repoBaseUrl}/commits?per_page=1`, {
        headers,
      });

      if (countResponse.ok) {
        const lastPage = parseLastPageNumber(
          countResponse.headers.get("link")
        );
        commitCount = lastPage ?? rawCommits.length;
      } else {
        commitCount = rawCommits.length;
      }
    }
  }

  const repoData = (await repoResponse.json()) as GitHubRepoMetadataRaw;
  const rawLanguages = (await languagesResponse.json()) as Record<
    string,
    number
  >;

  return {
    repository: {
      id: repoData.id,
      name: repoData.name,
      fullName: repoData.full_name,
      description: repoData.description ?? "",
      url: repoData.html_url,
      language: repoData.language ?? null,
      isPrivate: repoData.private,
      isFork: repoData.fork,
      stars: repoData.stargazers_count,
      forks: repoData.forks_count,
      openIssues: repoData.open_issues_count,
      defaultBranch: repoData.default_branch,
      topics: Array.isArray(repoData.topics) ? repoData.topics : [],
      createdAt: repoData.created_at,
      updatedAt: repoData.updated_at,
      pushedAt: repoData.pushed_at ?? null,
    },
    languages: formatLanguages(rawLanguages),
    commitCount,
    recentCommits,
    syncedAt: new Date(),
  };
};

export interface ContributionDay {
  date: string;
  count: number;
  weekday: number;
}

export interface ContributionCalendarResult {
  totalContributions: number;
  weeks: ContributionDay[][];
}

interface GitHubGraphQLCalendarResponse {
  data?: {
    user?: {
      contributionsCollection?: {
        contributionCalendar?: {
          totalContributions: number;
          weeks: Array<{
            contributionDays: Array<{
              date: string;
              contributionCount: number;
              weekday: number;
            }>;
          }>;
        };
      };
    } | null;
  };
  errors?: Array<{ message?: string }>;
}

// Fetch real 52-week contribution calendar via GitHub GraphQL API
export const fetchUserContributions = async (
  accessToken: string,
  username: string
): Promise<ContributionCalendarResult> => {
  const query = `
    query($login: String!) {
      user(login: $login) {
        contributionsCollection {
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                date
                contributionCount
                weekday
              }
            }
          }
        }
      }
    }
  `;

  const response = await fetch(`${GITHUB_API_BASE}/graphql`, {
    method: "POST",
    headers: {
      ...buildHeaders(accessToken),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query,
      variables: { login: username },
    }),
  });

  if (!response.ok) {
    handleGitHubErrorResponse(response, "contribution calendar");
  }

  const payload = (await response.json()) as GitHubGraphQLCalendarResponse;

  if (payload.errors && payload.errors.length > 0) {
    const firstMsg = payload.errors[0]?.message || "GitHub GraphQL error";
    throw new GitHubApiError(502, firstMsg, false);
  }

  const calendar = payload.data?.user?.contributionsCollection?.contributionCalendar;
  if (!calendar) {
    throw new GitHubApiError(404, "GitHub contribution calendar not available", false);
  }

  return {
    totalContributions: calendar.totalContributions,
    weeks: calendar.weeks.map((week) =>
      week.contributionDays.map((day) => ({
        date: day.date,
        count: day.contributionCount,
        weekday: day.weekday,
      }))
    ),
  };
};
