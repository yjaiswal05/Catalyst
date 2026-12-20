import assert from "node:assert/strict";
import test from "node:test";
import { resolveAdminAccess } from "../src/lib/admin/access-policy.ts";

function session(role, claims = { sub: "verified-user" }) {
  const calls = [];
  const user = {
    claims,
    supabase: {
      from(table) {
        calls.push(["from", table]);
        return {
          select(columns) {
            calls.push(["select", columns]);
            return {
              eq(column, value) {
                calls.push(["eq", column, value]);
                return { maybeSingle: async () => ({ data: role === null ? null : { role }, error: null }) };
              },
            };
          },
        };
      },
    },
  };
  return { user, calls };
}

test("unauthenticated requests are denied without reading a profile", async () => {
  assert.deepEqual(await resolveAdminAccess(async () => null), { status: "unauthenticated" });
});

test("profile role, not client metadata, determines access", async () => {
  const student = session("STUDENT", { sub: "student-id", user_metadata: { role: "ADMIN" } });
  assert.deepEqual(await resolveAdminAccess(async () => student.user), { status: "forbidden" });
  assert.deepEqual(student.calls, [["from", "profiles"], ["select", "role"], ["eq", "id", "student-id"]]);
  const admin = session("ADMIN");
  assert.equal((await resolveAdminAccess(async () => admin.user)).status, "admin");
});

test("missing or invalid profiles do not grant access", async () => {
  for (const role of [null, "UNKNOWN"]) {
    const user = session(role).user;
    await assert.rejects(resolveAdminAccess(async () => user), /Unable to verify your access/);
  }
});

test("profile query errors fail closed", async () => {
  const user = session("ADMIN").user;
  user.supabase.from = () => ({ select: () => ({ eq: () => ({
    maybeSingle: async () => ({ data: null, error: { code: "TEST_ERROR" } }),
  }) }) });
  await assert.rejects(resolveAdminAccess(async () => user), /Unable to verify your access/);
});
