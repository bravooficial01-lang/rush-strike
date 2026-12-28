-- Conta do dono (danielserra, nome exato) no Render/Neon:
-- depois do deploy da v215 ela continuou Bronze I, Nv. 1,
-- 1.000 pontos, sem verificado. Causa: a migração 0039 roda
-- no banco LOCAL na subida do servidor, antes de baixar as
-- contas do Neon — no servidor externo a linha dele ainda
-- não estava no banco local, o UPDATE pegou zero linhas, e
-- a baixa seguinte trouxe a cópia resetada do Neon por cima.
-- Esta migração cria a marca de reparo único e repete o
-- UPDATE local (vale onde a linha já está no banco local);
-- quem garante a linha pública do Neon é o reparo pós-pull
-- em actions.ts (repairOwnerMirrorRows), que roda depois da
-- baixa do Neon, uma vez só por registro, e sobe a conta
-- reparada + a marca pro Neon na mesma ação durável.
-- Derrotas NÃO são apagadas e nenhuma outra conta é tocada.
CREATE TABLE IF NOT EXISTS owner_repairs (subject TEXT PRIMARY KEY, repaired_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
UPDATE profiles SET verified = 1, points = MAX(points, 2100), xp = MAX(xp, 900), wins = MAX(wins, 2), updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) = 'danielserra';
--> statement-breakpoint
UPDATE players SET points = MAX(points, 2100), xp = MAX(xp, 900), wins = MAX(wins, 2), updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) = 'danielserra';
