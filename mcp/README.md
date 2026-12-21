# Conector do Lembrança para o Claude (MCP)

Servidor MCP que deixa o Claude (inclusive o Claude Duet) ler e alterar as tarefas do Governança,
o cardápio e os pratos do Comelança e a lista de compras. Roda de graça na Cloudflare Workers e usa
o mesmo Firestore do app, entrando com uma conta própria do Claude no Firebase.

- `src/index.ts`: MCP em `/mcp` (HTTP sem estado) e login OAuth com a senha do conector em `/authorize`.
- `src/tools.ts`: as ferramentas (mesmas regras do app: recorrência, urgência, escola, compras).
- `src/store.ts`: acesso ao Firestore pela API REST.

Publicação: `.github/workflows/mcp.yml` (segredos `CLOUDFLARE_API_TOKEN`, `LEMBRANCA_CLAUDE_EMAIL`,
`LEMBRANCA_CLAUDE_PASSWORD`, `LEMBRANCA_CONNECTOR_PASSWORD`; `CLOUDFLARE_ACCOUNT_ID` é opcional).

Teste local com o emulador do Firebase: crie `mcp/.dev.vars` com `CLAUDE_EMAIL`, `CLAUDE_PASSWORD`,
`CONNECTOR_PASSWORD`, `AUTH_URL=http://127.0.0.1:9099/identitytoolkit.googleapis.com` e
`FIRESTORE_URL=http://127.0.0.1:8085`, depois `npm run dev`.
