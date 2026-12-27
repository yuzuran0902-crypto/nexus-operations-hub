export const noteDraftFields = [
  "id", "memberId", "meetingId", "heldAt", "recorder", "recentState", "topics",
  "concerns", "positives", "memberAction", "operatorAction", "otherNote",
  "transcriptText", "externalUrl",
] as const;

export type NoteDraft = {
  id: string;
  revision: number;
  fields: Record<string, string>;
};

export type NoteDraftOptions = {
  owner: string;
  scope: string;
  saved?: NoteDraft;
  fresh?: boolean;
};

export function isNoteDraftId(id: unknown): id is string {
  return typeof id === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
}
