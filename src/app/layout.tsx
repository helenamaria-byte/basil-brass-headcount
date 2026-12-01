import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Fraunces, Inter } from "next/font/google";
import { Nav } from "@/components/client";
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
        <header className="top">
          <div className="wrap">
            <Link href="/" className="logo">
              BASIL &amp; BRASS
            </Link>
            <Nav />
            <Link href="/new" className="btn light">
              + New event
            </Link>
          </div>
        </header>
        <main className="wrap">{children}</main>
        <footer className="wrap foot">
          The desk emails guests and the host only. It never contacts the caterer: the host stays the human check. ·{" "}
          <Link href="/status">Activity &amp; scheduler</Link> · Times in IST
        </footer>
      </body>
    </html>
  );
}
