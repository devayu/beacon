import { ScreenTransition } from "@/components/screen-transition";
import { ThemeToggle } from "./theme-toggle";
import { Brand } from "./lens";
import { AuthStage } from "./landing/auth-stage";
import styles from "./auth-layout.module.css";

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <ScreenTransition>
      <main className={styles.scene} data-screen="">
        <div className={styles.side}>
          <header className="flex items-center justify-between">
            <Brand />
            <ThemeToggle />
          </header>
          <div className={styles.panel}>{children}</div>
          <p className={styles.small}>Built on axe-core and Playwright.</p>
        </div>
        <div className={styles.stage}>
          <AuthStage />
        </div>
      </main>
    </ScreenTransition>
  );
}
