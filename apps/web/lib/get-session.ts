import "server-only";
import { unauthorized } from "next/navigation";
import { auth } from "./auth"; // path to your Better Auth server instance
import { headers } from "next/headers";
import { cache } from "react";
export const getServerSession = cache(async () => {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  return session;
});

/** Anyone with a session, including a visitor on their free scan. Use it only
 * to read that visitor's own scan. Everything else goes through an account. */
export const getViewer = async () => {
  const session = await getServerSession();
  return session?.user;
};

/** A signed-up account. A visitor's temporary session doesn't count. */
export const getServerUser = async () => {
  const user = await getViewer();
  return user?.isAnonymous ? undefined : user;
};

export const checkUnauthorizedAccess = async () => {
  const user = await getServerUser();
  if (!user) return unauthorized();
  return user;
};
