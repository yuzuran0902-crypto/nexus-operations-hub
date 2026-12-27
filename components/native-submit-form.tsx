"use client";

import { createContext, useRef, useState, type ComponentProps } from "react";

export const SavePendingContext = createContext(false);

export function NativeSubmitForm({
  action,
  children,
  ...props
}: Omit<ComponentProps<"form">, "action" | "method" | "onSubmit"> & { action: string }) {
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  return (
    <form
      {...props}
      action={action}
      method="post"
      onSubmit={async (event) => {
        event.preventDefault();
        if (submitting.current) return;
        submitting.current = true;
        setError("");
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
          const response = await fetch(action, {
            method: "POST",
            body,
            headers: { Accept: "application/json" },
            credentials: "same-origin",
          });
          const result = await response.json<{ location?: string; error?: string }>();
          if (response.ok && typeof result.location === "string") {
            window.location.assign(result.location);
            return;
          }
          setError(result.error || "保存できませんでした。もう一度お試しください。");
        } catch {
          setError("保存結果を確認できませんでした。通信状態と一覧を確認してください。");
        }
        submitting.current = false;
        setPending(false);
      }}
    >
      <SavePendingContext.Provider value={pending}>{children}</SavePendingContext.Provider>
      {error && <p className="save-form-error" role="alert">{error}</p>}
    </form>
  );
}
