-- Aida · 0005 · Il proprietario dei dati deve poter eseguire `set role aida_agent`.
-- Da PostgreSQL 16 chi crea un ruolo ne riceve solo l'amministrazione (ADMIN), non il permesso SET:
-- su Supabase (PostgreSQL 17, utente `postgres` non superutente) `set local role aida_agent` fallirebbe.
-- Su PGlite il proprietario è superutente e il controllo non cambia nulla.
do $$
declare r text;
begin
  foreach r in array array['aida_agent', 'authenticated'] loop
    if not pg_has_role(current_user, r, 'SET') then
      execute format('grant %I to %I with set true', r, current_user);
    end if;
  end loop;
end $$;
