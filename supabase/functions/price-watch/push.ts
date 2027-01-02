import webpush from "npm:web-push@3.6.7";

const SUBJECT = Deno.env.get("SUPABASE_URL")!;

// The key pair is created on first use and never leaves the database's private table.
export async function pushKeys(db: any): Promise<{ public_key: string; private_key: string }> {
  const read = () => db.from("push_keys").select("public_key, private_key").maybeSingle();
  let { data, error } = await read();
  if (error) throw error;
  if (!data) {
    const k = webpush.generateVAPIDKeys();
    await db.from("push_keys").upsert(
      { id: true, public_key: k.publicKey, private_key: k.privateKey },
      { onConflict: "id", ignoreDuplicates: true },
    );
    ({ data, error } = await read());
    if (error || !data) throw error || new Error("push keys not available");
  }
  return data;
}

// Returns false only if there were devices and none could be reached for a temporary reason.
export async function notifyUser(db: any, userId: string, message: unknown): Promise<boolean> {
  const { data: subs, error } = await db
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(10);
  if (error) throw error;
  if (!subs.length) return true;
  const keys = await pushKeys(db);
  const sent = await Promise.all(subs.map(async (s: any) => {
    try {
      const req = webpush.generateRequestDetails(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(message),
        { vapidDetails: { subject: SUBJECT, publicKey: keys.public_key, privateKey: keys.private_key }, TTL: 86400 },
      );
      const res = await fetch(req.endpoint, {
        method: "POST",
        headers: req.headers as any,
        body: req.body as any,
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });
      if (res.status === 404 || res.status === 410) {
        await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
        return "gone";
      }
      if (!res.ok) console.warn("push refused:", res.status, (await res.text()).slice(0, 200));
      return res.ok ? "ok" : "failed";
    } catch (err) {
      console.warn("push failed:", (err as Error)?.message);
      return "failed";
    }
  }));
  console.log("push:", sent.join(" "));
  return sent.includes("ok") || !sent.includes("failed");
}
