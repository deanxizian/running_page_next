import type { Activity } from '../model/types';
export type ActivityGroups = {
  byDate: Map<string, Activity[]>;
  byMonth: Map<string, Activity[]>;
  byYear: Map<string, Activity[]>;
};

export function addToGroup(
  groups: Map<string, Activity[]>,
  key: string,
  run: Activity
) {
  const group = groups.get(key);
  if (group) group.push(run);
  else groups.set(key, [run]);
}

const groupActivities = (runs: Activity[]): ActivityGroups => {
  const byDate = new Map<string, Activity[]>();
  const byMonth = new Map<string, Activity[]>();
  const byYear = new Map<string, Activity[]>();

  runs.forEach((run) => {
    const date = run.start_date_local.slice(0, 10);
    const month = run.month_key;
    const year = run.year_key;

    addToGroup(byDate, date, run);
    addToGroup(byMonth, month, run);
    addToGroup(byYear, year, run);
  });

  return { byDate, byMonth, byYear };
};

export { groupActivities };
