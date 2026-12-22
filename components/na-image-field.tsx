"use client";

import { useState } from "react";

const MAX_SIDE = 1400;

function readAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function canvasBlob(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("画像を処理できませんでした")),
      "image/jpeg",
      quality,
    );
  });
}

async function compressImage(file: File) {
  const source = await readAsDataUrl(file);
  const image = await loadImage(source);
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("画像を処理できませんでした");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  for (const quality of [0.82, 0.68, 0.54]) {
    const blob = await canvasBlob(canvas, quality);
    if (blob.size <= 1_500_000) return blob;
  }
  throw new Error("画像が大きすぎます。別の画像を選んでください。");
}

export function NaImageField({ defaultValue = "" }: { defaultValue?: string }) {
  const [value, setValue] = useState(defaultValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  return (
    <section className="na-image-field">
      <input type="hidden" name="resultImageUrl" value={value} readOnly />
      <label className="field">
        <span>成果画像URL</span>
        <input
          type="text"
          inputMode="url"
          value={value.startsWith("/api/na/image") ? "" : value}
          placeholder={
            value.startsWith("/api/na/image")
              ? "画像ファイルを保存済み"
              : "https://..."
          }
          onChange={(event) => setValue(event.target.value)}
        />
      </label>
      <label className="na-image-picker">
        <span>{busy ? "画像をアップロード中…" : "画像を選ぶ"}</span>
        <input
          type="file"
          accept="image/*"
          disabled={busy}
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            setBusy(true);
            setError("");
            try {
              const upload = new FormData();
              upload.set("image", await compressImage(file), "na-result.jpg");
              const response = await fetch("/api/na/image", {
                method: "POST",
                body: upload,
                credentials: "same-origin",
              });
              if (!response.ok)
                throw new Error("画像をアップロードできませんでした");
              const result = (await response.json()) as { url?: string };
              if (!result.url) throw new Error("画像URLを取得できませんでした");
              setValue(result.url);
            } catch (caught) {
              setError(
                caught instanceof Error
                  ? caught.message
                  : "画像を保存できませんでした",
              );
            } finally {
              setBusy(false);
              event.target.value = "";
            }
          }}
        />
      </label>
      {value && (
        <div className="na-image-preview">
          <img src={value} alt="NAの成果画像プレビュー" />
          <button
            type="button"
            className="secondary-button"
            onClick={() => setValue("")}
          >
            画像を外す
          </button>
        </div>
      )}
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
