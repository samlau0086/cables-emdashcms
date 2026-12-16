import type { APIRoute } from "astro";
import { getEmDashCollection, getSiteSettings, getTaxonomyTerms } from "emdash";
import { categories } from "../data/catalog";

export const prerender = false;

export const GET: APIRoute = async ({ request, url }) => {
	if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
		request.headers.get("X-Site-Export") !== "1") return new Response(null, { status: 404 });
	const routes = new Set([
		"/", "/products", "/blog", "/posts", "/about", "/customization",
		"/contact", "/privacy", "/image-credits", "/404",
		...categories.map((category) => `/products/category/${category.id}`),
	]);
	for (const [collection, prefix] of [["products", "/products/"], ["posts", "/posts/"], ["pages", "/"]] as const) {
		let cursor: string | undefined;
		const seen = new Set<string>();
		do {
			const result = await getEmDashCollection(collection, {
				status: "published", limit: 100, cursor, orderBy: { title: "asc" },
			});
			if (result.error) throw result.error;
			for (const entry of result.entries) routes.add(`${prefix}${encodeURIComponent(entry.id)}`);
			cursor = result.nextCursor;
			if (cursor && seen.has(cursor)) throw new Error("CMS 分页游标重复，已停止静态导出。");
			if (cursor) seen.add(cursor);
		} while (cursor);
	}
	for (const taxonomy of ["category", "tag"]) {
		for (const term of await getTaxonomyTerms(taxonomy)) {
			routes.add(`/${taxonomy}/${encodeURIComponent(term.slug)}`);
		}
	}
	const settings = await getSiteSettings();
	return Response.json({ routes: [...routes], siteUrl: settings?.url }, {
		headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
	});
};
