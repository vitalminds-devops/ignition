import { StatusPage } from '@/components/page-states';

export default function NotFound() {
  return (
    <main id="main-content" className="p-6">
      <StatusPage title="Page not found">
        This page may have moved or been removed.
      </StatusPage>
    </main>
  );
}
