// Chance send-push Edge Function — deploy per NOTIFICATIONS.md.
//
// Two accepted POST shapes, both requiring the shared-secret header
//   x-chance-push-secret: <CHANCE_PUSH_SECRET>
// 1. Supabase Database Webhook (preferred, no payload mapping):
//      { type, table, schema?, record, old_record }
//    for matches/messages/group_messages/user_likes/group_members.
//    Recipients, category, title, body, url and tag are ALL derived
//    here from the row + database lookups. Message/like text and
//    names from the record are never read into the push payload.
// 2. Direct mapped payload (manual/test or a trusted server caller):
//      { user_id, category, event?, actor_id?, url? }
//    category: "matches" | "groups" | "likes"
//    event:    "match" | "message" | "group_message" |
//              "join_request" | "request_approved" | "like"
//    Any title/body/tag sent by the caller is IGNORED; generic text
//    is chosen server-side. url is accepted only if it matches the
//    app's own deep-link shapes (./#chat/<uuid>, ./#group/<uuid>,
//    ./#likes, ./#groups, ./#matches), otherwise a default is used.
//
// Deploy with verify_jwt = false: Database Webhooks send no user
// JWT, so the secret header above is the authentication. Without
// the exact secret every request is 401. Secrets come from Edge
// Function environment only: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
// VAPID_SUBJECT (mailto:… or https://…), CHANCE_PUSH_SECRET, plus
// SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (auto-provided).
// Never put the VAPID private key, service-role key or push secret
// in the frontend, repo or chat.
//
// Behaviour notes:
// * Per-device prefs (push_subscriptions.notify_matches/groups/
//   likes = false) are respected; dead endpoints (404/410) deleted.
// * Blocks are respected where an actor is known: a recipient who
//   blocked the actor (or was blocked by them, 1-to-1) gets nothing.
// * Suspended/banned recipients (user_account_status, SQL018) are
//   skipped; if that table does not exist yet the check is skipped.
// * Webhook rows are re-read from the database before sending, so a
//   stale/forged record for a deleted row notifies nobody.
// * Non-notifiable events return 200 { ignored: true } so webhooks
//   do not retry them. Partial send failures also return 200 with
//   counts, so a retry cannot duplicate pushes that already went.
// * Responses/logs carry counts and generic errors only — never
//   message text, names, endpoints or database error details.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.121.0";

type Category = "matches" | "groups" | "likes";
type EventKind =
  | "match" | "message" | "group_message"
  | "join_request" | "request_approved" | "like";

