import type { Metadata } from 'next';
import { DM_Sans, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import { AppProviders } from '@/components/AppProviders';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-jakarta',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains',
});

export const metadata: Metadata = {
  title: 'VZ Shares — Multi-Mirror File Sharing & Cron Link Checker',
  description:
    'Layanan berbagi dan distribusi berkas multi-mirror di shares.vz.gay (alias 301 share.vz.gay) ke puluhan hingga ratusan endpoint publik secara paralel dengan cron link-checker dan auto-failover.',
  openGraph: {
    title: 'VZ Shares — Multi-Mirror File Sharing & Cron Link Checker',
    description:
      'Sebarkan berkas secara paralel ke 135+ mirror publik dalam satu tautan ringkas dengan pemeriksaan kesehatan tautan otomatis dan auto-failover.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VZ Shares — shares.vz.gay',
    description:
      'Multi-mirror file sharing & scheduled link-checker with automatic failover at shares.vz.gay.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="id"
      className={`dark ${plusJakartaSans.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body
        className="flex min-h-screen flex-col bg-white text-slate-900 antialiased dark:bg-[#0B0E14] dark:text-slate-100"
        suppressHydrationWarning
      >
        <AppProviders>
          <SiteHeader />
          <main className="flex-1">{children}</main>
          <SiteFooter />
        </AppProviders>
      </body>
    </html>
  );
}
