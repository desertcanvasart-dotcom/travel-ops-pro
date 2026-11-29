-- ============================================================================
-- 20270129 — connecting an AI assistant (MCP) to the system, by OAuth
-- ============================================================================
-- A company's owner asked (2026-11-29) to connect his own Claude to the system
-- as a "custom connector": an MCP server at /api/mcp, signed into with the
-- person's own login (OAuth 2.1 + PKCE), READ ONLY to begin with, every call
-- logged (activity_log). lib/mcp/*.
--
--   mcp_oauth_clients      apps that registered themselves (RFC 7591) — e.g.
--                          Claude's connector; only their exact redirect URIs
--                          are ever redirected to
--   mcp_connections        one person's approval of one app, at one access
--                          level, in one company. Disconnecting it (Settings)
--                          ends every token it issued at once
--   mcp_oauth_codes        one-time sign-in codes, ten minutes, PKCE S256
--   mcp_oauth_tokens       access (1 hour) and refresh (30 days, rotated)
--                          tokens. ONLY a SHA-256 of each token is stored
--
-- Additive and idempotent. Service role only (server routes); nothing here is
-- readable from a browser.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.mcp_oauth_clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id text NOT NULL UNIQUE,
  client_name text,
  redirect_uris text[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.mcp_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_id text NOT NULL,
  client_name text,
  scope text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS mcp_connections_org_idx ON public.mcp_connections (org_id);

CREATE TABLE IF NOT EXISTS public.mcp_oauth_codes (
  code_hash text PRIMARY KEY,
  connection_id uuid NOT NULL REFERENCES public.mcp_connections(id) ON DELETE CASCADE,
  redirect_uri text NOT NULL,
  code_challenge text NOT NULL,
  resource text,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.mcp_oauth_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('access', 'refresh')),
  connection_id uuid NOT NULL REFERENCES public.mcp_connections(id) ON DELETE CASCADE,
  resource text,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mcp_oauth_tokens_connection_idx ON public.mcp_oauth_tokens (connection_id);

COMMENT ON TABLE public.mcp_connections IS
  'One person''s approval of one AI app (MCP connector) at one access level in one company. lib/mcp. 20270129.';

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['mcp_oauth_clients', 'mcp_connections', 'mcp_oauth_codes', 'mcp_oauth_tokens'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

COMMIT;

-- Verify after applying:
--   SELECT count(*) FROM mcp_connections;  -- 0 until someone connects
