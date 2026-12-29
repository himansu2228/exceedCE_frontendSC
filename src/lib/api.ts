import { getAccessToken, getTenantAccessProfile, signOut } from '@/lib/auth'

const DEFAULT_PROD_API_ORIGIN = 'https://scexceedceapi.cognitiev.com'

const requestedApiOrigin = (
  (import.meta.env.VITE_API_ORIGIN as string | undefined)?.trim() ||
  (import.meta.env.VITE_API_URL as string | undefined)?.trim() ||
  (import.meta.env.DEV ? 'http://localhost:3000' : DEFAULT_PROD_API_ORIGIN)
)

const isLocalhostOrigin = /^(https?:\/\/)?(localhost|127\.0\.0\.1)(:\d+)?\/?$/i.test(requestedApiOrigin)
const isKnownFrontendOrigin = /^(https?:\/\/)?(?:www\.)?(?:exceedce|scexceedceautomate)\.cognitiev\.com(?::\d+)?\/?$/i.test(requestedApiOrigin)
const shouldForceProdApiOrigin = !import.meta.env.DEV && (isLocalhostOrigin || isKnownFrontendOrigin)
const rawApiOrigin = shouldForceProdApiOrigin ? DEFAULT_PROD_API_ORIGIN : requestedApiOrigin

const API_ORIGIN = rawApiOrigin.replace(/\/+$/, '')
const API_BASE = API_ORIGIN ? `${API_ORIGIN}/api` : '/api'
const DEFAULT_API_TIMEOUT_MS = Math.max(
  1000,
  Number((import.meta.env.VITE_API_TIMEOUT_MS as string | undefined) ?? 45000)
)

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const rawUrl = API_ORIGIN ? `${API_ORIGIN}${normalizedPath}` : normalizedPath
  const token = getAccessToken()

  if (!token) {
    return rawUrl
  }

  const requiresQueryToken = /\/api\/.+(\/events|\/stream)(\?|$)/i.test(normalizedPath)
  if (!requiresQueryToken) {
    return rawUrl
  }

  const tenant = getTenantAccessProfile()
  const params: Record<string, string> = { authToken: token }
  if (tenant.allowedStates) {
    params.state = tenant.stateCode
  }

  const separator = rawUrl.includes('?') ? '&' : '?'
  const queryString = Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&')
  return `${rawUrl}${separator}${queryString}`
}

export interface Course {
  id: number
  name: string
  ceb_course_id?: string
  state?: string
  total_enrolled?: number
  total_completed?: number
}

export interface NcScheduledClass {
  id: string
  date: string
  startsAt: string | null
  instructorName: string | null
  moderatorName?: string | null
  scheduledTitle?: string
  courseId?: number
  courseName?: string
  matchStatus: 'matched' | 'ambiguous' | 'unmatched'
  candidates?: Array<{ id: number; name: string }>
  enrollmentCount: number | null
  enrollmentScope?: string
  enrollmentCheckedAt?: string
  instructorAvailable?: boolean
  sendLeadMinutes?: number
}

export interface NcUpcomingClassesResponse {
  source: string
  generatedAt: string
  classes: NcScheduledClass[]
}

export interface Student {
  user_id: number
  first_name: string
  last_name: string
  email: string
  license_number?: string
  licensee_profession?: string
  date_completed?: string
  // Actual license from ExceedCE (before any test override)
  exceedce_license?: string
  exceedce_profession?: string
}

export type ReportStatus = 'reported' | 'failed' | 'skipped' | 'dry_run' | 'not_reported'

export interface CompletedEntry {
  id: string
  course_id: number
  course_name: string
  ceb_course_id: string | null
  state: string
  user_id: number | null
  first_name: string
  last_name: string
  full_name: string
  email: string
  license_number: string
  licensee_profession: string
  date_completed: string | null
  date_completed_iso: string | null
  // CE Broker reporting status joined from the submissions ledger
  report_status?: ReportStatus
  report_raw_status?: string | null
  reported_at?: string | null
  report_message?: string | null
  report_error_code?: string | null
  report_key?: string | null
}

export interface CompletedEntriesResponse {
  entries: CompletedEntry[]
  total: number
  unique_users?: number
  courses_in_result?: number
  courses_scanned: number
  page?: number
  perPage?: number
  totalPages?: number
  report_status_counts?: Partial<Record<ReportStatus, number>>
}

export interface PaginatedResponse<T> {
  items: T[]
  total: number
  page: number
  perPage: number
  totalPages: number
}

function normalizePaginatedResponse<T>(
  payload: unknown,
  fallbackPage = 1,
  fallbackPerPage = 20
): PaginatedResponse<T> {
  if (Array.isArray(payload)) {
    const total = payload.length
    const perPage = Math.max(1, fallbackPerPage)
    const totalPages = Math.max(1, Math.ceil(total / perPage))
    const page = Math.min(Math.max(1, fallbackPage), totalPages)
    const start = (page - 1) * perPage

    return {
      items: (payload as T[]).slice(start, start + perPage),
      total,
      page,
      perPage,
      totalPages,
    }
  }

  const maybe = payload as Partial<PaginatedResponse<T>> | null
  const items = Array.isArray(maybe?.items) ? maybe.items : []
  const total = Number(maybe?.total)
  const page = Number(maybe?.page)
  const perPage = Number(maybe?.perPage)
  const totalPages = Number(maybe?.totalPages)

  return {
    items,
    total: Number.isFinite(total) ? total : items.length,
    page: Number.isFinite(page) && page > 0 ? page : fallbackPage,
    perPage: Number.isFinite(perPage) && perPage > 0 ? perPage : fallbackPerPage,
    totalPages: Number.isFinite(totalPages) && totalPages > 0 ? totalPages : 1,
  }
}

export interface SubmissionEntry {
  key: string
  ceb_course_id: string
  exceed_course_id: number
  exceed_course_name: string
  state: string
  student: Student
  submission: {
    attempted_at: string
    status: string
    httpStatus?: number
    error_code?: string | null
    error_message?: string | null
    licensee_name_matched?: string
    raw_response?: string
    xml_sent?: string
    reason?: string
  }
}

export interface DashboardStats {
  total_courses: number
  total_submissions: number
  successful_submissions: number
  failed_submissions: number
  skipped_submissions: number
  dry_run_submissions: number
  duplicate_submissions: number
  repeat_students?: number
  one_time_students?: number
}


export interface PipelineConfig {
  mode: 'test' | 'live'
  dry_run: boolean
  provider_id: string
  sc_profession: string
  default_profession: string
}

export interface PipelineStatus {
  is_running: boolean
  current_course?: string
  current_student?: number
  total_students?: number
  progress?: number
}

interface FetchApiOptions extends RequestInit {
  timeoutMs?: number
}

interface ResponseCacheEntry {
  value: unknown
  expiresAt: number
}

const DEFAULT_GET_CACHE_TTL_MS = Math.max(
  1000,
  Number((import.meta.env.VITE_GET_CACHE_TTL_MS as string | undefined) ?? 12000)
)

const GET_CACHE_OVERRIDES_MS: Array<{ test: RegExp; ttlMs: number }> = [
  { test: /^\/sales\/(dashboard|analytics|revenue)(\?|$)/, ttlMs: 15000 },
  { test: /^\/sales\/(orders|customers|reports)(\?|$)/, ttlMs: 30000 },
  { test: /^\/sales\/sync\/(logs|failures)(\?|$)/, ttlMs: 20000 },
  { test: /^\/notifications(\?|$)/, ttlMs: 5000 },
  { test: /^\/pipeline\/flow(\?|$)/, ttlMs: 0 },
  { test: /^\/roster-pipeline\/scheduler(\?|$)/, ttlMs: 0 },
]

const inFlightGetRequests = new Map<string, Promise<unknown>>()
const responseGetCache = new Map<string, ResponseCacheEntry>()

function getCacheTtlMs(endpoint: string): number {
  const override = GET_CACHE_OVERRIDES_MS.find((entry) => entry.test.test(endpoint))
  return override ? override.ttlMs : DEFAULT_GET_CACHE_TTL_MS
}

function getRequestCacheKey(endpoint: string): string {
  const tenant = getTenantAccessProfile()
  const token = getAccessToken() || 'anonymous'
  return `${tenant.stateCode}:${token}:${endpoint}`
}

function readCachedResponse<T>(cacheKey: string): T | null {
  const entry = responseGetCache.get(cacheKey)
  if (!entry) return null
  if (entry.expiresAt <= Date.now()) {
    responseGetCache.delete(cacheKey)
    return null
  }
  return entry.value as T
}

function writeCachedResponse(cacheKey: string, endpoint: string, value: unknown): void {
  responseGetCache.set(cacheKey, {
    value,
    expiresAt: Date.now() + getCacheTtlMs(endpoint),
  })
}

export function invalidateApiCache(endpointPrefix?: string): void {
  if (!endpointPrefix) {
    responseGetCache.clear()
    return
  }

  for (const key of responseGetCache.keys()) {
    if (key.includes(endpointPrefix)) {
      responseGetCache.delete(key)
    }
  }
}

function getTenantHeaders(): Record<string, string> {
  const tenant = getTenantAccessProfile()
  const token = getAccessToken()
  return {
    'x-dashboard-state': tenant.stateCode,
    'x-dashboard-scope': tenant.isSuperAdmin ? 'global' : 'state',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }
}

export function authFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  for (const [key, value] of Object.entries(getTenantHeaders())) {
    if (!headers.has(key)) headers.set(key, value)
  }
  return fetch(url, { ...init, headers })
}

function withCallerAbort<T>(promise: Promise<T>, signal?: AbortSignal | null): Promise<T> {
  if (!signal) return promise
  if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'))
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'))
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
  })
}

async function fetchApi<T>(endpoint: string, options?: FetchApiOptions): Promise<T> {
  const token = getAccessToken()
  if (!token) {
    throw new Error('AUTH_REQUIRED')
  }

  const method = String(options?.method || 'GET').toUpperCase()
  const cacheable = method === 'GET' && !options?.body
  const cacheKey = cacheable ? getRequestCacheKey(endpoint) : null

  if (cacheable && cacheKey) {
    const cached = readCachedResponse<T>(cacheKey)
    if (cached !== null) {
      return cached
    }

    const pending = inFlightGetRequests.get(cacheKey)
    if (pending) {
      return withCallerAbort(pending as Promise<T>, options?.signal)
    }
  }

  const controller = new AbortController()
  // Shared (deduped) GETs must not be cancelled by one caller; callers detach via withCallerAbort.
  const externalSignal = cacheable ? undefined : options?.signal
  const onExternalAbort = () => controller.abort()
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort()
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true })
    }
  }
  const timeoutMs = Math.max(1000, Number(options?.timeoutMs ?? DEFAULT_API_TIMEOUT_MS))
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs)

  const requestPromise = (async () => {
    let response: Response
    try {
      response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        method,
        cache: 'no-store',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...getTenantHeaders(),
          ...options?.headers,
        },
      })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new Error(`API timeout after ${timeoutMs}ms`)
      }
      throw error
    } finally {
      window.clearTimeout(timeoutId)
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort)
      }
    }

    if (!response.ok) {
      if (response.status === 401) {
        signOut()
        invalidateApiCache()
        throw new Error('AUTH_REQUIRED')
      }
      const errorBody = await response.json().catch(() => null) as { error?: unknown } | null
      const serverMessage = typeof errorBody?.error === 'string' && errorBody.error.length <= 300 ? errorBody.error : ''
      throw new Error(serverMessage || `API error: ${response.status} ${response.statusText}`)
    }

    const payload = await response.json() as T
    if (cacheable && cacheKey) {
      writeCachedResponse(cacheKey, endpoint, payload)
    } else {
      invalidateApiCache()
    }
    return payload
  })()

  if (cacheable && cacheKey) {
    const shared = requestPromise.finally(() => {
      inFlightGetRequests.delete(cacheKey)
    })
    shared.catch(() => {})
    inFlightGetRequests.set(cacheKey, shared as Promise<unknown>)
    return withCallerAbort(shared, options?.signal)
  }

  return requestPromise
}

