import type { PracticeTimerEvent } from "./timer-state";

type ActionResult<T> = { ok: true; value: T } | { ok: false; message: string };

export type PauseResult =
  | { status: "PAUSED"; active_milliseconds: number; server_heartbeat_sequence: null }
  | { status: "STALE_SEQUENCE"; active_milliseconds: null; server_heartbeat_sequence: number }
  | {
      status: "TOKEN_MISMATCH" | "SESSION_INACTIVE" | "NO_ACTIVE_QUESTION";
      active_milliseconds: null;
      server_heartbeat_sequence: null;
    };
type HeartbeatResult = { accepted: boolean; active_milliseconds: number };
type CompletionResult = { active_milliseconds: number };

export interface PracticeTimerActions {
  activate(input: {
    sessionId: string;
    questionId: string;
    viewToken: string;
  }): Promise<ActionResult<number>>;
  pause(input: {
    sessionId: string;
    viewToken: string;
    sequence: number;
  }): Promise<ActionResult<PauseResult>>;
  heartbeat(input: {
    sessionId: string;
    viewToken: string;
    sequence: number;
  }): Promise<ActionResult<HeartbeatResult>>;
  complete(input: { sessionId: string }): Promise<ActionResult<CompletionResult>>;
}

interface PracticeTimerControllerOptions {
  sessionId: string;
  questionId: string;
  actions: PracticeTimerActions;
  createViewToken: () => string;
  now: () => number;
  onEvent: (event: PracticeTimerEvent) => void;
}

export class PracticeTimerController {
  private readonly options: PracticeTimerControllerOptions;
  private attached = false;
  private visible = false;
  private lifecycleVersion = 0;
  private activeToken: string | null = null;
  private activeTokenConfirmed = false;
  private pauseToken: string | null = null;
  private heartbeatSequence = 0;
  private heartbeatQueued = false;
  private heartbeatInFlight = false;
  private activationBlocked = false;
  private pauseRetryBlocked = false;
  private pauseRetryBudget = 0;
  private pauseNeedsManualRetry = false;
  private pauseSequenceExhausted = false;
  private sessionInactive = false;
  private completionLocked = false;
  private completionPending = false;
  private completed = false;
  private draining = false;

  constructor(options: PracticeTimerControllerOptions) {
    this.options = options;
  }

  attach(visible: boolean) {
    if (!this.attached) {
      this.attached = true;
      this.lifecycleVersion += 1;
    }
    this.setVisible(visible);
  }

  detach() {
    if (!this.attached) return;
    this.attached = false;
    this.lifecycleVersion += 1;
    this.visible = false;
    this.requestPauseForCurrentToken();
    this.schedule();
  }

  setVisible(visible: boolean) {
    const changed = this.visible !== visible;
    if (changed) {
      this.visible = visible;
      this.lifecycleVersion += 1;
    }

    if (changed && visible && this.pauseToken && !this.pauseNeedsManualRetry) {
      this.pauseRetryBlocked = false;
      this.pauseRetryBudget = 1;
      this.activationBlocked = false;
    } else if (!visible) {
      this.requestPauseForCurrentToken();
    }
    this.schedule();
  }

  heartbeat() {
    if (!this.canHeartbeat() || this.heartbeatQueued || this.heartbeatInFlight) return;
    this.heartbeatQueued = true;
    this.schedule();
  }

  retryActivation() {
    if (this.completionLocked || this.completed || this.sessionInactive ||
      this.pauseToken || !this.isDesiredVisible()) return;
    this.pauseNeedsManualRetry = false;
    this.activationBlocked = false;
    if (this.activeToken && !this.activeTokenConfirmed) {
      this.requestPause(this.activeToken);
    }
    if (this.pauseToken) this.pauseRetryBlocked = false;
    this.schedule();
  }

  retryPause() {
    if (!this.pauseToken || this.completionLocked || this.completed || this.pauseSequenceExhausted) return;
    this.pauseRetryBlocked = false;
    this.pauseRetryBudget = 0;
    if (this.isDesiredVisible() && !this.pauseNeedsManualRetry) this.activationBlocked = false;
    this.schedule();
  }

  endSession() {
    if (this.completed || this.completionPending) return;
    this.completionLocked = true;
    this.completionPending = true;
    this.lifecycleVersion += 1;
    this.emit({ type: "end" });
    this.schedule();
  }

  private isDesiredVisible() {
    return this.attached && this.visible && !this.completionLocked && !this.completed;
  }

