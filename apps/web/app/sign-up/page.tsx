import { AuthLayout } from "@/components/auth-layout";
import SignUpForm from "@/components/sign-up-form";
import { providers } from "@/lib/auth";

export const metadata = { title: "Create your account" };

export default function SignUpPage() {
  return (
    <AuthLayout>
      <SignUpForm providers={providers} />
    </AuthLayout>
  );
}
