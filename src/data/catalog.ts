import defaults from "../../seed/catalog.json";
import productCategories from "../../seed/product-categories.json";
import { getEmDashCollection, getEmDashEntry } from "emdash";
import type { PortableTextBlock } from "emdash";
import type { ContentEntry } from "emdash";

export type CatalogProduct = Omit<(typeof defaults)[number], "specifications"> & {
  specifications: { name: string; value: string }[];
  edit?: ContentEntry["edit"];
  hasConfigurationSheet?: boolean;
  content?: PortableTextBlock[];
  featured_image?: { id: string; src?: string; alt?: string };
  gallery_images?: { image: { id: string; src?: string; alt?: string } }[];
  specification_file?: { src?: string; url?: string; provider?: string; meta?: Record<string, unknown> };
};
export const categories = productCategories;
function normalize(slug: string, data: Record<string, unknown>): CatalogProduct {
  const existing = defaults.find((p) => p.slug === slug);
  const base = existing ?? { slug, title: "Custom cable", category: "harness", label: "Cable assemblies", code: "", summary: "", image: "/media/xlr-detail.jpg", alt: "Audio connector reference", gallery: ["/media/xlr-detail.jpg"], application: "Custom audio applications", specifications: [] };
  const product = { ...base, ...Object.fromEntries(Object.entries(data).filter(([,v]) => v != null)), slug, hasConfigurationSheet: existing?.hasConfigurationSheet ?? false } as CatalogProduct;
  if (typeof data.product_category === "string" && categories.some((category) => category.id === data.product_category)) {
    product.category = data.product_category;
  }
  product.label = categories.find((category) => category.id === product.category)?.title ?? product.label;
  product.specifications = Array.isArray(data.specifications) ? data.specifications.filter(
    (row): row is { name: string; value: string } => !!row && typeof row.name === "string" && typeof row.value === "string",
  ) : base.specifications;
  product.gallery = Array.isArray(data.gallery) ? data.gallery.filter((s): s is string => typeof s === "string") : base.gallery;
  if (!product.gallery.length) product.gallery = [product.image];
  return product;
}
const initialProducts: CatalogProduct[] = defaults.map((p) => normalize(p.slug, p));
export async function getCatalog() {
  const result = await getEmDashCollection("products", { status: "published", limit: 100, orderBy: { title: "asc" } });
  // 旧数据库尚未安装模型时使用初始目录，已安装但清空的目录尊重编辑结果。
  return { products: result.error ? initialProducts : result.entries.map((entry) => ({
    ...normalize(entry.id, entry.data as unknown as Record<string, unknown>), edit: entry.edit,
  })), cacheHint: result.cacheHint };
}
export async function getProduct(slug: string) {
  const result = await getEmDashEntry("products", slug);
  return { product: result.entry ? normalize(result.entry.id, result.entry.data as unknown as Record<string, unknown>) : result.error ? initialProducts.find((p) => p.slug === slug) : undefined, entry: result.entry, cacheHint: result.cacheHint };
}
