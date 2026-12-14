import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const url = new URL(process.argv[2] ?? "http://localhost:4322");
if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error("仅允许同步当前项目的本地 CMS。");
const origin = url.origin;
const cli = (...args) => JSON.parse(execFileSync(process.execPath, ["node_modules/emdash/dist/cli/index.mjs", ...args, "--url", origin, "--json"], { encoding: "utf8", maxBuffer: 8e6 }));
const catalog = JSON.parse(readFileSync("seed/catalog.json", "utf8"));
const seed = JSON.parse(readFileSync("seed/seed.json", "utf8"));
const model = cli("schema", "get", "products");
const listed = cli("content", "list", "products", "--limit", "100").items;
const auth = await fetch(`${origin}/_emdash/api/auth/dev-bypass`, { redirect: "manual" });
const cookie = auth.headers.getSetCookie().map((item) => item.split(";")[0]).join("; ");
if (!cookie) throw new Error("本地 CMS 认证失败。");
const request = async (path, method, body) => {
  const response = await fetch(`${origin}/_emdash/api${path}`, {
    method, headers: { "Content-Type": "application/json", Cookie: cookie, Origin: origin, "X-EmDash-Request": "1" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(`${response.status}: ${JSON.stringify(result)}`);
  return result;
};
if (!model.fields.some((field) => field.slug === "gallery_images")) throw new Error("产品模型缺少图库字段。");
const category = seed.collections.find((item) => item.slug === "products").fields.find((field) => field.slug === "product_category");
if (!model.fields.some((field) => field.slug === category.slug)) {
  await request("/schema/collections/products/fields", "POST", category);
}
mkdirSync(".codex", { recursive: true });
const statePath = ".codex/product-media.json";
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : {};
const backup = listed.map((item) => cli("content", "get", "products", item.id, "--raw"));
writeFileSync(`.codex/products-backup-${Date.now()}.json`, JSON.stringify(backup, null, 2));
for (const { slug, hasConfigurationSheet, ...data } of catalog) {
  const images = data.gallery.map((path, index) => {
    if (!state[path]) {
      const media = cli("media", "upload", resolve("public", `.${path}`), "--alt", `${data.title} — ${index + 1}`);
      state[path] = { id: media.id, src: media.url, alt: media.alt };
      writeFileSync(statePath, JSON.stringify(state, null, 2));
    }
    return state[path];
  });
  const payload = { ...data, product_category: data.category, featured_image: images[0], gallery_images: images.slice(1).map((image) => ({ image })) };
  const existing = listed.find((item) => item.slug === slug);
  if (existing) {
    const current = cli("content", "get", "products", existing.id, "--raw");
    cli("content", "update", "products", existing.id, "--rev", current._rev, "--data", JSON.stringify(payload));
  } else {
    cli("content", "create", "products", "--slug", slug, "--data", JSON.stringify(payload));
  }
  console.log(`已同步 ${data.title}（${images.length} 张图片）`);
}
// 仅下架四条模板示例，保留记录与备份，不删除编辑人员新增的产品。
const examples = new Map([["microphone-cable", "Microphone cable"], ["balanced-audio-cable", "Balanced audio cable"], ["speaker-cable", "Speaker cable"], ["custom-cable-harness", "Custom cable harness"]]);
for (const item of listed) {
  if (examples.get(item.slug) === item.title && item.status === "published") {
    cli("content", "unpublish", "products", item.id);
    console.log(`已下架模板示例 ${item.slug}`);
  }
}
console.log("产品同步完成。");
