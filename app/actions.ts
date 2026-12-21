"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { actions, followTasks, meetingNotes, meetings, members, projectMembers, projects, settings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { createGoogleCalendarEvent } from "@/lib/google-calendar";
import { requireNexusSession } from "@/lib/nexus-auth";

const value = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

export async function addMember(form: FormData) {
  await requireNexusSession();
  const name = value(form, "name");
  if (!name) throw new Error("名前は必須です");
  const category = value(form, "category") || "研修生";
  await getDb().insert(members).values({
    name,
    discordId: value(form, "discordId"),
    accountId: value(form, "accountId") || null,
    avatarEmoji: value(form, "avatarEmoji"),
    role: category,
    team: category === "準運営" ? "運営" : "研修",
    owner: value(form, "owner") || "未割当",
    status: value(form, "status") || "活動中",
    category,
    followStatus: value(form, "followStatus") || "定期的な1on1は不要",
    interests: value(form, "interests"),
    challenges: value(form, "challenges"),
    recentUpdate: value(form, "recentUpdate"),
    privateNote: "",
    createdAt: new Date().toISOString(),
  });
  revalidatePath("/");
}

export async function addMeeting(form: FormData) {
  const operatorName = await requireNexusSession();
  const memberId = Number(value(form, "memberId"));
  const scheduledAt = value(form, "scheduledAt");
  if (!memberId || !scheduledAt) throw new Error("メンバーと日時は必須です");
  const db = getDb();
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
  revalidatePath("/");
}

