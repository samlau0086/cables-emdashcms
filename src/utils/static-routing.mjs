export const PREVIEW_PREFIX = "/_preview";

/**
 * @param {Request} request
 * @returns {{ kind: "dynamic" | "blocked" | "static" } | { kind: "preview", url: URL }}
 */
export function classifyRequest(request) {
	const url = new URL(request.url);
	const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
	const exporting = local && request.headers.get("X-Site-Export") === "1";
	if (url.pathname.startsWith("/__build/")) {
		return { kind: exporting ? "dynamic" : "blocked" };
	}
	if (url.pathname === PREVIEW_PREFIX || url.pathname.startsWith(`${PREVIEW_PREFIX}/`)) {
		url.pathname = url.pathname.slice(PREVIEW_PREFIX.length) || "/";
		if (url.pathname.startsWith("/_") || url.pathname.startsWith("/.")) return { kind: "blocked" };
		return { kind: "preview", url };
	}
	if (exporting || url.pathname === "/_emdash" || url.pathname.startsWith("/_emdash/") ||
		url.pathname === "/_image" || url.pathname.startsWith("/.well-known/")) {
		return { kind: "dynamic" };
	}
	return { kind: "static" };
}
