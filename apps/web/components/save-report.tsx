"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import type { Provider } from "@/lib/auth";
import auth from "./auth-layout.module.css";
import SignInForm from "./sign-in-form";
import SignUpForm from "./sign-up-form";
import styles from "@/app/scan/[id]/scan.module.css";

/** Asks for an account over the report, so it never leaves the screen. */
export function SaveReport({
  path,
  providers,
  providerError,
}: {
  path: string;
  providers: Provider[];
  providerError?: string;
}) {
  const [open, setOpen] = useState(!!providerError);
  // A provider error usually means the account already exists.
  const [form, setForm] = useState<"up" | "in">(providerError ? "in" : "up");
  const save = {
    path,
    onSwitch: () => setForm(form === "up" ? "in" : "up"),
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>Save report</Button>
      </DialogTrigger>
      <DialogContent className={`${auth.panel} ${styles.dialog}`}>
        {form === "up" ? (
          <SignUpForm providers={providers} save={save} />
        ) : (
          <SignInForm
            providers={providers}
            save={save}
            providerError={providerError}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
