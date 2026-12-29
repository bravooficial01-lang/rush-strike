-- Recuperação da conta do dono (danielserra, nome exato),
-- pedida em 2026-12-29 à noite: só a conta dele sumiu no
-- servidor externo (Entrar = "usuário não encontrado", só
-- o registro dele no ranking sobrou). Estado que ele
-- confirmou: Ranqueada Contra Bot Platina IV, 2.655
-- pontos; Ranqueada Online Bronze I, 1.000 pontos, com as
-- estatísticas do online zeradas (0 vitórias/0 derrotas);
-- verificado; ID 10000001; e a senha dele entra (hash
-- guardado nunca é apagado nem trocado aqui — sem hash, o
-- Entrar define a senha digitada uma vez com prova do
-- aparelho dele, ver applyOwnerAccountRecovery em
-- actions.ts). XP e histórico da Contra Bot não mudam.
-- Nome parecido e qualquer outra conta não são tocados; o
-- registro cortado dele (danielserr/danielser/danielse) é
-- o mesmo jogador e acompanha os valores pra não
-- ressuscitar o estado antigo na tabela/sync. No servidor
-- externo esta migração roda no banco local antes da baixa
-- do Neon e pode pegar zero linhas; quem garante a conta
-- pública é a recuperação pós-pull em actions.ts
-- (applyOwnerAccountRecovery), que recria a linha se ela
-- sumiu, segura os valores contra cópia velha (a fusão do
-- espelho respeita a marca abaixo, neon.ts) e fecha com a
-- marca de fim quando ele entra com a senha dele.
UPDATE profiles SET points = 1000, points_bot = 2655, wins = 0, losses = 0, verified = 1, updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) = 'danielserra';
--> statement-breakpoint
UPDATE profiles SET player_id = 10000001, updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) = 'danielserra' AND NOT EXISTS (SELECT 1 FROM profiles AS other WHERE other.player_id = 10000001 AND lower(other.name) <> 'danielserra');
--> statement-breakpoint
UPDATE players SET points = 1000, points_bot = 2655, wins = 0, losses = 0, updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) IN ('danielserra', 'danielserr', 'danielser', 'danielse');
--> statement-breakpoint
INSERT OR IGNORE INTO owner_repairs (subject, repaired_at, updated_at) VALUES ('account-recovery:danielserra:2026-12-29', CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000);
