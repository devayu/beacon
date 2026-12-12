import { AuthLayout } from "@/components/auth-layout";
import SignUpForm from "@/components/sign-up-form";

export const metadata = { title: "Sign up" };
export default function SignUpPage() {
  return (
    <AuthLayout>
      <SignUpForm />
    </AuthLayout>
  );
}
