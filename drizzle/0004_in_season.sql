-- Seasonal availability: true when the night's month falls within the
-- property's season. NULL months mean open all year; start > end wraps the
-- new year (e.g. Nov → Mar). TS twin: src/lib/listing/season.ts.
CREATE OR REPLACE FUNCTION gerstay_in_season(night date, start_month smallint, end_month smallint)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN start_month IS NULL OR end_month IS NULL THEN true
    WHEN start_month <= end_month THEN extract(month FROM night)::int BETWEEN start_month AND end_month
    ELSE extract(month FROM night)::int >= start_month OR extract(month FROM night)::int <= end_month
  END
$$;
