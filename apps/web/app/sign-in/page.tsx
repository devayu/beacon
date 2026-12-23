import { AuthLayout } from "@/components/auth-layout";
import SignInForm from "@/components/sign-in-form";
import { providers } from "@/lib/auth";
import { nextPath } from "@/lib/next-path";
import { providerErrorMessage } from "@/lib/provider-error";

export const metadata = { title: "Sign in" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[]; next?: string | string[] }>;
}) {
  const { error, next } = await searchParams;
  return (
    <AuthLayout>
      <SignInForm
        providers={providers}
        after={nextPath(next)}
        providerError={providerErrorMessage(error)}
      />
    </AuthLayout>
  );
}
