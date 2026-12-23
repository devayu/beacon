import { getJourney } from "@/app/dal/journeys";
import { getEnvironments } from "@/app/dal/options";
import { getWebsite } from "@/app/dal/websites";
import { Crumbs } from "@/components/kit";
import { JourneyForm } from "@/components/workspace/journey-form";

export const metadata = { title: "Edit journey" };

export default async function EditJourney({ params }: { params: Promise<{ id: string; journeyId: string }> }) {
  const { id, journeyId } = await params;
  const [site, journey, environments] = await Promise.all([getWebsite(id), getJourney(id, journeyId), getEnvironments(id)]);
  const { name, startUrl, steps, viewport, frequency, environmentId, profileId } = journey;
  return (
    <>
      <Crumbs items={[{ label: "Journeys", href: `/websites/${id}/journeys` }, { label: name, href: `/websites/${id}/journeys/${journeyId}` }, { label: "Edit" }]} />
      <JourneyForm
        websiteId={id}
        url={new URL(site.url).origin}
        journey={{ id: journeyId, name, startUrl, steps, viewport, frequency, environmentId, profileId }}
        environments={environments.map((item) => ({ id: item.id, name: item.name, baseUrl: item.baseUrl, profiles: item.profiles.map((profile) => ({ value: profile.id, label: profile.name })) }))}
      />
    </>
  );
}
