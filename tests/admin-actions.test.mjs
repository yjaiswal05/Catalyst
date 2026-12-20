import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "next/cache") {
      return { url: "data:text/javascript,export%20function%20revalidatePath()%7B%7D", shortCircuit: true };
    }
    if (specifier === "next/navigation") {
      return { url: "data:text/javascript,export%20function%20redirect()%7B%7D", shortCircuit: true };
    }
    if (specifier === "@/lib/admin/authorization") {
      return {
        url: "data:text/javascript,export%20async%20function%20getAdminAccess()%7Breturn%20globalThis.__adminAccess()%7D",
        shortCircuit: true,
      };
    }
    if (specifier === "@/lib/admin/editor-validation") {
      return {
        url: "data:text/javascript,export%20function%20parseQuestion()%7Bthrow%20Error('must not parse unauthorized input')%7D%3Bexport%20function%20parseQuestionSet()%7Bthrow%20Error('must not parse unauthorized input')%7D",
        shortCircuit: true,
      };
    }
    if (specifier === "@/lib/admin/lifecycle-result") {
      return {
        url: "data:text/javascript,export%20function%20parseQuestionLifecycleResult()%7Breturn%20null%7D",
        shortCircuit: true,
      };
    }
    if (specifier === "@/lib/practice/question") {
      return {
        url: "data:text/javascript,export%20const%20UUID_PATTERN%3D%2F%5E%5Ba-f0-9-%5D%2B%24%2Fi",
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});

const { saveQuestion, saveQuestionSet, transitionQuestion } = await import("../src/app/admin/questions/actions.ts");

for (const status of ["unauthenticated", "forbidden"]) {
  test(`question Server Actions reject ${status} callers before processing input`, async () => {
    let rpcCalled = false;
    globalThis.__adminAccess = async () => ({
      status,
      user: { supabase: { rpc: async () => { rpcCalled = true; } } },
    });

    assert.deepEqual(await saveQuestion({}, new FormData()), { error: "Admin authorization required." });
    assert.deepEqual(await saveQuestionSet({}, new FormData()), { error: "Admin authorization required." });
    const lifecycleForm = new FormData();
    lifecycleForm.set("question_id", "11111111-1111-4111-8111-111111111111");
    lifecycleForm.set("action", "publish");
    assert.deepEqual(await transitionQuestion({ error: "", success: "", validationErrors: [] }, lifecycleForm), {
      error: "Admin authorization required.",
      success: "",
      validationErrors: [],
    });
    assert.equal(rpcCalled, false);
  });
}
