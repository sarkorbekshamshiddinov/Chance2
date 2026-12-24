// Chance send-push Edge Function (template — deploy per NOTIFICATIONS.md).
// Sends a Web Push notification to every device subscription of one user,
// respecting their per-category prefs. Dead subscriptions (404/410) are
// deleted. Secrets come from Edge Function environment only:
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:…),
//   CHANCE_PUSH_SECRET (shared secret the caller must present),
//   SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (auto-provided by Supabase).
// Never put the VAPID private key or service-role key in the frontend/repo.
//
// POST { user_id, category: "matches"|"groups"|"likes", title, body, url?, tag? }
// Header: x-chance-push-secret: <CHANCE_PUSH_SECRET>
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json(405, { error: "POST only" });
  const secret = Deno.env.get("CHANCE_PUSH_SECRET");
  if (!secret || req.headers.get("x-chance-push-secret") !== secret)
    return json(401, { error: "unauthorized" });

  const { user_id, category, title, body, url, tag } = await req.json().catch(() => ({}));
  if (!user_id || !["matches", "groups", "likes"].includes(category) || !title)
    return json(400, { error: "user_id, category, title required" });

  webpush.setVapidDetails(
    Deno.env.get("VAPID_SUBJECT") || "mailto:hello@example.com",
    Deno.env.get("VAPID_PUBLIC_KEY")!,
    Deno.env.get("VAPID_PRIVATE_KEY")!,
  );
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const prefCol = `notify_${category}`;
  const { data: subs, error } = await admin
    .from("push_subscriptions")
    .select(`id, endpoint, p256dh, auth, ${prefCol}`)
    .eq("user_id", user_id);
  if (error) return json(500, { error: error.message });

  const payload = JSON.stringify({
    title: String(title).slice(0, 80),
    body: String(body || "").slice(0, 180),
    url: url || "./",
    tag: tag || `chance-${category}`,
  });
  let sent = 0, removed = 0, skipped = 0;
  for (const sub of subs || []) {
    if ((sub as Record<string, unknown>)[prefCol] === false) { skipped++; continue; }
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
      );
      sent++;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await admin.from("push_subscriptions").delete().eq("id", sub.id);
        removed++;
      }
    }
  }
  return json(200, { sent, removed, skipped });
});
