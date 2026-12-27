import { and, eq, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { meetingNoteDrafts, meetingNotes, meetings, members } from "@/db/schema";
import { isNoteDraftId } from "@/lib/meeting-note-drafts";
import { getNexusSessionName } from "@/lib/nexus-auth";

export async function POST(request: Request) {
  const wantsJson = request.headers.get("accept") === "application/json";
  const notesUrl = new URL("/?view=notes", request.url);
  const fail = (error: string, status: number) => {
    if (wantsJson) return Response.json({ error }, { status });
    notesUrl.searchParams.set("saveError", "note");
    return Response.redirect(notesUrl, 303);
  };

  const origin = request.headers.get("origin");
  if (origin && origin !== notesUrl.origin) return fail("アプリの画面を開き直して保存してください。", 403);

  try {
    const operator = await getNexusSessionName();
    if (!operator) {
      return fail("ログインの有効期限が切れました。別のタブでログインしてから、もう一度保存してください。", 401);
    }

    const form = await request.formData();
    const value = (key: string) => String(form.get(key) ?? "").trim();
    const draftId = value("draftId");
    if (form.has("draftOwner") && value("draftOwner") !== operator) {
      return fail("ログイン中の名前が変わっています。元の名前で入り直してください。", 403);
    }
    const heldAt = value("heldAt");
    const date = new Date(heldAt);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(heldAt) ||
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== heldAt
    ) {
      return fail("実施日を確認してください。", 400);
    }

    const externalUrl = value("externalUrl");
    if (externalUrl && !/^https?:\/\//i.test(externalUrl)) {
      return fail("外部議事録URLは http または https で始まるリンクを入力してください。", 400);
    }
    const record = {
      heldAt,
      recentState: value("recentState"),
      topics: value("topics"),
      concerns: value("concerns"),
      positives: value("positives"),
      otherNote: value("otherNote"),
      recorder: value("recorder") || operator,
      memberAction: value("memberAction"),
      operatorAction: value("operatorAction"),
      transcriptText: value("transcriptText"),
      externalUrl,
    };

    const db = getDb();
    if (draftId) {
      if (!isNoteDraftId(draftId)) return fail("下書きを開き直してください。", 400);
      const draft = await db.select({ owner: meetingNoteDrafts.owner, closed: meetingNoteDrafts.closed })
        .from(meetingNoteDrafts).where(eq(meetingNoteDrafts.id, draftId)).get();
      if (draft && (draft.owner !== operator || draft.closed)) {
        return fail("この下書きはすでに保存されています。面談記録一覧をご確認ください。", 409);
      }
    }
    const editing = form.has("id");
    const previous = editing
      ? await db.select().from(meetingNotes).where(eq(meetingNotes.id, Number(value("id")) || 0)).get()
      : undefined;
    if (editing && !previous) return fail("編集する面談記録が見つかりません。", 404);

    const meetingId = !editing && form.has("meetingId") ? Number(value("meetingId")) : null;
    const meeting = meetingId
      ? await db.select({ memberId: meetings.memberId }).from(meetings)
        .where(and(eq(meetings.id, meetingId), ne(meetings.status, "キャンセル"))).get()
      : undefined;
    if (!editing && form.has("meetingId") && !meeting) {
      return fail("関連する1on1予定が見つかりません。", 404);
    }

    const memberId = previous?.memberId ?? meeting?.memberId ?? Number(value("memberId"));
    if (!Number.isSafeInteger(memberId) || memberId < 1) {
      return fail("対象メンバーを選んでください。", 400);
    }
    const member = previous ?? await db.select({ id: members.id })
      .from(members).where(eq(members.id, memberId)).get();
    if (!member) {
      return fail("対象メンバーが見つかりません。", 400);
    }
    const saveRecord = previous
      ? db.update(meetingNotes).set(record).where(eq(meetingNotes.id, previous.id)).returning({ id: meetingNotes.id })
      : db.insert(meetingNotes).values({ ...record, memberId, meetingId, createdAt: new Date().toISOString() }).returning({ id: meetingNotes.id });
    const latestDate = sql<string>`(SELECT max(${meetingNotes.heldAt}) FROM ${meetingNotes} WHERE ${meetingNotes.memberId} = ${memberId})`;
    const closedDraft = draftId ? db.insert(meetingNoteDrafts).values({
      id: draftId,
      owner: operator,
      fields: {},
      revision: 0,
      updatedAt: new Date().toISOString(),
      closed: true,
    }).onConflictDoUpdate({
      target: meetingNoteDrafts.id,
      set: { closed: true, fields: {} },
      setWhere: eq(meetingNoteDrafts.owner, operator),
    }) : undefined;
    const [saved] = await db.batch([
      saveRecord,
      db.update(members).set({
        lastMeetingAt: sql`CASE
          WHEN ${members.lastMeetingAt} > ${latestDate}
            AND ${members.lastMeetingAt} <> ${previous?.heldAt ?? ""}
          THEN ${members.lastMeetingAt}
          ELSE ${latestDate}
        END`,
      }).where(eq(members.id, memberId)),
      ...(closedDraft ? [closedDraft] : []),
    ]);
    const note = saved[0];
    if (!note) return fail("編集する面談記録が見つかりません。", 404);

    notesUrl.searchParams.set("note", String(note.id));
    notesUrl.searchParams.set("saved", "note");
    return wantsJson
      ? Response.json({ location: notesUrl.pathname + notesUrl.search })
      : Response.redirect(notesUrl, 303);
  } catch (error) {
    console.error("Failed to save meeting note", error instanceof Error ? error.name : "UnknownError");
    return fail("面談記録を保存できませんでした。もう一度お試しください。", 500);
  }
}
