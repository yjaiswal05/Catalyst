export type QuestionLifecycleAction = "publish" | "archive" | "restore";
export type QuestionStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export type QuestionLifecycleResult = {
  status: QuestionStatus;
  errors: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseQuestionLifecycleResult(value: unknown): QuestionLifecycleResult | null {
  if (!isRecord(value) || (value.status !== "DRAFT" && value.status !== "PUBLISHED" && value.status !== "ARCHIVED") ||
      !Array.isArray(value.errors) || !value.errors.every((error) => typeof error === "string")) {
    return null;
  }
  return {
    status: value.status,
    errors: value.errors,
  };
}
