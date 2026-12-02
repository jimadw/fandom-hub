-- =============================================================================
-- Fandom Hub — Supabase PostgreSQL Schema, RLS Policies, Triggers & RPCs
-- Run this complete script in Supabase Dashboard -> SQL Editor -> New Query.
-- =============================================================================

-- 1. Profiles table (1:1 with auth.users; password & email stay in auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  tickets integer NOT NULL DEFAULT 0 CHECK (tickets >= 0),
  unlocked_games text[] NOT NULL DEFAULT '{}'::text[],
  unlocked_themes text[] NOT NULL DEFAULT ARRAY['default']::text[],
  unlocked_icons text[] NOT NULL DEFAULT ARRAY['👾']::text[],
  active_theme text NOT NULL DEFAULT 'default',
  active_icon text NOT NULL DEFAULT '👾',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_username_format CHECK (username ~ '^[a-zA-Z0-9_]{3,20}$')
);

-- Enforce case-insensitive uniqueness on username while preserving original casing
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_uidx
  ON public.profiles (lower(username));

-- 2. Email Verification Helper
CREATE OR REPLACE FUNCTION public.is_email_verified()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = auth.uid()
      AND u.email_confirmed_at IS NOT NULL
  );
$$;

-- 3. Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. Auto-create profile row on auth.users signup (hardcodes role = 'user')
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_username text;
BEGIN
  v_username := btrim(COALESCE(NEW.raw_user_meta_data ->> 'username', ''));

  IF v_username !~ '^[a-zA-Z0-9_]{3,20}$' THEN
    RAISE EXCEPTION 'Invalid username format. Must match ^[a-zA-Z0-9_]{3,20}$';
  END IF;

  INSERT INTO public.profiles (
    id,
    username,
    role,
    tickets,
    unlocked_games,
    unlocked_themes,
    unlocked_icons,
    active_theme,
    active_icon
  )
  VALUES (
    NEW.id,
    v_username,
    'user',
    0,
    '{}'::text[],
    ARRAY['default']::text[],
    ARRAY['👾']::text[],
    'default',
    '👾'
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- 5. Tamper Protection Trigger:
--    - Strictly forbids role assignment/escalation from any API/JWT request.
--      Setting role = 'admin' is only possible manually in the Supabase Dashboard.
--    - Forbids direct client modification of tickets and unlock arrays outside
--      trusted server-side RPCs.
CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_jwt_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_is_api_caller boolean := (current_user IN ('anon', 'authenticated'))
                             OR (v_jwt_role IN ('anon', 'authenticated'));
  v_trusted_rpc boolean := (current_setting('app.trusted_rpc', true) = 'true');
BEGIN
  IF v_is_api_caller THEN
    IF (TG_OP = 'INSERT' AND NEW.role IS DISTINCT FROM 'user')
       OR (TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role) THEN
      RAISE EXCEPTION 'Forbidden: role can only be modified in the database dashboard.'
        USING ERRCODE = '42501';
    END IF;

    IF TG_OP = 'UPDATE' AND NOT v_trusted_rpc THEN
      IF NEW.id IS DISTINCT FROM OLD.id
         OR NEW.username IS DISTINCT FROM OLD.username
         OR NEW.created_at IS DISTINCT FROM OLD.created_at
         OR NEW.tickets IS DISTINCT FROM OLD.tickets
         OR NEW.unlocked_games IS DISTINCT FROM OLD.unlocked_games
         OR NEW.unlocked_themes IS DISTINCT FROM OLD.unlocked_themes
         OR NEW.unlocked_icons IS DISTINCT FROM OLD.unlocked_icons THEN
        RAISE EXCEPTION 'Forbidden: direct update to protected profile columns is not allowed.'
          USING ERRCODE = '42501';
      END IF;

      IF NEW.active_theme IS DISTINCT FROM OLD.active_theme
         AND NOT (NEW.active_theme = ANY(OLD.unlocked_themes)) THEN
        RAISE EXCEPTION 'Theme is not unlocked.' USING ERRCODE = '42501';
      END IF;

      IF NEW.active_icon IS DISTINCT FROM OLD.active_icon
         AND NOT (NEW.active_icon = ANY(OLD.unlocked_icons)) THEN
        RAISE EXCEPTION 'Avatar is not unlocked.' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_fields
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_fields();

-- 6. Row Level Security & Column-Level Grants
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.profiles FROM anon;
REVOKE INSERT, DELETE ON public.profiles FROM authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (active_theme, active_icon) ON public.profiles TO authenticated;

DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id AND public.is_email_verified());

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id AND public.is_email_verified())
  WITH CHECK (
    auth.uid() = id
    AND public.is_email_verified()
    AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
  );