async function syncMeeting(id: number) {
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

export async function syncMeetingToGoogle(form: FormData) {
  await requireNexusSession();
  const id = Number(value(form, "id"));
  if (!id) throw new Error("1on1予定が見つかりません");
  try {
    await syncMeeting(id);
  } catch {
    // 同期状態は「同期エラー」に更新済み。画面を壊さず再試行できるようにする。
  }
  revalidatePath("/");
}

export async function cancelMeeting(form: FormData) {
  await requireNexusSession();
  const id = Number(value(form, "id"));
  if (!id) throw new Error("1on1予定が見つかりません");
  await getDb().update(meetings).set({ status: "キャンセル" }).where(eq(meetings.id, id));
  revalidatePath("/");
}

export async function addAction(form: FormData) {
  await requireNexusSession();
  const memberId = Number(value(form, "memberId"));
  const content = value(form, "content");
  if (!memberId || !content) throw new Error("メンバーと内容は必須です");
  await getDb().insert(actions).values({
    memberId,
    content,
    assigneeType: value(form, "assigneeType"),
    assigneeName: value(form, "assigneeName"),
    dueAt: value(form, "dueAt") || null,
    createdAt: new Date().toISOString(),
  });
  revalidatePath("/");
}

export async function addMeetingNote(form: FormData) {
  await requireNexusSession();
  const memberId = Number(value(form, "memberId"));
  const heldAt = value(form, "heldAt");
  if (!memberId || !heldAt) throw new Error("メンバーと実施日は必須です");
  await getDb().insert(meetingNotes).values({
    memberId,
    heldAt,
    recentState: value(form, "recentState"),
    topics: value(form, "topics"),
    concerns: value(form, "concerns"),
    positives: value(form, "positives"),
    otherNote: value(form, "otherNote"),
    recorder: value(form, "recorder"),
    memberAction: value(form, "memberAction"),
    operatorAction: value(form, "operatorAction"),
    transcriptText: value(form, "transcriptText"),
    externalUrl: value(form, "externalUrl"),
    createdAt: new Date().toISOString(),
  });
  await getDb().update(members).set({ lastMeetingAt: heldAt }).where(eq(members.id, memberId));
  revalidatePath("/");
}

export async function updateMeetingNote(form: FormData) {
  await requireNexusSession();
  const id = Number(value(form, "id"));
  const memberId = Number(value(form, "memberId"));
  const heldAt = value(form, "heldAt");
  await getDb().update(meetingNotes).set({
    heldAt, recentState: value(form, "recentState"), topics: value(form, "topics"),
    concerns: value(form, "concerns"), positives: value(form, "positives"), otherNote: value(form, "otherNote"),
    recorder: value(form, "recorder"), memberAction: value(form, "memberAction"), operatorAction: value(form, "operatorAction"),
    transcriptText: value(form, "transcriptText"), externalUrl: value(form, "externalUrl"),
  }).where(eq(meetingNotes.id, id));
  await getDb().update(members).set({ lastMeetingAt: heldAt }).where(eq(members.id, memberId));
  revalidatePath("/");
}

export async function updateMember(form: FormData) {
  await requireNexusSession();
  const id = Number(value(form, "id"));
  if (!id) throw new Error("メンバーが見つかりません");
  const category = value(form, "category") || "研修生";
  await getDb().update(members).set({
    name: value(form, "name"), discordId: value(form, "discordId"), accountId: value(form, "accountId") || null,
    avatarEmoji: value(form, "avatarEmoji"), category,
    role: category, team: category === "準運営" ? "運営" : "研修",
    owner: value(form, "owner") || "未割当", status: value(form, "status") || "活動中",
    followStatus: value(form, "followStatus") || "定期的な1on1は不要",
    interests: value(form, "interests"), challenges: value(form, "challenges"),
    recentUpdate: value(form, "recentUpdate"), privateNote: value(form, "privateNote"),
  }).where(eq(members.id, id));
  revalidatePath("/");
}

export async function addFollowTask(form: FormData) {
  const operatorName = await requireNexusSession();
  const memberId = Number(value(form, "memberId"));
  const content = value(form, "content");
  if (!memberId || !content) throw new Error("対象メンバーと対応内容は必須です");
  await getDb().insert(followTasks).values({
    memberId, operator: value(form, "operator") || operatorName, content,
    scheduledAt: value(form, "scheduledAt") || null, kind: value(form, "kind") || "通常フォロー",
    status: value(form, "status") || "未対応", projectId: Number(value(form, "projectId")) || null,
    memo: value(form, "memo"), createdAt: new Date().toISOString(),
  });
  revalidatePath("/");
}

export async function updateFollowTask(form: FormData) {
  await requireNexusSession();
  const id = Number(value(form, "id"));
  await getDb().update(followTasks).set({ status: value(form, "status") }).where(eq(followTasks.id, id));
  revalidatePath("/");
}

export async function addProject(form: FormData) {
  const operatorName = await requireNexusSession();
  const leadMemberId = Number(value(form, "leadMemberId"));
  const name = value(form, "name");
  if (!leadMemberId || !name) throw new Error("企画名と主担当は必須です");
  const now = new Date().toISOString();
  const db = getDb();
  const [created] = await db.insert(projects).values({
    name, summary: value(form, "summary"), leadMemberId, operator: value(form, "operator") || operatorName,
    eventAudience: value(form, "eventAudience") || "主担当メンバー",
    eventType: value(form, "eventType") || "内部イベント",
    status: value(form, "status") || "アイデア", progress: value(form, "progress"), nextStep: value(form, "nextStep"),
    targetAt: value(form, "targetAt") || null, proposalUrl: value(form, "proposalUrl"), resourceUrl: value(form, "resourceUrl"),
    relatedMeetingNoteId: Number(value(form, "relatedMeetingNoteId")) || null, updatedAt: now, createdAt: now,
  }).returning({ id: projects.id });
  const ids = [...new Set([leadMemberId, ...form.getAll("memberIds").map(Number).filter(Boolean)])];
  if (ids.length) await db.insert(projectMembers).values(ids.map(memberId => ({ projectId: created.id, memberId })));
  if (form.get("syncToGoogle") === "on" && value(form, "targetAt")) await syncProject(created.id);
  revalidatePath("/");
}

async function syncProject(id: number) {
  const db = getDb();
  const row = await db.select({ project: projects, lead: members }).from(projects)
    .innerJoin(members, eq(projects.leadMemberId, members.id)).where(eq(projects.id, id)).get();
  if (!row || !row.project.targetAt) throw new Error("開催日が設定された企画・イベントが見つかりません");
  try {
    const eventLabel = row.project.eventAudience === "NEXUS全体" ? "NEXUS全体" : row.lead.name;
    const event = await createGoogleCalendarEvent({
      title: `【${eventLabel}イベント】${row.project.name}`,
      description: `${row.project.summary}\n区分：${row.project.eventType}\n表示対象：${row.project.eventAudience}\n主担当：${row.lead.name}\n担当準運営：${row.project.operator}`.trim(),
      start: row.project.targetAt.slice(0, 10),
      allDay: true,
      colorId: row.project.eventType === "外部イベント" ? "3" : "10",
    });
    await db.update(projects).set({
      googleEventId: event.id,
      googleEventUrl: event.htmlLink,
      googleSyncStatus: "同期済み",
      googleSyncedAt: new Date().toISOString(),
    }).where(eq(projects.id, id));
  } catch (error) {
    await db.update(projects).set({ googleSyncStatus: "同期エラー" }).where(eq(projects.id, id));
    throw error;
  }
}

export async function syncProjectToGoogle(form: FormData) {
  await requireNexusSession();
  const id = Number(value(form, "id"));
  if (!id) throw new Error("企画・イベントが見つかりません");
  await syncProject(id);
  revalidatePath("/");
}

export async function updateProject(form: FormData) {
  await requireNexusSession();
  const id = Number(value(form, "id"));
  await getDb().update(projects).set({
    name: value(form, "name"), summary: value(form, "summary"), leadMemberId: Number(value(form, "leadMemberId")),
    eventAudience: value(form, "eventAudience") || "主担当メンバー",
    eventType: value(form, "eventType") || "内部イベント",
    operator: value(form, "operator"), status: value(form, "status"), progress: value(form, "progress"),
    nextStep: value(form, "nextStep"), targetAt: value(form, "targetAt") || null,
    proposalUrl: value(form, "proposalUrl"), resourceUrl: value(form, "resourceUrl"),
    relatedMeetingNoteId: Number(value(form, "relatedMeetingNoteId")) || null, updatedAt: new Date().toISOString(),
  }).where(eq(projects.id, id));
  await getDb().delete(projectMembers).where(eq(projectMembers.projectId, id));
  const ids = [...new Set([Number(value(form, "leadMemberId")), ...form.getAll("memberIds").map(Number).filter(Boolean)])].filter(Boolean);
  if (ids.length) await getDb().insert(projectMembers).values(ids.map(memberId => ({ projectId: id, memberId })));
  revalidatePath("/");
}

export async function updateSettings(form: FormData) {
  await requireNexusSession();
  const staleDays = Math.min(365, Math.max(7, Number(value(form, "staleDays")) || 30));
  await getDb().update(settings).set({ staleDays, updatedAt: new Date().toISOString() }).where(eq(settings.id, 1));
  revalidatePath("/");
}
