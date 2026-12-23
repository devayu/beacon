import { ArrowUp } from "lucide-react";
import { Brand } from "@/components/lens";
import { LegalLinks } from "@/components/legal-links";
import { ScreenTransition } from "@/components/screen-transition";
import { ThemeToggle } from "@/components/theme-toggle";
import styles from "./legal.module.css";

export default function LegalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ScreenTransition>
      <div className={styles.screen} id="top" data-screen="">
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <header className={styles.bar}>
          <Brand />
          <ThemeToggle />
        </header>
        <main id="main" className={styles.page}>
          {children}
        </main>
        <footer className={styles.footer}>
          <LegalLinks />
          <a href="#top" className={styles.toTop}>
            Back to top <ArrowUp size={16} aria-hidden />
          </a>
        </footer>
      </div>
    </ScreenTransition>
  );
}
