import "server-only";

import { requireAdmin } from "./authorization";

export type AdminSection = { id: string; name: string; slug: string; is_active: boolean };
export type AdminTopic = { id: string; name: string; section_id: string; parent_id: string | null; is_active: boolean };
export type AdminSet = { id: string; title: string; section_id: string };

const editorSectionSlugs = new Set(["varc", "dilr", "qa"]);

export function isEditorSection(section: AdminSection) {
  return editorSectionSlugs.has(section.slug);
}

export function failQuery(label: string, error: { code?: string }): never {
  console.error(`Could not load ${label} (${error.code || "unknown"}).`);
  throw new Error(`Could not load ${label}. Please try again.`);
}

export async function getEditorCatalog() {
  const { supabase } = await requireAdmin();
  const [sectionsResult, topicsResult, setsResult] = await Promise.all([
    supabase.from("sections").select("id, name, slug, is_active").order("display_order").order("id").overrideTypes<AdminSection[], { merge: false }>(),
    supabase.from("topics").select("id, name, section_id, parent_id, is_active").order("name").order("id").overrideTypes<AdminTopic[], { merge: false }>(),
    supabase.from("question_sets").select("id, title, section_id").order("title").order("id").overrideTypes<AdminSet[], { merge: false }>(),
  ]);
  if (sectionsResult.error) failQuery("sections", sectionsResult.error);
  if (topicsResult.error) failQuery("topics", topicsResult.error);
  if (setsResult.error) failQuery("question sets", setsResult.error);
  return { supabase, sections: sectionsResult.data, topics: topicsResult.data, sets: setsResult.data };
}

export function topicAvailable(topic: AdminTopic | undefined, topics: AdminTopic[], sections: AdminSection[]) {
  if (!topic || !sections.some((section) => section.id === topic.section_id && section.is_active)) return false;
  const visited = new Set<string>();
  let current: AdminTopic | undefined = topic;
  while (current) {
    if (!current.is_active || visited.has(current.id)) return false;
    visited.add(current.id);
    if (!current.parent_id) return true;
    const parentId: string = current.parent_id;
    current = topics.find((item) => item.id === parentId && item.section_id === topic.section_id);
  }
  return false;
}
