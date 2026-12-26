import { ThemeProvider } from "@/components/theme-provider";
import { Visits } from "@/components/visits";
import type { Metadata, Viewport } from "next";
import { Funnel_Display, Funnel_Sans, Martian_Mono } from "next/font/google";
import "./globals.css";

const display = Funnel_Display({
  subsets: ["latin"],
  variable: "--font-funnel-display",
  display: "swap",
});
const body = Funnel_Sans({
  subsets: ["latin"],
  variable: "--font-funnel-sans",
  display: "swap",
});
const code = Martian_Mono({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-martian-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Beacon", template: "%s · Beacon" },
  description:
    "Beacon captures a web page, pins accessibility findings to the affected elements, and helps you check your fixes.",
};
export const viewport: Viewport = { colorScheme: "dark light" };

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${body.variable} ${code.variable}`}
      suppressHydrationWarning
    >
      <body>
        <Visits />
        <ThemeProvider
          attribute="class"
          storageKey="beacon-theme"
          defaultTheme="dark"
          disableTransitionOnChange
        >
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
