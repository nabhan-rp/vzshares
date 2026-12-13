import { BundlesDashboard } from '@/components/BundlesDashboard';
import { getCronSnapshot, listBundles } from '@/lib/shares-store';

export const dynamic = 'force-dynamic';

export default function BundlesPage() {
  const initialBundles = listBundles();
  const initialCron = getCronSnapshot();
  return <BundlesDashboard initialBundles={initialBundles} initialCron={initialCron} />;
}
