import assert from "node:assert/strict";
import test from "node:test";
import { formatActiveTime, formatDuration } from "../src/lib/practice/time-format.ts";
import {
  createPracticeTimerState,
  practiceTimerReducer,
} from "../src/lib/practice/timer-state.ts";
import { PracticeTimerController } from "../src/lib/practice/timer-controller.ts";

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function createHarness(overrides = {}) {
  const calls = { activate: [], pause: [], heartbeat: [], complete: [] };
  const events = [];
  let tokenNumber = 0;
  let state = createPracticeTimerState(0);
  const actions = {
    activate: async (input) => {
      calls.activate.push(input);
      return { ok: true, value: 0 };
    },
    pause: async (input) => {
      calls.pause.push(input);
      return { ok: true, value: { status: "PAUSED", server_heartbeat_sequence: null, active_milliseconds: 0 } };
    },
    heartbeat: async (input) => {
      calls.heartbeat.push(input);
      return { ok: true, value: { accepted: true, active_milliseconds: 0 } };
    },
    complete: async (input) => {
      calls.complete.push(input);
      return { ok: true, value: { active_milliseconds: 0 } };
    },
    ...overrides,
  };
  const controller = new PracticeTimerController({
    sessionId: "session-1",
    questionId: "question-1",
    actions,
    createViewToken: () => `view-${++tokenNumber}`,
    now: () => 1_000,
    onEvent: (event) => {
      events.push(event);
      state = practiceTimerReducer(state, event);
    },
  });
  return {
    controller,
    calls,
    events,
    get state() { return state; },
  };
}

async function waitFor(assertion) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (assertion()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  assert.fail("Timed out waiting for the timer lifecycle operation.");
}

test("active timer formatting handles seconds, long durations, and missing data", () => {
  assert.equal(formatActiveTime(0), "00:00");
  assert.equal(formatActiveTime(65_000), "01:05");
  assert.equal(formatActiveTime(3_661_000), "1:01:01");
  assert.equal(formatActiveTime(null), null);
  assert.equal(formatDuration(90_000), "1 min 30 sec");
  assert.equal(formatDuration(null), null);
});

test("timer runs only while visible and resumes from persisted time", () => {
  let state = createPracticeTimerState(4_000);
  state = practiceTimerReducer(state, {
    type: "activated",
    token: "view-a",
    milliseconds: 4_000,
    now: 1_000,
  });
  state = practiceTimerReducer(state, { type: "tick", now: 2_000 });
  assert.equal(state.displayedMilliseconds, 5_000);

  state = practiceTimerReducer(state, { type: "pause-requested", token: "view-a" });
  state = practiceTimerReducer(state, { type: "tick", now: 30_000 });
  assert.equal(state.displayedMilliseconds, 5_000);

  state = practiceTimerReducer(state, {
    type: "pause-confirmed",
    token: "view-a",
    milliseconds: 4_900,
  });
  state = practiceTimerReducer(state, { type: "start" });
  state = practiceTimerReducer(state, {
    type: "activated",
    token: "view-b",
    milliseconds: 4_900,
    now: 31_000,
  });
  state = practiceTimerReducer(state, { type: "tick", now: 32_000 });
  assert.equal(state.persistedMilliseconds, 4_900);
  assert.equal(state.displayedMilliseconds, 6_000);
});

test("stale view heartbeats pause the timer and cannot rewind displayed time", () => {
  let state = createPracticeTimerState(0);
  state = practiceTimerReducer(state, {
    type: "activated",
    token: "active-view",
    milliseconds: 0,
    now: 0,
  });
  state = practiceTimerReducer(state, { type: "tick", now: 2_000 });
  state = practiceTimerReducer(state, {
    type: "heartbeat",
    token: "old-view",
    accepted: true,
    milliseconds: 10_000,
    now: 3_000,
  });
  assert.equal(state.phase, "running");
  assert.equal(state.displayedMilliseconds, 1_000);

  state = practiceTimerReducer(state, {
    type: "heartbeat",
    token: "active-view",
    accepted: false,
    milliseconds: 0,
    now: 3_000,
  });
  assert.equal(state.phase, "paused");
  assert.equal(state.displayedMilliseconds, 1_000);
});

