"use client";

import { createContext, useRef, useState, type ComponentProps } from "react";
import type { NoteDraftOptions } from "@/lib/meeting-note-drafts";
import { useNoteDraft } from "@/components/use-note-draft";
import { googleConnectionSettings } from "@/lib/google-calendar-errors";

export const SavePendingContext = createContext(false);

export function NativeSubmitForm({
  action,
  children,
  noteDraft,
  ...props
}: Omit<ComponentProps<"form">, "action" | "method" | "onSubmit"> & { action: string; noteDraft?: NoteDraftOptions }) {
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [reconnectGoogle, setReconnectGoogle] = useState(false);
  const draft = useNoteDraft(noteDraft);

  return (
    <form
      {...props}
      ref={draft.formRef}
      action={action}
      method="post"
      onInput={noteDraft ? (event) => draft.capture(event.currentTarget) : undefined}
      onSubmit={async (event) => {
        event.preventDefault();
        if (submitting.current) return;
        submitting.current = true;
        setError("");
        setReconnectGoogle(false);
        setPending(true);
        const form = event.currentTarget;
        const submissionInput = form.elements.namedItem("submissionId");
        if (
          submissionInput instanceof HTMLInputElement &&
          !submissionInput.value
        ) {
          submissionInput.value = `${new Date().toISOString()}--${crypto.randomUUID()}`;
        }
        try {
          const body = new URLSearchParams();
          for (const [name, value] of new FormData(form)) {
            if (typeof value === "string") body.append(name, value);
          }
          if (draft.current.current) body.set("draftId", draft.current.current.id);
          if (noteDraft) body.set("draftOwner", noteDraft.owner);
          const response = await fetch(action, {
            method: "POST",
            body,
            headers: { Accept: "application/json" },
            credentials: "same-origin",
          });
          const result = await response.json<{ location?: string; error?: string; reconnectGoogle?: boolean }>();
          if (response.ok && typeof result.location === "string") {
            draft.complete();
            window.location.assign(result.location);
            return;
          }
          setError(result.error || "保存できませんでした。もう一度お試しください。");
          setReconnectGoogle(result.reconnectGoogle === true);
        } catch {
          setError("保存結果を確認できませんでした。通信状態と一覧を確認してください。");
        }
        submitting.current = false;
        setPending(false);
      }}
    >
      {noteDraft && <p className="note-draft-status" role="status">{draft.status || "入力内容は下書きに自動保存されます"}</p>}
      <SavePendingContext.Provider value={pending}>{children}</SavePendingContext.Provider>
      {error && <p className="save-form-error" role="alert">
        {error}
        {reconnectGoogle && <><br /><a className="text-link" href={googleConnectionSettings}>外部連携を開く</a></>}
      </p>}
    </form>
  );
}
