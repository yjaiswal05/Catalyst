import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "../practice/attempt" || specifier === "../practice/question") {
      return nextResolve(`${specifier}.ts`, context);
    }
    if (specifier === "./question" && context.parentURL?.endsWith("/practice/attempt.ts")) {
      return nextResolve("./question.ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const { parseQuestion, parseQuestionSet } = await import("../src/lib/admin/editor-validation.ts");

const sectionId = "11111111-1111-4111-8111-111111111111";
const topicId = "22222222-2222-4222-8222-222222222222";

function form(fields) {
  const result = new FormData();
  for (const [key, value] of Object.entries(fields)) result.set(key, value);
  return result;
}

function commonFields(overrides = {}) {
  return {
    section_id: sectionId,
    topic_id: topicId,
    title: "Question title",
    question_text: "First paragraph.\n\nSecond paragraph with x^2.",
    question_type: "MCQ",
    difficulty: "MEDIUM",
    correct_index: "2",
    ...Object.fromEntries(Array.from({ length: 4 }, (_, index) => [
      `option_label_${index}`,
      String.fromCharCode(65 + index),
    ])),
    ...Object.fromEntries(Array.from({ length: 4 }, (_, index) => [
      `option_text_${index}`,
      `Option ${index + 1}`,
    ])),
    ...overrides,
  };
}

test("parses a four-option MCQ and structured solution steps", () => {
  const parsed = parseQuestion(form({
    ...commonFields(),
    explanation: "Because the values are equal.",
    solution_steps: '[{"step":"Compare the values"}]',
  }));

  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.data.options, [
    { id: null, label: "A", text: "Option 1" },
    { id: null, label: "B", text: "Option 2" },
    { id: null, label: "C", text: "Option 3" },
    { id: null, label: "D", text: "Option 4" },
  ]);
  assert.equal(parsed.data.correct_index, 2);
  assert.deepEqual(parsed.data.solution_steps, [{ step: "Compare the values" }]);
  assert.match(parsed.data.question_text, /\n\n/);
});

test("parses valid exact-numeric TITA answers", () => {
  const parsed = parseQuestion(form(commonFields({
    question_type: "TITA",
    correct_answer: "-2.50",
    correct_index: "",
  })));

  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.correct_answer, "-2.50");
  assert.equal("options" in parsed.data, false);
});

test("rejects MCQs without exactly one selected correct option", () => {
  const parsed = parseQuestion(form(commonFields({ correct_index: "" })));

  assert.equal(parsed.ok, false);
  assert.match(parsed.message, /four uniquely labelled options/i);
});

test("rejects malformed or non-numeric TITA answers", () => {
  for (const answer of ["", "1e3", "1,000", "NaN", "1".repeat(129)]) {
    const parsed = parseQuestion(form(commonFields({
      question_type: "TITA",
      correct_answer: answer,
      correct_index: "",
    })));

    assert.equal(parsed.ok, false, `accepted invalid answer: ${answer}`);
    assert.match(parsed.message, /numeric TITA answer/i);
  }
});

test("rejects invalid solution-step and dataset JSON", () => {
  const question = parseQuestion(form(commonFields({ solution_steps: "not JSON" })));
  assert.equal(question.ok, false);
  assert.match(question.message, /JSON object or array/i);

  const set = parseQuestionSet(form({
    section_id: sectionId,
    title: "Dataset set",
    difficulty: "EASY",
    dataset: '{"columns":["A"],"rows":[[1]]}',
  }));
  assert.equal(set.ok, true);
  assert.deepEqual(set.data.dataset, { columns: ["A"], rows: [[1]] });

  const invalidSet = parseQuestionSet(form({
    section_id: sectionId,
    title: "Dataset set",
    difficulty: "EASY",
    dataset: '"not a container"',
  }));
  assert.equal(invalidSet.ok, false);
});

test("rejects unsupported or malformed dataset tables", () => {
  for (const dataset of [
    '[["A"],[1]]',
    '{"columns":["A"," A "],"rows":[]}',
    '{"columns":["A","B"],"rows":[[1]]}',
    '{"columns":[" "],"rows":[]}',
    '{"columns":["A"],"rows":[[{"nested":true}]]}',
  ]) {
    const parsed = parseQuestionSet(form({
      section_id: sectionId,
      title: "Dataset set",
      difficulty: "EASY",
      dataset,
    }));

    assert.equal(parsed.ok, false, `accepted invalid dataset: ${dataset}`);
  }
});
