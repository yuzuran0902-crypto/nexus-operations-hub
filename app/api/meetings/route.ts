import { createMeeting } from "@/lib/meeting-scheduling";
import { saveResponse } from "@/lib/save-response";

export async function POST(request: Request) {
  const result = saveResponse(request, "/?view=meetings", "meeting");
  if (result.invalidOrigin) return result.failure("アプリを開き直してください。", 403);
  try {
    const { syncFailed } = await createMeeting(await request.formData());
    return result.success(undefined, syncFailed ? "sync-error" : undefined);
  } catch (error) {
    console.error("Failed to create meeting", error instanceof Error ? error.name : "UnknownError");
    if (error instanceof Error && error.message === "ログインが必要です") {
      return result.failure("ログインし直してから、もう一度お試しください。", 401);
    }
    return result.failure("1on1予定を保存できませんでした。対象と日時を確認してください。", 500);
  }
}
