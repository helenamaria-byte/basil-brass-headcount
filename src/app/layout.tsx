import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Fraunces, Inter } from "next/font/google";
import { HideOnRsvp, Nav } from "@/components/client";
import "./globals.css";

const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "Basil & Brass · Headcount Desk",
  description: "Upload a guest list. The desk emails every guest, chases replies, seats within capacity and sends the host a final headcount.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = { themeColor: "#0b1711", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable}`}>
      <body>
        <HideOnRsvp>
        <header className="top">
          <div className="wrap">
            <Link href="/" className="logo">
              BASIL &amp; BRASS
            </Link>
            <Nav />
            <Link href="/#upload" className="btn light small">
              + New event
            </Link>
          </div>
        </header>
        </HideOnRsvp>
        <main className="wrap">{children}</main>
        <HideOnRsvp>
        <footer className="wrap foot">
          The desk emails guests and the host only, never the caterer: you check the number and pass it on. Times in IST.
          <br />
          <Link href="/status">Activity &amp; scheduler</Link> · <Link href="/api/health">Health</Link>
        </footer>
        </HideOnRsvp>
      </body>
    </html>
  );
}
