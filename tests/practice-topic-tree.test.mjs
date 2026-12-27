import assert from "node:assert/strict";
import test from "node:test";
import { activeTopicTree } from "../src/lib/practice/filters.ts";

test("active topic tree keeps a complete active ancestry", () => {
  const topics = [
    { id: "root", parent_id: null },
    { id: "child", parent_id: "root" },
    { id: "grandchild", parent_id: "child" },
  ];

  assert.deepEqual(activeTopicTree(topics), topics);
});

test("active topic tree excludes descendants with missing ancestors or cycles", () => {
  const topics = [
    { id: "missing-parent-child", parent_id: "inactive-parent" },
    { id: "cycle-a", parent_id: "cycle-b" },
    { id: "cycle-b", parent_id: "cycle-a" },
    { id: "cycle-descendant", parent_id: "cycle-a" },
    { id: "independent-root", parent_id: null },
  ];

  assert.deepEqual(activeTopicTree(topics), [topics[4]]);
});
