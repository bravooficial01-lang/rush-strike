CREATE TABLE ranked_matches (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  account_code_hash TEXT,
  name TEXT,
  kind TEXT NOT NULL DEFAULT 'bot',
  room_code TEXT,
  slot INTEGER,
  status TEXT NOT NULL DEFAULT 'active',
  points_before INTEGER NOT NULL DEFAULT 1000,
  delta INTEGER NOT NULL DEFAULT 0,
  points_after INTEGER,
  hidden_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  resolved_at INTEGER
);
--> statement-breakpoint
CREATE INDEX ranked_matches_status_idx ON ranked_matches (status, updated_at);
--> statement-breakpoint
CREATE INDEX ranked_matches_token_idx ON ranked_matches (token, status);
