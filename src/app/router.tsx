import { createBrowserRouter } from 'react-router';
import DashboardLayout, {
  DashboardPending,
  loadDashboard,
} from './DashboardLayout';

export const router = createBrowserRouter(
  [
    {
      Component: DashboardLayout,
      HydrateFallback: DashboardPending,
      loader: loadDashboard,
      children: [
        {
          index: true,
          lazy: async () => {
            const { default: HomePage } =
              await import('@/features/home/HomePage');
            return { Component: HomePage };
          },
        },
        {
          path: 'heatmap',
          lazy: async () => {
            const { default: HeatmapPage } =
              await import('@/features/heatmap/HeatmapPage');
            return { Component: HeatmapPage };
          },
        },
        {
          path: 'events',
          lazy: async () => {
            const { default: EventsPage } =
              await import('@/features/events/EventsPage');
            return { Component: EventsPage };
          },
        },
        {
          path: '*',
          lazy: async () => {
            const { default: NotFoundPage } = await import('@/pages/404');
            return { Component: NotFoundPage };
          },
        },
      ],
    },
  ],
  { basename: import.meta.env.BASE_URL }
);
