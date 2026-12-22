"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

export type NaCopyItem = {
  key: string;
  member: string;
  title: string;
  text: string;
};

export function NaCopySelector({ items }: { items: NaCopyItem[] }) {
  const members = useMemo(
    () => [...new Set(items.map((item) => item.member))],
    [items],
  );
  const [member, setMember] = useState(members[0] ?? "");
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const memberItems = items.filter((item) => item.member === member);

  useEffect(() => {
    setSelected([]);
  }, [member]);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 3500);
    return () => window.clearTimeout(timer);
  }, [message]);

  async function copySelected() {
    const selectedItems = memberItems.filter((item) =>
      selected.includes(item.key),
    );
    const blocks = selectedItems.map((item) => item.text).filter(Boolean);
    if (!blocks.length) {
      setMessage("成果が入力済みのNAを選択してください");
      return;
    }
    const text = [`【${member}・NA成果まとめ】`, ...blocks].join("\n\n");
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
    setMessage("選択した成果をコピーしました");
  }

  if (!items.length) return null;

  return (
    <details className="na-copy-selector">
      <summary>
        <Copy size={17} />
        同じ研修生の成果を複数コピー
      </summary>
      <div className="na-copy-selector-body">
        <label className="field">
          <span>研修生</span>
          <select value={member} onChange={(event) => setMember(event.target.value)}>
            {members.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <fieldset className="na-copy-checks">
          <legend>コピーするNA</legend>
          {memberItems.map((item) => (
            <label key={item.key} className={!item.text ? "disabled" : ""}>
              <input
                type="checkbox"
                checked={selected.includes(item.key)}
                disabled={!item.text}
                onChange={(event) =>
                  setSelected((current) =>
                    event.target.checked
                      ? [...current, item.key]
                      : current.filter((key) => key !== item.key),
                  )
                }
              />
              <span>{item.title}</span>
              {!item.text && <small>成果未入力</small>}
            </label>
          ))}
        </fieldset>
        <button type="button" onClick={copySelected}>
          {message === "選択した成果をコピーしました" ? (
            <Check size={17} />
          ) : (
            <Copy size={17} />
          )}
          選択した成果をコピー
        </button>
        {message && (
          <p className="na-copy-message" role="status" aria-live="polite">
            {message}
          </p>
        )}
      </div>
    </details>
  );
}
