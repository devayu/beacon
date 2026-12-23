import { AuthLayout } from "@/components/auth-layout";
import IconButton from "@/components/ui/icon-button";

export default function MissingScan() {
  return (
    <AuthLayout>
      <div>
        <h1>This report isn’t here</h1>
        <p className="mb-5">
          Free reports are deleted after 24 hours, and open only in the browser
          that scanned them. If you saved it, sign in to see it.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <IconButton href="/sign-in">Sign in</IconButton>
          <IconButton href="/" variant="secondary">
            Back to Beacon
          </IconButton>
        </div>
      </div>
    </AuthLayout>
  );
}
