import { and, asc, desc, eq, ne } from "drizzle-orm";
import {
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  FolderKanban,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Pencil,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
  UserRoundCog,
  UsersRound,
  Video,
} from "lucide-react";
import { getDb } from "@/db";
import {
  actions,
  followTasks,
  googleConnections,
  meetingNoteDrafts,
  meetingNotes,
  meetings,
  members,
  projectMembers,
  projects,
  settings,
} from "@/db/schema";
import { requireChatGPTUser } from "./chatgpt-auth";
import { SubmitFeedback } from "@/components/submit-feedback";
import { GoogleCalendarIcon } from "@/components/google-calendar-icon";
import { SaveResultBanner } from "@/components/save-result-banner";
import { CalendarView } from "./calendar-view";
import { operatorEmoji } from "@/lib/operator-emoji";
import { MemberMultiSelect } from "@/components/member-multi-select";
import { splitNaContent } from "@/lib/na";
import { NativeSubmitForm } from "@/components/native-submit-form";
import { NaImageField } from "@/components/na-image-field";
import { CopyTextButton } from "@/components/copy-text-button";
import { NaCopySelector } from "@/components/na-copy-selector";
import { NaDestinationFields } from "@/components/na-destination-fields";
import { isNoteDraftId, type NoteDraftOptions } from "@/lib/meeting-note-drafts";
import { checkGoogleCalendarConnection } from "@/lib/google-calendar";
import { googleCalendarMessage } from "@/lib/google-calendar-errors";

export const dynamic = "force-dynamic";
const labels: Record<string, string> = {
  dashboard: "ダッシュボード",
  calendar: "カレンダー",
  projects: "企画・イベント",
  meetings: "1on1予定",
  profiles: "個人カルテ",
  notes: "面談記録",
  actions: "NA",
  settings: "設定",
  profile: "自分のプロフィール",
};
const nav = [
  ["dashboard", LayoutDashboard],
  ["calendar", CalendarDays],
  ["projects", FolderKanban],
  ["meetings", Video],
  ["profiles", UsersRound],
  ["notes", ClipboardCheck],
  ["actions", ListTodo],
  ["settings", Settings],
] as const;
const activityStatuses = ["活動中", "休止中", "活動終了"],
  followStatuses = [
    "継続フォロー対象",
    "現在フォロー中",
    "一時的にフォロー停止",
    "定期的な1on1は不要",
  ],
  taskStatuses = ["未対応", "対応中", "完了", "保留"],
  projectStatuses = ["アイデア", "企画中", "準備中", "実施済み", "中止・保留"],
  meetingTypes = ["定例", "通常", "重要"],
  eventAudiences = ["主担当メンバー", "NEXUS全体"],
  eventTypes = ["内部イベント", "外部イベント"];
const fmt = (v: string | null) =>
  v
    ? new Intl.DateTimeFormat("ja-JP", {
        month: "short",
        day: "numeric",
        timeZone: "Asia/Tokyo",
      }).format(new Date(v))
    : "未設定";
const fmtTime = (v: string) =>
  `${Number(v.slice(5, 7))}月${Number(v.slice(8, 10))}日 ${v.slice(11, 16)}`;
