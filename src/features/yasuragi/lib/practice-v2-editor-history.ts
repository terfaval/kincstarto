import type { V2Practice } from "./practice-v2-types";
import { cloneV2EditorScript } from "./practice-v2-editor.ts";

export type V2EditorHistoryFrame = { script: V2Practice; selected: string };
export type V2EditorHistory = V2EditorHistoryFrame & {
  past: V2EditorHistoryFrame[];
  future: V2EditorHistoryFrame[];
  /** A continuously focused input is one undo step, not a step per keystroke. */
  group: string | null;
};
export const MAX_V2_EDITOR_HISTORY = 50;

export function freshV2EditorHistory(script: V2Practice, selected = "catalogue"): V2EditorHistory {
  return { script: cloneV2EditorScript(script), selected, past: [], future: [], group: null };
}

export function selectV2EditorHistory(state: V2EditorHistory, selected: string): V2EditorHistory {
  return selected === state.selected ? state : { ...state, selected, group: null };
}

/** Local-only, immutable history. No persistence, approval or route evaluation. */
export function editV2EditorHistory(
  state: V2EditorHistory,
  modify: (copy: V2Practice) => void,
  group: string | null = null,
): V2EditorHistory {
  const next = cloneV2EditorScript(state.script);
  modify(next);
  if (JSON.stringify(next) === JSON.stringify(state.script)) return state;
  const coalesced = group !== null && group === state.group && state.past.length > 0;
  const past = coalesced ? state.past : [...state.past, { script: state.script, selected: state.selected }].slice(-MAX_V2_EDITOR_HISTORY);
  return { ...state, script: next, past, future: [], group };
}

export function undoV2EditorHistory(state: V2EditorHistory): V2EditorHistory {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    ...state, script: previous.script, selected: previous.selected,
    past: state.past.slice(0, -1),
    future: [...state.future, { script: state.script, selected: state.selected }].slice(-MAX_V2_EDITOR_HISTORY),
    group: null,
  };
}

export function redoV2EditorHistory(state: V2EditorHistory): V2EditorHistory {
  if (state.future.length === 0) return state;
  const next = state.future[state.future.length - 1];
  return {
    ...state, script: next.script, selected: next.selected,
    past: [...state.past, { script: state.script, selected: state.selected }].slice(-MAX_V2_EDITOR_HISTORY),
    future: state.future.slice(0, -1), group: null,
  };
}
