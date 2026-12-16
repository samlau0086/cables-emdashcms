import { getEmDashEntry } from "emdash";
import initialPages from "../../seed/site-pages.json";
import type { ImageValue } from "emdash";

export async function getSitePage(name: keyof typeof initialPages) {
  const initial = initialPages[name];
  const result = await getEmDashEntry(initial.collection, "content");
  if (result.error) throw result.error;
  const data = { ...initial.data, ...result.entry?.data } as Record<string, unknown>;
  return {
    text: (field: string) => typeof data[field] === "string" ? data[field] as string : "",
    image: (field: string) => data[field] as ImageValue | undefined,
    edit: (field: string) => result.entry?.edit[field] ?? {},
    cacheHint: result.cacheHint,
    content: result.entry && typeof result.entry.data.id === "string" ? {
      collection: initial.collection, id: result.entry.data.id, slug: "content",
    } : undefined,
  };
}
