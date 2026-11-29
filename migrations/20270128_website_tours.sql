-- ============================================================================
-- 20270128 — website_tours: the company website's tours, as last read
-- ============================================================================
-- The website is where a tour's day-by-day programme is written (operator,
-- 2026-11-29). A daily round reads every tour page, one at a time, and keeps
-- here what each page said (lib/website/tour-itinerary.ts) so a change shows
-- as a before → after for staff. Phase 1 of the itinerary reader is WATCH
-- ONLY: nothing here is written into a programme (tour_templates).
--
-- One row per tour CODE per company. The website's page number can change
-- when tours are re-registered (Rush, 2026-11-06), so the code is the key and
-- the page id is refreshed on each read.
--
--   content / content_hash      the page as last read well (days, hotels,
--                               notes); the hash is what decides "changed" —
--                               the page's own 最終更新 date is not reliable
--   previous_content            what it said before the last change
--   change_seen                 staff have looked at the last change
--   read_error / read_failed_at a page that could not be read keeps its last
--                               good content; the error says why
--   listed                      on the website's tour list at the last round
--   template_id                 the programme this tour feeds (phase 2)
--
-- Additive and idempotent. Service role only (the app's server routes).
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.website_tours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  tour_code text NOT NULL CHECK (btrim(tour_code) <> ''),
  page_id text,
  page_url text,
  title text,
  withdrawn boolean NOT NULL DEFAULT false,
  listed boolean NOT NULL DEFAULT true,
  content jsonb,
  content_hash text,
  previous_content jsonb,
  changed_at timestamptz,
  change_seen boolean NOT NULL DEFAULT true,
  problems jsonb NOT NULL DEFAULT '[]'::jsonb,
  read_error text,
  read_failed_at timestamptz,
  template_id uuid REFERENCES public.tour_templates(id) ON DELETE SET NULL,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT website_tours_org_code_key UNIQUE (org_id, tour_code)
);

CREATE INDEX IF NOT EXISTS website_tours_org_idx ON public.website_tours (org_id);

COMMENT ON TABLE public.website_tours IS
  'The company website''s tours as last read by the daily round (lib/website/tour-itinerary.ts). Watch only in phase 1. 20270128.';

ALTER TABLE public.website_tours ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.website_tours FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.website_tours TO service_role;

COMMIT;

-- Verify after applying:
--   SELECT count(*) FROM website_tours;  -- 0 until the first round runs
