import { NextResponse } from "next/server";
import { getAuthenticatedEntrant } from "@/lib/draftAuth";
import { getErrorMessage } from "@/lib/error";
import { canonicalEntrantId } from "@/lib/nflPickem";
import { sendPushToEntrant } from "@/lib/notifications/webPush";
import { pushTest } from "@/lib/notifications/pushTemplates";

export const revalidate = 0;

// POST /api/push/test — sends a test push to every device of the signed-in person.
//
// It targets the same entrant row real Pick'em reminders do (the season
// member picks are filed under), not just the account signed in on this
// phone. Otherwise a test could pass while every real reminder found no
// device — which is exactly how a "the test works but I never get anything"
// report happens.
export async function POST() {
  try {
    const session = await getAuthenticatedEntrant();
    if (!session) return NextResponse.json({ error: "auth required" }, { status: 401 });

    const target = await canonicalEntrantId(session.entrant.entrant_id, session.entrant.entrant_name);
    const result = await sendPushToEntrant(target, pushTest(session.entrant.entrant_name));
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to send test push") },
      { status: 500 },
    );
  }
}
