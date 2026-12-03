import {
  Outlet,
  useLoaderData,
  useOutletContext,
  useRevalidator,
  type LoaderFunctionArgs,
} from 'react-router';
import { readActivityManifest } from '@/entities/activity/data/publicActivityData';
import type { ActivitySnapshot } from '@/entities/activity/data/buildActivitySnapshot';
import { useActivityRoutes } from '@/entities/activity/hooks/useActivityRoutes';
import { PageShell } from '@/shared/ui/dashboard';
import styles from '@/shared/ui/dashboard.module.css';

type DashboardOutletContext = {
  activitySnapshot: ActivitySnapshot;
  revision: string;
  refreshManifest: () => void;
};

export async function loadDashboard({ request }: LoaderFunctionArgs) {
  try {
    return await readActivityManifest(request.signal);
  } catch (error) {
    if (request.signal.aborted) throw error;
    return null;
  }
}

export const DashboardPending = () => (
  <PageShell thisYear={String(new Date().getFullYear())}>
    <main className={styles.pendingMain} aria-busy="true" />
  </PageShell>
);

const DashboardLayout = () => {
  const manifest = useLoaderData<typeof loadDashboard>();
  const { revalidate, state } = useRevalidator();
  return (
    <PageShell thisYear={String(new Date().getFullYear())}>
      {manifest ? (
        <Outlet
          key={manifest.revision}
          context={{
            activitySnapshot: manifest.snapshot,
            revision: manifest.revision,
            refreshManifest: revalidate,
          }}
        />
      ) : (
        <main className={styles.main} aria-live="polite">
          公开活动暂时无法加载。{' '}
          <button
            type="button"
            onClick={revalidate}
            disabled={state === 'loading'}
          >
            重试
          </button>
        </main>
      )}
    </PageShell>
  );
};

const useDashboardData = () => useOutletContext<DashboardOutletContext>();
const useDashboardRoutes = (shards: string[]) => {
  const { revision, refreshManifest } = useDashboardData();
  return useActivityRoutes(revision, shards, refreshManifest);
};
export { useDashboardData, useDashboardRoutes };
export default DashboardLayout;
