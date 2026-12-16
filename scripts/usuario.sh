#!/bin/zsh
# Cadastra/atualiza um usuário: ./scripts/usuario.sh <id> <numero-whatsapp> <senha> [--local]
# Ex.: ./scripts/usuario.sh 2 5511976543210 minha-senha
set -e
cd "$(dirname "$0")/.."
id=$1; wa=$(echo "$2" | tr -cd '0-9'); senha=$3; where=${4:---remote}
hash=$(printf "%s" "$senha" | shasum -a 256 | cut -d' ' -f1)
flags=($where); [[ $where == --local ]] && flags+=(--env local)
npx wrangler d1 execute guarda-links $flags --command \
  "INSERT INTO users (id, wa_id, token_hash) VALUES ($id, '$wa', '$hash')
   ON CONFLICT(id) DO UPDATE SET wa_id = excluded.wa_id, token_hash = excluded.token_hash" | tail -2
