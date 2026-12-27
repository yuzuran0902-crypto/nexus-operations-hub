import { and, eq, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { meetingNoteDrafts } from "@/db/schema";
import { isNoteDraftId, noteDraftFields } from "@/lib/meeting-note-drafts";
import { getNexusSessionName } from "@/lib/nexus-auth";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return new Response(null, { status: 403 });

  try {
    const owner = await getNexusSessionName();
    if (!owner) return new Response(null, { status: 401 });
    const { id, revision, fields, owner: formOwner } = await request.json<{
      id?: unknown;
      revision?: unknown;
      fields?: Record<string, unknown>;
      owner?: unknown;
    }>();
    if (formOwner !== owner) return new Response(null, { status: 403 });
    if (!isNoteDraftId(id) || typeof revision !== "number" ||
      !Number.isSafeInteger(revision) || revision < 1 || !fields || typeof fields !== "object") {
      return new Response(null, { status: 400 });
    }
    const data: Record<string, string> = {};
    for (const field of noteDraftFields) {
      if (typeof fields[field] === "string") data[field] = fields[field];
    }
    if (new TextEncoder().encode(JSON.stringify(data)).length > 750_000) {
      return new Response(null, { status: 413 });
    }
    const record = { fields: data, revision, updatedAt: new Date().toISOString() };
    const db = getDb();
    const [saved] = await db.insert(meetingNoteDrafts).values({ id, owner, ...record })
      .onConflictDoUpdate({
        target: meetingNoteDrafts.id,
        set: record,
        setWhere: and(
          eq(meetingNoteDrafts.owner, owner),
          eq(meetingNoteDrafts.closed, false),
          lt(meetingNoteDrafts.revision, revision),
        ),
      })
      .returning({ id: meetingNoteDrafts.id });
    if (saved) return new Response(null, { status: 204 });

    const current = await db.select({ closed: meetingNoteDrafts.closed, revision: meetingNoteDrafts.revision })
      .from(meetingNoteDrafts)
      .where(and(eq(meetingNoteDrafts.id, id), eq(meetingNoteDrafts.owner, owner))).get();
    return new Response(null, { status: current && !current.closed && current.revision === revision ? 204 : 409 });
  } catch (error) {
    console.error("Failed to autosave meeting note", error instanceof Error ? error.name : "UnknownError");
    return new Response(null, { status: 500 });
  }
}
