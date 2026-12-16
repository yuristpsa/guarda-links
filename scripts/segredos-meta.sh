#!/bin/zsh
# Pede e grava no Cloudflare os segredos da Meta (cole quando pedir; nada aparece na tela)
cd "$(dirname "$0")/.."
echo "1) Cole o TOKEN DE ACESSO do WhatsApp (Etapa 1 → Gerar token):"
npx wrangler secret put WA_TOKEN
echo "2) Cole a CHAVE SECRETA DO APP (Configurações do app → Básico → Chave secreta → Mostrar):"
npx wrangler secret put WA_APP_SECRET
echo "Pronto."
