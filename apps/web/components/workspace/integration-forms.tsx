"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { addIntegration, createApiKey } from "@/app/actions/integration";
import { inviteMember } from "@/app/actions/workspace";
import { Field } from "@/components/kit";
import { CheckField, CopyField, SelectField, useAction, useCan } from "@/components/kit/form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

type Option = { value: string; label: string };
type Kind = "SLACK" | "WEBHOOK" | "GITHUB" | "GITLAB" | "JIRA" | "LINEAR";

/** A form whose answer has to be copied before it's gone. */
function RevealDialog({
  trigger, title, detail, submit, action, children,
}: {
  trigger: React.ReactNode;
  title: string;
  detail: string;
  submit: string;
  action: (form: FormData) => Promise<{ error: string | null; reveal?: { label: string; value: string; note: string } }>;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [reveal, setReveal] = useState<{ label: string; value: string; note: string } | null>(null);
  const { pending, error, setError, run } = useAction();
  const router = useRouter();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        setError(null);
        if (!next && reveal) {
          setReveal(null);
          router.refresh();
        }
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-[500px]" showCloseButton={!pending}>
        <DialogHeader>
          <DialogTitle>{reveal ? reveal.label : title}</DialogTitle>
          <DialogDescription>{reveal ? reveal.note : detail}</DialogDescription>
        </DialogHeader>
        {reveal ? (
          <>
            <CopyField label={reveal.label} value={reveal.value} />
            <DialogFooter><Button onClick={() => (setOpen(false), setReveal(null), router.refresh())}>Done</Button></DialogFooter>
          </>
        ) : (
          <form
            className="form"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              run(async () => {
                const result = await action(form);
                if (!result.error) {
                  if (result.reveal) setReveal(result.reveal);
                  else {
                    setOpen(false);
                    toast.success("Connected");
                  }
                }
                return result;
              });
            }}
          >
            <fieldset disabled={pending}>{children}</fieldset>
            {error && <p role="alert" className="form-error">{error}</p>}
            <DialogFooter><Button type="submit" disabled={pending}>{pending ? "Saving…" : submit}</Button></DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

const hints: Record<Kind, string> = {
  SLACK: "In Slack, create an app with an incoming webhook for the channel and paste its address.",
  WEBHOOK: "Beacon posts JSON and signs it with HMAC SHA-256. Verify the beacon-signature header.",
  GITHUB: "Use a fine-grained token for one repository, with write access to issues and commit statuses.",
  GITLAB: "Use a project access token with the api scope.",
  JIRA: "Use an Atlassian API token. Tickets are created as its owner.",
  LINEAR: "Use a personal API key from Linear’s security settings.",
};

function Website({ websites, restricted }: { websites: Option[]; restricted: boolean }) {
  return <SelectField name="website" label="For" defaultValue={restricted ? websites[0]?.value : "all"} options={[...(restricted ? [] : [{ value: "all", label: "Every website" }]), ...websites]} />;
}

export function AddIntegration({ kind, name, websites, events, restricted }: { kind: Kind; name: string; websites: Option[]; events: Option[]; restricted: boolean }) {
  if (!useCan("secrets")) return null;
  const text = { autoComplete: "off", spellCheck: false } as const;
  return (
    <RevealDialog
      trigger={<Button variant="secondary" className="w-fit" aria-label={"Connect " + name}><Plus /> Connect</Button>}
      title={"Connect " + name}
      detail={hints[kind]}
      submit="Connect"
      action={async (form) => {
        const result = await addIntegration(kind, form);
        if (result.error !== null) return result;
        return { error: null, reveal: result.secret ? { label: "Signing secret", value: result.secret, note: "Copy it now. Beacon won’t show it again." } : undefined };
      }}
    >
      {kind === "SLACK" && <Field label="Webhook address"><Input name="secret" type="password" required placeholder="https://hooks.slack.com/services/…" {...text} autoComplete="new-password" /></Field>}
      {kind === "WEBHOOK" && (
        <>
          <Field label="Address"><Input name="url" required inputMode="url" placeholder="https://example.com/hooks/beacon" {...text} /></Field>
          <fieldset className="check-set">
            <legend className="field-label">Send when</legend>
            {events.map((event) => <CheckField key={event.value} name="events" value={event.value} label={event.label} defaultChecked={event.value !== "scan.completed"} />)}
          </fieldset>
        </>
      )}
      {(kind === "GITHUB" || kind === "GITLAB") && (
        <Field label={kind === "GITHUB" ? "Repository" : "Project"}><Input name="project" required placeholder={kind === "GITHUB" ? "acme/store" : "acme/web/store"} {...text} /></Field>
      )}
      {kind === "JIRA" && (
        <>
          <Field label="Site"><Input name="url" required placeholder="https://acme.atlassian.net" {...text} /></Field>
          <div className="form-row">
            <Field label="Project key"><Input name="project" required placeholder="WEB" {...text} /></Field>
            <Field label="Issue type"><Input name="issueType" placeholder="Bug" {...text} /></Field>
          </div>
          <Field label="Token owner’s email"><Input name="email" type="email" required {...text} /></Field>
        </>
      )}
      {kind === "LINEAR" && <Field label="Team key"><Input name="project" required placeholder="ENG" {...text} /></Field>}
      {["GITHUB", "GITLAB", "JIRA", "LINEAR"].includes(kind) && <Field label="Access token" hint="Encrypted before it’s saved, and never shown again."><Input name="secret" type="password" required autoComplete="new-password" /></Field>}
      {(kind === "GITHUB" || kind === "GITLAB") && (
        <Field label="Server address" hint={kind === "GITHUB" ? "Only for GitHub Enterprise. Use its API address." : "Only for your own GitLab server."}><Input name="url" placeholder={kind === "GITHUB" ? "https://git.example.com/api/v3" : "https://gitlab.example.com"} {...text} /></Field>
      )}
      <Website websites={websites} restricted={restricted} />
    </RevealDialog>
  );
}

export function NewApiKey({ websites, restricted }: { websites: Option[]; restricted: boolean }) {
  if (!useCan("secrets")) return null;
  return (
    <RevealDialog
      trigger={<Button variant="secondary"><Plus /> New key</Button>}
      title="New API key"
      detail="Give each script its own key, so you can revoke one without breaking the rest."
      submit="Create key"
      action={async (form) => {
        const result = await createApiKey(form);
        if (result.error !== null) return result;
        return { error: null, reveal: { label: "API key", value: result.key, note: "Copy it now and store it as a secret. Beacon won’t show it again." } };
      }}
    >
      <Field label="Name"><Input name="name" required maxLength={60} placeholder="GitHub Actions" autoComplete="off" /></Field>
      <SelectField name="access" label="Can" defaultValue="scan" options={[{ value: "scan", label: "Read and start scans" }, { value: "read", label: "Read only" }]} />
      <Website websites={websites} restricted={restricted} />
    </RevealDialog>
  );
}

/** Access to every website, or to chosen ones. */
export function AccessFields({ roles, websites, role = "DEVELOPER", projectIds = [] }: { roles: (Option & { detail: string })[]; websites: Option[]; role?: string; projectIds?: string[] }) {
  const [chosen, setChosen] = useState(role);
  const [access, setAccess] = useState(projectIds.length ? "some" : "all");
  return (
    <>
      <SelectField name="role" label="Role" value={chosen} onChange={setChosen} options={roles} hint={roles.find((item) => item.value === chosen)?.detail} />
      {chosen !== "OWNER" && websites.length > 0 && (
        <SelectField name="access" label="Websites" value={access} onChange={setAccess} options={[{ value: "all", label: "Every website, now and later" }, { value: "some", label: "Only these" }]} />
      )}
      {chosen !== "OWNER" && access === "some" && (
        <fieldset className="check-set">
          <legend className="sr-only">Websites</legend>
          {websites.map((site) => <CheckField key={site.value} name="projects" value={site.value} label={site.label} defaultChecked={projectIds.includes(site.value)} />)}
        </fieldset>
      )}
    </>
  );
}

export function InviteMember(props: { roles: (Option & { detail: string })[]; websites: Option[] }) {
  if (!useCan("admin")) return null;
  return (
    <RevealDialog
      trigger={<Button><Plus /> Invite</Button>}
      title="Invite someone"
      detail="The invitation works for 7 days, and only for this address."
      submit="Create invitation"
      action={async (form) => {
        const result = await inviteMember(form);
        if (result.error !== null) return result;
        return { error: null, reveal: { label: "Invitation link", value: result.link, note: result.emailed ? "Beacon emailed it. You can send the link yourself too." : "Email isn’t set up on this Beacon, so send them this link yourself." } };
      }}
    >
      <Field label="Email"><Input name="email" type="email" required autoComplete="off" placeholder="name@example.com" /></Field>
      <AccessFields {...props} />
    </RevealDialog>
  );
}
