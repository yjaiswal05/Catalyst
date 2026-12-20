import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export%20%7B%7D", shortCircuit: true };
    if (specifier === "./authorization" && context.parentURL?.endsWith("/admin/dashboard.ts")) {
      return { url: "data:text/javascript,export%20async%20function%20requireAdmin()%7Breturn%20globalThis.__adminTestGuard()%7D", shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const { getAdminDashboard } = await import("../src/lib/admin/dashboard.ts");

function fakeSupabase(questions, sections) {
  const requests = [];
  return {
    requests,
    from(table) {
      const request = { table, filters: [] };
      requests.push(request);
      return {
        select(columns, options) { request.columns = columns; request.options = options; return this; },
        in(column, values) { request.filters.push([column, values]); return this; },
        eq(column, value) { request.filters.push([column, value]); return this; },
        async overrideTypes() { return { data: sections, error: null }; },
        then(resolve, reject) {
          const matches = questions.filter((question) => request.filters.every(([column, value]) => question[column] === value));
          return Promise.resolve({ count: matches.length, error: null }).then(resolve, reject);
        },
      };
    },
  };
}

test("dashboard performs its own authorization before querying", async () => {
  globalThis.__adminTestGuard = async () => { throw new Error("forbidden"); };
  await assert.rejects(getAdminDashboard(), /forbidden/);
});

test("dashboard requests exact counts by status and section", async () => {
  const supabase = fakeSupabase([
    { status: "PUBLISHED", section_id: "qa" },
    { status: "DRAFT", section_id: "qa" },
    { status: "DRAFT", section_id: "dilr" },
    { status: "ARCHIVED", section_id: "varc" },
  ], [{ id: "varc", slug: "varc" }, { id: "dilr", slug: "dilr" }, { id: "qa", slug: "qa" }]);
  globalThis.__adminTestGuard = async () => ({ supabase });
  assert.deepEqual(await getAdminDashboard(), {
    total: 4, published: 1, draft: 2, archived: 1,
    sections: [{ slug: "varc", count: 1 }, { slug: "dilr", count: 1 }, { slug: "qa", count: 2 }],
  });
  const counts = supabase.requests.filter((request) => request.table === "questions");
  assert.equal(counts.length, 7);
  assert.ok(counts.every((request) => request.columns === "id" && request.options.count === "exact" && request.options.head === true));
});

test("dashboard fails rather than inventing counts for a missing section", async () => {
  const supabase = fakeSupabase([], [{ id: "qa", slug: "qa" }]);
  globalThis.__adminTestGuard = async () => ({ supabase });
  await assert.rejects(getAdminDashboard(), /required question section/);
  assert.equal(supabase.requests.filter((request) => request.table === "questions").length, 0);
});
