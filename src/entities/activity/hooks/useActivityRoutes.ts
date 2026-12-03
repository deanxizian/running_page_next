import { useCallback, useEffect, useState } from 'react';
import { parseActivityRoutes } from '../data/activityRoutes';
import {
  fetchActivityData,
  MissingActivityData,
} from '../data/publicActivityData';

function useResource<T>(
  key: string,
  read: (key: string, signal: AbortSignal) => Promise<T>
) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    attempt: number;
    value?: T;
    error?: 'missing' | 'unavailable';
  }>();
  useEffect(() => {
    const controller = new AbortController();
    read(key, controller.signal).then(
      (value) => {
        if (!controller.signal.aborted) setResult({ key, attempt, value });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setResult({
            key,
            attempt,
            error:
              error instanceof MissingActivityData ? 'missing' : 'unavailable',
          });
      }
    );
    return () => controller.abort();
  }, [key, read, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return {
    value: result?.key === key ? result.value : undefined,
    error:
      result?.key === key && result.attempt === attempt
        ? result.error
        : undefined,
    retry,
  };
}

async function readRoutes(key: string, signal: AbortSignal) {
  const [revision, ...shards] = key.split('/');
  const maps = await Promise.all(
    shards.map(async (shard) =>
      parseActivityRoutes(
        await fetchActivityData(
          'routes/' + revision + '/' + shard + '.json',
          signal
        )
      )
    )
  );
  return Object.assign({}, ...maps) as Readonly<Record<string, string>>;
}

export function useActivityRoutes(
  revision: string,
  shards: string[],
  refreshManifest: () => void
) {
  const { value, error, retry } = useResource(
    [revision, ...new Set(shards.filter(Boolean))].join('/'),
    readRoutes
  );
  const retryRoutes = () => {
    if (error === 'missing') refreshManifest();
    retry();
  };
  return { value, error, retry: retryRoutes };
}
