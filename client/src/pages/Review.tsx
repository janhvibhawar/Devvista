import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiError, resolveAssetUrl } from '../api/client.ts'
import {
  approveContent,
  cancelScheduledPost,
  createScheduledPost,
  deleteContent,
  fetchContents,
  fetchScheduledPosts,
  publishContentNow,
  regenerateContent,
  retryPublishPlatforms,
  updateContent,
  updateScheduledPost,
  uploadCustomScreenshot,
} from '../api/endpoints.ts'
import { AlertBanner } from '../components/AlertBanner.tsx'
import { AppLayout } from '../components/AppLayout.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import {
  CalendarIcon,
  CheckCircleIcon,
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FolderGitIcon,
  LinkedInIcon,
  RefreshIcon,
  SendIcon,
  SparklesIcon,
  TrashIcon,
  UploadIcon,
  XIcon,
  XPlatformIcon,
} from '../components/Icons.tsx'
import { SkeletonGrid } from '../components/LoadingState.tsx'
import { Modal } from '../components/Modal.tsx'
import { PostPreview } from '../components/PostPreview.tsx'
import { ScheduleDateTimePicker } from '../components/ScheduleDateTimePicker.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { useAuth } from '../context/useAuth.ts'
import { useToast } from '../context/useToast.ts'
import { usePageTitle } from '../hooks/usePageTitle.ts'
import type {
  DailyLimitInfo,
  GeneratedContent,
  PlatformPublishResult,
  PopulatedProjectSummary,
  ScheduledPost,
  SocialPlatform,
} from '../types/api.ts'

const X_MAX_CHARS = 280
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024
const ALLOWED_UPLOAD_TYPES = ['image/png', 'image/jpeg', 'image/webp']

interface TimezoneOption {
  value: string
  label: string
  short: string
}

const TIMEZONE_OPTIONS: TimezoneOption[] = [
  {
    value: 'Asia/Kolkata',
    label: 'India Standard Time — IST (UTC+05:30)',
    short: 'IST · India',
  },
  {
    value: 'UTC',
    label: 'UTC — Universal Time (UTC+00:00)',
    short: 'UTC',
  },
  {
    value: 'America/New_York',
    label: 'US Eastern — New York (EST/EDT)',
    short: 'New York',
  },
  {
    value: 'America/Los_Angeles',
    label: 'US Pacific — Los Angeles (PST/PDT)',
    short: 'Los Angeles',
  },
  {
    value: 'Europe/London',
    label: 'UK — London (GMT/BST)',
    short: 'London',
  },
  {
    value: 'Europe/Berlin',
    label: 'Central Europe — Berlin (CET/CEST)',
    short: 'Berlin',
  },
  {
    value: 'Asia/Singapore',
    label: 'Singapore — SGT (UTC+08:00)',
    short: 'Singapore',
  },
  {
    value: 'Australia/Sydney',
    label: 'Australia — Sydney (AEST/AEDT)',
    short: 'Sydney',
  },
]

const getTimezoneShortLabel = (tz: string): string =>
  TIMEZONE_OPTIONS.find((opt) => opt.value === tz)?.short ?? tz

const formatRelativeTime = (target: Date): string => {
  const diffMs = target.getTime() - Date.now()
  if (diffMs <= 0) return 'in the past — please pick a future time'
  const diffMin = Math.round(diffMs / 60000)
  if (diffMin < 60) return `in ${diffMin} min${diffMin === 1 ? '' : 's'}`
  const diffHours = Math.floor(diffMin / 60)
  const remMin = diffMin % 60
  if (diffHours < 24) {
    return remMin > 0
      ? `in ${diffHours} hr ${remMin} min`
      : `in ${diffHours} hr${diffHours === 1 ? '' : 's'}`
  }
  const diffDays = Math.floor(diffHours / 24)
  const remHours = diffHours % 24
  return remHours > 0
    ? `in ${diffDays} day${diffDays === 1 ? '' : 's'} ${remHours} hr`
    : `in ${diffDays} day${diffDays === 1 ? '' : 's'}`
}

const getSchedulePreview = (
  localInput: string,
  tz: string
): { valid: boolean; text: string } => {
  if (!localInput) {
    return { valid: false, text: 'Choose a date and time above.' }
  }
  const parsed = new Date(localInput)
  if (Number.isNaN(parsed.getTime())) {
    return { valid: false, text: 'Invalid date or time.' }
  }
  const isFuture = parsed.getTime() > Date.now()
  let formatted: string
  try {
    formatted = parsed.toLocaleString(undefined, {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: tz,
    })
  } catch {
    formatted = parsed.toLocaleString()
  }
  if (!isFuture) {
    return {
      valid: false,
      text: `${formatted} (${getTimezoneShortLabel(tz)}) is in the past — please pick a future time.`,
    }
  }
  return {
    valid: true,
    text: `Will publish on ${formatted} (${getTimezoneShortLabel(tz)}) — ${formatRelativeTime(parsed)}.`,
  }
}

const getPresetDateTime = (preset: '15m' | '1h' | 'tom9' | 'tom18'): string => {
  const d = new Date()
  if (preset === '15m') {
    d.setMinutes(d.getMinutes() + 15)
  } else if (preset === '1h') {
    d.setHours(d.getHours() + 1)
  } else if (preset === 'tom9') {
    d.setDate(d.getDate() + 1)
    d.setHours(9, 0, 0, 0)
  } else {
    d.setDate(d.getDate() + 1)
    d.setHours(18, 0, 0, 0)
  }
  d.setSeconds(0, 0)
  return toLocalDateTimeInput(d)
}

type DraftFilter = 'all' | 'draft' | 'scheduled' | 'published' | 'failed'

const getProjectObj = (
  content: GeneratedContent
): PopulatedProjectSummary | null =>
  typeof content.projectId === 'object' && content.projectId !== null
    ? content.projectId
    : null

const getProjectName = (content: GeneratedContent): string =>
  getProjectObj(content)?.name ?? 'Generated Draft'

const mergeContentPreservingProject = (
  existing: GeneratedContent,
  incoming: GeneratedContent
): GeneratedContent => {
  if (
    typeof incoming.projectId === 'string' &&
    typeof existing.projectId === 'object' &&
    existing.projectId !== null
  ) {
    return { ...incoming, projectId: existing.projectId }
  }
  return incoming
}

const formatDateTime = (iso?: string | null, tz?: string): string => {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  try {
    return d.toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: tz || undefined,
    })
  } catch {
    return d.toLocaleString()
  }
}

