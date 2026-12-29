-- Conta do dono (danielserra, nome exato): a pedido dele, a
-- Ranqueada Contra Bot fica em Platina III, 2.565 pontos.
-- Só o modo bot muda (points_bot): a Ranqueada Online
-- (points) não zera nem muda, e XP/histórico dos dois modos
-- ficam como estão. Nome parecido e qualquer outra conta
-- não são tocados. No servidor externo esta migração roda
-- no banco local antes da baixa do Neon e pode pegar zero
-- linhas; quem garante a conta pública é o ajuste pós-pull
-- em actions.ts (applyOwnerBotRankAdjustment), que aplica
-- uma vez, marca em owner_repairs (espelhado no Neon) e
-- para de segurar o valor assim que ele joga uma ranqueada
-- contra bot — vitória/derrota depois vale normalmente.
UPDATE profiles SET points_bot = 2565, updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) = 'danielserra';
--> statement-breakpoint
UPDATE players SET points_bot = 2565, updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) = 'danielserra';
