// Chance delete-account Edge Function (TEMPLATE — NOT DEPLOYED).
// Plan, order, retention decisions and test script:
//   DELETE_ACCOUNT_SERVER.md (same repo folder as app.js)
//
// Security model:
// * Caller must present their own Supabase user JWT
//   (Authorization: Bearer <access_token>). The user id is
//   taken ONLY from the verified token. A user_id in the
//   request body is rejected if it does not match.
// * Service-role key comes from Edge Function environment
//   only (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are
//   auto-provided by Supabase; SUPABASE_ANON_KEY is used
//   solely to verify the caller token). Never put the
//   service-role key in the frontend, GitHub, or chat.
// * Deploy with verify_jwt = true (default) AND keep the
//   in-code getUser() check: defence in depth.
// * Idempotent / retryable: storage + app data first, auth
//   user LAST. If any step fails, the user can sign in again
//   and retry; already-deleted rows/objects are simply gone.
// * Response contains counts only — never email, paths,
//   message text, or tokens. Nothing sensitive is logged.
//
// Retention defaults baked in (FOUNDER/LEGAL DECISIONS —
// see DELETE_ACCOUNT_SERVER.md before deploying):
// * moderation_actions rows are kept (UUID + action + reason,
//   no FK to profiles; SQL018 design).
// * Reports AGAINST the user are anonymised (reported_id,
//   evidence_snapshot, details cleared), reports BY the user
//   are deleted. Same for group_reports.
// * Everything else user-owned is deleted, including owned
//   groups (members lose the group — decision needed),
//   match chats incl. the other side's messages in them,
//   voice objects, push subscriptions, feedback,
//   verification requests + live photos.
// * No email/hash ban-list is retained by this template:
//   a banned user who deletes can re-register with the same
//   email. Closing that needs a retention decision + SQL.

import { createClient } from "npm:@supabase/supabase-js@2.121.0";

const ALLOWED_ORIGIN =
  Deno.env.get("CHANCE_ALLOWED_ORIGIN") ||
  "https://sarkorbekshamshiddinov.github.io";

const cors = {
  "access-control-allow-origin": ALLOWED_ORIGIN,
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers":
    "authorization, x-client-info, apikey, content-type",
  "vary": "Origin",
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "content-type": "application/json" },
  });

// One deletion at a time per user per instance (best effort;
// the steps themselves are idempotent across instances).
const inFlight = new Set<string>();

type Admin = ReturnType<typeof createClient>;

// Tables that may not exist yet (SQL015/017/018 not run):
// treat "relation does not exist" as already-done, fail on
// anything else.
function isMissingTable(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return error.code === "42P01" || error.code === "PGRST205" ||
    /relation .* does not exist|Could not find the table/i
      .test(error.message || "");
}

async function must(
  step: string,
  result: PromiseLike<{ error: { code?: string; message?: string } | null }>,
  opts: { optionalTable?: boolean } = {},
) {
  const { error } = await result;
  if (error && !(opts.optionalTable && isMissingTable(error))) {
    throw new Error(`${step} failed`);
  }
}

async function listAllPaths(
  admin: Admin,
  bucket: string,
  prefix: string,
): Promise<string[]> {
  const paths: string[] = [];
  const page = 1000;
  for (let offset = 0; ; offset += page) {
    const { data, error } = await admin.storage.from(bucket)
      .list(prefix, { limit: page, offset });
    if (error) {
      // Bucket may not exist yet (015/016 not run).
      if (/bucket not found/i.test(error.message || "")) return paths;
      throw new Error(`list ${bucket} failed`);
    }
    const files = (data || []).filter((f) => f.name && f.id);
    paths.push(...files.map((f) => `${prefix}/${f.name}`));
    if (!data || data.length < page) break;
  }
  return paths;
}

