export const googleConnectionSettings = "/?view=settings&tab=connections";

const messages = {
  reconnect: "Googleカレンダーの再認証が必要です。外部連携からNEXUS専用Googleアカウントを再接続してください。",
  configuration: "Google連携の設定を確認できませんでした。運営担当者に確認してください。",
  unavailable: "Googleカレンダーに接続できませんでした。時間をおいて再試行してください。",
  permission: "Googleカレンダーへのアクセスが許可されていません。NEXUS専用Googleアカウントでカレンダーの権限を確認してください。",
  "missing-event": "Googleカレンダーに元の予定が見つかりません。接続先のアカウントと予定を確認してください。",
  "event-error": "Googleカレンダーが予定を受け付けませんでした。予定の日時や設定を確認してください。",
} as const;

export type GoogleCalendarProblem = keyof typeof messages;

export function googleCalendarMessage(problem: GoogleCalendarProblem) {
  return messages[problem];
}

export class GoogleCalendarError extends Error {
  constructor(readonly problem: GoogleCalendarProblem) {
    super(googleCalendarMessage(problem));
    this.name = "GoogleCalendarError";
  }
}
