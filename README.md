# SGEI — Sistema Web de Gestão de Estoque e Inventário (SaaS Multiempresa)

<p>
  <img src="https://img.shields.io/badge/Next.js-15-black?logo=next.js" alt="Next.js 15" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Express-API_REST-000000?logo=express" alt="Express" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Prisma-ORM-2D3748?logo=prisma" alt="Prisma" />
  <img src="https://img.shields.io/badge/Vitest-Automated_Tests-6E9F18?logo=vitest&logoColor=white" alt="Vitest" />
</p>

Aplicação **Full Stack SaaS multiempresa** projetada para empresas comerciais e farmácias, oferecendo controle completo de catálogo, código de barras (EAN), conversão automática de unidades, rastreabilidade de lotes e validade (**FEFO**), aprovações hierárquicas, inventário físico com até 3 contagens e dashboard gerencial/operacional.

---

## Arquitetura do Monorepo

```mermaid
flowchart LR
  Web["apps/web (Next.js 15 + Tailwind CSS)"] -->|REST + JWT Bearer| Api["apps/api (Express + Zod + Prisma)"]
  Shared["packages/shared (RBAC, Schemas Zod, Regras Puras)"] --> Web
  Shared --> Api
  Api --> Pg["PostgreSQL 16 (Transações Atômicas & Isolamento por companyId)"]
```

- **`packages/shared`**: catálogo de permissões (`RBAC`), schemas Zod compartilhados e motor puro de regras (conversão de unidades, alocação FEFO, reconstrução temporal de saldo, avaliação de divergências e sugestão de reposição).
- **`apps/api`**: API REST multiempresa em Express + TypeScript + Prisma ORM, com sessões revogáveis no banco, bloqueio de autoaprovação e suíte de testes automatizados com Vitest + Supertest.
- **`apps/web`**: interface web responsiva no padrão *Clínico Moderno Claro*, com barra lateral retrátil, busca universal por EAN/SKU (`Ctrl + K` / `F2`), tela inicial setorizada (`/inicio`), lançamento em lote (romaneio), contagem cega e exportação CSV.
- **`docs/ADR-001-pendencias-especificacao.md`**: registro das decisões arquiteturais adotadas para as regras de negócio e inventário.

---

## Principais Funcionalidades Implementadas

- **Multiempresa & Segurança (RBAC):** login por identificador da empresa + e-mail + senha, troca obrigatória de senha no 1º acesso, revogação imediata de sessões ao bloquear/desligar funcionários, cargos personalizados com concessões/revogações individuais (`GRANT`/`REVOKE`) e trilha de auditoria imutável.
- **Produtos, Unidades & Compra Inteligente:** cadastro com SKU e código de barras (`EAN`), unidades alternativas com fator de conversão preservado em cada movimentação e análise de reposição baseada no giro dos últimos 30 dias (cobertura em dias e último fornecedor).
- **Lotes, Validade FEFO & Pré-Vencidos:** priorização automática do vencimento mais próximo nas saídas, bloqueio comercial de lotes vencidos, seleção manual justificada por usuários autorizados, painel de pré-vencidos por faixa de dias com valor financeiro em risco (`R$`) e descarte autorizado.
- **Movimentações & Aprovações:** lançamento individual ou em romaneio multi-itens em transação única, preview FEFO ao vivo, proteção atômica contra saldo negativo sob concorrência, histórico imutável e aprovação hierárquica com bloqueio de autoaprovação.
- **Inventário Físico & Divergências:** abertura com snapshot de referência, suporte a **contagem cega**, contagem por lote ou total, reconstrução temporal considerando movimentações ocorridas durante a contagem, recontagem obrigatória, 3ª contagem por consenso (2 de 3) e encaminhamento para análise manual quando necessário.

---

## Como Executar Localmente

### Pré-requisitos
- Node.js 20+
- Docker Desktop (ou instância PostgreSQL 16 local)

### Passo a Passo

1. **Configurar variáveis de ambiente:**
   ```powershell
   Copy-Item .env.example .env
   Copy-Item .env.example apps\api\.env
   ```

2. **Subir o banco PostgreSQL:**
   ```powershell
   docker compose up -d
   ```

3. **Instalar dependências e gerar o Prisma Client:**
   ```powershell
   npm install
   npm run db:generate
   ```

4. **Aplicar migrations e popular dados de demonstração:**
   ```powershell
   npm run db:migrate
   npm run db:seed
   ```
   O seed cria duas empresas independentes para validar o isolamento multiempresa:
   - **`farmacia-saude`**: `admin@saude.com`, `gerente@saude.com`, `operador@saude.com` (senha: `Senha@123`)
   - **`distribuidora-alpha`**: `admin@alpha.com` (senha: `Senha@123`)

5. **Iniciar API e Frontend em desenvolvimento:**
   ```powershell
   npm run dev:api
   npm run dev:web
   ```
   Acesse **http://localhost:3000** no navegador.

---

## Testes e Qualidade

```powershell
npm run test       # Vitest (regras puras em @sgei/shared e rotas/RBAC/FEFO em @sgei/api)
npm run typecheck  # Verificação estrita de tipos nos 3 workspaces
npm run build      # Build de produção completo
```

---

## Deploy em Nuvem (Vercel + Railway/Render)

O projeto já está preparado para publicar o frontend (`apps/web`) na **Vercel** e a API (`apps/api`) + **PostgreSQL** no **Railway** ou **Render**.

### 1. Backend (`apps/api`) + PostgreSQL (Railway ou Render)
- **Build Command:** `npm install && npm run build:api`
- **Start Command:** `npm run db:migrate:deploy --workspace=@sgei/api && npm run start:api`
- **Variáveis de ambiente obrigatórias:**
  - `NODE_ENV=production`
  - `DATABASE_URL=<string de conexão do PostgreSQL>`
  - `JWT_SECRET=<chave aleatória forte com 32+ caracteres>`
  - `CORS_ORIGIN=https://seu-app.vercel.app`
  - `APP_URL=https://seu-app.vercel.app`
  - `COOKIE_SAME_SITE=lax` *(use `none` apenas no modo cross-domain direto abaixo)*

### 2. Frontend (`apps/web`) na Vercel
- Importe o repositório `santosygor/sgei-saas` na Vercel.
- Defina **Root Directory** como `apps/web` (o arquivo `apps/web/vercel.json` já cuida da instalação e build do monorepo).
- Escolha como conectar com a API:
  - **Opção A — Proxy no mesmo domínio (Recomendada):** defina `API_PROXY_TARGET=https://sua-api.up.railway.app` nas Environment Variables da Vercel (antes do build) e mantenha `COOKIE_SAME_SITE=lax` na API. O navegador conversa apenas com o domínio da Vercel, evitando bloqueio de cookies de terceiros.
  - **Opção B — Cross-domain direto:** na Vercel defina `NEXT_PUBLIC_API_URL=https://sua-api.up.railway.app/api/v1` e na API defina `COOKIE_SAME_SITE=none` e `COOKIE_SECURE=true`.
