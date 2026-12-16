-- Timber Stack (3D Multiplayer Jenga) — Supabase Postgres + Realtime Schema
-- Run this entire script in your Supabase Dashboard -> SQL Editor -> New Query.

CREATE TABLE IF NOT EXISTS public.jenga_rooms (
  room_id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'WAITING',
  state JSONB NOT NULL,
  writer_client_version TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.jenga_rooms
  ADD COLUMN IF NOT EXISTS writer_client_version TEXT;

-- Server-side minimum required client version config (read-only for guests; update via SQL Editor)
CREATE TABLE IF NOT EXISTS public.jenga_app_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  min_client_version TEXT NOT NULL DEFAULT '1.0.50',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.jenga_app_config (id, min_client_version)
VALUES (1, '1.0.50')
ON CONFLICT (id) DO UPDATE
  SET min_client_version = EXCLUDED.min_client_version,
      updated_at = now();

ALTER TABLE public.jenga_app_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow guest read jenga_app_config" ON public.jenga_app_config;
CREATE POLICY "Allow guest read jenga_app_config"
  ON public.jenga_app_config
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Semver comparison helper (defined before RLS policies & triggers)
CREATE OR REPLACE FUNCTION public.compare_semver(ver_a TEXT, ver_b TEXT)
RETURNS INTEGER
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  clean_a TEXT := regexp_replace(COALESCE(ver_a, ''), '^[vV]', '');
  clean_b TEXT := regexp_replace(COALESCE(ver_b, ''), '^[vV]', '');
  parts_a TEXT[];
  parts_b TEXT[];
  max_len INTEGER;
  i INTEGER;
  num_a INTEGER;
  num_b INTEGER;
BEGIN
  IF clean_a = '' AND clean_b = '' THEN RETURN 0; END IF;
  IF clean_a = '' THEN RETURN -1; END IF;
  IF clean_b = '' THEN RETURN 1; END IF;

  parts_a := string_to_array(split_part(clean_a, '-', 1), '.');
  parts_b := string_to_array(split_part(clean_b, '-', 1), '.');
  max_len := GREATEST(COALESCE(array_length(parts_a, 1), 0), COALESCE(array_length(parts_b, 1), 0), 3);

  FOR i IN 1..max_len LOOP
    num_a := COALESCE(NULLIF(regexp_replace(COALESCE(parts_a[i], '0'), '[^0-9]', '', 'g'), '')::INTEGER, 0);
    num_b := COALESCE(NULLIF(regexp_replace(COALESCE(parts_b[i], '0'), '[^0-9]', '', 'g'), '')::INTEGER, 0);
    IF num_a > num_b THEN RETURN 1; END IF;
    IF num_a < num_b THEN RETURN -1; END IF;
  END LOOP;

  RETURN 0;
END;
$$;

-- RLS guard for SELECT: blocks outdated clients sending default supabase-js or older timberstack-jenga X-Client-Info headers
CREATE OR REPLACE FUNCTION public.require_valid_client_version_header()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
AS $$
DECLARE
  req_method TEXT := COALESCE(current_setting('request.method', true), '');
  headers_raw TEXT;
  headers_json JSONB;
  client_info TEXT;
  client_ver TEXT;
  min_ver TEXT;
BEGIN
  -- Allow internal Postgres, SQL Editor, and Realtime postgres_changes evaluation (no HTTP request.method)
  IF req_method = '' THEN
    RETURN TRUE;
  END IF;

  headers_raw := NULLIF(current_setting('request.headers', true), '');
  headers_json := COALESCE(headers_raw, '{}')::jsonb;
  client_info := COALESCE(
    headers_json ->> 'x-client-info',
    headers_json ->> 'X-Client-Info',
    ''
  );

  -- If a proxy stripped X-Client-Info completely, allow SELECT (writes are still strictly enforced by sync_jenga_room_timers)
  IF client_info = '' THEN
    RETURN TRUE;
  END IF;

  client_ver := substring(client_info FROM 'timberstack-jenga/([0-9]+[.][0-9]+[.][0-9]+)');

  SELECT min_client_version INTO min_ver
  FROM public.jenga_app_config
  WHERE id = 1;
  min_ver := COALESCE(min_ver, '1.0.50');

  IF client_ver IS NULL OR public.compare_semver(client_ver, min_ver) < 0 THEN
    RAISE EXCEPTION 'CLIENT_UPDATE_REQUIRED: Your client version (%) is outdated. Please update to v% or newer to play online.',
      COALESCE(client_ver, 'outdated'), min_ver
      USING ERRCODE = 'P0001';
  END IF;

  RETURN TRUE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.require_valid_client_version_header() TO anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_jenga_rooms_updated_at
  ON public.jenga_rooms (updated_at DESC);

ALTER TABLE public.jenga_rooms ENABLE ROW LEVEL SECURITY;

-- Guest-friendly policies with server-side minimum version enforcement
DROP POLICY IF EXISTS "Allow guest read jenga_rooms" ON public.jenga_rooms;
CREATE POLICY "Allow guest read jenga_rooms"
  ON public.jenga_rooms
  FOR SELECT
  TO anon, authenticated
  USING (public.require_valid_client_version_header());

DROP POLICY IF EXISTS "Allow guest insert jenga_rooms" ON public.jenga_rooms;
CREATE POLICY "Allow guest insert jenga_rooms"
  ON public.jenga_rooms
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow guest update jenga_rooms" ON public.jenga_rooms;
CREATE POLICY "Allow guest update jenga_rooms"
  ON public.jenga_rooms
  FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow guest delete jenga_rooms" ON public.jenga_rooms;
CREATE POLICY "Allow guest delete jenga_rooms"
  ON public.jenga_rooms
  FOR DELETE
  TO anon, authenticated
  USING (public.require_valid_client_version_header());

-- Enable Realtime Postgres Changes for jenga_rooms safely (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'jenga_rooms'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.jenga_rooms;
  END IF;
END $$;

-- Helper function to prune stale rooms older than 24 hours
CREATE OR REPLACE FUNCTION public.cleanup_stale_jenga_rooms()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM public.jenga_rooms
  WHERE updated_at < now() - INTERVAL '24 hours';
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

-- ============================================================================
-- Server-Side Clock & Authoritative Timer Trigger (Windows + macOS Sync)
-- ============================================================================

-- 1. RPC to fetch exact Supabase Postgres server epoch time in milliseconds
CREATE OR REPLACE FUNCTION public.get_server_time_ms()
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::BIGINT;
$$;

GRANT EXECUTE ON FUNCTION public.get_server_time_ms() TO anon, authenticated;

-- 1b. Client version check RPC
CREATE OR REPLACE FUNCTION public.check_client_version(client_ver TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
AS $$
DECLARE
  min_ver TEXT;
  is_allowed BOOLEAN;
BEGIN
  SELECT min_client_version INTO min_ver
  FROM public.jenga_app_config
  WHERE id = 1;
  min_ver := COALESCE(min_ver, '1.0.50');

  is_allowed := (client_ver IS NOT NULL AND public.compare_semver(client_ver, min_ver) >= 0);

  RETURN jsonb_build_object(
    'allowed', is_allowed,
    'minClientVersion', min_ver,
    'clientVersion', COALESCE(client_ver, '')
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_client_version(TEXT) TO anon, authenticated;

-- 2. Trigger function that enforces minimum client version & stamps authoritative server timestamps
CREATE OR REPLACE FUNCTION public.sync_jenga_room_timers()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  server_ms BIGINT := (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::BIGINT;
  new_status TEXT := COALESCE(NEW.state->>'status', NEW.status, 'WAITING');
  old_status TEXT := CASE WHEN TG_OP = 'UPDATE' THEN COALESCE(OLD.state->>'status', OLD.status, '') ELSE '' END;
  min_ver TEXT;
  player_elem JSONB;
  player_ver TEXT;
BEGIN
  -- Server-side client version enforcement (blocks outdated clients from creating/joining/updating rooms)
  SELECT min_client_version INTO min_ver
  FROM public.jenga_app_config
  WHERE id = 1;
  min_ver := COALESCE(min_ver, '1.0.50');

  IF NEW.writer_client_version IS NULL
     OR public.compare_semver(NEW.writer_client_version, min_ver) < 0
  THEN
    RAISE EXCEPTION 'CLIENT_UPDATE_REQUIRED: Your client version (%) is outdated. Please update to v% or newer to play online.',
      COALESCE(NEW.writer_client_version, 'outdated'), min_ver
      USING ERRCODE = 'P0001';
  END IF;

  IF jsonb_typeof(NEW.state->'players') = 'array' THEN
    FOR player_elem IN SELECT value FROM jsonb_array_elements(NEW.state->'players')
    LOOP
      player_ver := player_elem->>'clientVersion';
      IF player_ver IS NULL OR public.compare_semver(player_ver, min_ver) < 0 THEN
        RAISE EXCEPTION 'CLIENT_UPDATE_REQUIRED: Outdated client detected (%). Minimum required version is v%.',
          COALESCE(player_ver, 'outdated'), min_ver
          USING ERRCODE = 'P0001';
      END IF;
    END LOOP;
  END IF;

  -- Auto-prune abandoned rooms older than 2 hours whenever a new room is created
  IF TG_OP = 'INSERT' THEN
    DELETE FROM public.jenga_rooms
    WHERE updated_at < clock_timestamp() - INTERVAL '2 hours'
      AND room_id <> NEW.room_id;
  END IF;

  NEW.updated_at := clock_timestamp();
  NEW.status := new_status;

  -- Always stamp the authoritative Postgres server time, canonical durations (Group Effort = 60s, Speedrun Wager = 6s, This ain't mine = 7s, Shot Clock = 22.5s), and power-up toggle default
  NEW.state := jsonb_set(NEW.state, '{serverTimestampMs}', to_jsonb(server_ms), true);
  NEW.state := jsonb_set(
    NEW.state,
    '{turnDurationMs}',
    to_jsonb(
      CASE
        WHEN COALESCE(NEW.state->>'presetMode', '') = 'GROUP_EFFORT'
        THEN 60000
        WHEN jsonb_typeof(NEW.state->'thisAintMine') = 'object'
             AND COALESCE((NEW.state->>'powerUpsEnabled')::boolean, true) = true
        THEN 7000
        WHEN COALESCE((NEW.state->>'activeTurnSpeedrunWager')::boolean, false) = true
             AND COALESCE((NEW.state->>'powerUpsEnabled')::boolean, true) = true
        THEN 6000
        WHEN COALESCE((NEW.state->>'activeTurnShotClock')::boolean, false) = true
             AND COALESCE((NEW.state->>'powerUpsEnabled')::boolean, true) = true
        THEN 22500
        ELSE 45000
      END
    ),
    true
  );
  NEW.state := jsonb_set(NEW.state, '{settlingDurationMs}', to_jsonb(3000), true);
  IF (NEW.state->'powerUpsEnabled') IS NULL OR jsonb_typeof(NEW.state->'powerUpsEnabled') <> 'boolean' THEN
    NEW.state := jsonb_set(NEW.state, '{powerUpsEnabled}', 'true'::jsonb, true);
  END IF;

  -- Authoritative 3.0s SETTLING timer start (allows pausing to null if a block moves again, and stamps a fresh start on resume)
  IF new_status = 'SETTLING' THEN
    IF (NEW.state->'settlingStartedAt') IS NULL OR jsonb_typeof(NEW.state->'settlingStartedAt') = 'null' THEN
      NEW.state := jsonb_set(NEW.state, '{settlingStartedAt}', 'null'::jsonb, true);
    ELSIF TG_OP = 'INSERT'
       OR old_status IS DISTINCT FROM 'SETTLING'
       OR (OLD.state->'settlingStartedAt') IS NULL
       OR jsonb_typeof(OLD.state->'settlingStartedAt') = 'null'
    THEN
      NEW.state := jsonb_set(NEW.state, '{settlingStartedAt}', to_jsonb(server_ms), true);
    ELSE
      NEW.state := jsonb_set(NEW.state, '{settlingStartedAt}', OLD.state->'settlingStartedAt', true);
    END IF;
  ELSE
    NEW.state := jsonb_set(NEW.state, '{settlingStartedAt}', 'null'::jsonb, true);
  END IF;

  -- Authoritative PLAYING turn timer start: ONLY resets on a fresh turn / elimination restore / Speedrun Wager activation.
  -- NEVER resets when pulling a block, using an ability, Return Receipt, or mid-round Group Effort updates.
  IF new_status = 'PLAYING' THEN
    IF TG_OP = 'INSERT'
       OR old_status IS DISTINCT FROM 'PLAYING'
       OR (NEW.state->>'currentTurnIndex') IS DISTINCT FROM (OLD.state->>'currentTurnIndex')
       OR (
         COALESCE(NEW.state->>'lastEliminatedPlayerId', '') <> ''
         AND COALESCE(NEW.state->>'lastEliminatedPlayerId', '') <> 'null'
         AND (NEW.state->>'towerRestoreVersion') IS DISTINCT FROM (OLD.state->>'towerRestoreVersion')
       )
       OR (
         COALESCE((NEW.state->>'activeTurnSpeedrunWager')::boolean, false) = true
         AND COALESCE((OLD.state->>'activeTurnSpeedrunWager')::boolean, false) = false
       )
       OR (
         jsonb_typeof(NEW.state->'standoff') = 'object'
       )
       OR (
         TG_OP = 'UPDATE'
         AND jsonb_typeof(OLD.state->'standoff') = 'object'
         AND (NEW.state->'standoff' IS NULL OR jsonb_typeof(NEW.state->'standoff') = 'null')
       )
       OR (
         jsonb_typeof(NEW.state->'gunJengaReward') = 'object'
       )
       OR (
         TG_OP = 'UPDATE'
         AND jsonb_typeof(OLD.state->'gunJengaReward') = 'object'
         AND (NEW.state->'gunJengaReward' IS NULL OR jsonb_typeof(NEW.state->'gunJengaReward') = 'null')
       )
    THEN
      IF COALESCE(NEW.state->>'presetMode', '') = 'GROUP_EFFORT'
         AND jsonb_typeof(NEW.state->'groupEffort') = 'object'
         AND (NEW.state->'groupEffort'->>'wheelSpinStartedAt') IS NOT NULL
         AND (NEW.state->'groupEffort'->>'wheelSpinStartedAt') <> 'null'
      THEN
        NEW.state := jsonb_set(
          NEW.state,
          '{turnStartedAt}',
          to_jsonb(server_ms + COALESCE((NEW.state->'groupEffort'->>'wheelSpinDurationMs')::BIGINT, 3800)),
          true
        );
      ELSE
        NEW.state := jsonb_set(NEW.state, '{turnStartedAt}', to_jsonb(server_ms), true);
      END IF;
    ELSIF TG_OP = 'UPDATE' AND (OLD.state->'turnStartedAt') IS NOT NULL THEN
      NEW.state := jsonb_set(NEW.state, '{turnStartedAt}', OLD.state->'turnStartedAt', true);
    END IF;
  END IF;

  -- Authoritative elimination timestamp for synchronized banner & audio (never re-stamp on grabs/placements)
  IF (NEW.state->>'lastEliminatedPlayerId') IS NOT NULL
     AND (NEW.state->>'lastEliminatedPlayerId') <> 'null'
     AND (
       TG_OP = 'INSERT'
       OR (CASE WHEN TG_OP = 'UPDATE' THEN NEW.state->>'towerRestoreVersion' ELSE NULL END)
          IS DISTINCT FROM (CASE WHEN TG_OP = 'UPDATE' THEN OLD.state->>'towerRestoreVersion' ELSE NULL END)
       OR (
         old_status IS DISTINCT FROM 'GAME_OVER'
         AND new_status = 'GAME_OVER'
       )
     )
  THEN
    NEW.state := jsonb_set(NEW.state, '{lastEliminatedAt}', to_jsonb(server_ms), true);
  END IF;

  -- Authoritative 10s Burning Hand / Hot Tower countdown timer start (NEVER resets when another ability is used)
  IF COALESCE((NEW.state->>'powerUpsEnabled')::boolean, true) = false
     AND COALESCE(NEW.state->>'presetMode', '') <> 'HOT_TOWER'
  THEN
    NEW.state := jsonb_set(NEW.state, '{burningBlock}', 'null'::jsonb, true);
  ELSIF jsonb_typeof(NEW.state->'burningBlock') = 'object' THEN
    IF TG_OP = 'INSERT'
       OR (CASE WHEN TG_OP = 'UPDATE' THEN jsonb_typeof(OLD.state->'burningBlock') ELSE NULL END) IS DISTINCT FROM 'object'
       OR (NEW.state->'burningBlock'->>'blockId') IS DISTINCT FROM (CASE WHEN TG_OP = 'UPDATE' THEN OLD.state->'burningBlock'->>'blockId' ELSE NULL END)
    THEN
      NEW.state := jsonb_set(NEW.state, '{burningBlock,startedAt}', to_jsonb(server_ms), true);
    ELSIF TG_OP = 'UPDATE' AND (OLD.state->'burningBlock'->'startedAt') IS NOT NULL THEN
      NEW.state := jsonb_set(NEW.state, '{burningBlock,startedAt}', OLD.state->'burningBlock'->'startedAt', true);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_jenga_room_timers ON public.jenga_rooms;
CREATE TRIGGER trg_sync_jenga_room_timers
  BEFORE INSERT OR UPDATE ON public.jenga_rooms
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_jenga_room_timers();

-- Clean up any leftover abandoned rooms older than 1 hour immediately
DELETE FROM public.jenga_rooms
WHERE updated_at < now() - INTERVAL '1 hour';

-- ============================================================================
-- Persistent Global AI Move & Match Telemetry (Update-to-Update Bot Training)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.jenga_ai_telemetry (
  id BIGSERIAL PRIMARY KEY,
  client_version TEXT NOT NULL,
  difficulty TEXT NOT NULL DEFAULT 'NORMAL',
  preset_mode TEXT NOT NULL DEFAULT 'STANDARD',
  rules_mode TEXT NOT NULL DEFAULT 'CLASSIC',
  bot_won BOOLEAN NOT NULL DEFAULT false,
  total_moves INTEGER NOT NULL DEFAULT 0,
  peak_layers INTEGER NOT NULL DEFAULT 18,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_jenga_ai_telemetry_created_at
  ON public.jenga_ai_telemetry (created_at DESC);

ALTER TABLE public.jenga_ai_telemetry
  ADD COLUMN IF NOT EXISTS match_source TEXT
    GENERATED ALWAYS AS (COALESCE(payload->>'source', 'BOT_MATCH')) STORED,
  ADD COLUMN IF NOT EXISTS ai_model_generation INTEGER
    GENERATED ALWAYS AS (
      CASE WHEN (payload->>'modelGeneration') ~ '^[0-9]+$'
           THEN (payload->>'modelGeneration')::INTEGER
           ELSE NULL END
    ) STORED,
  ADD COLUMN IF NOT EXISTS ai_model_id TEXT
    GENERATED ALWAYS AS (NULLIF(payload->>'modelId', '')) STORED,
  ADD COLUMN IF NOT EXISTS ai_model_label TEXT
    GENERATED ALWAYS AS (NULLIF(payload->>'modelLabel', '')) STORED,
  ADD COLUMN IF NOT EXISTS ability_count INTEGER
    GENERATED ALWAYS AS (
      CASE WHEN jsonb_typeof(payload->'abilities') = 'array'
           THEN jsonb_array_length(payload->'abilities')
           ELSE 0 END
    ) STORED,
  ADD COLUMN IF NOT EXISTS standoff_count INTEGER
    GENERATED ALWAYS AS (
      CASE WHEN jsonb_typeof(payload->'standoffs') = 'array'
           THEN jsonb_array_length(payload->'standoffs')
           ELSE 0 END
    ) STORED;

CREATE INDEX IF NOT EXISTS idx_jenga_ai_telemetry_model
  ON public.jenga_ai_telemetry (ai_model_generation, ai_model_label);

ALTER TABLE public.jenga_ai_telemetry ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow guest insert jenga_ai_telemetry" ON public.jenga_ai_telemetry;
CREATE POLICY "Allow guest insert jenga_ai_telemetry"
  ON public.jenga_ai_telemetry
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow guest read jenga_ai_telemetry" ON public.jenga_ai_telemetry;
CREATE POLICY "Allow guest read jenga_ai_telemetry"
  ON public.jenga_ai_telemetry
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- ============================================================================
-- Live Over-The-Air (OTA) AI Model Registry & Rollback Distribution
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.jenga_ai_models (
  id BIGSERIAL PRIMARY KEY,
  generation INTEGER NOT NULL,
  label TEXT NOT NULL,
  client_version TEXT NOT NULL DEFAULT '1.0.57',
  evaluated_matches INTEGER NOT NULL DEFAULT 0,
  evaluated_moves INTEGER NOT NULL DEFAULT 0,
  evaluated_standoffs INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  weights JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_jenga_ai_models_active
  ON public.jenga_ai_models (is_active, created_at DESC);

ALTER TABLE public.jenga_ai_models ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow guest read jenga_ai_models" ON public.jenga_ai_models;
CREATE POLICY "Allow guest read jenga_ai_models"
  ON public.jenga_ai_models
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Allow guest insert jenga_ai_models" ON public.jenga_ai_models;
CREATE POLICY "Allow guest insert jenga_ai_models"
  ON public.jenga_ai_models
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow guest update jenga_ai_models" ON public.jenga_ai_models;
CREATE POLICY "Allow guest update jenga_ai_models"
  ON public.jenga_ai_models
  FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Atomic RPC to switch the live global AI model (upgrade OR rollback) in one transaction
CREATE OR REPLACE FUNCTION public.set_active_jenga_ai_model(target_model_id BIGINT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE public.jenga_ai_models
  SET is_active = false
  WHERE is_active = true;

  UPDATE public.jenga_ai_models
  SET is_active = true
  WHERE id = target_model_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_active_jenga_ai_model(BIGINT) TO anon, authenticated;
