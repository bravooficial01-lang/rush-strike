-- Limpeza do nome cortado no ranking: um registro antigo ficou com
-- o nome da conta faltando as últimas letras (ex.: "danielser" em
-- vez de "danielserra", mesmo jogador, mesmos troféus) e aparecia
-- como um segundo jogador no top global, na frente pelo desempate.
-- Nome cortado aqui = prefixo do nome de uma conta, faltando de 1
-- a 3 letras, com pelo menos 6 letras, e que não é ele mesmo o
-- nome exato de outra conta. Os troféus dele fundem no registro do
-- nome completo da conta (e na conta), e o registro cortado é
-- apagado: fica um jogador só, com o nome completo.
UPDATE accounts
SET trophies = MAX(trophies, COALESCE((
  SELECT MAX(p.trophies) FROM players AS p
  WHERE lower(p.name) = lower(accounts.name)
     OR (
       length(p.name) >= 6
       AND length(accounts.name) - length(p.name) BETWEEN 1 AND 3
       AND substr(lower(accounts.name), 1, length(p.name)) = lower(p.name)
       AND NOT EXISTS (
         SELECT 1 FROM accounts AS other
         WHERE lower(other.name) = lower(p.name)
       )
     )
), trophies))
WHERE EXISTS (
  SELECT 1 FROM players AS v
  WHERE length(v.name) >= 6
    AND length(accounts.name) - length(v.name) BETWEEN 1 AND 3
    AND substr(lower(accounts.name), 1, length(v.name)) = lower(v.name)
    AND NOT EXISTS (
      SELECT 1 FROM accounts AS other
      WHERE lower(other.name) = lower(v.name)
    )
);
--> statement-breakpoint
UPDATE players
SET trophies = MAX(trophies, COALESCE((
  SELECT MAX(v.trophies) FROM players AS v
  WHERE length(v.name) >= 6
    AND length(players.name) - length(v.name) BETWEEN 1 AND 3
    AND substr(lower(players.name), 1, length(v.name)) = lower(v.name)
    AND NOT EXISTS (
      SELECT 1 FROM accounts AS other
      WHERE lower(other.name) = lower(v.name)
    )
), trophies))
WHERE EXISTS (
  SELECT 1 FROM accounts AS a
  WHERE lower(a.name) = lower(players.name)
);
--> statement-breakpoint
DELETE FROM players
WHERE length(name) >= 6
  AND NOT EXISTS (
    SELECT 1 FROM accounts AS other
    WHERE lower(other.name) = lower(players.name)
  )
  AND EXISTS (
    SELECT 1 FROM accounts AS a
    JOIN players AS exact ON lower(exact.name) = lower(a.name)
    WHERE length(a.name) - length(players.name) BETWEEN 1 AND 3
      AND substr(lower(a.name), 1, length(players.name)) = lower(players.name)
  );
