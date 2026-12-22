"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

export function CopyTextButton({
  text,
  label,
  emptyLabel = "コピーする内容がありません",
}: {
  text: string;
  label: string;
  emptyLabel?: string;
}) {
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 3500);
    return () => window.clearTimeout(timer);
  }, [message]);

  async function copy() {
    if (!text.trim()) {
      setMessage(emptyLabel);
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
    }
    setMessage("コピーしました。Discordにそのまま貼り付けできます");
  }

  return (
    <div className="copy-text-control">
      <button type="button" className="copy-text-button" onClick={copy}>
        {message.startsWith("コピーしました") ? (
          <Check size={17} />
        ) : (
          <Copy size={17} />
        )}
        {label}
      </button>
      {message && (
        <span className="copy-text-message" role="status" aria-live="polite">
          {message}
        </span>
      )}
    </div>
  );
}
