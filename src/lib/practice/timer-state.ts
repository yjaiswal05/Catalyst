export type PracticeTimerPhase =
  | "starting"
  | "running"
  | "pausing"
  | "paused"
  | "pause-error"
  | "pause-exhausted"
  | "session-inactive"
  | "ending"
  | "completion-error"
  | "ended"
  | "error";

export interface PracticeTimerState {
  phase: PracticeTimerPhase;
  persistedMilliseconds: number;
  displayedMilliseconds: number;
  lastTick: number | null;
  viewToken: string | null;
  pendingPauseToken: string | null;
  error: string | null;
}

export type PracticeTimerEvent =
  | { type: "start" }
  | { type: "activated"; token: string; milliseconds: number; now: number }
  | { type: "tick"; now: number }
  | {
      type: "heartbeat";
      token: string;
      accepted: boolean;
      milliseconds: number;
      now: number;
      message?: string;
    }
  | { type: "heartbeat-error"; token: string; message: string }
  | { type: "pause-requested"; token: string }
  | { type: "pause-confirmed"; token: string; milliseconds: number; message?: string }
  | { type: "pause-reconciled"; token: string; status: "TOKEN_MISMATCH" | "SESSION_INACTIVE" | "NO_ACTIVE_QUESTION" }
  | { type: "pause-error"; token: string; message: string; retryable?: boolean }
  | { type: "end" }
  | { type: "ended"; milliseconds: number }
  | { type: "completion-error"; message: string }
  | { type: "activation-error"; message: string }

export function createPracticeTimerState(initialMilliseconds: number): PracticeTimerState {
  return {
    phase: "starting",
    persistedMilliseconds: Math.max(0, initialMilliseconds),
    displayedMilliseconds: Math.max(0, initialMilliseconds),
    lastTick: null,
    viewToken: null,
    pendingPauseToken: null,
    error: null,
  };
}

export function practiceTimerReducer(
  state: PracticeTimerState,
  event: PracticeTimerEvent,
): PracticeTimerState {
  switch (event.type) {
    case "start":
      if (state.phase === "ending" || state.phase === "completion-error" || state.phase === "ended") {
        return state;
      }
      return {
        ...state,
        phase: "starting",
        lastTick: null,
        viewToken: null,
        pendingPauseToken: null,
        error: null,
      };
    case "activated":
      if (state.phase !== "starting") return state;
      return {
        ...state,
        phase: "running",
        persistedMilliseconds: Math.max(state.persistedMilliseconds, event.milliseconds),
        displayedMilliseconds: Math.max(state.displayedMilliseconds, event.milliseconds),
        lastTick: event.now,
        viewToken: event.token,
        pendingPauseToken: null,
        error: null,
      };
    case "tick":
      if (state.phase !== "running" || state.lastTick === null) return state;
      return {
        ...state,
        displayedMilliseconds: state.displayedMilliseconds + Math.min(
          Math.max(event.now - state.lastTick, 0),
          1000,
        ),
        lastTick: event.now,
      };
    case "heartbeat":
      if (state.phase !== "running" || state.viewToken !== event.token) return state;
      if (!event.accepted) {
        return {
          ...state,
          phase: "paused",
          lastTick: null,
          viewToken: null,
          pendingPauseToken: null,
          error: event.message ?? null,
        };
      }
      return {
        ...state,
        persistedMilliseconds: Math.max(state.persistedMilliseconds, event.milliseconds),
        displayedMilliseconds: Math.max(state.displayedMilliseconds, event.milliseconds),
        lastTick: event.now,
        error: null,
      };
    case "heartbeat-error":
      if (state.phase !== "running" || state.viewToken !== event.token) return state;
      return { ...state, error: event.message };
    case "pause-requested":
      if (state.phase === "ending" || state.phase === "completion-error" || state.phase === "ended") {
        return state;
      }
      return {
        ...state,
        phase: "pausing",
        lastTick: null,
        viewToken: null,
        pendingPauseToken: event.token,
        error: null,
      };
    case "pause-confirmed":
      if (
        state.pendingPauseToken !== event.token ||
        state.phase === "ending" ||
        state.phase === "completion-error" ||
        state.phase === "ended"
      ) return state;
      return {
        ...state,
        phase: "paused",
        persistedMilliseconds: Math.max(state.persistedMilliseconds, event.milliseconds),
        displayedMilliseconds: Math.max(state.displayedMilliseconds, event.milliseconds),
        viewToken: null,
        pendingPauseToken: null,
        error: event.message ?? null,
      };
    case "pause-reconciled":
      if (
        state.pendingPauseToken !== event.token ||
        state.phase === "ending" ||
        state.phase === "completion-error" ||
        state.phase === "ended"
      ) return state;
      return {
        ...state,
        phase: event.status === "SESSION_INACTIVE" ? "session-inactive" : "paused",
        lastTick: null,
        viewToken: null,
        pendingPauseToken: null,
        error: event.status === "TOKEN_MISMATCH"
          ? "This timer was replaced by another view. Retry the timer when ready."
          : event.status === "SESSION_INACTIVE"
            ? "This practice session is no longer active."
            : "No question timer is active. Retry the timer when ready.",
      };
    case "pause-error":
      if (
        state.pendingPauseToken !== event.token ||
        state.phase === "ending" ||
        state.phase === "completion-error" ||
        state.phase === "ended"
      ) return state;
      return { ...state, phase: event.retryable === false ? "pause-exhausted" : "pause-error", viewToken: null, error: event.message };
    case "end":
      if (state.phase === "ending" || state.phase === "ended") return state;
      return {
        ...state,
        phase: "ending",
        lastTick: null,
        viewToken: null,
        pendingPauseToken: null,
        error: null,
      };
    case "ended":
      return {
        ...state,
        phase: "ended",
        persistedMilliseconds: Math.max(state.persistedMilliseconds, event.milliseconds),
        displayedMilliseconds: Math.max(state.displayedMilliseconds, event.milliseconds),
        lastTick: null,
        viewToken: null,
        pendingPauseToken: null,
        error: null,
      };
    case "completion-error":
      if (state.phase !== "ending") return state;
      return {
        ...state,
        phase: "completion-error",
        lastTick: null,
        viewToken: null,
        pendingPauseToken: null,
        error: event.message,
      };
    case "activation-error":
      if (state.phase !== "starting") return state;
      return {
        ...state,
        phase: "error",
        lastTick: null,
        viewToken: null,
        pendingPauseToken: null,
        error: event.message,
      };
  }
}
