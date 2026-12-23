"use client";
import { z } from "zod";
import { ChevronDown, Plus } from "lucide-react";
import { toast } from "sonner";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { projectUrl } from "@/lib/url";
import { PagePicker } from "./page-picker";
import {
  discoverPages,
  type PageChoices,
} from "@/app/actions/route/register-route";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/kit";
import { useCan, usePlanUse } from "@/components/kit/form";
import { Segmented } from "@/components/lens/segmented";
import { isActionError } from "@/lib/error";
import {
  RegisterRouteFormValues,
  registerRouteSchema,
  WEBSITE_TYPES,
} from "@/lib/zod-schemas";
import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";

const RegisterRouteForm = ({
  website,
  compact,
}: {
  compact?: boolean;
  /** Adds pages to this website. Without it, a new website. */
  website?: { id: string; url: string };
}) => {
  const router = useRouter();
  const [isLoading, startTransition] = useTransition();
  const [choices, setChoices] = useState<PageChoices | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const site = website ? new URL(website.url) : null;
  const [notice, setNotice] = useState("");
  const [list, setList] = useState<string | null>(null);
  const allowed = useCan("edit");
  const canPay = useCan("billing");
  const use = usePlanUse();
  const full = !!use && use.used >= use.limit;
  const schema = site
    ? registerRouteSchema.extend({
        url: z
          .string()
          .trim()
          .min(1, "Enter a path.")
          .transform((value, ctx) => {
            const url = URL.parse(value, site.origin);
            if (url?.origin !== site.origin) {
              ctx.addIssue({
                code: "custom",
                message: "Enter a path on " + site.host + ".",
              });
              return z.NEVER;
            }
            return url.href;
          })
          .pipe(registerRouteSchema.shape.url),
      })
    : registerRouteSchema;
  const form = useForm<RegisterRouteFormValues>({
    resolver: standardSchemaResolver(schema),
    defaultValues: {
      url: "",
      name: "",
      type: "",
    },
  });

  function find(formdata: RegisterRouteFormValues, opening = false) {
    if (!site) form.setValue("url", formdata.url);
    setNotice("");
    startTransition(async () => {
      const data = await discoverPages(
        list === null || opening ? formdata : { ...formdata, list },
        website?.id,
      ).catch(() => ({
        error: "Could not find pages. Check your connection and try again.",
      }));
      if (isActionError(data)) {
        form.setError(list === null || opening ? "url" : "root", {
          type: "manual",
          message: data.error,
        });
      } else if (opening && data.pages.every((p) => p.existing)) {
        setNotice(
          data.pages.length > 1
            ? "Every page Beacon found is already here. Enter another path to add a page."
            : "No other pages found. Enter a page or sitemap path.",
        );
      } else {
        setChoices(data);
      }
    });
  }

  function added(
    { id, websiteId, count, host }: { id: string; websiteId: string; count: number; host: string },
    scan: boolean,
  ) {
    setIsOpen(false);
    setChoices(null);
    form.reset();
    setList(null);
    // The first page opens on its canvas, so people watch it being scanned.
    if (scan) router.push("/routes/" + id);
    else if (!website) router.push("/websites/" + websiteId);
    const opened = scan && count === 1;
    toast.success(
      `${count} ${count === 1 ? "page" : "pages"} added to ${host}${scan && !opened ? " · Scans queued" : ""}`,
      opened
        ? undefined
        : {
            action: {
              label: count === 1 ? "Open page" : "View website",
              onClick: () =>
                router.push(count === 1 ? "/routes/" + id : projectUrl(websiteId)),
            },
          },
    );
  }

  function handleOpenChange(open: boolean) {
    if (isLoading) return;
    setIsOpen(open);
    if (open && website && !full) find({ url: website.url }, true);
    if (!open) {
      setList(null);
      form.reset();
      setChoices(null);
    }
  }

  if (!allowed) return null;
  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {compact ? (
          <button type="button" className="icon-action" aria-label="Add website" title="Add website">
            <Plus />
          </button>
        ) : (
          <Button type="button" variant={site ? "secondary" : "default"}>
            <Plus /> {site ? "Add pages" : "Add website"}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent
        className={choices ? "sm:max-w-[540px]" : "sm:max-w-[440px]"}
        showCloseButton={!isLoading}
      >
        {full && !isLoading ? (
          <>
            <DialogHeader>
              <DialogTitle>Your {use.plan} plan is full</DialogTitle>
              <DialogDescription>
                {use.plan} includes {use.limit} pages across all your websites, and you’re using {use.used}.
                Everything you have stays. To add more, {canPay ? "upgrade" : "ask a workspace owner to upgrade"} or archive some pages.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="mt-1">
              <DialogClose asChild>
                <Button type="button" variant="outline">Not now</Button>
              </DialogClose>
              {canPay && (
                <Button asChild>
                  <Link href="/billing" onClick={() => setIsOpen(false)}>See plans</Link>
                </Button>
              )}
            </DialogFooter>
          </>
        ) : choices ? (
          <PagePicker
            choices={choices}
            pending={isLoading}
            startTransition={startTransition}
            onAdded={added}
            backLabel={site ? "Enter path" : undefined}
            onBack={() => {
              setChoices(null);
              requestAnimationFrame(() => form.setFocus("url"));
            }}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{site ? "Add pages" : "Add website"}</DialogTitle>
              <DialogDescription>
                {site ? (
                  <bdi className="[overflow-wrap:anywhere]">{site.host}</bdi>
                ) : (
                  "Enter the site’s address. Beacon reads its sitemap, or follows its links, and you choose the pages."
                )}
              </DialogDescription>
            </DialogHeader>
            {site && isLoading ? (
              <p
                role="status"
                className="flex items-center gap-2 text-sm text-ink-2"
              >
                <span className="spinner" />
                Finding pages…
              </p>
            ) : (
              <Form {...form}>
                <Segmented
                  label="How to add pages"
                  value={list === null ? "find" : "list"}
                  onChange={(mode) => {
                    form.clearErrors();
                    setNotice("");
                    setList(mode === "list" ? "" : null);
                  }}
                  options={[
                    { value: "find", label: "Find pages" },
                    { value: "list", label: "Paste a list" },
                  ]}
                />
                <form
                  noValidate
                  onSubmit={
                    list === null
                      ? form.handleSubmit((values) => find(values))
                      : (event) => {
                          event.preventDefault();
                          find(form.getValues());
                        }
                  }
                  className="grid gap-4"
                >
                  {notice && (
                    <p role="status" className="text-sm text-ink-2">
                      {notice}
                    </p>
                  )}
                  {list !== null ? (
                    <Field
                      label="Addresses"
                      hint="One address or path a line, or a CSV file’s rows. Up to 1,000."
                    >
                      <textarea
                        className="textarea mono"
                        rows={7}
                        value={list}
                        onChange={(event) => setList(event.target.value)}
                        disabled={isLoading}
                        spellCheck={false}
                        placeholder={site ? "/pricing\n/checkout" : "example.com/\nexample.com/pricing"}
                        aria-invalid={!!form.formState.errors.root}
                      />
                      {form.formState.errors.root && (
                        <span role="alert" className="form-error">
                          {form.formState.errors.root.message}
                        </span>
                      )}
                    </Field>
                  ) : (
                  <>
                  <FormField
                    control={form.control}
                    name="url"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>
                          {site ? "Page or sitemap path" : "URL"}
                        </FormLabel>
                        <FormControl>
                          <Input
                            type="text"
                            inputMode="url"
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            placeholder={site ? "/pricing" : "example.com"}
                            required
                            disabled={isLoading}
                            className="flex-1 w-full"
                            {...field}
                          />
                        </FormControl>
                        <FormMessage role="alert" />
                      </FormItem>
                    )}
                  />

                  <details className="page-options">
                    <summary>
                      Page details <span>Optional</span>
                      <ChevronDown aria-hidden size={16} />
                    </summary>
                    <FormField
                      control={form.control}
                      name="name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Page name</FormLabel>
                          <FormControl>
                            <Input
                              placeholder="Pricing page"
                              type="text"
                              disabled={isLoading}
                              {...field}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="type"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Website type</FormLabel>
                          <Select
                            onValueChange={field.onChange}
                            value={field.value}
                            disabled={isLoading}
                          >
                            <FormControl>
                              <SelectTrigger className="w-full">
                                <SelectValue placeholder="Choose a category" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              {WEBSITE_TYPES.map((type) => (
                                <SelectItem key={type.value} value={type.value}>
                                  {type.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </details>
                  </>
                  )}
                  <DialogFooter className="mt-1">
                    <DialogClose asChild>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={isLoading}
                      >
                        Cancel
                      </Button>
                    </DialogClose>
                    <Button disabled={isLoading} type="submit">
                      {isLoading ? (
                        <>
                          <span className="spinner" /> {list === null ? "Finding pages…" : "Reading list…"}
                        </>
                      ) : (
                        list === null ? "Find pages" : "Review pages"
                      )}
                    </Button>
                  </DialogFooter>
                </form>
              </Form>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default RegisterRouteForm;
