import { Outlet, useOutletContext } from 'react-router';
import useActivities, {
  useRoutes,
} from '@/entities/activity/hooks/useActivities';
import type { ActivitySnapshot } from '@/entities/activity/hooks/useActivities';
import { PageShell } from '@/shared/ui/dashboard';
import styles from '@/shared/ui/dashboard.module.css';

type DashboardOutletContext = {
  activitySnapshot: ActivitySnapshot;
  revision: string;
  refreshManifest: () => void;
};

const DashboardLayout = () => {
  const { value, error, retry } = useActivities();
  return (
    <PageShell thisYear={String(new Date().getFullYear())}>
      {value ? (
        <Outlet
          key={value.revision}
          context={{
            activitySnapshot: value.snapshot,
            revision: value.revision,
            refreshManifest: retry,
          }}
        />
      ) : (
        <main className={styles.main} aria-live="polite">
          {error ? (
            <>
              公开活动暂时无法加载。{' '}
              <button type="button" onClick={retry}>
                重试
              </button>
            </>
          ) : (
            '正在加载公开活动…'
          )}
        </main>
      )}
    </PageShell>
  );
};

const useDashboardData = () => useOutletContext<DashboardOutletContext>();
const useDashboardRoutes = (shards: string[]) => {
  const { revision, refreshManifest } = useDashboardData();
  return useRoutes(revision, shards, refreshManifest);
};
export { useDashboardData, useDashboardRoutes };
export default DashboardLayout;
