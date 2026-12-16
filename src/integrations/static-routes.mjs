/** 将同一套模板用于数字分页和产品分类；CMS 路由继续支持动态预览。 */
export default function staticRoutes() {
	return {
		name: "site-static-routes",
		hooks: {
			"astro:config:setup": ({ injectRoute }) => {
				injectRoute({
					pattern: "/__build/routes.json",
					entrypoint: "./src/build/static-manifest.ts",
					prerender: false,
				});
				for (const [pattern, entrypoint] of [
					["/blog/page/[page]", "./src/pages/blog.astro"],
					["/posts/page/[page]", "./src/pages/posts/index.astro"],
					["/category/[slug]/page/[page]", "./src/pages/category/[slug].astro"],
					["/tag/[slug]/page/[page]", "./src/pages/tag/[slug].astro"],
					["/products/category/[category]", "./src/pages/products/index.astro"],
				]) {
					injectRoute({ pattern, entrypoint, prerender: false });
				}
			},
		},
	};
}
