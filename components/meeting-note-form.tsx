"use client";

import { useRef, useState, type ReactNode } from "react";

export function MeetingNoteForm({
  children,
  back,
  editing = false,
}: {
  children: ReactNode;
  back?: ReactNode;
  editing?: boolean;
}) {
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  return (
    <form
      action="/api/meeting-notes"
      method="post"
      onSubmit={async (event) => {
        event.preventDefault();
        if (submitting.current) return;
        const data = new FormData(event.currentTarget);
        submitting.current = true;
        setPending(true);
        setError("");

        try {
          const response = await fetch("/api/meeting-notes", {
            method: "POST",
            headers: { Accept: "application/json" },
            body: data,
          });
          const result = await response.json<{ location?: string; error?: string }>();
          if (response.ok && typeof result.location === "string") {
            window.location.assign(result.location);
            return;
          }
          setError(result.error || "面談記録を保存できませんでした。もう一度お試しください。");
        } catch {
          setError("保存結果を確認できませんでした。通信状態と面談記録一覧を確認してください。");
        }

        submitting.current = false;
        setPending(false);
      }}
    >
      {children}
      {error && <p className="note-save-error" role="alert">{error}</p>}
      <div className={back ? "modal-actions" : undefined}>
        {back}
        <button type="submit" disabled={pending} aria-busy={pending}>
          {pending && <span className="button-spinner" aria-hidden="true" />}
          {pending ? "保存中…" : editing ? "更新する" : "保存する"}
        </button>
      </div>
    </form>
  );
}
