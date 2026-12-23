"use client";

import { dateLabel } from "@/components/dashboard/scan-time";
import { SelectField } from "@/components/kit/form";
import { useQuery } from "./query-select";

export function CompareSelect({ options, before, after }: { options: { id: string; at: string; detail: string }[]; before: string; after: string }) {
  const { set } = useQuery();
  const list = (other: string) =>
    options.filter((option) => option.id !== other).map((option) => ({ value: option.id, label: `${dateLabel(new Date(option.at))}, ${option.detail}` }));
  return (
    <div className="form-row">
      <SelectField label="Before" value={before} options={list(after)} onChange={(id) => set({ before: id, after })} />
      <SelectField label="After" value={after} options={list(before)} onChange={(id) => set({ after: id, before })} />
    </div>
  );
}
