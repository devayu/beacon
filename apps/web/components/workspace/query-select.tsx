"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Keeps a filter in the address, so a filtered list can be shared. */
export function useQuery() {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  return {
    params,
    pending,
    set(changes: Record<string, string | null>) {
      const next = new URLSearchParams(params);
      next.delete("p");
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === "") next.delete(key);
        else next.set(key, value);
      }
      const search = next.toString();
      start(() => router.replace(path + (search ? "?" + search : ""), { scroll: false }));
    },
  };
}

export function QuerySelect({
  name,
  label,
  options,
  fallback,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  /** The option that means "not filtered" and stays out of the address. */
  fallback: string;
}) {
  const { params, set } = useQuery();
  const value = params.get(name) ?? fallback;
  return (
    <Select value={options.some((option) => option.value === value) ? value : fallback} onValueChange={(next) => set({ [name]: next === fallback ? null : next })}>
      <SelectTrigger aria-label={label} className="query-select" data-on={value !== fallback}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
