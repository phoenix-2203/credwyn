import type { Metadata, Viewport } from "next";
import "@fontsource-variable/plus-jakarta-sans/index.css";
import "@fontsource-variable/inter/index.css";
import "./globals.css";
import "./passport.css";
import { SessionProvider } from "@/lib/session";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
  title: "Credwyn",
  description: "Small MEC loans that grow with every on-time repayment. Your credit record lives on your ME ID.",
};

export const viewport: Viewport = { themeColor: "#0b1220", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SessionProvider>
          <AppShell>{children}</AppShell>
        </SessionProvider>
      </body>
    </html>
  );
}
