import z from "zod";

export const registerRouteSchema = z.object({
  url: z
    .url({
      protocol: /^https?$/,
      message: "Please enter an HTTP or HTTPS URL.",
    })
    .nonoptional(),
  name: z.string().optional(),
  type: z.string().optional(),
});

export type RegisterRouteFormValues = z.infer<typeof registerRouteSchema>;
