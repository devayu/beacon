import { redirect } from "next/navigation";

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ routeId: string }>;
}) {
  const { routeId } = await params;
  redirect(`/routes/${encodeURIComponent(routeId)}?settings=1`);
}
