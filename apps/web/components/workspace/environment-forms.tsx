"use client";

import { useState } from "react";
import { Ban, Ellipsis, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { Step } from "@beacon/core";
import type { EnvironmentCard, ProfileCard } from "@/app/dal/options";
import { checkProfile, deleteEnvironment, deleteProfile, revokeProfile, saveEnvironment, saveProfile } from "@/app/actions/environment";
import { Field } from "@/components/kit";
import { CheckField, FormDialog, SelectField, useAction, useCan, type ActionResult } from "@/components/kit/form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { StepEditor } from "./step-editor";

type Ask = { title: string; detail: string; submit: string; act: () => Promise<ActionResult>; done: string };

function ConfirmDialog({ ask, onClose }: { ask: Ask | null; onClose: () => void }) {
  const { pending, error, setError, run } = useAction();
  return (
    <Dialog open={!!ask} onOpenChange={(open) => !open && !pending && (setError(null), onClose())}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>{ask?.title}</DialogTitle>
          <DialogDescription>{ask?.detail}</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="form-error">{error}</p>}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary" disabled={pending}>Cancel</Button>
          </DialogClose>
          <Button variant="destructive" disabled={pending} onClick={() => ask && run(ask.act, () => (toast.success(ask.done), onClose()))}>
            {pending ? "Working…" : ask?.submit}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EnvironmentFields({ environment, url }: { environment?: EnvironmentCard; url?: string }) {
  return (
    <>
      <div className="form-row">
        <Field label="Name">
          <Input name="name" required maxLength={60} defaultValue={environment?.name} placeholder="Staging" autoComplete="off" />
        </Field>
        <SelectField
          name="kind"
          label="Kind"
          defaultValue={environment?.kind ?? "STAGING"}
          options={[
            { value: "PRODUCTION", label: "Production" },
            { value: "STAGING", label: "Staging" },
            { value: "DEVELOPMENT", label: "Development" },
          ]}
        />
      </div>
      <Field label="Address" hint="Page paths are the same as in production. Only the host changes.">
        <Input name="baseUrl" required defaultValue={environment?.baseUrl} placeholder={url ? `https://staging.${new URL(url).hostname}` : "https://staging.example.com"} inputMode="url" autoComplete="off" spellCheck={false} />
      </Field>
      <Field label="Approved domains" hint="Other hosts Beacon may open, such as your sign-in page. One per line. Headers only go to these.">
        <textarea name="approvedDomains" className="textarea mono" rows={2} defaultValue={environment?.approvedDomains.slice(1).join("\n")} placeholder={"login.example.com\n*.example.com"} spellCheck={false} />
      </Field>
      <Field label="Headers" hint={environment?.hasHeaders ? "Saved and hidden. Type here to replace all of them." : "For a staging gate, such as a bypass token."}>
        <textarea name="headers" className="textarea mono" rows={2} placeholder="X-Preview-Token: value" spellCheck={false} autoComplete="off" />
      </Field>
      {environment?.hasHeaders && <CheckField name="clear-headers" label="Remove the saved headers" />}
      <Field label="Variables" hint={environment?.hasVariables ? "Saved and hidden. Type here to replace all of them." : "Test data for journeys and sign-in steps. Use them as {{COUPON}}."}>
        <textarea name="variables" className="textarea mono" rows={2} placeholder="COUPON=TEST10" spellCheck={false} autoComplete="off" />
      </Field>
      {environment?.hasVariables && <CheckField name="clear-variables" label="Remove the saved variables" />}
      <Field label="Hide in captures" hint="CSS selectors for personal data. Beacon paints over them before saving a screenshot.">
        <textarea name="maskSelectors" className="textarea mono" rows={2} defaultValue={environment?.maskSelectors.join("\n")} placeholder=".account-email" spellCheck={false} />
      </Field>
    </>
  );
}

export function EnvironmentDialog({ websiteId, url }: { websiteId: string; url: string }) {
  return (
    <FormDialog
      wide
      permission="secrets"
      trigger={<Button variant="secondary"><Plus /> Add environment</Button>}
      title="Add environment"
      action={(form) => saveEnvironment(websiteId, null, form)}
      submit="Add environment"
      saved="Environment added"
    >
      <EnvironmentFields url={url} />
    </FormDialog>
  );
}

export function EnvironmentMenu({ websiteId, environment }: { websiteId: string; environment: EnvironmentCard }) {
  const [editing, setEditing] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  if (!useCan("secrets")) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className="icon-action" aria-label={"Actions for " + environment.name}><Ellipsis /></button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setEditing(true)}><Pencil /> Edit</DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() =>
              setAsk({
                title: `Delete ${environment.name}?`,
                detail: "Its test profiles and credentials are deleted too. Pages that used them go back to being scanned as a visitor.",
                submit: "Delete environment", done: "Environment deleted", act: () => deleteEnvironment(environment.id),
              })
            }
          >
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FormDialog wide open={editing} onOpenChange={setEditing} title={"Edit " + environment.name} action={(form) => saveEnvironment(websiteId, environment.id, form)} submit="Save changes" saved="Environment saved">
        <EnvironmentFields environment={environment} />
      </FormDialog>
      <ConfirmDialog ask={ask} onClose={() => setAsk(null)} />
    </>
  );
}

