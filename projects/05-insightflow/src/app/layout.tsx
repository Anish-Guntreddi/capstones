import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "InsightFlow — Product Analytics",
  description: "Product analytics dashboard with funnels, retention, and active users.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <header className="site-header" role="banner">
          <nav aria-label="Main navigation">
            <Link href="/" className="nav-brand">InsightFlow</Link>
            <ul className="nav-links">
              <li><Link href="/">Overview</Link></li>
              <li><Link href="/funnel">Funnel</Link></li>
              <li><Link href="/retention">Retention</Link></li>
            </ul>
          </nav>
        </header>
        <main id="main-content" className="main-content">
          {children}
        </main>
        <footer className="site-footer" role="contentinfo">
          <p>InsightFlow — Product Analytics Dashboard</p>
        </footer>
      </body>
    </html>
  );
}
