export type Coordinate = [number, number];

export interface Activity {
  run_id: number;
  name: string;
  distance: number;
  moving_time: string;
  elapsed_time?: string | null;
  start_time_utc_ms?: number;
  workout_type: number | null;
  start_date_local: string;
  /**
   * Timestamp derived from local wall-clock time.
   * Used for stable sorting/grouping only; not a real UTC instant.
   */
  start_time_local_ms: number;
  month_key: string;
  year_key: string;
  location_country?: string | null;
  summary_polyline?: string | null;
  weather_temperature?: number | null;
  average_heartrate?: number | null;
  elevation_gain: number | null;
  average_speed: number;
}

export interface IViewState {
  longitude?: number;
  latitude?: number;
  zoom?: number;
}
