import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Your Companion Judge | Nerds Room Open Source',
  description:
    'Open-source AI hackathon judging companion with GitHub commit forensics, demo health checks, and Bring-Your-Own-AI scoring.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#090d16] text-slate-100 antialiased">{children}</body>
    </html>
  );
}