async function removePaths(admin: Admin, bucket: string, paths: string[]) {
  const unique = [...new Set(paths.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 100) {
    const batch = unique.slice(i, i + 100);
    const { error } = await admin.storage.from(bucket).remove(batch);
    if (error && !/bucket not found/i.test(error.message || "")) {
      throw new Error(`remove from ${bucket} failed`);
    }
  }
  return unique.length;
}

function photoPath(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  const clean = value.split("?")[0];
  const marker = "/profile-photos/";
  if (clean.includes(marker)) return clean.split(marker)[1];
  if (/^https?:\/\//i.test(value)) return "";
  return clean.replace(/^\/+/, "");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }
  if (req.method !== "POST") return json(405, { error: "POST only" });
  if (req.headers.get("origin") &&
      req.headers.get("origin") !== ALLOWED_ORIGIN) {
    return json(403, { error: "origin not allowed" });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json(500, { error: "server not configured" });
  }

  const authHeader = req.headers.get("authorization") || "";
  if (!/^Bearer\s+\S+$/i.test(authHeader)) {
    return json(401, { error: "sign in required" });
  }

  // Verify the caller token; uid comes from here and nowhere else.
  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await caller.auth.getUser();
  const uid = userData?.user?.id;
  if (userError || !uid) return json(401, { error: "sign in required" });

  const body = await req.json().catch(() => ({}));
  if (body?.confirm !== "DELETE") {
    return json(400, { error: 'confirm must be "DELETE"' });
  }
  if (body?.user_id && body.user_id !== uid) {
    return json(403, { error: "cannot delete another account" });
  }
  // NOTE (decision): step-up re-authentication. A refreshed
  // JWT is "recent" without a password, so checking token age
  // here is weak. Preferred: frontend re-authenticates with
  // the current password immediately before calling this, or
  // Supabase MFA when available. See DELETE_ACCOUNT_SERVER.md.

  if (inFlight.has(uid)) {
    return json(409, { error: "deletion already in progress" });
  }
  inFlight.add(uid);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    // ---- 1. Collect storage paths BEFORE deleting rows ----
    const { data: profile } = await admin.from("profiles")
      .select("avatar_url").eq("id", uid).maybeSingle();
    const { data: photoRows } = await admin.from("profile_photos")
      .select("storage_path,url").eq("user_id", uid);
    const { data: verificationRows, error: vErr } = await admin
      .from("verification_requests").select("storage_path")
      .eq("user_id", uid);
    if (vErr && !isMissingTable(vErr)) {
      throw new Error("collect verification paths failed");
    }
    const { data: myVoice } = await admin.from("messages")
      .select("audio_path").eq("sender_id", uid)
      .not("audio_path", "is", null);
    const { data: myGroupVoice } = await admin.from("group_messages")
      .select("audio_path").eq("sender_id", uid)
      .not("audio_path", "is", null);

    const profilePaths = [
      photoPath(profile?.avatar_url),
      ...(photoRows || []).flatMap((r) => [
        photoPath(r.storage_path),
        photoPath(r.url),
      ]),
      // Orphans under the user's own folder too.
      ...(await listAllPaths(admin, "profile-photos", uid)),
    ];
    const verificationPaths = [
      ...(verificationRows || []).map((r) => r.storage_path)
        .filter((p) => typeof p === "string" && !p.startsWith("deleted:")),
      ...(await listAllPaths(admin, "verification-live", uid)),
    ];
    // Voice orphans (uploaded, never sent) are NOT covered:
    // they live under match/<id>/<uid>/ and group/<id>/<uid>/.
    // Covering them needs a service-only SQL helper over
    // storage.objects (proposed SQL020) or a periodic sweep.
    // Voice in chats/groups that deletion destroys for everyone:
    // match chats (both sides) and owned groups (all members).
    const { data: myMatchRows } = await admin.from("matches")
      .select("id").or(`user_a.eq.${uid},user_b.eq.${uid}`);
    const myMatchIds = (myMatchRows || []).map((m) => m.id);
    const { data: matchVoice } = myMatchIds.length
      ? await admin.from("messages").select("audio_path")
          .in("match_id", myMatchIds).not("audio_path", "is", null)
      : { data: [] };
    const { data: ownedGroups } = await admin.from("groups")
      .select("id").eq("owner_id", uid);
    const ownedGroupIds = (ownedGroups || []).map((g) => g.id);
    const { data: ownedGroupVoice } = ownedGroupIds.length
      ? await admin.from("group_messages").select("audio_path")
          .in("group_id", ownedGroupIds).not("audio_path", "is", null)
      : { data: [] };
    const voicePaths = [
      ...(myVoice || []).map((r) => r.audio_path),
      ...(myGroupVoice || []).map((r) => r.audio_path),
      ...(matchVoice || []).map((r) => r.audio_path),
      ...(ownedGroupVoice || []).map((r) => r.audio_path),
    ].filter((p): p is string => typeof p === "string" && !!p);

    // ---- 2. Push subscriptions first (stop notifications) ----
    await must("delete push subscriptions",
      admin.from("push_subscriptions").delete().eq("user_id", uid),
      { optionalTable: true });

    // ---- 3. Storage objects (all three buckets) ----
    const removedPhotos = await removePaths(
      admin, "profile-photos", profilePaths);
    const removedVerification = await removePaths(
      admin, "verification-live", verificationPaths);
    const removedVoice = await removePaths(
      admin, "voice-messages", voicePaths);

    // ---- 4. App data, FK-safe order, explicit (unknown
    //         Phase-1 cascades are not relied on) ----
    // Matches first: messages inside them (both sides).
    const { data: myMatches } = await admin.from("matches")
      .select("id").or(`user_a.eq.${uid},user_b.eq.${uid}`);
    const matchIds = (myMatches || []).map((m) => m.id);
    if (matchIds.length) {
      await must("delete match messages",
        admin.from("messages").delete().in("match_id", matchIds));
      await must("delete matches",
        admin.from("matches").delete().in("id", matchIds));
    }
    await must("delete remaining own messages",
      admin.from("messages").delete().eq("sender_id", uid));
    await must("delete own group messages",
      admin.from("group_messages").delete().eq("sender_id", uid));
    // Owned groups: deleted for everyone (decision needed —
    // alternative is transfer to longest-joined admin/member).
    await must("delete owned groups",
      admin.from("groups").delete().eq("owner_id", uid),
      { optionalTable: true });
    await must("delete group memberships",
      admin.from("group_members").delete().eq("user_id", uid),
      { optionalTable: true });

    await must("delete likes",
      admin.from("user_likes").delete()
        .or(`liker_id.eq.${uid},liked_id.eq.${uid}`));
    await must("delete blocks",
      admin.from("blocks").delete()
        .or(`blocker_id.eq.${uid},blocked_id.eq.${uid}`));

    // Reports: mine deleted; against me anonymised.
    // moderation_actions intentionally kept (audit trail).
    await must("delete own reports",
      admin.from("reports").delete().eq("reporter_id", uid));
    // evidence_snapshot exists only after SQL018; fall back
    // to anonymising without it. If reported_id turns out
    // NOT NULL in Phase 1, this fails closed (retryable)
    // rather than silently keeping identifiable reports —
    // check nullability in preflight (DELETE_ACCOUNT_SERVER.md).
    const anonReports = await admin.from("reports")
      .update({ reported_id: null, evidence_snapshot: null,
                details: null })
      .eq("reported_id", uid);
    if (anonReports.error && !isMissingTable(anonReports.error)) {
      await must("anonymise reports against user",
        admin.from("reports")
          .update({ reported_id: null, details: null })
          .eq("reported_id", uid));
    }
    await must("delete own group reports",
      admin.from("group_reports").delete().eq("reporter_id", uid),
      { optionalTable: true });
    const anonGroupReports = await admin.from("group_reports")
      .update({ reported_user_id: null, evidence_snapshot: null,
                details: null })
      .eq("reported_user_id", uid);
    if (anonGroupReports.error &&
        !isMissingTable(anonGroupReports.error)) {
      await must("anonymise group reports against user",
        admin.from("group_reports")
          .update({ reported_user_id: null, details: null })
          .eq("reported_user_id", uid),
        { optionalTable: true });
    }

    await must("delete feedback",
      admin.from("feedback").delete().eq("user_id", uid),
      { optionalTable: true });
    await must("delete verification requests",
      admin.from("verification_requests").delete().eq("user_id", uid),
      { optionalTable: true });
    // private.verification_attempts cascades from profiles
    // (SQL019 FK); it is not reachable via PostgREST.
    await must("delete moderation appeals",
      admin.from("moderation_appeals").delete().eq("user_id", uid),
      { optionalTable: true });
    await must("delete account status",
      admin.from("user_account_status").delete().eq("user_id", uid),
      { optionalTable: true });
    await must("delete roles",
      admin.from("user_roles").delete().eq("user_id", uid),
      { optionalTable: true });
    await must("delete profile photos",
      admin.from("profile_photos").delete().eq("user_id", uid));
    await must("delete profile",
      admin.from("profiles").delete().eq("id", uid));

    // ---- 5. Auth user LAST (retry stays possible until here).
    //         Deleting the auth user also kills refresh tokens;
    //         the frontend must still signOut() locally. ----
    const { error: deleteError } = await admin.auth.admin.deleteUser(uid);
    if (deleteError) throw new Error("delete auth user failed");

    return json(200, {
      deleted: true,
      removed: {
        profile_photos: removedPhotos,
        verification_photos: removedVerification,
        voice_messages: removedVoice,
        matches: matchIds.length,
      },
    });
  } catch (e) {
    // Generic message only; step name is safe to surface,
    // underlying DB/storage errors are not returned.
    const step = e instanceof Error ? e.message : "deletion failed";
    return json(500, {
      error: "Account deletion did not finish. " +
        "Sign in again and retry, or contact support.",
      step,
    });
  } finally {
    inFlight.delete(uid);
  }
});
