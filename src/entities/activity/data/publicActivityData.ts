import { buildActivitySnapshot } from './buildActivitySnapshot';
import { parseActivities } from './parseActivities';

export class MissingActivityData extends Error {}

export async function fetchActivityData(
  path: string,
  signal: AbortSignal
): Promise<unknown> {
  const response = await fetch(import.meta.env.BASE_URL + 'data/' + path, {
    signal,
    cache: 'no-store',
  });
  if (response.status === 404 || response.status === 410)
    throw new MissingActivityData(path);
  if (!response.ok) throw new Error('Activity data unavailable');
  return response.json();
}

export async function readActivityManifest(signal: AbortSignal) {
  const raw = await fetchActivityData('activities.json', signal);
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
  };
}
