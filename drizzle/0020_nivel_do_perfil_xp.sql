ALTER TABLE accounts ADD COLUMN xp INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE players ADD COLUMN xp INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
UPDATE accounts SET xp = CASE WHEN points > 1000 THEN points - 1000 ELSE 0 END;
--> statement-breakpoint
UPDATE players SET xp = CASE WHEN points > 1000 THEN points - 1000 ELSE 0 END;
