"use client";

import { updateMember } from "@/app/actions/workspace";
import { FormDialog } from "@/components/kit/form";
import { Button } from "@/components/ui/button";
import { AccessFields } from "./integration-forms";

export function EditMember({ id, name, ...access }: { id: string; name: string } & React.ComponentProps<typeof AccessFields>) {
  return (
    <FormDialog trigger={<Button variant="ghost" aria-label={"Change access for " + name}>Change</Button>} title={"Access for " + name} action={(form) => updateMember(id, form)} submit="Save access" saved="Access changed">
      <AccessFields {...access} />
    </FormDialog>
  );
}
