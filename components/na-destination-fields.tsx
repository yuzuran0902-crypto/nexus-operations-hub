"use client";

import { useState } from "react";

export function NaDestinationFields() {
  const [destination, setDestination] = useState("NA");

  return (
    <>
      <label className="field">
        <span>登録先</span>
        <select
          name="naDestination"
          value={destination}
          onChange={(event) => setDestination(event.target.value)}
        >
          <option>NA</option>
          <option>1on1設定</option>
        </select>
      </label>
      {destination === "1on1設定" && (
        <section className="one-on-one-destination-fields">
          <p>
            日時を空欄にすると「日程未確定」、入力すると「1on1予定」に保存されます。
          </p>
          <div className="form-grid">
            <label className="field">
              <span>1on1の種類</span>
              <select name="meetingType" defaultValue="定例">
                <option>定例</option>
                <option>通常</option>
                <option>重要</option>
              </select>
            </label>
            <label className="field">
              <span>予定日時（任意）</span>
              <input name="scheduledAt" type="datetime-local" />
            </label>
          </div>
        </section>
      )}
    </>
  );
}
