"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

export function SubmitFeedback({
  children,
  pendingLabel = "保存中…",
  successLabel = "保存しました",
  className,
  confirmMessage,
  confirmWhenChecked,
  ariaLabel,
  title,
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  successLabel?: string;
  className?: string;
  confirmMessage?: string;
  confirmWhenChecked?: string;
  ariaLabel?: string;
  title?: string;
}) {
  const { pending } = useFormStatus();
  const submitted = useRef(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const completedMessage = window.sessionStorage.getItem("nexus-save-complete");
    if (completedMessage) {
      window.sessionStorage.removeItem("nexus-save-complete");
      setSaved(true);
      const timer = window.setTimeout(() => setSaved(false), 3200);
      return () => window.clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    if (pending) {
      submitted.current = true;
      setSaved(false);
      return;
    }

    if (!submitted.current) return;
    submitted.current = false;
    window.sessionStorage.setItem("nexus-save-complete", successLabel);
    window.location.reload();
  }, [pending, successLabel]);

  return (
    <>
      <button
        type="submit"
        className={className}
        disabled={pending}
        aria-busy={pending}
        aria-label={ariaLabel}
        title={title}
        onClick={(event) => {
          const checkedField = confirmWhenChecked
            ? event.currentTarget.form?.elements.namedItem(confirmWhenChecked)
            : null;
          const shouldConfirm = !confirmWhenChecked || (checkedField instanceof HTMLInputElement && checkedField.checked);
          if (confirmMessage && shouldConfirm && !window.confirm(confirmMessage)) event.preventDefault();
        }}
      >
        {pending && <span className="button-spinner" aria-hidden="true" />}
        {pending ? pendingLabel : children}
      </button>
      {saved && <span className="save-toast" role="status">✓ {successLabel}</span>}
    </>
  );
}
