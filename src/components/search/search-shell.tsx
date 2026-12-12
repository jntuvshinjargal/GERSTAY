"use client";

import { createContext, use, useCallback, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "@/i18n/navigation";
import type { SearchQuery } from "@/lib/search/params";
import { cn } from "@/lib/utils";

// Client state shared by the search page: the current query (from the
// server), navigation with a pending flag so results dim while the next page
// renders, and the list/map toggle used below the xl breakpoint.

type View = "list" | "map";

type SearchContextValue = {
  query: SearchQuery;
  pending: boolean;
  navigate: (query: SearchQuery) => void;
  view: View;
  setView: (view: View) => void;
  filtersOpen: boolean;
  setFiltersOpen: (open: boolean) => void;
};

const SearchContext = createContext<SearchContextValue | null>(null);

export function useSearch() {
  const value = use(SearchContext);
  if (!value) throw new Error("useSearch outside <SearchShell>");
  return value;
}

export function SearchShell({ query, children }: { query: SearchQuery; children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [view, setView] = useState<View>("list");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const navigate = useCallback(
    (next: SearchQuery) => startTransition(() => router.push({ pathname: "/search", query: next }, { scroll: false })),
    [router],
  );

  return (
    <SearchContext value={{ query, pending, navigate, view, setView, filtersOpen, setFiltersOpen }}>
      {children}
    </SearchContext>
  );
}

/** Dims its children while a new search renders. */
export function PendingArea({ className, children }: { className?: string; children: ReactNode }) {
  const { pending } = useSearch();
  return (
    <div aria-busy={pending} className={cn("transition-opacity duration-200", pending && "opacity-60", className)}>
      {children}
    </div>
  );
}

/** Shows children only in the active mobile view; both show from xl up. */
export function ViewPane({ view, className, children }: { view: View; className?: string; children: ReactNode }) {
  const search = useSearch();
  return (
    <div className={cn(search.view === view ? "block" : "hidden", "xl:block", className)} data-view={view}>
      {children}
    </div>
  );
}
