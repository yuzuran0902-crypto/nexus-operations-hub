import { env } from "cloudflare:workers";
import { requireNexusSession } from "@/lib/nexus-auth";

const PREFIX = "na-results/";

function bucket() {
  if (!env.BUCKET) throw new Error("画像保管領域が利用できません");
  return env.BUCKET;
}

export async function POST(request: Request) {
  try {
    await requireNexusSession();
    const form = await request.formData();
    const image = form.get("image");
    if (!(image instanceof File) || !image.type.startsWith("image/"))
      return Response.json({ error: "画像を選んでください" }, { status: 400 });
    if (image.size > 2_000_000)
      return Response.json({ error: "画像が大きすぎます" }, { status: 413 });

    const key = `${PREFIX}${crypto.randomUUID()}.jpg`;
    await bucket().put(key, await image.arrayBuffer(), {
      httpMetadata: { contentType: "image/jpeg" },
    });
    return Response.json({
      url: `/api/na/image?key=${encodeURIComponent(key)}`,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "画像を保存できませんでした";
    return Response.json(
      { error: message },
      { status: message === "ログインが必要です" ? 401 : 500 },
    );
  }
}

export async function GET(request: Request) {
  try {
    await requireNexusSession();
    const key = new URL(request.url).searchParams.get("key") ?? "";
    if (!key.startsWith(PREFIX) || key.includes(".."))
      return new Response("Not found", { status: 404 });
    const object = await bucket().get(key);
    if (!object) return new Response("Not found", { status: 404 });
    return new Response(object.body, {
      headers: {
        "Content-Type": object.httpMetadata?.contentType || "image/jpeg",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "画像を開けませんでした";
    return new Response(message, {
      status: message === "ログインが必要です" ? 401 : 500,
    });
  }
}
