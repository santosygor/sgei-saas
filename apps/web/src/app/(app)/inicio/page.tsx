"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeftRight,
  CalendarClock,
  ClipboardCheck,
  CheckCircle2,
  Package,
  ShoppingCart,
  Truck,
  BarChart3,
  Users,
  Shield,
  Settings,
  ArrowRight,
  Search,
  FileSpreadsheet,
  Pill,
  Beer,
  FileCode2,
} from "lucide-react";
import { PERMISSIONS, PermissionCode } from "@sgei/shared";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

interface SectorCard {
  href: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
  anyPermissions?: PermissionCode[];
  badge?: string | null;
  badgeTone?: "emerald" | "amber" | "rose" | "sky";
}

interface SectorGroup {
  id: string;
  title: string;
  subtitle: string;
  cards: SectorCard[];
}

export default function InicioPage() {
  const { user, hasAnyPermission } = useAuth();
  const [counts, setCounts] = useState({
    pendingApprovals: 0,
    expiredOrSoon: 0,
    lowOrOut: 0,
    activeInventories: 0,
  });

  useEffect(() => {
    apiFetch<any>("/dashboard")
      .then((data) => {
        setCounts({
          pendingApprovals: data.pendingApprovals?.length ?? 0,
          expiredOrSoon:
            (data.operational?.expiredBatchesCount ?? 0) +
            (data.operational?.expiringSoonCount ?? 0),
          lowOrOut:
            (data.operational?.lowStockCount ?? 0) +
            (data.operational?.outOfStockCount ?? 0),
          activeInventories: data.activeInventories?.length ?? 0,
        });
      })
      .catch(() => {
        // Silencioso caso o perfil não tenha permissão de dashboard
      });
  }, []);

  const sectors: SectorGroup[] = [
    {
      id: "operations",
      title: "Operações de Estoque",
      subtitle: "Rotinas diárias de entrada, saída FEFO, validade e conferência",
      cards: [
        {
          href: "/movements",
          title: "Movimentações & Romaneio",
          description: "Registrar entradas, saídas FEFO, ajustes e lançamentos em lote por EAN.",
          icon: ArrowLeftRight,
          accent: "bg-emerald-50 text-emerald-700",
          anyPermissions: [PERMISSIONS.STOCK_VIEW, PERMISSIONS.STOCK_INBOUND, PERMISSIONS.STOCK_OUTBOUND],
        },
        {
          href: "/nfe",
          title: "Importar XML de NF-e",
          description: "Dar entrada automática lendo fornecedor, itens, EAN, lotes e validades.",
          icon: FileCode2,
          accent: "bg-teal-50 text-teal-700",
          anyPermissions: [PERMISSIONS.STOCK_INBOUND],
        },
        {
          href: "/batches",
          title: "Lotes & Pré-Vencidos",
          description: "Acompanhar validades por faixa de dias, valor em risco e descartes.",
          icon: CalendarClock,
          accent: "bg-amber-50 text-amber-700",
          anyPermissions: [PERMISSIONS.BATCHES_VIEW],
          badge: counts.expiredOrSoon > 0 ? `${counts.expiredOrSoon} alerta(s)` : null,
          badgeTone: "amber",
        },
        {
          href: "/inventory",
          title: "Inventário Físico",
          description: "Abrir balanços, contagem cega por lote ou total e tratar divergências.",
          icon: ClipboardCheck,
          accent: "bg-sky-50 text-sky-700",
          anyPermissions: [PERMISSIONS.INVENTORY_VIEW],
          badge: counts.activeInventories > 0 ? `${counts.activeInventories} ativo(s)` : null,
          badgeTone: "sky",
        },
        {
          href: "/approvals",
          title: "Aprovações Operacionais",
          description: "Decidir solicitações pendentes de ajustes, descartes e inventários.",
          icon: CheckCircle2,
          accent: "bg-teal-50 text-teal-700",
          anyPermissions: [PERMISSIONS.APPROVALS_VIEW, PERMISSIONS.APPROVALS_DECIDE],
          badge: counts.pendingApprovals > 0 ? `${counts.pendingApprovals} pendente(s)` : null,
          badgeTone: "rose",
        },
      ],
    },
    {
      id: "catalog",
      title: "Catálogo & Suprimentos",
      subtitle: "Cadastro de mercadorias, reposição inteligente e parceiros",
      cards: [
        {
          href: "/products",
          title: "Produtos, EAN & Unidades",
          description: "Gerenciar catálogo, estoque mínimo, código de barras e conversões.",
          icon: Package,
          accent: "bg-emerald-50 text-emerald-700",
          anyPermissions: [PERMISSIONS.PRODUCTS_VIEW, PERMISSIONS.PRODUCTS_MANAGE],
        },
        {
          href: "/products?tab=replenishment",
          title: "Sugestão de Reposição",
          description: "Análise de giro de 30 dias, cobertura em dias e necessidade de compra.",
          icon: ShoppingCart,
          accent: "bg-rose-50 text-rose-700",
          anyPermissions: [PERMISSIONS.PRODUCTS_VIEW, PERMISSIONS.STOCK_VIEW],
          badge: counts.lowOrOut > 0 ? `${counts.lowOrOut} baixo/zerado` : null,
          badgeTone: "rose",
        },
        ...(user?.companySegment === "PHARMACY"
          ? [
              {
                href: "/products?tab=anvisa",
                title: "Base ANVISA / CMED",
                description: "Sincronizar e importar medicamentos oficiais atualizados com EAN, PF e PMC.",
                icon: Pill,
                accent: "bg-emerald-50 text-emerald-700",
                anyPermissions: [PERMISSIONS.PRODUCTS_VIEW, PERMISSIONS.PRODUCTS_MANAGE],
              },
            ]
          : []),
        ...(user?.companySegment === "BEVERAGE_LOGISTICS"
          ? [
              {
                href: "/products?tab=beverages",
                title: "Catálogo Bebidas / GTIN",
                description: "Consultar marcas Ambev e bebidas por EAN via Open Food Facts.",
                icon: Beer,
                accent: "bg-amber-50 text-amber-700",
                anyPermissions: [PERMISSIONS.PRODUCTS_VIEW, PERMISSIONS.PRODUCTS_MANAGE],
              },
            ]
          : []),
        {
          href: "/products?tab=import",
          title: "Importar Planilha CSV",
          description: "Cadastrar produtos e saldos iniciais em massa via arquivo Excel/CSV.",
          icon: FileSpreadsheet,
          accent: "bg-teal-50 text-teal-700",
          anyPermissions: [PERMISSIONS.PRODUCTS_MANAGE],
        },
        {
          href: "/suppliers",
          title: "Fornecedores",
          description: "Cadastrar, consultar e gerenciar fornecedores vinculados às entradas.",
          icon: Truck,
          accent: "bg-slate-100 text-slate-700",
          anyPermissions: [PERMISSIONS.SUPPLIERS_VIEW, PERMISSIONS.SUPPLIERS_MANAGE],
        },
      ],
    },
    {
      id: "analytics",
      title: "Gestão & Indicadores",
      subtitle: "Visão consolidada de desempenho e acompanhamento gerencial",
      cards: [
        {
          href: "/dashboard",
          title: "Dashboard de Indicadores",
          description: "Consultar painel completo com rupturas, valor do estoque e histórico recente.",
          icon: BarChart3,
          accent: "bg-indigo-50 text-indigo-700",
          anyPermissions: [PERMISSIONS.DASHBOARD_OPERATIONAL, PERMISSIONS.DASHBOARD_MANAGERIAL],
        },
      ],
    },
    {
      id: "admin",
      title: "Administração & Segurança",
      subtitle: "Controle de equipe, permissões e regras operacionais da empresa",
      cards: [
        {
          href: "/admin/users",
          title: "Funcionários",
          description: "Cadastrar usuários, definir cargos, bloquear acessos e exceções individuais.",
          icon: Users,
          accent: "bg-slate-100 text-slate-700",
          anyPermissions: [PERMISSIONS.USERS_VIEW, PERMISSIONS.USERS_MANAGE],
        },
        {
          href: "/admin/roles",
          title: "Cargos & Auditoria",
          description: "Personalizar permissões por cargo e consultar trilha de alterações.",
          icon: Shield,
          accent: "bg-slate-100 text-slate-700",
          anyPermissions: [PERMISSIONS.ROLES_VIEW, PERMISSIONS.AUDIT_VIEW],
        },
        {
          href: "/admin/settings",
          title: "Configurações da Empresa",
          description: "Definir alçada de aprovação, dias de alerta e limites de divergência.",
          icon: Settings,
          accent: "bg-slate-100 text-slate-700",
          anyPermissions: [PERMISSIONS.COMPANY_SETTINGS_VIEW],
        },
      ],
    },
  ];

  const visibleSectors = sectors
    .map((sector) => ({
      ...sector,
      cards: sector.cards.filter(
        (c) => !c.anyPermissions || hasAnyPermission(...c.anyPermissions)
      ),
    }))
    .filter((sector) => sector.cards.length > 0);

  const badgeToneClass = {
    emerald: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    amber: "bg-amber-50 text-amber-700 ring-amber-600/20",
    rose: "bg-rose-50 text-rose-700 ring-rose-600/20",
    sky: "bg-sky-50 text-sky-700 ring-sky-600/20",
  };

  return (
    <div className="space-y-8">
      {/* Cabeçalho limpo e objetivo */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white px-6 py-5 shadow-2xs">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Olá, {user?.name?.split(" ")[0]} — o que você deseja fazer hoje?
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {user?.companyName} • Escolha um setor abaixo ou pressione{" "}
            <kbd className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-mono text-slate-700 border border-slate-200">
              Ctrl+K
            </kbd>{" "}
            para localizar um produto pelo código de barras.
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "F2" }))}
          className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition"
        >
          <Search className="h-4 w-4 text-emerald-600" />
          Consulta Rápida / EAN (F2)
        </button>
      </div>

      {/* Setores em Cards */}
      <div className="space-y-8">
        {visibleSectors.map((sector) => (
          <section key={sector.id} className="space-y-3.5">
            <div className="border-b border-slate-200/70 pb-2">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-700">
                {sector.title}
              </h2>
              <p className="text-xs text-slate-500">{sector.subtitle}</p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {sector.cards.map((card) => {
                const Icon = card.icon;
                return (
                  <Link
                    key={card.href}
                    href={card.href}
                    className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs transition-all hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div
                          className={`flex h-11 w-11 items-center justify-center rounded-xl ${card.accent}`}
                        >
                          <Icon className="h-5 w-5" />
                        </div>

                        {card.badge && card.badgeTone && (
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${badgeToneClass[card.badgeTone]}`}
                          >
                            {card.badge}
                          </span>
                        )}
                      </div>

                      <h3 className="mt-4 text-base font-bold text-slate-900 group-hover:text-emerald-700 transition-colors">
                        {card.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                        {card.description}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center gap-1 text-xs font-semibold text-emerald-700 opacity-80 group-hover:opacity-100">
                      Acessar módulo
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
