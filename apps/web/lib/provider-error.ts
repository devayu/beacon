/** Explains the ?error= code that a provider sign-in comes back with. */
export function providerErrorMessage(code: string | string[] | undefined) {
  if (typeof code !== "string" || !code) return undefined;
  if (code === "account_not_linked")
    return "You already have a Beacon account with this email. Sign in with your password.";
  if (code === "access_denied")
    return "Sign-in was cancelled. Try again, or use your email.";
  return "We couldn’t sign you in with that account. Try again, or use your email.";
}
