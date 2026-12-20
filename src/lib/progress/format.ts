import type { Counts } from "./data";

export function accuracy(correct: number, attempts: number) {
  return attempts ? Math.round((correct / attempts) * 100) : null;
}

export function topicStrength(item: Counts) {
  if (item.attempts < 5) return "Not enough attempts";
  const ratio = item.correct / item.attempts;
  if (ratio >= 0.7) return "Strong";
  if (ratio < 0.5) return "Needs practice";
  return "Developing";
}
