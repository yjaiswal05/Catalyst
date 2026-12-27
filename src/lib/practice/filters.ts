import type { ExplorerFilters, Topic } from "@/types/practice";

export const PAGE_SIZE = 20;
export const SEARCH_LIMIT = 100;

type TopicNode = Pick<Topic, "id" | "parent_id">;

export function activeTopicTree<T extends TopicNode>(topics: T[]): T[] {
  const byId = new Map(topics.map((topic) => [topic.id, topic]));
  const eligible = new Set<string>();
  const visiting = new Set<string>();

  function hasActiveAncestry(id: string): boolean {
    if (eligible.has(id)) return true;
    if (visiting.has(id)) return false;

    const topic = byId.get(id);
    if (!topic) return false;
    visiting.add(id);
    const active = topic.parent_id === null || hasActiveAncestry(topic.parent_id);
    visiting.delete(id);
    if (active) eligible.add(id);
    return active;
  }

  return topics.filter((topic) => hasActiveAncestry(topic.id));
}

export function topicOptions(topics: Topic[]) {
  const children = new Map<string | null, Topic[]>();
  const ids = new Set(topics.map((topic) => topic.id));
  for (const topic of topics) {
    const parent = topic.parent_id && ids.has(topic.parent_id) ? topic.parent_id : null;
    children.set(parent, [...(children.get(parent) ?? []), topic]);
  }
  const result: { topic: Topic; depth: number }[] = [];
  function visit(parent: string | null, depth: number) {
    for (const topic of children.get(parent) ?? []) {
      result.push({ topic, depth });
      visit(topic.id, depth + 1);
    }
  }
  visit(null, 0);
  return result;
}

export function descendantIds(topics: Topic[], id: string): string[] {
  const result: string[] = [];
  const visited = new Set<string>();
  const pending = [id];
  while (pending.length > 0) {
    const current = pending.pop()!;
    if (visited.has(current)) continue;
    visited.add(current);
    result.push(current);
    for (const topic of topics) {
      if (topic.parent_id === current && !visited.has(topic.id)) pending.push(topic.id);
    }
  }
  return result;
}

export function filterParams(filters: ExplorerFilters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key === "search" ? "q" : key, value);
  }
  return params;
}

export function searchPattern(search: string) {
  const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  return `"${pattern.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function parseCursor(value: string) {
  const [timestamp, id, extra] = value.split("|");
  if (
    extra !== undefined ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(timestamp ?? "") ||
    !Number.isFinite(Date.parse(timestamp)) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id ?? "")
  ) return null;
  return { timestamp, id };
}
