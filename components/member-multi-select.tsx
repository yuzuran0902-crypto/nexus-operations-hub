"use client";

import { useState } from "react";

type SelectableMember = {
  id: number;
  name: string;
  avatarEmoji: string;
};

export function MemberMultiSelect({
  members,
}: {
  members: SelectableMember[];
}) {
  const [selected, setSelected] = useState<number[]>(
    members[0] ? [members[0].id] : [],
  );
  const allSelected = members.length > 0 && selected.length === members.length;

  const toggleMember = (id: number) => {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((memberId) => memberId !== id)
        : [...current, id],
    );
  };

  return (
    <fieldset className="member-multi-select">
      <input type="hidden" name="submissionId" defaultValue="" />
      <legend>対象研修生（複数選択可）</legend>
      <div className="member-multi-select-head">
        <small>{selected.length}名を選択中</small>
        <button
          type="button"
          className="member-select-all"
          onClick={() =>
            setSelected(allSelected ? [] : members.map((member) => member.id))
          }
        >
          {allSelected ? "全員の選択を解除" : "全員を選択"}
        </button>
      </div>
      <div className="member-multi-options">
        {members.map((member) => (
          <label key={member.id}>
            <input
              type="checkbox"
              name="memberIds"
              value={member.id}
              checked={selected.includes(member.id)}
              onChange={() => toggleMember(member.id)}
            />
            <span aria-hidden="true">
              {member.avatarEmoji || member.name.slice(0, 1)}
            </span>
            <strong>{member.name}</strong>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
