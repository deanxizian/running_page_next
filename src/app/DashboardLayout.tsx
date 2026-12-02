import { Outlet, useOutletContext } from 'react-router';
import useActivities from '@/entities/activity/hooks/useActivities';
import type { ActivitySnapshot } from '@/entities/activity/hooks/useActivities';
import { PageShell } from '@/shared/ui/dashboard';
import styles from '@/shared/ui/dashboard.module.css';

type DashboardOutletContext = {
  activitySnapshot: ActivitySnapshot;
  revision: string;
};
const formatTime = (value: string) =>
  new Date(value).toLocaleString('zh-CN', {
    dateStyle: 'short',
    timeStyle: 'short',
  });

const DashboardLayout = () => {
  const { value, error, retry } = useActivities();
  return (
    <PageShell thisYear={String(new Date().getFullYear())}>
      {value ? (
        <>
          <Outlet
            key={value.revision}
            context={{
              activitySnapshot: value.snapshot,
              revision: value.revision,
            }}
          />
          <footer className={styles.syncStatus}>
            <span>
              最近检查 Strava{' '}
              <time dateTime={value.checkedAt}>
                {formatTime(value.checkedAt)}
              </time>
            </span>
            <span>
              公开数据最近变更{' '}
              <time dateTime={value.changedAt}>
                {formatTime(value.changedAt)}
              </time>
            </span>
          </footer>
        </>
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
