import { preview } from "astro";
import cloudflare from "@astrojs/cloudflare";
import { loadEnvFile } from "node:process";
import { access, mkdir, mkdtemp, readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createSitemap, mediaFilename, normalizeRoute, outputPath, transformHtml } from "./lib/static-site.mjs";
import { createStaticSnapshot } from "./lib/static-snapshot.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const localVerification = process.argv.includes("--local");
if (process.argv.slice(2).some((argument) => argument !== "--local")) throw new Error("未知的静态导出参数。");
try { loadEnvFile(path.join(root, ".env")); } catch (error) { if (error.code !== "ENOENT") throw error; }
const client = path.join(root, "dist/client");
const configPath = path.join(root, "dist/server/wrangler.json");
const originalConfig = await readFile(configPath, "utf8");
const config = JSON.parse(originalConfig);
const staging = await mkdtemp(path.join(root, "dist/.static-export-"));
let server;
let snapshot;
let complete = false;
try {
	if (!localVerification) snapshot = await createStaticSnapshot(root, config);
	// 构建只检查迁移状态，不在生产 D1 上自动执行数据库迁移。
	config.vars = { ...config.vars, EMDASH_MIGRATIONS_MODE: "check" };
	await writeFile(configPath, JSON.stringify(config));
	server = await preview({
		root, server: { host: "127.0.0.1", port: 0, open: false },
		adapter: cloudflare({
			remoteBindings: false,
			...(snapshot?.state || process.env.STATIC_LOCAL_STATE ?
				{ persistState: { path: snapshot?.state || process.env.STATIC_LOCAL_STATE } } : {}),
		}),
	});
	const address = server.server.address();
	if (!address || typeof address === "string") throw new Error("无法取得静态导出服务器地址。");
	const renderOrigin = `http://127.0.0.1:${address.port}`;
	const fetchRendered = async (route) => {
		let url = new URL(route, renderOrigin);
		for (let count = 0; count < 6; count++) {
			if (url.origin !== renderOrigin) throw new Error("静态导出不允许跨域重定向。");
			const response = await fetch(url, {
				headers: { "X-Site-Export": "1" },
				redirect: "manual", signal: AbortSignal.timeout(90000),
			});
			if (response.headers.has("set-cookie")) throw new Error(`匿名导出返回了 Cookie：${route}`);
			if (response.status >= 300 && response.status < 400 && response.headers.has("location")) {
				url = new URL(response.headers.get("location"), url);
				continue;
			}
			return response;
		}
		throw new Error(`重定向次数过多：${route}`);
	};
	const response = await fetchRendered("/__build/routes.json");
	if (!response.ok) throw new Error(`读取已发布内容清单失败：HTTP ${response.status}`);
	const manifest = await response.json();
	const site = new URL(process.env.SITE_URL || process.env.EMDASH_SITE_URL || manifest.siteUrl ||
		"https://my-emdash-site.hanhuiwang0.workers.dev");
	if (!["http:", "https:"].includes(site.protocol) || site.pathname !== "/" || site.search ||
		site.hash || site.username || site.password ||
		["localhost", "127.0.0.1", "[::1]"].includes(site.hostname)) throw new Error("SITE_URL 必须为正式站点的根地址。");
	const siteOrigin = site.origin;
	const media = new Map();
	const saveMedia = (route) => {
		if (!media.has(route)) {
			media.set(route, (async () => {
				const response = await fetchRendered(route);
				if (!response.ok) throw new Error(`导出媒体失败：${route}，HTTP ${response.status}`);
				const contentType = response.headers.get("content-type") ?? "";
				if (!/^(image\/|application\/pdf)/.test(contentType)) throw new Error(`媒体响应类型异常：${route}`);
				const filename = mediaFilename(route, contentType);
				const directory = path.join(staging, "_static-media");
				await mkdir(directory, { recursive: true });
				await writeFile(path.join(directory, filename), Buffer.from(await response.arrayBuffer()));
				return `/_static-media/${filename}`;
			})());
		}
		return media.get(route);
	};
	if (!Array.isArray(manifest.routes) || !manifest.routes.includes("/")) throw new Error("静态路由清单无效。");
	const queue = [...new Set(manifest.routes.map(normalizeRoute))];
	const exported = new Set();
	const indexable = [];
	for (let index = 0; index < queue.length; index++) {
		if (queue.length > 10000) throw new Error("静态路由超过 10000 个，请检查分页。");
		const route = queue[index];
		if (exported.has(route)) continue;
		const response = await fetchRendered(route);
		if ((!response.ok && !(route === "/404" && response.status === 404)) ||
			!response.headers.get("content-type")?.includes("text/html")) {
			throw new Error(`导出页面失败：${route}，HTTP ${response.status}`);
		}
		const result = await transformHtml(await response.text(), { renderOrigin, siteOrigin, route, saveMedia });
		const filename = outputPath(staging, route);
		await mkdir(path.dirname(filename), { recursive: true });
		await writeFile(filename, result.html);
		exported.add(route);
		if (result.indexable) indexable.push(route);
		for (const link of result.links) if (!exported.has(link) && !queue.includes(link)) queue.push(link);
		console.log(`[static] ${route}`);
	}
	await writeFile(path.join(staging, "sitemap.xml"), createSitemap(siteOrigin, indexable));
	const robots = await fetchRendered("/robots.txt");
	if (!robots.ok) throw new Error(`导出 robots.txt 失败：HTTP ${robots.status}`);
	await writeFile(path.join(staging, "robots.txt"), (await robots.text())
		.replace(/^Sitemap:.*$/gmi, `Sitemap: ${siteOrigin}/sitemap.xml`) +
		"\nUser-agent: *\nDisallow: /_preview/\nDisallow: /__build/\n");
	// 所有页面和媒体均成功后再安装产物，失败的导出不能继续部署。
	const install = async (source, target) => {
		await mkdir(target, { recursive: true });
		for (const entry of await readdir(source, { withFileTypes: true })) {
			const from = path.join(source, entry.name);
			const to = path.join(target, entry.name);
			if (entry.isDirectory()) await install(from, to);
			else {
				try { await access(to); throw new Error(`静态导出与已有资源冲突：${to}`); }
				catch (error) { if (error.code !== "ENOENT") throw error; }
				await rename(from, to);
			}
		}
	};
	await install(staging, client);
	await writeFile(path.join(root, "dist/static-site.json"), JSON.stringify({
		generatedAt: new Date().toISOString(), siteUrl: siteOrigin,
		routes: [...exported], mediaCount: media.size, source: localVerification ? "local-verification" : "production-snapshot",
	}, null, 2));
	console.log(`[static] 已生成 ${exported.size} 个页面、${media.size} 个媒体文件。`);
	complete = true;
} finally {
	try { if (server) await server.stop(); }
	finally {
		try { await writeFile(configPath, originalConfig); }
		finally { if (snapshot) await snapshot.dispose(); }
	}
	if (!complete) console.error("[static] 静态导出失败，已阻止后续部署。");
}