-- 7. Username Availability Check RPC (for friendly duplicate errors before signUp)
CREATE OR REPLACE FUNCTION public.is_username_available(p_username text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean text := btrim(COALESCE(p_username, ''));
BEGIN
  IF v_clean !~ '^[a-zA-Z0-9_]{3,20}$' THEN
    RETURN false;
  END IF;

  RETURN NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE lower(username) = lower(v_clean)
  );
END;
$$;

-- 8. Secure Username-to-Email Login Resolver RPC
--    Never exposes profile rows or lists of emails publicly.
CREATE OR REPLACE FUNCTION public.get_login_email(p_username text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_clean text := btrim(COALESCE(p_username, ''));
  v_email text;
BEGIN
  IF v_clean !~ '^[a-zA-Z0-9_]{3,20}$' THEN
    RETURN NULL;
  END IF;

  SELECT u.email
  INTO v_email
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE lower(p.username) = lower(v_clean)
  LIMIT 1;

  RETURN v_email;
END;
$$;

REVOKE ALL ON FUNCTION public.is_username_available(text), public.get_login_email(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_username_available(text), public.get_login_email(text) TO anon, authenticated;

-- 9. Gameplay & Shop Atomic RPCs
CREATE OR REPLACE FUNCTION public.award_tickets(p_amount integer)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_email_verified() THEN
    RAISE EXCEPTION 'Unauthorized or unverified account.' USING ERRCODE = '42501';
  END IF;

  -- Max legitimate single-round reward across all games is 250 (VipBlurGame)
  IF p_amount IS NULL OR p_amount < 1 OR p_amount > 250 THEN
    RAISE EXCEPTION 'Invalid ticket reward amount.' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);

  UPDATE public.profiles
  SET tickets = tickets + p_amount
  WHERE id = auth.uid()
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$$;

CREATE OR REPLACE FUNCTION public.purchase_unlock(p_category text, p_item_id text)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles;
  v_cost integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_email_verified() THEN
    RAISE EXCEPTION 'Unauthorized or unverified account.' USING ERRCODE = '42501';
  END IF;

  v_cost := CASE
    WHEN p_category = 'game' AND p_item_id IN ('westeros-mapper', 'lotr-game', 'blur-reveal') THEN 500
    WHEN p_category = 'theme' AND p_item_id = 'default' THEN 0
    WHEN p_category = 'theme' AND p_item_id IN ('cyberpunk', 'matrix') THEN 300
    WHEN p_category = 'icon' AND p_item_id IN ('https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/25.png', 'pikachu') THEN 100
    WHEN p_category = 'icon' AND p_item_id IN ('https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/6.png', 'charizard') THEN 200
    WHEN p_category = 'icon' AND p_item_id IN ('https://cdn.myanimelist.net/images/characters/9/310307.jpg', 'luffy', '/avatars/goku.jpg', 'goku') THEN 300
    WHEN p_category = 'icon' AND p_item_id IN ('https://static.hbo.com/content/dam/hbodata/series/game-of-thrones/character/s5/john-snow-1920.jpg', 'jon', '/avatars/dany.jpg', 'dany') THEN 400
    WHEN p_category = 'icon' AND p_item_id IN ('https://upload.wikimedia.org/wikipedia/en/e/e9/Gandalf600ppx.jpg', 'gandalf', 'https://static.wikia.nocookie.net/lotr/images/b/b6/Aragorn_profile.jpg', 'aragorn') THEN 500
    ELSE NULL
  END;

  IF v_cost IS NULL THEN
    RAISE EXCEPTION 'Unknown catalogue item.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = auth.uid() FOR UPDATE;

  IF p_category = 'game' AND p_item_id = ANY(v_profile.unlocked_games) THEN
    RETURN v_profile;
  ELSIF p_category = 'theme' AND p_item_id = ANY(v_profile.unlocked_themes) THEN
    RETURN v_profile;
  ELSIF p_category = 'icon' AND p_item_id = ANY(v_profile.unlocked_icons) THEN
    RETURN v_profile;
  END IF;

  IF v_profile.tickets < v_cost THEN
    RAISE EXCEPTION 'Insufficient tickets.' USING ERRCODE = 'P0001';
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);

  UPDATE public.profiles
  SET
    tickets = tickets - v_cost,
    unlocked_games = CASE WHEN p_category = 'game' THEN array_append(unlocked_games, p_item_id) ELSE unlocked_games END,
    unlocked_themes = CASE WHEN p_category = 'theme' THEN array_append(unlocked_themes, p_item_id) ELSE unlocked_themes END,
    unlocked_icons = CASE WHEN p_category = 'icon' THEN array_append(unlocked_icons, p_item_id) ELSE unlocked_icons END
  WHERE id = auth.uid()
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$$;

