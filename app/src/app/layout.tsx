import type { Metadata, Viewport } from "next";
import "@fontsource-variable/plus-jakarta-sans/index.css";
import "@fontsource-variable/geist/index.css";
import "@fontsource-variable/fraunces/full.css";
import "@fontsource-variable/fraunces/full-italic.css";
import "@fontsource-variable/geist-mono/index.css";
import "@fontsource-variable/inter/index.css";
import "./globals.css";
import "./passport.css";
import "./ledger.css";
import "./editorial.css";
import { SessionProvider } from "@/lib/session";
import { AppShell } from "@/components/AppShell";
import { THEME_SCRIPT } from "@/components/ThemeToggle";

export const metadata: Metadata = {
  icons: { icon: [{ url: "/favicon.ico", sizes: "any" }, { url: "/credwyn-icon.svg", type: "image/svg+xml" }], apple: "/apple-touch-icon.png" },
  title: "Credwyn",
  description: "Small MEC loans that grow with every on-time repayment. Your credit record lives on your ME ID.",
};

export const viewport: Viewport = { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f4f5f7" }, { media: "(prefers-color-scheme: dark)", color: "#070b14" }], width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        {/* Theme before first paint, so dark mode never flashes light */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <SessionProvider>
          <AppShell>{children}</AppShell>
        </SessionProvider>
      </body>
    </html>
  );
}