export async function getNcUpcomingClasses(): Promise<NcUpcomingClassesResponse> {
  return fetchApi<NcUpcomingClassesResponse>('/nc-class-rosters/upcoming', { timeoutMs: 60000 })
}

export async function saveClassInstructorSettings(
  classType: 'nc' | 'instructor',
  classId: string,
  available: boolean,
  mailLeadHours: number
): Promise<{ classType: 'nc' | 'instructor'; classId: string; instructorAvailable: boolean; mailLeadHours: number }> {
  return fetchApi('/class-instructor-availability', {
    method: 'POST',
    body: JSON.stringify({ classType, classId, available, mailLeadHours }),
  })
}

export interface InstructorUpcomingClass {
  courseId: number
  courseName: string
  instructorId: 'donald-croteau' | 'cheryl-crawford'
  instructorName: string
  instructorEmail: string
  startsAt: string | null
  sendLeadMinutes: number
  enrollmentCount: number | null
  enrollmentCheckedAt: string | null
  enrollmentError?: string
  scheduleStatus: 'scheduled' | 'date-not-found-in-title'
  instructorAvailable?: boolean
}

export async function getInstructorUpcomingClasses(
  instructorId: InstructorUpcomingClass['instructorId']
): Promise<InstructorUpcomingClass[]> {
  const query = new URLSearchParams({ instructorId })
  const response = await fetchApi<{ classes: InstructorUpcomingClass[] }>(`/instructor-class-rosters/upcoming?${query.toString()}`, { timeoutMs: 60000 })
  return response.classes || []
}

export interface CourseEvaluationRecord {
  id?: number | string
  courseId?: number | string
  userdisplayName?: string
  courseName?: string
  course?: string | { id?: number | string; name?: string; title?: string }
  course_name?: string
  course_title?: string
  rating?: number | string
  reviews?: string | null
  review?: string | null
  created_at?: string
  submissionDate?: string
}

export interface CourseEvaluationsResponse {
  records: CourseEvaluationRecord[]
  total: number
  truncated: boolean
  enrollmentByCourse?: Record<string, {
    enrolled: number
    completed: number
  }>
}

export interface CourseSeatTimeAverage {
  courseId?: number
  courseName?: string
  averageMinutes: number | null
  completedLearners: number
  learnersWithTime: number
  learners: Array<{
    name: string
    status: string
    timeSpent: string
  }>
}

export interface CourseSeatTimeResponse {
  averagesByCourse: Record<string, CourseSeatTimeAverage>
  failedCourseIds: string[]
}

export async function getCourseEvaluations(refresh = false): Promise<CourseEvaluationsResponse> {
  const endpoint = `/sales/course-evaluations${refresh ? '?refresh=true' : ''}`
  if (refresh) invalidateApiCache('/sales/course-evaluations')
  return fetchApi<CourseEvaluationsResponse>(endpoint, { timeoutMs: 180000 })
}

export async function getCourseSeatTimeAverages(refresh = false): Promise<CourseSeatTimeResponse> {
  const endpoint = `/sales/course-evaluations/seat-time${refresh ? '?refresh=true' : ''}`
  if (refresh) invalidateApiCache('/sales/course-evaluations/seat-time')
  return fetchApi<CourseSeatTimeResponse>(endpoint, { timeoutMs: 300000 })
}

export interface SurveyCourse {
  courseId: number
  courseName: string
  moduleId: number
  surveyName: string
  count: number
}

export interface SurveyReportResponse {
  courseId: number
  moduleId: number
  courseName: string
  surveyName: string
  total: number
  questions: string[]
  responses: Array<{ id: string; name: string; email: string; date: string; answers: Record<string, string> }>
}

export async function getSurveyCourses(refresh = false): Promise<SurveyCourse[]> {
  const endpoint = `/sales/course-evaluations/survey-courses${refresh ? '?refresh=true' : ''}`
  if (refresh) invalidateApiCache(endpoint)
  const response = await fetchApi<{ courses: SurveyCourse[] }>(endpoint, { timeoutMs: 120000 })
  return response.courses || []
}

export async function getSurveyReport(courseId: number, moduleId: number, refresh = false): Promise<SurveyReportResponse> {
  const query = new URLSearchParams({ courseId: String(courseId), moduleId: String(moduleId), ...(refresh ? { refresh: 'true' } : {}) })
  const endpoint = `/sales/course-evaluations/survey-report?${query.toString()}`
  if (refresh) invalidateApiCache(endpoint)
  return fetchApi<SurveyReportResponse>(endpoint, { timeoutMs: 180000 })
}

export interface CouponItem {
  id: number | null
  code: string
  type: string
  value: number | null
  discountFormatted: string
  totalLimit: string | number
  expiredAt: string | null
  status: 'active' | 'expired' | 'archived'
  usageCount: number
  totalRevenue: number
  totalDiscount: number
  firstUsed: string | null
  lastUsed: string | null
}

export interface CouponSummary {
  totalCoupons: number
  activeCoupons: number
  expiredCoupons: number
  archivedCoupons: number
  usedCoupons: number
  unusedCoupons: number
  totalRedemptions: number
  totalRevenue: number
  totalDiscounts: number
}

export interface CouponsReportResponse {
  summary: CouponSummary
  coupons: CouponItem[]
  fetchedAt: string
}

export interface CouponOrder {
  id: string
  aomOrderId: string | null
  orderDate: string | null
  status: string
  paymentStatus: string
  subTotal: number
  total: number
  discountAmount: number
  couponUsed: string
  customerName: string
  customerEmail: string
  state: string
  items: string
}

export interface CouponOrdersResponse {
  code: string
  totalOrders: number
  orders: CouponOrder[]
}

export async function getCouponsReport(params?: {
  fromDate?: string
  toDate?: string
  search?: string
  refresh?: boolean
}): Promise<CouponsReportResponse> {
  const searchParams = new URLSearchParams()
  if (params?.fromDate) searchParams.set('fromDate', params.fromDate)
  if (params?.toDate) searchParams.set('toDate', params.toDate)
  if (params?.search) searchParams.set('search', params.search)
  if (params?.refresh) searchParams.set('refresh', 'true')
  const endpoint = `/sales/coupons${searchParams.toString() ? `?${searchParams.toString()}` : ''}`
  if (params?.refresh) invalidateApiCache('/sales/coupons')
  return fetchApi<CouponsReportResponse>(endpoint, { timeoutMs: 45000 })
}

export async function getCouponOrders(code: string, params?: {
  fromDate?: string
  toDate?: string
  limit?: number
}): Promise<CouponOrdersResponse> {
  const searchParams = new URLSearchParams()
  if (params?.fromDate) searchParams.set('fromDate', params.fromDate)
  if (params?.toDate) searchParams.set('toDate', params.toDate)
  if (params?.limit) searchParams.set('limit', String(params.limit))
  const endpoint = `/sales/coupons/${encodeURIComponent(code)}/orders${searchParams.toString() ? `?${searchParams.toString()}` : ''}`
  return fetchApi<CouponOrdersResponse>(endpoint, { timeoutMs: 30000 })
}

export interface QuizOption {
  id: string
  name: string
}

export interface QuizCourseOption {
  id: string
  name: string
}

export interface LowAccuracyQuizQuestion {
  id: string
  quizId: string
  quizName: string
  question: string
  correctPercentage: number
  difficulty: string | null
  options?: Array<{
    id: string
    text: string
    isCorrect: boolean | null
    responseCount: number | null
    selectionPercentage: number | null
  }>
  totalResponses?: number | null
  correctAnswer?: string | null
}

export interface LowAccuracyQuiz {
  id: string | number
  name: string
  questions: LowAccuracyQuizQuestion[]
}

export interface LowAccuracyQuizQuestionsResponse {
  questions: LowAccuracyQuizQuestion[]
  quizzes: LowAccuracyQuiz[]
  threshold: number
  quizCount: number
  questionCount: number
  totalQuizzes?: number
  unscoredQuestionCount: number
  failedQuizCount: number
  cursor: number
  nextCursor: number | null
  hasNextPage: boolean
}

export async function getQuizOptions(refresh = false, courseId = 'all'): Promise<QuizOption[]> {
  const query = new URLSearchParams({ courseId, ...(refresh ? { refresh: 'true' } : {}) })
  const endpoint = `/sales/quiz-questions/quizzes?${query.toString()}`
  if (refresh) invalidateApiCache(endpoint)
  const response = await fetchApi<{ quizzes: QuizOption[] }>(endpoint, { timeoutMs: 60000 })
  return response.quizzes || []
}

export async function getQuizCourseOptions(refresh = false): Promise<QuizCourseOption[]> {
  if (refresh) invalidateApiCache('/sales/quiz-questions/courses')
  const endpoint = `/sales/quiz-questions/courses${refresh ? '?refresh=true' : ''}`
  const response = await fetchApi<{ courses: QuizCourseOption[] }>(endpoint, { timeoutMs: 60000 })
  return response.courses || []
}

export async function getLowAccuracyQuizQuestions(
  quizId = 'all',
  cursor = 0,
  refresh = false,
  courseId = 'all',
  fromDate?: string,
  toDate?: string,
  threshold: number | string = 100
): Promise<LowAccuracyQuizQuestionsResponse> {
  const query = new URLSearchParams({
    quizId,
    cursor: String(cursor),
    threshold: String(threshold),
    courseId,
    ...(fromDate ? { fromDate } : {}),
    ...(toDate ? { toDate } : {}),
    ...(refresh ? { refresh: 'true' } : {}),
  })
  const endpoint = `/sales/quiz-questions?${query.toString()}`
  if (refresh) invalidateApiCache(endpoint)
  return fetchApi<LowAccuracyQuizQuestionsResponse>(endpoint, { timeoutMs: 300000 })
}

