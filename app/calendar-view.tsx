import type { ReactNode } from "react";
import { ArrowLeft, Plus } from "lucide-react";
import { followTasks, meetings, members, projects } from "@/db/schema";
import { GoogleCalendarIcon } from "@/components/google-calendar-icon";
import { SubmitFeedback } from "@/components/submit-feedback";
import { NativeSubmitForm } from "@/components/native-submit-form";
import { operatorEmoji } from "@/lib/operator-emoji";

const meetingTypes = ["定例", "通常", "重要"];
const eventAudiences = ["主担当メンバー", "NEXUS全体"];
const eventTypes = ["内部イベント", "外部イベント"];

const moveMonth = (monthKey: string, amount: number) => {
  const [year, month] = monthKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + amount, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
};

const monthDistance = (from: string, to: string) => {
  const [fromYear, fromMonth] = from.split("-").map(Number);
  const [toYear, toMonth] = to.split("-").map(Number);
  return (toYear - fromYear) * 12 + toMonth - fromMonth;
};

const meetingTone = (type: string) => ["重要", "大事なmt"].includes(type) ? "important" : ["通常", "簡単なmt"].includes(type) ? "simple" : "regular";
const meetingOrder = (type: string) => ({ regular: 0, simple: 1, important: 2 })[meetingTone(type)];

function Field({ label, name, type = "text", required = false, defaultValue = "" }: { label: string; name: string; type?: string; required?: boolean; defaultValue?: string }) {
  return <label className="field"><span>{label}</span><input name={name} type={type} required={required} defaultValue={defaultValue}/></label>;
}

function Area({ label, name }: { label: string; name: string }) {
  return <label className="field"><span>{label}</span><textarea name={name}/></label>;
}

function Select({ label, name, values, defaultValue }: { label: string; name: string; values: string[]; defaultValue?: string }) {
  return <label className="field"><span>{label}</span><select name={name} defaultValue={defaultValue}>{values.map(value => <option key={value}>{value}</option>)}</select></label>;
}

function FormBox({ label, action, children, confirmMessage, confirmWhenChecked }: { label: string; action: string; children: ReactNode; confirmMessage?: string; confirmWhenChecked?: string }) {
  return (
    <details className="modal calendar-add-modal">
      <summary><Plus size={17}/>{label}</summary>
      <NativeSubmitForm action={action}>
        <div className="modal-form-head">
          <a className="back-arrow" href="" aria-label="戻る" title="戻る"><ArrowLeft size={19}/></a>
          <h3>＋{label}</h3>
        </div>
        {children}
        <div className="modal-actions">
          <a className="back-arrow" href="" aria-label="戻る" title="戻る"><ArrowLeft size={19}/></a>
          <SubmitFeedback confirmMessage={confirmMessage} confirmWhenChecked={confirmWhenChecked}>保存する</SubmitFeedback>
        </div>
      </NativeSubmitForm>
    </details>
  );
}

function GoogleSyncOption({ connected, meet = false }: { connected: boolean; meet?: boolean }) {
  return <label className={`check-field ${connected ? "" : "disabled"}`}><input type="checkbox" name="syncToGoogle" disabled={!connected}/><GoogleCalendarIcon size={22}/><span>{meet ? "Googleカレンダーに追加（重要のみMeet付き）" : "Googleカレンダーにも追加"}</span>{!connected && <small>設定からGoogleカレンダーを接続してください。</small>}</label>;
}

type Props = {
  meetings: { meeting: typeof meetings.$inferSelect; member: typeof members.$inferSelect }[];
  tasks: { task: typeof followTasks.$inferSelect; member: typeof members.$inferSelect; project: typeof projects.$inferSelect | null }[];
  projects: { project: typeof projects.$inferSelect; lead: typeof members.$inferSelect }[];
  members: typeof members.$inferSelect[];
  operators: typeof members.$inferSelect[];
  now: string;
  monthKey: string;
  currentMonth: string;
  selectedDate: string;
  showMeetings: boolean;
  showEvents: boolean;
  googleConnected: boolean;
  ownerName: string;
};

