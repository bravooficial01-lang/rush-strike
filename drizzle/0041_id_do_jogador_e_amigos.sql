-- ID do jogador + amigos: cada conta ganha um ID numérico
-- único e permanente (player_id, a partir de 10000001) pra
-- outro jogador buscar e adicionar como amigo. Contas que já
-- existem ganham o ID na primeira ação durável depois do
-- deploy (ensurePlayerIds em actions.ts, depois da baixa do
-- Neon, igual ao reparo do dono) — pontos, patente, XP,
-- senha e selo não mudam. A amizade mora em profile_friends
-- (quem pediu -> quem recebeu, pending/accepted), chaveada
-- pelo ID numérico dos dois lados, e espelha no Neon junto
-- com as contas (server/src/neon.ts).
ALTER TABLE profiles ADD COLUMN player_id INTEGER;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS profiles_player_id_idx ON profiles (player_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS profile_friends (requester_player_id INTEGER NOT NULL, addressee_player_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (requester_player_id, addressee_player_id));