export async function getQuizQuestionDetail(questionId: string): Promise<Pick<LowAccuracyQuizQuestion, 'question' | 'options' | 'totalResponses' | 'correctAnswer'>> {
  return fetchApi<Pick<LowAccuracyQuizQuestion, 'question' | 'options' | 'totalResponses' | 'correctAnswer'>>(`/sales/quiz-questions/${encodeURIComponent(questionId)}`, { timeoutMs: 60000 })
}

export interface ClassEmailPreview {
  subject: string
  to: string[]
  cc: string[]
  html: string
  attachments: Array<{ filename: string; sizeBytes: number }>
  hasRecipient: boolean
  classTitle: string
}

export async function getNcClassEmailPreview(entryId: string): Promise<ClassEmailPreview> {
  const response = await fetchApi<{ preview: ClassEmailPreview }>(
    `/nc-class-rosters/${encodeURIComponent(entryId)}/email-preview`,
    { timeoutMs: 60000 },
  )
  return response.preview
}

export async function getInstructorClassEmailPreview(
  instructorId: InstructorUpcomingClass['instructorId'],
  courseId: number,
): Promise<ClassEmailPreview> {
  const response = await fetchApi<{ preview: ClassEmailPreview }>(
    `/instructor-class-rosters/${encodeURIComponent(instructorId)}/${courseId}/email-preview`,
    { timeoutMs: 60000 },
  )
  return response.preview
}

export async function downloadNcClassRoster(entryId: string): Promise<Blob> {
  if (!getAccessToken()) throw new Error('AUTH_REQUIRED')
  const response = await fetch(`${API_BASE}/nc-class-rosters/${encodeURIComponent(entryId)}/roster.xlsx`, {
    method: 'GET',
    cache: 'no-store',
    headers: getTenantHeaders(),
  })
  if (!response.ok) {
    if (response.status === 401) {
      signOut()
      invalidateApiCache()
      throw new Error('AUTH_REQUIRED')
    }
    throw new Error(`Roster download failed: ${response.status}`)
  }
  return response.blob()
}

export async function downloadInstructorClassRoster(
  instructorId: InstructorUpcomingClass['instructorId'],
  courseId: number
): Promise<Blob> {
  if (!getAccessToken()) throw new Error('AUTH_REQUIRED')
  const response = await fetch(`${API_BASE}/instructor-class-rosters/${encodeURIComponent(instructorId)}/${courseId}/roster.xlsx`, {
    method: 'GET',
    cache: 'no-store',
    headers: getTenantHeaders(),
  })
  if (!response.ok) {
    if (response.status === 401) {
      signOut()
      invalidateApiCache()
      throw new Error('AUTH_REQUIRED')
    }
    throw new Error(`Roster download failed: ${response.status}`)
  }
  return response.blob()
}

export async function prefetchSuperAdminSidebarData(): Promise<void> {
  const tenant = getTenantAccessProfile()
  if (!tenant.isSuperAdmin) return

  const endpoints = [
    '/sales/dashboard',
    '/sales/orders?page=1&perPage=20',
    '/sales/customers?page=1&perPage=20',
    '/sales/analytics',
    '/sales/reports?page=1&perPage=50',
    '/sales/sync/logs?page=1&perPage=20',
    '/sales/sync/failures?page=1&perPage=20&unresolvedOnly=true',
    '/notifications?limit=10',
  ]

  await Promise.allSettled(endpoints.map((endpoint) => fetchApi<unknown>(endpoint, { timeoutMs: 12000 })))
}

export interface AdminOverview {
  totalUsers: number
  totalStates: number
  totalSubmissions: number
  successfulSubmissions: number
  failedSubmissions: number
  stateBreakdown: Array<{
    state: string
    users: number
    submissions: number
    successful: number
    failed: number
  }>
}

export interface DashboardUserListItem {
  id: number
  username: string
  state: string
  role: string
  is_active: boolean
  last_login_at: string | null
  created_at: string | null
}

// Dashboard
// Optional inclusive YYYY-MM-DD range for the Dashboard tab; submissions are dated by when they were reported.
export interface DashboardDateRange {
  fromDate?: string
  toDate?: string
}

function dashboardRangeQuery(range?: DashboardDateRange, extra: Record<string, string | number> = {}): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(extra)) params.set(key, String(value))
  if (range?.fromDate) params.set('fromDate', range.fromDate)
  if (range?.toDate) params.set('toDate', range.toDate)
  const query = params.toString()
  return query ? `?${query}` : ''
}

export async function getDashboardStats(range?: DashboardDateRange): Promise<DashboardStats> {
  return fetchApi<DashboardStats>(`/dashboard/stats${dashboardRangeQuery(range)}`)
}

// Courses
export async function getAllCourses(): Promise<Course[]> {
  return fetchApi<Course[]>('/courses')
}

export async function getSCCourses(): Promise<Course[]> {
  return fetchApi<Course[]>('/courses/sc')
}

export async function getTenantCourses(): Promise<Course[]> {
  return fetchApi<Course[]>('/courses/sc')
}

export async function getTenantCoursesWithSignal(
  signal?: AbortSignal,
  stateCode?: string,
  timeoutMs?: number
): Promise<Course[]> {
  const params = new URLSearchParams()
  const scopedState = (stateCode || getTenantAccessProfile().stateCode || '').trim()
  if (scopedState) {
    params.set('state', scopedState)
  }
  const query = params.toString()
  return fetchApi<Course[]>(`/courses/sc${query ? `?${query}` : ''}`, {
    signal,
    timeoutMs,
  })
}

export async function getSCCoursesPaginated(options?: {
  page?: number
  perPage?: number
  search?: string
}): Promise<PaginatedResponse<Course>> {
  const params = new URLSearchParams()
  if (options?.page) params.set('page', String(options.page))
  if (options?.perPage) params.set('perPage', String(options.perPage))
  if (options?.search) params.set('search', options.search)

  const query = params.toString()
  const raw = await fetchApi<PaginatedResponse<Course> | Course[]>(`/courses/sc${query ? `?${query}` : ''}`)
  return normalizePaginatedResponse<Course>(raw, options?.page || 1, options?.perPage || 20)
}

export async function getCourseCompletions(courseId: number): Promise<Student[]> {
  return fetchApi<Student[]>(`/courses/${courseId}/completions`)
}

export interface ManagedCourse {
  name: string
  id_course: string
  state: string
  exceed_course_id: number | null
  source: 'seed' | 'manual' | string
  added_by: string | null
  added_at: string | null
  removed_by: string | null
  removed_at: string | null
  in_catalog: boolean | null
}

export interface ManagedCoursesResponse {
  state: string
  state_name: string
  catalog_available: boolean
  courses: ManagedCourse[]
  removed: ManagedCourse[]
}

export interface CatalogCourseCandidate {
  id: number
  name: string
  suggested: boolean
}

export async function getManagedCourses(): Promise<ManagedCoursesResponse> {
  return fetchApi<ManagedCoursesResponse>('/courses/managed', { timeoutMs: 30000 })
}

export async function getCourseCatalogCandidates(): Promise<CatalogCourseCandidate[]> {
  const response = await fetchApi<{ candidates: CatalogCourseCandidate[] }>('/courses/catalog-candidates', { timeoutMs: 30000 })
  return response.candidates || []
}

export async function addManagedCourse(payload: {
  name: string
  id_course: string
  exceed_course_id?: number | null
}): Promise<{ success: boolean; course: ManagedCourse }> {
  return fetchApi('/courses/managed', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function removeManagedCourse(name: string): Promise<{ success: boolean; course: ManagedCourse }> {
  return fetchApi('/courses/managed/remove', {
    method: 'POST',
    body: JSON.stringify({ name }),
  })
}

export async function getCourseCompletionsPaginated(
  courseId: number,
  options?: { page?: number; perPage?: number }
): Promise<PaginatedResponse<Student>> {
  const params = new URLSearchParams()
  if (options?.page) params.set('page', String(options.page))
  if (options?.perPage) params.set('perPage', String(options.perPage))

  const query = params.toString()
  const raw = await fetchApi<PaginatedResponse<Student> | Student[]>(`/courses/${courseId}/completions${query ? `?${query}` : ''}`)
  return normalizePaginatedResponse<Student>(raw, options?.page || 1, options?.perPage || 20)
}

export async function getCompletedEntries(filters?: {
  courseId?: number
  fromDate?: string
  toDate?: string
  search?: string
  resolveProfession?: boolean
  allStates?: boolean
  rawFields?: boolean
  page?: number
  perPage?: number
  refresh?: boolean
  timeoutMs?: number
  reportStatus?: ReportStatus | 'all'
}): Promise<CompletedEntriesResponse> {
  const params = new URLSearchParams()

  if (filters?.courseId) params.set('courseId', String(filters.courseId))
  if (filters?.fromDate) params.set('fromDate', filters.fromDate)
  if (filters?.toDate) params.set('toDate', filters.toDate)
  if (filters?.search) params.set('search', filters.search)
  if (filters?.resolveProfession) params.set('resolveProfession', String(filters.resolveProfession))
  if (filters?.rawFields) params.set('rawFields', 'true')
  if (filters?.page) params.set('page', String(filters.page))
  if (filters?.perPage) params.set('perPage', String(filters.perPage))
  if (filters?.refresh) params.set('refresh', 'true')
  if (filters?.reportStatus && filters.reportStatus !== 'all') params.set('reportStatus', filters.reportStatus)
  // Put the active state in the URL so the browser caches each state separately and a
  // state switch never reuses another state's cached response.
  params.set('state', filters?.allStates ? 'ALL' : getTenantAccessProfile().stateCode)

  const query = params.toString()
  return fetchApi<CompletedEntriesResponse>(`/completions${query ? `?${query}` : ''}`, {
    timeoutMs: filters?.timeoutMs,
  })
}

// Submissions
export async function getSubmissions(): Promise<SubmissionEntry[]> {
  return fetchApi<SubmissionEntry[]>('/submissions')
}

export async function getSubmissionsPaginated(options?: {
  page?: number
  perPage?: number
  search?: string
  status?: string
}): Promise<PaginatedResponse<SubmissionEntry>> {
  const params = new URLSearchParams()
  if (options?.page) params.set('page', String(options.page))
  if (options?.perPage) params.set('perPage', String(options.perPage))
  if (options?.search) params.set('search', options.search)
  if (options?.status && options.status !== 'all') params.set('status', options.status)

  const query = params.toString()
  const raw = await fetchApi<PaginatedResponse<SubmissionEntry> | SubmissionEntry[]>(`/submissions${query ? `?${query}` : ''}`)
  return normalizePaginatedResponse<SubmissionEntry>(raw, options?.page || 1, options?.perPage || 20)
}

export async function getSubmissionStats(): Promise<DashboardStats> {
  return fetchApi<DashboardStats>('/submissions/stats')
}

// Re-lookup profession for a single license
export interface RelookupProfessionResult {
  success: boolean
  licenseNumber: string
  profession?: { code: string; name: string }
  multiple?: boolean
  professions?: Array<{ code: string; name: string; id?: number }>
  entriesUpdated?: number
  message?: string
}

export async function relookupProfession(licenseNumber: string): Promise<RelookupProfessionResult> {
  return fetchApi<RelookupProfessionResult>('/submissions/relookup-profession', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ licenseNumber }),
  })
}

