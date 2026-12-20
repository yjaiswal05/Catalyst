import { validNumericAnswer } from "../practice/attempt";
import { UUID_PATTERN } from "../practice/question";

type JsonContainer = Record<string, unknown> | unknown[] | null;
type Result = { ok: true; data: Record<string, unknown> } | { ok: false; message: string };

function value(form: FormData, name: string) {
  const entry = form.get(name);
  return typeof entry === "string" ? entry.trim() : "";
}

function jsonContainer(input: string): JsonContainer | undefined {
  if (!input) return null;
  try {
    const parsed: unknown = JSON.parse(input);
    return parsed !== null && typeof parsed === "object" ? parsed as JsonContainer : undefined;
  } catch {
    return undefined;
  }
}

function isScalarCell(value: unknown): value is string | number | boolean | null {
  return value === null || ["string", "number", "boolean"].includes(typeof value);
}

function isValidDataset(dataset: JsonContainer): boolean {
  if (dataset === null) return true;
  if (Array.isArray(dataset)) return false;
  const { columns, rows } = dataset;
  return Array.isArray(columns) && columns.length > 0 &&
    columns.every((column) => typeof column === "string" && column.trim() !== "") &&
    new Set(columns.map((column) => typeof column === "string" ? column.trim() : "")).size === columns.length &&
    Array.isArray(rows) &&
    rows.every((row) => Array.isArray(row) && row.length === columns.length && row.every(isScalarCell));
}

function common(form: FormData) {
  const id = value(form, "id");
  const section = value(form, "section_id");
  const title = value(form, "title");
  const difficulty = value(form, "difficulty");
  if ((id && !UUID_PATTERN.test(id)) || !UUID_PATTERN.test(section) || !title ||
      !["EASY", "MEDIUM", "HARD"].includes(difficulty)) return null;
  return { id: id || null, section_id: section, title, difficulty };
}

export function parseQuestion(form: FormData): Result {
  const base = common(form);
  const topic = value(form, "topic_id");
  const set = value(form, "question_set_id");
  const questionText = value(form, "question_text");
  const kind = value(form, "question_type");
  const solution = jsonContainer(value(form, "solution_steps"));
  if (!base || !UUID_PATTERN.test(topic) || (set && !UUID_PATTERN.test(set)) || !questionText ||
      !["MCQ", "TITA"].includes(kind) || solution === undefined) {
    return { ok: false, message: "Check the required fields and use a JSON object or array for solution steps." };
  }
  const data: Record<string, unknown> = {
    ...base, topic_id: topic, question_set_id: set || null, question_text: questionText,
    question_type: kind, explanation: value(form, "explanation"), solution_steps: solution,
  };
  if (kind === "TITA") {
    const answer = value(form, "correct_answer");
    if (!validNumericAnswer(answer)) return { ok: false, message: "Enter a valid numeric TITA answer, up to 128 characters." };
    data.correct_answer = answer;
  } else {
    const options = Array.from({ length: 4 }, (_, index) => ({
      id: value(form, `option_id_${index}`) || null,
      label: value(form, `option_label_${index}`),
      text: value(form, `option_text_${index}`),
    }));
    const correct = value(form, "correct_index");
    if (!/^[0-3]$/.test(correct) || options.some((option) =>
      !option.label || !option.text || (option.id !== null && !UUID_PATTERN.test(option.id))) ||
      new Set(options.map((option) => option.label)).size !== 4) {
      return { ok: false, message: "Provide four uniquely labelled options and select exactly one correct option." };
    }
    data.options = options;
    data.correct_index = Number(correct);
  }
  return { ok: true, data };
}

export function parseQuestionSet(form: FormData): Result {
  const base = common(form);
  const dataset = jsonContainer(value(form, "dataset"));
  if (!base || dataset === undefined || !isValidDataset(dataset)) {
    return { ok: false, message: "Check the required fields and provide a table dataset with unique, non-empty columns and matching scalar rows." };
  }
  return { ok: true, data: {
    ...base, instructions: value(form, "instructions"), passage_content: value(form, "passage_content"), dataset,
  } };
}
