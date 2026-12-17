"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  LayoutDashboard,
  Package,
  Truck,
  CalendarClock,
  ArrowLeftRight,
  CheckCircle2,
  ClipboardCheck,
  Users,
  Shield,
  Settings,
  LogOut,
  Building2,
  Search,
  Bell,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  Plus,
  ChevronDown,
  AlertTriangle,
  CalendarX2,
  Clock,
  ShieldCheck,
  FileCode2,
} from "lucide-react";
import { PERMISSIONS, PermissionCode } from "@sgei/shared";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { QuickSearchModal } from "./QuickSearchModal";

interface NavItem {
  href: string;
  label: string;
  group: "overview" | "operations" | "admin";
  icon: React.ComponentType<{ className?: string }>;
  anyPermissions?: PermissionCode[];
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/inicio",
    label: "Início (Setores)",
    group: "overview",
    icon: Home,
  },
  {
    href: "/dashboard",
    label: "Indicadores",
    group: "overview",
    icon: LayoutDashboard,
    anyPermissions: [PERMISSIONS.DASHBOARD_OPERATIONAL, PERMISSIONS.DASHBOARD_MANAGERIAL],
  },
  {
    href: "/products",
    label: "Produtos & Unidades",
    group: "operations",
    icon: Package,
    anyPermissions: [PERMISSIONS.PRODUCTS_VIEW, PERMISSIONS.PRODUCTS_MANAGE],
  },
  {
    href: "/suppliers",
    label: "Fornecedores",
    group: "operations",
    icon: Truck,
    anyPermissions: [PERMISSIONS.SUPPLIERS_VIEW, PERMISSIONS.SUPPLIERS_MANAGE],
  },
  {
    href: "/batches",
    label: "Lotes & Validade",
    group: "operations",
    icon: CalendarClock,
    anyPermissions: [PERMISSIONS.BATCHES_VIEW],
  },
  {
    href: "/movements",
    label: "Movimentações",
    group: "operations",
    icon: ArrowLeftRight,
    anyPermissions: [PERMISSIONS.STOCK_VIEW, PERMISSIONS.STOCK_INBOUND, PERMISSIONS.STOCK_OUTBOUND],
  },
  {
    href: "/nfe",
    label: "Importar XML NF-e",
    group: "operations",
    icon: FileCode2,
    anyPermissions: [PERMISSIONS.STOCK_INBOUND],
  },
  {
    href: "/approvals",
    label: "Aprovações",
    group: "operations",
    icon: CheckCircle2,
    anyPermissions: [PERMISSIONS.APPROVALS_VIEW, PERMISSIONS.APPROVALS_DECIDE],
  },
  {
    href: "/inventory",
    label: "Inventário Físico",
    group: "operations",
    icon: ClipboardCheck,
    anyPermissions: [PERMISSIONS.INVENTORY_VIEW],
  },
  {
    href: "/admin/users",
    label: "Funcionários",
    group: "admin",
    icon: Users,
    anyPermissions: [PERMISSIONS.USERS_VIEW, PERMISSIONS.USERS_MANAGE],
  },
  {
    href: "/admin/roles",
    label: "Cargos & Auditoria",
    group: "admin",
    icon: Shield,
    anyPermissions: [PERMISSIONS.ROLES_VIEW, PERMISSIONS.AUDIT_VIEW],
  },
  {
    href: "/admin/settings",
    label: "Configurações",
    group: "admin",
    icon: Settings,
    anyPermissions: [PERMISSIONS.COMPANY_SETTINGS_VIEW],
  },
];

const GROUP_LABELS: Record<NavItem["group"], string> = {
  overview: "Visão Geral",
  operations: "Operação & Estoque",
  admin: "Governança",
};

