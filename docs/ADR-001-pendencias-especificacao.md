# ADR-001: Resolução das Pendências de Especificação (Seção 10 do DRS)

**Status:** Aprovado para o MVP 1.0  
**Data:** 2026-12-16  
**Escopo:** SGEI — Sistema Web de Gestão de Estoque e Inventário

Este documento registra as decisões arquiteturais adotadas para os 12 itens em aberto listados na Seção 10 do DRS, garantindo previsibilidade, rastreabilidade e aderência às regras de negócio.

---

## 1. Critério definitivo para determinar a quantidade final quando três contagens forem realizadas
- **Decisão:** Regra de **consenso por maioria (2 de 3)**.
  - Se a 3ª contagem coincidir com a 1ª ou com a 2ª contagem (considerando tolerância numérica exata para inteiros/decimais normalizados), a quantidade coincidente é eleita automaticamente como quantidade final (`finalQuantity`), mantendo o registro das três contagens.

## 2. Procedimento quando as três contagens apresentarem resultados diferentes
- **Decisão:** O item entra automaticamente no status `PENDING_ANALYSIS` (**Análise de Divergência Obrigatória**).
  - Nenhuma média aritmética é aplicada automaticamente, pois médias podem mascarar erros operacionais ou fraudes (especialmente em farmácias/produtos controlados).
  - Um supervisor/gerente autorizado (`inventory.resolve_divergence`) deve analisar o histórico das 3 contagens, movimentações concorrentes e definir manualmente a `finalQuantity` mediante justificativa obrigatória.

## 3. Fórmula e parâmetros exatos para os limites de divergência
- **Decisão:** Validação dupla configurável por empresa (`CompanySettings`):
  - `inventoryDivergenceQtyLimit` (limite absoluto na unidade principal, padrão: `0` — qualquer diferença exige recontagem se configurado estrito, ou ex. `5`).
  - `inventoryDivergencePctLimit` (limite percentual sobre o saldo esperado, padrão: `2%`).
  - Fórmula:
    - $\text{divergênciaAbs} = |\text{quantidadeContada} - \text{saldoEsperado}|$
    - $\text{divergênciaPct} = \begin{cases} 100\% & \text{se } \text{saldoEsperado} = 0 \text{ e } \text{quantidadeContada} > 0 \\ \frac{\text{divergênciaAbs}}{\text{saldoEsperado}} \times 100 & \text{caso contrário} \end{cases}$
  - Se $\text{divergênciaAbs} > \text{limiteAbs}$ **OU** $\text{divergênciaPct} > \text{limitePct}$, dispara recontagem obrigatória (`RECOUNT_REQUIRED`).

## 4. Reconstrução do saldo esperado durante inventários com movimentações simultâneas
- **Decisão:** **Snapshot + Delta Temporal de Movimentações Confirmadas**.
  - Na abertura do inventário (`startedAt`), registra-se `referenceStock` para cada item (ou lote).
  - No momento em que a contagem é consolidada (`cutoffAt` ou encerramento da contagem do item), o saldo esperado é:
    $$\text{saldoEsperado} = \text{referenceStock} + \sum \text{Entradas/AjustesPositivos}_{\text{confirmadas entre } startedAt \text{ e } cutoffAt} - \sum \text{Saídas/Descartes/AjustesNegativos}_{\text{confirmados entre } startedAt \text{ e } cutoffAt}$$

## 5. Tratamento de movimentações ocorridas durante a contagem e após o registro de uma contagem individual
- **Decisão:** Cada registro de contagem (`InventoryCount`) armazena o timestamp `countedAt`.
  - Movimentações confirmadas **antes** de `countedAt` compõem o `expectedAtCount` daquela contagem específica.
  - Movimentações confirmadas **após** a última contagem e antes do fechamento do inventário continuam permitidas (RN009) e são somadas/subtraídas no cálculo final do ajuste de inventário (`deltaAfterCount`), de modo que o ajuste gerado represente fielmente a diferença real sem apagar vendas/entradas ocorridas durante a apuração.

