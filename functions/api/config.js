export async function onRequestGet(context) {
  const { env } = context;
  const supabaseUrl = (env.SUPABASE_URL || '').trim();
  const supabaseAnonKey = (env.SUPABASE_ANON_KEY || '').trim();

  return new Response(
    JSON.stringify({
      ok: true,
      supabaseConfigured: Boolean(supabaseUrl && supabaseAnonKey),
      supabaseUrl,
      supabaseAnonKey
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store'
      }
    }
  );
}
