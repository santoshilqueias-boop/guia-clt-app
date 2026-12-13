# Guia do CLT 2027 — Meu Plano de 90 Dias

Site (GitHub Pages) + servidor de acesso (Cloudflare Worker).

## Conteúdo
- `index.html` — o site (planejador, tela de acesso por e-mail e código, botão de PDF)
- `backend/worker.js` — servidor que valida compradores (Kiwify), envia o código por e-mail e trava o aparelho

## 1. Publicar o site no GitHub Pages
1. Crie um repositório **público** no GitHub (ex.: `guia-clt-app`).
2. Envie `index.html` e a pasta `backend` (arrastar e soltar no GitHub funciona).
3. Em **Settings → Pages**, escolha a branch `main` e a pasta `/ (root)`. O endereço será `https://SEUUSUARIO.github.io/guia-clt-app/`.
4. **Nunca envie o PDF do e-book nem chaves/senhas para o repositório**: ele é público.

## 2. Configurar o servidor (Cloudflare, plano gratuito)
1. Crie uma conta em cloudflare.com → **Workers & Pages → Create → Worker**. Cole o conteúdo de `backend/worker.js`.
2. Em **Storage → KV**, crie um namespace e ligue ao Worker com o nome de variável `DB`.
3. Em **Settings → Variables and Secrets**, crie os *Secrets*: `ADMIN_KEY` (senha longa só sua), `KIWIFY_TOKEN` (token longo e aleatório) e `RESEND_KEY` (chave do serviço de e-mail). Crie a variável `FROM_EMAIL`, ex.: `Guia do CLT <acesso@seudominio.com.br>`.
4. No topo do `worker.js`, troque `ALLOWED_ORIGIN` pelo endereço do seu site (sem barra no final).

## 3. Conectar a Kiwify
Kiwify → **Apps → Webhooks → Criar webhook**: URL `https://SEU-WORKER.workers.dev/kiwify`, o mesmo token do `KIWIFY_TOKEN`, e os gatilhos *compra aprovada*, *compra reembolsada* e *chargeback*. Use **Testar Webhook** e **Ver logs** para confirmar que o e-mail do comprador chega no campo `Customer.email`.

## 4. Ligar o site ao servidor
No `index.html`, na linha `const API = "";`, cole a URL do Worker (ex.: `https://guia-clt.seuusuario.workers.dev`) e envie o arquivo de novo ao GitHub. Enquanto `API` estiver vazio, o site roda em modo teste (qualquer e-mail, código `DEMO`) — **apague esse modo teste antes de vender**, preenchendo `API`.

## Administração (use um app como Postman/Insomnia ou `curl`)
- Liberar alguém manualmente: `POST /admin/add` com `{"email":"..."}`
- Liberar troca de aparelho: `POST /admin/reset` com `{"email":"..."}`
- Cabeçalho nos dois: `Authorization: Bearer SUA_ADMIN_KEY`

## Antes de lançar
Teste de ponta a ponta com uma compra real (ou de baixo valor), inclusive o PDF no celular. Inclua aviso de privacidade (LGPD): o servidor guarda apenas o e-mail do comprador e o identificador do aparelho; os dados financeiros ficam no aparelho do usuário.
