import { getEnvironments } from "@/app/dal/options";
import { getWebsite } from "@/app/dal/websites";
import { Crumbs } from "@/components/kit";
import { JourneyForm } from "@/components/workspace/journey-form";

export const metadata = { title: "New journey" };

export default async function NewJourney({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [site, environments] = await Promise.all([getWebsite(id), getEnvironments(id)]);
  return (
    <>
      <Crumbs items={[{ label: "Journeys", href: `/websites/${id}/journeys` }, { label: "New journey" }]} />
      <JourneyForm websiteId={id} url={new URL(site.url).origin} environments={environments.map((item) => ({ id: item.id, name: item.name, baseUrl: item.baseUrl, profiles: item.profiles.map((profile) => ({ value: profile.id, label: profile.name })) }))} />
    </>
  );
}