CREATE OR REPLACE FUNCTION public.equip_item(p_category text, p_item_id text)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_email_verified() THEN
    RAISE EXCEPTION 'Unauthorized or unverified account.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = auth.uid() FOR UPDATE;

  IF p_category = 'theme' AND p_item_id = ANY(v_profile.unlocked_themes) THEN
    UPDATE public.profiles SET active_theme = p_item_id WHERE id = auth.uid() RETURNING * INTO v_profile;
    RETURN v_profile;
  ELSIF p_category = 'icon' AND p_item_id = ANY(v_profile.unlocked_icons) THEN
    UPDATE public.profiles SET active_icon = p_item_id WHERE id = auth.uid() RETURNING * INTO v_profile;
    RETURN v_profile;
  END IF;

  RAISE EXCEPTION 'Item is not unlocked.' USING ERRCODE = '42501';
END;
$$;

-- 10. Admin Debug Panel RPCs (strictly restricted to verified role = 'admin')
CREATE OR REPLACE FUNCTION public.assert_is_admin()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_email_verified() THEN
    RAISE EXCEPTION 'Forbidden: unauthenticated or unverified.' USING ERRCODE = '42501';
  END IF;

  SELECT role INTO v_role FROM public.profiles WHERE id = auth.uid();

  IF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Forbidden: admin role required.' USING ERRCODE = '42501';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_tickets(p_tickets integer)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles;
