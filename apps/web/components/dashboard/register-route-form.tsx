"use client";
import { z } from "zod";
import { ChevronDown, Plus } from "lucide-react";
import { toast } from "sonner";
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
  compact = false,
  projectPage,
}: {
  compact?: boolean;
  projectPage?: { id: string; url: string };
}) => {
  const router = useRouter();
  const [isLoading, startTransition] = useTransition();
  const [choices, setChoices] = useState<PageChoices | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const site = projectPage ? new URL(projectPage.url) : null;
  const [notice, setNotice] = useState("");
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
      const data = await discoverPages(formdata, projectPage?.id).catch(() => ({
        error: "Could not find pages. Check your connection and try again.",
      }));
      if (isActionError(data)) {
        form.setError("url", {
          type: "manual",
          message: data.error,
        });
      } else if (opening && data.pages.every((p) => p.existing)) {
        setNotice(
          data.sitemapUrls.length
            ? "All sitemap pages are already in this project. Enter another path to add a page."
            : "No sitemap found. Enter a page or sitemap path.",
        );
      } else {
        setChoices(data);
      }
    });
  }

  function added(
    { id, count, host }: { id: string; count: number; host: string },
    scan: boolean,
  ) {
    setIsOpen(false);
    setChoices(null);
    form.reset();
    toast.success(
      `${count} ${count === 1 ? "page" : "pages"} added to ${host}${scan ? " · Scans queued" : ""}`,
      {
        action: {
          label: count === 1 ? "Open page" : "View project",
          onClick: () =>
            router.push(count === 1 ? "/routes/" + id : projectUrl(host, id)),
        },
      },
    );
  }

  function handleOpenChange(open: boolean) {
    if (isLoading) return;
    setIsOpen(open);
    if (open && projectPage) find({ url: projectPage.url }, true);
    if (!open) {
      form.reset();
      setChoices(null);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {compact ? (
          <button
            className="icon-action"
            type="button"
            aria-label={site ? "Add pages to " + site.host : "Add page"}
            title={site ? "Add pages to " + site.host : "Add page"}
          >
            <Plus />
          </button>
        ) : (
          <Button
            type="button"
            variant={site ? "secondary" : "default"}
            size={site ? "sm" : "default"}
          >
            <Plus /> {site ? "Add pages" : "Add page"}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent
        className={choices ? "sm:max-w-[540px]" : "sm:max-w-[440px]"}
        showCloseButton={!isLoading}
      >
        {choices ? (
          <PagePicker
            choices={choices}
            project={!!site}
            pending={isLoading}
            startTransition={startTransition}
            onAdded={added}
            onBack={() => {
              setChoices(null);
              requestAnimationFrame(() => form.setFocus("url"));
            }}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{site ? "Add pages" : "Add page"}</DialogTitle>
              <DialogDescription>
                {site ? (
                  <bdi className="[overflow-wrap:anywhere]">{site.host}</bdi>
                ) : (
                  "Enter a page or sitemap URL to choose which pages to scan."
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
                <form
                  noValidate
                  onSubmit={form.handleSubmit((values) => find(values))}
                  className="grid gap-4"
                >
                  {notice && (
                    <p role="status" className="text-sm text-ink-2">
                      {notice}
                    </p>
                  )}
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
                            placeholder={
                              site ? "/pricing" : "example.com/pricing"
                            }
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
                          <span className="spinner" /> Finding pages…
                        </>
                      ) : (
                        "Find pages"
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
