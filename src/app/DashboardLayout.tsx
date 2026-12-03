import { Outlet, useOutletContext } from 'react-router';
import useActivities from '@/entities/activity/hooks/useActivities';
import type { ActivitySnapshot } from '@/entities/activity/hooks/useActivities';
import { PageShell } from '@/shared/ui/dashboard';
import styles from '@/shared/ui/dashboard.module.css';

type DashboardOutletContext = {
  activitySnapshot: ActivitySnapshot;
  revision: string;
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
export { useDashboardData };
export default DashboardLayout;
