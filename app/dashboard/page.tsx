import type { Metadata } from 'next';
import { DashboardWorkspace } from '@/components/DashboardWorkspace';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Dashboard Kelola Tautan · VZ Shares',
  description:
    'Kelola tautan Publik, Stealth, dan Privat, rotasi slug anti-reuse (Tombstone), jeda sementara, serta kunci undangan pribadi (?key=...) bergaya VZ RTC.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function DashboardPage() {
  return <DashboardWorkspace />;
}
