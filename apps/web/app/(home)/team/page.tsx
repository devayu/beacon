import { roleNames, roles } from "@beacon/core";
import { prisma } from "@beacon/db";
import { removeMember, revokeInvitation } from "@/app/actions/workspace";
import { getWebsiteOptions } from "@/app/dal/options";
import { getMembers } from "@/app/dal/websites";
import { PageHead, Panel, plural } from "@/components/kit";
import { ActionButton, Can } from "@/components/kit/form";
import { InviteMember } from "@/components/workspace/integration-forms";
import { EditMember } from "@/components/workspace/edit-member";
import { getWorkspace } from "@/lib/workspace";

export const metadata = { title: "Team" };

export default async function TeamPage() {
  const workspace = await getWorkspace();
  const [members, invitations, websites] = await Promise.all([
    getMembers(),
    workspace.can("admin") ? prisma.invitation.findMany({ where: { organizationId: workspace.organization.id }, orderBy: { createdAt: "desc" } }) : [],
    getWebsiteOptions(),
  ]);
  const options = roles.map((role) => ({ value: role, label: roleNames[role].name, detail: roleNames[role].detail }));
  const owner = workspace.role === "OWNER";
  const access = (ids: string[], role: string) => (role === "OWNER" || !ids.length ? "Every website" : plural(ids.length, "website"));
  return (
    <div className="ws-page">
      <PageHead title="Team" detail={`${plural(members.length, "person", "people")} in ${workspace.organization.name}`}>
        <InviteMember roles={options.filter((role) => role.value !== "OWNER")} websites={websites} />
      </PageHead>
      <Panel flush>
        <ul className="list">
          {members.map((member) => {
            const self = member.user.id === workspace.user.id;
            const name = member.user.name || member.user.email;
            return (
              <li key={member.id}>
                <span className="person" aria-hidden>{name.slice(0, 1).toUpperCase()}</span>
                <span className="grow"><b>{name}{self && " (you)"}</b><small>{member.user.email}</small></span>
                <span className="text-end text-[13.5px] text-ink-2">{roleNames[member.role].name}<small>{access(member.projectIds, member.role)}</small></span>
                {(owner || member.role !== "OWNER") && (
                  <Can permission="admin">
                    <EditMember id={member.id} name={name} role={member.role} projectIds={member.projectIds} roles={options.filter((role) => owner || role.value !== "OWNER")} websites={websites} />
                  </Can>
                )}
                {self ? (
                  members.length > 1 && <ActionButton variant="ghost" action={removeMember.bind(null, member.id)} confirm={{ title: `Leave ${workspace.organization.name}?`, detail: "You lose access right away. Issues assigned to you become unassigned.", submit: "Leave workspace" }}>Leave</ActionButton>
                ) : (
                  (owner || member.role !== "OWNER") && <ActionButton permission="admin" variant="ghost" className="text-critical" action={removeMember.bind(null, member.id)} done="Person removed" confirm={{ title: `Remove ${name}?`, detail: "They lose access right away. Their open issues become unassigned.", submit: "Remove" }}>Remove</ActionButton>
                )}
              </li>
            );
          })}
        </ul>
      </Panel>
      {invitations.length > 0 && (
        <Panel title="Invited" flush>
          <ul className="list">
            {invitations.map((invitation) => (
              <li key={invitation.id}>
                <span className="grow"><b>{invitation.email}</b><small>{roleNames[invitation.role].name} · {access(invitation.projectIds, invitation.role)} · {invitation.expiresAt < new Date() ? "Expired" : `Works until ${invitation.expiresAt.toISOString().slice(0, 10)}`}</small></span>
                <ActionButton permission="admin" variant="ghost" action={revokeInvitation.bind(null, invitation.id)} done="Invitation withdrawn">Withdraw</ActionButton>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel title="What each role can do">
        <dl className="kv">
          {options.map((role) => <div key={role.value} className="contents"><dt>{role.label}</dt><dd>{role.detail}</dd></div>)}
        </dl>
      </Panel>
    </div>
  );
}