interface Notice {
  recipients: string[];
  category: Category;
  event: EventKind;
  url: string;
  tag: string;
  /** User whose action caused this, for block checks (null = none). */
  actorId: string | null;
  /** true: skip if either side blocked the other (1-to-1).
   *  false: skip only recipients who blocked the actor (groups). */
  blockEitherWay: boolean;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 64 * 1024;
const MAX_RECIPIENTS = 500;
const MAX_SUBSCRIPTIONS = 2000;
const SEND_CONCURRENCY = 20;

// Generic copy only — no names, no message/like text, no group name.
const COPY: Record<EventKind, { title: string; body: string }> = {
  match: { title: "It's a match!", body: "Say hello in Chats." },
  message: { title: "New message", body: "Open Chats to reply." },
  group_message: { title: "New group message", body: "Open My groups to reply." },
  join_request: { title: "New join request", body: "Open My groups to review it." },
  request_approved: { title: "Request approved", body: "Open My groups to say hello." },
  like: { title: "Someone liked you", body: "See them in Likes." },
};
const EVENT_CATEGORY: Record<EventKind, Category> = {
  match: "matches",
  message: "matches",
  group_message: "groups",
  join_request: "groups",
  request_approved: "groups",
  like: "likes",
};
const DEFAULT_EVENT: Record<Category, EventKind> = {
  matches: "message",
  groups: "group_message",
  likes: "like",
};
const DEFAULT_URL: Record<Category, string> = {
  matches: "./#matches",
  groups: "./#groups",
  likes: "./#likes",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
const ignored = () => json(200, { ok: true, ignored: true });

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const uuid = (v: unknown): string | null =>
  typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null;

/** Constant-time compare (lengths of a wrong guess are not secret). */
function secretMatches(given: string | null, expected: string): boolean {
  if (!given || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

type Admin = ReturnType<typeof createClient>;

/** Query helper: any database error becomes one generic failure. */
async function rows<T>(
  query: PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error("lookup failed");
  return data || [];
}
async function maybeRow<T>(
  query: PromiseLike<{ data: T | null; error: unknown }>,
): Promise<T | null> {
  const { data, error } = await query;
  if (error) throw new Error("lookup failed");
  return data;
}

/* ---------------- derive a Notice from a webhook row ----------------
   Returns null for well-formed but non-notifiable events. Throws on
   database lookup failure (caller turns that into a generic 500 so
   the webhook may retry; nothing has been sent yet at that point). */

async function noticeFromWebhook(
  admin: Admin,
  type: string,
  table: string,
  record: Record<string, unknown>,
  oldRecord: Record<string, unknown> | null,
): Promise<Notice | null> {
  if (table === "matches" && type === "INSERT") {
    const id = uuid(record.id);
    const userA = uuid(record.user_a);
    const userB = uuid(record.user_b);
    if (!id || !userA || !userB || userA === userB) return null;
    const row = await maybeRow<{ user_a: string; user_b: string }>(
      admin.from("matches").select("user_a,user_b").eq("id", id).maybeSingle(),
    );
    if (!row || uuid(row.user_a) !== userA || uuid(row.user_b) !== userB) {
      return null; // deleted or does not match the record
    }
    // No actor column on matches: both sides are notified. The block
    // check below (either direction) drops both if they blocked.
    return {
      recipients: [userA, userB],
      category: "matches",
      event: "match",
      url: `./#chat/${id}`,
      tag: `chance-match-${id}`,
      actorId: userB, // pair partner, for the either-way block check
      blockEitherWay: true,
    };
  }

  if (table === "messages" && type === "INSERT") {
    const id = uuid(record.id);
    const matchId = uuid(record.match_id);
    const senderId = uuid(record.sender_id);
    if (!id || !matchId || !senderId) return null;
    const msg = await maybeRow<{ match_id: string; sender_id: string }>(
      admin.from("messages").select("match_id,sender_id")
        .eq("id", id).maybeSingle(),
    );
    if (!msg || uuid(msg.match_id) !== matchId ||
        uuid(msg.sender_id) !== senderId) return null;
    const match = await maybeRow<{ user_a: string; user_b: string }>(
      admin.from("matches").select("user_a,user_b")
        .eq("id", matchId).maybeSingle(),
    );
    if (!match) return null;
    const userA = uuid(match.user_a);
    const userB = uuid(match.user_b);
    if (!userA || !userB) return null;
    const recipient = senderId === userA ? userB
      : senderId === userB ? userA : null;
    if (!recipient) return null; // sender is not a match participant
    return {
      recipients: [recipient],
      category: "matches",
      event: "message",
      url: `./#chat/${matchId}`,
      tag: `chance-chat-${matchId}`,
      actorId: senderId,
      blockEitherWay: true,
    };
  }

  if (table === "group_messages" && type === "INSERT") {
    const id = uuid(record.id);
    const groupId = uuid(record.group_id);
    const senderId = uuid(record.sender_id);
    if (!id || !groupId || !senderId) return null;
    const msg = await maybeRow<{ group_id: string; sender_id: string }>(
      admin.from("group_messages").select("group_id,sender_id")
        .eq("id", id).maybeSingle(),
    );
    if (!msg || uuid(msg.group_id) !== groupId ||
        uuid(msg.sender_id) !== senderId) return null;
    const members = await rows<{ user_id: string }>(
      admin.from("group_members").select("user_id")
        .eq("group_id", groupId).eq("status", "joined")
        .limit(MAX_RECIPIENTS + 1),
    );
    const memberIds = members.map((m) => uuid(m.user_id))
      .filter((v): v is string => !!v);
    if (!memberIds.includes(senderId)) return null; // not a joined member
    const recipients = memberIds.filter((v) => v !== senderId)
      .slice(0, MAX_RECIPIENTS);
    if (!recipients.length) return null;
    return {
      recipients,
      category: "groups",
      event: "group_message",
      url: `./#group/${groupId}`,
      tag: `chance-group-${groupId}`,
      actorId: senderId,
      blockEitherWay: false,
    };
  }

  if (table === "user_likes" && (type === "INSERT" || type === "UPDATE")) {
    const likerId = uuid(record.liker_id);
    const likedId = uuid(record.liked_id);
    if (!likerId || !likedId || likerId === likedId) return null;
    if (record.is_like !== true) return null; // a pass, not a like
    // UPDATE only counts as a new like on a pass -> like transition.
    // Without old_record.is_like we cannot tell, so stay silent
    // rather than re-notify on every row update.
    if (type === "UPDATE" && oldRecord?.is_like !== false) return null;
    const row = await maybeRow<{ is_like: boolean }>(
      admin.from("user_likes").select("is_like")
        .eq("liker_id", likerId).eq("liked_id", likedId).maybeSingle(),
    );
    if (!row || row.is_like !== true) return null; // since unliked/deleted
    // If this like already created a match, the matches webhook
    // notifies both sides; a second "someone liked you" is noise.
    const match = await maybeRow<{ id: string }>(
      admin.from("matches").select("id")
        .or(`and(user_a.eq.${likerId},user_b.eq.${likedId}),` +
            `and(user_a.eq.${likedId},user_b.eq.${likerId})`)
        .limit(1).maybeSingle(),
    );
    if (match) return null;
    return {
      recipients: [likedId],
      category: "likes",
      event: "like",
      url: "./#likes",
      tag: "chance-likes",
      actorId: likerId,
      blockEitherWay: true,
    };
  }

  if (table === "group_members" && (type === "INSERT" || type === "UPDATE")) {
    const groupId = uuid(record.group_id);
    const userId = uuid(record.user_id);
    const status = record.status;
    if (!groupId || !userId || typeof status !== "string") return null;
    const oldStatus = oldRecord?.status;

    // Request approved: requested -> joined notifies the requester.
    if (type === "UPDATE" && status === "joined" && oldStatus === "requested") {
      const row = await maybeRow<{ status: string }>(
        admin.from("group_members").select("status")
          .eq("group_id", groupId).eq("user_id", userId).maybeSingle(),
      );
      if (!row || row.status !== "joined") return null;
      return {
        recipients: [userId],
        category: "groups",
        event: "request_approved",
        url: `./#group/${groupId}`,
        tag: `chance-group-${groupId}`,
        actorId: null, // approving admin is not in the row
        blockEitherWay: false,
      };
    }

    // New join request (insert, or declined -> requested again)
    // notifies the group's joined admins, never the requester.
    const isNewRequest = status === "requested" &&
      (type === "INSERT" ||
        (type === "UPDATE" && typeof oldStatus === "string" &&
          oldStatus !== "requested"));
    if (isNewRequest) {
      const row = await maybeRow<{ status: string }>(
        admin.from("group_members").select("status")
          .eq("group_id", groupId).eq("user_id", userId).maybeSingle(),
      );
      if (!row || row.status !== "requested") return null;
      const admins = await rows<{ user_id: string }>(
        admin.from("group_members").select("user_id")
          .eq("group_id", groupId).eq("status", "joined")
          .eq("role", "admin").limit(MAX_RECIPIENTS),
      );
      const recipients = admins.map((a) => uuid(a.user_id))
        .filter((v): v is string => !!v && v !== userId);
      if (!recipients.length) return null;
      return {
        recipients,
        category: "groups",
        event: "join_request",
        url: "./#groups",
        tag: `chance-join-request-${groupId}`,
        actorId: userId,
        blockEitherWay: false,
      };
    }
    return null; // joined directly, declined, blocked, role change…
  }

  return null; // any other table/event: not notifiable
}

/* ---------------- derive a Notice from a direct payload ---------------- */

function noticeFromDirect(body: Record<string, unknown>): Notice | null {
  const userId = uuid(body.user_id);
  const category = body.category;
  if (!userId || category !== "matches" && category !== "groups" &&
      category !== "likes") return null;
  const cat = category as Category;

  let event = DEFAULT_EVENT[cat];
  if (typeof body.event === "string" &&
      body.event in EVENT_CATEGORY &&
      EVENT_CATEGORY[body.event as EventKind] === cat) {
    event = body.event as EventKind;
  }

  // Caller-supplied url only if it is one of the app's deep links.
  let url = DEFAULT_URL[cat];
  if (typeof body.url === "string") {
    const m = body.url.match(
      /^\.\/#(chat|group)\/([0-9a-f-]{36})$|^\.\/#(likes|groups|matches)$/i,
    );
    if (m && (!m[2] || uuid(m[2]))) url = body.url.toLowerCase();
  }

  const actorId = uuid(body.actor_id);
  if (actorId && actorId === userId) return null; // never notify self
  return {
    recipients: [userId],
    category: cat,
    event,
    url,
    tag: `chance-${cat}`,
    actorId,
    blockEitherWay: cat !== "groups",
  };
}

/* ---------------- recipient filtering: blocks + account status ------- */

async function filterRecipients(
  admin: Admin,
  notice: Notice,
): Promise<string[]> {
  let recipients = [...new Set(notice.recipients)]
    .slice(0, MAX_RECIPIENTS);
  const actor = notice.actorId;

  if (actor && recipients.length) {
    // Recipients who blocked the actor.
    const blockedActor = await rows<{ blocker_id: string }>(
      admin.from("blocks").select("blocker_id")
        .eq("blocked_id", actor).in("blocker_id", recipients),
    );
    const drop = new Set(blockedActor.map((b) => uuid(b.blocker_id)));
    if (notice.blockEitherWay) {
      // …and recipients the actor blocked (1-to-1 only; in a group
      // the app still shows the message to them, so push mirrors it).
      const blockedByActor = await rows<{ blocked_id: string }>(
        admin.from("blocks").select("blocked_id")
          .eq("blocker_id", actor).in("blocked_id", recipients),
      );
      for (const b of blockedByActor) drop.add(uuid(b.blocked_id));
    }
    // A match notice has both partners as recipients and one as the
    // "actor" for this check: any block drops the whole notice.
    if (notice.event === "match" && drop.size) return [];
    recipients = recipients.filter((r) => !drop.has(r));
  }

  if (recipients.length) {
    // Skip suspended (not yet expired) / banned recipients. If
    // SQL018 has not run, the table is missing: skip this check
    // instead of failing every push.
    const { data, error } = await admin
      .from("user_account_status")
      .select("user_id,status,suspended_until")
      .in("user_id", recipients);
    if (!error && data) {
      const now = Date.now();
      const drop = new Set<string>();
      for (const row of data as Record<string, unknown>[]) {
        const until = typeof row.suspended_until === "string"
          ? Date.parse(row.suspended_until) : NaN;
        if (row.status === "banned" ||
            (row.status === "suspended" && !(until <= now))) {
          const id = uuid(row.user_id);
          if (id) drop.add(id);
        }
      }
      recipients = recipients.filter((r) => !drop.has(r));
    } else if (error && error.code !== "42P01" &&
               error.code !== "PGRST205") {
      throw new Error("lookup failed");
    }
  }
  return recipients;
}

/* ---------------- send ---------------- */

async function sendNotice(admin: Admin, notice: Notice) {
  const recipients = await filterRecipients(admin, notice);
  if (!recipients.length) {
    return { recipients: 0, sent: 0, removed: 0, skipped: 0, failed: 0 };
  }
  const prefCol = `notify_${notice.category}` as
    "notify_matches" | "notify_groups" | "notify_likes";
  const subs = await rows<Record<string, unknown>>(
    admin.from("push_subscriptions")
      .select(`id,user_id,endpoint,p256dh,auth,${prefCol}`)
      .in("user_id", recipients)
      .limit(MAX_SUBSCRIPTIONS),
  );
  const copy = COPY[notice.event];
  const payload = JSON.stringify({
    title: copy.title,
    body: copy.body,
    url: notice.url,
    tag: notice.tag,
  });

  let sent = 0, removed = 0, skipped = 0, failed = 0;
  const queue = subs.filter((sub) => {
    if (sub[prefCol] === false) { skipped++; return false; }
    return typeof sub.endpoint === "string" &&
      typeof sub.p256dh === "string" && typeof sub.auth === "string";
  });
  // Bounded parallelism: a large group must not fan out unbounded.
  for (let i = 0; i < queue.length; i += SEND_CONCURRENCY) {
    await Promise.all(queue.slice(i, i + SEND_CONCURRENCY).map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint as string,
            keys: {
              p256dh: sub.p256dh as string,
              auth: sub.auth as string,
            },
          },
          payload,
          { TTL: 24 * 60 * 60, urgency: "normal" },
        );
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          const { error } = await admin.from("push_subscriptions")
            .delete().eq("id", sub.id as string);
          if (!error) removed++; else failed++;
        } else {
          failed++; // transient: counted, never retried in-function
        }
      }
    }));
  }
  return { recipients: recipients.length, sent, removed, skipped, failed };
}

