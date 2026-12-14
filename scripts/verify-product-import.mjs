import assert from "node:assert/strict";
import { readFileSync, readdirSync, mkdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { chromium } from "playwright";
import sharp from "sharp";

const origin = process.argv[2] ?? "http://localhost:4322";
const catalog = JSON.parse(readFileSync("seed/catalog.json", "utf8"));
const categories = JSON.parse(readFileSync("seed/product-categories.json", "utf8"));
assert.equal(catalog.length, 11);
assert.equal(catalog.reduce((sum, product) => sum + product.gallery.length, 0), 55);
for (const product of catalog) {
  const source = join("产品图", product.title);
  const names = readdirSync(source).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const description = names.find((name) => /^description\.(txt|text)$/i.test(name));
  assert.equal(product.summary, readFileSync(join(source, description), "utf8").trim());
  assert.ok(categories.some((category) => category.id === product.category));
  const images = names.filter((name) => /\.(webp|png|jpe?g|avif)$/i.test(name));
  assert.equal(product.gallery.length, images.length);
  for (const [index, path] of product.gallery.entries()) {
    const target = resolve("public", `.${path}`);
    assert.deepEqual(readFileSync(target), readFileSync(join(source, images[index])));
    const metadata = await sharp(target).metadata();
    assert.ok(metadata.width > 0 && metadata.height > 0);
  }
}
const browser = await chromium.launch({ headless: true });
mkdirSync(".codex/product-checks", { recursive: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(60000);
  await page.route(/https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.abort());
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto(`${origin}/products`, { waitUntil: "domcontentloaded" });
    assert.equal(await page.locator(".product-card").count(), 11);
    await page.locator(".product-card").last().scrollIntoViewIfNeeded();
    await page.waitForFunction(() => [...document.querySelectorAll(".product-card img")].every((image) => image.complete && image.naturalWidth > 0));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: `.codex/product-checks/catalog-${viewport.width}.png`, fullPage: true });
    for (const category of categories) {
      await page.goto(`${origin}/products?category=${category.id}`, { waitUntil: "domcontentloaded" });
      assert.equal(await page.locator(".product-card").count(), catalog.filter((product) => product.category === category.id).length);
    }
    for (const product of catalog) {
      const response = await page.goto(`${origin}/products/${product.slug}`, { waitUntil: "domcontentloaded" });
      assert.equal(response.status(), 200);
      assert.equal(await page.locator("h1").textContent(), product.title);
      assert.equal(await page.locator(".product-description > .lead").textContent(), product.summary);
      assert.equal(await page.locator("[data-gallery-image]").count(), 5);
      assert.equal(await page.locator('a[href$=".pdf"]').count(), 0);
      assert.equal(await page.locator(".spec-table").count(), 0);
      await page.locator("[data-gallery-image]").last().click();
      assert.equal(await page.locator("[data-gallery-image]").last().getAttribute("aria-pressed"), "true");
      assert.ok(await page.locator("[data-gallery-panel]").last().isVisible());
      await page.waitForFunction(() => [...document.querySelectorAll("[data-gallery-panel]:not([hidden]) img")].every((image) => image.complete && image.naturalWidth > 0));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${viewport.width}px 溢出：${product.title}`);
    }
    await page.screenshot({ path: `.codex/product-checks/detail-${viewport.width}.png`, fullPage: true });
  }
  assert.deepEqual(errors, []);
  console.log("通过：11 款产品描述、55 张原图、5 个类目筛选、桌面与手机详情、图库切换、图片加载及页面宽度。");
} finally {
  await browser.close();
}
