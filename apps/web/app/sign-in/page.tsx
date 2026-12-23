import { AuthLayout } from "@/components/auth-layout";
import SignInForm from "@/components/sign-in-form";
import { providers } from "@/lib/auth";
import { providerErrorMessage } from "@/lib/provider-error";

export const metadata = { title: "Sign in" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { error } = await searchParams;
  return (
    <AuthLayout>
      <SignInForm
        providers={providers}
        providerError={providerErrorMessage(error)}
      />
    </AuthLayout>
  );
}
