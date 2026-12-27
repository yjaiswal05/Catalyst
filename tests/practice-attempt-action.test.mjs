import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/supabase/verified-user") {
      return {
        url: "data:text/javascript,export%20async%20function%20getVerifiedUser()%7Breturn%20globalThis.__attemptUser()%7D",
        shortCircuit: true,
      };
    }
    if (specifier === "@/lib/practice/attempt") {
      return {
        url: new URL("../src/lib/practice/attempt.ts", import.meta.url).href,
        shortCircuit: true,
      };
    }
    if (specifier === "./question") {
      return {
        url: new URL("../src/lib/practice/question.ts", import.meta.url).href,
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});

const { submitAnswer } = await import("../src/app/practice/actions.ts");
const input = {
  questionId: "11111111-1111-4111-8111-111111111111",
  requestId: "22222222-2222-4222-8222-222222222222",
  selectedOptionId: null,
  submittedAnswer: "10",
};

function userWithRpcResponse(response) {
  return {
    supabase: {
      rpc: () => ({
        single: () => ({
          overrideTypes: async () => response,
        }),
      }),
    },
  };
}

test("attempt action returns a safe retry message for database rate limiting", async () => {
  globalThis.__attemptUser = async () => userWithRpcResponse({
    data: null,
    error: { code: "P0001" },
  });
  const originalError = console.error;
  console.error = () => {};
  try {
    assert.deepEqual(await submitAnswer(input), {
      ok: false,
      message: "You've submitted answers too quickly. Please wait a moment before trying again.",
    });
  } finally {
    console.error = originalError;
  }
});

test("attempt action preserves the safe successful result shape", async () => {
  const result = {
    attempt_id: "33333333-3333-4333-8333-333333333333",
    question_id: input.questionId,
    is_correct: true,
    submitted_at: "2026-01-01T00:00:00Z",
    selected_option_label: null,
    selected_option_text: null,
    submitted_answer: "10",
    explanation: "Correct.",
    solution_steps: null,
  };
  globalThis.__attemptUser = async () => userWithRpcResponse({ data: result, error: null });
  assert.deepEqual(await submitAnswer(input), { ok: true, result });
});
