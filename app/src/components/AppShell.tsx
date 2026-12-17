"use client";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useSession } from "@/lib/session";
import { WalletSheet } from "./WalletSheet";
import { DemoControls } from "./DemoControls";
import { ThemeToggle } from "./ThemeToggle";

const TABS = [
  { href: "/passport", label: "Passport" },
  { href: "/borrow", label: "Borrow" },
  { href: "/lend", label: "Lend" },
  { href: "/activity", label: "Activity" },
  { href: "/judge", label: "Judge" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { identity, address, walletKind, mode, real } = useSession();
  const path = usePathname();
  const [walletOpen, setWalletOpen] = useState(false);
  useEffect(() => {
    const open = () => setWalletOpen(true);
    window.addEventListener("credwyn:connect", open);
    return () => window.removeEventListener("credwyn:connect", open);
  }, []);
  const current = (href: string) => (path.startsWith(href) ? "page" : undefined);
  const walletLabel = identity ? identity.name
    : address ? `${walletKind === "keplr" ? "Keplr " : ""}${address.slice(0, 7)}…${address.slice(-4)}`
    : <span>Connect<span className="wallet-word"> wallet</span></span>;

  return (
    <div className="shell">
      <a className="sr-only" href="#content">Skip to content</a>
      <header className="topbar">
        <div className="topbar-in">
          <Link href="/" className="wordmark" aria-label="Credwyn home"><Logo size={28} /></Link>
          <nav className="topnav" aria-label="Main">
            {TABS.map(t => <Link key={t.href} href={t.href} aria-current={current(t.href)}>{t.label}</Link>)}
          </nav>
          <div className="topbar-end">
            <DemoControls />
            <ThemeToggle />
            <button className={`wallet-btn${address ? "" : " off"}`} onClick={() => setWalletOpen(true)} aria-haspopup="dialog">
              <span className="dot" aria-hidden="true" />{walletLabel}
            </button>
          </div>
        </div>
      </header>
      <div id="content">{children}</div>
      <footer className="site-foot">
        <span>{mode === "mock" ? "Demo: a simulated pool in your browser." : `Live on ME Hub ${real?.deployment.network ?? ""}.`}</span>
        <a href="https://github.com/phoenix-2203/credwyn">Source on GitHub</a>
        <span>Built for the MetaEarth HARBOR hackathon.</span>
      </footer>
      <div className="tabbar">
        <nav aria-label="Main, phone">
          {TABS.map(t => <Link key={t.href} href={t.href} aria-current={current(t.href)}>{t.label}</Link>)}
        </nav>
      </div>
      <WalletSheet open={walletOpen} onClose={() => setWalletOpen(false)} />
    </div>
  );
}
