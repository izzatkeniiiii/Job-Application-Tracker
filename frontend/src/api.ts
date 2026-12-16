/** The only caller of fetch. Every failure comes out as an ApiError with a readable message. */

import type {
  Application,
  ApplicationDetail,
  ApplicationInput,
  ImportReport,
  Interview,
  InterviewInput,
  Stats,
  Status,
  UpcomingInterview,
} from './types'

export type FieldName = keyof ApplicationInput | keyof InterviewInput
export type FieldErrors = Partial<Record<FieldName, string>>

export class ApiError extends Error {
  readonly fieldErrors: FieldErrors

  constructor(message: string, fieldErrors: FieldErrors = {}) {
    super(message)
    this.name = 'ApiError'
    this.fieldErrors = fieldErrors
  }
}

const UNREACHABLE =
  "Can't reach the API. Check that the backend is running (uv run job-application-tracker in backend/), " +
  'then try again.'

// Covers a backend that holds the connection open and never answers.
const TIMEOUT_MS = 10_000
// A large file takes longer than any other request.
const IMPORT_TIMEOUT_MS = 60_000

interface RequestOptions {
  method?: 'POST' | 'PATCH' | 'DELETE'
  body?: ApplicationInput | InterviewInput | Pick<ApplicationInput, 'status'> | FormData
  signal?: AbortSignal
  timeoutMs?: number
}

async function send(
  path: string,
  { method, body, signal, timeoutMs = TIMEOUT_MS }: RequestOptions,
): Promise<Response> {
  const timeout = AbortSignal.timeout(timeoutMs)
  // The browser writes the Content-Type of a form itself, boundary included.
  const json = body && !(body instanceof FormData)
  try {
    return await fetch(path, {
      method,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: json ? { 'Content-Type': 'application/json' } : undefined,
      body: json ? JSON.stringify(body) : (body as FormData | undefined),
    })
  } catch (error) {
    // The caller cancelled, so there is nothing to report.
    if (signal?.aborted) throw error
    throw new ApiError(UNREACHABLE)
  }
}

interface ValidationItem {
  type: string
  loc: (string | number)[]
  msg: string
}

const INPUT_FIELDS: Record<FieldName, true> = {
  company: true,
  role: true,
  location: true,
  job_url: true,
  status: true,
  applied_date: true,
  salary_range: true,
  contact: true,
  notes: true,
  scheduled_at: true,
  kind: true,
  interviewer: true,
  outcome: true,
}

function isInputField(name: unknown): name is FieldName {
  return typeof name === 'string' && Object.hasOwn(INPUT_FIELDS, name)
}

function fieldMessage({ type, msg }: ValidationItem): string {
  if (type === 'missing' || type === 'string_too_short') return 'This field is required.'
  if (type === 'string_too_long') return 'Use 200 characters or fewer.'
  if (type.startsWith('datetime') || type === 'timezone_naive') {
    return 'Enter a valid date and time.'
  }
  if (type.startsWith('date')) return 'Enter a valid date.'
  const text = msg.replace(/^Value error, /, '')
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`
}

function validationError(items: ValidationItem[]): ApiError {
  const fieldErrors: FieldErrors = {}
  const others: string[] = []
  for (const item of items) {
    const [source, field] = item.loc
    if (source === 'body' && isInputField(field)) fieldErrors[field] ??= fieldMessage(item)
    else others.push(item.msg)
  }
  const message = others.length
    ? `The API rejected the request: ${others.join('; ')}`
    : 'Please fix the highlighted fields.'
  return new ApiError(message, fieldErrors)
}

async function errorFrom(response: Response): Promise<ApiError> {
  // What the Vite proxy answers when nothing is listening on the backend port.
  if ([502, 503, 504].includes(response.status)) return new ApiError(UNREACHABLE)
  const body = (await response.json().catch(() => null)) as { detail?: unknown } | null
  const detail = body?.detail
  if (response.status === 422 && Array.isArray(detail)) {
    return validationError(detail as ValidationItem[])
  }
  if (typeof detail === 'string') return new ApiError(`${detail}.`)
  return new ApiError(`The API failed (HTTP ${response.status}). Try again.`)
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw await errorFrom(response)
  try {
    return (await response.json()) as T
  } catch {
    throw new ApiError('The API sent a response the app could not read.')
  }
}

async function getJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return readJson(await send(path, options))
}

export function listApplications(
  query: URLSearchParams,
  signal?: AbortSignal,
): Promise<Application[]> {
  return getJson(`/api/applications?${query}`, { signal })
}

/** Null when there is no such application. */
export async function getApplication(
  id: number,
  signal?: AbortSignal,
): Promise<ApplicationDetail | null> {
  const response = await send(`/api/applications/${id}`, { signal })
  return response.status === 404 ? null : readJson(response)
}

export function getStats(signal?: AbortSignal): Promise<Stats> {
  return getJson('/api/stats', { signal })
}

export function createApplication(input: ApplicationInput): Promise<Application> {
  return getJson('/api/applications', { method: 'POST', body: input })
}

export function updateApplication(id: number, input: ApplicationInput): Promise<Application> {
  return getJson(`/api/applications/${id}`, { method: 'PATCH', body: input })
}

/** Sends the status alone, so a move never overwrites fields edited since the card was loaded. */
export function setApplicationStatus(id: number, status: Status): Promise<Application> {
  return getJson(`/api/applications/${id}`, { method: 'PATCH', body: { status } })
}

export function listUpcomingInterviews(signal?: AbortSignal): Promise<UpcomingInterview[]> {
  return getJson('/api/interviews/upcoming', { signal })
}

export function createInterview(applicationId: number, input: InterviewInput): Promise<Interview> {
  const path = `/api/applications/${applicationId}/interviews`
  return getJson(path, { method: 'POST', body: input })
}

export function updateInterview(id: number, input: InterviewInput): Promise<Interview> {
  return getJson(`/api/interviews/${id}`, { method: 'PATCH', body: input })
}

/** A record that is already gone counts as deleted. */
async function remove(path: string): Promise<void> {
  const response = await send(path, { method: 'DELETE' })
  if (!response.ok && response.status !== 404) throw await errorFrom(response)
}

export function deleteApplication(id: number): Promise<void> {
  return remove(`/api/applications/${id}`)
}

export function deleteInterview(id: number): Promise<void> {
  return remove(`/api/interviews/${id}`)
}

export async function exportApplications(): Promise<{ filename: string; contents: Blob }> {
  const response = await send('/api/export.csv', {})
  if (!response.ok) throw await errorFrom(response)
  const disposition = response.headers.get('Content-Disposition') ?? ''
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'job-applications.csv'
  try {
    return { filename, contents: await response.blob() }
  } catch {
    throw new ApiError(UNREACHABLE)
  }
}

export async function importApplications(file: File): Promise<ImportReport> {
  // Read here first. A file saved again since it was chosen cannot be read, and fetch would
  // report that as a lost connection.
  let contents: ArrayBuffer
  try {
    contents = await file.arrayBuffer()
  } catch {
    throw new ApiError(
      "Couldn't read the file. If you changed it after choosing it, choose it again.",
    )
  }
  const form = new FormData()
  form.append('file', new Blob([contents]), file.name)
  return getJson('/api/import', { method: 'POST', body: form, timeoutMs: IMPORT_TIMEOUT_MS })
}
