import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { actions, followTasks, meetings, members } from "@/db/schema";
import { requireNexusSession } from "@/lib/nexus-auth";

const value = (form: FormData, key: string) =>
  String(form.get(key) ?? "").trim();

export function splitNaContent(content: string) {
  const items = content
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[・●*\-]\s*/, ""))
    .filter(Boolean);
  return items.length ? items : [content.trim()].filter(Boolean);
}

const selectedMemberIds = (form: FormData) => [
  ...new Set(
    [...form.getAll("memberIds"), form.get("memberId")]
      .map(Number)
      .filter(Boolean),
  ),
];

const normalizeMemberName = (name: string) =>
  name
    .normalize("NFKC")
    .replace(/\s/g, "")
    .replace(/[ァ-ヶ]/g, (character) =>
      String.fromCharCode(character.charCodeAt(0) - 0x60),
    );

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
  const traineeMembers = await getDb()
    .select({ id: members.id, name: members.name, status: members.status })
    .from(members)
    .where(eq(members.category, "研修生"));
  const selectableMembers = traineeMembers.filter(
    (member) => member.status !== "活動終了",
  );
  const allSelected =
    selectableMembers.length > 0 &&
    selectableMembers.every((member) => memberIds.includes(member.id));
  return new Map(
    memberIds.map((memberId) => {
      const member = traineeMembers.find((item) => item.id === memberId);
      const defaultOwner = member
        ? defaultNaOwnerByMember[normalizeMemberName(member.name)]
        : undefined;
      return [
        memberId,
        allSelected && defaultOwner ? defaultOwner : fallbackOwner,
      ];
    }),
  );
}

export async function createNa(form: FormData, mode: "action" | "follow") {
  const operatorName = await requireNexusSession();
  const memberIds = selectedMemberIds(form);
  const legacyContent = value(form, "content");
  const title = value(form, "title") || splitNaContent(legacyContent)[0] || "";
  const details = value(form, "details") || legacyContent;
  if (!memberIds.length || !title)
    throw new Error("対象研修生とタスク名は必須です");

  const fallbackOwner =
    mode === "follow"
      ? value(form, "operator") || operatorName
      : value(form, "assigneeName") || operatorName;
  const ownerByMember = await naOwnersForMembers(memberIds, fallbackOwner);
  const submissionId = value(form, "submissionId");
  const [submittedAt, submittedGroupId] = submissionId.split("--");
  const createdAt = Number.isNaN(Date.parse(submittedAt))
    ? new Date().toISOString()
    : new Date(submittedAt).toISOString();
  const groupId = submittedGroupId || crypto.randomUUID();
  const db = getDb();

  if (mode === "action" && value(form, "naDestination") === "1on1設定") {
    const scheduledAt = value(form, "scheduledAt");
    const note = [title, details].filter(Boolean).join("\n");
    if (scheduledAt) {
      const existing = await db
        .select({ id: meetings.id })
        .from(meetings)
        .where(eq(meetings.createdAt, createdAt))
        .limit(1);
      if (existing.length) return;
      const statements = memberIds.flatMap((memberId) => [
        db.insert(meetings).values({
          memberId,
          owner: ownerByMember.get(memberId) || fallbackOwner,
          meetingType: value(form, "meetingType") || "定例",
          scheduledAt,
          note,
          createdAt,
        }),
        db
          .update(members)
          .set({ nextMeetingAt: scheduledAt.slice(0, 10) })
          .where(eq(members.id, memberId)),
      ]);
      if (statements.length)
        await db.batch(
          statements as [
            (typeof statements)[number],
            ...(typeof statements)[number][],
          ],
        );
      return;
    }

    const existing = await db
      .select({ id: followTasks.id })
      .from(followTasks)
      .where(eq(followTasks.createdAt, createdAt))
      .limit(1);
    if (existing.length) return;
    const statements = memberIds.map((memberId) =>
      db.insert(followTasks).values({
        memberId,
        operator: ownerByMember.get(memberId) || fallbackOwner,
        content: note,
        scheduledAt: null,
        kind: "1on1",
        meetingType: value(form, "meetingType") || "重要",
        status: "未対応",
        projectId: null,
        memo: "NAから1on1設定",
        createdAt,
      }),
    );
    if (statements.length)
      await db.batch(
        statements as [
          (typeof statements)[number],
          ...(typeof statements)[number][],
        ],
      );
    return;
  }

  if (mode === "follow") {
    const existing = await db
      .select({ id: followTasks.id })
      .from(followTasks)
      .where(eq(followTasks.createdAt, createdAt))
      .limit(1);
    if (existing.length) return;
    const content = details ? `${title}\n${details}` : title;
    const statements = memberIds.map((memberId) =>
      db.insert(followTasks).values({
        memberId,
        operator: ownerByMember.get(memberId) || fallbackOwner,
        content,
        scheduledAt: value(form, "scheduledAt") || null,
        kind: value(form, "kind") || "通常フォロー",
        status: value(form, "status") || "未対応",
        projectId: Number(value(form, "projectId")) || null,
        memo: value(form, "memo"),
        createdAt,
      }),
    );
    if (statements.length)
      await db.batch(
        statements as [
          (typeof statements)[number],
          ...(typeof statements)[number][],
        ],
      );
    return;
  }

  const existing = await db
    .select({ id: actions.id })
    .from(actions)
    .where(eq(actions.groupId, groupId))
    .limit(1);
  if (existing.length) return;

  const statements = memberIds.map((memberId) =>
    db
      .insert(actions)
      .values({
        memberId,
        groupId,
        title,
        details,
        content: details || title,
        assigneeType: value(form, "assigneeType") || "運営",
        assigneeName: ownerByMember.get(memberId) || fallbackOwner,
        dueAt: value(form, "dueAt") || null,
        status: value(form, "status") || "未着手",
        updatedAt: createdAt,
        createdAt,
      })
      .onConflictDoNothing(),
  );
  if (statements.length)
    await db.batch(
      statements as [
        (typeof statements)[number],
        ...(typeof statements)[number][],
      ],
    );
}
