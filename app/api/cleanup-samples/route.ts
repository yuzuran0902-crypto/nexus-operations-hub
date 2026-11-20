import { env } from "cloudflare:workers";

const CLEANUP_KEY = "nexus-cleanup-6f7348d0c9b2465eb2fd9a1c";
const SAMPLE_MEMBER_IDS = "SELECT id FROM members WHERE discord_id IN ('hinata_27','yuto_s','mizuki_t','ren_y','sakura_k') AND created_at = '2026-09-01'";
const SAMPLE_PROJECT_IDS = "SELECT id FROM projects WHERE (name = '冬の交流イベント' AND created_at = '2026-11-20') OR lead_member_id IN (" + SAMPLE_MEMBER_IDS + ")";
const SAMPLE_MEETING_IDS = "SELECT id FROM meetings WHERE member_id IN (" + SAMPLE_MEMBER_IDS + ")";
const SAMPLE_NOTE_IDS = "SELECT id FROM meeting_notes WHERE member_id IN (" + SAMPLE_MEMBER_IDS + ") OR meeting_id IN (" + SAMPLE_MEETING_IDS + ")";

export async function POST(request: Request) {
  if (request.headers.get("x-cleanup-key") !== CLEANUP_KEY) {
    return Response.json({ ok: false }, { status: 404 });
  }

  const db = env.DB;
  if (!db) return Response.json({ ok: false }, { status: 503 });

  const statements = [
    db.prepare(`DELETE FROM discord_messages WHERE member_id IN (${SAMPLE_MEMBER_IDS}) OR meeting_note_id IN (${SAMPLE_NOTE_IDS}) OR project_id IN (${SAMPLE_PROJECT_IDS})`),
    db.prepare(`DELETE FROM project_members WHERE member_id IN (${SAMPLE_MEMBER_IDS}) OR project_id IN (${SAMPLE_PROJECT_IDS})`),
    db.prepare(`DELETE FROM follow_tasks WHERE member_id IN (${SAMPLE_MEMBER_IDS}) OR project_id IN (${SAMPLE_PROJECT_IDS}) OR (created_at = '2026-11-20' AND ((content = '今週、最近の活動状況を聞く' AND member_id = (SELECT id FROM members WHERE name = 'しぃしぃ')) OR (content = '次の行動を聞く' AND member_id = (SELECT id FROM members WHERE name = 'ムッタ'))))`),
    db.prepare(`DELETE FROM projects WHERE id IN (${SAMPLE_PROJECT_IDS})`),
    db.prepare(`DELETE FROM actions WHERE member_id IN (${SAMPLE_MEMBER_IDS}) OR meeting_id IN (${SAMPLE_MEETING_IDS})`),
    db.prepare(`DELETE FROM meeting_notes WHERE id IN (${SAMPLE_NOTE_IDS})`),
    db.prepare(`DELETE FROM meetings WHERE id IN (${SAMPLE_MEETING_IDS})`),
    db.prepare(`DELETE FROM members WHERE id IN (${SAMPLE_MEMBER_IDS})`),
    db.prepare("UPDATE members SET owner = '未割当', follow_status = '定期的な1on1は不要', last_meeting_at = NULL, next_meeting_at = NULL WHERE name = 'しぃしぃ' AND created_at = '2026-11-20' AND owner = 'ハム' AND follow_status = '継続フォロー対象'"),
    db.prepare("UPDATE members SET owner = '未割当', follow_status = '定期的な1on1は不要', last_meeting_at = NULL, next_meeting_at = NULL WHERE name = 'ノマド' AND created_at = '2026-11-20' AND owner = 'おべんじょ' AND follow_status = '現在フォロー中'"),
    db.prepare("UPDATE members SET owner = '未割当', follow_status = '定期的な1on1は不要', last_meeting_at = NULL, next_meeting_at = NULL WHERE name = 'ムッタ' AND created_at = '2026-11-20' AND owner = '血反吐' AND follow_status = '継続フォロー対象'"),
  ];

  const results = await db.batch(statements);
  return Response.json({ ok: true, changes: results.map((result) => result.meta.changes) });
}
