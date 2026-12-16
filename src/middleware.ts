import { defineMiddleware } from "astro:middleware";

// EmDash 的 pre 中间件先验证会话，再允许编辑者进入动态页面模板。
export const onRequest = defineMiddleware(async ({ request, locals, redirect }, next) => {
	if (request.headers.get("X-Site-Preview") === "1" && (locals.user?.role ?? 0) < 30) {
		if (!locals.user) return redirect("/_emdash/admin/login", 303);
		return new Response("Editor access required", { status: 403 });
	}
	return next();
});
