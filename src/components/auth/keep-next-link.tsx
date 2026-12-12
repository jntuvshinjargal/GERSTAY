"use client";

import type { ComponentProps, MouseEvent } from "react";
import { Link, useRouter } from "@/i18n/navigation";

/**
 * A link between login and sign-up that carries the current ?next= along, so
 * a guest who switches forms mid-booking still lands back on their booking.
 * Reads the URL on click, not during render (keeps the page static).
 */
export function KeepNextLink({ href, ...props }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const router = useRouter();
  function onClick(e: MouseEvent<HTMLAnchorElement>) {
    const next = new URLSearchParams(window.location.search).get("next");
    if (!next || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    router.push(`${href}?${new URLSearchParams({ next })}`);
  }
  return <Link href={href} onClick={onClick} {...props} />;
}
