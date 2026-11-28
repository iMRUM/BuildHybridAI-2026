/**
 * "<rule> in the <room>", unless the rule's name already names the room as whole words
 * ("Cat on the kitchen counter" in the Kitchen reads "Cat on the kitchen counter"). No full stop.
 */
export function inRoom(ruleName: string, room: string): string {
  const r = room.trim();
  if (!r) return ruleName;
  const escaped = r.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp(`\\b${escaped}\\b`, "i").test(ruleName) ? ruleName : `${ruleName} in the ${r}`;
}
