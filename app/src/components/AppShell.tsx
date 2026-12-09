"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useSession } from "@/lib/session";
import { WalletSheet } from "./WalletSheet";
import { DemoControls } from "./DemoControls";

const TABS = [
  { href: "/passport", label: "Passport" },
  { href: "/borrow", label: "Borrow" },
  { href: "/lend", label: "Lend" },
  { href: "/judge", label: "Judge" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { identity, address, walletKind } = useSession();
  const path = usePathname();
  const [walletOpen, setWalletOpen] = useState(false);

  return (
    <div className="shell">
      <header className="topbar">
        <Link href="/" className="wordmark">Cred<span>wyn</span></Link>
        <button className={`wallet-btn${address ? "" : " off"}`} onClick={() => setWalletOpen(true)} aria-haspopup="dialog">
          <span className="dot" aria-hidden="true" />
          {identity ? identity.name : address ? `${walletKind === "keplr" ? "Keplr " : ""}${address.slice(0, 7)}…${address.slice(-4)}` : "Connect wallet"}
        </button>
      </header>
      {children}
      <DemoControls />
      <div className="tabbar">
        <nav aria-label="Main">
          {TABS.map(t => (
            <Link key={t.href} href={t.href} aria-current={path.startsWith(t.href) ? "page" : undefined}>{t.label}</Link>
          ))}
        </nav>
      </div>
      <WalletSheet open={walletOpen} onClose={() => setWalletOpen(false)} />
    </div>
  );
}
