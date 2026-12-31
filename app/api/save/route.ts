import {
  addMember, addProject, archiveMember, cancelMeeting, deleteNa,
  deleteUnscheduledOneOnOne, scheduleFollowOneOnOne, syncMeetingToGoogle,
  syncProjectToGoogle, updateMember, updateMemberOwner, updateNa, updateNaStatus,
  updateOwnOperatorProfile, updateProject, updateSettings,
} from "../../actions";
import { saveResponse } from "@/lib/save-response";
import { GoogleCalendarError } from "@/lib/google-calendar-errors";

const operations = new Map<string, (form: FormData) => Promise<void | string>>([
  ["addMember", addMember],
  ["updateMember", updateMember],
  ["updateMemberOwner", updateMemberOwner],
  ["archiveMember", archiveMember],
  ["addProject", addProject],
  ["updateProject", updateProject],
  ["updateSettings", updateSettings],
  ["updateOwnOperatorProfile", updateOwnOperatorProfile],
  ["updateNa", updateNa],
  ["updateNaStatus", updateNaStatus],
  ["deleteNa", deleteNa],
  ["scheduleFollowOneOnOne", scheduleFollowOneOnOne],
  ["deleteUnscheduledOneOnOne", deleteUnscheduledOneOnOne],
  ["cancelMeeting", cancelMeeting],
  ["syncMeetingToGoogle", syncMeetingToGoogle],
  ["syncProjectToGoogle", syncProjectToGoogle],
]);

export async function POST(request: Request) {
  const result = saveResponse(request, "/", "change");
  if (result.invalidOrigin) return result.failure("アプリを開き直してください。", 403);
  const operation = new URL(request.url).searchParams.get("op");
  const save = operation && operations.get(operation);
  if (!save) return result.failure("操作が見つかりません。", 400);
  try {
    const message = await save(await request.formData());
    return result.success(undefined, message || undefined);
  } catch (error) {
    if (error instanceof GoogleCalendarError) {
      console.warn("NEXUS Google Calendar", operation, error.problem);
      return result.failure(error.message, 502, error.problem === "reconnect");
    }
    const message = error instanceof Error ? error.message : "";
    if (message === "ログインが必要です") {
      return result.failure("ログインの有効期限が切れました。別のタブでログインしてから、もう一度お試しください。", 401);
    }
    console.error("NEXUS save failed", operation, error instanceof Error ? error.name : "UnknownError");
    const userMessage = /^[^\n]{1,80}(?:必須です|見つかりません|確認してください|だけです)$/.test(message)
      ? message
      : "変更を保存できませんでした。入力内容を確認して、もう一度お試しください。";
    return result.failure(userMessage, 500);
  }
}
