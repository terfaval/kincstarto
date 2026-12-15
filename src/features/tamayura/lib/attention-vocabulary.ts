/** TAM-01: authoring descriptors, not a measure of a person's ability. */
export const ATTENTION_VOCABULARY = {
  version: 1,
  domains: ["body", "breath", "sound", "sight", "touch", "person", "living-beings", "verbal", "mantra", "thought", "concept", "imagery", "environment", "open-field"],
  structures: ["stable", "sequential", "layered", "cyclic", "expanding", "dissolving", "open", "alternating"],
  operations: ["sense", "sustain", "return", "repeat", "recall", "investigate", "expand", "release", "stabilize"],
  intentions: ["collect", "presence", "benevolence", "devotion", "insight", "release"],
  breadth: ["point", "local", "broad", "open", "variable"],
  resolution: ["broad", "detailed", "fine", "variable"],
  roles: ["primary", "secondary", "background", "maintained-condition", "released-content"],
  loadLevels: ["low", "moderate", "high", "variable"],
  support: ["full-operation", "initiation", "reminder", "independent"],
} as const;

export const TAMAYURA_LIMITS = {
  definitionBytes: 512 * 1024,
  jsonDepth: 32,
  nodes: 100,
  totalEvents: 500,
  choicesPerNode: 8,
  anchors: 100,
  variants: 32,
  preferenceKeys: 16,
  optionsPerPreference: 16,
  preferenceCombinations: 4096,
  routeVisits: 100_000,
  maxPracticeSeconds: 24 * 60 * 60,
  maxSequenceItems: 100,
  maxSequenceRepeats: 100,
  maxText: 4000,
  maxPhrase: 500,
  maxPhraseLines: 16,
} as const;
