import { inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { actions, members } from "@/db/schema";
import { requireNexusSession } from "@/lib/nexus-auth";

const excludedMembers = new Set(["ノマド", "しぃしぃ"]);

const defaultOwners: Record<string, string> = {
  かずよ: "奥歯",
  なすら: "奥歯",
  あふち: "おべんじょ",
  がるち: "おべんじょ",
  ののか: "ぼるで",
  フィー: "ぼるで",
  こっしー: "ティーバー",
  おぱんちゅ: "ティーバー",
  おーた: "カタナ",
  ムッタ: "カタナ",
  ワース: "ハム",
  エラー: "ハム",
  あとも: "あかね",
  ハフ: "あかね",
  きさき: "血反吐",
  じゅんた: "血反吐",
  いお: "血反吐",
};

const taskDefinitions = [
  {
    title: "研修生価値観分析",
    details: "価値観を分析(あふち研修生情報スレ参照)",
    matches: (text: string) => text.includes("分析"),
  },
  {
    title: "価値観を当てる",
    details: "原田さんに価値観を当て、FBをもらう",
    matches: (text: string) => text.includes("当て") || text.includes("原田"),
  },
] as const;

function isValueTask(row: typeof actions.$inferSelect) {
  const text = `${row.title}\n${row.details}\n${row.content}`;
  return text.includes("価値観") || text.includes("原田");
}

export async function POST() {
  await requireNexusSession();
  const db = getDb();
  const [memberRows, actionRows] = await Promise.all([
    db.select().from(members),
    db.select().from(actions),
  ]);
  const targetMembers = memberRows.filter(
    (member) =>
      member.category === "研修生" && !excludedMembers.has(member.name),
  );
  const oldRows = actionRows.filter(isValueTask);
  if (!oldRows.length)
    return Response.json({ ok: false, message: "対象のNAが見つかりません" }, { status: 404 });

  const now = new Date().toISOString();
  const groupIds = taskDefinitions.map(() => crypto.randomUUID());
  const inserts = targetMembers.flatMap((member) => {
    const memberRows = oldRows.filter((row) => row.memberId === member.id);
    const owner =
      memberRows.find((row) => row.assigneeName !== "未割当")?.assigneeName ||
      defaultOwners[member.name] ||
      "未割当";
    return taskDefinitions.map((task, index) => {
      const matchingRows = memberRows.filter((row) =>
        task.matches(`${row.title}\n${row.details}\n${row.content}`),
      );
      const source =
        matchingRows.find(
          (row) => row.resultText || row.resultUrl || row.resultImageUrl,
        ) ?? matchingRows[0];
      return db.insert(actions).values({
        memberId: member.id,
        meetingId: null,
        groupId: groupIds[index],
        title: task.title,
        details: task.details,
        content: task.details,
        assigneeType: source?.assigneeType || "運営",
        assigneeName: owner,
        dueAt: source?.dueAt ?? memberRows[0]?.dueAt ?? null,
        status: source?.status || "未着手",
        resultText: source?.resultText || "",
        resultUrl: source?.resultUrl || "",
        resultImageUrl: source?.resultImageUrl || "",
        updatedAt: now,
        createdAt: source?.createdAt || now,
      });
    });
  });
  const statements = [
    db.delete(actions).where(inArray(actions.id, oldRows.map((row) => row.id))),
    ...inserts,
  ];
  await db.batch(
    statements as [
      (typeof statements)[number],
      ...(typeof statements)[number][],
    ],
  );
  return Response.json({
    ok: true,
    removed: oldRows.length,
    created: inserts.length,
    members: targetMembers.length,
    excluded: [...excludedMembers],
  });
}
