"use client";

import { useEffect, useState } from "react";

export function SaveResultBanner({ kind, itemLabel = "1on1予定" }: { kind: "success" | "error" | "warning"; itemLabel?: string }) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("saved");
    url.searchParams.delete("saveError");
    url.searchParams.delete("syncWarning");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);

    const timer = window.setTimeout(() => setVisible(false), kind === "error" ? 12_000 : 8_000);
    return () => window.clearTimeout(timer);
  }, [kind]);

  if (!visible) return null;
  const title = kind === "warning"
    ? "アプリに保存しました。Googleカレンダーへの反映に失敗しました"
    : `${itemLabel}を${kind === "success" ? "保存しました" : "保存できませんでした"}`;
  return <div className={`save-result-banner ${kind}`} role={kind === "success" ? "status" : "alert"}>
    <div>
      <strong>{title}</strong>
      {kind === "warning" && <span>一覧からカレンダーへの反映を再試行できます。</span>}
      {kind === "error" && <span>入力内容とログイン状態を確認して、もう一度お試しください。</span>}
    </div>
    <button type="button" onClick={() => setVisible(false)} aria-label="通知を閉じる">閉じる</button>
  </div>;
}
