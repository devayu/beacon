import { AuthLayout } from "@/components/auth-layout";
import IconButton from "@/components/ui/icon-button";

export default function NotFound() {
  return (
    <AuthLayout>
      <div>
        <h1>Page not found</h1>
        <p className="mb-5 text-muted-foreground">
          This link may have changed or expired.
        </p>
        <IconButton href="/">Back to Beacon</IconButton>
      </div>
    </AuthLayout>
  );
}
