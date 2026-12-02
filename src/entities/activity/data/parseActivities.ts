import { isActivity } from '../model/schema';
import type { Activity } from '../model/types';

const parseActivities = (rawActivities: unknown): Activity[] => {
  if (!Array.isArray(rawActivities)) {
    throw new Error('activities.json must contain an array of activities.');
  }

  const ids = new Set<number>();
  rawActivities.forEach((activity, index) => {
    if (!isActivity(activity) || ids.has(activity.run_id)) {
      throw new Error(`Invalid activity record at index ${index}.`);
    }
    ids.add(activity.run_id);
  });

  return rawActivities;
};

export { parseActivities };
