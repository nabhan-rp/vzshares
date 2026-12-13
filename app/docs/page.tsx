import { DocsShell } from '@/components/docs/DocsShell';
import { PUBLIC_DOCS_PAGES } from '@/lib/public-docs';

export default function DocsIndexPage() {
  return <DocsShell page={PUBLIC_DOCS_PAGES[0]} />;
}
