import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { classifyRequest } from "../src/utils/static-routing.mjs";
import { createSitemap, mediaFilename, normalizeRoute, outputPath, transformHtml } from "./lib/static-site.mjs";
import { snapshotTables } from "./lib/static-snapshot.mjs";

test("生产快照排除虚拟表、全文索引和平台内部表，保留内容和迁移表", () => {
	assert.deepEqual(snapshotTables([
		{ name: "media", sql: "CREATE TABLE media(id TEXT)" },
		{ name: "_emdash_collections", sql: "CREATE TABLE x(id TEXT)" },
		{ name: "_emdash_migrations", sql: "CREATE TABLE x(id TEXT)" },
		{ name: "_emdash_fts_posts_data", sql: "CREATE TABLE x(id TEXT)" },
		{ name: "search", sql: "CREATE VIRTUAL TABLE search USING fts5(content)" },
		{ name: "sqlite_sequence", sql: "" }, { name: "_cf_KV", sql: "" },
	]), ["media", "_emdash_collections", "_emdash_migrations"]);
});

test("公开页面包含登录 Cookie 时仍选择静态资源", () => {
	for (const route of ["/", "/products", "/blog/page/2", "/missing", "/?utm_source=test", "/?_edit=1"]) {
		assert.equal(classifyRequest(new Request(`https://example.com${route}`, {
			headers: { Cookie: "astro-session=editor", "X-Site-Export": "1" },
		})).kind, "static");
	}
});

test("预览、后台、API 和构建入口严格分流", () => {
	for (const route of ["/_emdash/admin", "/_emdash/api/plugins/zhichengxin-rfq/submit", "/_image?href=x"]) {
		assert.equal(classifyRequest(new Request(`https://example.com${route}`)).kind, "dynamic");
	}
	const preview = classifyRequest(new Request("https://example.com/_preview/products?category=signal"));
	assert.equal(preview.kind, "preview");
	assert.equal(preview.url.pathname, "/products");
	assert.equal(preview.url.search, "?category=signal");
	assert.equal(classifyRequest(new Request("https://example.com/_preview/_emdash/admin")).kind, "blocked");
	assert.equal(classifyRequest(new Request("https://example.com/__build/routes.json")).kind, "blocked");
	assert.equal(classifyRequest(new Request("http://127.0.0.1:4321/__build/routes.json", {
		headers: { "X-Site-Export": "1" },
	})).kind, "dynamic");
});

test("导出路径支持中文并拒绝越界、编码斜线和 Windows 保留路径", () => {
	assert.equal(normalizeRoute("/products/线材/"), "/products/%E7%BA%BF%E6%9D%90");
	assert.equal(outputPath(path.resolve("dist/client"), "/404"), path.resolve("dist/client/404.html"));
	for (const route of ["/../secret", "/%2e%2e/a", "/a%2fb", "/a%5cb", "//evil.com", "/CON", "/a?x=1"]) {
		assert.throws(() => outputPath(path.resolve("dist/client"), route));
	}
});

test("HTML 转换保留脚本、重写媒体和旧分类，并发现数字分页", async () => {
	const copied = [];
	const result = await transformHtml(`<!doctype html><html><head>
		<link rel="canonical" href="http://127.0.0.1:4321/blog">
		<script type="application/ld+json">{"url":"http://127.0.0.1:4321/blog"}</script>
		</head><body><a href="/products?category=signal&amp;utm_source=footer">Products</a>
		<a href="/blog/page/2">Next</a><a href="https://external.test/blog/page/3">External</a>
		<img src="/_emdash/api/media/file/image.jpg" srcset="/_image?href=x&amp;w=400 400w, /_image?href=x&amp;w=800 800w">
		<script>if (1 < 2) window.ok = true;</script></body></html>`, {
		renderOrigin: "http://127.0.0.1:4321", siteOrigin: "https://example.com", route: "/blog",
		saveMedia: async (url) => { copied.push(url); return `/_static-media/${copied.length}.jpg`; },
	});
	assert.match(result.html, /data-site-static/);
	assert.match(result.html, /https:\/\/example.com\/blog/);
	assert.doesNotMatch(result.html, /127\.0\.0\.1/);
	assert.match(result.html, /\/products\/category\/signal\?utm_source=footer/);
	assert.match(result.html, /\/_static-media\/2\.jpg 400w, \/_static-media\/3\.jpg 800w/);
	assert.match(result.html, /if \(1 < 2\) window.ok = true;/);
	assert.deepEqual(result.links, ["/blog/page/2"]);
	assert.equal(copied.length, 3);
});

test("尊重 noindex、静态 404 和 sitemap XML 转义", async () => {
	const options = { renderOrigin: "http://localhost:1", siteOrigin: "https://example.com", route: "/private", saveMedia: async () => "" };
	assert.equal((await transformHtml('<meta name="robots" content="noindex, follow">', options)).indexable, false);
	assert.equal((await transformHtml("<h1>404</h1>", { ...options, route: "/404" })).indexable, false);
	assert.match(createSitemap("https://example.com", ["/a&b"]), /a&amp;b/);
	assert.notEqual(mediaFilename("/_image?w=400", "image/webp"), mediaFilename("/_image?w=800", "image/webp"));
});
