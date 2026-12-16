/**
 * Y1a DESIGN-ONLY contract. Not wired to admin import, storage, release or playback.
 * V1 lives independently in practice-types.ts and practice-import.ts.
 */
export const YASURAGI_V2_FORMAT = "yasuragi.practice.v2" as const;

export type V2Text = { full: string; mini: string };
export type V2EquipmentTip = { catalogKey: string; tip: string };
export type V2Cue = {
  id: string;
  atLocalSec: number;
  latestStartLocalSec: number;
  minVisibleSec: number;
  maxVisibleSec: number;
  text: V2Text;
  /** Omitted = all visible poses. When present, only poses of this unit. */
  poseIds?: string[];
  /** Optional, silent by default. Signal only when this M actually becomes visible. */
  attentionSound?: boolean;
};
/** A persistent, shared T update on the unit's active clock, not a transient M. */
export type V2TFollowup = { id: string; atLocalSec: number; text: V2Text };
export type V2Guidance = {
  /** Initial T at local second zero. */
  t: V2Text;
  /** Strictly ordered starts inside the active window. Each replaces the prior T. */
  tFollowups?: V2TFollowup[];
  cues: V2Cue[];
  equipment?: V2EquipmentTip[];
};

/** An authored exit step shows these actual catalogue images in order.
 * durationSec is minimum reading/movement time; a deliberate confirmation ends the step. */
/** One confirmed movement, with 1–3 ordered pose illustrations. */
export type V2ExitStep = { id: string; durationSec: number; poseIds: string[]; text: V2Text };
export type V2Exit = {
  /** With steps: sum of step minima, excluding extra confirmation wait. */
  durationSec: number;
  /** Legacy exit copy; an editorial summary when steps are present. */
  text: V2Text;
  steps?: V2ExitStep[];
};

export type V2Timing =
  | { mode: "fixed"; durationSec: number }
  | {
      mode: "self_paced";
      /** Active practice ceiling; the exit phase is additional to this ceiling. */
      maxActiveSec: number;
      /** Editorial estimate, NOT a minimum before the Kesz action is enabled. */
      typicalActiveSec: number;
      /** One positive-time exit phase reached by either Kesz or the ceiling. */
      exit: V2Exit;
    };

export type V2HoldNode = {
  id: string;
  type: "hold";
  name: string;
  poseId: string;
  alternatives?: string[];
  timing: V2Timing;
  guidance: V2Guidance;
  nextNodeId: string;
};
export type V2SequenceNode = {
  id: string;
  type: "sequence";
  name: string;
  presentation: "standard" | "transition";
  /** Displayed together in this exact order; not a v1 posePool. */
  poseIds: string[];
  /** Local replacements for an image slot; never a change of route. */
  substitutions?: { atIndex: number; poseIds: string[] }[];
  timing: V2Timing;
  guidance: V2Guidance;
  nextNodeId: string;
};
export type V2ChoiceOption = {
  id: string;
  label: string;
  miniLabel: string;
  imagePoseId: string;
  nextNodeId: string;
  requiresPoseIds?: string[];
  availability?: "active" | "blocked_missing_pose";
};
export type V2ChoiceNode = {
  id: string;
  type: "choice";
  name: string;
  /** Mid-practice decision clock. Pausing also freezes this clock (Y1b). */
  durationSec: number;
  question: V2Text;
  defaultOptionId: string;
  options: V2ChoiceOption[];
};
export type V2Node = V2HoldNode | V2SequenceNode | V2ChoiceNode;

export type V2Entry =
  | { type: "direct"; nextNodeId: string }
  | {
      type: "prestart_choice";
      /** No duration field: the practice clock remains at zero until Start. */
      question: V2Text;
      defaultOptionId: string;
      options: V2ChoiceOption[];
    };

export type V2TimeOfDay = "morning" | "daytime" | "evening" | "late_evening" | "anytime";
export type V2Catalogue = {
  summaryShort: string;
  intensity: "gentle" | "moderate" | "dynamic";
  primaryTimeOfDay: V2TimeOfDay;
  secondaryTimes?: Exclude<V2TimeOfDay, "anytime">[];
  focusTags?: string[];
  equipmentKeys?: string[];
  /** Opaque asset ID only: public media URL validation belongs to Y1d. */
  coverAssetId?: string;
  /** Editorial selection of actual pose IDs; optional while still a draft. */
  featuredPoseIds?: string[];
};

export type V2Practice = {
  format: typeof YASURAGI_V2_FORMAT;
  status: "draft";
  version: string;
  practiceId: string;
  title: string;
  locale: "hu-HU";
  catalogue: V2Catalogue;
  entry: V2Entry;
  endNodeId: string;
  nodes: V2Node[];
};
