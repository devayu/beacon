import { Brand } from "./lens";
import { LensDemo } from "./landing/lens-demo";
import styles from "./auth-layout.module.css";

export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className={styles.scene}>
      <div className={styles.side}>
        <Brand />
        <div className={styles.panel}>{children}</div>
        <p className={styles.small}>Built on axe-core and Playwright.</p>
      </div>
      <div className={styles.stage} aria-hidden="true">
        <div className={styles.stageInner}>
          <LensDemo />
        </div>
      </div>
    </main>
  );
}
