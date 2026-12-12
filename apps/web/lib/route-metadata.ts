import { z } from "zod";

const metadataSchema = z.object({
  name: z.string().optional(),
  type: z.string().optional(),
  frequency: z.string().optional(),
});

export function routeMetadata(value: unknown) {
  return metadataSchema.safeParse(value).data ?? {};
}

export function routeName(url: string, name?: string) {
  if (name?.trim()) return name.trim();
  const { host, pathname } = new URL(url);
  return pathname === "/" ? host : host + pathname;
}
