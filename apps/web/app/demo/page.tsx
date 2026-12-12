import { Bookmark, Heart } from "lucide-react";
import Link from "next/link";
import styles from "./demo.module.css";

export const metadata = {
  title: "Sample page for accessibility scans",
  robots: { index: false, follow: false },
};

// This public scan fixture intentionally contains axe violations. Keep the
// sample separate from the working navigation and never submit entered data.
export default function Demo() {
  return (
    <main className={styles.page}>
      <aside>
        This sample contains intentional accessibility issues for testing.{" "}
        <Link href="/">Back to Beacon</Link>
      </aside>
      <article>
        {/* eslint-disable-next-line @next/next/no-img-element -- intentionally missing alt text */}
        <img
          src="/coast/sails.webp"
          width={1983}
          height={793}
          className="w-full"
        />
        <div className={styles.details}>
          <h1>Letters from the coast</h1>
          <p className={styles.faint}>
            A monthly journal of life beside the sea.
          </p>
          <div className={styles.controls}>
            <button type="button">
              <Heart />
            </button>
            <button type="button">
              <Bookmark />
            </button>
          </div>
          <h3>Explore the archive</h3>
          <div className={styles.pages}>
            {["1", "2", "3"].map((n) => (
              <button key={n} type="button">
                {n}
              </button>
            ))}
          </div>
          <h3>Newsletter preview</h3>
          <div className={styles.fields}>
            <input type="text" placeholder="Name" readOnly />
            <input type="email" placeholder="Email" readOnly />
          </div>
          <p>Preview only. These fields don’t collect any information.</p>
        </div>
      </article>
    </main>
  );
}
