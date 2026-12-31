import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { meetings, members } from "@/db/schema";
import { createGoogleCalendarEvent, updateGoogleCalendarEvent } from "@/lib/google-calendar";
import { GoogleCalendarError } from "@/lib/google-calendar-errors";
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

  const [[created]] = await db.batch([
    db.insert(meetings).values({
    memberId,
    owner: value(form, "owner") || operatorName,
    meetingType: value(form, "meetingType") || "定例",
    scheduledAt,
    note: value(form, "note"),
    createdAt: new Date().toISOString(),
    }).returning({ id: meetings.id }),
    db.update(members).set({ nextMeetingAt: scheduledAt.slice(0, 10) }).where(eq(members.id, memberId)),
  ]);

  if (form.get("syncToGoogle") === "on") {
    try {
      await syncMeeting(created.id);
    } catch (error) {
      return {
        id: created.id,
        syncWarning: error instanceof GoogleCalendarError ? error.problem : "sync-error",
      };
    }
  }

  return { id: created.id };
}

export async function syncMeeting(id: number) {
  const db = getDb();
  const row = await db.select({ meeting: meetings, member: members }).from(meetings)
    .innerJoin(members, eq(meetings.memberId, members.id)).where(eq(meetings.id, id)).get();
  if (!row) throw new Error("1on1予定が見つかりません");
  if (row.meeting.googleEventId && row.meeting.googleSyncStatus === "同期済み") return;
  try {
    const important = ["重要", "大事なmt"].includes(row.meeting.meetingType);
    const meetingType = important ? "重要" : ["通常", "簡単なmt"].includes(row.meeting.meetingType) ? "通常" : "定例";
    const eventInput = {
      title: `【NEXUS 1on1】${row.member.name} × ${row.meeting.owner}`,
      description: `${meetingType}\n${row.meeting.note}`.trim(),
      start: row.meeting.scheduledAt,
      createMeet: important,
      colorId: important ? "11" : "8",
    };
    const event = row.meeting.googleEventId
      ? await updateGoogleCalendarEvent(row.meeting.googleEventId, eventInput)
      : await createGoogleCalendarEvent(eventInput);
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

export async function updateMeeting(form: FormData) {
  await requireNexusSession();
  const id = Number(value(form, "id"));
  const scheduledAt = value(form, "scheduledAt");
  if (!id || !scheduledAt) throw new Error("予定と日時は必須です");

  const db = getDb();
  const current = await db.select().from(meetings).where(eq(meetings.id, id)).get();
  if (!current) throw new Error("1on1予定が見つかりません");

  await db.batch([
    db.update(meetings).set({
    owner: value(form, "owner") || current.owner,
    meetingType: value(form, "meetingType") || current.meetingType,
    scheduledAt,
    note: value(form, "note"),
    googleSyncStatus: current.googleEventId ? "更新待ち" : "未同期",
    }).where(eq(meetings.id, id)),
    db.update(members).set({ nextMeetingAt: scheduledAt.slice(0, 10) }).where(eq(members.id, current.memberId)),
  ]);
}