function ProfileFields({ profile }: { profile?: ProfileCard }) {
  const [method, setMethod] = useState<string>(profile?.method ?? "FORM");
  const signsIn = method !== "NONE";
  const same = profile?.method === method;
  return (
    <>
      <div className="form-row">
        <Field label="Name">
          <Input name="name" required maxLength={60} defaultValue={profile?.name} placeholder="Customer" autoComplete="off" />
        </Field>
        <SelectField
          name="method"
          label="Signs in with"
          value={method}
          onChange={setMethod}
          options={[
            { value: "FORM", label: "Username and password" },
            { value: "STEPS", label: "Custom steps" },
            { value: "SESSION", label: "Imported session" },
            { value: "NONE", label: "Nothing, a visitor" },
          ]}
        />
      </div>
      {(method === "FORM" || method === "STEPS") && (
        <>
          <Field label="Sign-in path">
            <Input name="loginPath" required defaultValue={profile?.loginPath ?? "/login"} autoComplete="off" spellCheck={false} />
          </Field>
          <div className="form-row">
            <Field label="Test username" hint={same && profile?.hasSecret ? "Saved. Leave empty to keep it." : undefined}>
              <Input name="username" autoComplete="off" spellCheck={false} />
            </Field>
            <Field label="Test password" hint={same && profile?.hasSecret ? "Saved. Leave empty to keep it." : undefined}>
              <Input name="password" type="password" autoComplete="new-password" />
            </Field>
          </div>
        </>
      )}
      {method === "FORM" && (
        <details className="more-fields">
          <summary>Field selectors</summary>
          <div className="stack mt-3">
            <p className="text-[13px] text-ink-3">Only needed when Beacon can’t find the form fields itself.</p>
            <Field label="Username field"><Input name="usernameSelector" defaultValue={profile?.usernameSelector ?? ""} placeholder="#email" autoComplete="off" spellCheck={false} /></Field>
            <Field label="Password field"><Input name="passwordSelector" defaultValue={profile?.passwordSelector ?? ""} placeholder="#password" autoComplete="off" spellCheck={false} /></Field>
            <Field label="Submit button"><Input name="submitSelector" defaultValue={profile?.submitSelector ?? ""} placeholder="button[type=submit]" autoComplete="off" spellCheck={false} /></Field>
          </div>
        </details>
      )}
      {method === "STEPS" && (
        <div className="field">
          <span className="field-label">Steps</span>
          <StepEditor name="steps" defaultValue={(profile?.steps as Step[] | null) ?? []} signIn />
          <small>Use {"{{username}}"} and {"{{password}}"} for the test account.</small>
        </div>
      )}
      {method === "SESSION" && (
        <Field label="Saved session" hint={same && profile?.hasSecret ? "Saved and hidden. Paste a new one to replace it." : "The JSON file from Playwright’s storageState. For SSO, passkeys or codes. Beacon keeps only what belongs to the approved domains."}>
          <textarea name="session" className="textarea mono" rows={5} placeholder={'{ "cookies": […], "origins": […] }'} spellCheck={false} autoComplete="off" />
        </Field>
      )}
      {signsIn && (
        <>
          <div className="form-row">
            <Field label="Signed in when the path is" hint="Give a path, an element, or both.">
              <Input name="successPath" defaultValue={profile?.successPath ?? ""} placeholder="/account" autoComplete="off" spellCheck={false} />
            </Field>
            <Field label="Or this element shows">
              <Input name="successSelector" defaultValue={profile?.successSelector ?? ""} placeholder="[data-user-menu]" autoComplete="off" spellCheck={false} />
            </Field>
          </div>
          <div className="form-row">
            {method === "SESSION" && (
              <Field label="Check it on"><Input name="startPath" defaultValue={profile?.startPath ?? ""} placeholder="/account" autoComplete="off" spellCheck={false} /></Field>
            )}
            <Field label="Keep the session for" hint="Minutes, then Beacon signs in again.">
              <Input name="sessionMinutes" type="number" min={5} max={1440} defaultValue={profile?.sessionMinutes ?? 60} />
            </Field>
          </div>
        </>
      )}
    </>
  );
}

