-- Conta do dono (danielserra, nome exato): a pedido dele,
-- as estatísticas da Ranqueada Online zeram — vitórias e
-- derrotas do online em 0 (partidas e aproveitamento saem
-- delas: 0 e 0%). Só o histórico do online muda
-- (wins/losses): a Ranqueada Contra Bot mantém pontos e
-- histórico dela (points_bot/wins_bot/losses_bot), e
-- pontos do online/XP ficam como estão. Nome parecido e
-- qualquer outra conta não são tocados. No servidor
-- externo esta migração roda no banco local antes da baixa
-- do Neon e pode pegar zero linhas; quem garante a conta
-- pública é o ajuste pós-pull em actions.ts
-- (applyOwnerOnlineStatsReset), que aplica uma vez, marca
-- em owner_repairs (espelhado no Neon, e a fusão do
-- espelho respeita a marca pra cópia velha não ressuscitar
-- o histórico antigo) e para de segurar o zero assim que
-- ele joga uma ranqueada online — vitória/derrota depois
-- conta normalmente a partir do 0.
UPDATE profiles SET wins = 0, losses = 0, updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) = 'danielserra';
--> statement-breakpoint
UPDATE players SET wins = 0, losses = 0, updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) = 'danielserra';
