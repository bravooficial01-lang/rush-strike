ALTER TABLE accounts ADD COLUMN wins INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE accounts ADD COLUMN losses INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE accounts ADD COLUMN country TEXT NOT NULL DEFAULT 'BR';
--> statement-breakpoint
ALTER TABLE players ADD COLUMN wins INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE players ADD COLUMN losses INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE players ADD COLUMN country TEXT NOT NULL DEFAULT 'BR';
--> statement-breakpoint
UPDATE accounts SET
  wins = (SELECT COUNT(*) FROM ranked_matches WHERE ranked_matches.account_code_hash = accounts.code_hash AND ranked_matches.status = 'won'),
  losses = (SELECT COUNT(*) FROM ranked_matches WHERE ranked_matches.account_code_hash = accounts.code_hash AND ranked_matches.status IN ('lost', 'forfeited'));
--> statement-breakpoint
UPDATE players SET
  wins = (SELECT COUNT(*) FROM ranked_matches WHERE ranked_matches.token = players.token AND ranked_matches.status = 'won'),
  losses = (SELECT COUNT(*) FROM ranked_matches WHERE ranked_matches.token = players.token AND ranked_matches.status IN ('lost', 'forfeited'));
