import z from "zod";

const invalidUrl =
  "Enter a domain or an HTTP or HTTPS URL, like example.com/pricing.";

// The form and the server action both parse this schema. Keep normalization idempotent.
const pageUrl = z
  .string()
  .trim()
  .min(1, "Enter a page URL.")
  .max(4096)
  .transform((value, ctx) => {
    const explicit = /^https?:\/\//i.test(value);
    const local = /^(?:localhost|127\.0\.0\.1|\[::1\])(?=[:/?#]|$)/i.test(
      value,
    );
    const input = explicit ? value : `${local ? "http" : "https"}://${value}`;
    const url = URL.parse(input);
    if (
      !url ||
      /[\\\r\n\t]/.test(value) ||
      (!explicit && /^(?:[/?#]|[a-z][a-z\d+.-]*:\/\/)/i.test(value)) ||
      url.username ||
      url.password ||
      /^https?:\/{3,}/i.test(value) ||
      !(
        url.hostname === "localhost" ||
        url.hostname.startsWith("[") ||
        /^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z\d-]+\.?$/i.test(
          url.hostname,
        )
      )
    ) {
      ctx.addIssue({ code: "custom", message: invalidUrl });
      return z.NEVER;
    }
    return url.href;
  });

export const WEBSITE_TYPES = [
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

const pageDetails = z.object({
  name: z.string().trim().optional(),
  type: z
    .string()
    .refine(
      (value) => !value || WEBSITE_TYPES.some((item) => item.value === value),
      "Choose a website type from the list.",
    )
    .optional(),
});

export const registerRouteSchema = pageDetails.extend({ url: pageUrl });

export type RegisterRouteFormValues = z.infer<typeof registerRouteSchema>;

export const scheduleSchema = z.object({
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a valid time."),
  schedule: z.discriminatedUnion("repeat", [
    z.object({ repeat: z.literal("daily") }),
    z.object({ repeat: z.literal("weekly"), day: z.string().regex(/^[0-6]$/) }),
    z.object({
      repeat: z.literal("monthly"),
      day: z.string().regex(/^([1-9]|[12]\d|3[01])$/),
    }),
  ]),
});

const path = z
  .string()
  .trim()
  .max(200)
  .refine((value) => !value || value.startsWith("/"), "Start the pattern with a slash, like /products/:id.");
export const pageDetailsSchema = pageDetails.required().extend({
  id: z.string().min(1),
  group: z.string().trim().max(60, "Use at most 60 characters for the group."),
  pattern: path,
  status: z.enum(["ACTIVE", "PAUSED", "ARCHIVED"]),
});
export const batchLimit = 100;
