#!/usr/bin/env bash
# Aida · carica su Vercel i segreti del database condiviso, senza stamparli.
#
# Legge ~/.mekai-hub/aida.env (o AIDA_SECRETS_FILE) e imposta, per production e preview:
#   DATABASE_URL         → Supabase "Transaction pooler" (porta 6543, adatto alle funzioni serverless)
#   DATABASE_LISTEN_URL  → Supabase "Session pooler" (porta 5432, per gli eventi in tempo reale)
#   AIDA_JWT_SECRET      → firma delle sessioni (generata una volta e conservata nel file dei segreti)
#   ANTHROPIC_API_KEY    → solo se presente nel file
# e DATABASE_URL anche per development (Session pooler), così `vercel env pull` la porta in locale.
#
# Uso (dalla radice del repo, dopo `npx vercel login` e `npx vercel link`):
#   bash scripts/vercel-env.sh
set -euo pipefail

FILE="${AIDA_SECRETS_FILE:-$HOME/.mekai-hub/aida.env}"
[ -f "$FILE" ] || { echo "File dei segreti non trovato: $FILE" >&2; exit 1; }

get() { grep -E "^$1=" "$FILE" | tail -1 | cut -d= -f2- || true; }

SESSION_URL="$(get DATABASE_URL)"
[ -n "$SESSION_URL" ] || { echo "DATABASE_URL mancante in $FILE" >&2; exit 1; }
TX_URL="${SESSION_URL/:5432\//:6543/}"

JWT="$(get AIDA_VERCEL_JWT_SECRET)"
if [ -z "$JWT" ]; then
  JWT="$(openssl rand -hex 48)"
  echo "AIDA_VERCEL_JWT_SECRET=$JWT" >> "$FILE"
  chmod 600 "$FILE"
fi

VERCEL="${VERCEL_BIN:-npx --yes vercel@latest}"

put() {
  local name="$1" value="$2"
  for target in production preview; do
    $VERCEL env rm "$name" "$target" --yes >/dev/null 2>&1 || true
    printf '%s' "$value" | $VERCEL env add "$name" "$target" --sensitive >/dev/null
  done
  echo "✓ $name"
}

put DATABASE_URL "$TX_URL"

# Ambiente "development": è quello che `vercel env pull` scarica per chi lavora in locale.
# Le variabili sensibili non si possono scaricare, quindi qui il valore è cifrato ma leggibile dal team.
$VERCEL env rm DATABASE_URL development --yes >/dev/null 2>&1 || true
printf '%s' "$SESSION_URL" | $VERCEL env add DATABASE_URL development >/dev/null
echo "✓ DATABASE_URL (development, per vercel env pull)"
put DATABASE_LISTEN_URL "$SESSION_URL"
put AIDA_JWT_SECRET "$JWT"
ANTHROPIC="$(get ANTHROPIC_API_KEY)"
if [ -n "$ANTHROPIC" ]; then put ANTHROPIC_API_KEY "$ANTHROPIC"; else echo "· ANTHROPIC_API_KEY assente: gli agenti useranno il motore a regole"; fi
