#!/usr/bin/env bash
# Atalho para publicar no GitHub: ./publicar.sh "mensagem do commit"
# Sem mensagem, usa "Atualização <data e hora>".
# Nunca publica server/config.json (senha de admin) nem handoff.md.
set -e
cd "$(dirname "$0")"
msg="${1:-Atualização $(date '+%d/%m/%Y %H:%M')}"

git add -A
git reset -q -- server/config.json handoff.md 2>/dev/null || true

if git diff --cached --quiet; then
  echo "Nada novo para publicar."
  exit 0
fi

git status --short
git commit -q -m "$msg

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
git push origin "$(git rev-parse --abbrev-ref HEAD)"
echo "Publicado: $(git log --oneline -1)"
