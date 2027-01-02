import type {
  ApiBaseResponse,
  ConnectedAccountsResponse,
  ContentListResponse,
  ContentResponse,
  ContributionsResponse,
  ForgotPasswordResponse,
  GitHubReposResponse,
  LoginResponse,
  PostingPreferences,
  PreferencesResponse,
  ProfileResponse,
  ProfileSettingsResponse,
  ProjectActivityResponse,
  ProjectResponse,
  ProjectsListResponse,
  PublicDeveloperDetailResponse,
  PublicDevelopersResponse,
  PublishResponse,
  RegisterResponse,
  ScheduledPostResponse,
  ScheduledPostsListResponse,
  SocialPlatform,
  SocialStatusResponse,
} from '../types/api.ts'
import { API_BASE_URL, apiFetch, apiUpload, getStoredToken } from './client.ts'

// Auth
export const registerUser = (payload: {
  name: string
  email: string
  password: string
}) =>
  apiFetch<RegisterResponse>('/api/auth/register', {
    method: 'POST',
    body: payload,
    auth: false,
  })

export const loginUser = (payload: { email: string; password: string }) =>
  apiFetch<LoginResponse>('/api/auth/login', {
    method: 'POST',
    body: payload,
    auth: false,
  })

export const fetchCurrentUser = () =>
  apiFetch<ProfileResponse>('/api/auth/profile')

export const requestPasswordReset = (email: string) =>
  apiFetch<ForgotPasswordResponse>('/api/auth/forgot-password', {
    method: 'POST',
    body: { email },
    auth: false,
  })

export const confirmPasswordReset = (payload: {
  token: string
  password: string
}) =>
  apiFetch<ApiBaseResponse>('/api/auth/reset-password', {
    method: 'POST',
    body: payload,
    auth: false,
  })

// OAuth browser URLs
export const buildOAuthLoginUrl = (
  platform: 'github' | 'linkedin' | 'x',
  options?: { includePrivate?: boolean }
): string | null => {
  const token = getStoredToken()
  if (!token) return null
  const params = new URLSearchParams({ token })
  if (platform === 'github' && options?.includePrivate) {
    params.set('includePrivate', 'true')
  }
  return `${API_BASE_URL}/api/${platform}/login?${params.toString()}`
}

// GitHub
export const fetchGithubRepositories = () =>
  apiFetch<GitHubReposResponse>('/api/github/repositories')

export const disconnectGithub = () =>
  apiFetch<ApiBaseResponse>('/api/github/disconnect', { method: 'DELETE' })

export const fetchGithubContributions = () =>
  apiFetch<ContributionsResponse>('/api/github/contributions')

// Projects
export const fetchProjects = () => apiFetch<ProjectsListResponse>('/api/projects')

export const fetchProjectById = (id: string) =>
  apiFetch<ProjectResponse>(`/api/projects/${id}`)

export const saveProject = (payload: {
  githubRepoId: number
  name: string
  fullName: string
  description: string
  url: string
  language: string | null
  isPrivate: boolean
  stars: number
  showOnProfile?: boolean
}) =>
  apiFetch<ProjectResponse>('/api/projects', {
    method: 'POST',
    body: payload,
  })

export const updateProject = (
  id: string,
  payload: {
    name?: string
    description?: string
    language?: string | null
    stars?: number
    showOnProfile?: boolean
  }
) =>
  apiFetch<ProjectResponse>(`/api/projects/${id}`, {
    method: 'PUT',
    body: payload,
  })

export const syncProjectActivity = (id: string, useCache = false) =>
  apiFetch<ProjectActivityResponse>(
    `/api/projects/${id}/activity${useCache ? '?useCache=true' : ''}`
  )

export const deleteProject = (id: string) =>
  apiFetch<ProjectResponse>(`/api/projects/${id}`, {
    method: 'DELETE',
  })

// Generated Content & Review
export const generateContent = (payload: {
  projectId: string
  selectedPlatforms?: SocialPlatform[]
}) =>
  apiFetch<ContentResponse>('/api/content/generate', {
    method: 'POST',
    body: payload,
  })

export const fetchContents = (projectId?: string) => {
  const query = projectId ? `?projectId=${encodeURIComponent(projectId)}` : ''
  return apiFetch<ContentListResponse>(`/api/content${query}`)
}

export const fetchContentById = (id: string) =>
  apiFetch<ContentResponse>(`/api/content/${id}`)