// Batch re-lookup all professions
export interface BatchRelookupResult {
  success: boolean
  total: number
  successful: number
  failed: number
  multiple: number
  updated: Array<{ license: string; profession: string; entriesUpdated: number }>
  errors: Array<{ license: string; error: string }>
}

export async function relookupAllProfessions(): Promise<BatchRelookupResult> {
  return fetchApi<BatchRelookupResult>('/submissions/relookup-all-professions', {
    method: 'POST',
    timeoutMs: 300000, // 5 minutes for batch operation
  })
}

// Recent activity
export interface RecentActivity {
  student: string
  course: string
  status: string
  time: string
  error_message: string | null
}

export async function getRecentActivity(limit: number = 10, range?: DashboardDateRange): Promise<RecentActivity[]> {
  return fetchApi<RecentActivity[]>(`/submissions/recent${dashboardRangeQuery(range, { limit })}`)
}

// Submission trends
export interface SubmissionTrend {
  date: string
  fullDate: string
  submissions: number
  successful: number
}

export async function getSubmissionTrend(days: number = 7, range?: DashboardDateRange): Promise<SubmissionTrend[]> {
  return fetchApi<SubmissionTrend[]>(`/submissions/trend${dashboardRangeQuery(range, { days })}`)
}

// Course breakdown
export interface CourseBreakdown {
  name: string
  completions: number
  submitted: number
}

export async function getCourseBreakdown(range?: DashboardDateRange): Promise<CourseBreakdown[]> {
  return fetchApi<CourseBreakdown[]>(`/courses/breakdown${dashboardRangeQuery(range)}`)
}

// Notifications
export interface Notification {
  id: number
  type: 'success' | 'error' | 'warning' | 'info'
  title: string
  message: string
  timestamp: string
  read: boolean
  link?: string
}

export async function getNotifications(limit: number = 10): Promise<Notification[]> {
  return fetchApi<Notification[]>(`/notifications?limit=${limit}`)
}

export async function markNotificationsRead(ids: number[]): Promise<{ success: boolean; readIds: number[] }> {
  return fetchApi<{ success: boolean; readIds: number[] }>('/notifications/mark-read', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  })
}

export async function markAllNotificationsRead(): Promise<{ success: boolean; readIds: number[] }> {
  return fetchApi<{ success: boolean; readIds: number[] }>('/notifications/mark-all-read', {
    method: 'POST',
  })
}

export async function clearAllNotifications(): Promise<{ success: boolean; clearedUntil: string }> {
  return fetchApi<{ success: boolean; clearedUntil: string }>('/notifications/clear-all', {
    method: 'POST',
  })
}

// Pipeline
export async function getPipelineConfig(): Promise<PipelineConfig> {
  return fetchApi<PipelineConfig>('/pipeline/config')
}

export async function updatePipelineConfig(config: Partial<PipelineConfig>): Promise<PipelineConfig> {
  return fetchApi<PipelineConfig>('/pipeline/config', {
    method: 'PUT',
    body: JSON.stringify(config),
  })
}

export async function getPipelineStatus(): Promise<PipelineStatus> {
  return fetchApi<PipelineStatus>('/pipeline/status')
}

export async function getAdminOverview(): Promise<AdminOverview> {
  return fetchApi<AdminOverview>('/admin/overview')
}

export async function getDashboardUsers(): Promise<DashboardUserListItem[]> {
  return fetchApi<DashboardUserListItem[]>('/admin/users')
}

export interface RosterPipelineEntry {
  id: string
  user_id: number | null
  first_name: string
  last_name: string
  email: string
  course_id: number | null
  course_name: string
  licenseNumber: string
  completion_date: string | null
}

export interface RosterEntriesResponse {
  total: number
  entries: RosterPipelineEntry[]
  page?: number
  perPage?: number
  totalPages?: number
}

export interface RosterPostSummary {
  successful: number
  failed: number
  skipped: number
}

export interface RosterVerificationStatus {
  required: boolean
  source: string | null
  reason: string | null
  provider: string | null
  detectedAt: string | null
  instructions: string | null
  resolvedAt: string | null
}

export async function getRosterPipelineEntries(filters?: {
  sinceDate?: string
  fromDate?: string
  toDate?: string
  courseIds?: number[]
  page?: number
  perPage?: number
}): Promise<RosterEntriesResponse> {
  const params = new URLSearchParams()
  if (filters?.sinceDate) params.set('sinceDate', filters.sinceDate)
  if (filters?.fromDate) params.set('fromDate', filters.fromDate)
  if (filters?.toDate) params.set('toDate', filters.toDate)
  if (filters?.courseIds && filters.courseIds.length > 0) {
    params.set('courseIds', filters.courseIds.join(','))
  }
  if (filters?.page) params.set('page', String(filters.page))
  if (filters?.perPage) params.set('perPage', String(filters.perPage))

  const query = params.toString()
  return fetchApi<RosterEntriesResponse>(`/roster-pipeline/entries${query ? `?${query}` : ''}`)
}

export async function postSelectedRosterEntries(payload: {
  entries: RosterPipelineEntry[]
  dryRun?: boolean
  commit?: boolean
  submissionMode?: 'api' | 'browser'
  apiVariant?: 'xml' | 'v2'
  timeoutMs?: number
  providerId?: string
  uploadKey?: string
  endpoint?: string
  v2Endpoint?: string
  v2BearerToken?: string
}): Promise<{ message: string; summary: RosterPostSummary }> {
  const { timeoutMs, ...body } = payload
  return fetchApi<{ message: string; summary: RosterPostSummary }>('/roster-pipeline/post-selected', {
    method: 'POST',
    body: JSON.stringify(body),
    timeoutMs,
  })
}

export async function getRosterVerificationStatus(): Promise<RosterVerificationStatus> {
  return fetchApi<RosterVerificationStatus>('/roster-pipeline/verification-status')
}

export type RosterGateKey = 'sendEmails' | 'upload' | 'commit'

export interface RosterSchedulerLastRun {
  trigger: 'scheduled' | 'run-now' | string
  status: string
  message: string | null
  startedAt: string
  completedAt?: string
  fromDate?: string
  toDate?: string
  dryRun?: boolean
  gates?: Partial<Record<RosterGateKey, boolean>>
  successful?: number
  failed?: number
  skipped?: number
}

export interface RosterSchedulerStatus {
  stateCode?: string
  enabled: boolean
  schedule: string
  timeZone?: string
  dryRun: boolean
  lookbackDays?: number
  gateKey?: RosterGateKey | null
  gates?: Partial<Record<RosterGateKey, boolean>>
  nextRun: string | null
  isRunning: boolean
  runningTrigger?: string | null
  lastRun: string | null
  lastRunDetails?: RosterSchedulerLastRun | null
  updatedAt?: string | null
  updatedBy?: string | null
}

export async function getRosterPipelineSchedulerStatus(
  signal?: AbortSignal,
  timeoutMs?: number
): Promise<RosterSchedulerStatus> {
  return fetchApi<RosterSchedulerStatus>('/roster-pipeline/scheduler', {
    signal,
    timeoutMs,
  })
}

// Saves the active state's scheduler settings; scheduled runs use exactly what is saved here.
export async function updateRosterSchedulerSettings(patch: {
  enabled?: boolean
  schedule?: string
  dryRun?: boolean
  lookbackDays?: number
  gates?: Partial<Record<RosterGateKey, boolean>>
}): Promise<RosterSchedulerStatus> {
  const data = await fetchApi<{ success: boolean; status: RosterSchedulerStatus }>('/roster-pipeline/scheduler/update', {
    method: 'POST',
    body: JSON.stringify(patch),
  })
  return data.status
}

export async function getRosterPipelineHistory(options?: {
  page?: number
  perPage?: number
  signal?: AbortSignal
  timeoutMs?: number
}): Promise<{ items: unknown[]; total: number; page: number; perPage: number; totalPages: number }> {
  const params = new URLSearchParams()
  if (options?.page) params.set('page', String(options.page))
  if (options?.perPage) params.set('perPage', String(options.perPage))
  const query = params.toString()

  const payload = await fetchApi<{
    items?: unknown[]
    total?: number
    page?: number
    perPage?: number
    totalPages?: number
  }>(`/roster-pipeline/history${query ? `?${query}` : ''}`, {
    signal: options?.signal,
    timeoutMs: options?.timeoutMs,
  })

  const items = Array.isArray(payload.items) ? payload.items : []

  return {
    items,
    total: Number(payload.total) || items.length,
    page: Number(payload.page) || options?.page || 1,
    perPage: Number(payload.perPage) || options?.perPage || 10,
    totalPages: Number(payload.totalPages) || 1,
  }
}

export async function resolveRosterVerification(): Promise<{ success: boolean; verification: RosterVerificationStatus }> {
  return fetchApi<{ success: boolean; verification: RosterVerificationStatus }>('/roster-pipeline/verification/resolve', {
    method: 'POST',
  })
}

export interface HawaiiPortalCourse {
  id: string
  course_number: string
  title: string
  status: string
  start_date: string | null
  end_date: string | null
  biennium: string | null
  is_closed: boolean
  can_reopen: boolean
}

export interface ReopenHawaiiCourseResult {
  success: boolean
  course_id: string
  course_number: string
  previous_status: string
  status: string
  attendees: number
  submitted_attendees: number
  credits_intact: boolean
  message: string
}

export interface HawaiiSubmittedAttendee {
  id: string
  licenseNumber: string
  completionDate: string | null
  submitStatus: string
}

export interface UpdateHawaiiCompletionDateResult {
  success: boolean
  attendee_id: string
  license_number?: string
  previous_completion_date?: string | null
  completion_date: string
  message: string
}

export interface HawaiiEarnedCreditDate {
  attendee_id: string
  credit_earned_date: string | null
  status: 'available' | 'missing' | 'ambiguous'
}

export interface UpdateHawaiiEarnedCreditDateResult {
  success: boolean
  attendee_id: string
  license_number?: string
  previous_credit_earned_date?: string | null
  credit_earned_date: string
  message: string
}

export async function getHawaiiPortalCourses(): Promise<{
  courses: HawaiiPortalCourse[]
  closed_count: number
  reopenable_count: number
}> {
  return fetchApi<{ courses: HawaiiPortalCourse[]; closed_count: number; reopenable_count: number }>(
    '/roster-pipeline/hi/courses',
  )
}

export async function reopenHawaiiCourse(courseId: string): Promise<ReopenHawaiiCourseResult> {
  return fetchApi<ReopenHawaiiCourseResult>(
    `/roster-pipeline/hi/courses/${encodeURIComponent(courseId)}/reopen`,
    { method: 'POST' },
  )
}

