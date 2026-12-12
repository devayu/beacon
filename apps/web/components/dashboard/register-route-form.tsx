"use client";
import { Plus } from "lucide-react";
import { registerRoute } from "@/app/actions/route/register-route";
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
  FormDescription,
} from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isActionError } from "@/lib/error";
import {
  RegisterRouteFormValues,
  registerRouteSchema,
} from "@/lib/zod-schemas";
import { standardSchemaResolver } from "@hookform/resolvers/standard-schema";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";

const WEBSITE_TYPES = [
  { value: "ecommerce", label: "E-commerce" },
  { value: "healthcare", label: "Healthcare" },
  { value: "education", label: "Education" },
  { value: "finance", label: "Finance" },
  { value: "legal", label: "Legal/Law" },
  { value: "government", label: "Government" },
  { value: "nonprofit", label: "Non-profit" },
  { value: "corporate", label: "Corporate" },
  { value: "media", label: "Media/News" },
  { value: "technology", label: "Technology" },
  { value: "other", label: "Other" },
];

const RegisterRouteForm = ({
  secondary = false,
  compact = false,
}: {
  secondary?: boolean;
  compact?: boolean;
}) => {
  const [isLoading, startTransition] = useTransition();
  const [isOpen, setIsOpen] = useState(false);

  const form = useForm<RegisterRouteFormValues>({
    resolver: standardSchemaResolver(registerRouteSchema),
    defaultValues: {
      url: "",
      name: "",
      type: "",
    },
  });

  async function handleSubmit(formdata: RegisterRouteFormValues) {
    startTransition(async () => {
      const data = await registerRoute(formdata).catch(() => ({
        error:
          "Could not add the page. Check your connection and try again.",
      }));
      if (isActionError(data)) {
        form.setError("root", {
          type: "manual",
          message: data.error,
        });
      } else {
        handleOpenChange(false);
      }
    });
  }

  function handleOpenChange(open: boolean) {
    setIsOpen(open);
    if (!open) {
      // Reset form state when dialog closes
      form.reset();
      form.clearErrors();
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {compact ? (
          <button className="icon-action" aria-label="Add page" title="Add page">
            <Plus />
          </button>
        ) : secondary ? (
          <Button variant="secondary">
            <Plus /> Add page
          </Button>
        ) : (
          <Button>
            <Plus /> Add page
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>Add page</DialogTitle>
          <DialogDescription>
            Add the page you want to scan for accessibility issues.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            noValidate
            onSubmit={form.handleSubmit(handleSubmit)}
            className="grid gap-4"
          >
            <FormField
              control={form.control}
              name="url"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>URL</FormLabel>
                  <FormControl>
                    <Input
                      type="url"
                      placeholder="https://example.com/pricing"
                      required
                      disabled={isLoading}
                      className="flex-1 w-full"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    Name{" "}
                    <span className="text-muted-foreground font-normal">
                      Optional
                    </span>
                  </FormLabel>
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
                  <FormDescription>
                    Optional. Use a category to describe this route.
                  </FormDescription>
                  <Select
                    onValueChange={field.onChange}
                    defaultValue={field.value}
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

            {form.formState.errors.root && (
              <p role="alert" className="text-sm text-destructive">
                {form.formState.errors.root.message}
              </p>
            )}

            <DialogFooter className="mt-4">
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
                {isLoading ? "Adding…" : "Add page"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export default RegisterRouteForm;
