import { DocsShell } from '@/components/docs/DocsShell';
import { getDocPage } from '@/lib/public-docs';

export default async function DocsSlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = getDocPage(slug);
  return <DocsShell page={page} />;
}
