-- Limpeza do ranking duplicado: o mesmo jogador aparecia várias
-- vezes no top global (um registro por aparelho/token, com o nome
-- mudando só maiúscula/minúscula). Fica um registro por nome, o de
-- maior patente/troféus (empatou, o mais recente); os repetidos
-- são apagados. lower() do SQLite cobre ASCII; variantes com
-- acento são fundidas pelo servidor no próximo syncProfile, e a
-- tabela já mostra um jogador por nome de qualquer forma.
DELETE FROM players
WHERE EXISTS (
  SELECT 1 FROM players AS other
  WHERE lower(other.name) = lower(players.name)
    AND (
      other.trophies > players.trophies
      OR (other.trophies = players.trophies AND other.updated_at > players.updated_at)
      OR (
        other.trophies = players.trophies
        AND other.updated_at = players.updated_at
        AND other.token < players.token
      )
    )
);
--> statement-breakpoint
-- Contas repetidas do mesmo nome: os códigos continuam valendo,
-- mas todas ficam com a maior patente/troféus dele.
UPDATE accounts
SET trophies = (
  SELECT MAX(other.trophies) FROM accounts AS other
  WHERE lower(other.name) = lower(accounts.name)
);
