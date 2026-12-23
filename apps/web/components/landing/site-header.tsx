"use client";

import Link from "next/link";
import { Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Brand } from "@/components/lens";
import { Button } from "@/components/ui/button";
import styles from "@/app/landing.module.css";

export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 24);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return (
    <header
      className={styles.header}
      data-scrolled={scrolled || open}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <div className={styles.wrap}>
        <Brand />
        <button
          className={`icon-action ${styles.toggle}`}
          aria-label={open ? "Close navigation" : "Open navigation"}
          aria-expanded={open}
          aria-controls="site-nav"
          ref={toggle}
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
        <nav
          id="site-nav"
          aria-label="Main"
          className={styles.links}
          data-open={open}
          onClick={() => setOpen(false)}
        >
          <a href="#demo">Demo</a>
          <a href="#how">How it works</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className={styles.account}>
          <ThemeToggle />
          {!signedIn && (
            <Button variant="ghost" asChild>
              <Link href="/sign-in">Sign in</Link>
            </Button>
          )}
          {/* The scan field is the page's main action until there's an account. */}
          <Button variant={signedIn ? "default" : "secondary"} asChild>
            <Link href={signedIn ? "/overview" : "/sign-up"}>
              {signedIn ? "Open Beacon" : "Get started"}
            </Link>
          </Button>
        </div>
      </div>
    </header>
  );
}
