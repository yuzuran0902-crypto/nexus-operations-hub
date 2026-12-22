export const OPERATOR_EMOJI_DEFAULTS: Record<string, string> = {
  "ぼるで": "🪄",
  "あかね": "🪭",
  "奥歯": "🦷",
  "おべんじょ": "🚽",
  "血反吐": "🫁",
  "ハム": "🐹",
  "ハスラー": "❤️‍🔥",
  "ティーバー": "📺",
  "カタナ": "⚔️",
};

export function operatorEmoji(name: string, customEmoji?: string | null) {
  return customEmoji?.trim() || OPERATOR_EMOJI_DEFAULTS[name] || name.slice(0, 1);
}
