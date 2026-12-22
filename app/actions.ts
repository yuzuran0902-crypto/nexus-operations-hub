"use server";

import { revalidatePath } from "next/cache";
import { env } from "cloudflare:workers";
import { getDb } from "@/db";
import {
  actions,
  followTasks,
  meetingNotes,
  meetings,
  members,
  projectMembers,
  projects,
  settings,
} from "@/db/schema";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import {
  createGoogleCalendarEvent,
  deleteGoogleCalendarEvent,
  updateGoogleCalendarEvent,
} from "@/lib/google-calendar";
import { requireNexusSession } from "@/lib/nexus-auth";
import { createMeeting, syncMeeting } from "@/lib/meeting-scheduling";

const value = (form: FormData, key: string) =>
  String(form.get(key) ?? "").trim();

export async function addMember(form: FormData) {
  await requireNexusSession();
  const name = value(form, "name");
  if (!name) throw new Error("名前は必須です");
  const category = value(form, "category") || "研修生";
  await getDb()
    .insert(members)
    .values({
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
  const meeting = await db
    .select()
    .from(meetings)
    .where(eq(meetings.id, id))
    .get();
  if (!meeting) throw new Error("1on1予定が見つかりません");
  if (meeting.googleEventId)
    await deleteGoogleCalendarEvent(meeting.googleEventId);
  await db
    .update(meetings)
    .set({ status: "キャンセル" })
    .where(eq(meetings.id, id));
  const today = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Asia/Tokyo",
  });
  const remaining = await db
    .select({ scheduledAt: meetings.scheduledAt })
    .from(meetings)
    .where(
      and(
        eq(meetings.memberId, meeting.memberId),
        ne(meetings.status, "キャンセル"),
      ),
    )
    .orderBy(asc(meetings.scheduledAt));
  const nextMeetingAt =
    remaining
      .find((item) => item.scheduledAt.slice(0, 10) >= today)
      ?.scheduledAt.slice(0, 10) ?? null;
  await db
    .update(members)
    .set({ nextMeetingAt })
    .where(eq(members.id, meeting.memberId));
  revalidatePath("/");
}

