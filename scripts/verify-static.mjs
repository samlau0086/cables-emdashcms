import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { parse } from "parse5";
import { outputPath } from "./lib/static-site.mjs";

const root = path.resolve("dist/client");
const manifest = JSON.parse(await readFile("dist/static-site.json", "utf8"));
let mediaReferences = 0;
for (const route of manifest.routes) {
	const html = await readFile(outputPath(root, route), "utf8");
	assert.match(html, /data-site-static/, `${route} 缺少静态产物标记`);
	assert.doesNotMatch(html, /127\.0\.0\.1|http:\/\/localhost/, `${route} 残留本机地址`);
	assert.doesNotMatch(html, /src="\/_image\?|src="\/_emdash\/api\/media/, `${route} 残留动态图片地址`);
	const visit = async (node) => {
		for (const attribute of node.attrs ?? []) {
			for (const match of attribute.value.matchAll(/\/_static-media\/[a-f0-9]+\.[a-z]+/g)) {
				mediaReferences++;
				assert.ok((await stat(path.join(root, match[0]))).isFile(), `缺少媒体：${match[0]}`);
			}
		}
		for (const child of node.childNodes ?? []) await visit(child);
	};
	await visit(parse(html));
}
console.log(`产物通过：${manifest.routes.length} 个页面，${manifest.mediaCount} 个媒体，${mediaReferences} 处媒体引用。`);

if (process.argv[2]) {
	const origin = new URL(process.argv[2]).origin;
	for (const [route, status, rendering] of [
		["/", 200, "static"],
		["/products/category/speaker", 200, "static"],
		["/not-generated-static-verification", 404, "static"],
		["/_preview/products", 303, "preview"],
		["/__build/routes.json", 404, null],
		["/_emdash/api/health", 200, null],
	]) {
		const response = await fetch(`${origin}${route}`, {
			headers: { Cookie: "astro-session=invalid" }, signal: AbortSignal.timeout(30000),
			redirect: route.startsWith("/_preview/") ? "manual" : "follow",
		});
		const html = await response.text();
		assert.equal(response.status, status, `${route} 状态异常`);
		if (rendering) assert.equal(response.headers.get("x-site-rendering"), rendering, `${route} 分流异常`);
		if (rendering === "preview") {
			assert.equal(response.headers.get("cache-control"), "private, no-store");
			assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow");
			assert.doesNotMatch(html, /data-site-static/);
			assert.equal(response.headers.get("location"), "/_emdash/admin/login");
		}
		console.log(`HTTP 通过：${route} → ${status}${rendering ? ` (${rendering})` : ""}`);
	}
}