BEGIN
  PERFORM public.assert_is_admin();
  PERFORM set_config('app.trusted_rpc', 'true', true);

  UPDATE public.profiles
  SET tickets = GREATEST(0, COALESCE(p_tickets, 0))
  WHERE id = auth.uid()
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_adjust_tickets(p_delta integer)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles;
BEGIN
  PERFORM public.assert_is_admin();
  PERFORM set_config('app.trusted_rpc', 'true', true);

  UPDATE public.profiles
  SET tickets = GREATEST(0, tickets + COALESCE(p_delta, 0))
  WHERE id = auth.uid()
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_toggle_unlock(
  p_category text,
  p_item_id text,
  p_unlock boolean
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles;
  v_valid boolean;
BEGIN
  PERFORM public.assert_is_admin();

  v_valid := CASE
    WHEN p_category = 'game' THEN p_item_id IN ('westeros-mapper', 'lotr-game', 'blur-reveal')
    WHEN p_category = 'theme' THEN p_item_id IN ('default', 'cyberpunk', 'matrix')
    WHEN p_category = 'icon' THEN p_item_id IN (
      '👾',
      'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/25.png',
      'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/6.png',
      'https://cdn.myanimelist.net/images/characters/9/310307.jpg',
      '/avatars/goku.jpg',
      'https://static.hbo.com/content/dam/hbodata/series/game-of-thrones/character/s5/john-snow-1920.jpg',
      '/avatars/dany.jpg',
      'https://upload.wikimedia.org/wikipedia/en/e/e9/Gandalf600ppx.jpg',
      'https://static.wikia.nocookie.net/lotr/images/b/b6/Aragorn_profile.jpg',
      'pikachu', 'charizard', 'luffy', 'goku', 'jon', 'dany', 'gandalf', 'aragorn'
    )
    ELSE false
  END;

  IF NOT v_valid THEN
    RAISE EXCEPTION 'Invalid unlock target.' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);

  IF p_category = 'game' THEN
    UPDATE public.profiles
    SET unlocked_games = CASE
      WHEN p_unlock THEN CASE WHEN p_item_id = ANY(unlocked_games) THEN unlocked_games ELSE array_append(unlocked_games, p_item_id) END
      ELSE array_remove(unlocked_games, p_item_id)
    END
    WHERE id = auth.uid()
    RETURNING * INTO v_profile;

  ELSIF p_category = 'theme' THEN
    IF NOT p_unlock AND p_item_id = 'default' THEN
      SELECT * INTO v_profile FROM public.profiles WHERE id = auth.uid();
      RETURN v_profile;
    END IF;

    UPDATE public.profiles
    SET
      unlocked_themes = CASE
        WHEN p_unlock THEN CASE WHEN p_item_id = ANY(unlocked_themes) THEN unlocked_themes ELSE array_append(unlocked_themes, p_item_id) END
        ELSE array_remove(unlocked_themes, p_item_id)
      END,
      active_theme = CASE
        WHEN NOT p_unlock AND active_theme = p_item_id THEN 'default'
        ELSE active_theme
      END
    WHERE id = auth.uid()
    RETURNING * INTO v_profile;

  ELSIF p_category = 'icon' THEN
    IF NOT p_unlock AND p_item_id = '👾' THEN
      SELECT * INTO v_profile FROM public.profiles WHERE id = auth.uid();
      RETURN v_profile;
    END IF;

    UPDATE public.profiles
    SET
      unlocked_icons = CASE
        WHEN p_unlock THEN CASE WHEN p_item_id = ANY(unlocked_icons) THEN unlocked_icons ELSE array_append(unlocked_icons, p_item_id) END
        ELSE array_remove(unlocked_icons, p_item_id)
      END,
      active_icon = CASE
        WHEN NOT p_unlock AND active_icon = p_item_id THEN '👾'
        ELSE active_icon
      END
    WHERE id = auth.uid()
    RETURNING * INTO v_profile;
  END IF;

  RETURN v_profile;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_profile()
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles;
BEGIN
  PERFORM public.assert_is_admin();
  PERFORM set_config('app.trusted_rpc', 'true', true);

  UPDATE public.profiles
  SET
    tickets = 0,
    unlocked_games = '{}'::text[],
    unlocked_themes = ARRAY['default']::text[],
    unlocked_icons = ARRAY['👾']::text[],
    active_theme = 'default',
    active_icon = '👾'
  WHERE id = auth.uid()
  RETURNING * INTO v_profile;

  RETURN v_profile;
END;
$$;

REVOKE ALL ON FUNCTION
  public.is_email_verified(),
  public.award_tickets(integer),
  public.purchase_unlock(text, text),
  public.equip_item(text, text),
  public.assert_is_admin(),
  public.admin_set_tickets(integer),
  public.admin_adjust_tickets(integer),
  public.admin_toggle_unlock(text, text, boolean),
  public.admin_reset_profile()
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
  public.award_tickets(integer),
  public.purchase_unlock(text, text),
  public.equip_item(text, text),
  public.admin_set_tickets(integer),
  public.admin_adjust_tickets(integer),
  public.admin_toggle_unlock(text, text, boolean),
  public.admin_reset_profile()
TO authenticated;
