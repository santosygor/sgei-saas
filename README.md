# SGEI — Sistema Web de Gestão de Estoque e Inventário (SaaS Multiempresa)

Aplicação Full Stack Web para gestão multiempresa de estoque, controle de lotes e validade (**FEFO**), conversão automática de unidades, fluxos de aprovação hierárquica e inventário físico com tratamento de divergências (até 3 contagens e reconstrução temporal de saldo).

## Stack Tecnológica

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS
- **Backend:** Node.js, Express, TypeScript, API REST, Zod
- **Banco de Dados:** PostgreSQL + Prisma ORM
- **Testes:** Vitest + Supertest

## Estrutura do Projeto

- `packages/shared`: Catálogo de permissões (RBAC), schemas Zod compartilhados e motor puro de regras (conversões, FEFO, divergências e reconstrução de inventário).
- `apps/api`: Backend Express multiempresa, autenticação JWT + sessões revogáveis no PostgreSQL, transações atômicas e suíte de testes Vitest.
- `apps/web`: Interface web Next.js cobrindo todos os 10 módulos do DRS.
- `docs/ADR-001-pendencias-especificacao.md`: Decisões arquiteturais para os 12 itens da Seção 10 do DRS.

## Como Executar Localmente

1. **Configurar variáveis de ambiente:**
   ```bash
   cp .env.example .env
   ```
   *(Copie também para `apps/api/.env` caso não exporte no shell)*

2. **Subir PostgreSQL com Docker:**
   ```bash
   docker compose up -d
   ```

3. **Instalar dependências e gerar Prisma Client:**
   ```bash
   npm install
   npm run db:generate
   ```

4. **Executar migrations e seed inicial:**
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
   O seed cria duas empresas para validar o isolamento multiempresa:
   - **`farmacia-saude`** (`admin@saude.com`, `gerente@saude.com`, `operador@saude.com` — senha `Senha@123`)
   - **`distribuidora-alpha`** (`admin@alpha.com` — senha `Senha@123`)

5. **Rodar API e Frontend:**
   ```bash
   npm run dev:api
   npm run dev:web
   ```

## Testes e Validações

```bash
npm run test
npm run typecheck
npm run build
```