interface AlertSummary {
  expiredCount: number;
  expiringSoonCount: number;
  lowOrZeroCount: number;
  pendingApprovalsCount: number;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, hasAnyPermission, logout } = useAuth();
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [alerts, setAlerts] = useState<AlertSummary>({
    expiredCount: 0,
    expiringSoonCount: 0,
    lowOrZeroCount: 0,
    pendingApprovalsCount: 0,
  });

  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("sgei_sidebar_collapsed") : null;
    if (saved === "true") setCollapsed(true);
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem("sgei_sidebar_collapsed", String(next));
      return next;
    });
  };

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickSearchOpen((prev) => !prev);
      } else if (e.key === "F2") {
        e.preventDefault();
        setQuickSearchOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const loadAlerts = useCallback(async () => {
    if (!user || user.mustChangePassword) return;
    try {
      const data = await apiFetch<any>("/dashboard");
      setAlerts({
        expiredCount: data.operational?.expiredBatchesCount ?? 0,
        expiringSoonCount: data.operational?.expiringSoonCount ?? 0,
        lowOrZeroCount:
          (data.operational?.lowStockCount ?? 0) + (data.operational?.outOfStockCount ?? 0),
        pendingApprovalsCount: data.pendingApprovals?.length ?? 0,
      });
    } catch {
      // ignora silenciosamente se o usuário não tiver permissão de dashboard
    }
  }, [user]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts, pathname]);

  useEffect(() => {
    setMobileOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    } else if (!loading && user?.mustChangePassword) {
      router.replace("/first-access");
    }
  }, [loading, user, router]);

  if (loading || !user || user.mustChangePassword) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-500">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent" />
          Carregando SGEI...
        </div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter(
    (item) => !item.anyPermissions || hasAnyPermission(...item.anyPermissions)
  );
  const currentNav = visibleNav.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );
  const canMove = hasAnyPermission(PERMISSIONS.STOCK_INBOUND, PERMISSIONS.STOCK_OUTBOUND);
  const canSettings = hasAnyPermission(PERMISSIONS.COMPANY_SETTINGS_VIEW);

  const totalAlerts =
    alerts.expiredCount +
    alerts.expiringSoonCount +
    alerts.lowOrZeroCount +
    alerts.pendingApprovalsCount;

  const initials = user.name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  const renderSidebarContent = (isCollapsed: boolean) => (
    <div className="flex h-full flex-col bg-white border-r border-slate-200/80">
      {/* Brand */}
      <div
        className={`flex h-16 items-center border-b border-slate-200/80 px-4 ${
          isCollapsed ? "justify-center" : "justify-between"
        }`}
      >
        <Link href="/inicio" className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white shadow-xs">
            <ShieldCheck className="h-5 w-5" />
          </div>
          {!isCollapsed && (
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-tight text-slate-900">SGEI Cloud</div>
              <div className="text-[11px] font-medium text-teal-700">Gestão Clínica & Estoque</div>
            </div>
          )}
        </Link>
        {mobileOpen && (
          <button
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Empresa badge */}
      {!isCollapsed && (
        <div className="px-3.5 pt-3.5">
          <div className="rounded-xl bg-gradient-to-br from-slate-50 to-emerald-50/40 p-3 border border-slate-200/70">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <Building2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <span className="truncate">{user.companyName}</span>
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
              <span className="font-mono">{user.companyCode}</span>
              <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 border border-emerald-200/70">
                {user.roleName}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Nav Groups */}
      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-4">
        {(["overview", "operations", "admin"] as const).map((group) => {
          const items = visibleNav.filter((i) => i.group === group);
          if (items.length === 0) return null;
          return (
            <div key={group} className="space-y-1">
              {!isCollapsed && (
                <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {GROUP_LABELS[group]}
                </div>
              )}
              {items.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={isCollapsed ? item.label : undefined}
                    className={`group flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-all ${
                      isCollapsed ? "justify-center px-2" : ""
                    } ${
                      active
                        ? "bg-emerald-50 text-emerald-700 shadow-2xs ring-1 ring-emerald-600/15"
                        : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 transition-colors ${
                        active ? "text-emerald-600" : "text-slate-400 group-hover:text-slate-600"
                      }`}
                    />
                    {!isCollapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Footer compacto */}
      <div className="border-t border-slate-200/80 p-3">
        <button
          onClick={logout}
          title={isCollapsed ? "Sair da sessão" : undefined}
          className={`flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 transition-colors ${
            isCollapsed ? "justify-center px-2" : "justify-center"
          }`}
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" />
          {!isCollapsed && <span>Encerrar Sessão</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50/70">
      {/* Sidebar Desktop Retrátil */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-all duration-200 ${
          collapsed ? "w-[76px]" : "w-64"
        }`}
      >
        {renderSidebarContent(collapsed)}
      </aside>

      {/* Sidebar Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-64 h-full">{renderSidebarContent(false)}</div>
        </div>
      )}

      {/* Coluna Principal */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/90 px-4 sm:px-6 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden"
              aria-label="Abrir menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={toggleCollapsed}
              className="hidden lg:inline-flex rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors"
              title={collapsed ? "Expandir menu lateral" : "Recolher menu lateral"}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            <div className="hidden sm:flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 font-medium">SGEI</span>
              <span className="text-slate-300">/</span>
              <span className="font-semibold text-slate-800 truncate">
                {currentNav?.label ?? "Sistema"}
              </span>
            </div>
          </div>

          {/* Ações Rápidas da Topbar */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setQuickSearchOpen(true)}
              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5 text-xs text-slate-500 hover:border-emerald-300 hover:bg-white hover:text-slate-800 transition-all"
            >
              <Search className="h-3.5 w-3.5 text-emerald-600" />
              <span className="hidden md:inline">Buscar produto / EAN...</span>
              <kbd className="hidden sm:inline rounded bg-white px-1.5 py-0.5 text-[10px] font-mono text-slate-400 border border-slate-200">
                Ctrl+K
              </kbd>
            </button>

            {canMove && (
              <Link
                href="/movements"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-700 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Movimentar
              </Link>
            )}

            {/* Central de Notificações */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
                title="Alertas operacionais"
              >
                <Bell className="h-4 w-4" />
                {totalAlerts > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {totalAlerts > 99 ? "99+" : totalAlerts}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between px-1">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                      Alertas do Estoque
                    </span>
                    <span className="text-[11px] font-semibold text-slate-400">
                      {totalAlerts} pendência(s)
                    </span>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <Link
                      href="/batches"
                      className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-rose-50/70 transition-colors"
                    >
                      <span className="flex items-center gap-2 font-medium text-slate-700">
                        <CalendarX2 className="h-4 w-4 text-rose-600" />
                        Lotes vencidos
                      </span>
                      <span className="font-bold text-rose-600 tabular-nums">{alerts.expiredCount}</span>
                    </Link>

                    <Link
                      href="/batches"
                      className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-amber-50/70 transition-colors"
                    >
                      <span className="flex items-center gap-2 font-medium text-slate-700">
                        <Clock className="h-4 w-4 text-amber-600" />
                        Próximos ao vencimento
                      </span>
                      <span className="font-bold text-amber-600 tabular-nums">{alerts.expiringSoonCount}</span>
                    </Link>

                    <Link
                      href="/products"
                      className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-amber-50/70 transition-colors"
                    >
                      <span className="flex items-center gap-2 font-medium text-slate-700">
                        <AlertTriangle className="h-4 w-4 text-amber-500" />
                        Estoque baixo / zerado
                      </span>
                      <span className="font-bold text-slate-800 tabular-nums">{alerts.lowOrZeroCount}</span>
                    </Link>

                    <Link
                      href="/approvals"
                      className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-sky-50/70 transition-colors"
                    >
                      <span className="flex items-center gap-2 font-medium text-slate-700">
                        <CheckCircle2 className="h-4 w-4 text-sky-600" />
                        Aprovações aguardando
                      </span>
                      <span className="font-bold text-sky-700 tabular-nums">{alerts.pendingApprovalsCount}</span>
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Perfil / Usuário */}
            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((prev) => !prev)}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-1 pl-1.5 pr-2.5 hover:bg-slate-50 transition-colors"
              >
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 text-xs font-bold text-emerald-800">
                  {initials || "US"}
                </div>
                <div className="hidden md:block text-left leading-tight">
                  <div className="text-xs font-semibold text-slate-800 max-w-32 truncate">
                    {user.name}
                  </div>
                  <div className="text-[10px] text-slate-500">{user.roleName}</div>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                  <div className="border-b border-slate-100 px-3 py-2.5">
                    <div className="text-xs font-bold text-slate-900 truncate">{user.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
                    <div className="mt-1 text-[11px] font-medium text-emerald-700 truncate">
                      {user.companyName} ({user.companyCode})
                    </div>
                  </div>
                  <div className="pt-1.5 space-y-1 text-xs">
                    {canSettings && (
                      <Link
                        href="/admin/settings"
                        className="flex items-center gap-2 rounded-xl px-3 py-2 font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Settings className="h-3.5 w-3.5 text-slate-400" />
                        Configurações da Empresa
                      </Link>
                    )}
                    <button
                      onClick={logout}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sair da sessão
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Conteúdo das Páginas */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>

      <QuickSearchModal open={quickSearchOpen} onClose={() => setQuickSearchOpen(false)} />
    </div>
  );
}
