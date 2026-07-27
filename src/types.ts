export interface Entry {
  id: string
  date: string // YYYY-MM-DD
  weight: number // kg
  created_at: number
  updated_at: number
}

export interface Profile {
  heightCm: number | null
  targetWeight: number | null
}

export interface AppState {
  entries: Entry[] // 服务端已按 date 升序排好
  profile: Profile
}
