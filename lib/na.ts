import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { actions, followTasks, members } from "@/db/schema";
import { requireNexusSession } from "@/lib/nexus-auth";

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

export async function createNa(form: FormData, mode: "action" | "follow") {
  const operatorName = await requireNexusSession();
  const memberIds = selectedMemberIds(form);
  const content = value(form, "content");
  if (!memberIds.length || !content) throw new Error("対象研修生とNA内容は必須です");

  const fallbackOwner = mode === "follow"
    ? value(form, "operator") || operatorName
    : value(form, "assigneeName") || operatorName;
  const ownerByMember = await naOwnersForMembers(memberIds, fallbackOwner);
  const createdAt = new Date().toISOString();
  const db = getDb();

  for (const memberId of memberIds) {
    const owner = ownerByMember.get(memberId) || fallbackOwner;
    if (mode === "follow") {
      await db.insert(followTasks).values({
        memberId,
        operator: owner,
        content,
        scheduledAt: value(form, "scheduledAt") || null,
        kind: value(form, "kind") || "通常フォロー",
        status: value(form, "status") || "未対応",
        projectId: Number(value(form, "projectId")) || null,
        memo: value(form, "memo"),
        createdAt,
      });
    } else {
      await db.insert(actions).values({
        memberId,
        content,
        assigneeType: value(form, "assigneeType") || "運営",
        assigneeName: owner,
        dueAt: value(form, "dueAt") || null,
        createdAt,
      });
    }
  }
}