  private canHeartbeat() {
    return this.isDesiredVisible() &&
      this.activeToken !== null &&
      this.activeTokenConfirmed &&
      this.pauseToken === null &&
      !this.activationBlocked;
  }

  private requestPauseForCurrentToken() {
    if (this.activeToken) this.requestPause(this.activeToken);
  }

  private requestPause(token: string) {
    if (this.pauseToken === token) return;
    this.pauseToken = token;
    this.pauseRetryBlocked = false;
    this.emit({ type: "pause-requested", token });
  }

  private exhaustSequence(token: string) {
    this.pauseNeedsManualRetry = true;
    this.pauseSequenceExhausted = true;
    this.pauseRetryBlocked = true;
    this.activationBlocked = true;
    this.heartbeatQueued = false;
    if (this.activeToken === token) this.activeTokenConfirmed = false;
    if (!this.completionLocked && !this.completed) {
      this.emit({
        type: "pause-error",
        token,
        retryable: false,
        message: "Timer synchronization failed: sequence exhausted. End the session to stop it.",
      });
    }
  }

  private emit(event: PracticeTimerEvent) {
    if (this.attached) this.options.onEvent(event);
  }

  private shouldActivate() {
    return this.isDesiredVisible() &&
      this.activeToken === null &&
      this.pauseToken === null &&
      !this.activationBlocked;
  }

  private hasWork() {
    if (this.completed) return false;
    if (this.completionPending) return true;
    if (this.completionLocked) return false;
    return (this.pauseToken !== null && !this.pauseRetryBlocked) ||
      this.heartbeatQueued ||
      this.shouldActivate();
  }

  private schedule() {
    if (this.draining) return;
    this.draining = true;
    void this.drain().finally(() => {
      this.draining = false;
      if (this.hasWork()) this.schedule();
    });
  }

  private async drain() {
    while (true) {
      if (this.completionPending) {
        await this.complete();
        if (this.completionPending) return;
        continue;
      }
      if (this.completed || this.completionLocked) return;

      if (this.pauseToken && !this.pauseRetryBlocked) {
        const succeeded = await this.pause();
        if (!succeeded) return;
        continue;
      }

      if (this.heartbeatQueued) {
        this.heartbeatQueued = false;
        if (this.canHeartbeat()) await this.sendHeartbeat();
        continue;
      }

      if (this.shouldActivate()) {
        await this.activate();
        continue;
      }
      return;
    }
  }

  private async activate() {
    const token = this.options.createViewToken();
    const requestedAtVersion = this.lifecycleVersion;
    this.heartbeatSequence = 0;
    this.emit({ type: "start" });

    let result: ActionResult<number>;
    try {
      result = await this.options.actions.activate({
        sessionId: this.options.sessionId,
        questionId: this.options.questionId,
        viewToken: token,
      });
    } catch {
      result = { ok: false, message: "Could not start the practice timer. Please retry." };
    }

    this.activeToken = token;
    this.activeTokenConfirmed = result.ok;
    if (this.completionLocked || this.completed) return;

    const stillCurrent = this.isDesiredVisible() &&
      requestedAtVersion === this.lifecycleVersion;
    if (!result.ok && stillCurrent) {
      this.activationBlocked = true;
      this.emit({ type: "activation-error", message: result.message });
      return;
    }

    if (!result.ok || !stillCurrent) {
      this.requestPause(token);
      return;
    }

    this.emit({
      type: "activated",
      token,
      milliseconds: result.value,
      now: this.options.now(),
    });
  }

