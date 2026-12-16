# Guarda Links

Bot de WhatsApp que recebe os links que você manda (Instagram, Facebook, LinkedIn, YouTube, lojas…),
categoriza (filme, série, curso, produto, jogo…) e mostra tudo num app web instalável no Android e no PC.
Filmes/séries ganham "onde assistir" (TMDB, Brasil) e jogos o preço na Steam.

Tudo roda em planos gratuitos: Meta WhatsApp Cloud API + Cloudflare Workers, D1, Workers AI e Assets.

## Como usar
- Mande (ou **encaminhe**) mensagens com links para o número-bot. Dá para encaminhar várias mensagens antigas de uma vez.
- Escreva uma dica junto se quiser forçar a categoria: `filme`, `série`, `curso`, `comprar`, `jogo`, `livro`, `receita`, `lugar`.
- Mande `resumo` para ver quantos itens estão pendentes por categoria.
- No app: filtre por categoria, busque, marque como visto/arquivado e corrija a categoria.
- Com o app instalado no Android, ele também aparece no menu **Compartilhar**.

## Configuração (uma vez)

### 1. Cloudflare
```
npm install
npx wrangler login
npx wrangler d1 create guarda-links      # copie o database_id para o wrangler.toml (substitua os zeros na seção principal)
npm run db:remote
npm run deploy                           # anote a URL: https://guarda-links.<sua-conta>.workers.dev
```

### 2. Meta (WhatsApp Cloud API)
1. Em developers.facebook.com → **Criar app** → tipo *Business* → adicione o produto **WhatsApp**.
2. Em *WhatsApp → Configuração da API*, use o **número de teste** gratuito e adicione o seu celular como destinatário.
3. Copie o *Phone number ID* e gere um token de acesso. Para não expirar, crie um *System User* no Business Manager com permissão `whatsapp_business_messaging` e gere um token permanente.
4. Configure os segredos:
   ```
   npx wrangler secret put WA_TOKEN
   npx wrangler secret put WA_PHONE_ID
   npx wrangler secret put WA_VERIFY_TOKEN   # invente um texto
   npx wrangler secret put WA_APP_SECRET     # Configurações do app → Básico → Chave secreta
   ```
5. Cadastre cada usuário (número do WhatsApp + senha do app): `./scripts/usuario.sh 1 5511999998888 'sua-senha'`.
6. Em *WhatsApp → Configuração → Webhook*: URL `https://guarda-links.<sua-conta>.workers.dev/webhook`, token = o `WA_VERIFY_TOKEN`. Assine o campo **messages**.
7. Salve o número-bot nos seus contatos e mande um link. 🎉

### 3. Opcional: onde assistir
Crie uma conta grátis em themoviedb.org → Configurações → API → copie o *API Read Access Token*:
```
npx wrangler secret put TMDB_TOKEN
```

## Desenvolvimento local
```
cp .dev.vars.example .dev.vars
npx wrangler d1 migrations apply guarda-links --local --env local
npm run dev:local     # sem Workers AI: usa classificação heurística
npm test
```
Simular uma mensagem: `curl -X POST localhost:8787/webhook -d '{"entry":[{"changes":[{"value":{"messages":[{"id":"x","from":"1","type":"text","text":{"body":"filme https://..."}}]}}]}]}'`
Disparar o cron: `curl localhost:8787/cdn-cgi/handler/scheduled`

## Estado atual
- Em uso diário por duas pessoas: cada conta é identificada pelo número de WhatsApp de quem envia e entra no app com a própria senha (tabela `users`, só o hash da senha é guardado). Cadastro: `scripts/usuario.sh`.
- Roda com o número de teste gratuito da Meta. Ele **não pode enviar mensagens para o Brasil** (erro 130497), então as respostas do bot ficam desligadas (`REPLIES = "off"`) e a confirmação é pelo app.
- Para ter resposta no WhatsApp: registrar um número próprio na Meta e trocar `REPLIES` para `"on"`.
- `GET /api/admin/subscription?waba=<id>` (somente o usuário 1) mostra/inscreve (`&subscribe=1`) o app na conta do WhatsApp — necessário uma vez se as mensagens não chegarem ao webhook.

## Limites conhecidos
- O bot só vê o que é enviado para ele; não lê outras conversas.
- Instagram e LinkedIn muitas vezes escondem o conteúdo sem login. Nesses casos o item fica com a URL e a marca "revisar categoria". Escrever uma dica junto resolve.
- O número de teste da Meta é para uso pessoal (até 5 destinatários), o que basta aqui.
