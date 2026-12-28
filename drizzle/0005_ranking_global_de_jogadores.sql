CREATE TABLE players (
  token TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  trophies INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX players_trophies_idx ON players (trophies DESC);
