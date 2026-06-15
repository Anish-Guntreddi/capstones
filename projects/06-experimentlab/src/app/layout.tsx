import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'ExperimentLab',
  description: 'A/B Test Analysis Platform',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <nav>
          <span className="brand">ExperimentLab</span>
          <Link href="/">Experiments</Link>
          <Link href="/sample-size">Sample Size</Link>
        </nav>
        {children}
      </body>
    </html>
  );
}