export async function getHawaiiSubmittedAttendees(courseId: string): Promise<{
  course: HawaiiPortalCourse
  attendees: HawaiiSubmittedAttendee[]
}> {
  return fetchApi<{ course: HawaiiPortalCourse; attendees: HawaiiSubmittedAttendee[] }>(
    `/roster-pipeline/hi/courses/${encodeURIComponent(courseId)}/submitted-attendees`,
  )
}

export async function getHawaiiEarnedCreditDates(courseId: string): Promise<{
  credits: HawaiiEarnedCreditDate[]
}> {
  return fetchApi<{ credits: HawaiiEarnedCreditDate[] }>(
    `/roster-pipeline/hi/courses/${encodeURIComponent(courseId)}/earned-credit-dates`,
  )
}

export async function updateHawaiiSubmittedCompletionDate(
  courseId: string,
  attendeeId: string,
  completionDate: string,
): Promise<UpdateHawaiiCompletionDateResult> {
  return fetchApi<UpdateHawaiiCompletionDateResult>(
    `/roster-pipeline/hi/courses/${encodeURIComponent(courseId)}/attendees/${encodeURIComponent(attendeeId)}/completion-date`,
    {
      method: 'POST',
      body: JSON.stringify({ completionDate }),
    },
  )
}

export async function updateHawaiiEarnedCreditDate(
  courseId: string,
  attendeeId: string,
  creditEarnedDate: string,
): Promise<UpdateHawaiiEarnedCreditDateResult> {
  return fetchApi<UpdateHawaiiEarnedCreditDateResult>(
    `/roster-pipeline/hi/courses/${encodeURIComponent(courseId)}/attendees/${encodeURIComponent(attendeeId)}/earned-credit-date`,
    {
      method: 'POST',
      body: JSON.stringify({ creditEarnedDate }),
    },
  )
}

export async function startPipeline(options?: { courseIds?: number[], sinceDate?: string, fromDate?: string, toDate?: string, dryRun?: boolean, mode?: 'test' | 'live' }): Promise<{ message: string }> {
  return fetchApi<{ message: string }>('/pipeline/start', {
    method: 'POST',
    body: JSON.stringify(options || {}),
  })
}

export async function startRosterPipeline(options?: { courseIds?: number[], sinceDate?: string, fromDate?: string, toDate?: string, dryRun?: boolean, sendEmails?: boolean, upload?: boolean, commit?: boolean }): Promise<{ message: string }> {
  return fetchApi<{ message: string }>('/roster-pipeline/start', {
    method: 'POST',
    body: JSON.stringify(options || {}),
  })
}

export interface NevadaSubmissionFile {
  fileName: string
  type: 'roster' | 'evaluation'
  size: number
  modifiedAt: string
}

export async function getNevadaSubmissionFiles(limit = 50): Promise<NevadaSubmissionFile[]> {
  const response = await authFetch(apiUrl(`/api/roster-pipeline/nv/files?limit=${limit}`), { cache: 'no-store' })
  if (!response.ok) throw new Error(`Failed to load Nevada files: ${response.status}`)
  const payload = await response.json()
  return Array.isArray(payload.files) ? payload.files : []
}

