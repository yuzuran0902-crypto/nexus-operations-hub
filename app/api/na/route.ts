import { createNa } from "@/lib/na";
import { saveResponse } from "@/lib/save-response";

export async function POST(request: Request) {
  const result = saveResponse(request, "/?view=actions", "na");
  if (result.invalidOrigin) return result.failure("アプリを開き直してください。", 403);
  try {
    const form = await request.formData();
    await createNa(form, String(form.get("naMode")) === "follow" ? "follow" : "action");
    if (form.get("naDestination") === "1on1設定") {
      return result.success("/?view=meetings&saved=meeting");
    }
    return result.success();
  } catch (error) {
    console.error("Failed to create NA", error instanceof Error ? error.name : "UnknownError");
    if (error instanceof Error && error.message === "ログインが必要です") {
      return result.failure("ログインし直してから、もう一度お試しください。", 401);
    }
    return result.failure("NAを保存できませんでした。対象とタスク名を確認してください。", 500);
  }
}
