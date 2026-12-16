export const PERMISSIONS = {
  // Módulo 01 & 02 - Empresas, Usuários e Cargos
  COMPANY_SETTINGS_VIEW: "company.settings.view",
  COMPANY_SETTINGS_MANAGE: "company.settings.manage",
  USERS_VIEW: "users.view",
  USERS_MANAGE: "users.manage",
  ROLES_VIEW: "roles.view",
  ROLES_MANAGE: "roles.manage",
  PERMISSIONS_GRANT: "permissions.grant",
  AUDIT_VIEW: "audit.view",

  // Módulo 03, 04, 05 - Produtos, Categorias, Unidades e Fornecedores
  PRODUCTS_VIEW: "products.view",
  PRODUCTS_MANAGE: "products.manage",
  CATEGORIES_MANAGE: "categories.manage",
  SUPPLIERS_VIEW: "suppliers.view",
  SUPPLIERS_MANAGE: "suppliers.manage",

  // Módulo 06 - Gestão de Estoque
  STOCK_VIEW: "stock.view",
  STOCK_INBOUND: "stock.inbound",
  STOCK_OUTBOUND: "stock.outbound",
  STOCK_ADJUST: "stock.adjust",

  // Módulo 07 - Lotes e Validade
  BATCHES_VIEW: "batches.view",
  BATCHES_MANAGE: "batches.manage",
  BATCHES_MANUAL_SELECT: "batches.manual_select",
  BATCHES_DISCARD: "batches.discard",

  // Módulo 08 - Aprovações
  APPROVALS_VIEW: "approvals.view",
  APPROVALS_DECIDE: "approvals.decide",

  // Módulo 09 - Inventário Físico
  INVENTORY_VIEW: "inventory.view",
  INVENTORY_CREATE: "inventory.create",
  INVENTORY_COUNT: "inventory.count",
  INVENTORY_RESOLVE_DIVERGENCE: "inventory.resolve_divergence",
  INVENTORY_APPROVE_ADJUSTMENT: "inventory.approve_adjustment",

  // Módulo 10 - Dashboard
  DASHBOARD_OPERATIONAL: "dashboard.operational",
  DASHBOARD_MANAGERIAL: "dashboard.managerial",
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ALL_PERMISSIONS: PermissionCode[] = Object.values(PERMISSIONS);

export const PERMISSION_CATALOG: Array<{
  code: PermissionCode;
  module: string;
  label: string;
  description: string;
}> = [
  { code: PERMISSIONS.COMPANY_SETTINGS_VIEW, module: "Empresa", label: "Visualizar configurações", description: "Consultar parâmetros operacionais e regras da empresa" },
  { code: PERMISSIONS.COMPANY_SETTINGS_MANAGE, module: "Empresa", label: "Editar configurações", description: "Alterar limites, regras de aprovação e alertas" },
  { code: PERMISSIONS.USERS_VIEW, module: "Usuários", label: "Consultar usuários", description: "Visualizar funcionários da empresa" },
  { code: PERMISSIONS.USERS_MANAGE, module: "Usuários", label: "Gerenciar usuários", description: "Criar, editar, bloquear, desativar e desligar funcionários" },
  { code: PERMISSIONS.ROLES_VIEW, module: "Cargos", label: "Consultar cargos", description: "Visualizar cargos e permissões associadas" },
  { code: PERMISSIONS.ROLES_MANAGE, module: "Cargos", label: "Gerenciar cargos", description: "Criar e editar cargos e suas permissões" },
  { code: PERMISSIONS.PERMISSIONS_GRANT, module: "Cargos", label: "Conceder/revogar permissões individuais", description: "Aplicar exceções individuais de permissão" },
  { code: PERMISSIONS.AUDIT_VIEW, module: "Auditoria", label: "Consultar trilha de auditoria", description: "Visualizar histórico de alterações em cargos e permissões" },

  { code: PERMISSIONS.PRODUCTS_VIEW, module: "Catálogo", label: "Consultar produtos", description: "Listar e visualizar detalhes de produtos e conversões" },
  { code: PERMISSIONS.PRODUCTS_MANAGE, module: "Catálogo", label: "Gerenciar produtos", description: "Cadastrar, editar, configurar lotes/validade e inativar produtos" },
  { code: PERMISSIONS.CATEGORIES_MANAGE, module: "Catálogo", label: "Gerenciar categorias", description: "Cadastrar e editar categorias de produtos" },
  { code: PERMISSIONS.SUPPLIERS_VIEW, module: "Fornecedores", label: "Consultar fornecedores", description: "Listar e consultar fornecedores" },
  { code: PERMISSIONS.SUPPLIERS_MANAGE, module: "Fornecedores", label: "Gerenciar fornecedores", description: "Cadastrar, editar e inativar fornecedores" },

  { code: PERMISSIONS.STOCK_VIEW, module: "Estoque", label: "Consultar saldos e movimentações", description: "Visualizar saldos disponíveis e histórico imutável" },
  { code: PERMISSIONS.STOCK_INBOUND, module: "Estoque", label: "Registrar entradas", description: "Solicitar ou lançar entradas de estoque" },
  { code: PERMISSIONS.STOCK_OUTBOUND, module: "Estoque", label: "Registrar saídas", description: "Solicitar ou lançar saídas de estoque" },
  { code: PERMISSIONS.STOCK_ADJUST, module: "Estoque", label: "Solicitar ajustes", description: "Registrar ou solicitar ajustes manuais de saldo" },

  { code: PERMISSIONS.BATCHES_VIEW, module: "Lotes", label: "Consultar lotes e validades", description: "Visualizar lotes, vencimentos e saldos por lote" },
  { code: PERMISSIONS.BATCHES_MANAGE, module: "Lotes", label: "Cadastrar/editar lotes", description: "Gerenciar metadados de lotes" },
  { code: PERMISSIONS.BATCHES_MANUAL_SELECT, module: "Lotes", label: "Seleção manual de lote", description: "Selecionar lote manualmente fora do FEFO com justificativa" },
  { code: PERMISSIONS.BATCHES_DISCARD, module: "Lotes", label: "Descartar lotes vencidos", description: "Registrar descarte de produtos vencidos" },

  { code: PERMISSIONS.APPROVALS_VIEW, module: "Aprovações", label: "Visualizar aprovações", description: "Visualizar fila e histórico de aprovações" },
  { code: PERMISSIONS.APPROVALS_DECIDE, module: "Aprovações", label: "Aprovar/recusar solicitações", description: "Decidir aprovações hierárquicas de movimentações" },

  { code: PERMISSIONS.INVENTORY_VIEW, module: "Inventário", label: "Consultar inventários", description: "Visualizar sessões de inventário e divergências" },
  { code: PERMISSIONS.INVENTORY_CREATE, module: "Inventário", label: "Abrir inventário", description: "Iniciar sessões de inventário físico" },
  { code: PERMISSIONS.INVENTORY_COUNT, module: "Inventário", label: "Registrar contagens", description: "Realizar 1ª, 2ª ou 3ª contagem física" },
  { code: PERMISSIONS.INVENTORY_RESOLVE_DIVERGENCE, module: "Inventário", label: "Analisar divergências", description: "Decidir divergências não resolvidas após contagens" },
  { code: PERMISSIONS.INVENTORY_APPROVE_ADJUSTMENT, module: "Inventário", label: "Aprovar ajustes de inventário", description: "Aprovar efetivação de ajustes ao final do inventário" },

  { code: PERMISSIONS.DASHBOARD_OPERATIONAL, module: "Dashboard", label: "Dashboard operacional", description: "Indicadores de estoque baixo, vencimentos e movimentações" },
  { code: PERMISSIONS.DASHBOARD_MANAGERIAL, module: "Dashboard", label: "Dashboard gerencial", description: "Indicadores consolidados, valor de estoque e giro" },
];

export const DEFAULT_ROLE_TEMPLATES: Record<string, { description: string; permissions: PermissionCode[] }> = {
  Administrador: {
    description: "Acesso administrativo completo à empresa",
    permissions: [...ALL_PERMISSIONS],
  },
  Gerente: {
    description: "Supervisão operacional, aprovações e indicadores gerenciais",
    permissions: [
      PERMISSIONS.COMPANY_SETTINGS_VIEW,
      PERMISSIONS.USERS_VIEW,
      PERMISSIONS.ROLES_VIEW,
      PERMISSIONS.AUDIT_VIEW,
      PERMISSIONS.PRODUCTS_VIEW,
      PERMISSIONS.PRODUCTS_MANAGE,
      PERMISSIONS.CATEGORIES_MANAGE,
      PERMISSIONS.SUPPLIERS_VIEW,
      PERMISSIONS.SUPPLIERS_MANAGE,
      PERMISSIONS.STOCK_VIEW,
      PERMISSIONS.STOCK_INBOUND,
      PERMISSIONS.STOCK_OUTBOUND,
      PERMISSIONS.STOCK_ADJUST,
      PERMISSIONS.BATCHES_VIEW,
      PERMISSIONS.BATCHES_MANAGE,
      PERMISSIONS.BATCHES_MANUAL_SELECT,
      PERMISSIONS.BATCHES_DISCARD,
      PERMISSIONS.APPROVALS_VIEW,
      PERMISSIONS.APPROVALS_DECIDE,
      PERMISSIONS.INVENTORY_VIEW,
      PERMISSIONS.INVENTORY_CREATE,
      PERMISSIONS.INVENTORY_COUNT,
      PERMISSIONS.INVENTORY_RESOLVE_DIVERGENCE,
      PERMISSIONS.INVENTORY_APPROVE_ADJUSTMENT,
      PERMISSIONS.DASHBOARD_OPERATIONAL,
      PERMISSIONS.DASHBOARD_MANAGERIAL,
    ],
  },
  Operacional: {
    description: "Operação cotidiana de estoque, consultas e contagens físicas",
    permissions: [
      PERMISSIONS.PRODUCTS_VIEW,
      PERMISSIONS.SUPPLIERS_VIEW,
      PERMISSIONS.STOCK_VIEW,
      PERMISSIONS.STOCK_INBOUND,
      PERMISSIONS.STOCK_OUTBOUND,
      PERMISSIONS.STOCK_ADJUST,
      PERMISSIONS.BATCHES_VIEW,
      PERMISSIONS.APPROVALS_VIEW,
      PERMISSIONS.INVENTORY_VIEW,
      PERMISSIONS.INVENTORY_COUNT,
      PERMISSIONS.DASHBOARD_OPERATIONAL,
    ],
  },
};

export interface PermissionOverrideInput {
  permissionCode: string;
  effect: "GRANT" | "REVOKE";
}

/**
 * Resolve o conjunto efetivo de permissões conforme ADR-001:
 * (Permissões do Cargo Principal ∪ GRANT individuais) \ REVOKE individuais.
 */
export function resolveEffectivePermissions(
  rolePermissions: readonly string[],
  overrides: readonly PermissionOverrideInput[]
): PermissionCode[] {
  const effective = new Set<string>(rolePermissions);

  for (const ov of overrides) {
    if (ov.effect === "GRANT") {
      effective.add(ov.permissionCode);
    }
  }

  for (const ov of overrides) {
    if (ov.effect === "REVOKE") {
      effective.delete(ov.permissionCode);
    }
  }

  return Array.from(effective) as PermissionCode[];
}
