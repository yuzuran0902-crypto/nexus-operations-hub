"use client";

import { useEffect, useState } from "react";

export function SaveResultBanner({ kind, itemLabel = "1on1予定" }: { kind: "success" | "error"; itemLabel?: string }) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete("saved");
    url.searchParams.delete("saveError");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);

    const timer = window.setTimeout(() => setVisible(false), kind === "error" ? 12_000 : 8_000);
    return () => window.clearTimeout(timer);
  }, [kind]);

  if (!visible) return null;
  const success = kind === "success";

  return <div className={`save-result-banner ${success ? "success" : "error"}`} role={success ? "status" : "alert"}>
    <div>
      <strong>{success ? `${itemLabel}を保存しました` : `${itemLabel}を保存できませんでした`}</strong>
      <span>{success ? (itemLabel === "NA" ? "選択した研修生それぞれに反映されています。" : "カレンダーと1on1予定に反映されています。") : "入力内容とログイン状態を確認して、もう一度お試しください。この表示は12秒間残ります。"}</span>
    </div>
    <button type="button" onClick={() => setVisible(false)} aria-label="通知を閉じる">閉じる</button>
  </div>;
}
