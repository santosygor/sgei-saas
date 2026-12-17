import { z } from "zod";

export const companyCodeRegex = /^[a-z0-9-]+$/;

export const companySegmentEnum = z.enum(["PHARMACY", "BEVERAGE_LOGISTICS", "GENERAL"]);
export type CompanySegment = z.infer<typeof companySegmentEnum>;

export const registerCompanySchema = z.object({
  companyName: z.string().min(2, "Nome da empresa deve ter ao menos 2 caracteres").max(120),
  companyCode: z
    .string()
    .min(2, "Identificador deve ter ao menos 2 caracteres")
    .max(40)
    .regex(companyCodeRegex, "Use apenas letras minúsculas, números e hífen"),
  cnpj: z.string().max(20).optional().nullable(),
  segment: companySegmentEnum.optional().default("GENERAL"),
  adminName: z.string().min(2, "Nome do administrador obrigatório").max(120),
  adminEmail: z.string().email("E-mail inválido"),
  adminPassword: z.string().min(8, "Senha deve ter ao menos 8 caracteres").max(100),
});

export const loginSchema = z.object({
  companyCode: z.string().min(2, "Identificador da empresa obrigatório").trim().toLowerCase(),
  email: z.string().email("E-mail inválido").trim().toLowerCase(),
  password: z.string().min(1, "Senha obrigatória"),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Senha atual obrigatória"),
  newPassword: z.string().min(8, "Nova senha deve ter ao menos 8 caracteres").max(100),
});

export const forgotPasswordSchema = z.object({
  companyCode: z.string().min(2, "Identificador da empresa obrigatório").trim().toLowerCase(),
  email: z.string().email("E-mail inválido").trim().toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(16, "Token inválido"),
  newPassword: z.string().min(8, "Nova senha deve ter ao menos 8 caracteres").max(100),
});

export const createUserSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email().trim().toLowerCase(),
  roleId: z.string().uuid("Cargo inválido"),
  initialPassword: z.string().min(8, "Senha inicial deve ter ao menos 8 caracteres").max(100),
});

export const updateUserSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  roleId: z.string().uuid().optional(),
  status: z.enum(["ACTIVE", "BLOCKED", "INACTIVE", "TERMINATED"]).optional(),
});

export const roleSchema = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(255).optional().nullable(),
  permissions: z.array(z.string()).default([]),
});

export const permissionOverrideSchema = z.object({
  permissionCode: z.string().min(2),
  effect: z.enum(["GRANT", "REVOKE"]),
  reason: z.string().max(255).optional(),
});

export const categorySchema = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(255).optional().nullable(),
});

export const supplierSchema = z.object({
  name: z.string().min(2).max(120),
  document: z.string().max(30).optional().nullable(),
  email: z.string().email("E-mail inválido").optional().nullable().or(z.literal("")),
  phone: z.string().max(30).optional().nullable(),
  address: z.string().max(255).optional().nullable(),
});

export const createProductSchema = z.object({
  sku: z.string().min(1, "SKU obrigatório").max(50),
  barcode: z.string().max(40).optional().nullable(),
  name: z.string().min(2, "Nome obrigatório").max(160),
  description: z.string().max(500).optional().nullable(),
  categoryId: z.string().uuid().optional().nullable(),
  mainUnit: z.string().min(1, "Unidade principal obrigatória").max(20).toUpperCase(),
  minStock: z.number().min(0).default(0),
  costPrice: z.number().min(0).default(0),
  requiresBatch: z.boolean().default(false),
  requiresExpiry: z.boolean().default(false),
});

export const updateProductSchema = createProductSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const importProductItemSchema = z.object({
  sku: z.string().min(1, "SKU obrigatório").max(50),
  barcode: z.string().max(40).optional().nullable(),
  name: z.string().min(2, "Nome obrigatório").max(160),
  category: z.string().max(80).optional().nullable(),
  mainUnit: z.string().min(1).max(20).toUpperCase().default("UN"),
  minStock: z.number().min(0).default(0),
  costPrice: z.number().min(0).default(0),
  requiresBatch: z.boolean().default(false),
  requiresExpiry: z.boolean().default(false),
  initialStock: z.number().min(0).default(0),
  batchNumber: z.string().max(60).optional().nullable(),
  expiryDate: z.string().optional().nullable(),
});

export const importProductsSchema = z.object({
  onConflict: z.enum(["SKIP", "UPDATE"]).default("SKIP"),
  items: z.array(importProductItemSchema).min(1, "Informe ao menos 1 produto").max(1000),
});

export const importMedicationsToStockSchema = z.object({
  medicationIds: z.array(z.string().uuid()).min(1, "Selecione ao menos 1 medicamento").max(100),
  mainUnit: z.string().min(1).max(20).toUpperCase().default("CX"),
  minStock: z.number().min(0).default(5),
});

export const importBeveragesToStockSchema = z.object({
  beverageIds: z.array(z.string().uuid()).min(1, "Selecione ao menos 1 bebida/item").max(100),
  mainUnit: z.string().min(1).max(20).toUpperCase().default("UN"),
  minStock: z.number().min(0).default(12),
});

export const previewNfeXmlSchema = z.object({
  xmlContent: z.string().min(20, "Arquivo XML inválido ou vazio").max(5_000_000),
});

