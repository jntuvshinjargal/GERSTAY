"use client";

import { Menu as MenuIcon, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { primaryNav } from "./nav-links";
import { dashboardHref, initials, useSignOut, type HeaderUser } from "./user-menu";

export function MobileNav({ user }: { user: HeaderUser | null }) {
  const t = useTranslations("Nav");
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);
  const signOut = useSignOut();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    panelRef.current?.querySelector<HTMLElement>("a")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        type="button"
        aria-label={open ? t("closeMenu") : t("openMenu")}
        aria-expanded={open}
        aria-controls="mobile-nav"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex size-10 items-center justify-center rounded-full hover:bg-surface-muted"
      >
        {open ? <X className="size-5" /> : <MenuIcon className="size-5" />}
      </button>
      <div
        className={cn(
          "fixed inset-x-0 bottom-0 top-16 z-40 bg-background/60 backdrop-blur-sm transition-opacity",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onClick={close}
        aria-hidden
      />
      <div
        id="mobile-nav"
        ref={panelRef}
        hidden={!open}
        className="fixed inset-x-3 top-[4.5rem] z-50 rounded-2xl border border-border bg-surface p-3 shadow-lift"
      >
        <nav aria-label="Mobile" className="flex flex-col">
          {primaryNav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={close}
              className="rounded-xl px-4 py-3 text-base font-medium hover:bg-surface-muted"
            >
              {t(item.key)}
            </Link>
          ))}
        </nav>
        {user ? (
          <div className="mt-2 border-t border-border pt-3">
            <div className="flex items-center gap-3 px-4 pb-3">
              <span className="flex size-9 items-center justify-center rounded-full bg-twilight text-xs font-bold text-white">
                {initials(user.name)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{user.name}</p>
                <p className="truncate text-xs text-muted">{user.email}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Link href={dashboardHref[user.role]} onClick={close} className={buttonVariants({ variant: "primary" })}>
                {t("dashboard")}
              </Link>
              <button
                type="button"
                onClick={() => {
                  close();
                  void signOut();
                }}
                className={buttonVariants({ variant: "outline" })}
              >
                {t("signOut")}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-2 grid grid-cols-2 gap-2 border-t border-border pt-3">
            <Link href="/login" onClick={close} className={buttonVariants({ variant: "outline" })}>
              {t("login")}
            </Link>
            <Link href="/signup" onClick={close} className={buttonVariants({ variant: "primary" })}>
              {t("signup")}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