test("timer end is terminal and long scheduler delays do not cause visual jumps", () => {
  let state = createPracticeTimerState(0);
  state = practiceTimerReducer(state, {
    type: "activated",
    token: "view",
    milliseconds: 0,
    now: 0,
  });
  state = practiceTimerReducer(state, { type: "tick", now: 60_000 });
  assert.equal(state.displayedMilliseconds, 1_000);
  state = practiceTimerReducer(state, { type: "end" });
  state = practiceTimerReducer(state, { type: "ended", milliseconds: 2_000 });
  state = practiceTimerReducer(state, {
    type: "activated",
    token: "later-view",
    milliseconds: 10_000,
    now: 61_000,
  });
  assert.equal(state.phase, "ended");
  assert.equal(state.displayedMilliseconds, 2_000);
});

test("rapid activation triggers coalesce into one activation request", async () => {
  const activation = deferred();
  const harness = createHarness({
    activate: (input) => {
      harness.calls.activate.push(input);
      return activation.promise;
    },
  });

  harness.controller.attach(true);
  harness.controller.setVisible(true);
  harness.controller.setVisible(true);
  harness.controller.attach(true);
  assert.equal(harness.calls.activate.length, 1);

  activation.resolve({ ok: true, value: 500 });
  await waitFor(() => harness.state.phase === "running");
  assert.equal(harness.calls.activate.length, 1);
});

test("hidden visibility during activation queues a confirmed pause", async () => {
  const activation = deferred();
  const pause = deferred();
  const harness = createHarness({
    activate: (input) => {
      harness.calls.activate.push(input);
      return activation.promise;
    },
    pause: (input) => {
      harness.calls.pause.push(input);
      return pause.promise;
    },
  });

  harness.controller.attach(true);
  harness.controller.setVisible(false);
  activation.resolve({ ok: true, value: 100 });
  await waitFor(() => harness.calls.pause.length === 1);
  assert.equal(harness.calls.pause[0].viewToken, harness.calls.activate[0].viewToken);
  assert.equal(harness.events.some((event) => event.type === "activated"), false);
  pause.resolve({ ok: true, value: { status: "PAUSED", server_heartbeat_sequence: null, active_milliseconds: 100 } });
  await waitFor(() => harness.state.phase === "paused");
  assert.equal(harness.calls.activate.length, 1);
});

test("successful pause confirms the matching token and persists returned time", async () => {
  const harness = createHarness({
    pause: async (input) => {
      harness.calls.pause.push(input);
      return { ok: true, value: { status: "PAUSED", server_heartbeat_sequence: null, active_milliseconds: 1_500 } };
    },
  });
  harness.controller.attach(true);
  await waitFor(() => harness.state.phase === "running");
  harness.controller.setVisible(false);
  await waitFor(() => harness.state.phase === "paused");
  assert.equal(harness.state.persistedMilliseconds, 1_500);
  assert.equal(harness.state.pendingPauseToken, null);
  assert.ok(harness.events.some((event) => event.type === "pause-confirmed" && event.token === "view-1"));
  harness.controller.heartbeat();
  assert.equal(harness.calls.heartbeat.length, 0);
});

