import type { Activity } from './types';

const REQUIRED_ACTIVITY_FIELDS = [
  'run_id',
  'name',
  'distance',
  'moving_time',
  'workout_type',
  'start_date_local',
  'start_time_local_ms',
  'month_key',
  'year_key',
  'average_speed',
] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isString = (value: unknown) => typeof value === 'string';

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isNullableNumber = (value: unknown) => value === null || isNumber(value);

const isOptionalNullableNumber = (value: unknown) =>
  value === undefined || isNullableNumber(value);

const duration =
  /^(?:(?:[1-9]\d*) days?, )?(?:[01]?\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?$/;
const allowedFields = new Set<string>([
  ...REQUIRED_ACTIVITY_FIELDS,
  'start_time_utc_ms',
  'elapsed_time',
  'location_country',
  'average_heartrate',
  'weather_temperature',
  'elevation_gain',
]);
const isNullableInteger = (value: unknown) =>
  value === null || (isNumber(value) && Number.isInteger(value));

const isNullableString = (value: unknown) =>
  value === null || value === undefined || isString(value);

const localStartFieldsFor = (value: string) => {
  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/
  );

  if (!match) {
    return null;
  }

  const [, yearText, monthText, dayText, hourText, minuteText, secondText] =
    match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    date.getUTCHours() !== hour ||
    date.getUTCMinutes() !== minute ||
    date.getUTCSeconds() !== second
  ) {
    return null;
  }

  return {
    start_time_local_ms: date.getTime(),
    month_key: `${yearText}-${monthText}`,
    year_key: yearText,
  };
};

const hasConsistentLocalStartFields = (value: Record<string, unknown>) => {
  if (!isString(value.start_date_local)) {
    return false;
  }

  const expected = localStartFieldsFor(value.start_date_local);
  return (
    expected !== null &&
    value.start_time_local_ms === expected.start_time_local_ms &&
    value.month_key === expected.month_key &&
    value.year_key === expected.year_key
  );
};

const isActivity = (value: unknown): value is Activity => {
  if (!isRecord(value)) {
    return false;
  }

  return (
    REQUIRED_ACTIVITY_FIELDS.every((field) => field in value) &&
    Object.keys(value).every((field) => allowedFields.has(field)) &&
    isNumber(value.run_id) &&
    Number.isSafeInteger(value.run_id) &&
    value.run_id > 0 &&
    isString(value.name) &&
    isNumber(value.distance) &&
    value.distance >= 0 &&
    isString(value.moving_time) &&
    duration.test(value.moving_time) &&
    (value.elapsed_time == null ||
      (isString(value.elapsed_time) && duration.test(value.elapsed_time))) &&
    (value.start_time_utc_ms === undefined ||
      Number.isSafeInteger(value.start_time_utc_ms)) &&
    isNullableInteger(value.workout_type) &&
    isString(value.start_date_local) &&
    isNumber(value.start_time_local_ms) &&
    isString(value.month_key) &&
    isString(value.year_key) &&
    hasConsistentLocalStartFields(value) &&
    isNullableString(value.location_country) &&
    isOptionalNullableNumber(value.weather_temperature) &&
    isNullableNumber(value.average_heartrate) &&
    isNullableNumber(value.elevation_gain) &&
    (value.elevation_gain == null || Number(value.elevation_gain) >= 0) &&
    (value.average_heartrate == null || Number(value.average_heartrate) >= 0) &&
    isNumber(value.average_speed) &&
    value.average_speed >= 0
  );
};

export { isActivity, localStartFieldsFor };
