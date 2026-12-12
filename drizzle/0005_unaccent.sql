-- Accent-insensitive text search ("Khovsgol" finds "Khövsgöl").
CREATE EXTENSION IF NOT EXISTS unaccent;
--> statement-breakpoint
-- unaccent() is STABLE because its dictionary can change; this wrapper pins
-- the dictionary so it can be used in expressions and indexes.
CREATE OR REPLACE FUNCTION gerstay_fold(input text)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
  SELECT lower(public.unaccent('public.unaccent'::regdictionary, input))
$$;
