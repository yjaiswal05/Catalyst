import "server-only";

import { requireAdmin } from "./authorization";

type Section = { id: string; slug: string };
type SectionSlug = "varc" | "dilr" | "qa";
type CountResult = { count: number | null; error: { code?: string } | null };

function requireCount(result: CountResult) {
  if (result.error || result.count === null) {
    console.error(`Could not load question count (${result.error?.code || "missing_count"}).`);
    throw new Error("Unable to load question statistics. Please try again later.");
  }
  return result.count;
}

export async function getAdminDashboard() {
  const { supabase } = await requireAdmin();
  const { data: sections, error } = await supabase.from("sections")
    .select("id, slug").in("slug", ["varc", "dilr", "qa"])
    .overrideTypes<Section[], { merge: false }>();
  if (error) {
    console.error(`Could not load admin sections (${error.code || "unknown"}).`);
    throw new Error("Unable to load question statistics. Please try again later.");
  }
  const sectionIds = new Map(sections.map((section) => [section.slug, section.id]));
  const slugs: SectionSlug[] = ["varc", "dilr", "qa"];
  if (slugs.some((slug) => !sectionIds.has(slug))) {
    console.error("Could not load admin sections: a required section is missing.");
    throw new Error("A required question section is unavailable. Please contact an administrator.");
  }
  const queryCount = () => supabase.from("questions").select("id", { count: "exact", head: true });
  const [total, published, draft, archived, ...sectionCounts] = await Promise.all([
    queryCount(),
    queryCount().eq("status", "PUBLISHED"),
    queryCount().eq("status", "DRAFT"),
    queryCount().eq("status", "ARCHIVED"),
    ...slugs.map((slug) => queryCount().eq("section_id", sectionIds.get(slug))),
  ]);
  return {
    total: requireCount(total),
    published: requireCount(published),
    draft: requireCount(draft),
    archived: requireCount(archived),
    sections: slugs.map((slug, index) => ({ slug, count: requireCount(sectionCounts[index]) })),
  };
}