const toLocalDateTimeInput = (isoOrDate: string | Date): string => {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const defaultScheduleInput = (): string => {
  const d = new Date(Date.now() + 60 * 60 * 1000)
  d.setSeconds(0, 0)
  return toLocalDateTimeInput(d)
}

const normalizeTag = (raw: string): string => {
  const cleaned = raw.trim().replace(/^#+/, '').replace(/\s+/g, '')
  return cleaned ? `#${cleaned}` : ''
}

const needsReconnectHint = (
  errorText?: string | null,
  explicitFlag?: boolean
): boolean => {
  if (explicitFlag) return true
  if (!errorText) return false
  return /reconnect|expired|unauthorized|401|not connected|invalid token/i.test(
    errorText
  )
}

const matchesFilter = (item: GeneratedContent, filter: DraftFilter): boolean => {
  if (filter === 'all') return true
  const li = item.platformStatus.linkedin.status
  const x = item.platformStatus.x.status
  if (filter === 'draft') return !item.approved || li === 'draft' || x === 'draft'
  if (filter === 'scheduled') return li === 'scheduled' || x === 'scheduled'
  if (filter === 'published') return li === 'published' || x === 'published'
  if (filter === 'failed') return li === 'failed' || x === 'failed'
  return true
}

export default function Review() {
  const { user } = useAuth()
  const { pushToast } = useToast()
  const [editorMode, setEditorMode] = useState<'edit' | 'preview'>('edit')
  const [searchParams, setSearchParams] = useSearchParams()
  const initialContentIdRef = useRef<string | null>(
    searchParams.get('contentId')
  )
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [retryTick, setRetryTick] = useState(0)

  const [contents, setContents] = useState<GeneratedContent[]>([])
  const [scheduledPosts, setScheduledPosts] = useState<ScheduledPost[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [draftFilter, setDraftFilter] = useState<DraftFilter>('all')
  const [queueFilter, setQueueFilter] = useState<'pending' | 'all'>('pending')
  const [dailyLimit, setDailyLimit] = useState<DailyLimitInfo | null>(null)

  // Editor fields for active draft
  const [projectSummary, setProjectSummary] = useState('')
  const [linkedinCaption, setLinkedinCaption] = useState('')
  const [xPost, setXPost] = useState('')
  const [hashtags, setHashtags] = useState<string[]>([])
  const [hashtagInput, setHashtagInput] = useState('')
  const [selectedPlatforms, setSelectedPlatforms] = useState<SocialPlatform[]>([
    'linkedin',
    'x',
  ])

  // Action states
  const [saving, setSaving] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [approving, setApproving] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [retryingPlatform, setRetryingPlatform] =
    useState<SocialPlatform | null>(null)
  const [reconnectFlags, setReconnectFlags] = useState<
    Partial<Record<SocialPlatform, boolean>>
  >({})
  const [copiedField, setCopiedField] = useState<'linkedin' | 'x' | null>(null)

  // Delete draft modal
  const [deleteTarget, setDeleteTarget] = useState<GeneratedContent | null>(
    null
  )
  const [deleting, setDeleting] = useState(false)

  // Schedule creation form
  const [scheduleDateTime, setScheduleDateTime] = useState<string>(() =>
    defaultScheduleInput()
  )
  const [scheduleTimezone, setScheduleTimezone] = useState('Asia/Kolkata')
  const [schedulePlatforms, setSchedulePlatforms] = useState<SocialPlatform[]>([
    'linkedin',
    'x',
  ])
  const [scheduling, setScheduling] = useState(false)

  // Edit scheduled post modal
  const [editJob, setEditJob] = useState<ScheduledPost | null>(null)
  const [editDateTime, setEditDateTime] = useState('')
  const [editTimezone, setEditTimezone] = useState('Asia/Kolkata')
  const [editPlatforms, setEditPlatforms] = useState<SocialPlatform[]>([])
  const [editLinkedinCaption, setEditLinkedinCaption] = useState('')
  const [editXPost, setEditXPost] = useState('')
  const [editHashtagsText, setEditHashtagsText] = useState('')
  const [savingJob, setSavingJob] = useState(false)

  // Cancel scheduled post modal
  const [cancelTarget, setCancelTarget] = useState<ScheduledPost | null>(null)
  const [canceling, setCanceling] = useState(false)

  const syncEditorFromContent = (item: GeneratedContent | null) => {
    if (!item) return
    setProjectSummary(item.projectSummary)
    setLinkedinCaption(item.linkedinCaption)
    setXPost(item.xPost)
    setHashtags(item.hashtags ?? [])
    setHashtagInput('')
    setSelectedPlatforms(
      item.selectedPlatforms.length > 0
        ? item.selectedPlatforms
        : ['linkedin', 'x']
    )
    setSchedulePlatforms(
      item.selectedPlatforms.length > 0
        ? item.selectedPlatforms
        : ['linkedin', 'x']
    )
    setReconnectFlags({})
  }

  // Initial load of drafts and scheduled posts
  useEffect(() => {
    let active = true

    const run = async () => {
      try {
        const [contentRes, scheduleRes] = await Promise.all([
          fetchContents(),
          fetchScheduledPosts(),
        ])
        if (!active) return
        const list = contentRes.contents ?? []
        setContents(list)
        setScheduledPosts(scheduleRes.scheduledPosts ?? [])

        const targetId = initialContentIdRef.current
        const match =
          targetId && list.find((item) => item._id === targetId)
        const initial = match || list[0] || null
        if (initial) {
          setSelectedId((prev) =>
            prev && list.some((item) => item._id === prev) ? prev : initial._id
          )
          setProjectSummary(initial.projectSummary)
          setLinkedinCaption(initial.linkedinCaption)
          setXPost(initial.xPost)
          setHashtags(initial.hashtags ?? [])
          setSelectedPlatforms(
            initial.selectedPlatforms.length > 0
              ? initial.selectedPlatforms
              : ['linkedin', 'x']
          )
          setSchedulePlatforms(
            initial.selectedPlatforms.length > 0
              ? initial.selectedPlatforms
              : ['linkedin', 'x']
          )
        } else {
          setSelectedId(null)
        }
        setError(null)
      } catch (err) {
        if (!active) return
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load generated drafts. Make sure the backend server is running.'
        )
      } finally {
        if (active) setLoading(false)
      }
    }

    void run()
    return () => {
      active = false
    }
  }, [retryTick])

  const activeContent = useMemo(
    () => contents.find((c) => c._id === selectedId) ?? null,
    [contents, selectedId]
  )

  usePageTitle(
    activeContent
      ? `Review: ${getProjectName(activeContent)}`
      : 'Review & Publish'
  )

  const filteredContents = useMemo(
    () => contents.filter((c) => matchesFilter(c, draftFilter)),
    [contents, draftFilter]
  )

  const visibleQueue = useMemo(() => {
    if (queueFilter === 'pending') {
      return scheduledPosts.filter(
        (job) => job.status === 'pending' || job.status === 'processing'
      )
    }
    return scheduledPosts
  }, [scheduledPosts, queueFilter])

  const activePendingSchedule = useMemo(() => {
    if (!activeContent) return null
    return (
      scheduledPosts.find((job) => {
        const jobContentId =
          typeof job.contentId === 'object' && job.contentId !== null
            ? job.contentId._id
            : job.contentId
        return (
          jobContentId === activeContent._id &&
          (job.status === 'pending' || job.status === 'processing')
        )
      }) ?? null
    )
  }, [scheduledPosts, activeContent])

  const liLocked = Boolean(
    activeContent &&
      (activeContent.platformStatus.linkedin.status === 'published' ||
        activeContent.platformStatus.linkedin.status === 'publishing')
  )
  const xLocked = Boolean(
    activeContent &&
      (activeContent.platformStatus.x.status === 'published' ||
        activeContent.platformStatus.x.status === 'publishing')
  )
  const anyPublishing = Boolean(
    activeContent &&
      (activeContent.platformStatus.linkedin.status === 'publishing' ||
        activeContent.platformStatus.x.status === 'publishing')
  )

  const isDirty = useMemo(() => {
    if (!activeContent) return false
    const aTags = hashtags.join(',')
    const bTags = (activeContent.hashtags ?? []).join(',')
    const aPlat = [...selectedPlatforms].sort().join(',')
    const bPlat = [...activeContent.selectedPlatforms].sort().join(',')
    return (
      projectSummary.trim() !== activeContent.projectSummary.trim() ||
      (!liLocked &&
        linkedinCaption.trim() !== activeContent.linkedinCaption.trim()) ||
      (!xLocked && xPost.trim() !== activeContent.xPost.trim()) ||
      aTags !== bTags ||
      aPlat !== bPlat
    )
  }, [
    activeContent,
    projectSummary,
    linkedinCaption,
    xPost,
    hashtags,
    selectedPlatforms,
    liLocked,
    xLocked,
  ])

  const xOverLimit = xPost.length > X_MAX_CHARS
  const allSelectedPublished = Boolean(
    activeContent &&
      activeContent.selectedPlatforms.length > 0 &&
      activeContent.selectedPlatforms.every(
        (p) => activeContent.platformStatus[p].status === 'published'
      )
  )

  const updateContentInState = (updated: GeneratedContent) => {
    setContents((prev) =>
      prev.map((item) =>
        item._id === updated._id
          ? mergeContentPreservingProject(item, updated)
          : item
      )
    )
  }

  const refreshQueue = async () => {
    try {
      const res = await fetchScheduledPosts()
      setScheduledPosts(res.scheduledPosts ?? [])
    } catch {
      // Non-blocking queue refresh failure
    }
  }

  const handleSelectDraft = (item: GeneratedContent) => {
    initialContentIdRef.current = item._id
    setSelectedId(item._id)
    setSearchParams({ contentId: item._id }, { replace: true })
    syncEditorFromContent(item)
  }

  const handleAddHashtag = () => {
    const parts = hashtagInput.split(/[\s,]+/)
    const toAdd = parts.map(normalizeTag).filter(Boolean)
    if (toAdd.length === 0) return
    setHashtags((prev) => {
      const next = [...prev]
      for (const tag of toAdd) {
        if (!next.some((existing) => existing.toLowerCase() === tag.toLowerCase())) {
          next.push(tag)
        }
      }
      return next
    })
    setHashtagInput('')
  }

  const handleHashtagKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault()
      handleAddHashtag()
    }
  }

  const toggleEditorPlatform = (platform: SocialPlatform) => {
    setSelectedPlatforms((prev) =>
      prev.includes(platform)
        ? prev.filter((p) => p !== platform)
        : [...prev, platform]
    )
  }

  const handleSaveChanges = async () => {
    if (!activeContent) return
    if (selectedPlatforms.length === 0) {
      pushToast('warning', 'Select at least one target platform.')
      return
    }
    if (!xLocked && xOverLimit) {
      pushToast('error', `X post must be ${X_MAX_CHARS} characters or fewer.`)
      return
    }

    const payload: {
      projectSummary: string
      linkedinCaption?: string
      xPost?: string
      hashtags: string[]
      selectedPlatforms: SocialPlatform[]
    } = {
      projectSummary: projectSummary.trim(),
      hashtags,
      selectedPlatforms,
    }
    if (!liLocked) payload.linkedinCaption = linkedinCaption.trim()
    if (!xLocked) payload.xPost = xPost.trim()

    setSaving(true)
    try {
      const res = await updateContent(activeContent._id, payload)
      updateContentInState(res.content)
      syncEditorFromContent(res.content)
      pushToast(
        'success',
        'Draft saved! Remember to approve before publishing or scheduling.'
      )
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError ? err.message : 'Failed to save draft.'
      )
    } finally {
      setSaving(false)
    }
  }

  const handleRegenerate = async () => {
    if (!activeContent) return
    setRegenerating(true)
    try {
      const res = await regenerateContent(activeContent._id)
      updateContentInState(res.content)
      syncEditorFromContent(res.content)
      if (res.dailyLimit) setDailyLimit(res.dailyLimit)
      pushToast(
        'success',
        res.dailyLimit
          ? `Content regenerated! (${res.dailyLimit.remaining}/${res.dailyLimit.limit} left today)`
          : 'Content and project card regenerated!'
      )
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError
          ? err.message
          : 'Failed to regenerate content.'
      )
    } finally {
      setRegenerating(false)
    }
  }

  const handleFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !activeContent) return

    if (!ALLOWED_UPLOAD_TYPES.includes(file.type)) {
      pushToast('error', 'Only PNG, JPEG, and WEBP image files are allowed.')
      return
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      pushToast('error', 'Image size must be 5 MB or less.')
      return
    }

    setUploading(true)
    try {
      const res = await uploadCustomScreenshot(activeContent._id, file)
      updateContentInState(res.content)
      pushToast(
        'success',
        'Custom screenshot uploaded! Approval was reset for safety.'
      )
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError
          ? err.message
          : 'Failed to upload custom screenshot.'
      )
    } finally {
      setUploading(false)
    }
  }

  const handleApprove = async () => {
    if (!activeContent) return
    if (isDirty) {
      pushToast(
        'warning',
        'Save your edits first before approving this draft.'
      )
      return
    }
    if (selectedPlatforms.length === 0) {
      pushToast('warning', 'Select at least one target platform first.')
      return
    }
    if (selectedPlatforms.includes('x') && activeContent.xPost.length > X_MAX_CHARS) {
      pushToast('error', `X post must be ${X_MAX_CHARS} characters or fewer.`)
      return
    }

    setApproving(true)
    try {
      const res = await approveContent(activeContent._id)
      updateContentInState(res.content)
      pushToast('success', 'Draft approved! Ready to publish or schedule.')
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError ? err.message : 'Could not approve draft.'
      )
    } finally {
      setApproving(false)
    }
  }

  const applyPublishResults = (
    results?: Partial<Record<SocialPlatform, PlatformPublishResult>>,
    updatedContent?: GeneratedContent | null
  ) => {
    if (updatedContent) {
      updateContentInState(updatedContent)
    }
    if (!results) return
    const nextFlags: Partial<Record<SocialPlatform, boolean>> = {}
    for (const p of ['linkedin', 'x'] as SocialPlatform[]) {
      const r = results[p]
      if (r?.reconnectRequired) {
        nextFlags[p] = true
      } else if (r?.success) {
        nextFlags[p] = false
      }
    }
    setReconnectFlags((prev) => ({ ...prev, ...nextFlags }))
  }

  const handlePublishNow = async () => {
    if (!activeContent) return
    setPublishing(true)
    try {
      const res = await publishContentNow(
        activeContent._id,
        selectedPlatforms
      )
      applyPublishResults(res.results, res.content)
      pushToast('success', res.message ?? 'Publishing completed!')
      await refreshQueue()
    } catch (err) {
      if (err instanceof ApiError) {
        const payload = err.data as {
          results?: Partial<Record<SocialPlatform, PlatformPublishResult>>
          content?: GeneratedContent | null
        } | null
        applyPublishResults(payload?.results, payload?.content)
        pushToast('error', err.message)
      } else {
        pushToast('error', 'Failed to publish post.')
      }
    } finally {
      setPublishing(false)
    }
  }

  const handleRetryPlatform = async (platform: SocialPlatform) => {
    if (!activeContent) return
    setRetryingPlatform(platform)
    try {
      const res = await retryPublishPlatforms(activeContent._id, [platform])
      applyPublishResults(res.results, res.content)
      pushToast(
        'success',
        `Retry succeeded for ${platform === 'linkedin' ? 'LinkedIn' : 'X'}!`
      )
    } catch (err) {
      if (err instanceof ApiError) {
        const payload = err.data as {
          results?: Partial<Record<SocialPlatform, PlatformPublishResult>>
          content?: GeneratedContent | null
        } | null
        applyPublishResults(payload?.results, payload?.content)
        pushToast('error', err.message)
      } else {
        pushToast('error', `Retry failed for ${platform}.`)
      }
    } finally {
      setRetryingPlatform(null)
    }
  }

  const handleConfirmDeleteDraft = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await deleteContent(deleteTarget._id)
      const remaining = contents.filter((c) => c._id !== deleteTarget._id)
      setContents(remaining)
      if (selectedId === deleteTarget._id) {
        const next = remaining[0] ?? null
        setSelectedId(next?._id ?? null)
        if (next) {
          setSearchParams({ contentId: next._id }, { replace: true })
          syncEditorFromContent(next)
        } else {
          setSearchParams({}, { replace: true })
        }
      }
      setDeleteTarget(null)
      pushToast('success', 'Draft deleted.')
      await refreshQueue()
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError ? err.message : 'Could not delete draft.'
      )
    } finally {
      setDeleting(false)
    }
  }

  const toggleSchedulePlatform = (platform: SocialPlatform) => {
    setSchedulePlatforms((prev) =>
      prev.includes(platform)
        ? prev.filter((p) => p !== platform)
        : [...prev, platform]
    )
  }

  const handleSchedulePost = async () => {
    if (!activeContent) return
    if (!scheduleDateTime) {
      pushToast('warning', 'Pick a future date and time.')
      return
    }
    const utcDate = new Date(scheduleDateTime)
    if (Number.isNaN(utcDate.getTime()) || utcDate.getTime() <= Date.now()) {
      pushToast('error', 'Scheduled date and time must be in the future.')
      return
    }
    if (schedulePlatforms.length === 0) {
      pushToast('warning', 'Select at least one platform to schedule.')
      return
    }

    setScheduling(true)
    try {
      await createScheduledPost({
        contentId: activeContent._id,
        scheduledFor: utcDate.toISOString(),
        timezone: scheduleTimezone,
        platforms: schedulePlatforms,
      })
      const [contentRes, queueRes] = await Promise.all([
        fetchContents(),
        fetchScheduledPosts(),
      ])
      setContents(contentRes.contents ?? [])
      setScheduledPosts(queueRes.scheduledPosts ?? [])
      pushToast('success', 'Post scheduled! Our backend worker will publish it on time.')
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError ? err.message : 'Failed to schedule post.'
      )
    } finally {
      setScheduling(false)
    }
  }

  const openEditJobModal = (job: ScheduledPost) => {
    setEditJob(job)
    setEditDateTime(toLocalDateTimeInput(job.scheduledFor))
    setEditTimezone(job.timezone || 'Asia/Kolkata')
    setEditPlatforms([...job.platforms])
    if (typeof job.contentId === 'object' && job.contentId !== null) {
      setEditLinkedinCaption(job.contentId.linkedinCaption)
      setEditXPost(job.contentId.xPost)
      setEditHashtagsText((job.contentId.hashtags ?? []).join(' '))
    } else {
      setEditLinkedinCaption('')
      setEditXPost('')
      setEditHashtagsText('')
    }
  }

  const handleSaveJobEdit = async () => {
    if (!editJob) return
    const parsed = new Date(editDateTime)
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
      pushToast('error', 'Scheduled date and time must be in the future.')
      return
    }
    if (editPlatforms.length === 0) {
      pushToast('warning', 'Select at least one platform.')
      return
    }
    if (editXPost.trim().length > X_MAX_CHARS) {
      pushToast('error', `X post cannot exceed ${X_MAX_CHARS} characters.`)
      return
    }

    setSavingJob(true)
    try {
      const tags = editHashtagsText
        .split(/[\s,]+/)
        .map(normalizeTag)
        .filter(Boolean)

      await updateScheduledPost(editJob._id, {
        scheduledFor: parsed.toISOString(),
        timezone: editTimezone,
        platforms: editPlatforms,
        linkedinCaption: editLinkedinCaption.trim() || undefined,
        xPost: editXPost.trim() || undefined,
        hashtags: tags.length > 0 ? tags : undefined,
      })

      const [contentRes, queueRes] = await Promise.all([
        fetchContents(),
        fetchScheduledPosts(),
      ])
      setContents(contentRes.contents ?? [])
      setScheduledPosts(queueRes.scheduledPosts ?? [])
      setEditJob(null)
      pushToast('success', 'Scheduled post updated!')
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError ? err.message : 'Failed to update schedule.'
      )
    } finally {
      setSavingJob(false)
    }
  }

  const handleConfirmCancelJob = async () => {
    if (!cancelTarget) return
    setCanceling(true)
    try {
      await cancelScheduledPost(cancelTarget._id)
      const [contentRes, queueRes] = await Promise.all([
        fetchContents(),
        fetchScheduledPosts(),
      ])
      setContents(contentRes.contents ?? [])
      setScheduledPosts(queueRes.scheduledPosts ?? [])
      setCancelTarget(null)
      pushToast('success', 'Scheduled post canceled.')
    } catch (err) {
      pushToast(
        'error',
        err instanceof ApiError ? err.message : 'Could not cancel schedule.'
      )
    } finally {
      setCanceling(false)
    }
  }

  const handleCopyText = async (
    kind: 'linkedin' | 'x',
    text: string,
    label: string
  ) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedField(kind)
      pushToast('success', `${label} copied to clipboard!`)
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === kind ? null : prev))
      }, 2000)
    } catch {
      pushToast('error', `Could not copy ${label.toLowerCase()} automatically.`)
    }
  }

  // Ctrl+S / Cmd+S shortcut to save draft changes
  const saveShortcutRef = useRef<() => void>(() => {})
  useEffect(() => {
    saveShortcutRef.current = () => {
      if (
        !activeContent ||
        saving ||
        !isDirty ||
        (!xLocked && xOverLimit) ||
        selectedPlatforms.length === 0
      ) {
        return
      }
      void handleSaveChanges()
    }
  })

  useEffect(() => {
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (!activeContent) return
        e.preventDefault()
        saveShortcutRef.current()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeContent])

  const handleRefreshAll = () => {
    setLoading(true)
    setError(null)
    setRetryTick((t) => t + 1)
  }

  const activeImageUrl = activeContent
    ? resolveAssetUrl(
        activeContent.customImage || activeContent.projectCardImage
      )
    : null

  return (
    <AppLayout>
      <div className="page-header">
        <div>
          <h1 className="page-title">Review &amp; Publish</h1>
          <p className="page-description">
            Edit AI copy, customize visuals, approve drafts, publish to LinkedIn
            &amp; X, retry failures, and manage scheduled posts.
          </p>
        </div>

        <div className="page-actions">
          {dailyLimit && (
            <span className="chip">
              AI quota: {dailyLimit.remaining}/{dailyLimit.limit} left today
            </span>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleRefreshAll}
            disabled={loading}
          >
            <RefreshIcon size={14} />
            <span>Refresh</span>
          </button>
          <Link to="/projects" className="btn btn-primary btn-sm">
            <SparklesIcon size={14} />
            <span>New Draft</span>
          </Link>
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: 'var(--space-5)' }}>
          <AlertBanner
            variant="error"
            title="Could not load drafts"
            message={error}
            action={
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleRefreshAll}
              >
                Retry
              </button>
            }
          />
        </div>
      )}

      {loading ? (
        <SkeletonGrid count={3} withImage />
      ) : contents.length === 0 ? (
        <EmptyState
          icon={<SparklesIcon size={24} />}
          title="No generated drafts yet"
          description="Go to My Projects, select a saved GitHub repository, and click Generate Post to create your first AI draft and project card."
          action={
            <Link to="/projects" className="btn btn-primary">
              <FolderGitIcon size={16} />
              <span>Go to My Projects</span>
            </Link>
          }
        />
      ) : (
        <div className="review-layout">
          {/* Left Drafts Rail */}
          <aside className="card drafts-rail" aria-label="Generated drafts">
            <div className="drafts-rail-head">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <h2 className="card-title" style={{ fontSize: 'var(--text-base)' }}>
                  Drafts ({filteredContents.length})
                </h2>
              </div>

              <div className="drafts-filter-row">
                {(
                  ['all', 'draft', 'scheduled', 'published', 'failed'] as DraftFilter[]
                ).map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={`filter-pill${draftFilter === f ? ' is-active' : ''}`}
                    onClick={() => setDraftFilter(f)}
                  >
                    {f[0].toUpperCase() + f.slice(1)}
                  </button>
                ))}
              </div>
            </div>

            <div className="drafts-list">
              {filteredContents.length === 0 ? (
                <p
                  style={{
                    margin: 'var(--space-4)',
                    fontSize: 'var(--text-xs)',
                    color: 'var(--text-muted)',
                    textAlign: 'center',
                  }}
                >
                  No drafts match this filter.
                </p>
              ) : (
                filteredContents.map((item) => {
                  const thumb = resolveAssetUrl(
                    item.customImage || item.projectCardImage
                  )
                  return (
                    <button
                      key={item._id}
                      type="button"
                      className={`draft-item-btn${selectedId === item._id ? ' is-active' : ''}`}
                      onClick={() => handleSelectDraft(item)}
                    >
                      <div className="draft-item-thumb">
                        {thumb && <img src={thumb} alt="" loading="lazy" />}
                      </div>
                      <div className="draft-item-info">
                        <div className="draft-item-title">
                          {getProjectName(item)}
                        </div>
                        <div className="draft-item-date">
                          {formatDateTime(item.createdAt)}
                        </div>
                        <div className="draft-item-badges">
                          <StatusBadge
                            status={
                              item.approved ? 'approved' : 'pending_approval'
                            }
                            label={item.approved ? 'Approved' : 'Draft'}
                            showDot={false}
                          />
                          <StatusBadge
                            status={item.platformStatus.linkedin.status}
                            label={`LI: ${item.platformStatus.linkedin.status}`}
                            showDot={false}
                          />
                          <StatusBadge
                            status={item.platformStatus.x.status}
                            label={`X: ${item.platformStatus.x.status}`}
                            showDot={false}
                          />
                        </div>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </aside>

          {/* Right Studio Workspace */}
          <div className="review-studio">
            {!activeContent ? (
              <EmptyState
                icon={<SparklesIcon size={22} />}
                title="Select a draft"
                description="Choose any draft from the left panel to review, edit, publish, or schedule."
              />
            ) : (
              <>
                {/* Active Draft Header */}
                <section className="card">
                  <div className="card-header">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                        <h2 className="card-title">
                          {getProjectName(activeContent)}
                        </h2>
                        {getProjectObj(activeContent)?.url && (
                          <a
                            href={getProjectObj(activeContent)!.url}
                            target="_blank"
                            rel="noreferrer"
                            className="chip"
                            style={{ textDecoration: 'none' }}
                          >
                            <span>GitHub</span>
                            <ExternalLinkIcon size={11} />
                          </a>
                        )}
                      </div>
                      <div className="studio-top-meta" style={{ marginTop: '0.45rem' }}>
                        <StatusBadge
                          status={
                            activeContent.approved
                              ? 'approved'
                              : 'pending_approval'
                          }
                        />
                        <StatusBadge
                          status={activeContent.modeAtGeneration}
                          showDot={false}
                        />
                        {activeContent.approvedAt && (
                          <span className="form-hint">
                            Approved {formatDateTime(activeContent.approvedAt)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="editor-action-buttons">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void handleRegenerate()}
                        disabled={regenerating || anyPublishing}
                      >
                        {regenerating ? (
                          <span className="spinner" aria-hidden="true" />
                        ) : (
                          <RefreshIcon size={14} />
                        )}
                        <span>
                          {regenerating ? 'Regenerating...' : 'Regenerate'}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        onClick={() => setDeleteTarget(activeContent)}
                        disabled={anyPublishing}
                        aria-label="Delete draft"
                      >
                        <TrashIcon size={14} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>

                  {/* Visual Card Preview & Custom Screenshot Upload */}
                  <div className="card-body">
                    <div className="card-preview-grid">
                      <div className="card-preview-frame">
                        {activeImageUrl && (
                          <img
                            src={activeImageUrl}
                            alt={`Visual preview for ${getProjectName(activeContent)}`}
                          />
                        )}
                        <span className="card-preview-label">
                          {activeContent.customImage
                            ? 'Custom Screenshot'
                            : 'Generated Project Card'}
                        </span>
                      </div>

                      <div className="upload-drop-panel">
                        <div className="upload-icon-circle">
                          <UploadIcon size={18} />
                        </div>
                        <div>
                          <h3 className="upload-drop-title">
                            Upload custom screenshot
                          </h3>
                          <p className="upload-drop-desc">
                            Replace the generated PNG card with your own app
                            screenshot (PNG, JPEG, or WEBP up to 5 MB). Uploading
                            resets draft approval.
                          </p>
                        </div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          style={{ display: 'none' }}
                          onChange={(e) => void handleFileSelected(e)}
                        />
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={uploading}
                        >
                          {uploading && (
                            <span className="spinner" aria-hidden="true" />
                          )}
                          <span>
                            {uploading ? 'Uploading...' : 'Choose image'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Copy Editor + Live Social Preview */}
                <section className="card">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">
                        {editorMode === 'preview'
                          ? 'Live LinkedIn & X preview'
                          : 'Edit post copy & hashtags'}
                      </h2>
                      <p className="card-subtitle">
                        {editorMode === 'preview'
                          ? 'See how your real caption, hashtags, and project card look before publishing.'
                          : 'Tailor your summary, LinkedIn caption, and concise X post. Saving any change resets approval in manual mode.'}
                      </p>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.6rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      {isDirty && (
                        <span className="badge badge-warning">
                          Unsaved changes
                        </span>
                      )}
                      <div
                        className="editor-mode-tabs"
                        role="tablist"
                        aria-label="Editor view mode"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={editorMode === 'edit'}
                          className={`editor-mode-tab${editorMode === 'edit' ? ' is-active' : ''}`}
                          onClick={() => setEditorMode('edit')}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={editorMode === 'preview'}
                          className={`editor-mode-tab${editorMode === 'preview' ? ' is-active' : ''}`}
                          onClick={() => setEditorMode('preview')}
                        >
                          Live Preview
                        </button>
                      </div>
                    </div>
                  </div>

                  <div
                    className="card-body"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 'var(--space-5)',
                    }}
                  >
                    {editorMode === 'preview' ? (
                      <PostPreview
                        authorName={user?.name ?? 'Developer'}
                        authorHandle={user?.githubUsername ?? 'developer'}
                        linkedinCaption={linkedinCaption}
                        xPost={xPost}
                        hashtags={hashtags}
                        imageUrl={activeImageUrl}
                        projectName={getProjectName(activeContent)}
                        repoUrl={getProjectObj(activeContent)?.url ?? null}
                      />
                    ) : (
                      <>
                    <div className="form-group">
                      <label htmlFor="review-summary" className="form-label">
                        Project summary
                        <span className="form-hint">
                          Also shown on your public profile
                        </span>
                      </label>
                      <textarea
                        id="review-summary"
                        className="textarea"
                        value={projectSummary}
                        onChange={(e) => setProjectSummary(e.target.value)}
                      />
                    </div>

                    <div className="form-group">
                      <label htmlFor="review-linkedin" className="form-label">
                        <span>LinkedIn caption</span>
                        {liLocked && (
                          <span className="form-hint">
                            Locked ({activeContent.platformStatus.linkedin.status})
                          </span>
                        )}
                      </label>
                      <textarea
                        id="review-linkedin"
                        className="textarea"
                        style={{ minHeight: 140 }}
                        value={linkedinCaption}
                        disabled={liLocked}
                        onChange={(e) => setLinkedinCaption(e.target.value)}
                      />
                      {!liLocked && (
                        <div className="polish-strip" aria-label="Quick post polish tools">
                          <span className="polish-strip-label">Polish:</span>
                          <button
                            type="button"
                            className="polish-chip"
                            onClick={() => {
                              const proj = getProjectObj(activeContent)
                              const projName = proj?.name ?? 'this project'
                              const langNote = proj?.language
                                ? ` with ${proj.language}`
                                : ''
                              const hook = `Just shipped a major milestone on ${projName}${langNote} — here's what I built and learned:`
                              if (!linkedinCaption.trim().startsWith(hook)) {
                                setLinkedinCaption(
                                  `${hook}\n\n${linkedinCaption.trim()}`
                                )
                                pushToast('info', 'Opening hook added!')
                              }
                            }}
                          >
                            + Add Hook
                          </button>
                          <button
                            type="button"
                            className="polish-chip"
                            onClick={() => {
                              const repoUrl = getProjectObj(activeContent)?.url
                              const cta = repoUrl
                                ? `\n\nCheck out the code on GitHub: ${repoUrl}\n\nWhat would you improve or build next? Would love your feedback!`
                                : `\n\nWhat would you improve or build next? Would love your feedback!`
                              if (!linkedinCaption.includes('Would love your feedback')) {
                                setLinkedinCaption(
                                  `${linkedinCaption.trim()}${cta}`
                                )
                                pushToast('info', 'Call-to-action added!')
                              }
                            }}
                          >
                            + Add CTA
                          </button>
                          <button
                            type="button"
                            className="polish-chip"
                            onClick={() => {
                              const formatted = linkedinCaption
                                .replace(/\s+/g, ' ')
                                .trim()
                                .replace(/([.!?])\s+(?=[A-Z])/g, '$1\n\n')
                              setLinkedinCaption(formatted)
                              pushToast('info', 'Spacing formatted for readability!')
                            }}
                          >
                            + Clean Spacing
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="form-group">
                      <label htmlFor="review-x" className="form-label">
                        <span>
                          X post{' '}
                          {xLocked && (
                            <span className="form-hint">
                              (Locked: {activeContent.platformStatus.x.status})
                            </span>
                          )}
                        </span>
                        <span
                          className={`char-counter${xOverLimit ? ' is-over' : xPost.length >= 250 ? ' is-near' : ''}`}
                        >
                          {xPost.length} / {X_MAX_CHARS}
                        </span>
                      </label>
                      <textarea
                        id="review-x"
                        className={`textarea${!xLocked && xOverLimit ? ' is-invalid' : ''}`}
                        style={{ minHeight: 96 }}
                        value={xPost}
                        disabled={xLocked}
                        onChange={(e) => setXPost(e.target.value)}
                      />
                      {!xLocked && xOverLimit && (
                        <span className="form-error">
                          Shorten your X post by {xPost.length - X_MAX_CHARS}{' '}
                          character(s) before saving or approving.
                        </span>
                      )}
                    </div>

                    <div className="form-group">
                      <span className="form-label">Hashtags</span>
                      <div className="hashtags-box">
                        {hashtags.length > 0 && (
                          <div className="hashtags-list">
                            {hashtags.map((tag) => (
                              <span key={tag} className="hashtag-chip">
                                <span>{tag}</span>
                                <button
                                  type="button"
                                  className="hashtag-remove"
                                  onClick={() =>
                                    setHashtags((prev) =>
                                      prev.filter((t) => t !== tag)
                                    )
                                  }
                                  aria-label={`Remove ${tag}`}
                                >
                                  <XIcon size={12} />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="hashtag-input-row">
                          <input
                            type="text"
                            className="input"
                            placeholder="Add hashtag (e.g. react, typescript) and press Enter"
                            value={hashtagInput}
                            onChange={(e) => setHashtagInput(e.target.value)}
                            onKeyDown={handleHashtagKeyDown}
                          />
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={handleAddHashtag}
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="form-group">
                      <span className="form-label">Target platforms</span>
                      <div className="platform-check-row">
                        <label
                          className={`platform-check${selectedPlatforms.includes('linkedin') ? ' is-selected' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={selectedPlatforms.includes('linkedin')}
                            onChange={() => toggleEditorPlatform('linkedin')}
                          />
                          <LinkedInIcon size={15} />
                          <span>LinkedIn</span>
                        </label>
                        <label
                          className={`platform-check${selectedPlatforms.includes('x') ? ' is-selected' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={selectedPlatforms.includes('x')}
                            onChange={() => toggleEditorPlatform('x')}
                          />
                          <XPlatformIcon size={14} />
                          <span>X</span>
                        </label>
                      </div>
                    </div>
                      </>
                    )}

                    <div className="copy-actions-strip">
                      <span className="copy-actions-label">Quick copy</span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          const combined =
                            hashtags.length > 0
                              ? `${linkedinCaption.trim()}\n\n${hashtags.join(' ')}`
                              : linkedinCaption.trim()
                          void handleCopyText(
                            'linkedin',
                            combined,
                            'LinkedIn post'
                          )
                        }}
                      >
                        {copiedField === 'linkedin' ? (
                          <CheckIcon size={13} />
                        ) : (
                          <CopyIcon size={13} />
                        )}
                        <span>
                          {copiedField === 'linkedin'
                            ? 'Copied LinkedIn!'
                            : 'Copy LinkedIn Post'}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() =>
                          void handleCopyText('x', xPost.trim(), 'X post')
                        }
                      >
                        {copiedField === 'x' ? (
                          <CheckIcon size={13} />
                        ) : (
                          <CopyIcon size={13} />
                        )}
                        <span>
                          {copiedField === 'x' ? 'Copied X!' : 'Copy X Post'}
                        </span>
                      </button>
                      {activeImageUrl && (
                        <a
                          href={activeImageUrl}
                          target="_blank"
                          rel="noreferrer"
                          download
                          className="btn btn-ghost btn-sm"
                        >
                          <DownloadIcon size={14} />
                          <span>Card Image</span>
                        </a>
                      )}
                    </div>

                    <div className="editor-action-bar">
                      <span className="form-hint">
                        {activeContent.approved && !isDirty
                          ? 'This draft is approved and ready to publish or schedule.'
                          : 'Save edits and click Approve Draft before publishing.'}
                      </span>
                      <div className="editor-action-buttons">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => void handleSaveChanges()}
                          disabled={
                            saving ||
                            !isDirty ||
                            (!xLocked && xOverLimit) ||
                            selectedPlatforms.length === 0
                          }
                          title="Save draft changes (Ctrl+S / Cmd+S)"
                        >
                          {saving && (
                            <span className="spinner" aria-hidden="true" />
                          )}
                          <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                          <kbd className="kbd-hint">Ctrl+S</kbd>
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => void handleApprove()}
                          disabled={
                            approving ||
                            isDirty ||
                            activeContent.approved ||
                            allSelectedPublished ||
                            selectedPlatforms.length === 0 ||
                            (selectedPlatforms.includes('x') &&
                              activeContent.xPost.length > X_MAX_CHARS)
                          }
                        >
                          {approving ? (
                            <span className="spinner" aria-hidden="true" />
                          ) : (
                            <CheckCircleIcon size={15} />
                          )}
                          <span>
                            {activeContent.approved
                              ? 'Approved'
                              : approving
                                ? 'Approving...'
                                : 'Approve Draft'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Multi-Platform Publishing & Independent Status Cards */}
                <section className="card">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">Multi-platform publishing</h2>
                      <p className="card-subtitle">
                        LinkedIn and X statuses are tracked independently — one
                        failure never blocks or overwrites the other.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void handlePublishNow()}
                      disabled={
                        publishing ||
                        !activeContent.approved ||
                        allSelectedPublished ||
                        selectedPlatforms.length === 0 ||
                        isDirty
                      }
                      title={
                        !activeContent.approved
                          ? 'Approve this draft first'
                          : isDirty
                            ? 'Save & re-approve your edits first'
                            : 'Publish immediately to selected platforms'
                      }
                    >
                      {publishing ? (
                        <span className="spinner" aria-hidden="true" />
                      ) : (
                        <SendIcon size={14} />
                      )}
                      <span>{publishing ? 'Publishing...' : 'Publish Now'}</span>
                    </button>
                  </div>

                  <div className="card-body">
                    <div className="platform-status-grid">
                      {(['linkedin', 'x'] as SocialPlatform[]).map(
                        (platform) => {
                          const entry = activeContent.platformStatus[platform]
                          const label = platform === 'linkedin' ? 'LinkedIn' : 'X'
                          const showReconnect = needsReconnectHint(
                            entry.lastError,
                            reconnectFlags[platform]
                          )

                          return (
                            <div
                              key={platform}
                              className="platform-status-card"
                            >
                              <div className="platform-status-head">
                                <span className="platform-status-title">
                                  <span
                                    className={`platform-icon-box is-${platform}`}
                                    style={{ width: 30, height: 30 }}
                                  >
                                    {platform === 'linkedin' ? (
                                      <LinkedInIcon size={15} />
                                    ) : (
                                      <XPlatformIcon size={14} />
                                    )}
                                  </span>
                                  <span>{label}</span>
                                </span>
                                <StatusBadge status={entry.status} />
                              </div>

                              <div className="platform-status-meta">
                                <span>
                                  <strong>Published at:</strong>{' '}
                                  {formatDateTime(entry.publishedAt)}
                                </span>
                                <span>
                                  <strong>Retries:</strong> {entry.retryCount}
                                </span>
                                {entry.platformPostId && (
                                  <span>
                                    <strong>Post ID:</strong>{' '}
                                    <code>{entry.platformPostId}</code>
                                  </span>
                                )}
                              </div>

                              {entry.lastError && (
                                <AlertBanner
                                  variant="error"
                                  message={entry.lastError}
                                />
                              )}

                              <div className="platform-status-actions">
                                {entry.status === 'failed' && (
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    disabled={retryingPlatform === platform}
                                    onClick={() =>
                                      void handleRetryPlatform(platform)
                                    }
                                  >
                                    {retryingPlatform === platform ? (
                                      <span
                                        className="spinner"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <RefreshIcon size={13} />
                                    )}
                                    <span>
                                      {retryingPlatform === platform
                                        ? 'Retrying...'
                                        : `Retry ${label}`}
                                    </span>
                                  </button>
                                )}
                                {showReconnect && (
                                  <Link
                                    to="/connect"
                                    className="btn btn-primary btn-sm"
                                  >
                                    Reconnect {label}
                                  </Link>
                                )}
                              </div>
                            </div>
                          )
                        }
                      )}
                    </div>
                  </div>
                </section>

                {/* Post Scheduling Form */}
                <section className="card">
                  <div className="card-header">
                    <div>
                      <h2 className="card-title">Schedule this post</h2>
                      <p className="card-subtitle">
                        Our backend scheduler checks due jobs every 15 seconds —
                        no need to keep your browser open.
                      </p>
                    </div>
                    <CalendarIcon size={18} />
                  </div>

                  <div
                    className="card-body"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 'var(--space-4)',
                    }}
                  >
                    {activePendingSchedule && (
                      <AlertBanner
                        variant="info"
                        title="Already scheduled"
                        message={`Queued for ${formatDateTime(activePendingSchedule.scheduledFor, activePendingSchedule.timezone)} (${activePendingSchedule.timezone}). Edit or cancel it in the queue below.`}
                      />
                    )}

                    <div className="form-group">
                      <span className="form-label">Quick pick</span>
                      <div className="drafts-filter-row">
                        <button
                          type="button"
                          className="filter-pill"
                          onClick={() => setScheduleDateTime(getPresetDateTime('15m'))}
                        >
                          +15 mins
                        </button>
                        <button
                          type="button"
                          className="filter-pill"
                          onClick={() => setScheduleDateTime(getPresetDateTime('1h'))}
                        >
                          +1 hour
                        </button>
                        <button
                          type="button"
                          className="filter-pill"
                          onClick={() => setScheduleDateTime(getPresetDateTime('tom9'))}
                        >
                          Tomorrow 9:00 AM
                        </button>
                        <button
                          type="button"
                          className="filter-pill"
                          onClick={() => setScheduleDateTime(getPresetDateTime('tom18'))}
                        >
                          Tomorrow 6:00 PM
                        </button>
                      </div>
                    </div>

                    <ScheduleDateTimePicker
                      idPrefix="schedule"
                      value={scheduleDateTime}
                      onChange={setScheduleDateTime}
                    />

                    <div className="form-group" style={{ maxWidth: 420 }}>
                      <label htmlFor="schedule-tz" className="form-label">
                        Timezone
                      </label>
                      <select
                        id="schedule-tz"
                        className="select"
                        value={scheduleTimezone}
                        onChange={(e) => setScheduleTimezone(e.target.value)}
                      >
                        {TIMEZONE_OPTIONS.map((tz) => (
                          <option key={tz.value} value={tz.value}>
                            {tz.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {(() => {
                      const preview = getSchedulePreview(
                        scheduleDateTime,
                        scheduleTimezone
                      )
                      return (
                        <AlertBanner
                          variant={preview.valid ? 'info' : 'warning'}
                          message={preview.text}
                        />
                      )
                    })()}

                    <div className="form-group">
                      <span className="form-label">Platforms to schedule</span>
                      <div className="platform-check-row">
                        <label
                          className={`platform-check${schedulePlatforms.includes('linkedin') ? ' is-selected' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={schedulePlatforms.includes('linkedin')}
                            onChange={() => toggleSchedulePlatform('linkedin')}
                          />
                          <span>LinkedIn</span>
                        </label>
                        <label
                          className={`platform-check${schedulePlatforms.includes('x') ? ' is-selected' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={schedulePlatforms.includes('x')}
                            onChange={() => toggleSchedulePlatform('x')}
                          />
                          <span>X</span>
                        </label>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'flex-end',
                      }}
                    >
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={
                          scheduling ||
                          !activeContent.approved ||
                          isDirty ||
                          Boolean(activePendingSchedule) ||
                          schedulePlatforms.length === 0
                        }
                        onClick={() => void handleSchedulePost()}
                      >
                        {scheduling ? (
                          <span className="spinner" aria-hidden="true" />
                        ) : (
                          <CalendarIcon size={14} />
                        )}
                        <span>
                          {scheduling ? 'Scheduling...' : 'Schedule Post'}
                        </span>
                      </button>
                    </div>
                  </div>
                </section>
              </>
            )}

            {/* Upcoming Scheduled Queue (all user jobs) */}
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Scheduled posts queue</h2>
                  <p className="card-subtitle">
                    Edit timing/copy or cancel pending jobs before publication.
                  </p>
                </div>
                <div className="drafts-filter-row">
                  <button
                    type="button"
                    className={`filter-pill${queueFilter === 'pending' ? ' is-active' : ''}`}
                    onClick={() => setQueueFilter('pending')}
                  >
                    Upcoming
                  </button>
                  <button
                    type="button"
                    className={`filter-pill${queueFilter === 'all' ? ' is-active' : ''}`}
                    onClick={() => setQueueFilter('all')}
                  >
                    All ({scheduledPosts.length})
                  </button>
                </div>
              </div>

              <div className="card-body">
                {visibleQueue.length === 0 ? (
                  <EmptyState
                    icon={<CalendarIcon size={22} />}
                    title={
                      queueFilter === 'pending'
                        ? 'No upcoming scheduled posts'
                        : 'No scheduled posts yet'
                    }
                    description="Approve a draft above and pick a future date & time to add it to the server-side publishing queue."
                  />
                ) : (
                  <div className="queue-list">
                    {visibleQueue.map((job) => {
                      const snippet =
                        typeof job.contentId === 'object' &&
                        job.contentId !== null
                          ? job.contentId.projectSummary
                          : 'Scheduled content item'

                      return (
                        <div key={job._id} className="queue-item">
                          <div className="queue-item-main">
                            <div className="queue-item-time">
                              {formatDateTime(job.scheduledFor, job.timezone)}{' '}
                              <span className="queue-item-tz">
                                ({getTimezoneShortLabel(job.timezone)})
                              </span>
                            </div>
                            <p className="queue-item-snippet">
                              {snippet.slice(0, 140)}
                              {snippet.length > 140 ? '…' : ''}
                            </p>
                            <div className="queue-item-badges">
                              <StatusBadge status={job.status} />
                              <StatusBadge
                                status={job.sourceMode}
                                showDot={false}
                              />
                              {job.platforms.map((p) => (
                                <span key={p} className="chip">
                                  {p === 'linkedin' ? 'LinkedIn' : 'X'}
                                </span>
                              ))}
                              {job.attempts > 0 && (
                                <span className="form-hint">
                                  Attempts: {job.attempts}
                                </span>
                              )}
                            </div>
                            {job.lastError && (
                              <span className="form-error">{job.lastError}</span>
                            )}
                          </div>

                          {job.status === 'pending' && (
                            <div className="queue-item-actions">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => openEditJobModal(job)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger-outline btn-sm"
                                onClick={() => setCancelTarget(job)}
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Edit Scheduled Post Modal */}
      <Modal
        open={Boolean(editJob)}
        title="Edit scheduled post"
        wide
        onClose={() => {
          if (!savingJob) setEditJob(null)
        }}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setEditJob(null)}
              disabled={savingJob}
            >
              Close
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleSaveJobEdit()}
              disabled={savingJob || editPlatforms.length === 0}
            >
              {savingJob ? 'Saving...' : 'Save schedule'}
            </button>
          </>
        }
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-4)',
          }}
        >
          <ScheduleDateTimePicker
            idPrefix="edit-job"
            value={editDateTime}
            onChange={setEditDateTime}
          />

          <div className="form-group">
            <label htmlFor="edit-job-tz" className="form-label">
              Timezone
            </label>
            <select
              id="edit-job-tz"
              className="select"
              value={editTimezone}
              onChange={(e) => setEditTimezone(e.target.value)}
            >
              {TIMEZONE_OPTIONS.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </select>
          </div>

          {(() => {
            const preview = getSchedulePreview(editDateTime, editTimezone)
            return (
              <AlertBanner
                variant={preview.valid ? 'info' : 'warning'}
                message={preview.text}
              />
            )
          })()}

          <div className="form-group">
            <span className="form-label">Platforms</span>
            <div className="platform-check-row">
              {(['linkedin', 'x'] as SocialPlatform[]).map((p) => (
                <label
                  key={p}
                  className={`platform-check${editPlatforms.includes(p) ? ' is-selected' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={editPlatforms.includes(p)}
                    onChange={() =>
                      setEditPlatforms((prev) =>
                        prev.includes(p)
                          ? prev.filter((item) => item !== p)
                          : [...prev, p]
                      )
                    }
                  />
                  <span>{p === 'linkedin' ? 'LinkedIn' : 'X'}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="edit-job-li" className="form-label">
              LinkedIn caption
            </label>
            <textarea
              id="edit-job-li"
              className="textarea"
              value={editLinkedinCaption}
              onChange={(e) => setEditLinkedinCaption(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="edit-job-x" className="form-label">
              <span>X post</span>
              <span
                className={`char-counter${editXPost.length > X_MAX_CHARS ? ' is-over' : ''}`}
              >
                {editXPost.length} / {X_MAX_CHARS}
              </span>
            </label>
            <textarea
              id="edit-job-x"
              className="textarea"
              style={{ minHeight: 84 }}
              value={editXPost}
              onChange={(e) => setEditXPost(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="edit-job-tags" className="form-label">
              Hashtags (space or comma separated)
            </label>
            <input
              id="edit-job-tags"
              type="text"
              className="input mono"
              value={editHashtagsText}
              onChange={(e) => setEditHashtagsText(e.target.value)}
            />
          </div>
        </div>
      </Modal>

      {/* Confirm Delete Draft Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        title="Delete this draft?"
        onClose={() => {
          if (!deleting) setDeleteTarget(null)
        }}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => void handleConfirmDeleteDraft()}
              disabled={deleting}
            >
              {deleting ? 'Deleting...' : 'Delete draft'}
            </button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
          This permanently deletes the generated copy and local project card
          image files for{' '}
          <strong>
            {deleteTarget ? getProjectName(deleteTarget) : 'this draft'}
          </strong>
          .
        </p>
      </Modal>

      {/* Confirm Cancel Scheduled Post Modal */}
      <Modal
        open={Boolean(cancelTarget)}
        title="Cancel scheduled post?"
        onClose={() => {
          if (!canceling) setCancelTarget(null)
        }}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setCancelTarget(null)}
              disabled={canceling}
            >
              Keep scheduled
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => void handleConfirmCancelJob()}
              disabled={canceling}
            >
              {canceling ? 'Canceling...' : 'Cancel post'}
            </button>
          </>
        }
      >
        <p style={{ margin: 0, fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
          This cancels the pending scheduled publication and returns its target
          platform status back to draft.
        </p>
      </Modal>
    </AppLayout>
  )
}
