-- Aida · 0008 · Transazioni lasciate a metà.
-- Su Vercel una funzione può essere congelata mentre ha una transazione aperta (es. lavoro in background
-- dell'autopilota dopo la chiusura dello stream). Quella transazione resterebbe «idle in transaction»
-- tenendo i blocchi sulle tabelle: il ripristino della demo e altre scritture andrebbero in timeout.
-- Postgres chiude da sé le transazioni inattive da più di 20 secondi (annullandole: i dati restano coerenti).
-- Vale per le nuove sessioni del proprietario dei dati, che è l'utente con cui si collegano tutti i servizi.
-- Solo su un database condiviso (utente non superuser, come su Supabase): su PGlite c'è una sola sessione,
-- nessuno da bloccare, e chiuderla fermerebbe il database incorporato.
do $$
begin
  if not (select rolsuper from pg_roles where rolname = current_user) then
    execute format('alter role %I set idle_in_transaction_session_timeout = %L', current_user, '20s');
  end if;
end $$;
