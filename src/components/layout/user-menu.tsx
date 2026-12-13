"use client";

import { Building2, LayoutDashboard, LogOut, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";
import type { CurrentUser } from "@/server/auth/session";

export type HeaderUser = Pick<CurrentUser, "name" | "email" | "role">;

export const dashboardHref = { tourist: "/tourist", owner: "/owner", admin: "/admin" } as const;

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function useSignOut() {
  const router = useRouter();
  return async () => {
    await authClient.signOut();
    router.replace("/");
    router.refresh();
  };
}

export function UserMenu({ user }: { user: HeaderUser }) {
  const t = useTranslations("Nav");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const signOut = useSignOut();

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const item =
    "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-surface-muted [&_svg]:size-4 [&_svg]:text-muted";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-full border border-border bg-surface py-1 pl-1 pr-3 text-sm font-medium shadow-soft transition-colors hover:border-primary/40"
      >
        <span className="sr-only">{t("accountMenu")} </span>
        <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-twilight text-xs font-bold text-white">
          {initials(user.name)}
        </span>
        <span className="max-w-32 truncate">{user.name.split(" ")[0]}</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-60 rounded-xl border border-border bg-surface p-1.5 shadow-lift">
          <div className="px-3 pb-2 pt-1.5">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <div className="my-1 h-px bg-border" />
          <Link role="menuitem" href={dashboardHref[user.role]} className={item} onClick={() => setOpen(false)}>
            {user.role === "admin" ? <ShieldCheck /> : <LayoutDashboard />}
            {t("dashboard")}
          </Link>
          {user.role === "tourist" && (
            <Link role="menuitem" href="/signup/owner" className={item} onClick={() => setOpen(false)}>
              <Building2 />
              {t("becomeHost")}
            </Link>
          )}
          <div className="my-1 h-px bg-border" />
          <button role="menuitem" type="button" className={item} onClick={signOut}>
            <LogOut />
            {t("signOut")}
          </button>
        </div>
      )}
    </div>
  );
}
