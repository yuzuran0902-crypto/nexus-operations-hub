"use client";

import { useRef, useState } from "react";

export function NativeSubmitForm({
  action,
  children,
}: {
  action: string;
  children: React.ReactNode;
}) {
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  return (
    <form
      action={action}
      method="post"
      onSubmit={async (event) => {
        event.preventDefault();
        if (submitting.current) return;
        submitting.current = true;
        setError(false);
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
          const response = await fetch(action, {
            method: "POST",
            body: new FormData(form),
            credentials: "same-origin",
          });
          window.location.assign(response.url || window.location.href);
        } catch {
          submitting.current = false;
          setPending(false);
          setError(true);
          window.setTimeout(() => setError(false), 12_000);
        }
      }}
    >
      {children}
      {pending && (
        <div
          className="native-save-overlay"
          role="status"
          aria-live="assertive"
        >
          <section>
            <span className="native-save-spinner" aria-hidden="true" />
            <strong>保存中です</strong>
            <p>全員分を反映しています。このままお待ちください。</p>
          </section>
        </div>
      )}
      {error && (
        <div className="save-result-banner error" role="alert">
          <div>
            <strong>保存できませんでした</strong>
            <span>
              通信状態を確認して、もう一度お試しください。この表示は12秒間残ります。
            </span>
          </div>
        </div>
      )}
    </form>
  );
}
