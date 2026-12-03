import { useDashboardData } from '@/app/DashboardLayout';
import HomeView from './HomeView';

const HomePage = () => {
  const { activitySnapshot, revision } = useDashboardData();
  return <HomeView {...activitySnapshot} revision={revision} />;
};
export default HomePage;
