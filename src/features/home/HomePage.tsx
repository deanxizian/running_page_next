import { useDashboardData } from '@/app/DashboardLayout';
import HomeView from './HomeView';

const HomePage = () => {
  const { activitySnapshot } = useDashboardData();
  return <HomeView {...activitySnapshot} />;
};
export default HomePage;
