export type SocialPlatform = 'linkedin' | 'x'
export type PostingMode = 'manual' | 'automatic'
export type PlatformPublishState =
  | 'draft'
  | 'scheduled'
  | 'publishing'
  | 'published'
  | 'failed'
export type ConnectionStatus = 'connected' | 'expired' | 'disconnected'
export type ScheduledJobStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'partial_failed'
  | 'failed'
  | 'canceled'

export interface ApiBaseResponse {
  success: boolean
  message?: string
}

export interface AuthUser {
  id: string
  name: string
  email: string
  githubUsername?: string | null
  isGithubConnected?: boolean
  githubPrivateReposApproved?: boolean
  githubOAuthScope?: string | null
}

export interface RegisterResponse extends ApiBaseResponse {
  user: AuthUser
}

export interface LoginResponse extends ApiBaseResponse {
  token: string
  user: AuthUser
}

export interface ProfileResponse extends ApiBaseResponse {
  user: AuthUser
}

export interface ProjectLanguage {
  name: string
  bytes: number
  percentage: number
}

export interface CommitSummary {
  sha: string
  message: string
  authorName: string
  date: string
  url: string
}

export interface GitHubRepo {
  id: number
  name: string
  fullName: string
  description: string | null
  url: string
  language: string | null
  isPrivate: boolean
  isFork: boolean
  stars: number
  updatedAt: string
}

export interface GitHubReposResponse extends ApiBaseResponse {
  count: number
  privateAccessEnabled?: boolean
  repositories: GitHubRepo[]
}

export interface Project {
  _id: string
  userId: string
  githubRepoId: number
  name: string
  fullName: string
  description: string
  url: string
  language: string | null
  isPrivate: boolean
  stars: number
  showOnProfile: boolean
  languages: ProjectLanguage[]
  commitCount: number
  recentCommits: CommitSummary[]
  lastSyncedAt: string | null
  createdAt?: string
  updatedAt?: string
}

export interface ProjectsListResponse extends ApiBaseResponse {
  count: number
  projects: Project[]
}

export interface ProjectResponse extends ApiBaseResponse {
  project: Project
}

export interface ProjectActivityResponse extends ApiBaseResponse {
  fromCache: boolean
  project: Project
  activity: {
    languages: ProjectLanguage[]
    commitCount: number
    recentCommits: CommitSummary[]
    syncedAt: string
  }
}

export interface PlatformStatusEntry {
  status: PlatformPublishState
  platformPostId: string | null
  publishedAt: string | null
  lastError: string | null
  retryCount: number
}

export interface PopulatedProjectSummary {
  _id: string
  name: string
  fullName: string
  url: string
  isPrivate: boolean
  stars: number
  language: string | null
  showOnProfile: boolean
}

export interface GeneratedContent {
  _id: string
  userId: string
  projectId: string | PopulatedProjectSummary
  projectSummary: string
  linkedinCaption: string
  xPost: string
  hashtags: string[]
  projectCardImage: string
  customImage: string | null
  selectedPlatforms: SocialPlatform[]
  modeAtGeneration: PostingMode
  approved: boolean
  approvedAt: string | null
  platformStatus: {
    linkedin: PlatformStatusEntry
    x: PlatformStatusEntry
  }
  createdAt?: string
  updatedAt?: string
}

export interface DailyLimitInfo {
  used: number
  limit: number
  remaining: number
}

export interface ContentListResponse extends ApiBaseResponse {
  count: number
  contents: GeneratedContent[]
}

export interface ContentResponse extends ApiBaseResponse {
  content: GeneratedContent
  activeImage?: string
  dailyLimit?: DailyLimitInfo
}

export interface SocialAccountInfo {
  connected: boolean
  connectionStatus: ConnectionStatus
  platformUserId?: string
  platformUsername?: string | null
  displayName?: string
  tokenExpiresAt?: string | null
}

export interface SocialStatusResponse extends ApiBaseResponse, SocialAccountInfo {}

export interface ConnectedAccountsResponse extends ApiBaseResponse {
  accounts: {
    linkedin: SocialAccountInfo
    x: SocialAccountInfo
  }
}

export interface PlatformPublishResult {
  success: boolean
  skipped?: boolean
  status?: PlatformPublishState
  message?: string
  platformPostId?: string | null
  reconnectRequired?: boolean
}

export interface PublishResponse extends ApiBaseResponse {
  results: Partial<Record<SocialPlatform, PlatformPublishResult>>
  content: GeneratedContent | null
}

export interface PostingPreferences {
  postingMode: PostingMode
  autoPostingPaused: boolean
  autoPlatforms: SocialPlatform[]
}

export interface PreferencesResponse extends ApiBaseResponse {
  preferences: PostingPreferences
}

export interface PopulatedScheduleContent {
  _id: string
  projectSummary: string
  linkedinCaption: string
  xPost: string
  hashtags: string[]
  projectCardImage: string
  customImage: string | null
  platformStatus: {
    linkedin: PlatformStatusEntry
    x: PlatformStatusEntry
  }
  approved: boolean
}

export interface ScheduledPost {
  _id: string
  userId: string
  contentId: string | PopulatedScheduleContent
  platforms: SocialPlatform[]
  scheduledFor: string
  timezone: string
  sourceMode: PostingMode
  status: ScheduledJobStatus
  attempts: number
  lastError: string | null
  processedAt: string | null
  createdAt?: string
  updatedAt?: string
}

export interface ScheduledPostsListResponse extends ApiBaseResponse {
  count: number
  scheduledPosts: ScheduledPost[]
}

export interface ScheduledPostResponse extends ApiBaseResponse {
  scheduledPost: ScheduledPost
}

export interface ProfileSettings {
  isProfilePublic: boolean
  profileSlug: string | null
  githubUsername: string | null
  bio: string
  shareHandle: string
}

export interface ProfileSettingsResponse extends ApiBaseResponse {
  profileSettings: ProfileSettings
}

export interface PublicProject {
  _id: string
  name: string
  fullName: string
  description: string
  summary: string
  cardImage: string
  url: string
  language: string | null
  languages: ProjectLanguage[]
  stars: number
  commitCount: number
  lastSyncedAt: string | null
}

export interface PublicDeveloperSummary {
  _id: string
  name: string
  githubUsername: string | null
  profileSlug: string | null
  shareHandle: string
  bio: string
  githubUrl: string | null
  projectCount: number
  topLanguages: string[]
  featuredProjects: PublicProject[]
}

export interface PublicDevelopersResponse extends ApiBaseResponse {
  count: number
  developers: PublicDeveloperSummary[]
}

export interface PublicDeveloperDetailResponse extends ApiBaseResponse {
  developer: {
    _id: string
    name: string
    githubUsername: string | null
    profileSlug: string | null
    shareHandle: string
    bio: string
    githubUrl: string | null
    projectCount: number
  }
  projects: PublicProject[]
}

export interface ForgotPasswordResponse extends ApiBaseResponse {
  emailDeliveryConfigured?: boolean
  emailSent?: boolean
}

export interface ContributionDay {
  date: string
  count: number
  weekday: number
}

export interface ContributionsResponse extends ApiBaseResponse {
  connected: boolean
  source: 'github_graphql' | 'cached_commits'
  githubUsername: string | null
  totalContributions: number
  weeks: ContributionDay[][]
}
