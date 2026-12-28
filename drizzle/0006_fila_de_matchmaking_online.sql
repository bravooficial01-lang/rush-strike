CREATE TABLE match_queue (
  token TEXT PRIMARY KEY,
  weapon TEXT NOT NULL DEFAULT 'fuzil',
  arena TEXT NOT NULL DEFAULT 'classica',
  trophies INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'searching',
  room_code TEXT,
  slot INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
