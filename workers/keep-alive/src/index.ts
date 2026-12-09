interface Env {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
}

async function pingSupabase(env: Env): Promise<void> {
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const anonKey = env.SUPABASE_ANON_KEY?.trim();
  if (!baseUrl || !anonKey) return;

  try {
    const res = await fetch(`${baseUrl}/rest/v1/health_ping?select=id,status&limit=1`, {
      method: 'GET',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
      },
    });
    // Consume body cleanly to avoid stalled connections
    await res.text();
  } catch {
    // Handle transient errors quietly so cron triggers never fail noisily
  }
}

export default {
  async scheduled(_controller: unknown, env: Env, ctx: { waitUntil: (p: Promise<unknown>) => void }) {
    ctx.waitUntil(pingSupabase(env));
  },

  async fetch() {
    return new Response('ok', { status: 200 });
  },
};
