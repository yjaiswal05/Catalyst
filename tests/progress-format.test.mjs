import assert from "node:assert/strict";
import test from "node:test";
import { accuracy, topicStrength } from "../src/lib/progress/format.ts";

test("accuracy handles no attempts and rounds evaluated submissions", () => {
  assert.equal(accuracy(0, 0), null);
  assert.equal(accuracy(2, 3), 67);
  assert.equal(accuracy(3, 3), 100);
});

test("topic labels require a minimum of five attempts", () => {
  assert.equal(topicStrength({ attempts: 4, correct: 4, unique_questions: 1 }), "Not enough attempts");
  assert.equal(topicStrength({ attempts: 5, correct: 4, unique_questions: 1 }), "Strong");
  assert.equal(topicStrength({ attempts: 5, correct: 2, unique_questions: 1 }), "Needs practice");
  assert.equal(topicStrength({ attempts: 5, correct: 3, unique_questions: 1 }), "Developing");
});