## 6. Regras de precedência entre permissões do cargo e permissões individuais
- **Decisão:** Modelo **Cargo Base + Sobrescrita Individual Explícita (`GRANT` / `REVOKE`)**.
  - Conjunto efetivo: `(Permissões do Cargo Principal ∪ Concessões Individuais GRANT) \ Revogações Individuais REVOKE`.
  - Revogações individuais (`REVOKE`) têm precedência máxima sobre qualquer permissão herdada do cargo.
  - Administradores da empresa possuem flag ou cargo raiz protegido contra autorremoção do último admin ativo.

## 7. Campos obrigatórios de cada tipo de movimentação
- **Decisão:**
  - **Comuns a todas:** `productId`, `type`, `quantity` (> 0), `unitCode`, `userId` (do token).
  - **INBOUND (Entrada):** `supplierId` (opcional/configurável, recomendado), `batchNumber` e `expiryDate` obrigatórios se `product.requiresBatch` / `requiresExpiry`.
  - **OUTBOUND (Saída):** seleção FEFO automática; se seleção manual (`batchId` explícito), exige permissão `batches.manual_select` + `reason` obrigatório (mín. 5 caracteres).
  - **ADJUSTMENT_IN / ADJUSTMENT_OUT:** `reason` obrigatório (mín. 5 caracteres) + `batchId` se controlado por lote.
  - **DISCARD (Descarte de vencidos/avaria):** `batchId` (se lote), `reason` obrigatório e fluxo de autorização conforme configuração.

## 8. Tratamento de exclusão, inativação e arquivamento de produtos e fornecedores
- **Decisão:** **Soft-delete / Inativação lógica (`isActive = false`, `archivedAt`)**.
  - Produtos e fornecedores com histórico de movimentação ou inventário jamais são excluídos fisicamente (`DELETE`), preservando integridade referencial, auditoria e conformidade (RNF009, RNF017).
  - Itens inativos ficam ocultos para novas operações, mas continuam visíveis em relatórios e históricos passados.

## 9. Critérios de cálculo do valor estimado do estoque
- **Decisão:** **Custo unitário médio/cadastral (`costPrice`) na unidade principal**.
  - `valorItem = currentStock * costPrice` (em centavos/Decimal(14,4) para evitar erros de ponto flutuante).
  - Em entradas com custo informado (`unitCost`), atualiza-se o custo médio ponderado do produto quando aplicável.

## 10. Política de backup, recuperação e retenção de dados
- **Decisão:**
  - Dados transacionais (`StockMovement`, `InventorySession`, `ApprovalRequest`, `PermissionAuditLog`) são **append-only** (imutáveis).
  - Backups lógicos diários (`pg_dump` automatizável via cron/Docker volume) com retenção mínima de 30 dias e conformidade LGPD (anonimização apenas de PII opcional mediante solicitação legal, preservando IDs internos e registros fiscais/operacionais).

## 11. Requisitos específicos de desempenho e disponibilidade
- **Decisão:**
  - Índices compostos em todas as tabelas multiempresa começando por `companyId` (`(companyId, productId)`, `(companyId, createdAt)`, `(companyId, expiryDate)`).
  - Paginação padrão em listagens (`page`, `limit <= 100`).
  - Meta de resposta p95 < 300ms para consultas e < 500ms para transações de movimentação.

## 12. Definição dos critérios de aceite detalhados de cada módulo
- **Decisão:** Cada módulo (01 a 10) possui critérios verificáveis via suíte automatizada em `apps/api/tests/` (Vitest) cobrindo isolamento multiempresa, RBAC no servidor, FEFO, bloqueio de saldo negativo sob concorrência, bloqueio de autoaprovação e reconstrução de inventário com 3 contagens.
