# XPlore — Supabase Setup & RLS Isolation Verification Guide

This guide walks through configuring your Supabase project, applying the database schema, configuring authentication redirects, and running the 5-step Row Level Security (RLS) isolation test.

---

## Part 1: Initial Project Creation & Schema Execution

1. **Log in to Supabase**: Open [https://supabase.com/dashboard](https://supabase.com/dashboard) and sign in.
2. **Create New Project**:
   - Name: `XPlore`
   - Database Password: Generate and store a strong password.
   - Region: Choose the closest region (e.g. `ap-south-1` Mumbai or `ap-southeast-1` Singapore).
3. **Run Schema Script**:
   - Open **SQL Editor** -> **New query**.
   - Paste the full contents of `supabase/schema.sql` and click **Run**.
   - Confirm it completes cleanly without errors.

---

## Part 2: Local Environment & Dashboard Settings

### 1. API Keys & `.env`
- Go to **Project Settings** -> **API**.
- Copy your **Project URL** and **Publishable (`anon`) key**.
- Copy `.env.example` to `.env` locally and set:
  ```env
  VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
  VITE_SUPABASE_ANON_KEY=YOUR_ANON_PUBLIC_KEY
  VITE_ENABLE_PHONE_AUTH=false
  ```
  *(Never use or commit the `service_role` key in client code or `.env`.)*

### 2. Authentication URLs & Redirects
- Go to **Authentication** -> **URL Configuration**.
- **Site URL**: `http://localhost:3000` (local dev) or your production Cloudflare domain.
- **Redirect URLs**:
  - `http://localhost:3000/**`
  - `https://*.pages.dev/**`
  - `https://*.workers.dev/**`
- Click **Save**.

### 3. Email Confirmation & Optional SMTP
- Under **Authentication** -> **Providers** -> **Email**:
  - Toggle **Confirm email** OFF for rapid local testing, or ON for production (XPlore shows a "Check your email" screen with resend support).
- For production email delivery beyond Supabase's default hourly limit, configure **Custom SMTP** under **Project Settings** -> **Authentication** -> **SMTP Settings**.

---

## Part 3: 5-Step RLS Isolation Test

XPlore enforces Row Level Security (`(SELECT auth.uid()) = user_id`) on `student_states`, `cms_quizzes`, `cms_materials`, `cms_challenges`, `cms_students`, `cms_announcements`, `cms_activities`, and `coding_tasks`.

Run this in the Supabase **SQL Editor** to verify User B cannot read, update, or delete User A's rows:

```sql
-- ============================================================================
-- 5-STEP RLS ISOLATION VERIFICATION TEST (XPlore)
-- ============================================================================

-- Step 1: Create two test user identities in auth.users
DO $$
DECLARE
  uid_a uuid := '11111111-1111-1111-1111-111111111111';
  uid_b uuid := '22222222-2222-2222-2222-222222222222';
BEGIN
  DELETE FROM auth.users WHERE id IN (uid_a, uid_b);

  INSERT INTO auth.users (id, email, raw_user_meta_data)
  VALUES (uid_a, 'student_a@test.edu', '{"full_name": "Maya Chen"}'::jsonb);

  INSERT INTO auth.users (id, email, raw_user_meta_data)
  VALUES (uid_b, 'student_b@test.edu', '{"full_name": "Alex Rivera"}'::jsonb);
END $$;

-- Step 2: Simulate session as User A and insert data
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);

INSERT INTO public.student_states (user_id, name, email, xp, streak)
VALUES (auth.uid(), 'Maya Chen', 'student_a@test.edu', 420, 5);

INSERT INTO public.cms_materials (user_id, item_id, data)
VALUES (auth.uid(), 'mat-test-1', '{"id":"mat-test-1","title":"Graphs Cheatsheet","xp":25}'::jsonb);

-- Confirm User A sees 1 row in each
SELECT count(*) AS user_a_states FROM public.student_states;
SELECT count(*) AS user_a_materials FROM public.cms_materials;

-- Step 3: Switch context to User B and verify User B sees NOTHING
SELECT set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);

SELECT * FROM public.student_states;
SELECT * FROM public.cms_materials;

-- Step 4: User B attempts to UPDATE or DELETE User A's rows (Expect 0 affected)
UPDATE public.student_states SET xp = 99999 WHERE name = 'Maya Chen';
DELETE FROM public.cms_materials WHERE item_id = 'mat-test-1';

-- Step 5: Switch back to User A and confirm data is intact
SELECT set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);

SELECT name, xp, streak FROM public.student_states;
SELECT item_id, data->>'title' AS title FROM public.cms_materials;

-- Cleanup
RESET ROLE;
DELETE FROM auth.users WHERE id IN ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222');
```

### Expected Result
- **Step 2**: User A sees `1` row in `student_states` and `1` row in `cms_materials`.
- **Step 3**: User B receives `0 rows` for both queries.
- **Step 4**: `UPDATE 0` and `DELETE 0`.
- **Step 5**: User A still sees `xp = 420` and `'Graphs Cheatsheet'`.
