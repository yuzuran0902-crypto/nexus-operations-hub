"use client";

import { useContext } from "react";
import { SavePendingContext } from "@/components/native-submit-form";

export function SubmitFeedback({
  children,
  pendingLabel = "保存中…",
  className,
  confirmMessage,
  confirmWhenChecked,
  ariaLabel,
  title,
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  className?: string;
  confirmMessage?: string;
  confirmWhenChecked?: string;
  ariaLabel?: string;
  title?: string;
}) {
  const pending = useContext(SavePendingContext);

  return (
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
  );
}
