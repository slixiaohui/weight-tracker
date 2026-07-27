import type { AppState } from './types'

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/** 所有请求都返回最新的完整状态，前端不做本地推算，避免和服务端不一致 */
async function request(path: string, init: RequestInit = {}): Promise<AppState> {
  let res: Response
  try {
    res = await fetch(path, {
      ...init,
      headers: { 'content-type': 'application/json', ...init.headers },
    })
  } catch {
    throw new ApiError('连不上服务器，检查一下网络', 0)
  }

  const body = (await res.json().catch(() => null)) as (AppState & { error?: string }) | null

  if (!res.ok) {
    throw new ApiError(body?.error ?? `请求失败（${res.status}）`, res.status)
  }
  if (!body || !Array.isArray(body.entries)) {
    throw new ApiError('服务器返回了预期外的数据', res.status)
  }

  return { entries: body.entries, profile: body.profile }
}

export const fetchState = () => request('/api/state', { method: 'GET' })

export const createEntry = (date: string, weight: number) =>
  request('/api/entries', { method: 'POST', body: JSON.stringify({ date, weight }) })

export const updateEntry = (id: string, date: string, weight: number) =>
  request(`/api/entries/${id}`, { method: 'PATCH', body: JSON.stringify({ date, weight }) })

export const deleteEntry = (id: string) => request(`/api/entries/${id}`, { method: 'DELETE' })

export const saveProfile = (heightCm: number | null, targetWeight: number | null) =>
  request('/api/profile', { method: 'PUT', body: JSON.stringify({ heightCm, targetWeight }) })
