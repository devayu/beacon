"use client";

import { useState } from "react";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { roleNames, type Role } from "@beacon/core";
import { createWorkspace, switchWorkspace } from "@/app/actions/workspace";
import { FormDialog, useAction } from "@/components/kit/form";
import { Field } from "@/components/kit";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";

export type WorkspaceOption = { id: string; name: string; role: Role };

export function WorkspaceSwitcher({
  current,
  all,
}: {
  current: WorkspaceOption;
  all: WorkspaceOption[];
}) {
  const { pending, run } = useAction();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger className="ws-switch" disabled={pending} aria-label={"Workspace, " + current.name}>
          <span className="min-w-0 flex-1">
            <small>Workspace</small>
            <b className="truncate">
              <bdi>{current.name}</bdi>
            </b>
          </span>
          {pending ? <span className="spinner" /> : <ChevronsUpDown size={15} className="text-ink-4" aria-hidden />}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60">
          {all.map((option) => (
            <DropdownMenuItem
              key={option.id}
              onSelect={() => option.id !== current.id && run(() => switchWorkspace(option.id))}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate">{option.name}</span>
                <span className="block text-[12.5px] text-ink-3">{roleNames[option.role].name}</span>
              </span>
              {option.id === current.id && <Check aria-label="Current" />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onSelect={() => setCreating(true)}>
            <Plus /> New workspace
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FormDialog
        open={creating}
        onOpenChange={setCreating}
        title="New workspace"
        detail="Keep a client or a company apart, with its own websites, team and reports."
        action={createWorkspace}
        submit="Create workspace"
        saving="Creating…"
        saved="Workspace created"
      >
        <Field label="Name">
          <Input name="name" required maxLength={60} autoComplete="organization" placeholder="Acme" />
        </Field>
      </FormDialog>
    </>
  );
}
