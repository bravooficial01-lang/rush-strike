-- Conta do dono (danielserra, nome exato): a pedido dele, a
-- Ranqueada Online fica em Bronze I, 1.000 pontos. Só o modo
-- online muda (points): a Ranqueada Contra Bot (points_bot)
-- mantém o valor dela, e XP/histórico dos dois modos ficam
-- como estão. Nome parecido e qualquer outra conta não são
-- tocados. No servidor externo esta migração roda no banco
-- local antes da baixa do Neon e pode pegar zero linhas; quem
-- garante a conta pública é o ajuste pós-pull em actions.ts
-- (applyOwnerOnlineRankAdjustment), que aplica uma vez,
-- marca em owner_repairs (espelhado no Neon) e para de
-- segurar o valor assim que ele joga uma ranqueada online —
-- vitória/derrota depois vale normalmente.
UPDATE profiles SET points = 1000, updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) = 'danielserra';
--> statement-breakpoint
UPDATE players SET points = 1000, updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) = 'danielserra';
