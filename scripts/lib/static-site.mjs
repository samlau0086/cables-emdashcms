import { createHash } from "node:crypto";
import path from "node:path";
import { parse, serialize } from "parse5";
import parseSrcset from "parse-srcset";

export function normalizeRoute(value) {
	if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") ||
		/[?#\\\0]/.test(value)) throw new Error(`无效的静态路径：${value}`);
	const segments = value.split("/").filter(Boolean).map((segment) => {
		const decoded = decodeURIComponent(segment);
		if (decoded === "." || decoded === ".." || /[/\\\0<>:"|?*\x00-\x1f]/.test(decoded) ||
			/[. ]$/.test(decoded) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(decoded)) {
			throw new Error(`无法安全导出路径：${value}`);
		}
		return decoded;
	});
	return segments.length ? `/${segments.map(encodeURIComponent).join("/")}` : "/";
}

export function outputPath(root, route) {
	const normalized = normalizeRoute(route);
	const segments = normalized.split("/").filter(Boolean).map(decodeURIComponent);
	const target = normalized === "/404" ? path.resolve(root, "404.html")
		: path.resolve(root, ...segments, "index.html");
	if (!target.startsWith(`${path.resolve(root)}${path.sep}`)) throw new Error("静态文件越过输出目录。");
	return target;
}

export function rewriteCategoryUrl(value, base) {
	const url = new URL(value, base);
	if (url.pathname.replace(/\/$/, "") === "/products" && url.searchParams.has("category")) {
		url.pathname = `/products/category/${encodeURIComponent(url.searchParams.get("category"))}`;
		url.searchParams.delete("category");
		return `${url.pathname}${url.search}${url.hash}`;
	}
	return value;
}

export function mediaFilename(value, contentType) {
	const extensions = {
		"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
		"image/avif": "avif", "image/gif": "gif", "image/svg+xml": "svg",
		"application/pdf": "pdf",
	};
	const extension = extensions[contentType.split(";")[0].trim()] ?? "bin";
	return `${createHash("sha256").update(value).digest("hex")}.${extension}`;
}

export async function transformHtml(html, { renderOrigin, siteOrigin, route, saveMedia }) {
	const document = parse(html);
	const links = new Set();
	let indexable = route !== "/404";
	const isLocal = (url) => url.origin === renderOrigin || url.origin === siteOrigin;
	const isMedia = (url) => isLocal(url) &&
		(url.pathname.startsWith("/_emdash/api/media/file/") || url.pathname === "/_image");
	const publicValue = async (value) => {
		let url;
		try { url = new URL(value, `${renderOrigin}${route}`); } catch { return value; }
		if (!["http:", "https:"].includes(url.protocol)) return value;
		if (isMedia(url)) return saveMedia(`${url.pathname}${url.search}`);
		if (url.origin === renderOrigin && value.startsWith(renderOrigin)) {
			return `${siteOrigin}${url.pathname}${url.search}${url.hash}`;
		}
		return value;
	};
	const rewriteJson = async (value) => {
		if (typeof value === "string") return publicValue(value);
		if (Array.isArray(value)) return Promise.all(value.map(rewriteJson));
		if (value && typeof value === "object") {
			for (const key of Object.keys(value)) value[key] = await rewriteJson(value[key]);
		}
		return value;
	};
	const visit = async (node) => {
		if (node.tagName === "html") node.attrs.push({ name: "data-site-static", value: "" });
		const attr = (name) => node.attrs?.find((item) => item.name === name);
		if (node.tagName === "meta" && /^(robots|googlebot)$/i.test(attr("name")?.value ?? "") &&
			/\bnoindex\b/i.test(attr("content")?.value ?? "")) indexable = false;
		for (const attribute of node.attrs ?? []) {
			if (["href", "src", "poster"].includes(attribute.name) ||
				(node.tagName === "meta" && attribute.name === "content")) {
				if (attribute.name === "href") {
					const resolved = new URL(attribute.value, `${renderOrigin}${route}`);
					if (isLocal(resolved)) attribute.value = rewriteCategoryUrl(attribute.value, renderOrigin);
				}
				attribute.value = await publicValue(attribute.value);
			}
			if (attribute.name === "srcset") {
				const candidates = parseSrcset(attribute.value);
				attribute.value = (await Promise.all(candidates.map(async (candidate) => {
					const url = await publicValue(candidate.url);
					return `${url}${candidate.w ? ` ${candidate.w}w` : candidate.d ? ` ${candidate.d}x` : ""}`;
				}))).join(", ");
			}
		}
		if (node.tagName === "script" && attr("type")?.value === "application/ld+json") {
			for (const child of node.childNodes ?? []) {
				if (child.nodeName === "#text") {
					child.value = JSON.stringify(await rewriteJson(JSON.parse(child.value))).replace(/</g, "\\u003c");
				}
			}
		}
		if (node.tagName === "a" && attr("href")) {
			const url = new URL(attr("href").value, `${renderOrigin}${route}`);
			// 后续分页由实际 HTML 链接发现，导出全部页面，不依赖固定文章数量。
			if (isLocal(url) && /^\/(?:blog|posts|category\/[^/]+|tag\/[^/]+)\/page\/[1-9]\d*\/?$/.test(url.pathname)) {
				links.add(normalizeRoute(url.pathname));
			}
		}
		for (const child of node.childNodes ?? []) await visit(child);
		if (node.content) await visit(node.content);
	};
	await visit(document);
	return { html: serialize(document), links: [...links], indexable };
}

export function createSitemap(origin, routes) {
	const escape = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;")
		.replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
	return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
		routes.map((route) => `  <url><loc>${escape(`${origin}${route}`)}</loc></url>`).join("\n")
	}\n</urlset>\n`;
}
