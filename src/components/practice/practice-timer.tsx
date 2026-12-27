"use client";

import { useEffect, useMemo, useReducer } from "react";
import {
  activatePracticeQuestion,
  completePracticeSession,
  heartbeatPracticeQuestion,
  pausePracticeQuestion,
} from "@/app/practice/time-actions";
import { formatActiveTime } from "@/lib/practice/time-format";
import { PracticeTimerController } from "@/lib/practice/timer-controller";
import { createPracticeTimerState, practiceTimerReducer } from "@/lib/practice/timer-state";

const HEARTBEAT_INTERVAL_MS = 15_000;

function monotonicNow() {
  return performance.now();
}

export function PracticeTimer({
  sessionId,
  questionId,
}: {
  sessionId: string;
  questionId: string;
}) {
  const [state, dispatch] = useReducer(
    practiceTimerReducer,
    0,
    createPracticeTimerState,
  );
  const controller = useMemo(() => new PracticeTimerController({
    sessionId,
    questionId,
    actions: {
      activate: activatePracticeQuestion,
      pause: pausePracticeQuestion,
      heartbeat: heartbeatPracticeQuestion,
      complete: completePracticeSession,
    },
    createViewToken: () => crypto.randomUUID(),
    now: monotonicNow,
    onEvent: dispatch,
  }), [dispatch, questionId, sessionId]);

  useEffect(() => {
    controller.attach(document.visibilityState === "visible");
    const onVisibilityChange = () => {
      controller.setVisible(document.visibilityState === "visible");
    };
    const onPageHide = () => controller.setVisible(false);
    const onPageShow = () => {
      controller.setVisible(document.visibilityState === "visible");
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      controller.detach();
    };
  }, [controller]);

  useEffect(() => {
    if (state.phase !== "running") return;
    const interval = window.setInterval(() => {
      dispatch({ type: "tick", now: performance.now() });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [state.phase]);

  useEffect(() => {
    if (state.phase !== "running") return;
    const interval = window.setInterval(() => controller.heartbeat(), HEARTBEAT_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [controller, state.phase, state.viewToken]);

  const formatted = formatActiveTime(state.displayedMilliseconds) ?? "00:00";
  const label = state.phase === "running"
    ? "Timer running"
    : state.phase === "pausing"
      ? "Confirming pause"
      : state.phase === "pause-error"
        ? "Pause not confirmed"
        : state.phase === "pause-exhausted"
          ? "Pause unavailable"
        : state.phase === "session-inactive"
          ? "Session inactive"
        : state.phase === "paused"
          ? "Timer paused"
          : state.phase === "ending"
            ? "Ending session"
            : state.phase === "completion-error"
              ? "Session end not confirmed"
              : state.phase === "ended"
                ? "Session ended"
                : state.phase === "error"
                  ? "Timer unavailable"
                  : "Starting timer";

  return (
    <section
      aria-label="Active practice time"
      className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#eae9ef] bg-[#faf9ff] px-4 py-3"
    >
      <div>
        <p className="text-[10px] font-bold tracking-[0.12em] text-[#686a7c] uppercase">
          Active time on this question
        </p>
        <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#35364b]" role="timer" aria-live="off">
          {formatted}
        </p>
        <p role="status" className="text-xs text-[#686a7c]">{label} · saves about every 15 seconds</p>
        {state.error && <p role="status" className="mt-1 text-xs text-[#ad5147]">{state.error}</p>}
      </div>
      <div className="flex items-center gap-2">
        {(state.phase === "error" || (state.phase === "paused" && state.error !== null)) && (
          <button
            type="button"
            onClick={() => controller.retryActivation()}
            className="min-h-10 rounded-lg border border-[#c7c1f1] bg-white px-3 text-xs font-semibold text-[#5146c7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            Retry timer
          </button>
        )}
        {state.phase === "pause-error" && (
          <button
            type="button"
            onClick={() => controller.retryPause()}
            className="min-h-10 rounded-lg border border-[#c7c1f1] bg-white px-3 text-xs font-semibold text-[#5146c7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            Retry pause
          </button>
        )}
        {state.phase !== "ended" && state.phase !== "session-inactive" && (
          <button
            type="button"
            onClick={() => controller.endSession()}
            disabled={state.phase === "ending"}
            className="min-h-10 rounded-lg border border-[#e5e4eb] bg-white px-3 text-xs font-semibold text-[#65677a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-50"
          >
            {state.phase === "ending"
              ? "Ending..."
              : state.phase === "completion-error"
                ? "Retry ending"
                : "End session"}
          </button>
        )}
      </div>
    </section>
  );
}