export function ProfileDialog({ environment }: { environment: EnvironmentCard }) {
  return (
    <FormDialog
      wide
      permission="secrets"
      trigger={<Button variant="ghost"><Plus /> Add test profile</Button>}
      title={"Add a test profile to " + environment.name}
      detail="Beacon signs in once to check it. Credentials are encrypted and never shown again."
      action={(form) => saveProfile(environment.id, null, form)}
      submit="Add and check"
      saved="Profile added"
    >
      <ProfileFields />
    </FormDialog>
  );
}

export function ProfileMenu({ environment, profile }: { environment: EnvironmentCard; profile: ProfileCard }) {
  const [editing, setEditing] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const { pending, run } = useAction();
  const canManage = useCan("secrets");
  const canScan = useCan("scan");
  const checkable = canScan && profile.method !== "NONE" && profile.status !== "REVOKED";
  if (!canManage && !checkable) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className="icon-action" aria-label={"Actions for " + profile.name} disabled={pending}><Ellipsis /></button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {checkable && (
            <DropdownMenuItem
              onSelect={() =>
                run(async () => {
                  const result = await checkProfile(profile.id);
                  if (result.error) toast.error(result.error);
                  return result;
                })
              }
            >
              <RefreshCw /> Check sign-in
            </DropdownMenuItem>
          )}
          {canManage && (
            <>
              <DropdownMenuItem onSelect={() => setEditing(true)}><Pencil /> Edit</DropdownMenuItem>
              {profile.method !== "NONE" && profile.status !== "REVOKED" && (
                <DropdownMenuItem
                  onSelect={() =>
                    setAsk({
                      title: `Revoke ${profile.name}?`,
                      detail: "Beacon deletes the credentials and session now. Pages that use this profile stop with a clear reason until you add new ones.",
                      submit: "Revoke", done: "Credentials deleted", act: () => revokeProfile(profile.id),
                    })
                  }
                >
                  <Ban /> Revoke credentials
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => setAsk({ title: `Delete ${profile.name}?`, detail: "The profile and its credentials are deleted.", submit: "Delete profile", done: "Profile deleted", act: () => deleteProfile(profile.id) })}
              >
                <Trash2 /> Delete
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <FormDialog wide open={editing} onOpenChange={setEditing} title={"Edit " + profile.name} detail={"In " + environment.name} action={(form) => saveProfile(environment.id, profile.id, form)} submit="Save and check" saved="Profile saved">
        <ProfileFields profile={profile} />
      </FormDialog>
      <ConfirmDialog ask={ask} onClose={() => setAsk(null)} />
    </>
  );
}
