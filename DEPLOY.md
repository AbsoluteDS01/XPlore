# XPlore — Cloudflare Deployment & Supabase Keep-Alive Guide

## 1. Environment Variables (Build-Time)

In Cloudflare Dashboard -> your Worker/Pages project -> **Settings** -> **Variables and Secrets** (add as **Build variables** / **Variables**):
- `VITE_SUPABASE_URL` = your Supabase Project URL (`https://<ref>.supabase.co`)
- `VITE_SUPABASE_ANON_KEY` = your Supabase Publishable (`anon`) key
- `VITE_ENABLE_PHONE_AUTH` = `false`

> Never place your Supabase `service_role` key in Cloudflare frontend build variables or client code.

---

## 2. First-Time Deploy (Main App)

### Option A: Cloudflare Dashboard (GitHub Integration)
1. Go to **Cloudflare Dashboard** -> **Workers & Pages** -> **Create** -> **Connect to Git** -> select your XPlore repository.
2. **Workers Static Assets** (uses root `wrangler.jsonc`):
   - Build command: `npm install && npm run build`
   - Deploy command: `npx wrangler deploy`
   *(If deploying on Cloudflare Pages instead: Build command `npm run build`, Build output directory `dist`.)*
3. Add the build variables from Section 1 and click **Save and Deploy**.

### Option B: Wrangler CLI
```bash
npm install && npm run build
npx wrangler login
npx wrangler deploy
```

---

## 3. Deploy the Keep-Alive Cron Worker (`workers/keep-alive`)

Runs every 6 hours (`0 */6 * * *`) to `SELECT` 1 row from `public.health_ping` using the anon key:

```bash
cd workers/keep-alive
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_ANON_KEY
npx wrangler deploy
```

---

## 4. How to Redeploy

- **GitHub integration**: push to `main` (`git push origin main`).
- **Wrangler CLI**:
  ```bash
  npm run build && npx wrangler deploy
  ```

---

## 5. Supabase Redirect URLs (Run After Getting Live URL)

In **Supabase Dashboard** -> **Authentication** -> **URL Configuration**:
1. Set **Site URL** to your live address (e.g. `https://xplore.<subdomain>.workers.dev`).
2. Add **Redirect URLs**:
   - `https://<your-live-domain>/**`
   - `http://localhost:3000/**` (for local Vite dev)
3. Click **Save**.

---

## 6. Monthly Check

Open your **Supabase Dashboard** once a month to review usage and confirm database activity stays healthy on the free tier.
