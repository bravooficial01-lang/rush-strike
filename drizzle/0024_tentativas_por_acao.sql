CREATE TABLE IF NOT EXISTS action_attempts (
  purpose TEXT NOT NULL,
  subject TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (purpose, subject)
);
--> statement-breakpoint
DROP TABLE IF EXISTS rate_limits;
