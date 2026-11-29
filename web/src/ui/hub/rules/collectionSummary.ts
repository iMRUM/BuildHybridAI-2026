// P88: one plain sentence per rules-collection rule. The built-ins' `detect` text is a model prompt, not
// something to show a person; the Surprise me card, the collection rows and "Make it my own" use these.
export const COLLECTION_SUMMARY: Record<string, string> = {
  "unattended-fire": "Fire or smoke, and nobody has been in the room for a while.",
  "fire-attended": "Fire or smoke while people are in the room.",
  "person-fallen": "Someone has fallen and stays on the floor.",
  "stove-left-on": "A stove burner is on and nobody has been in the room for a while.",
  "smoke-alarm": "A smoke alarm beeping.",
  "baby-crying": "A baby crying.",
  "glass-breaking": "Glass breaking, or a loud crash.",
  "call-for-help": "Someone calling for help.",
};

export const collectionSummary = (id: string): string => COLLECTION_SUMMARY[id] ?? "";
