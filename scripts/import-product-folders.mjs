import { readdirSync, readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { join, resolve, extname } from "node:path";
import categories from "../seed/product-categories.json" with { type: "json" };

const source = resolve("产品图");
const folders = readdirSync(source, { withFileTypes: true }).filter((item) => item.isDirectory()).sort((a, b) => a.name.localeCompare(b.name, "en"));
const classify = (title, description) => {
  if (/DC Power/i.test(title)) return "power";
  if (/Microphone/i.test(title)) return "microphone";
  if (/Speaker/i.test(title) || /speaker cable/i.test(description)) return "speaker";
  if (/Guitar|Instrument|Audio/i.test(title)) return "signal";
  throw new Error(`无法确定类目：${title}`);
};
// 先检查全部来源，避免缺失描述或图片时生成不完整目录。
const products = folders.map(({ name: title }, index) => {
  const directory = join(source, title);
  const names = readdirSync(directory).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const description = names.find((name) => /^description\.(text|txt)$/i.test(name));
  if (!description) throw new Error(`缺少描述：${title}`);
  const summary = readFileSync(join(directory, description), "utf8").replace(/^\uFEFF/, "").trim();
  const files = names.filter((name) => /\.(webp|png|jpe?g|avif)$/i.test(name));
  if (!summary || !files.length) throw new Error(`描述或图片为空：${title}`);
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const category = classify(title, summary);
  const gallery = files.map((file, i) => `/media/products/${slug}/${String(i + 1).padStart(2, "0")}${extname(file).toLowerCase()}`);
  return { slug, title, category, label: categories.find((item) => item.id === category).title,
    code: String(index + 1).padStart(2, "0"), summary, image: gallery[0], alt: title, gallery,
    application: "", specifications: [], hasConfigurationSheet: false, files, directory };
});
for (const product of products) {
  product.files.forEach((file, index) => {
    const destination = join("public", product.gallery[index]);
    mkdirSync(resolve(destination, ".."), { recursive: true });
    copyFileSync(join(product.directory, file), destination);
  });
}
const catalog = products.map(({ files, directory, ...product }) => product);
const seed = JSON.parse(readFileSync("seed/seed.json", "utf8"));
const fields = seed.collections.find((item) => item.slug === "products").fields;
const categoryField = fields.find((item) => item.slug === "category");
delete categoryField.options;
delete categoryField.validation;
categoryField.type = "string";
const selection = { slug: "product_category", label: "产品类目", type: "select", validation: { options: categories.map(({ id }) => id) } };
const existingSelection = fields.find((item) => item.slug === selection.slug);
if (existingSelection) Object.assign(existingSelection, selection);
else fields.push(selection);
seed.content.products = catalog.map(({ slug, hasConfigurationSheet, ...data }) => ({ slug, status: "published", data: { ...data, product_category: data.category } }));
writeFileSync("seed/catalog.json", JSON.stringify(catalog, null, 2) + "\n");
writeFileSync("seed/seed.json", JSON.stringify(seed, null, 2) + "\n");
console.log(JSON.stringify({ products: catalog.length, images: catalog.reduce((sum, item) => sum + item.gallery.length, 0),
  categories: categories.map((item) => ({ ...item, count: catalog.filter((product) => product.category === item.id).length })) }, null, 2));
