import { useCallback, useEffect, useState } from 'react';
import { buildActivitySnapshot } from '../data/buildActivitySnapshot';
import { parseActivities } from '../data/parseActivities';
import { parseActivityRoutes } from '../data/activityRoutes';
export type { ActivitySnapshot } from '../data/buildActivitySnapshot';

async function fetchData(path: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(import.meta.env.BASE_URL + 'data/' + path, {
    signal,
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('Activity data unavailable');
  return response.json();
}

function useResource<T>(
  key: string,
  read: (key: string, signal: AbortSignal) => Promise<T>
) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    attempt: number;
    value?: T;
    error?: boolean;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    read(key, controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setResult({ key, attempt, value });
      },
      () => {
        if (!controller.signal.aborted)
          setResult({ key, attempt, error: true });
      }
    );
    return () => controller.abort();
  }, [key, read, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return {
    value:
      result?.key === key && result.attempt === attempt
        ? result.value
        : undefined,
    error: result?.key === key && result.attempt === attempt && result.error,
    retry,
  };
}

async function readManifest(path: string, signal: AbortSignal) {
  const raw = await fetchData(path, signal);
  if (
    !raw ||
    typeof raw !== 'object' ||
    !('revision' in raw) ||
    typeof raw.revision !== 'string' ||
    !/^[a-f0-9]{64}$/.test(raw.revision) ||
    !('checked_at' in raw) ||
    typeof raw.checked_at !== 'string' ||
    !Number.isFinite(Date.parse(raw.checked_at)) ||
    !('changed_at' in raw) ||
    typeof raw.changed_at !== 'string' ||
    !Number.isFinite(Date.parse(raw.changed_at)) ||
    !('activities' in raw)
  )
    throw new Error('Invalid activity manifest');
  return {
    snapshot: buildActivitySnapshot(parseActivities(raw.activities)),
    revision: raw.revision,
    checkedAt: raw.checked_at,
    changedAt: raw.changed_at,
  };
}

async function readRoutes(key: string, signal: AbortSignal) {
  const [revision, ...shards] = key.split('/');
  const maps = await Promise.all(
    shards.map(async (shard) =>
      parseActivityRoutes(
        await fetchData('routes/' + revision + '/' + shard + '.json', signal)
      )
    )
  );
  return Object.assign({}, ...maps) as Readonly<Record<string, string>>;
}

export function useRoutes(revision: string, shards: string[]) {
  return useResource(
    [revision, ...new Set(shards.filter(Boolean))].join('/'),
    readRoutes
  );
}

export default function useActivities() {
  return useResource('activities.json', readManifest);
}
