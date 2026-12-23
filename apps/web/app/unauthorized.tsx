import { AuthLayout } from "@/components/auth-layout";
import SignInForm from "@/components/sign-in-form";
import { providers } from "@/lib/auth";

export default function Unauthorized() {
  return (
    <AuthLayout>
      <SignInForm providers={providers} />
    </AuthLayout>
  );
}