export async function addMeetingNote(form: FormData) {
  await requireNexusSession();
  const memberId = Number(value(form, "memberId"));
  const heldAt = value(form, "heldAt");
  if (!memberId || !heldAt) throw new Error("メンバーと実施日は必須です");
  await getDb()
    .insert(meetingNotes)
    .values({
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
  await getDb()
    .update(members)
    .set({ lastMeetingAt: heldAt })
    .where(eq(members.id, memberId));
  revalidatePath("/");
}

export async function updateMeetingNote(form: FormData) {
  await requireNexusSession();
  const id = Number(value(form, "id"));
  const memberId = Number(value(form, "memberId"));
  const heldAt = value(form, "heldAt");
  await getDb()
    .update(meetingNotes)
    .set({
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
    })
    .where(eq(meetingNotes.id, id));
  await getDb()
    .update(members)
    .set({ lastMeetingAt: heldAt })
    .where(eq(members.id, memberId));
  revalidatePath("/");
}

export async function updateMember(form: FormData) {
  await requireNexusSession();
  const id = Number(value(form, "id"));
  if (!id) throw new Error("メンバーが見つかりません");
  const category = value(form, "category") || "研修生";
  await getDb()
    .update(members)
    .set({
      name: value(form, "name"),
      discordId: value(form, "discordId"),
      accountId: value(form, "accountId") || null,
      avatarEmoji: value(form, "avatarEmoji"),
      category,
      role: category,
      team: category === "準運営" ? "運営" : "研修",
      owner: value(form, "owner") || "未割当",
      status: value(form, "status") || "活動中",
      followStatus: value(form, "followStatus") || "定期的な1on1は不要",
      interests: value(form, "interests"),
      challenges: value(form, "challenges"),
      recentUpdate: value(form, "recentUpdate"),
      privateNote: value(form, "privateNote"),
    })
    .where(eq(members.id, id));
  revalidatePath("/");
}

export async function updateMemberOwner(form: FormData) {
  await requireNexusSession();
  const id = Number(value(form, "id"));
  const owner = value(form, "owner");
  if (!id || !owner) throw new Error("研修生と担当準運営を選択してください");
  await getDb().update(members).set({ owner }).where(eq(members.id, id));
  revalidatePath("/");
}

export async function archiveMember(form: FormData) {
  await requireNexusSession();
  const id = Number(value(form, "id"));
  if (!id) throw new Error("研修生が見つかりません");
  const member = await getDb()
    .select({ category: members.category })
    .from(members)
    .where(eq(members.id, id))
    .get();
  if (!member || member.category !== "研修生")
    throw new Error("削除できるのは研修生だけです");
  await getDb()
    .update(members)
    .set({
      status: "活動終了",
      followStatus: "定期的な1on1は不要",
      nextMeetingAt: null,
    })
    .where(eq(members.id, id));
  revalidatePath("/");
}

function actionIds(form: FormData) {
  return [
    ...new Set(value(form, "actionIds").split(",").map(Number).filter(Boolean)),
  ];
}

function legacyActionGroups(form: FormData) {
  try {
    const parsed = JSON.parse(value(form, "legacyGroups")) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .slice(0, 20)
      .map((group) => {
        if (!group || typeof group !== "object") return null;
        const candidate = group as { title?: unknown; ids?: unknown };
        const title = String(candidate.title ?? "")
          .trim()
          .slice(0, 200);
        const ids = Array.isArray(candidate.ids)
          ? [...new Set(candidate.ids.map(Number).filter(Boolean))].slice(
              0,
              500,
            )
          : [];
        return title && ids.length ? { title, ids } : null;
      })
      .filter((group): group is { title: string; ids: number[] } =>
        Boolean(group),
      );
  } catch {
    return [];
  }
}

async function normalizeLegacySiblings(form: FormData, selectedIds: number[]) {
  const groups = legacyActionGroups(form);
  if (!groups.length) return "";
  const selected = new Set(selectedIds);
  const db = getDb();
  const now = new Date().toISOString();
  let selectedGroupId = "";
  for (const group of groups) {
    const groupId = `legacy-${crypto.randomUUID()}`;
    if (group.ids.some((id) => selected.has(id))) {
      selectedGroupId = groupId;
      continue;
    }
    await db
      .update(actions)
      .set({
        groupId,
        title: group.title,
        details: "",
        content: group.title,
        updatedAt: now,
      })
      .where(inArray(actions.id, group.ids));
  }
  return selectedGroupId;
}

function storedNaImageKey(url: string) {
  if (!url.startsWith("/api/na/image?")) return "";
  try {
    const key =
      new URL(url, "https://nexus.local").searchParams.get("key") ?? "";
    return key.startsWith("na-results/") && !key.includes("..") ? key : "";
  } catch {
    return "";
  }
}

async function removeStoredNaImages(urls: string[]) {
  if (!env.BUCKET) return;
  await Promise.all(
    [...new Set(urls.map(storedNaImageKey).filter(Boolean))].map((key) =>
      env.BUCKET!.delete(key).catch(() => undefined),
    ),
  );
}

async function moveNaToUnscheduledOneOnOne(
  ids: number[],
  overrides?: { title?: string; details?: string; assigneeName?: string },
) {
  const db = getDb();
  const rows = await db.select().from(actions).where(inArray(actions.id, ids));
  if (!rows.length) throw new Error("移動するNAが見つかりません");
  const byMember = new Map<number, (typeof rows)[number]>();
  for (const row of rows) if (!byMember.has(row.memberId)) byMember.set(row.memberId, row);
  const now = new Date().toISOString();
  const statements = [...byMember.values()].map((row) => {
    const title = overrides?.title || row.title || row.content;
    const details = overrides?.details ?? row.details;
    const content = [title, details].filter(Boolean).join("\n");
    const resultMemo = [
      "NAから1on1設定",
      row.resultText && `成果：${row.resultText}`,
      row.resultUrl && `成果リンク：${row.resultUrl}`,
    ]
      .filter(Boolean)
      .join("\n");
    return db.insert(followTasks).values({
      memberId: row.memberId,
      operator: overrides?.assigneeName || row.assigneeName,
      content,
      scheduledAt: null,
      kind: "1on1",
      meetingType: "重要",
      status: "未対応",
      projectId: null,
      memo: resultMemo,
      createdAt: now,
    });
  });
  const batchStatements = [
    ...statements,
    db.delete(actions).where(inArray(actions.id, ids)),
  ];
  await db.batch(
    batchStatements as unknown as [
      (typeof batchStatements)[number],
      ...(typeof batchStatements)[number][],
    ],
  );
  await removeStoredNaImages(rows.map((row) => row.resultImageUrl));
}

export async function updateNa(form: FormData) {
  await requireNexusSession();
  const ids = actionIds(form);
  const title = value(form, "title");
  if (!ids.length || !title) throw new Error("NAとタスク名を確認してください");
  const details = value(form, "details");
  const status = value(form, "status") || "未着手";
  if (status === "1on1設定") {
    await moveNaToUnscheduledOneOnOne(ids, {
      title,
      details,
      assigneeName: value(form, "assigneeName") || "未割当",
    });
    revalidatePath("/");
    return;
  }
  const normalizedGroupId = await normalizeLegacySiblings(form, ids);
  const memberGroupId =
    value(form, "splitForMember") === "1"
      ? `member-${crypto.randomUUID()}`
      : normalizedGroupId;
  const previous = await getDb()
    .select({ resultImageUrl: actions.resultImageUrl })
    .from(actions)
    .where(inArray(actions.id, ids));
  const resultImageUrl = value(form, "resultImageUrl");
  await getDb()
    .update(actions)
    .set({
      ...(memberGroupId ? { groupId: memberGroupId } : {}),
      title,
      details,
      content: details || title,
      assigneeName: value(form, "assigneeName") || "未割当",
      dueAt: value(form, "dueAt") || null,
      status,
      resultText: value(form, "resultText"),
      resultUrl: value(form, "resultUrl"),
      resultImageUrl,
      updatedAt: new Date().toISOString(),
    })
    .where(inArray(actions.id, ids));
  await removeStoredNaImages(
    previous
      .map((row) => row.resultImageUrl)
      .filter((url) => url && url !== resultImageUrl),
  );
  revalidatePath("/");
}

export async function updateNaStatus(form: FormData) {
  await requireNexusSession();
  const ids = actionIds(form);
  const status = value(form, "status");
  if (!ids.length) throw new Error("更新するNAが見つかりません");
  if (
    !["未着手", "未対応", "対応中", "完了", "保留", "1on1設定"].includes(
      status,
    )
  )
    throw new Error("対応状況を確認してください");
  if (status === "1on1設定") {
    await moveNaToUnscheduledOneOnOne(ids);
    revalidatePath("/");
    return;
  }
  await getDb()
    .update(actions)
    .set({ status, updatedAt: new Date().toISOString() })
    .where(inArray(actions.id, ids));
  revalidatePath("/");
}

export async function deleteNa(form: FormData) {
  await requireNexusSession();
  const ids = actionIds(form);
  if (!ids.length) throw new Error("削除するNAが見つかりません");
  await normalizeLegacySiblings(form, ids);
  const rows = await getDb()
    .select({ resultImageUrl: actions.resultImageUrl })
    .from(actions)
    .where(inArray(actions.id, ids));
  await getDb().delete(actions).where(inArray(actions.id, ids));
  await removeStoredNaImages(rows.map((row) => row.resultImageUrl));
  revalidatePath("/");
}

export async function updateOwnOperatorProfile(form: FormData) {
  const operatorName = await requireNexusSession();
  const db = getDb();
  const profile = await db
    .select({ id: members.id })
    .from(members)
    .where(and(eq(members.name, operatorName), eq(members.category, "準運営")))
    .get();
  if (!profile) throw new Error("準運営プロフィールが見つかりません");
  await db
    .update(members)
    .set({
      avatarEmoji: value(form, "avatarEmoji"),
      challenges: value(form, "strengths"),
    })
    .where(eq(members.id, profile.id));
  revalidatePath("/");
}

export async function updateFollowTask(form: FormData) {
  await requireNexusSession();
  const id = Number(value(form, "id"));
  await getDb()
    .update(followTasks)
    .set({ status: value(form, "status") })
    .where(eq(followTasks.id, id));
  revalidatePath("/");
}

export async function scheduleFollowOneOnOne(form: FormData) {
  await requireNexusSession();
  const id = Number(value(form, "id"));
  const scheduledAt = value(form, "scheduledAt");
  if (!id || !scheduledAt) throw new Error("1on1と予定日時を確認してください");
  const db = getDb();
  const task = await db
    .select()
    .from(followTasks)
    .where(eq(followTasks.id, id))
    .get();
  if (!task || task.kind !== "1on1")
    throw new Error("日程未確定の1on1が見つかりません");
  await db.batch([
    db.insert(meetings).values({
      memberId: task.memberId,
      owner: task.operator,
      meetingType: value(form, "meetingType") || task.meetingType || "重要",
      scheduledAt,
      note: [task.content, task.memo].filter(Boolean).join("\n"),
      createdAt: new Date().toISOString(),
    }),
    db.delete(followTasks).where(eq(followTasks.id, id)),
    db
      .update(members)
      .set({ nextMeetingAt: scheduledAt.slice(0, 10) })
      .where(eq(members.id, task.memberId)),
  ]);
  revalidatePath("/");
}

export async function deleteUnscheduledOneOnOne(form: FormData) {
  await requireNexusSession();
  const id = Number(value(form, "id"));
  if (!id) throw new Error("日程未確定の1on1が見つかりません");
  const db = getDb();
  const task = await db
    .select({ kind: followTasks.kind, scheduledAt: followTasks.scheduledAt })
    .from(followTasks)
    .where(eq(followTasks.id, id))
    .get();
  if (!task || task.kind !== "1on1" || task.scheduledAt)
    throw new Error("削除できる日程未確定の1on1が見つかりません");
  await db.delete(followTasks).where(eq(followTasks.id, id));
  revalidatePath("/");
}

export async function addProject(form: FormData) {
  const operatorName = await requireNexusSession();
  const leadMemberId = Number(value(form, "leadMemberId"));
  const name = value(form, "name");
  if (!leadMemberId || !name) throw new Error("企画名と主担当は必須です");
  const now = new Date().toISOString();
  const db = getDb();
  const [created] = await db
    .insert(projects)
    .values({
      name,
      summary: value(form, "summary"),
      leadMemberId,
      operator: value(form, "operator") || operatorName,
      eventAudience: value(form, "eventAudience") || "主担当メンバー",
      eventType: value(form, "eventType") || "内部イベント",
      status: value(form, "status") || "アイデア",
      progress: value(form, "progress"),
      nextStep: value(form, "nextStep"),
      targetAt: value(form, "targetAt") || null,
      proposalUrl: value(form, "proposalUrl"),
      resourceUrl: value(form, "resourceUrl"),
      relatedMeetingNoteId: Number(value(form, "relatedMeetingNoteId")) || null,
      updatedAt: now,
      createdAt: now,
    })
    .returning({ id: projects.id });
  const ids = [
    ...new Set([
      leadMemberId,
      ...form.getAll("memberIds").map(Number).filter(Boolean),
    ]),
  ];
  if (ids.length)
    await db
      .insert(projectMembers)
      .values(ids.map((memberId) => ({ projectId: created.id, memberId })));
  if (form.get("syncToGoogle") === "on" && value(form, "targetAt"))
    await syncProject(created.id);
  revalidatePath("/");
}

async function syncProject(id: number) {
  const db = getDb();
  const row = await db
    .select({ project: projects, lead: members })
    .from(projects)
    .innerJoin(members, eq(projects.leadMemberId, members.id))
    .where(eq(projects.id, id))
    .get();
  if (!row || !row.project.targetAt)
    throw new Error("開催日が設定された企画・イベントが見つかりません");
  if (row.project.googleEventId && row.project.googleSyncStatus === "同期済み")
    return;
  try {
    const eventLabel =
      row.project.eventAudience === "NEXUS全体" ? "NEXUS全体" : row.lead.name;
    const eventInput = {
      title: `【${eventLabel}イベント】${row.project.name}`,
      description:
        `${row.project.summary}\n区分：${row.project.eventType}\n表示対象：${row.project.eventAudience}\n主担当：${row.lead.name}\n担当準運営：${row.project.operator}`.trim(),
      start: row.project.targetAt.slice(0, 10),
      allDay: true,
      colorId: row.project.eventType === "外部イベント" ? "3" : "10",
    };
    const event = row.project.googleEventId
      ? await updateGoogleCalendarEvent(row.project.googleEventId, eventInput)
      : await createGoogleCalendarEvent(eventInput);
    await db
      .update(projects)
      .set({
        googleEventId: event.id,
        googleEventUrl: event.htmlLink,
        googleSyncStatus: "同期済み",
        googleSyncedAt: new Date().toISOString(),
      })
      .where(eq(projects.id, id));
  } catch (error) {
    await db
      .update(projects)
      .set({ googleSyncStatus: "同期エラー" })
      .where(eq(projects.id, id));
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
  const current = await getDb()
    .select()
    .from(projects)
    .where(eq(projects.id, id))
    .get();
  await getDb()
    .update(projects)
    .set({
      name: value(form, "name"),
      summary: value(form, "summary"),
      leadMemberId: Number(value(form, "leadMemberId")),
      eventAudience: value(form, "eventAudience") || "主担当メンバー",
      eventType: value(form, "eventType") || "内部イベント",
      operator: value(form, "operator"),
      status: value(form, "status"),
      progress: value(form, "progress"),
      nextStep: value(form, "nextStep"),
      targetAt: value(form, "targetAt") || null,
      proposalUrl: value(form, "proposalUrl"),
      resourceUrl: value(form, "resourceUrl"),
      relatedMeetingNoteId: Number(value(form, "relatedMeetingNoteId")) || null,
      googleSyncStatus: current?.googleEventId ? "更新待ち" : "未同期",
      updatedAt: new Date().toISOString(),
    })
    .where(eq(projects.id, id));
  await getDb().delete(projectMembers).where(eq(projectMembers.projectId, id));
  const ids = [
    ...new Set([
      Number(value(form, "leadMemberId")),
      ...form.getAll("memberIds").map(Number).filter(Boolean),
    ]),
  ].filter(Boolean);
  if (ids.length)
    await getDb()
      .insert(projectMembers)
      .values(ids.map((memberId) => ({ projectId: id, memberId })));
  revalidatePath("/");
}

export async function updateSettings(form: FormData) {
  await requireNexusSession();
  const staleDays = Math.min(
    365,
    Math.max(7, Number(value(form, "staleDays")) || 30),
  );
  await getDb()
    .update(settings)
    .set({ staleDays, updatedAt: new Date().toISOString() })
    .where(eq(settings.id, 1));
  revalidatePath("/");
}
