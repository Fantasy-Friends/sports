import webpush from "web-push";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

// Web push sender. Delivers to every device a person has subscribed, across
// all their per-pool entrant rows.
//
// Env:
//   NEXT_PUBLIC_VAPID_PUBLIC_KEY  — public key (also used by the browser to subscribe)
//   VAPID_PRIVATE_KEY             — private key, server only
//   VAPID_SUBJECT                 — contact for push services, e.g. mailto:you@example.com
// Generate a pair once with: npx web-push generate-vapid-keys

export type PushPayload = {
  title: string;
  body: string;
  /** Path to open when tapped, e.g. "/draft". */
  url: string;
  /** Same tag replaces an older notification instead of stacking. */
  tag?: string;
};

export type PushSendResult =
  | { skipped: "not_configured" | "no_subscriptions" }
  | { ok: true; delivered: number; failed: number; removed: number }
  | { ok: false; error: string; failed: number; removed: number };

type SubscriptionRow = {
  subscription_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  failure_count: number;
};

let configured: boolean | null = null;

export function isPushConfigured() {
  if (configured !== null) return configured;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    configured = false;
    return false;
  }
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:admin@example.com",
    publicKey,
    privateKey,
  );
  configured = true;
  return true;
}

// Give up on a subscription after this many consecutive non-expiry failures.
const MAX_FAILURES = 5;

const normName = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

// Every entrant row that is the same human as `entrantId`, matched by name —
// the identity rule Pick'em already uses to file picks (canonicalEntrantId
// matches the signed-in name to a season member). Without this, picks land on
// the season-member row while a phone is registered under whichever pool
// entrant was signed in on it; if those rows don't share a person_key or
// Google email, every reminder finds "no devices" — while the Settings test
// button, which pushes to the signed-in row, works fine. Name collisions
// between two different people would merge them here exactly as they already
// would for picks.
async function sameNameEntrantIds(entrantId: string, entrantName: string | null): Promise<string[]> {
  const names = new Set<string>();
  if (entrantName) names.add(normName(entrantName));
  const { data: memberships } = await supabaseAdmin
    .from("season_members")
    .select("display_name")
    .eq("entrant_id", entrantId);
  for (const m of (memberships ?? []) as Array<{ display_name: string | null }>) {
    if (m.display_name) names.add(normName(m.display_name));
  }
  names.delete("");
  if (names.size === 0) return [entrantId];

  // The entrants table is tiny (one row per person per pool), so filtering in
  // memory beats an ilike whose wildcards a name could accidentally contain.
  const { data: all } = await supabaseAdmin.from("draft_entrants").select("entrant_id, entrant_name");
  const ids = new Set([entrantId]);
  for (const e of (all ?? []) as Array<{ entrant_id: string; entrant_name: string | null }>) {
    if (names.has(normName(e.entrant_name))) ids.add(e.entrant_id);
  }
  return [...ids];
}

async function loadSubscriptionsForEntrant(entrantId: string): Promise<SubscriptionRow[]> {
  const { data: entrant } = await supabaseAdmin
    .from("draft_entrants")
    .select("entrant_name, person_key, google_email")
    .eq("entrant_id", entrantId)
    .maybeSingle<{ entrant_name: string | null; person_key: string | null; google_email: string | null }>();

  const sameHuman = await sameNameEntrantIds(entrantId, entrant?.entrant_name ?? null);

  const cols = "subscription_id, endpoint, p256dh, auth, failure_count";
  const queries = [
    supabaseAdmin.from("push_subscriptions").select(cols).in("entrant_id", sameHuman),
  ];
  if (entrant?.person_key) {
    queries.push(
      supabaseAdmin.from("push_subscriptions").select(cols).eq("person_key", entrant.person_key),
    );
  }
  if (entrant?.google_email) {
    queries.push(
      supabaseAdmin
        .from("push_subscriptions")
        .select(cols)
        .eq("google_email", entrant.google_email.toLowerCase()),
    );
  }

  const results = await Promise.all(queries);
  const byId = new Map<string, SubscriptionRow>();
  for (const r of results) {
    for (const row of (r.data ?? []) as SubscriptionRow[]) byId.set(row.subscription_id, row);
  }
  return [...byId.values()];
}

export async function sendPushToEntrant(
  entrantId: string,
  payload: PushPayload,
): Promise<PushSendResult> {
  if (!isPushConfigured()) return { skipped: "not_configured" };

  const subs = await loadSubscriptionsForEntrant(entrantId);
  if (subs.length === 0) return { skipped: "no_subscriptions" };

  const body = JSON.stringify(payload);
  let delivered = 0;
  let failed = 0;
  let removed = 0;
  let lastError = "";

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          body,
          { TTL: 60 * 60 * 6, urgency: "high" },
        );
        delivered += 1;
        await supabaseAdmin
          .from("push_subscriptions")
          .update({ last_success_at: new Date().toISOString(), failure_count: 0 })
          .eq("subscription_id", sub.subscription_id);
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        // 404/410 = the device unsubscribed or the subscription expired.
        if (statusCode === 404 || statusCode === 410 || sub.failure_count + 1 >= MAX_FAILURES) {
          removed += 1;
          await supabaseAdmin
            .from("push_subscriptions")
            .delete()
            .eq("subscription_id", sub.subscription_id);
          if (statusCode === 404 || statusCode === 410) return;
        } else {
          await supabaseAdmin
            .from("push_subscriptions")
            .update({
              last_failure_at: new Date().toISOString(),
              failure_count: sub.failure_count + 1,
            })
            .eq("subscription_id", sub.subscription_id);
        }
        failed += 1;
        lastError = err instanceof Error ? err.message : String(err);
      }
    }),
  );

  if (delivered === 0 && failed > 0) return { ok: false, error: lastError, failed, removed };
  return { ok: true, delivered, failed, removed };
}
