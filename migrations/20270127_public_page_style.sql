-- ============================================================================
-- 20270127 — organizations.public_page_style: how the customer's pages look
-- ============================================================================
-- The hosted order form (/order) is opened from the company's own website.
-- It should look like that website — its header colours, its menu, its
-- footer — so a customer who presses "book" never feels sent somewhere else.
-- None of that is this application's to hard-code: it is each company's own
-- look, kept on its organization row and edited in Settings → Company.
--
-- One JSONB value, shaped and checked by lib/public-page-style.ts (colours,
-- header logo, menu links, contact and privacy links, footer lines). NULL =
-- the neutral default. The company's name, logo, tagline, phone, website and
-- offices are NOT repeated here: the page reads them from the columns it
-- already has.
--
-- Additive and idempotent. The app tolerates the column being absent (the
-- profile API falls back without it), so it may be deployed before this runs.
-- ============================================================================

ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS public_page_style jsonb;

COMMENT ON COLUMN public.organizations.public_page_style IS
  'Look of the public order page (colours, menu, footer lines) — lib/public-page-style.ts. NULL = neutral default.';