/* ---------------- entry point ---------------- */

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json(405, { error: "POST only" });

  const secret = Deno.env.get("CHANCE_PUSH_SECRET") || "";
  const vapidPublic = Deno.env.get("VAPID_PUBLIC_KEY") || "";
  const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY") || "";
  const vapidSubject = Deno.env.get("VAPID_SUBJECT") || "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (secret.length < 16 || !vapidPublic || !vapidPrivate ||
      !/^(mailto:|https:\/\/)/.test(vapidSubject) ||
      !supabaseUrl || !serviceKey) {
    return json(500, { error: "server not configured" });
  }
  if (!secretMatches(req.headers.get("x-chance-push-secret"), secret)) {
    return json(401, { error: "unauthorized" });
  }

  const raw = await req.text().catch(() => "");
  if (!raw || raw.length > MAX_BODY_BYTES) {
    return json(400, { error: "invalid payload" });
  }
  let body: unknown;
  try { body = JSON.parse(raw); } catch {
    return json(400, { error: "invalid payload" });
  }
  if (!isRecord(body)) return json(400, { error: "invalid payload" });

  try {
    webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);
  } catch {
    return json(500, { error: "server not configured" });
  }
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    let notice: Notice | null;
    const isWebhook = typeof body.table === "string" &&
      typeof body.type === "string" && "record" in body;
    if (isWebhook) {
      if (body.schema !== undefined && body.schema !== "public") {
        return ignored();
      }
      if (!isRecord(body.record)) {
        return json(400, { error: "invalid payload" });
      }
      notice = await noticeFromWebhook(
        admin,
        body.type as string,
        body.table as string,
        body.record,
        isRecord(body.old_record) ? body.old_record : null,
      );
    } else if ("user_id" in body || "category" in body) {
      notice = noticeFromDirect(body);
      if (!notice) return json(400, { error: "invalid payload" });
    } else {
      return json(400, { error: "invalid payload" });
    }
    if (!notice) return ignored();

    const counts = await sendNotice(admin, notice);
    return json(200, { ok: true, event: notice.event, ...counts });
  } catch {
    // Generic only: database/push error details stay server-side,
    // and nothing from the record is ever logged or returned.
    console.error("send-push failed");
    return json(500, { error: "push failed" });
  }
});
