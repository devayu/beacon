import Link from "next/link";
import { roleNames } from "@beacon/core";
import { hashToken } from "@beacon/core/build/vault";
import { prisma } from "@beacon/db";
import { acceptInvitation } from "@/app/actions/workspace";
import { AuthLayout } from "@/components/auth-layout";
import { ActionForm } from "@/components/kit/form";
import { Button } from "@/components/ui/button";
import { getServerUser } from "@/lib/get-session";

export const metadata = { title: "Join a workspace", robots: { index: false }, referrer: "no-referrer" as const };

export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [user, invitation] = await Promise.all([
    getServerUser(),
    prisma.invitation.findUnique({ where: { tokenHash: hashToken(token) }, include: { organization: { select: { name: true } } } }),
  ]);
  if (!invitation || invitation.expiresAt < new Date())
    return (
      <AuthLayout>
        <div>
          <h1>This invitation has ended</h1>
          <p className="mb-5">It expired, was withdrawn or has already been used. Ask the person who invited you for a new one.</p>
          <Button asChild variant="secondary" size="lg"><Link href="/">Back to Beacon</Link></Button>
        </div>
      </AuthLayout>
    );
  const next = "?next=" + encodeURIComponent("/join/" + token);
  return (
    <AuthLayout>
      <div>
        <h1>Join {invitation.organization.name}</h1>
        <p className="mb-5">
          {invitation.invitedBy} invited {invitation.email} as {roleNames[invitation.role].name.toLowerCase()}. {roleNames[invitation.role].detail}
        </p>
        {!user ? (
          <div className="grid gap-2.5">
            <Button asChild size="lg"><Link href={"/sign-up" + next}>Create an account</Link></Button>
            <Button asChild size="lg" variant="secondary"><Link href={"/sign-in" + next}>Sign in</Link></Button>
          </div>
        ) : (
          <ActionForm action={acceptInvitation.bind(null, token)} submit="Join workspace" saving="Joining…">
            <p className="text-sm text-ink-3">You’re signed in as {user.email}.</p>
          </ActionForm>
        )}
      </div>
    </AuthLayout>
  );
}