export const commitNfeImportSchema = z.object({
  accessKey: z.string().max(60).optional().nullable(),
  nfeNumber: z.string().min(1).max(30),
  nfeSeries: z.string().max(10).optional().nullable(),
  supplier: z.object({
    existingSupplierId: z.string().uuid().optional().nullable(),
    name: z.string().min(2).max(120),
    document: z.string().max(30).optional().nullable(),
    email: z.string().max(120).optional().nullable(),
    phone: z.string().max(30).optional().nullable(),
    address: z.string().max(255).optional().nullable(),
  }),
  items: z
    .array(
      z.object({
        action: z.enum(["LINK_EXISTING", "CREATE_NEW", "SKIP"]),
        productId: z.string().uuid().optional().nullable(),
        newProduct: z
          .object({
            sku: z.string().min(1).max(50),
            barcode: z.string().max(40).optional().nullable(),
            name: z.string().min(2).max(160),
            category: z.string().max(80).optional().nullable(),
            mainUnit: z.string().min(1).max(20).toUpperCase(),
            minStock: z.number().min(0).default(5),
            requiresBatch: z.boolean().default(true),
            requiresExpiry: z.boolean().default(true),
            attributes: z.record(z.unknown()).optional().nullable(),
          })
          .optional()
          .nullable(),
        xmlUnit: z.string().min(1).max(20).toUpperCase(),
        conversionFactor: z.number().positive().default(1),
        quantity: z.number().positive(),
        unitCostXml: z.number().min(0).default(0),
        batches: z
          .array(
            z.object({
              batchNumber: z.string().max(60).optional().nullable(),
              expiryDate: z.string().optional().nullable(),
              quantity: z.number().positive(),
            })
          )
          .default([]),
      })
    )
    .min(1, "A nota precisa de ao menos 1 item"),
});

export const unitConversionSchema = z.object({
  unitCode: z.string().min(1).max(20).toUpperCase(),
  unitName: z.string().min(1).max(60),
  factorToMain: z.number().positive("Fator de conversão deve ser maior que zero"),
});

export const createMovementSchema = z.object({
  productId: z.string().uuid("Produto inválido"),
  type: z.enum(["INBOUND", "OUTBOUND", "ADJUSTMENT_IN", "ADJUSTMENT_OUT", "DISCARD"]),
  quantity: z.number().positive("Quantidade deve ser maior que zero"),
  unitCode: z.string().min(1).max(20).toUpperCase(),
  supplierId: z.string().uuid().optional().nullable(),
  unitCost: z.number().min(0).optional().nullable(),
  // Lote para entrada
  batchNumber: z.string().min(1).max(60).optional().nullable(),
  expiryDate: z.string().optional().nullable(),
  // Seleção manual para saída / descarte / ajuste
  batchId: z.string().uuid().optional().nullable(),
  manualBatchSelection: z.boolean().optional().default(false),
  manualBatchReason: z.string().max(255).optional().nullable(),
  reason: z.string().max(300).optional().nullable(),
});

export const createBatchMovementsSchema = z.object({
  items: z.array(createMovementSchema).min(1, "Adicione ao menos 1 item").max(100),
});

export const previewFefoSchema = z.object({
  productId: z.string().uuid("Produto inválido"),
  quantity: z.number().positive("Quantidade deve ser maior que zero"),
  unitCode: z.string().min(1).max(20).toUpperCase(),
});

export const approvalDecisionSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  reason: z.string().max(300).optional().nullable(),
});

export const companySettingsSchema = z.object({
  segment: companySegmentEnum.optional(),
  expiryAlertDays: z.number().int().min(1).max(365).optional(),
  inventoryDivergenceQtyLimit: z.number().min(0).optional(),
  inventoryDivergencePctLimit: z.number().min(0).max(100).optional(),
  inventoryApprovalMode: z.enum(["NONE", "INDIVIDUAL_CONFIRMATION", "HIERARCHICAL_APPROVAL"]).optional(),
  allowThirdCount: z.boolean().optional(),
});

export const movementRuleSchema = z.object({
  movementType: z.enum(["INBOUND", "OUTBOUND", "ADJUSTMENT_IN", "ADJUSTMENT_OUT", "DISCARD", "INVENTORY_ADJUSTMENT"]),
  approvalMode: z.enum(["NONE", "INDIVIDUAL_CONFIRMATION", "HIERARCHICAL_APPROVAL"]),
  quantityThreshold: z.number().min(0).optional().nullable(),
  alertThreshold: z.number().min(0).optional().nullable(),
  requireReason: z.boolean().default(false),
});

export const createInventorySchema = z.object({
  title: z.string().min(3, "Título obrigatório").max(140),
  notes: z.string().max(500).optional().nullable(),
  blindCount: z.boolean().optional().default(false),
  productIds: z.array(z.string().uuid()).optional(), // vazio/omitido = todos produtos ativos
});

export const registerCountSchema = z.object({
  inventoryItemId: z.string().uuid(),
  countedQuantity: z.number().min(0, "Quantidade não pode ser negativa"),
  notes: z.string().max(300).optional().nullable(),
});

export const resolveDivergenceSchema = z.object({
  finalQuantity: z.number().min(0, "Quantidade final não pode ser negativa"),
  resolutionReason: z.string().min(5, "Justificativa obrigatória (mín. 5 caracteres)").max(400),
});
