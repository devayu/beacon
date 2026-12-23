import { AuthLayout } from "@/components/auth-layout";
import SignUpForm from "@/components/sign-up-form";
import { providers } from "@/lib/auth";
import { nextPath } from "@/lib/next-path";

export const metadata = { title: "Create your account" };

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  return (
    <AuthLayout>
      <SignUpForm providers={providers} after={nextPath(next)} />
    </AuthLayout>
  );
}