  private async pause(): Promise<boolean> {
    const token = this.pauseToken;
    if (!token) return true;
    if (this.heartbeatSequence >= Number.MAX_SAFE_INTEGER) {
      this.exhaustSequence(token);
      return false;
    }
    const sequence = ++this.heartbeatSequence;

    let result: ActionResult<PauseResult>;
    try {
      result = await this.options.actions.pause({
        sessionId: this.options.sessionId,
        viewToken: token,
        sequence,
      });
    } catch {
      result = { ok: false, message: "Timer sync failed. Your saved time is safe." };
    }

    if (!result.ok) {
      if (this.pauseRetryBudget > 0 && this.isDesiredVisible()) {
        this.pauseRetryBudget -= 1;
      } else {
        this.pauseRetryBlocked = true;
      }
      this.emit({ type: "pause-error", token, message: result.message });
      return false;
    }

    this.pauseRetryBudget = 0;
    if (this.pauseToken !== token) return true;
    if (result.value.status === "STALE_SEQUENCE") {
      this.heartbeatSequence = Math.max(this.heartbeatSequence, result.value.server_heartbeat_sequence);
      this.pauseNeedsManualRetry = true;
      this.pauseSequenceExhausted = this.heartbeatSequence >= Number.MAX_SAFE_INTEGER;
      this.pauseRetryBlocked = true;
      this.activationBlocked = true;
      if (this.activeToken === token) this.activeTokenConfirmed = false;
      if (!this.completionLocked && !this.completed) {
        this.emit({
          type: "pause-error",
          token,
          retryable: !this.pauseSequenceExhausted,
          message: this.pauseSequenceExhausted
            ? "Cannot retry this timer pause. End the session to stop it."
            : "The timer is still active on the server. Retry pause to stop it.",
        });
      }
      return false;
    }

    this.pauseToken = null;
    if (this.activeToken === token) {
      this.activeToken = null;
      this.activeTokenConfirmed = false;
    }
    const needsManualResume = this.pauseNeedsManualRetry;
    if (result.value.status === "PAUSED") {
      this.pauseNeedsManualRetry = false;
      this.pauseSequenceExhausted = false;
      this.pauseRetryBlocked = false;
    }
    if (result.value.status !== "PAUSED") {
      this.activationBlocked = true;
      this.sessionInactive = result.value.status === "SESSION_INACTIVE";
    }
    if (!this.completionLocked && !this.completed) {
      if (result.value.status === "PAUSED") {
        this.emit({
          type: "pause-confirmed",
          token,
          milliseconds: result.value.active_milliseconds,
          message: needsManualResume ? "Timer paused. Retry the timer when ready." : undefined,
        });
      } else {
        this.emit({ type: "pause-reconciled", token, status: result.value.status });
      }
    }
    return true;
  }

  private async sendHeartbeat() {
    const token = this.activeToken;
    if (!token || !this.canHeartbeat()) return;
    if (this.heartbeatSequence >= Number.MAX_SAFE_INTEGER) {
      this.requestPause(token);
      this.exhaustSequence(token);
      return;
    }
    const sequence = ++this.heartbeatSequence;
    const requestedAtVersion = this.lifecycleVersion;

    let result: ActionResult<HeartbeatResult>;
    this.heartbeatInFlight = true;
    try {
      result = await this.options.actions.heartbeat({
        sessionId: this.options.sessionId,
        viewToken: token,
        sequence,
      });
    } catch {
      result = { ok: false, message: "Timer sync failed. Your saved time is safe; it will retry." };
    } finally {
      this.heartbeatInFlight = false;
    }

    if (this.activeToken !== token) return;
    if (!result.ok) {
      if (
        !this.completionLocked &&
        !this.completed &&
        this.isDesiredVisible() &&
        requestedAtVersion === this.lifecycleVersion
      ) {
        this.emit({ type: "heartbeat-error", token, message: result.message });
      }
      return;
    }

    if (!result.value.accepted) {
      this.activeToken = null;
      this.activeTokenConfirmed = false;
      this.activationBlocked = true;
      if (
        !this.completionLocked &&
        !this.completed &&
        this.isDesiredVisible() &&
        requestedAtVersion === this.lifecycleVersion
      ) {
        this.emit({
          type: "heartbeat",
          token,
          accepted: false,
          milliseconds: result.value.active_milliseconds,
          now: this.options.now(),
          message: "Timer paused because this session is active in another tab.",
        });
      }
      return;
    }

    if (
      !this.completionLocked &&
      !this.completed &&
      this.isDesiredVisible() &&
      requestedAtVersion === this.lifecycleVersion
    ) {
      this.emit({
        type: "heartbeat",
        token,
        accepted: true,
        milliseconds: result.value.active_milliseconds,
        now: this.options.now(),
      });
    }
  }

  private async complete() {
    let result: ActionResult<CompletionResult>;
    try {
      result = await this.options.actions.complete({ sessionId: this.options.sessionId });
    } catch {
      result = { ok: false, message: "Could not end the practice session. Please try again." };
    }

    this.completionPending = false;
    if (!result.ok) {
      this.emit({ type: "completion-error", message: result.message });
      return;
    }

    this.completed = true;
    this.activeToken = null;
    this.activeTokenConfirmed = false;
    this.pauseToken = null;
    this.heartbeatQueued = false;
    this.emit({ type: "ended", milliseconds: result.value.active_milliseconds });
  }
}
