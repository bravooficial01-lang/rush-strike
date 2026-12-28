ALTER TABLE accounts ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE match_queue ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
UPDATE accounts SET verified = 1 WHERE lower(name) = 'danielserra';
