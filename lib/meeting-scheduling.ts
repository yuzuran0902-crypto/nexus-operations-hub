import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { meetings, members } from "@/db/schema";
import { createGoogleCalendarEvent } from "@/lib/google-calendar";
import { requireNexusSession } from "@/lib/nexus-auth";

const value = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

export async function createMeeting(form: FormData) {
  const operatorName = await requireNexusSession();
  const memberId = Number(value(form, "memberId"));
  const scheduledAt = value(form, "scheduledAt");
  if (!memberId || !scheduledAt) throw new Error("メンバーと日時は必須です");

  const db = getDb();
  const member = await db.select({ id: members.id }).from(members).where(eq(members.id, memberId)).get();
  if (!member) throw new Error("対象メンバーが見つかりません");

  const [created] = await db.insert(meetings).values({
    memberId,
    owner: value(form, "owner") || operatorName,
    meetingType: value(form, "meetingType") || "定例",
    scheduledAt,
    note: value(form, "note"),
    createdAt: new Date().toISOString(),
  }).returning({ id: meetings.id });

  await db.update(members).set({ nextMeetingAt: scheduledAt.slice(0, 10) }).where(eq(members.id, memberId));

  if (form.get("syncToGoogle") === "on") {
    try {
      await syncMeeting(created.id);
    } catch {
      // 1on1本体は保存済み。Google側だけ失敗した場合は一覧から再試行できる。
    }
  }

  return created.id;
}

export async function syncMeeting(id: number) {
  const db = getDb();
  const row = await db.select({ meeting: meetings, member: members }).from(meetings)
    .innerJoin(members, eq(meetings.memberId, members.id)).where(eq(meetings.id, id)).get();
  if (!row) throw new Error("1on1予定が見つかりません");
  try {
    const event = await createGoogleCalendarEvent({
      title: `【NEXUS 1on1】${row.member.name} × ${row.meeting.owner}`,
      description: `${row.meeting.meetingType}\n${row.meeting.note}`.trim(),
      start: row.meeting.scheduledAt,
      createMeet: row.meeting.meetingType === "大事なmt",
      colorId: row.meeting.meetingType === "大事なmt" ? "11" : row.meeting.meetingType === "簡単なmt" ? "5" : "8",
    });
    await db.update(meetings).set({
      googleEventId: event.id,
      googleEventUrl: event.htmlLink,
      googleMeetUrl: event.hangoutLink || null,
      googleSyncStatus: "同期済み",
      googleSyncedAt: new Date().toISOString(),
    }).where(eq(meetings.id, id));
  } catch (error) {
    await db.update(meetings).set({ googleSyncStatus: "同期エラー" }).where(eq(meetings.id, id));
    throw error;
  }
}
