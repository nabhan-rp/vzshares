import { UploadWorkbench } from '@/components/UploadWorkbench';
import { listBundlesAsync } from '@/lib/shares-store';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const initialBundles = await listBundlesAsync();
  return <UploadWorkbench initialBundles={initialBundles} />;
}
