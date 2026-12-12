import Link from "next/link";
import { Brand } from "@/components/lens";
import { Button } from "@/components/ui/button";
import styles from "@/app/landing.module.css";

export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  return (
    <header className={styles.header}>
      <div className={styles.wrap}>
        <Brand />
        <nav aria-label="Main" className={styles.links}>
          <a href="#how">How it works</a>
          <a href="#severity">Severity</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className={styles.account}>
          {!signedIn && (
            <Button variant="ghost" asChild>
              <Link href="/sign-in">Sign in</Link>
            </Button>
          )}
          <Button asChild>
            <Link href={signedIn ? "/routes" : "/sign-up"}>
              {signedIn ? "Open Beacon" : "Get started"}
            </Link>
          </Button>
        </div>
      </div>
    </header>
  );
}