test("rejected pause reconciles the stale token without retrying or automatically taking ownership", async () => {
  const pause = deferred();
  const harness = createHarness({
    pause: (input) => {
      harness.calls.pause.push(input);
      return pause.promise;
    },
  });
  harness.controller.attach(true);
  await waitFor(() => harness.state.phase === "running");
  harness.controller.setVisible(false);
  await waitFor(() => harness.calls.pause.length === 1);
  harness.controller.setVisible(true);
  pause.resolve({ ok: true, value: { status: "TOKEN_MISMATCH", server_heartbeat_sequence: null, active_milliseconds: null } });
  await waitFor(() => harness.state.phase === "paused" && harness.state.error !== null);
  assert.equal(harness.state.pendingPauseToken, null);
  assert.equal(harness.state.viewToken, null);
  assert.ok(harness.events.some((event) => event.type === "pause-reconciled" && event.token === "view-1"));
  assert.equal(harness.events.some((event) => event.type === "pause-confirmed"), false);
  harness.controller.heartbeat();
  harness.controller.setVisible(false);
  harness.controller.setVisible(true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(harness.calls.pause.length, 1);
  assert.equal(harness.calls.activate.length, 1);
  assert.equal(harness.calls.heartbeat.length, 0);
  harness.controller.retryActivation();
  await waitFor(() => harness.state.phase === "running" && harness.state.viewToken === "view-2");
});

test("a stale reconciliation event cannot clear a newer running token", () => {
  let state = createPracticeTimerState(0);
  state = practiceTimerReducer(state, {
    type: "activated", token: "view-2", milliseconds: 500, now: 1_000,
  });
  const reconciled = practiceTimerReducer(state, { type: "pause-reconciled", token: "view-1", status: "TOKEN_MISMATCH" });
  assert.equal(reconciled, state);
  assert.equal(reconciled.viewToken, "view-2");
});

test("stale pause retains the token and retries with the server sequence only on request", async () => {
  const harness = createHarness({
    pause: async (input) => {
      harness.calls.pause.push(input);
      return harness.calls.pause.length === 1
        ? { ok: true, value: { status: "STALE_SEQUENCE", active_milliseconds: null, server_heartbeat_sequence: 8 } }
        : { ok: true, value: { status: "PAUSED", active_milliseconds: 1_200, server_heartbeat_sequence: null } };
    },
  });
  harness.controller.attach(true);
  await waitFor(() => harness.state.phase === "running");
  harness.controller.setVisible(false);
  await waitFor(() => harness.state.phase === "pause-error");
  assert.equal(harness.state.pendingPauseToken, "view-1");
  assert.equal(harness.controller.pauseNeedsManualRetry, true);
  harness.controller.setVisible(true);
  harness.controller.heartbeat();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(harness.calls.pause.length, 1);
  assert.equal(harness.calls.activate.length, 1);
  assert.equal(harness.calls.heartbeat.length, 0);
  harness.controller.retryPause();
  await waitFor(() => harness.state.phase === "paused");
  assert.equal(harness.calls.pause[1].viewToken, "view-1");
  assert.equal(harness.calls.pause[1].sequence, 9);
  assert.equal(harness.state.persistedMilliseconds, 1_200);
  assert.equal(harness.controller.pauseNeedsManualRetry, false);
  assert.equal(harness.controller.pauseSequenceExhausted, false);
  assert.equal(harness.controller.pauseRetryBlocked, false);
  assert.match(harness.state.error, /Retry the timer/);
  harness.controller.setVisible(false);
  harness.controller.setVisible(true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(harness.calls.pause.length, 2);
  assert.equal(harness.calls.activate.length, 1);
  harness.controller.retryActivation();
  await waitFor(() => harness.state.phase === "running" && harness.state.viewToken === "view-2");
});

for (const outcome of ["TOKEN_MISMATCH", "SESSION_INACTIVE", "NO_ACTIVE_QUESTION", "FAILED"]) {
  test(`manual pause state is not cleared by ${outcome}`, async () => {
    const retry = deferred();
    const harness = createHarness({
      pause: async (input) => {
        harness.calls.pause.push(input);
        if (harness.calls.pause.length === 1) {
          return { ok: true, value: { status: "STALE_SEQUENCE", active_milliseconds: null, server_heartbeat_sequence: 8 } };
        }
        return retry.promise;
      },
    });
    harness.controller.attach(true);
    await waitFor(() => harness.state.phase === "running");
    harness.controller.setVisible(false);
    await waitFor(() => harness.state.phase === "pause-error");
    harness.controller.retryPause();
    await waitFor(() => harness.calls.pause.length === 2);
    assert.equal(harness.controller.pauseNeedsManualRetry, true);
    retry.resolve(outcome === "FAILED"
      ? { ok: false, message: "pause failed" }
      : { ok: true, value: { status: outcome, active_milliseconds: null, server_heartbeat_sequence: null } });
    await waitFor(() => outcome === "FAILED"
      ? harness.state.error === "pause failed"
      : harness.state.pendingPauseToken === null);
    assert.equal(harness.controller.pauseNeedsManualRetry, true);
    if (outcome === "FAILED") assert.equal(harness.controller.pauseRetryBlocked, true);
  });
}

test("repeated stale responses require separate retries without an automatic loop", async () => {
  const harness = createHarness({
    pause: async (input) => {
      harness.calls.pause.push(input);
      return {
        ok: true,
        value: { status: "STALE_SEQUENCE", active_milliseconds: null, server_heartbeat_sequence: harness.calls.pause.length * 10 },
      };
    },
  });
  harness.controller.attach(true);
  await waitFor(() => harness.state.phase === "running");
  harness.controller.setVisible(false);
  await waitFor(() => harness.state.phase === "pause-error");
  harness.controller.retryPause();
  await waitFor(() => harness.calls.pause.length === 2);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(harness.calls.pause[1].sequence, 11);
  assert.equal(harness.calls.pause.length, 2);
  assert.equal(harness.state.pendingPauseToken, "view-1");
});

for (const status of ["SESSION_INACTIVE", "NO_ACTIVE_QUESTION"]) {
  test(`pause ${status} is reconciled without automatic activation`, async () => {
    const harness = createHarness({
      pause: async (input) => {
        harness.calls.pause.push(input);
        return { ok: true, value: { status, active_milliseconds: null, server_heartbeat_sequence: null } };
      },
    });
    harness.controller.attach(true);
    await waitFor(() => harness.state.phase === "running");
    harness.controller.setVisible(false);
    await waitFor(() => harness.state.phase === (status === "SESSION_INACTIVE" ? "session-inactive" : "paused"));
    harness.controller.setVisible(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(harness.calls.activate.length, 1);
    assert.equal(harness.state.pendingPauseToken, null);
    if (status === "SESSION_INACTIVE") {
      harness.controller.retryActivation();
      await new Promise((resolve) => setTimeout(resolve, 20));
      assert.equal(harness.calls.activate.length, 1);
    }
  });
}

test("exhausted server sequence does not retry or overflow", async () => {
  const harness = createHarness({
    pause: async (input) => {
      harness.calls.pause.push(input);
      return { ok: true, value: { status: "STALE_SEQUENCE", active_milliseconds: null, server_heartbeat_sequence: Number.MAX_SAFE_INTEGER } };
    },
  });
  harness.controller.attach(true);
  await waitFor(() => harness.state.phase === "running");
  harness.controller.setVisible(false);
  await waitFor(() => harness.state.phase === "pause-exhausted");
  harness.controller.retryPause();
  harness.controller.setVisible(true);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(harness.calls.pause.length, 1);
  assert.equal(harness.calls.activate.length, 1);
});

test("pause sends the last safe sequence and never retries beyond it", async () => {
  const harness = createHarness({
    pause: async (input) => {
      harness.calls.pause.push(input);
      return { ok: false, message: "pause response unavailable" };
    },
  });
  harness.controller.attach(true);
  await waitFor(() => harness.state.phase === "running");
  harness.controller.heartbeatSequence = Number.MAX_SAFE_INTEGER - 1;
  harness.controller.setVisible(false);
  await waitFor(() => harness.state.phase === "pause-error");
  assert.equal(harness.calls.pause[0].sequence, Number.MAX_SAFE_INTEGER);

  harness.controller.retryPause();
  await waitFor(() => harness.state.phase === "pause-exhausted");
  assert.match(harness.state.error, /synchronization failed.*sequence exhausted/i);
  assert.equal(harness.state.pendingPauseToken, "view-1");
  harness.controller.setVisible(true);
  harness.controller.retryPause();
  harness.controller.retryActivation();
  harness.controller.heartbeat();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(harness.calls.pause.length, 1);
  assert.equal(harness.calls.activate.length, 1);
  assert.equal(harness.calls.heartbeat.length, 0);
  assert.equal(harness.controller.heartbeatSequence, Number.MAX_SAFE_INTEGER);
  harness.controller.endSession();
  await waitFor(() => harness.state.phase === "ended");
});

test("heartbeat sends the last safe sequence then stops the timer without an unsafe request", async () => {
  const harness = createHarness();
  harness.controller.attach(true);
  await waitFor(() => harness.state.phase === "running");
  harness.controller.heartbeatSequence = Number.MAX_SAFE_INTEGER - 1;
  harness.controller.heartbeat();
  await waitFor(() => harness.events.some((event) => event.type === "heartbeat"));
  assert.equal(harness.calls.heartbeat[0].sequence, Number.MAX_SAFE_INTEGER);

  harness.controller.heartbeat();
  await waitFor(() => harness.state.phase === "pause-exhausted");
  assert.match(harness.state.error, /synchronization failed.*sequence exhausted/i);
  assert.equal(harness.state.pendingPauseToken, "view-1");
  assert.equal(harness.state.lastTick, null);
  harness.controller.heartbeat();
  harness.controller.setVisible(false);
  harness.controller.setVisible(true);
  harness.controller.retryPause();
  harness.controller.retryActivation();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(harness.calls.heartbeat.length, 1);
  assert.equal(harness.calls.pause.length, 0);
  assert.equal(harness.calls.activate.length, 1);
  assert.equal(harness.controller.heartbeatSequence, Number.MAX_SAFE_INTEGER);
  harness.controller.endSession();
  await waitFor(() => harness.state.phase === "ended");
});

test("completion racing with a stale pause takes priority over reconciliation", async () => {
  const pause = deferred();
  const completion = deferred();
  const harness = createHarness({
    pause: (input) => { harness.calls.pause.push(input); return pause.promise; },
    complete: (input) => { harness.calls.complete.push(input); return completion.promise; },
  });
  harness.controller.attach(true);
  await waitFor(() => harness.state.phase === "running");
  harness.controller.setVisible(false);
  await waitFor(() => harness.calls.pause.length === 1);
  harness.controller.endSession();
  pause.resolve({ ok: true, value: { status: "STALE_SEQUENCE", active_milliseconds: null, server_heartbeat_sequence: 8 } });
  await waitFor(() => harness.calls.complete.length === 1);
  assert.equal(harness.state.phase, "ending");
  assert.equal(harness.calls.pause.length, 1);
  completion.resolve({ ok: true, value: { active_milliseconds: 500 } });
  await waitFor(() => harness.state.phase === "ended");
});

test("pause failure is retried on visibility restoration before a new activation", async () => {
  let pauseCalls = 0;
  const secondPause = deferred();
  const harness = createHarness({
    pause: async (input) => {
      harness.calls.pause.push(input);
      pauseCalls += 1;
      if (pauseCalls === 1) return { ok: false, message: "pause response unavailable" };
      return secondPause.promise;
    },
  });

  harness.controller.attach(true);
  await waitFor(() => harness.state.phase === "running");
  harness.controller.setVisible(false);
  await waitFor(() => harness.state.phase === "pause-error");
  assert.equal(harness.state.pendingPauseToken, "view-1");

  harness.controller.setVisible(true);
  await waitFor(() => harness.calls.pause.length === 2);
  assert.equal(harness.calls.pause[1].viewToken, "view-1");
  assert.equal(harness.calls.pause[1].sequence, 2);
  secondPause.resolve({ ok: true, value: { status: "PAUSED", server_heartbeat_sequence: null, active_milliseconds: 100 } });
  await waitFor(() => harness.state.phase === "running" && harness.state.viewToken === "view-2");
  assert.notEqual(harness.state.viewToken, "view-1");
});

test("visibility restoration during a pending pause retries if that pause fails", async () => {
  const firstPause = deferred();
  const retryPause = deferred();
  const harness = createHarness({
    pause: (input) => {
      harness.calls.pause.push(input);
      return harness.calls.pause.length === 1 ? firstPause.promise : retryPause.promise;
    },
  });

  harness.controller.attach(true);
  await waitFor(() => harness.state.phase === "running");
  harness.controller.setVisible(false);
  await waitFor(() => harness.calls.pause.length === 1);
  harness.controller.setVisible(true);
  firstPause.resolve({ ok: false, message: "pause response unavailable" });
  await waitFor(() => harness.calls.pause.length === 2);
  assert.equal(harness.calls.pause[1].viewToken, "view-1");
  assert.equal(harness.calls.pause[1].sequence, 2);

  retryPause.resolve({ ok: true, value: { status: "PAUSED", server_heartbeat_sequence: null, active_milliseconds: 100 } });
  await waitFor(() => harness.state.phase === "running" && harness.state.viewToken === "view-2");
});

test("activation response made stale by hide and show is paused before reactivation", async () => {
  const firstActivation = deferred();
  const firstPause = deferred();
  const secondActivation = deferred();
  const harness = createHarness({
    activate: (input) => {
      harness.calls.activate.push(input);
      return harness.calls.activate.length === 1 ? firstActivation.promise : secondActivation.promise;
    },
    pause: (input) => {
      harness.calls.pause.push(input);
      return firstPause.promise;
    },
  });

  harness.controller.attach(true);
  harness.controller.setVisible(false);
  harness.controller.setVisible(true);
  firstActivation.resolve({ ok: true, value: 0 });
  await waitFor(() => harness.calls.pause.length === 1);
  assert.equal(harness.calls.activate.length, 1);
  assert.equal(harness.events.some((event) =>
    event.type === "activated" && event.token === "view-1"), false);

  firstPause.resolve({ ok: true, value: { status: "PAUSED", server_heartbeat_sequence: null, active_milliseconds: 0 } });
  await waitFor(() => harness.calls.activate.length === 2);
  secondActivation.resolve({ ok: true, value: 0 });
  await waitFor(() => harness.state.phase === "running" && harness.state.viewToken === "view-2");
});

test("late heartbeat response after pause cannot restore the hidden timer", async () => {
  const heartbeat = deferred();
  const pause = deferred();
  const harness = createHarness({
    heartbeat: (input) => {
      harness.calls.heartbeat.push(input);
      return heartbeat.promise;
    },
    pause: (input) => {
      harness.calls.pause.push(input);
      return pause.promise;
    },
  });

  harness.controller.attach(true);
  await waitFor(() => harness.state.phase === "running");
  harness.controller.heartbeat();
  await waitFor(() => harness.calls.heartbeat.length === 1);
  harness.controller.setVisible(false);
  heartbeat.resolve({ ok: true, value: { accepted: true, active_milliseconds: 2_000 } });
  await waitFor(() => harness.calls.pause.length === 1);
  assert.equal(harness.calls.heartbeat[0].sequence, 1);
  assert.equal(harness.calls.pause[0].sequence, 2);
  assert.equal(harness.events.some((event) => event.type === "heartbeat"), false);

  pause.resolve({ ok: true, value: { status: "PAUSED", server_heartbeat_sequence: null, active_milliseconds: 2_000 } });
  await waitFor(() => harness.state.phase === "paused");
});

test("heartbeat response after completion begins cannot undo completion", async () => {
  const heartbeat = deferred();
  const completion = deferred();
  const harness = createHarness({
    heartbeat: (input) => {
      harness.calls.heartbeat.push(input);
      return heartbeat.promise;
    },
    complete: (input) => {
      harness.calls.complete.push(input);
      return completion.promise;
    },
  });

  harness.controller.attach(true);
  await waitFor(() => harness.state.phase === "running");
  harness.controller.heartbeat();
  await waitFor(() => harness.calls.heartbeat.length === 1);
  harness.controller.endSession();
  heartbeat.resolve({ ok: true, value: { accepted: true, active_milliseconds: 900 } });
  await waitFor(() => harness.calls.complete.length === 1);
  assert.equal(harness.events.some((event) => event.type === "heartbeat"), false);

  completion.resolve({ ok: true, value: { active_milliseconds: 900 } });
  await waitFor(() => harness.state.phase === "ended");
  harness.controller.setVisible(false);
  harness.controller.setVisible(true);
  assert.equal(harness.calls.activate.length, 1);
});

test("completion requested during activation runs after it and blocks timer activation", async () => {
  const activation = deferred();
  const completion = deferred();
  const harness = createHarness({
    activate: (input) => {
      harness.calls.activate.push(input);
      return activation.promise;
    },
    complete: (input) => {
      harness.calls.complete.push(input);
      return completion.promise;
    },
  });

  harness.controller.attach(true);
  harness.controller.endSession();
  activation.resolve({ ok: true, value: 250 });
  await waitFor(() => harness.calls.complete.length === 1);
  assert.equal(harness.events.some((event) => event.type === "activated"), false);
  assert.equal(harness.calls.activate.length, 1);

  completion.resolve({ ok: true, value: { active_milliseconds: 250 } });
  await waitFor(() => harness.state.phase === "ended");
  assert.equal(harness.calls.activate.length, 1);
});

test("visibility changes during completion do not activate or pause the session", async () => {
  const completion = deferred();
  const harness = createHarness({
    complete: (input) => {
      harness.calls.complete.push(input);
      return completion.promise;
    },
  });

  harness.controller.attach(true);
  await waitFor(() => harness.state.phase === "running");
  harness.controller.endSession();
  await waitFor(() => harness.calls.complete.length === 1);
  harness.controller.setVisible(false);
  harness.controller.setVisible(true);
  harness.controller.setVisible(false);
  harness.controller.setVisible(true);
  assert.equal(harness.calls.activate.length, 1);
  assert.equal(harness.calls.pause.length, 0);

  completion.resolve({ ok: true, value: { active_milliseconds: 500 } });
  await waitFor(() => harness.state.phase === "ended");
  assert.equal(harness.calls.activate.length, 1);
});

test("Strict Mode setup and cleanup serialize activation and pause", async () => {
  const firstActivation = deferred();
  const firstPause = deferred();
  let concurrentActivations = 0;
  let maxConcurrentActivations = 0;
  const harness = createHarness({
    activate: async (input) => {
      harness.calls.activate.push(input);
      concurrentActivations += 1;
      maxConcurrentActivations = Math.max(maxConcurrentActivations, concurrentActivations);
      const result = harness.calls.activate.length === 1
        ? await firstActivation.promise
        : { ok: true, value: 0 };
      concurrentActivations -= 1;
      return result;
    },
    pause: (input) => {
      harness.calls.pause.push(input);
      return firstPause.promise;
    },
  });

  harness.controller.attach(true);
  harness.controller.detach();
  harness.controller.attach(true);
  firstActivation.resolve({ ok: true, value: 0 });
  await waitFor(() => harness.calls.pause.length === 1);
  firstPause.resolve({ ok: true, value: { status: "PAUSED", server_heartbeat_sequence: null, active_milliseconds: 0 } });
  await waitFor(() => harness.state.phase === "running" && harness.state.viewToken === "view-2");
  assert.equal(maxConcurrentActivations, 1);
  assert.equal(harness.calls.activate.length, 2);
});

test("unmount during activation pauses the resulting server view without updating UI", async () => {
  const activation = deferred();
  const pause = deferred();
  let pauseFinished = false;
  const harness = createHarness({
    activate: (input) => {
      harness.calls.activate.push(input);
      return activation.promise;
    },
    pause: (input) => {
      harness.calls.pause.push(input);
      return pause.promise.then((result) => {
        pauseFinished = true;
        return result;
      });
    },
  });

  harness.controller.attach(true);
  harness.controller.detach();
  const eventCountAtUnmount = harness.events.length;
  activation.resolve({ ok: true, value: 0 });
  await waitFor(() => harness.calls.pause.length === 1);
  assert.equal(harness.events.length, eventCountAtUnmount);
  pause.resolve({ ok: true, value: { status: "PAUSED", server_heartbeat_sequence: null, active_milliseconds: 0 } });
  await waitFor(() => pauseFinished);
  assert.equal(harness.events.some((event) => event.type === "activated"), false);
});

test("repeated page lifecycle events do not duplicate activation or pause RPCs", async () => {
  const firstPause = deferred();
  const harness = createHarness({
    pause: (input) => {
      harness.calls.pause.push(input);
      return firstPause.promise;
    },
  });

  harness.controller.attach(true);
  await waitFor(() => harness.state.phase === "running");
  harness.controller.attach(true);
  harness.controller.setVisible(true);
  harness.controller.setVisible(true);
  assert.equal(harness.calls.activate.length, 1);

  harness.controller.setVisible(false);
  harness.controller.setVisible(false);
  await waitFor(() => harness.calls.pause.length === 1);
  assert.equal(harness.calls.pause.length, 1);
  firstPause.resolve({ ok: true, value: { status: "PAUSED", server_heartbeat_sequence: null, active_milliseconds: 0 } });
  await waitFor(() => harness.state.phase === "paused");

  harness.controller.setVisible(true);
  harness.controller.setVisible(true);
  await waitFor(() => harness.state.phase === "running" && harness.state.viewToken === "view-2");
  assert.equal(harness.calls.activate.length, 2);
});

test("failed completion leaves an explicit retry path and never resumes automatically", async () => {
  let completionCalls = 0;
  const harness = createHarness({
    complete: async (input) => {
      harness.calls.complete.push(input);
      completionCalls += 1;
      return completionCalls === 1
        ? { ok: false, message: "completion response unavailable" }
        : { ok: true, value: { active_milliseconds: 300 } };
    },
  });

  harness.controller.attach(true);
  await waitFor(() => harness.state.phase === "running");
  harness.controller.endSession();
  await waitFor(() => harness.state.phase === "completion-error");
  harness.controller.setVisible(false);
  harness.controller.setVisible(true);
  assert.equal(harness.calls.activate.length, 1);
  harness.controller.endSession();
  await waitFor(() => harness.state.phase === "ended");
  assert.equal(harness.calls.complete.length, 2);
  assert.equal(harness.calls.activate.length, 1);
});
