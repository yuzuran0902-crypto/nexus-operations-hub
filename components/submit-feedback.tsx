"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

export function SubmitFeedback({
  children,
  pendingLabel = "保存中…",
  successLabel = "保存しました",
  className,
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  successLabel?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  const submitted = useRef(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (pending) {
      submitted.current = true;
      setSaved(false);
      return;
    }

    if (!submitted.current) return;
    submitted.current = false;
    setSaved(true);
    const timer = window.setTimeout(() => setSaved(false), 3200);
    return () => window.clearTimeout(timer);
  }, [pending]);

  return (
    <>
      <button type="submit" className={className} disabled={pending} aria-busy={pending}>
        {pending && <span className="button-spinner" aria-hidden="true" />}
        {pending ? pendingLabel : children}
      </button>
      {saved && <span className="save-toast" role="status">✓ {successLabel}</span>}
    </>
  );
}
