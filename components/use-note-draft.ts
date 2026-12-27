"use client";

import { useEffect, useRef, useState } from "react";
import { isNoteDraftId, noteDraftFields, type NoteDraft, type NoteDraftOptions } from "@/lib/meeting-note-drafts";

function readBackup(key: string): NoteDraft | undefined {
  try {
    const draft = JSON.parse(localStorage.getItem(key) || "null") as NoteDraft | null;
    if (draft && isNoteDraftId(draft.id) && Number.isSafeInteger(draft.revision) && draft.fields) return draft;
  } catch {
    // Storage may be unavailable in the current browser.
  }
}

export function useNoteDraft(options?: NoteDraftOptions) {
  const formRef = useRef<HTMLFormElement>(null);
  const current = useRef<NoteDraft | undefined>(undefined);
  const queued = useRef<NoteDraft | undefined>(undefined);
  const timer = useRef<number | undefined>(undefined);
  const [status, setStatus] = useState("");
  const scopeKey = options && `nexus-note-draft:${options.owner}:${options.scope}`;
  const owner = options?.owner;
  const backupKey = (id: string) => `${scopeKey}:${id}`;
  const saved = options?.saved;
  const fresh = options?.fresh;

  async function sync(keepalive = false) {
    const draft = queued.current;
    if (!draft) return;
    const body = JSON.stringify({ ...draft, owner });
    try {
      const response = await fetch("/api/meeting-notes/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: keepalive && new Blob([body]).size < 60_000,
      });
      if (queued.current !== draft) return;
      if (response.ok) {
        queued.current = undefined;
        try {
          if (readBackup(backupKey(draft.id))?.revision === draft.revision) {
            localStorage.removeItem(backupKey(draft.id));
          }
        } catch {
          // The draft is already on the server.
        }
        setStatus("下書きを保存しました");
      } else {
        setStatus(storageMessage(draft));
      }
    } catch {
      if (queued.current === draft) setStatus(storageMessage(draft));
    }
  }

  function storageMessage(draft: NoteDraft) {
    return readBackup(backupKey(draft.id))?.revision === draft.revision
      ? "通信待ち · この端末に一時保存済み"
      : "下書きを保存できませんでした";
  }

  useEffect(() => {
    if (!scopeKey || !formRef.current) return;
    let draft = saved;
    let backup: NoteDraft | undefined;
    try {
      const id = saved?.id ?? (fresh ? null : localStorage.getItem(scopeKey));
      if (isNoteDraftId(id)) backup = readBackup(`${scopeKey}:${id}`);
    } catch {
      // The server draft is still available.
    }
    if (backup && (!draft || backup.revision > draft.revision)) {
      draft = backup;
      queued.current = backup;
    }
    current.current = draft;
    if (draft) {
      for (const [name, value] of Object.entries(draft.fields)) {
        const field = formRef.current.elements.namedItem(name);
        if (field instanceof HTMLTextAreaElement ||
          (field instanceof HTMLInputElement && field.type !== "hidden") ||
          field instanceof HTMLSelectElement) {
          if (field instanceof HTMLSelectElement && !Array.from(field.options).some((option) => option.value === value)) continue;
          field.value = value;
        }
      }
      setStatus(queued.current ? "下書きを保存中…" : "保存した下書きを復元しました");
      if (queued.current) void sync();
    }
    const flush = () => { void sync(true); };
    const onVisibilityChange = () => { if (document.visibilityState === "hidden") flush(); };
    const retry = () => { void sync(); };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", flush);
    window.addEventListener("online", retry);
    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("online", retry);
    };
  }, [scopeKey, saved, fresh]);

  function capture(form: HTMLFormElement) {
    if (!scopeKey) return;
    if (!current.current && fresh) {
      const url = new URL(window.location.href);
      url.searchParams.delete("freshDraft");
      window.history.replaceState(window.history.state, "", url);
    }
    const data = new FormData(form);
    const fields: Record<string, string> = {};
    for (const name of noteDraftFields) {
      const value = data.get(name);
      if (typeof value === "string") fields[name] = value;
    }
    const draft = {
      id: current.current?.id ?? crypto.randomUUID(),
      revision: Math.max(Date.now(), (current.current?.revision ?? 0) + 1),
      fields,
    };
    current.current = queued.current = draft;
    try {
      localStorage.setItem(backupKey(draft.id), JSON.stringify(draft));
      localStorage.setItem(scopeKey, draft.id);
    } catch {
      // The server save may still succeed.
    }
    setStatus("下書きを保存中…");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void sync(); }, 450);
  }

  function complete() {
    const id = current.current?.id;
    if (!scopeKey || !id) return;
    queued.current = undefined;
    window.clearTimeout(timer.current);
    try {
      localStorage.removeItem(backupKey(id));
      if (localStorage.getItem(scopeKey) === id) localStorage.removeItem(scopeKey);
    } catch {
      // The server has already finalized the draft.
    }
  }

  return { formRef, current, capture, complete, status };
}
