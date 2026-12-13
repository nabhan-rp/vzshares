import { UploadWorkbench } from '@/components/UploadWorkbench';
import { listBundles } from '@/lib/shares-store';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const initialBundles = listBundles();
  return <UploadWorkbench initialBundles={initialBundles} />;
}
