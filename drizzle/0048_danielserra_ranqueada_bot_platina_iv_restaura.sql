-- Conta do dono (danielserra, nome exato): a recuperação da
-- conta deu certo e a Ranqueada Online ficou Bronze I,
-- 1.000 pontos, com as estatísticas zeradas, mas a
-- Ranqueada Contra Bot voltou pra Bronze I, 1.000 pontos
-- (print do Meu Perfil no Render em 2026-12-29 à noite).
-- A pedido dele, SÓ a Contra Bot restaura pra Platina IV,
-- 2.655 pontos: só a coluna points_bot muda — Online
-- (points/wins/losses), XP e histórico dos dois modos
-- mantêm como estão, e nenhuma outra conta é tocada. O
-- registro cortado dele no ranking (danielserr/danielser/
-- danielse) é o mesmo jogador e acompanha o valor pra não
-- ressuscitar o 1.000 no sync/tabela. No servidor externo
-- esta migração roda no banco local antes da baixa do Neon
-- e pode pegar zero linhas; quem garante a conta pública é
-- o ajuste pós-pull em actions.ts
-- (applyOwnerBotRankAdjustment) com a marca NOVA
-- "-restore-2" abaixo (espelhada no Neon; a fusão/subida
-- do espelho em neon.ts também respeita ela), que segura
-- os 2.655 contra cópia velha até ele terminar uma
-- ranqueada contra bot depois da marca — vitória/derrota
-- depois vale normalmente a partir dos 2.655.
UPDATE profiles SET points_bot = 2655, updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) = 'danielserra';
--> statement-breakpoint
UPDATE players SET points_bot = 2655, updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) IN ('danielserra', 'danielserr', 'danielser', 'danielse');
--> statement-breakpoint
INSERT OR IGNORE INTO owner_repairs (subject, repaired_at, updated_at) VALUES ('bot-rank:danielserra:2026-12-29-platina-iv-2655-restore-2', CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000);