export async function downloadNevadaSubmissionFile(fileName: string): Promise<void> {
  const response = await authFetch(apiUrl(`/api/roster-pipeline/nv/files/${encodeURIComponent(fileName)}`), { cache: 'no-store' })
  if (!response.ok) throw new Error(`Download failed: ${response.status}`)
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export type GeneratedFilesState = 'mi' | 'mo' | 'nc'

export interface MichiganWorksheetFile {
  fileName: string
  type: 'worksheet' | 'ceu' | 'roster'
  size: number
  modifiedAt: string
}

export async function getMichiganWorksheetFiles(limit = 50): Promise<MichiganWorksheetFile[]> {
  return getGeneratedStateFiles('mi', limit)
}

export async function downloadMichiganWorksheetFile(fileName: string): Promise<void> {
  return downloadGeneratedStateFile('mi', fileName)
}

// Files a state's roster run builds for download: MI attendance worksheets, MO MREC CEU CSVs, NC roster .txt files.
export async function getGeneratedStateFiles(statePath: GeneratedFilesState, limit = 50): Promise<MichiganWorksheetFile[]> {
  const response = await authFetch(apiUrl(`/api/roster-pipeline/${statePath}/files?limit=${limit}`), { cache: 'no-store' })
  if (!response.ok) throw new Error(`Failed to load generated files: ${response.status}`)
  const payload = await response.json()
  return Array.isArray(payload.files) ? payload.files : []
}

export async function downloadGeneratedStateFile(statePath: GeneratedFilesState, fileName: string): Promise<void> {
  const response = await authFetch(apiUrl(`/api/roster-pipeline/${statePath}/files/${encodeURIComponent(fileName)}`), { cache: 'no-store' })
  if (!response.ok) throw new Error(`Download failed: ${response.status}`)
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function stopRosterPipeline(): Promise<{ message: string }> {
  return fetchApi<{ message: string }>('/roster-pipeline/stop', {
    method: 'POST',
  })
}

export async function stopPipeline(): Promise<{ message: string }> {
  return fetchApi<{ message: string }>('/pipeline/stop', {
    method: 'POST',
  })
}

export type AutomationStepStatus = 'pending' | 'active' | 'completed' | 'error'

export interface AutomationFlowStep {
  id: number
  key: string
  name: string
  description: string
  tracksCount: boolean
  tracksProgress: boolean
}

export interface AutomationFlowPhase {
  id: 'xml' | 'roster'
  title: string
  steps: AutomationFlowStep[]
}

export type AutomationStepState = Record<string, { status: AutomationStepStatus; count?: number; progress?: number }>

export interface RosterLastRun {
  completedAt: string
  runStatus: string | null
  message: string | null
  latestCompletionOnFile?: string | null
  files: string[]
}

export interface StateAutomationFlow {
  stateCode: string
  stateName: string
  configured: boolean
  description: string | null
  connectorLabel: string | null
  portal: { name: string; label: string; url: string } | null
  message: string | null
  phases: AutomationFlowPhase[]
  runtime?: {
    xml: { isRunning: boolean; stepState: AutomationStepState }
    roster: { isRunning: boolean; stepState: AutomationStepState; lastRun?: RosterLastRun | null }
  }
}

export async function getPipelineFlow(signal?: AbortSignal, timeoutMs?: number): Promise<StateAutomationFlow> {
  return fetchApi<StateAutomationFlow>('/pipeline/flow', { signal, timeoutMs })
}

// Logs
export interface LogEntry {
  id: string
  timestamp: string
  level: 'success' | 'error' | 'warning' | 'info'
  message: string
  details: {
    course?: string
    ceb_course_id?: string
    license_number?: string
    error_code?: string | null
    http_status?: number
  }
}

export async function getLogs(limit: number = 50): Promise<LogEntry[]> {
  return fetchApi<LogEntry[]>(`/logs?limit=${limit}`)
}

export async function getLogsPaginated(options?: {
  page?: number
  perPage?: number
  search?: string
  level?: string
}): Promise<PaginatedResponse<LogEntry>> {
  const params = new URLSearchParams()
  if (options?.page) params.set('page', String(options.page))
  if (options?.perPage) params.set('perPage', String(options.perPage))
  if (options?.search) params.set('search', options.search)
  if (options?.level && options.level !== 'all') params.set('level', options.level)

  const query = params.toString()
  const raw = await fetchApi<PaginatedResponse<LogEntry> | LogEntry[]>(`/logs${query ? `?${query}` : ''}`)
  return normalizePaginatedResponse<LogEntry>(raw, options?.page || 1, options?.perPage || 20)
}

// Settings
export interface NotificationAutomationSetting {
  enabled: boolean
  sendToUser: boolean
  sendToAdmins: boolean
  customRecipients: string
}

export interface Settings {
  // ExceedCE
  exceedce_base_url: string
  exceedce_api_key: string
  
  // CE Broker
  ceb_endpoint: string
  ceb_provider_id: string
  ceb_upload_key: string
  ceb_mode: 'test' | 'live'
  ceb_dry_run: boolean
  ceb_print_xml: boolean
  
  // SC Specific
  ceb_sc_profession: string
  ceb_default_profession: string
  ceb_test_license_override: string
  ceb_test_course_override: string
  
  // Ledger
  ledger_path: string
  
  // Notifications
  enable_notifications: boolean
  email_on_error: boolean
  email_recipients: string
  email_students_on_report?: boolean
  notification_automations: Record<string, NotificationAutomationSetting>
}

export interface NotificationTestEmailResult {
  success: boolean
  recipients: string
  admin?: { sent: boolean; reason?: string; error?: string }
  student?: { sent: boolean; reason?: string; error?: string } | null
}

export async function sendNotificationTestEmail(payload: {
  to?: string
  includeStudentSample?: boolean
}): Promise<NotificationTestEmailResult> {
  return fetchApi<NotificationTestEmailResult>('/settings/notifications/test-email', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export async function getSettings(): Promise<Settings> {
  return fetchApi<Settings>('/settings')
}

export async function saveSettings(settings: Partial<Settings>): Promise<{ success: boolean; message: string }> {
  return fetchApi<{ success: boolean; message: string }>('/settings', {
    method: 'POST',
    body: JSON.stringify(settings),
  })
}

export async function resetSettings(): Promise<{ success: boolean; message: string; settings: Settings }> {
  return fetchApi<{ success: boolean; message: string; settings: Settings }>('/settings/reset', {
    method: 'POST',
  })
}

// LLR License Lookup (Real-time Puppeteer-based)
export interface LLRLookupResult {
  license_number: string
  found: boolean
  profession?: string
  professionCode?: string
  error?: string | null
  raw?: {
    found?: boolean
    profession?: string
    professionCode?: string
    status?: string
    name?: string
    expirationDate?: string
  }
}

export async function resolveLicenseProfession(
  licenseNumber: string,
  saveToSubmissionKey?: string
): Promise<LLRLookupResult> {
  return fetchApi<LLRLookupResult>('/llr/lookup', {
    method: 'POST',
    body: JSON.stringify({
      license_number: licenseNumber,
      save_to_submission: saveToSubmissionKey,
    }),
  })
}

export interface SalesKpi {
  totalSales: number
  revenue: number
  orders: number
  averageOrderValue: number
  todaySales: number
  weeklySales: number
  monthlySales: number
  yearlySales: number
  salesGrowthPercent: number
  pendingOrders: number
  completedOrders: number
  refundedOrders: number
  failedPayments: number
}

export interface RevenueSeriesPoint {
  month: string
  revenue: number
  orders: number
}

export interface RevenueByStatePoint {
  state: string
  revenue: number
  orders: number
}

export interface RevenueByCoursePoint {
  course: string
  revenue: number
  quantity: number
}

export interface SalesPackageCourse {
  name: string
  url: string
}

export interface TopCustomerPoint {
  id: number
  fullName: string
  email: string
  revenue: number
  orders: number
}

export interface SalesDashboardResponse {
  summary: {
    totalRevenue: number
    totalOrders: number
    averageOrderValue: number
    completedOrders: number
    refundedOrders: number
    failedPayments: number
    pendingOrders: number
  }
  revenueByMonth: RevenueSeriesPoint[]
  revenueByState: RevenueByStatePoint[]
  revenueByProduct?: RevenueByCoursePoint[]
  revenueByIndividualCourse?: RevenueByCoursePoint[]
  revenueByCourse: RevenueByCoursePoint[]
  topCustomers: TopCustomerPoint[]
  kpi: SalesKpi
}

export interface SalesOrderItem {
  id: number
  productTitle: string
  quantity: number
  lineTotal: number
  unitPrice: number
  stateCode: string
}

export interface SalesOrder {
  id: number
  aomOrderId: number
  orderDate: string
  status: string
  displayStatus: string
  total: number
  subTotal: number
  taxAmount: number
  discountAmount: number
  couponUsed: string | null
  currency: string
  billingStateCode: string | null
  shippingStateCode: string | null
  source: string | null
  refunds?: Array<{ amount: number; reason: string; type: string; status: string; createdOn: string | null }>
  customer: {
    id: number
    fullName: string
    email: string
    companyName: string | null
    registeredAt: string | null
  }
  items: SalesOrderItem[]
}

export interface SalesCustomer {
  id: number
  aomUserId: number | null
  fullName: string
  email: string
  companyName: string | null
  source: string | null
  registeredAt: string | null
  stateCode: string | null
  totalOrders: number
  totalSpending: number
  latestOrderDate: string | null
}

export interface SalesReportRow {
  orderId: number
  aomOrderId: number
  itemId: number
  weekOf: string | null
  customer: string
  state: string
  company: string
  course: string
  amount: number
  source: string
  coupon: string
  datePurchased: string | null
  dateRegistered: string | null
  runningTotal: number | null
  currency: string
  status: string
  displayStatus: string
  total: number
  subTotal: number
  taxAmount: number
  discountAmount: number
  email: string
  feedback?: string | null
  feedbackOther?: string | null
}

export interface SalesSyncRun {
  id: number
  status: string
  started_at: string
  ended_at: string | null
  requested_by: string | null
  total_orders: number
  processed_orders: number
  inserted_orders: number
  updated_orders: number
  failed_orders: number
  notes: string | null
}

export interface SalesSyncFailure {
  id: number
  run_id: number | null
  aom_order_id: number | null
  stage: string
  error_message: string
  payload: Record<string, unknown>
  retry_count: number
  last_attempt_at: string
  resolved_at: string | null
  run_status: string | null
  run_started_at: string | null
}

export interface SalesMappingRow {
  spreadsheetColumn: string
  apiEndpoint: string
  apiField: string
  transformation: string
  databaseColumn: string
}

export interface CustomerCohortAnalysis {
  totalCustomers: number
}

export interface SalesAttributionBySource {
  sources: Array<{
    source: string
    customerCount: number
    orderCount: number
    revenue: number
    percentOfRevenue: number
  }>
  totalRevenue: number
}

export async function getSalesDashboard(filters?: {
  fromDate?: string
  toDate?: string
}): Promise<SalesDashboardResponse> {
  const params = new URLSearchParams()
  if (filters?.fromDate) params.set('fromDate', filters.fromDate)
  if (filters?.toDate) params.set('toDate', filters.toDate)
  const query = params.toString()
  return fetchApi<SalesDashboardResponse>(`/sales/dashboard${query ? `?${query}` : ''}`)
}

export async function getSalesAnalytics(filters?: {
  fromDate?: string
  toDate?: string
  limit?: string | number
}): Promise<SalesDashboardResponse> {
  const params = new URLSearchParams()
  if (filters?.fromDate) params.set('fromDate', filters.fromDate)
  if (filters?.toDate) params.set('toDate', filters.toDate)
  if (filters?.limit) params.set('limit', String(filters.limit))
  const query = params.toString()
  return fetchApi<SalesDashboardResponse>(`/sales/analytics${query ? `?${query}` : ''}`)
}

export async function getSalesPackageCourses(productTitle: string): Promise<{ courses: SalesPackageCourse[] }> {
  const params = new URLSearchParams({ productTitle })
  return fetchApi<{ courses: SalesPackageCourse[] }>(`/sales/revenue/package-courses?${params.toString()}`)
}

export async function getSalesCustomerCohort(filters?: {
  fromDate?: string
  toDate?: string
}): Promise<CustomerCohortAnalysis> {
  const params = new URLSearchParams()
  if (filters?.fromDate) params.set('fromDate', filters.fromDate)
  if (filters?.toDate) params.set('toDate', filters.toDate)
  const query = params.toString()
  return fetchApi<CustomerCohortAnalysis>(`/sales/cohort${query ? `?${query}` : ''}`)
}

export async function getSalesAttributionBySource(filters?: {
  fromDate?: string
  toDate?: string
}): Promise<SalesAttributionBySource> {
  const params = new URLSearchParams()
  if (filters?.fromDate) params.set('fromDate', filters.fromDate)
  if (filters?.toDate) params.set('toDate', filters.toDate)
  const query = params.toString()
  return fetchApi<SalesAttributionBySource>(`/sales/attribution${query ? `?${query}` : ''}`)
}

export async function getSalesOrders(filters?: {
  page?: number
  perPage?: number
  search?: string
  status?: string
  fromDate?: string
  toDate?: string
  sortBy?: string
  sortDir?: 'asc' | 'desc'
  state?: string
}): Promise<PaginatedResponse<SalesOrder>> {
  const params = new URLSearchParams()
  if (filters?.state) params.set('state', filters.state)
  if (filters?.page) params.set('page', String(filters.page))
  if (filters?.perPage) params.set('perPage', String(filters.perPage))
  if (filters?.search) params.set('search', filters.search)
  if (filters?.status && filters.status !== 'all') params.set('status', filters.status)
  if (filters?.fromDate) params.set('fromDate', filters.fromDate)
  if (filters?.toDate) params.set('toDate', filters.toDate)
  if (filters?.sortBy) params.set('sortBy', filters.sortBy)
  if (filters?.sortDir) params.set('sortDir', filters.sortDir)

  const query = params.toString()
  return fetchApi<PaginatedResponse<SalesOrder>>(`/sales/orders${query ? `?${query}` : ''}`)
}

export async function getSalesOrderById(id: number): Promise<SalesOrder> {
  const result = await fetchApi<{ item: SalesOrder }>(`/sales/orders/${id}`)
  return result.item
}

export async function getSalesCustomers(filters?: {
  page?: number
  perPage?: number
  search?: string
  sortBy?: string
  sortDir?: 'asc' | 'desc'
  state?: string
  source?: string
  fromDate?: string
  toDate?: string
}): Promise<PaginatedResponse<SalesCustomer>> {
  const params = new URLSearchParams()
  if (filters?.sortBy) params.set('sortBy', filters.sortBy)
  if (filters?.sortDir) params.set('sortDir', filters.sortDir)
  if (filters?.state) params.set('state', filters.state)
  if (filters?.source) params.set('source', filters.source)
  if (filters?.page) params.set('page', String(filters.page))
  if (filters?.perPage) params.set('perPage', String(filters.perPage))
  if (filters?.search) params.set('search', filters.search)
  if (filters?.fromDate) params.set('fromDate', filters.fromDate)
  if (filters?.toDate) params.set('toDate', filters.toDate)

  const query = params.toString()
  return fetchApi<PaginatedResponse<SalesCustomer>>(`/sales/customers${query ? `?${query}` : ''}`)
}

export async function getSalesCustomerSources(): Promise<{ items: Array<{ source: string; count: number }> }> {
  return fetchApi<{ items: Array<{ source: string; count: number }> }>('/sales/customers/sources')
}

export type LicenseRenewalStatus = 'outreach' | 'active' | 'expired' | 'no_license' | 'no_expiry'

export interface LicenseRenewalRow {
  customerId: number
  aomUserId: number | null
  fullName: string
  email: string
  companyName: string | null
  totalOrders: number
  latestOrderDate: string | null
  licenseUpdatedDate: string | null
  licenseState: string
  licenseNumber: string
  licenseExpiry: string | null
  cycleYears: number | null
  nextRenewalDate: string | null
  renewalEstimated: boolean
  outreachStartDate: string | null
  status: LicenseRenewalStatus
}

export interface LicenseRenewalCycle {
  stateCode: string
  cycleYears: number
  updatedAt: string
}

export interface LicenseRenewalsResponse extends PaginatedResponse<LicenseRenewalRow> {
  summary: { total: number; outreach: number; expired: number; active: number; noLicense: number; noExpiry: number }
  cycles: LicenseRenewalCycle[]
}

export async function getLicenseRenewals(filters?: {
  page?: number
  perPage?: number
  search?: string
  state?: string
  status?: string
  fromDate?: string
  toDate?: string
}): Promise<LicenseRenewalsResponse> {
  const params = new URLSearchParams()
  if (filters?.page) params.set('page', String(filters.page))
  if (filters?.perPage) params.set('perPage', String(filters.perPage))
  if (filters?.search) params.set('search', filters.search)
  if (filters?.state) params.set('state', filters.state)
  if (filters?.status && filters.status !== 'all') params.set('status', filters.status)
  if (filters?.fromDate) params.set('fromDate', filters.fromDate)
  if (filters?.toDate) params.set('toDate', filters.toDate)

  const query = params.toString()
  return fetchApi<LicenseRenewalsResponse>(`/sales/license-renewals${query ? `?${query}` : ''}`)
}

export interface CourseListOverrides {
  included: string[]
  excluded: string[]
}

export type CourseListKey = 'crcbr' | 'out-of-state'

export async function getCourseListOverrides(listKey: CourseListKey): Promise<CourseListOverrides> {
  const result = await fetchApi<CourseListOverrides>(`/sales/course-lists/${listKey}`)
  return { included: result.included || [], excluded: result.excluded || [] }
}

export async function setCourseListOverride(
  listKey: CourseListKey,
  course: string,
  action: 'include' | 'exclude' | 'reset',
): Promise<CourseListOverrides> {
  const result = await fetchApi<CourseListOverrides>(`/sales/course-lists/${listKey}`, {
    method: 'PUT',
    body: JSON.stringify({ course, action }),
  })
  invalidateApiCache(`/sales/course-lists/${listKey}`)
  return { included: result.included || [], excluded: result.excluded || [] }
}

export async function updateLicenseRenewalCycle(stateCode: string, cycleYears: number): Promise<void> {
  await fetchApi(`/sales/license-renewal-cycles/${encodeURIComponent(stateCode)}`, {
    method: 'PUT',
    body: JSON.stringify({ cycleYears }),
  })
}

export async function getSalesReports(filters?: {
  page?: number
  perPage?: number | 'all'
  fromDate?: string
  toDate?: string
  state?: string
  source?: string
  course?: string
  customer?: string
  orderStatus?: string
}): Promise<PaginatedResponse<SalesReportRow> & { grandTotal: number }> {
  const params = new URLSearchParams()
  if (filters?.page) params.set('page', String(filters.page))
  if (filters?.perPage) params.set('perPage', String(filters.perPage))
  if (filters?.fromDate) params.set('fromDate', filters.fromDate)
  if (filters?.toDate) params.set('toDate', filters.toDate)
  if (filters?.state) params.set('state', filters.state)
  if (filters?.source) params.set('source', filters.source)
  if (filters?.course) params.set('course', filters.course)
  if (filters?.customer) params.set('customer', filters.customer)
  if (filters?.orderStatus && filters.orderStatus !== 'all') params.set('orderStatus', filters.orderStatus)

  const query = params.toString()
  return fetchApi<PaginatedResponse<SalesReportRow> & { grandTotal: number }>(`/sales/reports${query ? `?${query}` : ''}`)
}

export function getSalesReportExportUrl(filters?: {
  fromDate?: string
  toDate?: string
  state?: string
  source?: string
  course?: string
  customer?: string
  orderStatus?: string
  format?: 'csv' | 'xlsx'
}): string {
  const params = new URLSearchParams()
  params.set('format', filters?.format || 'csv')
  if (filters?.fromDate) params.set('fromDate', filters.fromDate)
  if (filters?.toDate) params.set('toDate', filters.toDate)
  if (filters?.state) params.set('state', filters.state)
  if (filters?.source) params.set('source', filters.source)
  if (filters?.course) params.set('course', filters.course)
  if (filters?.customer) params.set('customer', filters.customer)
  if (filters?.orderStatus && filters.orderStatus !== 'all') params.set('orderStatus', filters.orderStatus)
  
  // Add auth token for direct link access
  const token = getAccessToken()
  if (token) {
    params.set('authToken', token)
  }
  
  return `${API_ORIGIN}/api/sales/reports?${params.toString()}`
}

export async function runSalesSync(payload?: {
  fromDate?: string
  toDate?: string
}): Promise<{
  runId: number
  status: string
  totalOrders: number
  processedOrders: number
  insertedOrders: number
  updatedOrders: number
  failedOrders: number
  notes: string | null
}> {
  return fetchApi('/sales/sync', {
    method: 'POST',
    body: JSON.stringify(payload || {}),
    timeoutMs: 300000,
  })
}

export async function getSalesSyncLogs(filters?: {
  page?: number
  perPage?: number
}): Promise<PaginatedResponse<SalesSyncRun>> {
  const params = new URLSearchParams()
  if (filters?.page) params.set('page', String(filters.page))
  if (filters?.perPage) params.set('perPage', String(filters.perPage))
  const query = params.toString()
  return fetchApi<PaginatedResponse<SalesSyncRun>>(`/sales/sync/logs${query ? `?${query}` : ''}`)
}

export async function getSalesSyncFailures(filters?: {
  page?: number
  perPage?: number
  unresolvedOnly?: boolean
}): Promise<PaginatedResponse<SalesSyncFailure>> {
  const params = new URLSearchParams()
  if (filters?.page) params.set('page', String(filters.page))
  if (filters?.perPage) params.set('perPage', String(filters.perPage))
  if (typeof filters?.unresolvedOnly === 'boolean') {
    params.set('unresolvedOnly', String(filters.unresolvedOnly))
  }
  const query = params.toString()
  return fetchApi<PaginatedResponse<SalesSyncFailure>>(`/sales/sync/failures${query ? `?${query}` : ''}`)
}

export async function getSalesMapping(): Promise<SalesMappingRow[]> {
  const result = await fetchApi<{ items: SalesMappingRow[] }>('/sales/mapping')
  return result.items
}

export interface CbaUserRow {
  addedToCba: string
  id: string
  firstName: string
  lastName: string
  email: string
  completion: string
  lastLogin: string
  removedFromCba: string
  emailUpdate: string
  lockAcct: string
  missingCourses: string
  addedLlProUpdate: string
}

export function mapUserApiRecordToCbaRow(record: Record<string, any>): CbaUserRow {
  const firstName = String(record.firstName ?? record.first_name ?? record.first_Name ?? '').trim()
  const lastName = String(record.lastName ?? record.last_name ?? record.last_Name ?? '').trim()
  const email = String(record.email ?? record.email_address ?? '').trim()
  const id = String(record.id ?? record.user_id ?? record.ID ?? '').trim()

  const rawDate =
    record.addedToCba ??
    record.added_to_cba ??
    record.dateAddedToGroup ??
    record.date_added_to_group ??
    record.created_at ??
    record.registered_on ??
    ''
  const formattedAddedDate = rawDate ? String(rawDate).split('T')[0] : ''

  let completion = String(record.completion ?? '').trim()
  if (!completion && record.completed_courses !== undefined && record.total_courses !== undefined) {
    completion = `${record.completed_courses} / ${record.total_courses} completed`
  }

  const lastLogin = String(record.lastLogin ?? record.last_login ?? record.last_login_at ?? '').trim()

  return {
    id,
    addedToCba: formattedAddedDate,
    firstName,
    lastName,
    email,
    completion,
    lastLogin,
    // Preserved untouched for senior review / future backend mapping alignment
    removedFromCba: String(record.removedFromCba ?? record.removed_from_cba ?? '').trim(),
    emailUpdate: String(record.emailUpdate ?? record.email_update ?? '').trim(),
    lockAcct: String(
      record.lockAcct ??
      record.lock_acct ??
      (record.is_disabled === true ? 'Yes' : record.is_disabled === false ? 'No' : '')
    ).trim(),
    missingCourses: String(record.missingCourses ?? record.missing_courses ?? '').trim(),
    addedLlProUpdate: String(record.addedLlProUpdate ?? record.added_ll_pro_update ?? '').trim(),
  }
}

const CBA_PAGE_SIZE = 500

function isCbaPortalRecord(record: Record<string, any>): boolean {
  const portals = Array.isArray(record.portals)
    ? record.portals.map((portal: any) => portal?.portalName ?? portal?.name ?? portal).join(' ')
    : String(record.portals ?? '')

  return portals.toLowerCase().includes('commercial brokers association')
}

export async function getCbaTabularUsers(params?: {
  searchPortalIds?: Array<number | string>
  orderBy?: { colName: string; direction: string }
  searchParam?: Record<string, any>
}): Promise<{ items: CbaUserRow[]; total: number }> {
  const portalIds = params?.searchPortalIds ?? [5]

  const defaultSearchParam = {
    courseCategoryIds: [],
    courseName: '',
    userCategoryIds: [],
  }

  const orderBy = params?.orderBy ?? { colName: 'created_at', direction: 'desc' }

  const buildQueryParams = (pageNumber: number): URLSearchParams => {
    const qp = new URLSearchParams()
    qp.set('page_size', String(CBA_PAGE_SIZE))
    qp.set('page_number', String(pageNumber))
    qp.set('order_by', JSON.stringify(orderBy))
    qp.set('search_param', JSON.stringify(params?.searchParam ?? defaultSearchParam))
    for (const portalId of portalIds) {
      qp.append('searchPortalIds[]', String(portalId))
    }
    return qp
  }

  const fetchPage = async (pageNumber: number): Promise<{
    records: Record<string, any>[]
    total: number
  }> => {
    const qp = buildQueryParams(pageNumber)
    const response = await fetchApi<{
      records?: Record<string, any>[]
      items?: Record<string, any>[]
      users?: Record<string, any>[]
      recordsTotal?: number
      recordsFiltered?: number
      total?: number
    }>(`/sales/cba-users?${qp.toString()}`)

    const records = response.records || response.items || response.users || []
    const total = Number(response.recordsFiltered ?? response.total ?? response.recordsTotal ?? records.length)
    return { records, total }
  }

  // Fetch page 1 first to learn the total count
  const firstPage = await fetchPage(1)
  const grandTotal = firstPage.total
  const totalPages = grandTotal > 0 && CBA_PAGE_SIZE > 0
    ? Math.ceil(grandTotal / CBA_PAGE_SIZE)
    : 1

  let allRecords = [...firstPage.records]

  // Fetch remaining pages concurrently
  if (totalPages > 1) {
    const remaining = Array.from({ length: totalPages - 1 }, (_, i) => i + 2)
    const pageResults = await Promise.all(
      remaining.map((page) => fetchPage(page).catch(() => ({ records: [], total: 0 })))
    )
    for (const result of pageResults) {
      allRecords = allRecords.concat(result.records)
    }
  }

  const cbaRecords = allRecords.filter(isCbaPortalRecord)

  return {
    items: cbaRecords.map(mapUserApiRecordToCbaRow),
    total: cbaRecords.length,
  }
}

export async function getCbaUserCompletion(userId: string | number): Promise<{
  user_id: number
  completed: number
  total: number
  records: Array<Record<string, unknown>>
}> {
  return fetchApi(`/sales/cba-user-completion?user_id=${encodeURIComponent(String(userId))}`)
}

export interface CbaFunnelStudent {
  user_id: number
  full_name: string
  email: string
  courses: string[]
  date_completed: string | null
}

export interface CbaFunnelCompletion {
  user_id: number
  full_name: string
  email: string
  course: string
  date_completed: string | null
}

export interface CbaCompletionFunnel {
  cbaMembers: number
  cbaCourses: Array<{ id: number; name: string }>
  enrolled: number
  started: number
  completed: number
  students: {
    enrolled: CbaFunnelStudent[]
    started: CbaFunnelStudent[]
    completed: CbaFunnelStudent[]
  }
  completions?: CbaFunnelCompletion[]
  meta: { note: string }
  syncedAt: string | null
  stale: boolean
  source: 'db-snapshot' | 'live-first-load' | 'live-no-db'
}

export async function getCbaCompletionFunnel(): Promise<CbaCompletionFunnel> {
  return fetchApi<CbaCompletionFunnel>('/completions/cba-funnel')
}

export interface CourseCompletionCatalogItem {
  id: number
  name: string
}

export interface CourseCompletionCourseStat {
  id: number
  name: string
  enrolled: number
  started: number
  completed: number
}

export interface CourseCompletionRow extends CbaFunnelCompletion {
  course_id?: number
}

export interface CourseCompletionsFunnel {
  selectedCourses: CourseCompletionCatalogItem[]
  failedCourses: Array<{ id: number; name: string; error: string }>
  enrolled: number
  started: number
  completed: number
  totalCompletionRecords: number
  courseStats: CourseCompletionCourseStat[]
  students: {
    enrolled: CbaFunnelStudent[]
    started: CbaFunnelStudent[]
    completed: CbaFunnelStudent[]
  }
  completions: CourseCompletionRow[]
  meta: { note: string }
  syncedAt: string
}

export async function getCourseCompletionCatalog(refresh = false): Promise<{ courses: CourseCompletionCatalogItem[] }> {
  const query = refresh ? '?refresh=true' : ''
  return fetchApi<{ courses: CourseCompletionCatalogItem[] }>(`/sales/course-completions/courses${query}`)
}

export async function getCourseCompletionsFunnel(
  courseIds: number[] | 'all',
  refresh = false,
): Promise<CourseCompletionsFunnel> {
  return fetchApi<CourseCompletionsFunnel>('/sales/course-completions/funnel', {
    method: 'POST',
    body: JSON.stringify({ courseIds, refresh }),
    timeoutMs: 300000,
  })
}

export interface PartnerConfig {
  id: string
  name: string
  partnerSharePct: number | null
  defaultPartnerSharePct?: number | null
  isCustomShare?: boolean
  referralFeePct: number
  frequency: string
  description?: string
}

export interface PartnerProduct {
  productId: number
  title: string
  source: 'academy' | 'manual'
  flatFee: number | null
  feeSource: 'custom' | 'built-in' | null
  noFee: boolean
}

export interface PartnerProductsResponse {
  assigned: PartnerProduct[]
  available: Array<{ productId: number; title: string }>
}

export async function getPartnerProductsApi(partnerId: string): Promise<PartnerProductsResponse> {
  const res = await fetchApi<PartnerProductsResponse & { success: boolean }>(`/sales/partners/${encodeURIComponent(partnerId)}/products`, { timeoutMs: 60000 })
  return { assigned: res.assigned || [], available: res.available || [] }
}

export async function setPartnerProductApi(
  partnerId: string,
  productId: number,
  action: 'include' | 'exclude' | 'reset',
  flatFee?: number | null,
): Promise<PartnerProductsResponse> {
  const res = await fetchApi<PartnerProductsResponse & { success: boolean }>(`/sales/partners/${encodeURIComponent(partnerId)}/products`, {
    method: 'PUT',
    body: JSON.stringify({ productId, action, flatFee: flatFee ?? null }),
    timeoutMs: 60000,
  })
  invalidateApiCache(`/sales/partners/${encodeURIComponent(partnerId)}/products`)
  return { assigned: res.assigned || [], available: res.available || [] }
}

export interface NewPartnerInput {
  name: string
  notificationEmail?: string
  partnerSharePct: number
  frequency: 'weekly' | 'biweekly' | 'monthly' | 'quarterly'
  academyPartnerId?: number
  description?: string
}

export async function createPartnerApi(input: NewPartnerInput): Promise<PartnerConfig> {
  const res = await fetchApi<{ success: boolean; partner: PartnerConfig }>('/sales/partners', {
    method: 'POST',
    body: JSON.stringify(input),
  })
  invalidateApiCache('/sales/partners')
  return res.partner
}

export async function updatePartnerShareApi(partnerId: string, percentage: number | null): Promise<PartnerConfig> {
  const res = await fetchApi<{ success: boolean; partner: PartnerConfig }>(`/sales/partner-share/${encodeURIComponent(partnerId)}`, {
    method: 'PUT',
    body: JSON.stringify({ percentage }),
  })
  invalidateApiCache('/sales/partners')
  return res.partner
}

export type ReportFrequency = 'weekly' | 'biweekly' | 'monthly' | 'quarterly'

export interface PartnerReportSettings {
  partnerId: string
  frequency: ReportFrequency
  dayOfWeek: number | null
  dayOfMonth: number | null
  sendTime: string
  timezone: string
  isEnabled: boolean
  lastSentAt: string | null
}

export async function getPartnerReportSettingsApi(partnerId: string): Promise<PartnerReportSettings> {
  const res = await fetchApi<{ success: boolean; settings: PartnerReportSettings }>(`/sales/partner-report-settings/${encodeURIComponent(partnerId)}`)
  return res.settings
}

export async function updatePartnerReportSettingsApi(
  partnerId: string,
  settings: Partial<Omit<PartnerReportSettings, 'partnerId' | 'lastSentAt'>>
): Promise<PartnerReportSettings> {
  const res = await fetchApi<{ success: boolean; settings: PartnerReportSettings }>(`/sales/partner-report-settings/${encodeURIComponent(partnerId)}`, {
    method: 'PUT',
    body: JSON.stringify(settings),
  })
  return res.settings
}

export interface PartnerReportItem {
  orderId: number | string
  aomOrderId?: number | string | null
  itemId?: number | string
  date: string
  customer: string
  productName: string
  quantity: number
  grossSale: number
  discounts: number
  refunds: number
  netSales: number
  state: string
  stripeFee: number
  stripeChargeId?: string
  partnerShare: number | null
  remittanceFromStripe: number
  source?: string
}

export interface PartnerReportResponse {
  success: boolean
  partner: PartnerConfig
  period: string
  totalOrders: number
  summary: {
    totalGrossSale: number
    totalStripeFees: number
    totalPartnerShare: number
    totalRemittanceFromStripe: number
  }
  items: PartnerReportItem[]
}

export async function getPartnerVendorsList(): Promise<PartnerConfig[]> {
  const res = await fetchApi<{ success: boolean; count: number; partners: PartnerConfig[] }>('/sales/partners')
  return res.partners || []
}

export interface PartnerEmailPreview {
  subject: string
  to: string[]
  cc: string[]
  html: string
  attachments: Array<{ filename: string; sizeBytes: number }>
  partnerName: string
  window: { fromDate: string; toDate: string }
  hasRecipient: boolean
}

export async function getPartnerReportEmailPreviewApi(params: {
  partner: string
  frequency?: ReportFrequency
}): Promise<PartnerEmailPreview> {
  const queryParams = new URLSearchParams()
  queryParams.set('partner', params.partner)
  if (params.frequency) queryParams.set('frequency', params.frequency)
  const res = await fetchApi<{ success: boolean; preview: PartnerEmailPreview }>(
    `/sales/partner-reconciliation/preview?${queryParams.toString()}`,
  )
  return res.preview
}

export async function getPartnerReconciliationReportApi(params: {
  partner: string
  period?: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'ytd' | 'all'
  fromDate?: string
  toDate?: string
}): Promise<PartnerReportResponse> {
  const queryParams = new URLSearchParams()
  queryParams.set('partner', params.partner)
  if (params.period) queryParams.set('period', params.period)
  if (params.fromDate) queryParams.set('fromDate', params.fromDate)
  if (params.toDate) queryParams.set('toDate', params.toDate)

  return fetchApi<PartnerReportResponse>(`/sales/partner-report?${queryParams.toString()}`)
}

// ---------------------------------------------------------------------------
// LLR SC proxies (Settings > LLR proxies). The server never returns passwords.

export interface LlrProxy {
  id: string
  label: string
  server: string
  username: string
  hasPassword: boolean
  priority: number
  enabled: boolean
  lastCheckedAt: string | null
  lastOk: boolean | null
  lastError: string | null
  lastLatencyMs: number | null
}

export interface LlrProxyStatus {
  reachable?: boolean
  checkedAt?: string
  via?: string | null
  error?: string | null
  unreachableSince?: string | null
  lastAlertAt?: string | null
}

export interface LlrProxyOverview {
  proxies: LlrProxy[]
  serverDefault: { label: string; configured: boolean }
  status: LlrProxyStatus
  maxProxies: number
}

export interface LlrProxyTestResult {
  ok: boolean
  error: string | null
  latencyMs: number
  via: string
}

export interface LlrProxyInput {
  label?: string
  server?: string
  username?: string
  password?: string
  clearPassword?: boolean
  enabled?: boolean
}

// A check opens a real browser per proxy (up to ~30 s each), so allow longer than the default.
const LLR_CHECK_TIMEOUT_MS = 5 * 60 * 1000

export async function getLlrProxies(): Promise<LlrProxyOverview> {
  return fetchApi<LlrProxyOverview>('/llr-proxies')
}

export async function createLlrProxy(input: LlrProxyInput): Promise<LlrProxyOverview> {
  return fetchApi<LlrProxyOverview>('/llr-proxies', { method: 'POST', body: JSON.stringify(input) })
}

export async function updateLlrProxy(id: string, input: LlrProxyInput): Promise<LlrProxyOverview> {
  return fetchApi<LlrProxyOverview>(`/llr-proxies/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(input) })
}

export async function deleteLlrProxy(id: string): Promise<LlrProxyOverview> {
  return fetchApi<LlrProxyOverview>(`/llr-proxies/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function reorderLlrProxies(ids: string[]): Promise<LlrProxyOverview> {
  return fetchApi<LlrProxyOverview>('/llr-proxies/order', { method: 'PUT', body: JSON.stringify({ ids }) })
}

/** Test a proxy: a saved one ({ id }), typed details ({ server, ... }) or the server default. */
export async function testLlrProxy(input: { id?: string; server?: string; username?: string; password?: string; serverDefault?: boolean }): Promise<LlrProxyTestResult> {
  return fetchApi<LlrProxyTestResult>('/llr-proxies/test', { method: 'POST', body: JSON.stringify(input), timeoutMs: LLR_CHECK_TIMEOUT_MS })
}

/** Check the list the way a pipeline run does and refresh the saved LLR status. */
export async function checkLlrProxies(): Promise<LlrProxyOverview & { reachable: boolean; via: string | null; attempts: Array<{ label: string; error: string }> }> {
  return fetchApi('/llr-proxies/check', { method: 'POST', timeoutMs: LLR_CHECK_TIMEOUT_MS })
}

// ---------------------------------------------------------------------------
// CE Broker API token (Settings > CE Broker). The server never returns the token itself.

export interface CebTokenStatus {
  hasSavedToken: boolean
  hasEnvironmentToken: boolean
  source: 'portal-login' | 'environment' | null
  obtainedAt: string | null
  ageDays: number | null
  refreshAfterDays: number
  lastCheckAt: string | null
  lastOk: boolean | null
  lastError: string | null
  lastAttemptAt: string | null
  autoRefreshConfigured: boolean
}

export interface CebTokenActionResult {
  ok: boolean | null
  source?: string
  refreshed?: boolean
  error?: string
  warning?: string
  status: CebTokenStatus
}

// A refresh opens a browser and logs in to the CE Broker portal: allow up to 3 minutes.
const CEB_TOKEN_TIMEOUT_MS = 3 * 60 * 1000

export async function getCebTokenStatus(): Promise<CebTokenStatus> {
  return fetchApi<CebTokenStatus>('/ceb-token')
}

export async function checkCebToken(): Promise<CebTokenActionResult> {
  return fetchApi<CebTokenActionResult>('/ceb-token/check', { method: 'POST', timeoutMs: CEB_TOKEN_TIMEOUT_MS })
}

export async function refreshCebToken(): Promise<CebTokenActionResult> {
  return fetchApi<CebTokenActionResult>('/ceb-token/refresh', { method: 'POST', timeoutMs: CEB_TOKEN_TIMEOUT_MS })
}
