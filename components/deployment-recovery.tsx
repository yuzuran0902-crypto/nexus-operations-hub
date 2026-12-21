"use client";

import { useEffect, useRef, useState } from "react";

const RELOAD_MARKER = "nexus-deployment-reload";

function shouldReload(message: string) {
  return /Failed to find Server Action|server reference not found|older or newer deployment|ChunkLoadError|Loading chunk .* failed/i.test(message);
}

export function DeploymentRecovery() {
  const [recovering, setRecovering] = useState(false);
  const [recovered, setRecovered] = useState(false);
  const recoveryStarted = useRef(false);

  useEffect(() => {
    const lastReload = Number(window.sessionStorage.getItem(RELOAD_MARKER) || "0");
    if (Date.now() - lastReload < 30_000) {
      setRecovered(true);
      const hide = window.setTimeout(() => setRecovered(false), 10_000);
      window.sessionStorage.removeItem(RELOAD_MARKER);
      return () => window.clearTimeout(hide);
    }
  }, []);

  useEffect(() => {
    const reloadAfterNotice = () => {
      if (recoveryStarted.current) return;
      recoveryStarted.current = true;
      window.sessionStorage.setItem(RELOAD_MARKER, String(Date.now()));
      setRecovering(true);
      window.setTimeout(() => window.location.reload(), 4_000);
    };
    const onError = (event: ErrorEvent) => {
      if (shouldReload(event.message || event.error?.message || "")) reloadAfterNotice();
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const message = reason instanceof Error ? reason.message : String(reason || "");
      if (shouldReload(message)) reloadAfterNotice();
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  if (recovering) return <div className="deployment-recovery-overlay" role="alert" aria-live="assertive">
    <section>
      <strong>最新版へ更新しています</strong>
      <p>古い画面のまま保存しようとしたため、4秒後に自動で読み直します。更新後、もう一度「保存する」を押してください。</p>
    </section>
  </div>;

  if (recovered) return <div className="deployment-recovered" role="status">
    <strong>最新版に更新しました</strong>
    <span>入力内容を確認して、もう一度「保存する」を押してください。</span>
  </div>;

  return null;
}
