"use client";

import { useEffect } from "react";

const RELOAD_MARKER = "nexus-deployment-reload";

function shouldReload(message: string) {
  return /Failed to find Server Action|server reference not found|older or newer deployment|ChunkLoadError|Loading chunk .* failed/i.test(message);
}

function reloadOnce() {
  const lastReload = Number(window.sessionStorage.getItem(RELOAD_MARKER) || "0");
  if (Date.now() - lastReload < 10_000) return;
  window.sessionStorage.setItem(RELOAD_MARKER, String(Date.now()));
  window.location.reload();
}

export function DeploymentRecovery() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      if (shouldReload(event.message || event.error?.message || "")) reloadOnce();
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const message = reason instanceof Error ? reason.message : String(reason || "");
      if (shouldReload(message)) reloadOnce();
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