const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
const moveMonth = (monthKey: string, amount: number) => {
  const [year, month] = monthKey.split("-").map(Number),
    date = new Date(Date.UTC(year, month - 1 + amount, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
};
const monthDistance = (from: string, to: string) => {
  const [fy, fm] = from.split("-").map(Number),
    [ty, tm] = to.split("-").map(Number);
  return (ty - fy) * 12 + tm - fm;
};
const meetingTone = (type: string) =>
  ["重要", "大事なmt"].includes(type)
    ? "important"
    : ["通常", "簡単なmt"].includes(type)
      ? "simple"
      : "regular";
const meetingLabel = (type: string) =>
  meetingTone(type) === "important"
    ? "重要"
    : meetingTone(type) === "simple"
      ? "通常"
      : "定例";

type ActionRow = {
  action: typeof actions.$inferSelect;
  member: typeof members.$inferSelect;
};
type GroupedAction = {
  key: string;
  ids: number[];
  title: string;
  details: string;
  members: string[];
  assignees: string[];
  dueAt: string | null;
  status: string;
  resultText: string;
  resultUrl: string;
  resultImageUrl: string;
  legacyGroups?: { title: string; ids: number[] }[];
};
const naStatuses = ["未着手", "未対応", "対応中", "完了", "保留", "1on1設定"];
const mixedNaStatus = "状況混在";

function naStatusTone(status: string) {
  if (status === "完了") return "mint";
  if (status === "対応中") return "blue";
  if (status === "保留" || status === mixedNaStatus) return "amber";
  return "slate";
}

function groupActionRows(rows: ActionRow[], openOnly = false) {
  const grouped = new Map<string, GroupedAction>();
  const legacyClusters = new Map<string, ActionRow[]>();
  const include = ({ action }: ActionRow) => !openOnly || action.status !== "完了";

  const addRow = (
    row: ActionRow,
    key: string,
    title: string,
    details: string,
  ) => {
    if (!include(row)) return;
    const { action, member } = row;
    const item = grouped.get(key) ?? {
      key,
      ids: [],
      title,
      details,
      members: [],
      assignees: [],
      dueAt: action.dueAt,
      status: action.status,
      resultText: action.resultText,
      resultUrl: action.resultUrl,
      resultImageUrl: action.resultImageUrl,
    };
    if (!item.ids.includes(action.id)) item.ids.push(action.id);
    if (!item.members.includes(member.name)) item.members.push(member.name);
    if (!item.assignees.includes(action.assigneeName))
      item.assignees.push(action.assigneeName);
    if (item.status !== action.status) item.status = mixedNaStatus;
    if (action.resultText || action.resultUrl || action.resultImageUrl) {
      item.resultText = action.resultText;
      item.resultUrl = action.resultUrl;
      item.resultImageUrl = action.resultImageUrl;
    }
    grouped.set(key, item);
  };

  for (const row of rows) {
    const { action } = row;
    const parsed = Date.parse(action.createdAt);
    const timeBucket = Number.isNaN(parsed)
      ? action.createdAt
      : String(Math.floor(parsed / 30_000));
    if (action.groupId || action.title) {
      addRow(
        row,
        action.groupId || `${timeBucket}|${action.title}|${action.dueAt ?? ""}`,
        action.title || action.content,
        action.details || (action.title ? action.content : ""),
      );
      continue;
    }

    const clusterKey = `${timeBucket}|${action.content}|${action.dueAt ?? ""}`;
    const cluster = legacyClusters.get(clusterKey) ?? [];
    cluster.push(row);
    legacyClusters.set(clusterKey, cluster);
  }

  for (const [clusterKey, cluster] of legacyClusters) {
    const titles = splitNaContent(cluster[0].action.content);
    const byMember = new Map<number, ActionRow[]>();
    for (const row of cluster) {
      const memberRows = byMember.get(row.member.id) ?? [];
      memberRows.push(row);
      byMember.set(row.member.id, memberRows);
    }
    const canSplitSafely = titles.length > 1 && cluster.length >= titles.length;

    if (!canSplitSafely) {
      const key = `${clusterKey}|legacy`;
      for (const row of cluster)
        addRow(row, key, titles[0], row.action.content);
      const item = grouped.get(key);
      if (item)
        item.legacyGroups = [
          { title: titles[0], ids: cluster.filter(include).map((row) => row.action.id) },
        ];
      continue;
    }

    const legacyGroups = titles.map((title) => ({
      title,
      ids: [] as number[],
    }));
    titles.forEach((title, titleIndex) => {
      for (const memberRows of byMember.values()) {
        memberRows.forEach((row, rowIndex) => {
          if (rowIndex % titles.length === titleIndex) {
            addRow(row, `${clusterKey}|${titleIndex}`, title, "");
            if (include(row)) legacyGroups[titleIndex].ids.push(row.action.id);
          }
        });
      }
    });
    titles.forEach((_, titleIndex) => {
      const item = grouped.get(`${clusterKey}|${titleIndex}`);
      if (item) item.legacyGroups = legacyGroups;
    });
  }
  return [...grouped.values()];
}

function splitActionsForOperator(
  groups: GroupedAction[],
  rows: ActionRow[],
  operatorName: string,
) {
  const rowById = new Map(rows.map((row) => [row.action.id, row]));
  return groups.flatMap((group) => {
    const byMember = new Map<number, ActionRow[]>();
    for (const id of group.ids) {
      const row = rowById.get(id);
      if (!row || row.action.assigneeName !== operatorName) continue;
      const memberRows = byMember.get(row.member.id) ?? [];
      memberRows.push(row);
      byMember.set(row.member.id, memberRows);
    }
    return [...byMember.values()].map((memberRows) => {
      let resultSource = memberRows[0].action;
      for (const { action } of memberRows) {
        if (action.resultText || action.resultUrl || action.resultImageUrl)
          resultSource = action;
      }
      const member = memberRows[0].member;
      return {
        ...group,
        key: `${group.key}|member:${member.id}`,
        ids: memberRows.map(({ action }) => action.id),
        members: [member.name],
        assignees: [operatorName],
        status: memberRows.every(({ action }) => action.status === memberRows[0].action.status)
          ? memberRows[0].action.status
          : mixedNaStatus,
        resultText: resultSource.resultText,
        resultUrl: resultSource.resultUrl,
        resultImageUrl: resultSource.resultImageUrl,
      };
    });
  });
}

function formatMeetingNotesForDiscord(
  rows: {
    note: typeof meetingNotes.$inferSelect;
    member: typeof members.$inferSelect;
  }[],
) {
  if (!rows.length) return "";
  const records = rows.map(({ note, member }) =>
    [
      `■ ${note.heldAt.replaceAll("-", "/")} ${member.name}`,
      `記録者：${note.recorder || "未設定"}`,
      note.recentState && `最近の状況：\n${note.recentState}`,
      note.topics && `話した内容：\n${note.topics}`,
      note.concerns && `課題・悩み：\n${note.concerns}`,
      note.positives && `良かった点：\n${note.positives}`,
      note.memberAction && `今後のアクション（本人）：\n${note.memberAction}`,
      note.operatorAction && `今後のアクション（担当）：\n${note.operatorAction}`,
      note.otherNote && `メモ：\n${note.otherNote}`,
      note.externalUrl && `外部リンク：${note.externalUrl}`,
    ]
      .filter(Boolean)
      .join("\n"),
  );
  return ["【1on1記録まとめ】", ...records].join("\n\n");
}

function formatNaResultBlock(item: GroupedAction) {
  if (!item.resultText && !item.resultUrl && !item.resultImageUrl) return "";
  return [
    `■ ${item.title}`,
    `対象：${item.members.join("・")}`,
    `担当：${item.assignees.join("・")}`,
    item.resultText && `成果：\n${item.resultText}`,
    item.resultUrl && `成果リンク：${item.resultUrl}`,
    item.resultImageUrl && `成果画像：${item.resultImageUrl}`,
  ]
    .filter(Boolean)
    .join("\n");
}
function compactNames(names: string[]) {
  return names.length > 4
    ? `${names.slice(0, 3).join("・")}ほか${names.length - 3}名`
    : names.join("・");
}

function Badge({
  children,
  tone = "slate",
}: {
  children: React.ReactNode;
  tone?: string;
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
function Field({
  label,
  name,
  type = "text",
  required = false,
  defaultValue = "",
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  defaultValue?: string | number;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        name={name}
        type={type}
        required={required}
        defaultValue={defaultValue}
      />
    </label>
  );
}
function Area({
  label,
  name,
  defaultValue = "",
  placeholder = "",
  required = false,
}: {
  label: string;
  name: string;
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <textarea
        name={name}
        defaultValue={defaultValue}
        placeholder={placeholder}
        required={required}
      />
    </label>
  );
}
function Select({
  label,
  name,
  values,
  defaultValue,
}: {
  label: string;
  name: string;
  values: string[];
  defaultValue?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select name={name} defaultValue={defaultValue}>
        {values.map((v) => (
          <option key={v}>{v}</option>
        ))}
      </select>
    </label>
  );
}
function EmojiSelect({ defaultValue = "" }: { defaultValue?: string }) {
  return (
    <label className="field">
      <span>アイコン絵文字（任意）</span>
      <input
        name="avatarEmoji"
        type="text"
        inputMode="text"
        lang="ja"
        defaultValue={defaultValue}
        placeholder="例：🌱"
        maxLength={12}
      />
      <small>
        好きな絵文字を直接入力できます。未入力の場合は名前の先頭文字を表示します。
      </small>
    </label>
  );
}
function MemberAvatar({
  member,
  size = "",
  className = "",
}: {
  member: typeof members.$inferSelect;
  size?: "large" | "xlarge" | "";
  className?: string;
}) {
  return (
    <div
      className={`member-avatar ${size} ${className}`.trim()}
      aria-hidden="true"
    >
      {member.avatarEmoji || member.name.slice(0, 1)}
    </div>
  );
}
function Intro({
  title,
  children,
}: {
  title: string;
  sub?: string;
  children?: React.ReactNode;
}) {
  const actionsOnly = title === "1on1予定" || title === "企画・イベント";
  return (
    <section className={`page-intro ${actionsOnly ? "actions-only" : ""}`}>
      {!actionsOnly && (
        <div>
          <h2>{title}</h2>
        </div>
      )}
      {children}
    </section>
  );
}
function FormBox({
  label,
  action,
  children,
  compact = false,
  confirmMessage,
  confirmWhenChecked,
  noteDraft,
  open,
}: {
  label: string;
  action: string;
  children: React.ReactNode;
  compact?: boolean;
  confirmMessage?: string;
  confirmWhenChecked?: string;
  noteDraft?: NoteDraftOptions;
  open?: boolean;
}) {
  const back = (
    <a className="back-arrow" href="" aria-label="戻る" title="戻る">
      <ArrowLeft size={19} />
    </a>
  );
  const fields = (
    <>
      <div className="modal-form-head">
        {back}
        <h3>{label}</h3>
      </div>
      {children}
    </>
  );
  const formContent = (
    <>
      {fields}
      <div className="modal-actions">
        {back}
        <SubmitFeedback
          confirmMessage={confirmMessage}
          confirmWhenChecked={confirmWhenChecked}
        >
          保存する
        </SubmitFeedback>
      </div>
    </>
  );
  return (
    <details className={`modal ${compact ? "compact-modal" : ""}`} open={open}>
      <summary>
        <Plus size={17} />
        {label}
      </summary>
      <NativeSubmitForm action={action} noteDraft={noteDraft}>{formContent}</NativeSubmitForm>
    </details>
  );
}
function GoogleSyncOption({
  connected,
  meet = false,
}: {
  connected: boolean;
  meet?: boolean;
}) {
  return (
    <label className={`check-field ${connected ? "" : "disabled"}`}>
      <input type="checkbox" name="syncToGoogle" disabled={!connected} />
      <GoogleCalendarIcon size={22} />
      <span>
        {meet
          ? "Googleカレンダーに追加（重要のみGoogle Meetリンクも作成）"
          : "Googleカレンダーにも追加"}
      </span>
      {!connected && (
        <small>先に「設定 → 外部連携」からGoogleを接続してください。</small>
      )}
    </label>
  );
}

function MeetingActions({
  meeting,
  googleConnected,
  noteId,
}: {
  meeting: typeof meetings.$inferSelect;
  googleConnected: boolean;
  noteId?: number;
}) {
  const synced =
      meeting.googleSyncStatus === "同期済み" && Boolean(meeting.googleEventId),
    syncLabel =
      meeting.googleSyncStatus === "更新待ち"
        ? "カレンダーを更新"
        : meeting.googleSyncStatus === "同期エラー"
          ? "カレンダー同期を再試行"
          : "カレンダーに追加";
  return (
    <div className="schedule-actions">
      {googleConnected &&
        (synced ? (
          <button
            type="button"
            className="small-button calendar-icon-button google-sync-locked"
            disabled
            title="予定を編集すると更新できるようになります"
          >
            <GoogleCalendarIcon />
            <span className="calendar-button-label">カレンダー追加済み</span>
          </button>
        ) : (
          <NativeSubmitForm className="calendar-sync-form" action="/api/save?op=syncMeetingToGoogle">
            <input type="hidden" name="id" value={meeting.id} />
            <SubmitFeedback
              className="small-button calendar-icon-button"
              pendingLabel="反映中…"

              confirmMessage={
                meeting.googleEventId
                  ? "Googleカレンダーの1on1予定を更新しますか？"
                  : "この1on1予定をGoogleカレンダーに追加しますか？"
              }
            >
              <GoogleCalendarIcon />
              <span className="calendar-button-label">{syncLabel}</span>
            </SubmitFeedback>
          </NativeSubmitForm>
        ))}
      <div className="meeting-row-actions">
        <a
          className="meeting-action-icon"
          href={noteId ? `/?view=notes&note=${noteId}` : `/?view=notes&fromMeeting=${meeting.id}#record-create`}
          aria-label={noteId ? "面談記録を開く" : "面談記録を書く"}
          title={noteId ? "面談記録を開く" : "面談記録を書く"}
        >
          <ClipboardCheck size={17} />
        </a>
        <details className="meeting-edit">
          <summary
            className="meeting-action-icon"
            aria-label="予定を編集"
            title="予定を編集"
          >
            <Pencil size={17} />
          </summary>
          <NativeSubmitForm action="/api/meetings/update">
            <input type="hidden" name="id" value={meeting.id} />
            <Select
              label="1on1の種類"
              name="meetingType"
              values={meetingTypes}
              defaultValue={meetingLabel(meeting.meetingType)}
            />
            <Field
              label="担当準運営"
              name="owner"
              required
              defaultValue={meeting.owner}
            />
            <Field
              label="予定日時"
              name="scheduledAt"
              type="datetime-local"
              required
              defaultValue={meeting.scheduledAt}
            />
            <Area label="メモ" name="note" defaultValue={meeting.note} />
            <SubmitFeedback
              pendingLabel="更新中…"

            >
              変更を保存
            </SubmitFeedback>
          </NativeSubmitForm>
        </details>
        <NativeSubmitForm className="cancel-meeting-form" action="/api/save?op=cancelMeeting">
          <input type="hidden" name="id" value={meeting.id} />
          <SubmitFeedback
            className="danger-button meeting-action-icon"
            pendingLabel="削除中…"

            confirmMessage={
              meeting.googleEventId
                ? "アプリとGoogleカレンダーから、この1on1予定を削除しますか？ この操作は元に戻せません。"
                : "この1on1予定を削除しますか？ 過去記録は保持されます。"
            }
            ariaLabel="予定を削除"
            title="予定を削除"
          >
            <Trash2 size={17} />
          </SubmitFeedback>
        </NativeSubmitForm>
      </div>
    </div>
  );
}

function ProjectGoogleSync({
  project,
}: {
  project: typeof projects.$inferSelect;
}) {
  const synced =
      project.googleSyncStatus === "同期済み" && Boolean(project.googleEventId),
    syncLabel =
      project.googleSyncStatus === "更新待ち"
        ? "カレンダーを更新"
        : project.googleSyncStatus === "同期エラー"
          ? "カレンダー同期を再試行"
          : "カレンダーに追加";
  return (
    <section className="panel google-sync-card">
      <div>
        <h3>Googleカレンダー連携</h3>
        <p>
          {synced
            ? "追加済みです。企画を編集すると更新できるようになります。"
            : "このイベントをNEXUS専用カレンダーへ反映します。"}
        </p>
      </div>
      {synced ? (
        <button
          type="button"
          className="calendar-icon-button google-sync-locked"
          disabled
        >
          <GoogleCalendarIcon />
          <span className="calendar-button-label">カレンダー追加済み</span>
        </button>
      ) : (
        <NativeSubmitForm action="/api/save?op=syncProjectToGoogle">
          <input type="hidden" name="id" value={project.id} />
          <SubmitFeedback
            className="calendar-icon-button"
            pendingLabel="反映中…"

            confirmMessage={
              project.googleEventId
                ? "Googleカレンダーのイベントを更新しますか？"
                : "このイベントをGoogleカレンダーに追加しますか？"
            }
          >
            <GoogleCalendarIcon />
            <span className="calendar-button-label">{syncLabel}</span>
          </SubmitFeedback>
        </NativeSubmitForm>
      )}
    </section>
  );
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireChatGPTUser("/");
  const p = await searchParams;
  let requestedView = typeof p.view === "string" ? p.view : "dashboard";
  if (requestedView === "records") {
    requestedView =
      p.tab === "notes"
        ? "notes"
        : p.tab === "actions"
          ? "actions"
          : "profiles";
  }
  const legacyViews: Record<string, string> = {
    members: "settings",
    follow: "meetings",
  };
  const view = labels[requestedView]
    ? requestedView
    : (legacyViews[requestedView] ?? "dashboard");
  const db = getDb();
  const now = today();
  const [ms, mts, ats, nts, fts, ps, pms, config, googleConnection] =
    await Promise.all([
      db
        .select()
        .from(members)
        .orderBy(asc(members.category), asc(members.name)),
      db
        .select({ meeting: meetings, member: members })
        .from(meetings)
        .innerJoin(members, eq(meetings.memberId, members.id))
        .where(ne(meetings.status, "キャンセル"))
        .orderBy(asc(meetings.scheduledAt)),
      db
        .select({ action: actions, member: members })
        .from(actions)
        .innerJoin(members, eq(actions.memberId, members.id))
        .orderBy(asc(actions.dueAt)),
      db
        .select({ note: meetingNotes, member: members })
        .from(meetingNotes)
        .innerJoin(members, eq(meetingNotes.memberId, members.id))
        .orderBy(desc(meetingNotes.heldAt), desc(meetingNotes.id)),
      db
        .select({ task: followTasks, member: members, project: projects })
        .from(followTasks)
        .innerJoin(members, eq(followTasks.memberId, members.id))
        .leftJoin(projects, eq(followTasks.projectId, projects.id))
        .orderBy(asc(followTasks.scheduledAt)),
      db
        .select({ project: projects, lead: members })
        .from(projects)
        .innerJoin(members, eq(projects.leadMemberId, members.id))
        .orderBy(desc(projects.updatedAt)),
      db
        .select({ link: projectMembers, member: members })
        .from(projectMembers)
        .innerJoin(members, eq(projectMembers.memberId, members.id)),
      db.select().from(settings),
      db.select({ id: googleConnections.id }).from(googleConnections).where(eq(googleConnections.id, 1)).limit(1),
    ]);
  const googleConnected = googleConnection.length > 0;
  const googleProblem = view === "settings" && p.tab === "connections" && googleConnected
    ? await checkGoogleCalendarConnection()
    : null;
  const staleDays = config[0]?.staleDays ?? 30;
  const q = typeof p.q === "string" ? p.q.trim().toLowerCase() : "",
    activity = typeof p.activity === "string" ? p.activity : "",
    category = typeof p.category === "string" ? p.category : "",
    showMeetings = p.hideMeetings !== "1",
    showEvents = p.hideEvents !== "1",
    settingsTab =
      typeof p.tab === "string" &&
      [
        "members",
        "connections",
        "notifications",
        "permissions",
        "feedback",
      ].includes(p.tab)
        ? p.tab
        : "members",
    dashboardScope = p.scope === "all" ? "all" : "mine",
    actionScope = p.scope === "all" ? "all" : "mine";
  const projectQ =
      typeof p.projectQ === "string" ? p.projectQ.trim().toLowerCase() : "",
    projectStatus = typeof p.projectStatus === "string" ? p.projectStatus : "",
    projectType = typeof p.projectType === "string" ? p.projectType : "",
    projectAudience =
      typeof p.projectAudience === "string" ? p.projectAudience : "",
    projectLead =
      Number(typeof p.projectLead === "string" ? p.projectLead : "") || 0;
  const currentMonth = now.slice(0, 7),
    requestedMonth =
      typeof p.calendarMonth === "string" &&
      /^\d{4}-\d{2}$/.test(p.calendarMonth)
        ? p.calendarMonth
        : currentMonth,
    calendarMonth =
      Math.abs(monthDistance(currentMonth, requestedMonth)) <= 2
        ? requestedMonth
        : currentMonth;
  const selectedCalendarDate =
    typeof p.newDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(p.newDate) &&
    p.newDate.startsWith(`${calendarMonth}-`)
      ? p.newDate
      : "";
  const allTraineeMembers = ms.filter((m) => m.category === "研修生"),
    traineeMembers = allTraineeMembers.filter((m) => m.status !== "活動終了"),
    operatorMembers = ms.filter((m) => m.category === "準運営");
  const operatorProfile = operatorMembers.find(
    (m) => m.name === user.displayName,
  );
  const shownMs = (
    activity === "活動終了" ? allTraineeMembers : traineeMembers
  ).filter(
    (m) =>
      (!q ||
        [m.name, m.owner, m.discordId ?? ""].some((x) =>
          x.toLowerCase().includes(q),
        )) &&
      (!activity || m.status === activity),
  );
  const shownMembers = ms.filter(
    (m) =>
      (!q ||
        [m.name, m.owner, m.discordId ?? "", m.accountId ?? ""].some((x) =>
          x.toLowerCase().includes(q),
        )) &&
      (!activity || m.status === activity) &&
      (!category || m.category === category),
  );
  const filteredProjects = ps.filter(
    ({ project, lead }) =>
      (!projectQ ||
        [project.name, project.summary, project.operator, lead.name].some(
          (value) => value.toLowerCase().includes(projectQ),
        )) &&
      (!projectStatus || project.status === projectStatus) &&
      (!projectType || project.eventType === projectType) &&
      (!projectAudience || project.eventAudience === projectAudience) &&
      (!projectLead || project.leadMemberId === projectLead),
  );
  const reminders = traineeMembers.filter(
    (m) =>
      m.followStatus === "継続フォロー対象" &&
      (!m.lastMeetingAt ||
        (Date.parse(now) - Date.parse(m.lastMeetingAt)) / 86400000 >=
          staleDays),
  );
  const upcomingMeetings = mts.filter(
      (x) =>
        x.meeting.status !== "実施済み" &&
        x.meeting.scheduledAt.slice(0, 10) >= now,
    ),
    openTasks = fts.filter((x) => x.task.status !== "完了"),
    unscheduled = openTasks.filter((x) => !x.task.scheduledAt),
    unscheduledOneOnOnes = unscheduled.filter((x) => x.task.kind === "1on1"),
    activeProjects = ps.filter((x) =>
      ["企画中", "準備中"].includes(x.project.status),
    );
  const nextMeetingDates = Object.fromEntries(
    traineeMembers.map((member) => [
      member.id,
      upcomingMeetings
        .find((item) => item.meeting.memberId === member.id)
        ?.meeting.scheduledAt.slice(0, 10) ?? null,
    ]),
  );
  for (const member of traineeMembers)
    member.nextMeetingAt = nextMeetingDates[member.id];
  const weekEnd = new Date(`${now}T00:00:00+09:00`);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const weekEndKey = weekEnd.toLocaleDateString("sv-SE", {
    timeZone: "Asia/Tokyo",
  });
  const weeklyMeetings = upcomingMeetings.filter(
    (x) => x.meeting.scheduledAt.slice(0, 10) <= weekEndKey,
  );
  const groupedOpenActions = groupActionRows(ats, true),
    groupedOpenMineActions = splitActionsForOperator(
      groupedOpenActions,
      ats,
      user.displayName,
    ),
    shownActions =
      actionScope === "mine" ? groupedOpenMineActions : groupedOpenActions,
    groupedDashboardActions =
      dashboardScope === "mine"
        ? groupedOpenMineActions
        : groupedOpenActions;
  const selectedMember = ms.find((m) => m.id === Number(p.member)),
    selectedProject = ps.find((x) => x.project.id === Number(p.project)),
    selectedAction =
      shownActions.find((item) => item.key === p.na) ??
      groupedOpenActions.find((item) => item.key === p.na);
  const drafts = ["profile", "notes", "dashboard"].includes(view)
    ? await db.select({
      id: meetingNoteDrafts.id,
      revision: meetingNoteDrafts.revision,
      fields: meetingNoteDrafts.fields,
      updatedAt: meetingNoteDrafts.updatedAt,
    }).from(meetingNoteDrafts)
      .where(and(eq(meetingNoteDrafts.owner, user.displayName), eq(meetingNoteDrafts.closed, false)))
      .orderBy(desc(meetingNoteDrafts.updatedAt))
    : [];
  const resumedDraft = view === "notes" && isNoteDraftId(p.draft)
    ? drafts.find((draft) => draft.id === p.draft)
    : undefined;
  const selectedNoteId = resumedDraft?.fields.id ?? p.note;
  const selectedNote = view === "notes" && typeof selectedNoteId === "string"
    ? nts.find(({ note }) => String(note.id) === selectedNoteId)
    : undefined;
  const sourceMeetingId = resumedDraft?.fields.meetingId ?? p.fromMeeting;
  const sourceMeeting = view === "notes" && typeof sourceMeetingId === "string"
    ? mts.find(({ meeting }) => String(meeting.id) === sourceMeetingId)
    : undefined;
  const newDraft = resumedDraft && !resumedDraft.fields.id ? resumedDraft : undefined;
  const defaultNewDraft = drafts.find(({ fields }) => !fields.id && !fields.meetingId);
  const draftOptions = (scope: string, saved?: (typeof drafts)[number], fresh?: boolean): NoteDraftOptions => ({
    owner: user.displayName, scope, saved, fresh,
  });
  const standaloneNoteForm = Boolean(sourceMeeting || p.newNote === "1" || newDraft);
  const activeNewNote = newDraft ?? (sourceMeeting
    ? drafts.find(({ fields }) => fields.meetingId === String(sourceMeeting.meeting.id) && !fields.id)
    : p.freshDraft !== "1" ? defaultNewDraft : undefined);
  const noteByMeeting = new Map(nts.filter(({ note }) => note.meetingId !== null)
    .map(({ note }) => [note.meetingId, note.id]));
  const displayedNotes = selectedNote
    ? [selectedNote, ...nts.filter(({ note }) => note.id !== selectedNote.note.id)]
    : nts;
  const meetingNotesCopyText = formatMeetingNotesForDiscord(nts);
  // 完了後も「成果を複数コピー」から保存済みの成果を取り出せる。
  const copySource = view === "actions" && actionScope === "mine"
    ? splitActionsForOperator(groupActionRows(ats), ats, user.displayName)
    : [];
  const naCopyItems = copySource.flatMap((item) => {
    const text = formatNaResultBlock(item);
    return item.members.length === 1 && text
      ? [{ key: item.key, member: item.members[0], title: item.title, text }]
      : [];
  });
  const memberSelect = (name = "memberId", selected?: number) => (
    <label className="field">
      <span>対象メンバー</span>
      <select name={name} defaultValue={selected}>
        {traineeMembers.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
    </label>
  );
  const memberMultiSelect = () => (
    <MemberMultiSelect
      members={traineeMembers.map(({ id, name, avatarEmoji }) => ({
        id,
        name,
        avatarEmoji,
      }))}
    />
  );
  const projectSelect = (
    <label className="field">
      <span>関連する企画</span>
      <select name="projectId">
        <option value="">なし</option>
        {ps.map((x) => (
          <option key={x.project.id} value={x.project.id}>
            {x.project.name}
          </option>
        ))}
      </select>
    </label>
  );
  const noteFields = (n?: typeof meetingNotes.$inferSelect) => (
    <>
      {!n && (sourceMeeting ? (
        <div className="field">
          <span>相手</span>
          <strong>{sourceMeeting.member.name}</strong>
          <input type="hidden" name="memberId" value={sourceMeeting.member.id} />
          <input type="hidden" name="meetingId" value={sourceMeeting.meeting.id} />
        </div>
      ) : memberSelect("memberId", Number(newDraft?.fields.memberId) || undefined))}
      <div className="form-grid">
        <Field
          label="日付"
          name="heldAt"
          type="date"
          required
          defaultValue={n?.heldAt ?? sourceMeeting?.meeting.scheduledAt.slice(0, 10) ?? now}
        />
        <Field
          label="記録者"
          name="recorder"
          required
          defaultValue={n?.recorder || user.displayName}
        />
      </div>
      <Area
        label="最近の状況（箇条書き）"
        name="recentState"
        defaultValue={n?.recentState}
      />
      <Area
        label="話した内容・トピック"
        name="topics"
        defaultValue={n?.topics}
      />
      <Area label="課題・悩み" name="concerns" defaultValue={n?.concerns} />
      <Area label="良かった点" name="positives" defaultValue={n?.positives} />
      <div className="form-grid">
        <Area
          label="今後のアクション：本人"
          name="memberAction"
          defaultValue={n?.memberAction}
        />
        <Area
          label="今後のアクション：自分"
          name="operatorAction"
          defaultValue={n?.operatorAction}
        />
      </div>
      <Area label="メモ" name="otherNote" defaultValue={n?.otherNote} />
      <Area
        label="議事録・文字起こし貼り付け"
        name="transcriptText"
        defaultValue={n?.transcriptText}
      />
      <Field
        label="外部議事録URL"
        name="externalUrl"
        type="url"
        defaultValue={n?.externalUrl}
      />
    </>
  );
  const quickMeetingNote = (
    <FormBox compact label="面談記録" action="/api/meeting-notes" noteDraft={draftOptions("new", defaultNewDraft)}>
      {noteFields()}
    </FormBox>
  );
  const quickTask = (
    <FormBox compact label="NA" action="/api/na">
      <input type="hidden" name="naMode" value="action" />
      {memberMultiSelect()}
      <NaDestinationFields />
      <Field label="タスク名" name="title" required />
      <Area label="タスクの内容" name="details" />
      <input type="hidden" name="assigneeType" value="運営" />
      <Field
        label="担当準運営（全員選択時は研修生別に自動設定）"
        name="assigneeName"
        required
        defaultValue={user.displayName}
      />
      <Field label="期限（任意）" name="dueAt" type="date" />
    </FormBox>
  );
  const quickProject = (
    <FormBox
      compact
      label="企画・イベント"
      action="/api/save?op=addProject"
      confirmMessage="このイベントをGoogleカレンダーにも追加しますか？"
      confirmWhenChecked="syncToGoogle"
    >
      <Field label="企画名" name="name" required />
      {memberSelect("leadMemberId")}
      <Select
        label="Googleカレンダーでの表示"
        name="eventAudience"
        values={eventAudiences}
        defaultValue="主担当メンバー"
      />
      <Select
        label="イベント区分"
        name="eventType"
        values={eventTypes}
        defaultValue="内部イベント"
      />
      <Field
        label="担当準運営"
        name="operator"
        defaultValue={user.displayName}
      />
      <Select label="状況" name="status" values={projectStatuses} />
      <Field label="目標日・開催日（任意）" name="targetAt" type="date" />
      <Area label="概要" name="summary" />
      <GoogleSyncOption connected={googleConnected} />
    </FormBox>
  );
  const quickAction = (
    <FormBox compact label="NA" action="/api/na">
      <input type="hidden" name="naMode" value="action" />
      {memberMultiSelect()}
      <NaDestinationFields />
      <Field label="タスク名" name="title" required />
      <Area label="タスクの内容" name="details" />
      <input type="hidden" name="assigneeType" value="運営" />
      <Field
        label="担当準運営（全員選択時は研修生別に自動設定）"
        name="assigneeName"
        required
        defaultValue={user.displayName}
      />
      <Field label="実行期限（任意）" name="dueAt" type="date" />
    </FormBox>
  );
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <img
            className="brand-mark"
            src="/app-icon-192.png"
            alt="管理アプリ"
          />
          <div>
            <strong>管理アプリ</strong>
          </div>
        </div>
        <nav>
          {nav.map(([id, Icon]) => (
            <a
              key={id}
              href={`/?view=${id}`}
              className={view === id ? "active" : ""}
            >
              <Icon size={19} />
              <span>{labels[id]}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="profile">
            <span>
              {operatorEmoji(user.displayName, operatorProfile?.avatarEmoji)}
            </span>
            <div>
              <strong>{user.displayName}</strong>
              <small>準運営</small>
            </div>
          </div>
          <form action="/api/logout" method="post">
            <button className="logout-button" type="submit">
              ログアウト
            </button>
          </form>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <div>
            <p>
              {new Intl.DateTimeFormat("ja-JP", {
                dateStyle: "full",
                timeZone: "Asia/Tokyo",
              }).format(new Date())}
            </p>
            <h1>{labels[view]}</h1>
          </div>
          <div className="top-actions">
            <form className="search">
              <input type="hidden" name="view" value="settings" />
              <input type="hidden" name="tab" value="members" />
              <Search size={17} />
              <input name="q" defaultValue={q} placeholder="メンバーを検索" />
            </form>
            <a
              className="avatar"
              href="/?view=profile"
              aria-label="自分のプロフィール"
              title="自分のプロフィール"
            >
              {operatorEmoji(user.displayName, operatorProfile?.avatarEmoji)}
            </a>
            <form className="mobile-logout" action="/api/logout" method="post">
              <button type="submit" aria-label="ログアウト" title="ログアウト">
                <LogOut size={20} />
              </button>
            </form>
          </div>
        </header>
        <div className="content">
          {p.saved === "meeting" && !p.syncWarning && <SaveResultBanner kind="success" />}
          {p.saveError === "meeting" && <SaveResultBanner kind="error" />}
          {p.saved === "na" && (
            <SaveResultBanner kind="success" itemLabel="NA" />
          )}
          {p.saveError === "na" && (
            <SaveResultBanner kind="error" itemLabel="NA" />
          )}
          {p.saveError === "note" && (
            <SaveResultBanner kind="error" itemLabel="面談記録" />
          )}
          {p.saved === "change" && !p.syncWarning && (
            <SaveResultBanner kind="success" itemLabel="変更" />
          )}
          {p.saveError === "change" && (
            <SaveResultBanner kind="error" itemLabel="変更" reconnectGoogle={p.googleReconnect === "1"} />
          )}
          {(p.syncWarning === "1" || p.syncWarning === "reconnect") && (
            <SaveResultBanner kind="warning" reconnectGoogle={p.syncWarning === "reconnect"} />
          )}

          {view === "profile" && operatorProfile && (
            <>
              <section className="detail-hero operator-profile-hero">
                <div className="member-avatar xlarge" aria-hidden="true">
                  {operatorEmoji(
                    operatorProfile.name,
                    operatorProfile.avatarEmoji,
                  )}
                </div>
                <div>
                  <div className="detail-title">
                    <h2>{operatorProfile.name}</h2>
                    <Badge tone="blue">準運営</Badge>
                  </div>
                  <p>
                    {operatorProfile.challenges ||
                      "強み・できることは未登録です"}
                  </p>
                </div>
              </section>
              <NativeSubmitForm
                className="panel operator-profile-form"
                action="/api/save?op=updateOwnOperatorProfile"
              >
                <h3>プロフィールを編集</h3>
                <EmojiSelect
                  defaultValue={operatorEmoji(
                    operatorProfile.name,
                    operatorProfile.avatarEmoji,
                  )}
                />
                <Area
                  label="強み・できること"
                  name="strengths"
                  defaultValue={operatorProfile.challenges}
                />
                <SubmitFeedback
                  pendingLabel="更新中…"

                >
                  変更を保存
                </SubmitFeedback>
              </NativeSubmitForm>
            </>
          )}
          {view === "profile" && !operatorProfile && (
            <section className="panel">
              <h2>{user.displayName}</h2>
            </section>
          )}
          {view === "profile" && (
            <section className="panel spaced note-drafts">
              <div className="panel-head">
                <h3>面談記録の下書き</h3>
                <a href="/?view=notes&newNote=1&freshDraft=1#record-create">新しく書く</a>
              </div>
              {drafts.length ? drafts.map((draft) => {
                const note = nts.find(({ note }) => String(note.id) === draft.fields.id);
                const meeting = mts.find(({ meeting }) => String(meeting.id) === draft.fields.meetingId);
                const memberName = note?.member.name ?? meeting?.member.name
                  ?? ms.find(({ id }) => String(id) === draft.fields.memberId)?.name;
                return (
                  <a className="mini-record draft-list-row" key={draft.id} href={`/?view=notes&draft=${draft.id}${draft.fields.id ? "" : "#record-create"}`}>
                    <div className="grow">
                      <strong>{memberName || "相手未選択"} · {draft.fields.id ? "記録の編集" : "新しい記録"}</strong>
                      <span>更新 {new Intl.DateTimeFormat("ja-JP", {
                        month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tokyo",
                      }).format(new Date(draft.updatedAt))}</span>
                    </div>
                    <span>続きを書く</span>
                  </a>
                );
              }) : <p>下書きはまだありません。</p>}
            </section>
          )}

          {view === "dashboard" && (
            <>
              <Intro
                title="運営状況"
                sub="自分の対応事項と、準運営全体の動きを切り替えて確認できます。"
              >
                <div className="scope-switch">
                  <a
                    className={dashboardScope === "mine" ? "active" : ""}
                    href="/?view=dashboard&scope=mine"
                  >
                    自分の担当
                  </a>
                  <a
                    className={dashboardScope === "all" ? "active" : ""}
                    href="/?view=dashboard&scope=all"
                  >
                    準運営全体
                  </a>
                </div>
              </Intro>
              <section className="quick-bar">
                <strong>クイック登録</strong>
                <FormBox
                  compact
                  label="1on1"
                  action="/api/meetings"
                  confirmMessage="この1on1をGoogleカレンダーにも追加しますか？"
                  confirmWhenChecked="syncToGoogle"
                >
                  {memberSelect()}
                  <Select
                    label="1on1の種類"
                    name="meetingType"
                    values={meetingTypes}
                    defaultValue="定例"
                  />
                  <Field
                    label="担当準運営"
                    name="owner"
                    required
                    defaultValue={user.displayName}
                  />
                  <Field
                    label="予定日時"
                    name="scheduledAt"
                    type="datetime-local"
                    required
                  />
                  <Area label="メモ" name="note" />
                  <GoogleSyncOption connected={googleConnected} meet />
                </FormBox>
                {quickMeetingNote}
                {quickAction}
                {quickProject}
              </section>
              <section className="stats">
                <a href="/?view=meetings">
                  <i className="stat-icon mint">
                    <CalendarDays />
                  </i>
                  <div>
                    <span>今週の1on1</span>
                    <strong>
                      {weeklyMeetings.length}
                      <small>件</small>
                    </strong>
                  </div>
                </a>
                <a href="/?view=meetings">
                  <i className="stat-icon amber">
                    <ListTodo />
                  </i>
                  <div>
                    <span>日程未確定の1on1</span>
                    <strong>
                      {unscheduledOneOnOnes.length}
                      <small>件</small>
                    </strong>
                  </div>
                </a>
                <a href={`/?view=actions&scope=${dashboardScope}`}>
                  <i className="stat-icon blue">
                    <ClipboardCheck />
                  </i>
                  <div>
                    <span>
                      {dashboardScope === "mine"
                        ? "自分の未完了NA"
                        : "全体の未完了NA"}
                    </span>
                    <strong>
                      {groupedDashboardActions.length}
                      <small>件</small>
                    </strong>
                  </div>
                </a>
                <a href="/?view=profiles">
                  <i className="stat-icon coral">
                    <AlertCircle />
                  </i>
                  <div>
                    <span>フォロー確認</span>
                    <strong>
                      {reminders.length}
                      <small>名</small>
                    </strong>
                  </div>
                </a>
              </section>
              <section className="dashboard-grid">
                <Panel title="今週の1on1" href="/?view=meetings">
                  {weeklyMeetings.slice(0, 4).map(({ meeting, member }) => (
                    <Row
                      key={meeting.id}
                      title={member.name}
                      sub={`${fmtTime(meeting.scheduledAt)} · 担当 ${meeting.owner}`}
                      badge={meetingLabel(meeting.meetingType)}
                    />
                  ))}
                </Panel>
                <Panel title="日程未確定の1on1" href="/?view=meetings">
                  {unscheduledOneOnOnes.slice(0, 4).map(({ task, member }) => (
                    <Row
                      key={task.id}
                      title={task.content}
                      sub={`${member.name} · 担当 ${task.operator}`}
                      badge="日程未確定"
                      tone="amber"
                    />
                  ))}
                </Panel>
                <Panel
                  title={
                    dashboardScope === "mine"
                      ? "自分が担当する未完了NA"
                      : "準運営全体の未完了NA"
                  }
                  href={`/?view=actions&scope=${dashboardScope}`}
                >
                  {groupedDashboardActions.slice(0, 4).map((item) => (
                    <Row
                      key={item.key}
                      title={item.title}
                      sub={`対象 ${compactNames(item.members)} · 担当 ${compactNames(item.assignees)} · 期限 ${fmt(item.dueAt)}`}
                      badge={item.status}
                      tone={naStatusTone(item.status)}
                      href={`/?view=actions&scope=${dashboardScope}&na=${encodeURIComponent(item.key)}`}
                    />
                  ))}
                </Panel>
                <Panel title="進行中の企画・イベント" href="/?view=projects">
                  {activeProjects.slice(0, 4).map(({ project, lead }) => (
                    <Row
                      key={project.id}
                      title={project.name}
                      sub={`${lead.name} · 次：${project.nextStep || "未設定"}`}
                      badge={project.status}
                      tone="blue"
                    />
                  ))}
                </Panel>
                <Panel title="1on1のフォロー確認" href="/?view=profiles">
                  {reminders.slice(0, 4).map((m) => (
                    <Row
                      key={m.id}
                      title={m.name}
                      sub={`前回 ${fmt(m.lastMeetingAt)} · 担当 ${m.owner}`}
                      badge="確認候補"
                      tone="red"
                    />
                  ))}
                </Panel>
                <Panel title="最近の面談記録" href="/?view=notes">
                  {nts.slice(0, 4).map(({ note, member }) => (
                    <Row
                      key={note.id}
                      title={member.name}
                      sub={`${fmt(note.heldAt)} · ${note.topics}`}
                      badge={note.recorder || "記録者未設定"}
                      href={`/?view=notes&note=${note.id}`}
                    />
                  ))}
                </Panel>
              </section>
            </>
          )}

          {view === "meetings" && (
            <>
              <Intro
                title="1on1予定"
                sub="日程確定済みと日程未確定の1on1を分けて管理します。"
              >
                <div className="calendar-controls">
                  <FormBox
                    label="1on1"
                    action="/api/meetings"
                    confirmMessage="この1on1をGoogleカレンダーにも追加しますか？"
                    confirmWhenChecked="syncToGoogle"
                  >
                    {memberSelect()}
                    <Select
                      label="1on1の種類"
                      name="meetingType"
                      values={meetingTypes}
                      defaultValue="定例"
                    />
                    <Field
                      label="担当準運営"
                      name="owner"
                      required
                      defaultValue={user.displayName}
                    />
                    <Field
                      label="予定日時"
                      name="scheduledAt"
                      type="datetime-local"
                      required
                    />
                    <Area label="メモ" name="note" />
                    <GoogleSyncOption connected={googleConnected} meet />
                  </FormBox>
                  <a className="note-create-link" href="/?view=notes&newNote=1#record-create">
                    <Plus size={17} /> 面談記録
                  </a>
                  {quickTask}
                </div>
              </Intro>
              <section className="section-title">
                <h3>日程確定済み</h3>
                <Badge tone="blue">{mts.length}件</Badge>
              </section>
              <section className="panel list-panel">
                {mts.length ? (
                  mts.map(({ meeting, member }) => (
                    <article className="schedule-row" key={meeting.id}>
                      <div className="date-box">
                        <b>{Number(meeting.scheduledAt.slice(8, 10))}</b>
                        <span>{Number(meeting.scheduledAt.slice(5, 7))}月</span>
                      </div>
                      <div className="schedule-main">
                        <div className="schedule-person">
                          <MemberAvatar member={member} />
                          <div>
                            <h3>{member.name}</h3>
                            <p>
                              {fmtTime(meeting.scheduledAt)} · 担当{" "}
                              {meeting.owner}
                            </p>
                          </div>
                        </div>
                        <div className="meeting-links">
                          {meeting.googleMeetUrl && (
                            <a
                              className="google-link"
                              href={meeting.googleMeetUrl}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Google Meetを開く
                            </a>
                          )}
                        </div>
                      </div>
                      <div className="schedule-meta">
                        <span
                          className={`meeting-type meeting-${meetingTone(meeting.meetingType)}`}
                        >
                          {meetingLabel(meeting.meetingType)}
                        </span>
                        <Badge
                          tone={
                            meeting.status === "実施済み"
                              ? "mint"
                              : meeting.scheduledAt.slice(0, 10) < now
                                ? "red"
                                : "blue"
                          }
                        >
                          {meeting.status}
                        </Badge>
                        {meeting.googleSyncStatus === "同期済み" && (
                          <Badge tone="mint">Google同期済み</Badge>
                        )}
                        {meeting.googleSyncStatus === "同期エラー" && (
                          <Badge tone="red">Google同期エラー</Badge>
                        )}
                        {meeting.googleSyncStatus === "更新待ち" && (
                          <Badge tone="amber">Google更新待ち</Badge>
                        )}
                      </div>
                      <MeetingActions
                        meeting={meeting}
                        googleConnected={googleConnected}
                        noteId={noteByMeeting.get(meeting.id)}
                      />
                      {meeting.note && (
                        <p className="note-text">{meeting.note}</p>
                      )}
                    </article>
                  ))
                ) : (
                  <Empty text="日程確定済みの1on1はありません。" />
                )}
              </section>
              <section className="section-title section-spaced">
                <h3>日程未確定</h3>
                <Badge tone="amber">{unscheduledOneOnOnes.length}件</Badge>
              </section>
              <section className="panel list-panel">
                {unscheduledOneOnOnes.length ? (
                  unscheduledOneOnOnes.map(({ task, member }) => (
                    <article className="table-row unscheduled-one-on-one" key={task.id}>
                      <div className="grow">
                        <strong className="preline">{task.content}</strong>
                        <span>{member.name} · 担当 {task.operator}</span>
                      </div>
                      <div className="row-badges">
                        <Badge tone="red">重要</Badge>
                        <Badge tone="amber">日程未確定</Badge>
                      </div>
                      <div className="unscheduled-one-on-one-actions">
                        <NativeSubmitForm
                          className="unscheduled-one-on-one-schedule"
                          action="/api/save?op=scheduleFollowOneOnOne"
                        >
                          <input type="hidden" name="id" value={task.id} />
                          <select
                            name="meetingType"
                            defaultValue={task.meetingType || "重要"}
                            aria-label="1on1の種類"
                          >
                            {meetingTypes.map((type) => (
                              <option key={type}>{type}</option>
                            ))}
                          </select>
                          <input
                            name="scheduledAt"
                            type="datetime-local"
                            required
                            aria-label={`${member.name}の予定日時`}
                          />
                          <SubmitFeedback
                            pendingLabel="移動中…"

                          >
                            日程を確定
                          </SubmitFeedback>
                        </NativeSubmitForm>
                        <NativeSubmitForm action="/api/save?op=deleteUnscheduledOneOnOne">
                          <input type="hidden" name="id" value={task.id} />
                          <SubmitFeedback
                            className="danger-button meeting-action-icon"
                            pendingLabel="削除中…"

                            confirmMessage={`${member.name}の日程未確定1on1を削除しますか？ この操作は元に戻せません。`}
                            ariaLabel="日程未確定の1on1を削除"
                            title="日程未確定の1on1を削除"
                          >
                            <Trash2 size={17} />
                          </SubmitFeedback>
                        </NativeSubmitForm>
                      </div>
                    </article>
                  ))
                ) : (
                  <Empty text="日程未確定の1on1はありません。" />
                )}
              </section>
            </>
          )}

          {view === "calendar" && (
            <CalendarView
              meetings={mts}
              tasks={fts}
              projects={ps}
              members={traineeMembers}
              operators={operatorMembers}
              now={now}
              monthKey={calendarMonth}
              currentMonth={currentMonth}
              selectedDate={selectedCalendarDate}
              showMeetings={showMeetings}
              showEvents={showEvents}
              googleConnected={googleConnected}
              ownerName={user.displayName}
            />
          )}

          {view === "profiles" && selectedMember && (
            <MemberDetail
              member={selectedMember}
              operators={operatorMembers}
              notes={nts
                .filter((x) => x.member.id === selectedMember.id)
                .map((x) => x.note)}
              projects={ps.filter((x) =>
                pms.some(
                  (pm) =>
                    pm.link.projectId === x.project.id &&
                    pm.member.id === selectedMember.id,
                ),
              )}
              backHref="/?view=profiles"
              editable={false}
            />
          )}

          {view === "profiles" && !selectedMember && (
            <>
              <form className="filter-bar member-filter">
                <input type="hidden" name="view" value="profiles" />
                <input name="q" defaultValue={q} placeholder="名前で検索" />
                <select name="activity" defaultValue={activity}>
                  <option value="">活動中・休止中</option>
                  {activityStatuses.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
                <button>絞り込む</button>
              </form>
              <MemberCards items={shownMs} hrefBase="/?view=profiles" />
            </>
          )}

          {view === "notes" && (
            <>
              <Intro title="面談記録">
                <div className="intro-actions">
                  <CopyTextButton
                    text={meetingNotesCopyText}
                    label="1on1記録をまとめてコピー"
                    emptyLabel="コピーできる1on1記録がありません"
                  />
                  {!standaloneNoteForm && (
                    <FormBox label="記録を作成" action="/api/meeting-notes" noteDraft={draftOptions("new", defaultNewDraft)}>
                      {noteFields()}
                    </FormBox>
                  )}
                </div>
              </Intro>
              {standaloneNoteForm && (
                <NativeSubmitForm action="/api/meeting-notes" className="panel note-create-form" id="record-create"
                  noteDraft={draftOptions(sourceMeeting ? `meeting-${sourceMeeting.meeting.id}` : "new", activeNewNote, p.freshDraft === "1")}
                >
                  <h3>面談記録を書く</h3>
                  {noteFields()}
                  <SubmitFeedback>保存する</SubmitFeedback>
                </NativeSubmitForm>
              )}
              <section className="note-records">
                {displayedNotes.length ? (
                  displayedNotes.map(({ note, member }) => (
                    <details key={note.id} className="panel note-card" open={note.id === selectedNote?.note.id}>
                        <summary className="note-card-summary">
                          <time dateTime={note.heldAt}>{fmt(note.heldAt)}</time>
                          <div>
                            <strong>{member.name}</strong>
                            <p>記録者：{note.recorder || "未設定"}</p>
                          </div>
                          {p.saved === "note" && note.id === selectedNote?.note.id && (
                            <span role="status"><Badge tone="mint">保存しました</Badge></span>
                          )}
                          <ChevronRight size={18} className="note-card-chevron" aria-hidden="true" />
                        </summary>
                        <div className="note-card-body">
                        {note.recentState && (
                          <>
                            <h4>最近の状況</h4>
                            <p className="preline">{note.recentState}</p>
                          </>
                        )}
                        {note.topics && (
                          <>
                            <h4>話した内容</h4>
                            <p className="preline">{note.topics}</p>
                          </>
                        )}
                        {note.concerns && (
                          <>
                            <h4>課題・悩み</h4>
                            <p className="preline">{note.concerns}</p>
                          </>
                        )}
                        {note.positives && (
                          <>
                            <h4>良かった点</h4>
                            <p className="preline">{note.positives}</p>
                          </>
                        )}
                        {note.memberAction && (
                          <p>
                            <strong>本人：</strong>
                            {note.memberAction}
                          </p>
                        )}
                        {note.operatorAction && (
                          <p>
                            <strong>自分：</strong>
                            {note.operatorAction}
                          </p>
                        )}
                        {note.otherNote && (
                          <>
                            <h4>メモ</h4>
                            <p className="preline">{note.otherNote}</p>
                          </>
                        )}
                        {note.transcriptText && (
                          <details className="inline-edit">
                            <summary>議事録・文字起こし</summary>
                            <p className="preline">{note.transcriptText}</p>
                          </details>
                        )}
                        {note.externalUrl && (
                          <a
                            className="text-link"
                            href={note.externalUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            外部議事録を開く
                          </a>
                        )}
                        <a className="text-link" href={`/?view=profiles&member=${member.id}`}>個人カルテを開く</a>
                        <details className="inline-edit" open={resumedDraft?.fields.id === String(note.id)}>
                          <summary>記録を編集</summary>
                          <NativeSubmitForm action="/api/meeting-notes" noteDraft={draftOptions(
                            `edit-${note.id}`,
                            resumedDraft?.fields.id === String(note.id) ? resumedDraft
                              : drafts.find(({ fields }) => fields.id === String(note.id)),
                          )}>
                            <input type="hidden" name="id" value={note.id} />
                            {noteFields(note)}
                            <SubmitFeedback pendingLabel="更新中…">更新する</SubmitFeedback>
                          </NativeSubmitForm>
                        </details>
                        </div>
                    </details>
                  ))
                ) : (
                  <Empty text="面談記録はまだありません。" />
                )}
              </section>
            </>
          )}

          {view === "actions" && selectedAction && (
            <>
              <a
                className="page-back-arrow top"
                href={`/?view=actions&scope=${actionScope}`}
                aria-label="NA一覧に戻る"
                title="NA一覧に戻る"
              >
                <ArrowLeft size={20} />
              </a>
              <section className="panel na-detail">
                <div className="panel-head">
                  <div>
                    <h2>{selectedAction.title}</h2>
                    <p>
                      対象 {compactNames(selectedAction.members)} · 担当{" "}
                      {compactNames(selectedAction.assignees)}
                    </p>
                  </div>
                  <Badge tone={naStatusTone(selectedAction.status)}>
                    {selectedAction.status}
                  </Badge>
                </div>
                <NativeSubmitForm action="/api/save?op=updateNa">
                  <input
                    type="hidden"
                    name="actionIds"
                    value={selectedAction.ids.join(",")}
                  />
                  <input
                    type="hidden"
                    name="legacyGroups"
                    value={JSON.stringify(selectedAction.legacyGroups ?? [])}
                  />
                  <input
                    type="hidden"
                    name="splitForMember"
                    value={actionScope === "mine" ? "1" : "0"}
                  />
                  <Field
                    label="タスク名"
                    name="title"
                    required
                    defaultValue={selectedAction.title}
                  />
                  <Area
                    label="タスクの内容"
                    name="details"
                    defaultValue={selectedAction.details}
                  />
                  <div className="form-grid">
                    <label className="field">
                      <span>担当準運営</span>
                      <select
                        name="assigneeName"
                        defaultValue={selectedAction.assignees[0]}
                      >
                        <option value="未割当">未割当</option>
                        {operatorMembers.map((operator) => (
                          <option key={operator.id} value={operator.name}>
                            {operatorEmoji(operator.name, operator.avatarEmoji)}{" "}
                            {operator.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Field
                      label="期限（任意）"
                      name="dueAt"
                      type="date"
                      defaultValue={selectedAction.dueAt ?? ""}
                    />
                  </div>
                  <label className="field">
                    <span>対応状況</span>
                    <select name="status" defaultValue={selectedAction.status === mixedNaStatus ? "" : selectedAction.status}>
                      {selectedAction.status === mixedNaStatus && (
                        <option value="">状況混在（各自の状況を維持）</option>
                      )}
                      {naStatuses.map((status) => <option key={status}>{status}</option>)}
                    </select>
                  </label>
                  <p className="field-help">
                    「1on1設定」で保存すると、このNAは日程未確定の1on1へ移動します。
                  </p>
                  <section className="na-results">
                    <h3>成果</h3>
                    <Area
                      label="成果テキスト"
                      name="resultText"
                      defaultValue={selectedAction.resultText}
                    />
                    <Field
                      label="成果リンク"
                      name="resultUrl"
                      type="url"
                      defaultValue={selectedAction.resultUrl}
                    />
                    <NaImageField
                      defaultValue={selectedAction.resultImageUrl}
                    />
                  </section>
                  <SubmitFeedback
                    pendingLabel="更新中…"

                  >
                    変更と成果を保存
                  </SubmitFeedback>
                </NativeSubmitForm>
                <NativeSubmitForm className="na-delete-form" action="/api/save?op=deleteNa">
                  <input
                    type="hidden"
                    name="actionIds"
                    value={selectedAction.ids.join(",")}
                  />
                  <input
                    type="hidden"
                    name="legacyGroups"
                    value={JSON.stringify(selectedAction.legacyGroups ?? [])}
                  />
                  <SubmitFeedback
                    className="danger-button"
                    pendingLabel="削除中…"

                    confirmMessage={
                      actionScope === "mine"
                        ? `このNAを${selectedAction.members[0]}から削除しますか？`
                        : "このNAを表示中の対象研修生から削除しますか？"
                    }
                  >
                    <Trash2 size={17} />
                    NAを削除
                  </SubmitFeedback>
                </NativeSubmitForm>
              </section>
              <a
                className="page-back-arrow bottom"
                href={`/?view=actions&scope=${actionScope}`}
                aria-label="NA一覧に戻る"
                title="NA一覧に戻る"
              >
                <ArrowLeft size={20} />
              </a>
            </>
          )}

          {view === "actions" && !selectedAction && (
            <>
              <Intro title="NA一覧">
                <div className="na-list-toolbar">
                  <div className="scope-switch" aria-label="NA表示範囲">
                    <a
                      className={actionScope === "mine" ? "active" : ""}
                      href="/?view=actions&scope=mine"
                    >
                      自分の担当
                    </a>
                    <a
                      className={actionScope === "all" ? "active" : ""}
                      href="/?view=actions&scope=all"
                    >
                      全体
                    </a>
                  </div>
                  {actionScope === "mine" && (
                    <NaCopySelector items={naCopyItems} />
                  )}
                  {quickAction}
                </div>
              </Intro>
              <section className="panel list-panel">
                {shownActions.length ? (
                  shownActions.map((item) => {
                    const editHref = `/?view=actions&scope=${actionScope}&na=${encodeURIComponent(item.key)}`;
                    const resultText = formatNaResultBlock(item);
                    return (
                      <article className="table-row na-list-row" key={item.key}>
                        <div className="na-row-main grow">
                          <div className="na-row-title">
                            <Badge tone={naStatusTone(item.status)}>{item.status}</Badge>
                            <a href={editHref}><strong>{item.title}</strong></a>
                          </div>
                          <span className="na-row-meta">{`対象 ${compactNames(item.members)} · 担当 ${compactNames(item.assignees)} · 期限 ${fmt(item.dueAt)}${resultText ? " · 成果あり" : ""}`}</span>
                        </div>
                        <NativeSubmitForm className="na-status-form" action="/api/save?op=updateNaStatus">
                          <input
                            type="hidden"
                            name="actionIds"
                            value={item.ids.join(",")}
                          />
                          <select
                            name="status"
                            defaultValue={item.status === mixedNaStatus ? "" : item.status}
                            required
                            aria-label={`${item.title}の対応状況`}
                          >
                            {item.status === mixedNaStatus && <option value="" disabled>状況を選択</option>}
                            {naStatuses.map((status) => (
                              <option key={status}>{status}</option>
                            ))}
                          </select>
                          <SubmitFeedback
                            className="na-status-save"
                            pendingLabel="保存中…"

                          >
                            保存
                          </SubmitFeedback>
                        </NativeSubmitForm>
                        <div className="na-row-actions">
                          <CopyTextButton
                            text={resultText ? `【NA成果】\n\n${resultText}` : ""}
                            label="成果コピー"
                            emptyLabel="このNAには成果がまだ入力されていません"
                          />
                          <a className="na-row-edit" href={editHref}>
                            <Pencil size={16} />
                            編集
                          </a>
                          <NativeSubmitForm action="/api/save?op=deleteNa">
                            <input
                              type="hidden"
                              name="actionIds"
                              value={item.ids.join(",")}
                            />
                            <input
                              type="hidden"
                              name="legacyGroups"
                              value={JSON.stringify(item.legacyGroups ?? [])}
                            />
                            <SubmitFeedback
                              className="na-row-delete"
                              pendingLabel="削除中…"

                              confirmMessage={
                                actionScope === "mine"
                                  ? `${item.members[0]}の「${item.title}」を削除しますか？`
                                  : `「${item.title}」を表示中の対象研修生から削除しますか？`
                              }
                            >
                              <Trash2 size={16} />
                              削除
                            </SubmitFeedback>
                          </NativeSubmitForm>
                        </div>
                      </article>
                    );
                  })
                ) : (
                  <Empty text="未完了のNAはありません。" />
                )}
              </section>
            </>
          )}

          {view === "projects" && selectedProject && (
            <ProjectDetail
              item={selectedProject}
              members={ms}
              links={pms.filter(
                (x) => x.link.projectId === selectedProject.project.id,
              )}
              notes={nts.map((x) => x.note)}
              googleConnected={googleConnected}
            />
          )}
          {view === "projects" && !selectedProject && (
            <>
              <Intro
                title="企画・イベント"
                sub={`${filteredProjects.length}件を表示しています。イベント名・担当者・区分・状況で検索できます。`}
              >
                {quickProject}
              </Intro>
              <form className="project-filter">
                <input type="hidden" name="view" value="projects" />
                <input
                  name="projectQ"
                  defaultValue={projectQ}
                  placeholder="イベント名・担当者で検索"
                />
                <select name="projectStatus" defaultValue={projectStatus}>
                  <option value="">すべての状況</option>
                  {projectStatuses.map((status) => (
                    <option key={status}>{status}</option>
                  ))}
                </select>
                <select name="projectType" defaultValue={projectType}>
                  <option value="">内部・外部すべて</option>
                  {eventTypes.map((type) => (
                    <option key={type}>{type}</option>
                  ))}
                </select>
                <select name="projectAudience" defaultValue={projectAudience}>
                  <option value="">表示対象すべて</option>
                  {eventAudiences.map((audience) => (
                    <option key={audience}>{audience}</option>
                  ))}
                </select>
                <select name="projectLead" defaultValue={projectLead || ""}>
                  <option value="">主担当すべて</option>
                  {traineeMembers.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
                <button>絞り込む</button>
                <a href="/?view=projects">条件をクリア</a>
              </form>
              <section className="project-grid">
                {filteredProjects.length ? (
                  filteredProjects.map(({ project, lead }) => (
                    <a
                      className="project-card"
                      href={`/?view=projects&project=${project.id}`}
                      key={project.id}
                    >
                      <div className="panel-head">
                        <span>
                          <Badge
                            tone={
                              project.status === "企画中"
                                ? "blue"
                                : project.status === "準備中"
                                  ? "mint"
                                  : "slate"
                            }
                          >
                            {project.status}
                          </Badge>{" "}
                          <Badge
                            tone={
                              project.eventType === "外部イベント"
                                ? "slate"
                                : "mint"
                            }
                          >
                            {project.eventType}
                          </Badge>
                        </span>
                        <small>更新 {fmt(project.updatedAt)}</small>
                      </div>
                      <h3>{project.name}</h3>
                      <p>{project.summary || "概要は未登録です"}</p>
                      <div className="project-meta">
                        <span>
                          主担当<strong>{lead.name}</strong>
                        </span>
                        <span>
                          担当準運営<strong>{project.operator}</strong>
                        </span>
                        <span>
                          目標日<strong>{fmt(project.targetAt)}</strong>
                        </span>
                      </div>
                      <h4>次にやること</h4>
                      <p>{project.nextStep || "未設定"}</p>
                    </a>
                  ))
                ) : (
                  <Empty text="条件に合う企画・イベントはありません。" />
                )}
              </section>
            </>
          )}

          {view === "settings" && (
            <>
              <nav className="subtabs">
                <a
                  className={settingsTab === "members" ? "active" : ""}
                  href="/?view=settings&tab=members"
                >
                  メンバー管理
                </a>
                <a
                  className={settingsTab === "connections" ? "active" : ""}
                  href="/?view=settings&tab=connections"
                >
                  外部連携
                </a>
                <a
                  className={settingsTab === "notifications" ? "active" : ""}
                  href="/?view=settings&tab=notifications"
                >
                  通知
                </a>
                <a
                  className={settingsTab === "permissions" ? "active" : ""}
                  href="/?view=settings&tab=permissions"
                >
                  アクセス権限
                </a>
                <a
                  className={settingsTab === "feedback" ? "active" : ""}
                  href="/?view=settings&tab=feedback"
                >
                  改善提案
                </a>
              </nav>
              {settingsTab === "members" && selectedMember && (
                <MemberDetail
                  member={selectedMember}
                  operators={operatorMembers}
                  notes={nts
                    .filter((x) => x.member.id === selectedMember.id)
                    .map((x) => x.note)}
                  projects={ps.filter((x) =>
                    pms.some(
                      (pm) =>
                        pm.link.projectId === x.project.id &&
                        pm.member.id === selectedMember.id,
                    ),
                  )}
                  backHref="/?view=settings&tab=members"
                  editable
                />
              )}
              {settingsTab === "members" && !selectedMember && (
                <>
                  <Intro
                    title="メンバー管理"
                    sub={`研修生${shownMs.length}名を表示しています。`}
                  >
                    <FormBox label="メンバーを追加" action="/api/save?op=addMember">
                      <Field label="名前" name="name" required />
                      <EmojiSelect />
                      <input type="hidden" name="category" value="研修生" />
                      <Select
                        label="活動状態"
                        name="status"
                        values={activityStatuses}
                        defaultValue="活動中"
                      />
                      <Select
                        label="1on1フォロー状態"
                        name="followStatus"
                        values={followStatuses}
                        defaultValue="定期的な1on1は不要"
                      />
                      <Field label="担当準運営" name="owner" />
                      <Field label="DiscordユーザーID" name="discordId" />
                      <Field
                        label="ログインアカウントID（任意）"
                        name="accountId"
                      />
                      <Area label="興味・関心" name="interests" />
                      <Area label="最近の状況" name="recentUpdate" />
                    </FormBox>
                  </Intro>
                  <form className="filter-bar member-filter">
                    <input type="hidden" name="view" value="settings" />
                    <input type="hidden" name="tab" value="members" />
                    <input
                      name="q"
                      defaultValue={q}
                      placeholder="名前・IDで検索"
                    />
                    <select name="activity" defaultValue={activity}>
                      <option value="">すべての活動状態</option>
                      {activityStatuses.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                    <button>絞り込む</button>
                  </form>
                  <section className="member-section">
                    <div className="section-title">
                      <h3>研修生</h3>
                      <Badge tone="mint">{shownMs.length}名</Badge>
                    </div>
                    <MemberCards
                      items={shownMs}
                      hrefBase="/?view=settings&tab=members"
                    />
                  </section>
                </>
              )}
              {settingsTab === "connections" && (
                <>
                  <section className="connection-notice">
                    {p.google === "connected" && !googleProblem && (
                      <p className="success">
                        Googleカレンダーに接続しました。
                      </p>
                    )}
                    {p.google === "cancelled" && (
                      <p>Google接続はキャンセルされました。</p>
                    )}
                    {p.google === "error" && (
                      <p className="error">
                        {typeof p.message === "string"
                          ? p.message
                          : "Google接続を完了できませんでした。"}
                      </p>
                    )}
                  </section>
                  <section className="settings-grid">
                    <div className="panel google-panel">
                      <h2>Googleカレンダー・Meet</h2>
                      <p>
                        NEXUS専用Googleアカウントの予定だけを扱います。GmailやDriveにはアクセスしません。
                      </p>
                      <Badge tone={googleProblem ? "red" : googleConnected ? "mint" : "slate"}>
                        {googleProblem === "reconnect" ? "再接続が必要" : googleProblem ? "接続エラー" : googleConnected ? "接続済み" : "未接続"}
                      </Badge>
                      {googleProblem && <p role="alert">{googleCalendarMessage(googleProblem)}</p>}
                      <a className="connection-button" href="/api/google/start" target="_top">
                        {googleConnected
                          ? "Googleアカウントを再接続"
                          : "Googleカレンダーを接続"}
                      </a>
                    </div>
                    <div className="panel">
                      <h2>Discord連携</h2>
                      <p>
                        読み取り専用Botは未接続です。投稿・返信・DMは行いません。
                      </p>
                      <Badge>未接続</Badge>
                    </div>
                    <div className="panel">
                      <h2>AI連携</h2>
                      <p>
                        AI
                        APIは未設定です。手動入力を含む他の機能は利用できます。
                      </p>
                      <Badge>未設定</Badge>
                    </div>
                  </section>
                </>
              )}
              {settingsTab === "notifications" && (
                <section className="settings-grid">
                  <NativeSubmitForm action="/api/save?op=updateSettings" className="panel">
                    <h2>1on1フォロー通知</h2>
                    <p>
                      「継続フォロー対象」の研修生だけを、前回1on1から指定日数で確認候補にします。
                    </p>
                    <Field
                      label="確認する経過日数"
                      name="staleDays"
                      type="number"
                      defaultValue={staleDays}
                    />
                    <SubmitFeedback>設定を保存</SubmitFeedback>
                  </NativeSubmitForm>
                </section>
              )}
              {settingsTab === "permissions" && (
                <section className="panel">
                  <h2>アクセス権限管理</h2>
                  <p>
                    ログインアカウントIDはメンバー情報と別項目で保存します。名前の一致だけでは権限を付与しません。
                  </p>
                  <Badge>権限設定の拡張はフェーズ6</Badge>
                </section>
              )}
              {settingsTab === "feedback" && (
                <section className="panel">
                  <h2>アプリへの改善提案</h2>
                  <p>
                    投稿・コメント・賛同を保存する機能はフェーズ6で実装します。
                  </p>
                  <Badge>未実装</Badge>
                </section>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function Panel({
  title,
  href,
  children,
}: {
  title: string;
  href: string;
  children: React.ReactNode;
}) {
  return (
    <div className="panel">
      <div className="panel-head">
        <h3>{title}</h3>
        <a href={href}>一覧を見る</a>
      </div>
      {children}
    </div>
  );
}
function Row({
  title,
  sub,
  badge,
  tone = "slate",
  href,
}: {
  title: string;
  sub: string;
  badge: string;
  tone?: string;
  href?: string;
}) {
  const content = (
    <>
      <div className="grow">
        <strong>{title}</strong>
        <span>{sub}</span>
      </div>
      <Badge tone={tone}>{badge}</Badge>
    </>
  );
  return href ? (
    <a className="table-row linked-row" href={href}>
      {content}
    </a>
  ) : (
    <div className="table-row">{content}</div>
  );
}
function Empty({ text }: { text: string }) {
  return <p className="empty-state">{text}</p>;
}
function MemberCards({
  items,
  hrefBase,
}: {
  items: (typeof members.$inferSelect)[];
  hrefBase: string;
}) {
  return (
    <div className="member-grid">
      {items.length ? (
        items.map((m, i) => (
          <a
            href={`${hrefBase}&member=${m.id}`}
            className="member-card"
            key={m.id}
          >
            <MemberAvatar member={m} size="large" className={`a${i % 4}`} />
            <div className="grow">
              <h3>{m.name}</h3>
              <p>{m.category === "研修生" ? `担当 ${m.owner}` : "準運営"}</p>
            </div>
            <Badge
              tone={
                m.status === "活動中"
                  ? "mint"
                  : m.status === "休止中"
                    ? "amber"
                    : "slate"
              }
            >
              {m.status}
            </Badge>
            {m.category === "研修生" && (
              <>
                <div className="member-facts">
                  <span>
                    フォロー<strong>{m.followStatus}</strong>
                  </span>
                  <span>
                    前回1on1<strong>{fmt(m.lastMeetingAt)}</strong>
                  </span>
                  <span>
                    次回<strong>{fmt(m.nextMeetingAt)}</strong>
                  </span>
                </div>
                <p className="update">
                  {m.recentUpdate || "最近の状況は未登録です"}
                </p>
              </>
            )}
            <ChevronRight size={18} />
          </a>
        ))
      ) : (
        <Empty text="該当するメンバーはいません。" />
      )}
    </div>
  );
}

function MemberDetail({
  member,
  operators,
  notes,
  projects: memberProjects,
  backHref,
  editable,
}: {
  member: typeof members.$inferSelect;
  operators: (typeof members.$inferSelect)[];
  notes: (typeof meetingNotes.$inferSelect)[];
  projects: {
    project: typeof projects.$inferSelect;
    lead: typeof members.$inferSelect;
  }[];
  backHref: string;
  editable: boolean;
}) {
  return (
    <>
      <a
        className="page-back-arrow top"
        href={backHref}
        aria-label="一覧に戻る"
        title="一覧に戻る"
      >
        <ArrowLeft size={20} />
      </a>
      <section className="detail-hero">
        <MemberAvatar member={member} size="xlarge" />
        <div>
          <div className="detail-title">
            <h2>{member.name}</h2>
            <Badge tone={member.status === "活動中" ? "mint" : "amber"}>
              {member.status}
            </Badge>
            <Badge tone="blue">{member.category}</Badge>
          </div>
          <p>
            {member.category === "研修生"
              ? `担当準運営：${member.owner} · フォロー：${member.followStatus}`
              : "準運営メンバー"}
          </p>
        </div>
      </section>
      <section className="detail-grid">
        {editable ? (
          <div>
            <NativeSubmitForm className="panel" action="/api/save?op=updateMember">
              <h3>プロフィール・状態を編集</h3>
              <input type="hidden" name="id" value={member.id} />
              <Field label="名前" name="name" defaultValue={member.name} />
              <EmojiSelect defaultValue={member.avatarEmoji} />
              <Select
                label="区分"
                name="category"
                values={["研修生", "準運営"]}
                defaultValue={member.category}
              />
              <Select
                label="活動状態"
                name="status"
                values={activityStatuses}
                defaultValue={member.status}
              />
              <Select
                label="1on1フォロー状態"
                name="followStatus"
                values={followStatuses}
                defaultValue={member.followStatus}
              />
              <label className="field">
                <span>担当準運営</span>
                <select name="owner" defaultValue={member.owner}>
                  <option value="未割当">未割当</option>
                  {operators.map((operator) => (
                    <option key={operator.id} value={operator.name}>
                      {operatorEmoji(operator.name, operator.avatarEmoji)}{" "}
                      {operator.name}
                    </option>
                  ))}
                </select>
              </label>
              <Field
                label="DiscordユーザーID"
                name="discordId"
                defaultValue={member.discordId ?? ""}
              />
              <Field
                label="ログインアカウントID"
                name="accountId"
                defaultValue={member.accountId ?? ""}
              />
              <Area
                label="興味・関心"
                name="interests"
                defaultValue={member.interests}
              />
              <Area
                label="課題・得意分野"
                name="challenges"
                defaultValue={member.challenges}
              />
              <Area
                label="最近の状況"
                name="recentUpdate"
                defaultValue={member.recentUpdate}
              />
              <Area
                label="準運営向けメモ"
                name="privateNote"
                defaultValue={member.privateNote}
              />
              <SubmitFeedback
                pendingLabel="更新中…"

              >
                変更を保存
              </SubmitFeedback>
            </NativeSubmitForm>
            {member.category === "研修生" && member.status !== "活動終了" && (
              <NativeSubmitForm
                className="member-archive-form panel"
                action="/api/save?op=archiveMember"
              >
                <input type="hidden" name="id" value={member.id} />
                <h3>研修生を削除</h3>
                <p>
                  過去の個人カルテ・面談記録・企画は残し、通常の一覧と登録候補から非表示にします。
                </p>
                <SubmitFeedback
                  className="danger-button"
                  pendingLabel="削除中…"

                  confirmMessage={`${member.name}を削除しますか？過去の記録は残ります。`}
                >
                  <Trash2 size={17} />
                  削除（活動終了）
                </SubmitFeedback>
              </NativeSubmitForm>
            )}
          </div>
        ) : (
          <div className="panel profile-summary">
            <h3>基本情報</h3>
            {member.category === "研修生" && (
              <NativeSubmitForm className="owner-quick-edit" action="/api/save?op=updateMemberOwner">
                <input type="hidden" name="id" value={member.id} />
                <label className="field">
                  <span>担当準運営</span>
                  <select name="owner" defaultValue={member.owner}>
                    <option value="未割当">未割当</option>
                    {operators.map((operator) => (
                      <option key={operator.id} value={operator.name}>
                        {operatorEmoji(operator.name, operator.avatarEmoji)}{" "}
                        {operator.name}
                      </option>
                    ))}
                  </select>
                </label>
                <SubmitFeedback
                  pendingLabel="保存中…"

                >
                  担当を保存
                </SubmitFeedback>
              </NativeSubmitForm>
            )}
            <p>
              <strong>興味・関心</strong>
              {member.interests || "未登録"}
            </p>
            <p>
              <strong>最近の活動状況</strong>
              {member.recentUpdate || "未登録"}
            </p>
            <p>
              <strong>準運営メモ</strong>
              {member.privateNote || "未登録"}
            </p>
          </div>
        )}
        <div>
          <div className="panel">
            <h3>1on1履歴</h3>
            {notes.length ? (
              notes.map((n) => (
                <a className="mini-record" key={n.id} href={`/?view=notes&note=${n.id}`}>
                  <strong>
                    {fmt(n.heldAt)} · {n.recorder || "記録者未設定"}
                  </strong>
                  <p>{n.topics}</p>
                </a>
              ))
            ) : (
              <p>記録はまだありません。</p>
            )}
          </div>
          <div className="panel spaced">
            <h3>関連企画</h3>
            {memberProjects.length ? (
              memberProjects.map((x) => (
                <a
                  className="mini-record"
                  key={x.project.id}
                  href={`/?view=projects&project=${x.project.id}`}
                >
                  <strong>{x.project.name}</strong>
                  <p>
                    {x.project.status} · {x.project.nextStep}
                  </p>
                </a>
              ))
            ) : (
              <p>関連企画はありません。</p>
            )}
          </div>
        </div>
      </section>
      <a
        className="page-back-arrow bottom"
        href={backHref}
        aria-label="一覧に戻る"
        title="一覧に戻る"
      >
        <ArrowLeft size={20} />
      </a>
    </>
  );
}

function ProjectDetail({
  item,
  members: allMembers,
  links,
  notes,
  googleConnected,
}: {
  item: {
    project: typeof projects.$inferSelect;
    lead: typeof members.$inferSelect;
  };
  members: (typeof members.$inferSelect)[];
  links: {
    link: typeof projectMembers.$inferSelect;
    member: typeof members.$inferSelect;
  }[];
  notes: (typeof meetingNotes.$inferSelect)[];
  googleConnected: boolean;
}) {
  const p = item.project;
  return (
    <>
      <a
        className="page-back-arrow top"
        href="/?view=projects"
        aria-label="企画一覧に戻る"
        title="企画一覧に戻る"
      >
        <ArrowLeft size={20} />
      </a>
      <section className="detail-hero">
        <div className="project-symbol">
          <FolderKanban />
        </div>
        <div>
          <div className="detail-title">
            <h2>{p.name}</h2>
            <Badge tone="blue">{p.status}</Badge>
            <Badge tone={p.eventType === "外部イベント" ? "slate" : "mint"}>
              {p.eventType}
            </Badge>
            {p.googleSyncStatus === "同期済み" && (
              <Badge tone="mint">Google同期済み</Badge>
            )}
            {p.googleSyncStatus === "更新待ち" && (
              <Badge tone="amber">Google更新待ち</Badge>
            )}
          </div>
          <p>
            主担当 {item.lead.name} · 担当準運営 {p.operator} · 更新{" "}
            {fmt(p.updatedAt)}
          </p>
          {p.googleEventUrl && (
            <a
              className="google-link calendar-icon-link"
              href={p.googleEventUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="Googleカレンダーで見る"
            >
              <GoogleCalendarIcon />
              <span>Googleカレンダーで見る</span>
            </a>
          )}
        </div>
      </section>
      <NativeSubmitForm className="panel project-form" action="/api/save?op=updateProject">
        <input type="hidden" name="id" value={p.id} />
        <Field label="企画名" name="name" defaultValue={p.name} />
        <Area label="企画概要" name="summary" defaultValue={p.summary} />
        <div className="form-grid">
          <label className="field">
            <span>主担当研修生</span>
            <select name="leadMemberId" defaultValue={p.leadMemberId}>
              {allMembers
                .filter((m) => m.category === "研修生")
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </select>
          </label>
          <Field label="担当準運営" name="operator" defaultValue={p.operator} />
        </div>
        <Select
          label="Googleカレンダーでの表示"
          name="eventAudience"
          values={eventAudiences}
          defaultValue={p.eventAudience}
        />
        <Select
          label="イベント区分"
          name="eventType"
          values={eventTypes}
          defaultValue={p.eventType}
        />
        <Select
          label="企画の状況"
          name="status"
          values={projectStatuses}
          defaultValue={p.status}
        />
        <Area label="進捗内容" name="progress" defaultValue={p.progress} />
        <Area label="次にやること" name="nextStep" defaultValue={p.nextStep} />
        <Field
          label="目標日・開催日"
          name="targetAt"
          type="date"
          defaultValue={p.targetAt ?? ""}
        />
        <div className="form-grid">
          <Field
            label="企画書URL"
            name="proposalUrl"
            type="url"
            defaultValue={p.proposalUrl}
          />
          <Field
            label="関連資料URL"
            name="resourceUrl"
            type="url"
            defaultValue={p.resourceUrl}
          />
        </div>
        <label className="field">
          <span>関連する1on1記録</span>
          <select
            name="relatedMeetingNoteId"
            defaultValue={p.relatedMeetingNoteId ?? ""}
          >
            <option value="">なし</option>
            {notes.map((n) => (
              <option key={n.id} value={n.id}>
                {fmt(n.heldAt)} · 記録 #{n.id}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="member-checks">
          <legend>その他の関係メンバー（複数選択可）</legend>
          {allMembers.map((m) => (
            <label key={m.id}>
              <input
                type="checkbox"
                name="memberIds"
                value={m.id}
                defaultChecked={links.some((x) => x.member.id === m.id)}
              />
              {m.name}
            </label>
          ))}
        </fieldset>
        <SubmitFeedback
          pendingLabel="更新中…"

        >
          企画情報を更新
        </SubmitFeedback>
      </NativeSubmitForm>
      {googleConnected && p.targetAt && <ProjectGoogleSync project={p} />}
      <a
        className="page-back-arrow bottom"
        href="/?view=projects"
        aria-label="企画一覧に戻る"
        title="企画一覧に戻る"
      >
        <ArrowLeft size={20} />
      </a>
    </>
  );
}

function Calendar({
  meetings: meetingRows,
  tasks,
  projects: projectRows,
  members: traineeMembers,
  now,
  monthKey,
  currentMonth,
  showMeetings,
  showEvents,
  googleConnected,
  ownerName,
}: {
  meetings: {
    meeting: typeof meetings.$inferSelect;
    member: typeof members.$inferSelect;
  }[];
  tasks: {
    task: typeof followTasks.$inferSelect;
    member: typeof members.$inferSelect;
    project: typeof projects.$inferSelect | null;
  }[];
  projects: {
    project: typeof projects.$inferSelect;
    lead: typeof members.$inferSelect;
  }[];
  members: (typeof members.$inferSelect)[];
  now: string;
  monthKey: string;
  currentMonth: string;
  showMeetings: boolean;
  showEvents: boolean;
  googleConnected: boolean;
  ownerName: string;
}) {
  const [year, month] = monthKey.split("-").map(Number),
    days = new Date(year, month, 0).getDate(),
    offset = monthDistance(currentMonth, monthKey),
    query = (
      target: string,
      meetingFlag = showMeetings,
      eventFlag = showEvents,
    ) =>
      `/?view=calendar&calendarMonth=${target}${meetingFlag ? "" : "&hideMeetings=1"}${eventFlag ? "" : "&hideEvents=1"}`;
  return (
    <>
      <div className="month-nav">
        <a
          className={offset <= -2 ? "disabled" : ""}
          aria-disabled={offset <= -2}
          href={offset <= -2 ? undefined : query(moveMonth(monthKey, -1))}
        >
          ‹ 前の月
        </a>
        <a
          className={monthKey === currentMonth ? "current disabled" : "current"}
          aria-disabled={monthKey === currentMonth}
          href={monthKey === currentMonth ? undefined : query(currentMonth)}
        >
          今月
        </a>
        <a
          className={offset >= 2 ? "disabled" : ""}
          aria-disabled={offset >= 2}
          href={offset >= 2 ? undefined : query(moveMonth(monthKey, 1))}
        >
          次の月 ›
        </a>
      </div>
      <Intro
        title={`${year}年${month}月`}
        sub="1on1、研修生の企画・イベントを一緒に確認できます。"
      >
        <div className="calendar-controls">
          <FormBox label="1on1予定を追加" action="/api/meetings">
            <label className="field">
              <span>対象メンバー</span>
              <select name="memberId">
                {traineeMembers.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>
            <Select
              label="1on1の種類"
              name="meetingType"
              values={meetingTypes}
              defaultValue="定例"
            />
            <Field
              label="担当準運営"
              name="owner"
              required
              defaultValue={ownerName}
            />
            <Field
              label="予定日時"
              name="scheduledAt"
              type="datetime-local"
              required
            />
            <Area label="メモ" name="note" />
            <GoogleSyncOption connected={googleConnected} meet />
          </FormBox>
          <FormBox label="イベントを追加" action="/api/save?op=addProject">
            <Field label="イベント名" name="name" required />
            <label className="field">
              <span>主担当研修生</span>
              <select name="leadMemberId">
                {traineeMembers.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>
            <Select
              label="Googleカレンダーでの表示"
              name="eventAudience"
              values={eventAudiences}
              defaultValue="主担当メンバー"
            />
            <Select
              label="イベント区分"
              name="eventType"
              values={eventTypes}
              defaultValue="内部イベント"
            />
            <Field
              label="担当準運営"
              name="operator"
              defaultValue={ownerName}
            />
            <Field label="開催日" name="targetAt" type="date" required />
            <Area label="概要" name="summary" />
            <input type="hidden" name="status" value="企画中" />
            <GoogleSyncOption connected={googleConnected} />
          </FormBox>
        </div>
      </Intro>
      <div className="calendar-filters" aria-label="カレンダーの表示切り替え">
        <a
          className={showMeetings ? "active meetings" : "meetings"}
          href={query(monthKey, !showMeetings)}
        >
          1on1予定
        </a>
        <a
          className={showEvents ? "active projects" : "projects"}
          href={query(monthKey, showMeetings, !showEvents)}
        >
          企画・イベント
        </a>
      </div>
      <div className="meeting-legend" aria-label="表示色">
        <span className="meeting-regular">定例</span>
        <span className="meeting-simple">簡単なmt</span>
        <span className="meeting-important">大事なmt</span>
        <span className="project-event">内部イベント</span>
        <span className="external-event">外部イベント</span>
      </div>
      <section className="calendar-grid">
        {[...Array(days)].map((_, i) => {
          const day = i + 1,
            key = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
            scheduledMeetings = meetingRows
              .filter((x) => x.meeting.scheduledAt.slice(0, 10) === key)
              .sort(
                (a, b) =>
                  meetingTypes.indexOf(a.meeting.meetingType) -
                  meetingTypes.indexOf(b.meeting.meetingType),
              ),
            oneOnOneTasks = tasks.filter(
              (x) =>
                x.task.kind === "1on1" &&
                x.task.scheduledAt?.slice(0, 10) === key,
            ),
            eventProjects = projectRows.filter(
              (x) => x.project.targetAt?.slice(0, 10) === key,
            );
          return (
            <div className={key === now ? "today day" : "day"} key={day}>
              <span>{day}</span>
              {showMeetings &&
                scheduledMeetings.map((x) => (
                  <a
                    href="/?view=meetings"
                    className={`event meeting-${meetingTone(x.meeting.meetingType)}`}
                    key={`m${x.meeting.id}`}
                  >
                    <span className="event-title">{x.member.name}</span>
                    <small title={"担当：" + x.meeting.owner}>
                      {x.meeting.owner}
                    </small>
                  </a>
                ))}
              {showMeetings &&
                oneOnOneTasks.map((x) => (
                  <a
                    href="/?view=meetings"
                    className="event follow-event"
                    key={`f${x.task.id}`}
                  >
                    <span className="event-title">{x.member.name}</span>
                    <small title={"担当：" + x.task.operator}>
                      {x.task.operator}
                    </small>
                  </a>
                ))}
              {showEvents &&
                eventProjects.map((x) => (
                  <a
                    className={`event ${x.project.eventType === "外部イベント" ? "external-event" : "project-event"}`}
                    href={`/?view=projects&project=${x.project.id}`}
                    key={`p${x.project.id}`}
                  >
                    <span className="event-title">{x.project.name}</span>
                    <small>
                      {x.project.eventAudience === "NEXUS全体"
                        ? "NEXUS全体"
                        : x.lead.name}
                    </small>
                  </a>
                ))}
            </div>
          );
        })}
      </section>
    </>
  );
}
