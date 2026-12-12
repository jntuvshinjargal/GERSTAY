"use client";

import type { FormEvent, ReactNode } from "react";
import type { SearchQuery } from "@/lib/search/params";
import { useSearch } from "./search-shell";

// One GET form holds every filter on the page. Without JavaScript it submits
// natively to /{locale}/search. With it, empty and default values are dropped
// for clean URLs and the page navigates client-side. Controls marked
// data-auto (checkboxes, radios, the sort select) apply as soon as they change.

const defaults: Record<string, string> = { guests: "1", sort: "recommended" };

export function formToQuery(form: HTMLFormElement): SearchQuery {
  const out: SearchQuery = {};
  for (const [key, raw] of new FormData(form)) {
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value || defaults[key] === value) continue;
    const prev = out[key];
    out[key] = prev === undefined ? value : Array.isArray(prev) ? [...prev, value] : [prev, value];
  }
  return out;
}

export function SearchForm({ action, children }: { action: string; children: ReactNode }) {
  const { navigate } = useSearch();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate(formToQuery(event.currentTarget));
  }

  return (
    <form
      id="search-form"
      role="search"
      action={action}
      method="get"
      onSubmit={onSubmit}
      onChange={(event) => {
        const target = event.target as HTMLElement;
        if (target.dataset.auto !== undefined) event.currentTarget.requestSubmit();
      }}
    >
      {children}
    </form>
  );
}
