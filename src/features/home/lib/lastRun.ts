const HOUR_IN_MS = 60 * 60 * 1000;
const DAY_IN_MS = 24 * HOUR_IN_MS;
const lastRunTextFor = (
  utcMs: number | undefined,
  now = new Date(),
  localDate = ''
) => {
  if (utcMs === undefined || !Number.isFinite(utcMs)) {
    return localDate
      ? 'last run on ' + localDate.slice(0, 10)
      : 'last run recently';
  }
  const elapsedMs = Math.max(0, now.getTime() - utcMs);
  if (elapsedMs < DAY_IN_MS) {
    const hoursAgo = Math.floor(elapsedMs / HOUR_IN_MS);

    if (hoursAgo === 0) {
      return 'last run less than 1 hour ago';
    }
    if (hoursAgo === 1) {
      return 'last run 1 hour ago';
    }
    return `last run ${hoursAgo} hours ago`;
  }

  const daysAgo = Math.floor(elapsedMs / DAY_IN_MS);
  return daysAgo === 1 ? 'last run 1 day ago' : `last run ${daysAgo} days ago`;
};

export { lastRunTextFor };
