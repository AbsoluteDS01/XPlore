-- XPlore Supabase Schema (idempotent, non-destructive)
-- Run in the Supabase SQL Editor. Do NOT include any service_role secrets in client code.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Shared updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. Student learning progress & profile state (xplore_merged_state)
CREATE TABLE IF NOT EXISTS public.student_states (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  name text NOT NULL DEFAULT 'Maya Chen',
  email text,
  xp integer NOT NULL DEFAULT 0,
  xp_target integer NOT NULL DEFAULT 1200,
  level integer NOT NULL DEFAULT 1,
  level_title text NOT NULL DEFAULT 'Candidate',
  tasks_done integer NOT NULL DEFAULT 0,
  streak integer NOT NULL DEFAULT 1,
  badges_earned integer NOT NULL DEFAULT 0,
  avatar text NOT NULL DEFAULT 'MC',
  quiz_completed boolean NOT NULL DEFAULT false,
  challenge_completed boolean NOT NULL DEFAULT false,
  roll_badge_redeemed boolean NOT NULL DEFAULT false,
  flashcards_mastered boolean NOT NULL DEFAULT false,
  active_quiz_id text,
  completed_quiz_ids jsonb NOT NULL DEFAULT '{}'::jsonb,
  read_material_ids jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Faculty CMS Quizzes (xplore_cms_quizzes)
CREATE TABLE IF NOT EXISTS public.cms_quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  item_id text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, item_id)
);

-- 3. Faculty CMS Study Materials (xplore_cms_materials)
CREATE TABLE IF NOT EXISTS public.cms_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  item_id text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, item_id)
);

-- 4. Faculty CMS Challenges (xplore_cms_challenges)
CREATE TABLE IF NOT EXISTS public.cms_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  item_id text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, item_id)
);

-- 5. Faculty CMS Student Roster / Telemetry (xplore_cms_students)
CREATE TABLE IF NOT EXISTS public.cms_students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  item_id text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, item_id)
);

-- 6. Faculty CMS Announcements (xplore_cms_announcements)
CREATE TABLE IF NOT EXISTS public.cms_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  item_id text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, item_id)
);

-- 7. Faculty CMS Activity Log (xplore_cms_activities)
CREATE TABLE IF NOT EXISTS public.cms_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  item_id text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, item_id)
);

-- 8. Active Coding Tasks (xplore_active_leetcode_task / codeforces / github)
CREATE TABLE IF NOT EXISTS public.coding_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  platform text NOT NULL CHECK (platform IN ('leetcode', 'codeforces', 'github')),
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, platform)
);

-- Apply updated_at triggers + RLS policies uniformly to all user-owned tables
DO $$
DECLARE
  tbl text;
  user_tables text[] := ARRAY[
    'student_states',
    'cms_quizzes',
    'cms_materials',
    'cms_challenges',
    'cms_students',
    'cms_announcements',
    'cms_activities',
    'coding_tasks'
  ];
BEGIN
  FOREACH tbl IN ARRAY user_tables LOOP
    EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%I_user_id ON public.%I(user_id)', tbl, tbl);
    EXECUTE format('DROP TRIGGER IF EXISTS set_%I_updated_at ON public.%I', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER set_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
      tbl, tbl
    );

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_select_own', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id)',
      tbl || '_select_own', tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_insert_own', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id)',
      tbl || '_insert_own', tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_update_own', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id)',
      tbl || '_update_own', tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_delete_own', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING ((SELECT auth.uid()) = user_id)',
      tbl || '_delete_own', tbl
    );
  END LOOP;
END;
$$;

-- 9. Keep-alive ping table (anon SELECT only, 1 row)
CREATE TABLE IF NOT EXISTS public.health_ping (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  status text NOT NULL DEFAULT 'ok',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.health_ping
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

INSERT INTO public.health_ping (id, status)
VALUES (1, 'ok')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.health_ping ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "health_ping_anon_select" ON public.health_ping;
CREATE POLICY "health_ping_anon_select"
  ON public.health_ping
  FOR SELECT
  TO anon, authenticated
  USING (true);
