ALTER TABLE accounts ADD COLUMN avatar_blob_key TEXT;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN avatar_blob_key TEXT;
--> statement-breakpoint
ALTER TABLE match_queue ADD COLUMN avatar_blob_key TEXT;
