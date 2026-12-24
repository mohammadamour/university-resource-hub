-- ============================================================================
-- Migration: 20261224 — Auth Security Fixes & Study Cockpit Tables
-- ============================================================================
-- Addresses critical privilege escalation & PII exposure found in schema.sql
-- BEFORE enabling public optional student sign-in (Google OAuth).
--
-- Scope: Strictly auth hardening + cross-device sync (bookmarks, pdf_progress,
-- pdf_annotations). Monetization tables are intentionally excluded for now.
-- ============================================================================

-- ─── 1. Extend profiles with safe optional academic fields ─────────────────

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS major_slug TEXT,
  ADD COLUMN IF NOT EXISTS academic_level TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- ─── 2. FIX CRITICAL PRIVILEGE ESCALATION on public.profiles ───────────────
-- Previous policy allowed ANY authenticated user to run:
--   UPDATE profiles SET role = 'super_admin' WHERE id = auth.uid();
-- And SELECT USING (true) exposed every row to the public internet.

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can read all profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can read own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update safe own profile fields" ON public.profiles;

CREATE POLICY "Users can read own profile"
  ON public.profiles
  FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Users can update safe own profile fields"
  ON public.profiles
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- Defense-in-depth #1: Column-level grant restricts authenticated UPDATE strictly
-- to non-privileged fields (`role` and `department_id` cannot be targeted at all).
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (display_name, avatar_url, major_slug, academic_level, updated_at)
  ON public.profiles TO authenticated;

-- Defense-in-depth #2: BEFORE UPDATE trigger blocks role/department tampering
-- even if a future RLS policy or grant is misconfigured (zero RLS recursion).
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Allow server/service_role (auth.uid() IS NULL) and SQL Editor migrations
  IF auth.uid() IS NOT NULL THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Cannot modify profile role';
    END IF;
    IF NEW.department_id IS DISTINCT FROM OLD.department_id THEN
      RAISE EXCEPTION 'Cannot modify profile department_id';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_privilege_change ON public.profiles;
CREATE TRIGGER trg_prevent_profile_privilege_change
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_privilege_change();

-- ─── 3. Harden handle_new_user() for Google OAuth + search_path safety ──────

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name, avatar_url, role)
  VALUES (
    NEW.id,
    COALESCE(
      NULLIF(TRIM(NEW.raw_user_meta_data->>'display_name'), ''),
      NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
      NULLIF(TRIM(NEW.raw_user_meta_data->>'name'), ''),
      ''
    ),
    COALESCE(
      NULLIF(TRIM(NEW.raw_user_meta_data->>'avatar_url'), ''),
      NULLIF(TRIM(NEW.raw_user_meta_data->>'picture'), '')
    ),
    'user'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- ─── 4. Cloud-synced PDF reading progress ──────────────────────────────────

CREATE TABLE IF NOT EXISTS public.pdf_progress (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  resource_id UUID NOT NULL REFERENCES public.resources(id) ON DELETE CASCADE,
  last_page INT NOT NULL CHECK (last_page >= 1),
  total_pages INT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, resource_id)
);

CREATE INDEX IF NOT EXISTS idx_pdf_progress_user_updated
  ON public.pdf_progress (user_id, updated_at DESC);

ALTER TABLE public.pdf_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own pdf progress" ON public.pdf_progress;
CREATE POLICY "Users manage own pdf progress"
  ON public.pdf_progress
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ─── 5. Per-page layered PDF annotations (lightweight JSON overlay) ────────

CREATE TABLE IF NOT EXISTS public.pdf_annotations (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  resource_id UUID NOT NULL REFERENCES public.resources(id) ON DELETE CASCADE,
  page_num INT NOT NULL CHECK (page_num >= 1),
  annotations JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_starred BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, resource_id, page_num)
);

CREATE INDEX IF NOT EXISTS idx_pdf_annotations_user_updated
  ON public.pdf_annotations (user_id, updated_at DESC);

ALTER TABLE public.pdf_annotations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own pdf annotations" ON public.pdf_annotations;
CREATE POLICY "Users manage own pdf annotations"
  ON public.pdf_annotations
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
