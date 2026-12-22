"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { actions, followTasks, meetingNotes, meetings, members, projectMembers, projects, settings } from "@/db/schema";
import { and, asc, eq, ne } from "drizzle-orm";
import { createGoogleCalendarEvent, deleteGoogleCalendarEvent, updateGoogleCalendarEvent } from "@/lib/google-calendar";
import { requireNexusSession } from "@/lib/nexus-auth";
import { createMeeting, syncMeeting } from "@/lib/meeting-scheduling";

const value = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const selectedMemberIds = (form: FormData) => [...new Set([
  ...form.getAll("memberIds"),
  form.get("memberId"),
].map(Number).filter(Boolean))];

const normalizeMemberName = (name: string) => name
  .normalize("NFKC")
  .replace(/\s/g, "")
  .replace(/[ァ-ヶ]/g, character => String.fromCharCode(character.charCodeAt(0) - 0x60));

const defaultNaOwnerByMember: Record<string, string> = {
  かずよ: "奥歯",
  なすら: "奥歯",
  あふち: "おべんじょ",
  がるち: "おべんじょ",
  ののか: "ぼるで",
  ふぃー: "ぼるで",
  こっしー: "ティーバー",
  おぱんちゅ: "ティーバー",
  おーた: "カタナ",
  むった: "カタナ",
  わーす: "ハム",
  えらー: "ハム",
  あとも: "あかね",
  はふ: "あかね",
  きさき: "血反吐",
  じゅんた: "血反吐",
  いお: "血反吐",
};

async function naOwnersForMembers(memberIds: number[], fallbackOwner: string) {
  const traineeMembers = await getDb().select({ id: members.id, name: members.name })
    .from(members).where(eq(members.category, "研修生"));
  const allSelected = traineeMembers.length > 0 && traineeMembers.every(member => memberIds.includes(member.id));
  return new Map(memberIds.map(memberId => {
    const member = traineeMembers.find(item => item.id === memberId);
    const defaultOwner = member ? defaultNaOwnerByMember[normalizeMemberName(member.name)] : undefined;
    return [memberId, allSelected && defaultOwner ? defaultOwner : fallbackOwner];
  }));
}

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
  await createMeeting(form);
  revalidatePath("/");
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
  const db = getDb();
  const meeting = await db.select().from(meetings).where(eq(meetings.id, id)).get();
  if (!meeting) throw new Error("1on1予定が見つかりません");
  if (meeting.googleEventId) await deleteGoogleCalendarEvent(meeting.googleEventId);
  await db.update(meetings).set({ status: "キャンセル" }).where(eq(meetings.id, id));
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
  const remaining = await db.select({ scheduledAt: meetings.scheduledAt }).from(meetings)
    .where(and(eq(meetings.memberId, meeting.memberId), ne(meetings.status, "キャンセル")))
    .orderBy(asc(meetings.scheduledAt));
  const nextMeetingAt = remaining.find(item => item.scheduledAt.slice(0, 10) >= today)?.scheduledAt.slice(0, 10) ?? null;
  await db.update(members).set({ nextMeetingAt }).where(eq(members.id, meeting.memberId));
  revalidatePath("/");
}

export async function addAction(form: FormData) {
  await requireNexusSession();
  const memberIds = selectedMemberIds(form);
  const content = value(form, "content");
  if (!memberIds.length || !content) throw new Error("メンバーと内容は必須です");
  const assigneeName = value(form, "assigneeName");
  const ownerByMember = await naOwnersForMembers(memberIds, assigneeName);
  const createdAt = new Date().toISOString();
  const db = getDb();
  for (let index = 0; index < memberIds.length; index += 8) {
    await db.insert(actions).values(memberIds.slice(index, index + 8).map(memberId => ({
      memberId,
      content,
      assigneeType: value(form, "assigneeType"),
      assigneeName: ownerByMember.get(memberId) || assigneeName,
      dueAt: value(form, "dueAt") || null,
      createdAt,
    })));
  }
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

export async function updateOwnOperatorProfile(form: FormData) {
  const operatorName = await requireNexusSession();
  const db = getDb();
  const profile = await db.select({ id: members.id }).from(members)
    .where(and(eq(members.name, operatorName), eq(members.category, "準運営"))).get();
  if (!profile) throw new Error("準運営プロフィールが見つかりません");
  await db.update(members).set({
    avatarEmoji: value(form, "avatarEmoji"),
    challenges: value(form, "strengths"),
  }).where(eq(members.id, profile.id));
  revalidatePath("/");
}

export async function addFollowTask(form: FormData) {
  const operatorName = await requireNexusSession();
  const memberIds = selectedMemberIds(form);
  const content = value(form, "content");
  if (!memberIds.length || !content) throw new Error("対象メンバーと対応内容は必須です");
  const fallbackOwner = value(form, "operator") || operatorName;
  const ownerByMember = await naOwnersForMembers(memberIds, fallbackOwner);
  const createdAt = new Date().toISOString();
  const db = getDb();
  for (let index = 0; index < memberIds.length; index += 8) {
    await db.insert(followTasks).values(memberIds.slice(index, index + 8).map(memberId => ({
      memberId, operator: ownerByMember.get(memberId) || fallbackOwner, content,
      scheduledAt: value(form, "scheduledAt") || null, kind: value(form, "kind") || "通常フォロー",
      status: value(form, "status") || "未対応", projectId: Number(value(form, "projectId")) || null,
      memo: value(form, "memo"), createdAt,
    })));
  }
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
  if (row.project.googleEventId && row.project.googleSyncStatus === "同期済み") return;
  try {
    const eventLabel = row.project.eventAudience === "NEXUS全体" ? "NEXUS全体" : row.lead.name;
    const eventInput = {
      title: `【${eventLabel}イベント】${row.project.name}`,
      description: `${row.project.summary}\n区分：${row.project.eventType}\n表示対象：${row.project.eventAudience}\n主担当：${row.lead.name}\n担当準運営：${row.project.operator}`.trim(),
      start: row.project.targetAt.slice(0, 10),
      allDay: true,
      colorId: row.project.eventType === "外部イベント" ? "3" : "10",
    };
    const event = row.project.googleEventId
      ? await updateGoogleCalendarEvent(row.project.googleEventId, eventInput)
      : await createGoogleCalendarEvent(eventInput);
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
  const current = await getDb().select().from(projects).where(eq(projects.id, id)).get();
  await getDb().update(projects).set({
    name: value(form, "name"), summary: value(form, "summary"), leadMemberId: Number(value(form, "leadMemberId")),
    eventAudience: value(form, "eventAudience") || "主担当メンバー",
    eventType: value(form, "eventType") || "内部イベント",
    operator: value(form, "operator"), status: value(form, "status"), progress: value(form, "progress"),
    nextStep: value(form, "nextStep"), targetAt: value(form, "targetAt") || null,
    proposalUrl: value(form, "proposalUrl"), resourceUrl: value(form, "resourceUrl"),
    relatedMeetingNoteId: Number(value(form, "relatedMeetingNoteId")) || null,
    googleSyncStatus: current?.googleEventId ? "更新待ち" : "未同期",
    updatedAt: new Date().toISOString(),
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
