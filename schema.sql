-- 体重记录：一天可以有多条（早晚各称一次也不丢数据）
CREATE TABLE IF NOT EXISTS entries (
  id         TEXT PRIMARY KEY,
  date       TEXT NOT NULL,          -- YYYY-MM-DD
  weight     REAL NOT NULL,          -- kg
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entries_date ON entries (date);

-- 个人基础信息，单行
CREATE TABLE IF NOT EXISTS profile (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  height_cm     REAL,
  target_weight REAL,
  updated_at    INTEGER NOT NULL
);