export function CalendarView({ meetings: meetingRows, tasks, projects: projectRows, members: traineeMembers, operators, now, monthKey, currentMonth, selectedDate, showMeetings, showEvents, googleConnected, ownerName }: Props) {
  const [year, month] = monthKey.split("-").map(Number);
  const days = new Date(year, month, 0).getDate();
  const offset = monthDistance(currentMonth, monthKey);
  const flags = `${showMeetings ? "" : "&hideMeetings=1"}${showEvents ? "" : "&hideEvents=1"}`;
  const monthHref = (target: string) => `/?view=calendar&calendarMonth=${target}${flags}`;
  const filterHref = (meetingFlag: boolean, eventFlag: boolean) => `/?view=calendar&calendarMonth=${monthKey}${meetingFlag ? "" : "&hideMeetings=1"}${eventFlag ? "" : "&hideEvents=1"}`;
  const dayHref = (date: string) => `/?view=calendar&calendarMonth=${monthKey}&newDate=${date}${flags}#calendar-actions`;
  const selectedDay = selectedDate ? Number(selectedDate.slice(8, 10)) : null;
  const operatorEmojis = Object.fromEntries(operators.map(operator => [operator.name, operatorEmoji(operator.name, operator.avatarEmoji)]));

  return <section className="calendar-page">
    <div className="month-nav">
      <a className={offset <= -2 ? "disabled" : ""} aria-disabled={offset <= -2} href={offset <= -2 ? undefined : monthHref(moveMonth(monthKey, -1))}>‹ 前の月</a>
      <a className={monthKey === currentMonth ? "current disabled" : "current"} aria-disabled={monthKey === currentMonth} href={monthKey === currentMonth ? undefined : monthHref(currentMonth)}>{year}年{month}月</a>
      <a className={offset >= 2 ? "disabled" : ""} aria-disabled={offset >= 2} href={offset >= 2 ? undefined : monthHref(moveMonth(monthKey, 1))}>次の月 ›</a>
    </div>

    <div className="calendar-filters" aria-label="カレンダーの表示切り替え">
      <a className={showMeetings ? "active meetings" : "meetings"} href={filterHref(!showMeetings, showEvents)}>1on1</a>
      <a className={showEvents ? "active projects" : "projects"} href={filterHref(showMeetings, !showEvents)}>イベント</a>
    </div>
    <div className="calendar-legend-actions" id="calendar-actions">
      <div className="meeting-legend" aria-label="表示色">
        <span className="meeting-regular">定例</span><span className="meeting-simple">通常</span><span className="meeting-important">重要</span><span className="project-event">内部</span><span className="external-event">外部</span>
      </div>
      <div className="calendar-add-area">
        {selectedDay && <span className="calendar-selected-date">{month}/{selectedDay}</span>}
        <div className="calendar-controls">
          <FormBox label="1on1" action="/api/meetings" confirmMessage="この1on1をGoogleカレンダーにも追加しますか？" confirmWhenChecked="syncToGoogle">
            <label className="field"><span>対象メンバー</span><select name="memberId">{traineeMembers.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
            <Select label="種類" name="meetingType" values={meetingTypes} defaultValue="定例"/>
            <Field label="担当準運営" name="owner" required defaultValue={ownerName}/>
            <Field label="予定日時" name="scheduledAt" type="datetime-local" required defaultValue={selectedDate ? `${selectedDate}T19:00` : ""}/>
            <Area label="メモ" name="note"/>
            <GoogleSyncOption connected={googleConnected} meet/>
          </FormBox>
          <FormBox label="イベント" action="/api/save?op=addProject" confirmMessage="このイベントをGoogleカレンダーにも追加しますか？" confirmWhenChecked="syncToGoogle">
            <Field label="イベント名" name="name" required/>
            <label className="field"><span>主担当研修生</span><select name="leadMemberId">{traineeMembers.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
            <Select label="Googleカレンダーでの表示" name="eventAudience" values={eventAudiences} defaultValue="主担当メンバー"/>
            <Select label="イベント区分" name="eventType" values={eventTypes} defaultValue="内部イベント"/>
            <Field label="担当準運営" name="operator" defaultValue={ownerName}/>
            <Field label="開催日" name="targetAt" type="date" required defaultValue={selectedDate}/>
            <Area label="概要" name="summary"/>
            <input type="hidden" name="status" value="企画中"/>
            <GoogleSyncOption connected={googleConnected}/>
          </FormBox>
        </div>
      </div>
    </div>

    <section className="calendar-grid">
      {[...Array(days)].map((_, index) => {
        const day = index + 1;
        const key = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const scheduledMeetings = meetingRows.filter(item => item.meeting.scheduledAt.slice(0, 10) === key).sort((a, b) => meetingOrder(a.meeting.meetingType) - meetingOrder(b.meeting.meetingType));
        const oneOnOneTasks = tasks.filter(item => item.task.kind === "1on1" && item.task.scheduledAt?.slice(0, 10) === key);
        const eventProjects = projectRows.filter(item => item.project.targetAt?.slice(0, 10) === key);
        const classes = ["day", key === now ? "today" : "", key === selectedDate ? "selected" : ""].filter(Boolean).join(" ");
        return <div className={classes} key={day}>
          <a className="day-add" href={dayHref(key)} aria-label={`${month}月${day}日に予定を追加`}>{day}</a>
          {showMeetings && scheduledMeetings.map(item => <a href="/?view=meetings" className={`event meeting-${meetingTone(item.meeting.meetingType)} ${item.member.avatarEmoji ? "has-member-emoji" : ""}`} aria-label={`${item.member.name}、担当 ${item.meeting.owner}`} key={`m${item.meeting.id}`}><span className="event-title">{item.member.avatarEmoji && <span className="event-member-emoji" aria-hidden="true">{item.member.avatarEmoji}</span>}<span className="event-member-name">{item.member.name}</span></span><small className="event-owner" title={`担当：${item.meeting.owner}`}><span className="event-owner-emoji" aria-hidden="true">{operatorEmojis[item.meeting.owner] || operatorEmoji(item.meeting.owner)}</span></small></a>)}
          {showMeetings && oneOnOneTasks.map(item => <a href="/?view=meetings" className={`event follow-event ${item.member.avatarEmoji ? "has-member-emoji" : ""}`} aria-label={`${item.member.name}、担当 ${item.task.operator}`} key={`f${item.task.id}`}><span className="event-title">{item.member.avatarEmoji && <span className="event-member-emoji" aria-hidden="true">{item.member.avatarEmoji}</span>}<span className="event-member-name">{item.member.name}</span></span><small className="event-owner" title={`担当：${item.task.operator}`}><span className="event-owner-emoji" aria-hidden="true">{operatorEmojis[item.task.operator] || operatorEmoji(item.task.operator)}</span></small></a>)}
          {showEvents && eventProjects.map(item => <a className={`event ${item.project.eventType === "外部イベント" ? "external-event" : "project-event"}`} href={`/?view=projects&project=${item.project.id}`} key={`p${item.project.id}`}><span className="event-title">{item.project.name}</span><small>{item.project.eventAudience === "NEXUS全体" ? "NEXUS全体" : item.lead.name}</small></a>)}
        </div>;
      })}
    </section>
  </section>;
}
