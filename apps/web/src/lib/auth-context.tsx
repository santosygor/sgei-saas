"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import { PermissionCode } from "@sgei/shared";
import { apiFetch } from "./api";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  mustChangePassword: boolean;
  companyId: string;
  companyCode: string;
  companyName: string;
  companySegment: "PHARMACY" | "BEVERAGE_LOGISTICS" | "GENERAL";
  roleName: string;
  permissions: PermissionCode[];
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  hasPermission: (perm: PermissionCode) => boolean;
  hasAnyPermission: (...perms: PermissionCode[]) => boolean;
  setSession: (user: AuthUser) => void;
  refreshMe: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiFetch<{ user: AuthUser }>("/auth/me");
      setUser(data.user);
      if (data.user.mustChangePassword && pathname !== "/first-access") {
        router.replace("/first-access");
      }
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [pathname, router]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const setSession = useCallback((authUser: AuthUser) => {
    setUser(authUser);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } catch {
      // ignora erro se sessão já estiver expirada
    } finally {
      setUser(null);
      router.push("/login");
    }
  }, [router]);

  const hasPermission = useCallback(
    (perm: PermissionCode) => Boolean(user?.permissions.includes(perm)),
    [user]
  );

  const hasAnyPermission = useCallback(
    (...perms: PermissionCode[]) => perms.some((p) => user?.permissions.includes(p)),
    [user]
  );

  return (
    <AuthContext.Provider
      value={{ user, loading, hasPermission, hasAnyPermission, setSession, refreshMe, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth deve ser usado dentro de AuthProvider");
  }
  return ctx;
}