export const updateContent = (
  id: string,
  payload: {
    projectSummary?: string
    linkedinCaption?: string
    xPost?: string
    hashtags?: string[]
    selectedPlatforms?: SocialPlatform[]
  }
) =>
  apiFetch<ContentResponse>(`/api/content/${id}`, {
    method: 'PUT',
    body: payload,
  })

export const regenerateContent = (id: string) =>
  apiFetch<ContentResponse>(`/api/content/${id}/regenerate`, {
    method: 'POST',
  })

export const uploadCustomScreenshot = (id: string, file: File) => {
  const formData = new FormData()
  formData.append('image', file)
  return apiUpload<ContentResponse>(`/api/content/${id}/upload-image`, formData)
}

export const approveContent = (id: string) =>
  apiFetch<ContentResponse>(`/api/content/${id}/approve`, {
    method: 'POST',
  })

export const deleteContent = (id: string) =>
  apiFetch<ContentResponse>(`/api/content/${id}`, {
    method: 'DELETE',
  })

// LinkedIn & X Accounts + Publishing
export const fetchLinkedinStatus = () =>
  apiFetch<SocialStatusResponse>('/api/linkedin/status')

export const disconnectLinkedin = () =>
  apiFetch<ApiBaseResponse>('/api/linkedin/disconnect', { method: 'DELETE' })

export const fetchXStatus = () =>
  apiFetch<SocialStatusResponse>('/api/x/status')

export const disconnectX = () =>
  apiFetch<ApiBaseResponse>('/api/x/disconnect', { method: 'DELETE' })

export const fetchConnectedAccounts = () =>
  apiFetch<ConnectedAccountsResponse>('/api/publish/accounts')

export const publishContentNow = (
  contentId: string,
  platforms?: SocialPlatform[]
) =>
  apiFetch<PublishResponse>(`/api/publish/${contentId}`, {
    method: 'POST',
    body: platforms ? { platforms } : {},
  })

export const retryPublishPlatforms = (
  contentId: string,
  platforms?: SocialPlatform[]
) =>
  apiFetch<PublishResponse>(`/api/publish/${contentId}/retry`, {
    method: 'POST',
    body: platforms ? { platforms } : {},
  })

// Scheduling & Posting Mode Preferences
export const fetchPostingPreferences = () =>
  apiFetch<PreferencesResponse>('/api/schedule/preferences')

export const updatePostingPreferences = (
  payload: Partial<PostingPreferences>
) =>
  apiFetch<PreferencesResponse>('/api/schedule/preferences', {
    method: 'PUT',
    body: payload,
  })

export const createScheduledPost = (payload: {
  contentId: string
  scheduledFor: string
  timezone?: string
  platforms?: SocialPlatform[]
}) =>
  apiFetch<ScheduledPostResponse>('/api/schedule', {
    method: 'POST',
    body: payload,
  })

export const fetchScheduledPosts = (status?: string) => {
  const query = status ? `?status=${encodeURIComponent(status)}` : ''
  return apiFetch<ScheduledPostsListResponse>(`/api/schedule${query}`)
}

export const updateScheduledPost = (
  id: string,
  payload: {
    scheduledFor?: string
    timezone?: string
    platforms?: SocialPlatform[]
    linkedinCaption?: string
    xPost?: string
    hashtags?: string[]
  }
) =>
  apiFetch<ScheduledPostResponse>(`/api/schedule/${id}`, {
    method: 'PUT',
    body: payload,
  })

export const cancelScheduledPost = (id: string) =>
  apiFetch<ScheduledPostResponse>(`/api/schedule/${id}`, {
    method: 'DELETE',
  })

// Public Profile & Visitor Search
export const fetchMyProfileSettings = () =>
  apiFetch<ProfileSettingsResponse>('/api/public/me/settings')

export const updateMyProfileSettings = (payload: {
  isProfilePublic?: boolean
  profileSlug?: string | null
  bio?: string
}) =>
  apiFetch<ProfileSettingsResponse>('/api/public/me/settings', {
    method: 'PUT',
    body: payload,
  })

export const searchPublicDevelopers = (q?: string) => {
  const trimmed = q?.trim()
  const query = trimmed ? `?q=${encodeURIComponent(trimmed)}` : ''
  return apiFetch<PublicDevelopersResponse>(`/api/public/developers${query}`, {
    auth: false,
  })
}

export const fetchPublicDeveloper = (identifier: string) =>
  apiFetch<PublicDeveloperDetailResponse>(
    `/api/public/developers/${encodeURIComponent(identifier)}`,
    { auth: false }
  )
