import { EmDashWorker } from "@emdash-cms/cloudflare/worker";
import { classifyRequest } from "./utils/static-routing.mjs";

export {
	EmDashRoom,
	EmDashRoomSite,
	PluginBridge,
} from "@emdash-cms/cloudflare/worker";

export default class SiteWorker extends EmDashWorker {
	override async fetch(request: Request): Promise<Response> {
		const target = classifyRequest(request);
		if (target.kind === "dynamic") return super.fetch(request);
		if (target.kind === "blocked") return new Response("Not found", { status: 404 });
		if (target.kind === "preview") {
			if (request.method !== "GET" && request.method !== "HEAD") {
				return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
			}
			const previewRequest = new Request(target.url, request);
			previewRequest.headers.set("X-Site-Preview", "1");
			const response = await super.fetch(previewRequest);
			const headers = new Headers(response.headers);
			headers.set("Cache-Control", "private, no-store");
			headers.set("X-Robots-Tag", "noindex, nofollow");
			headers.set("X-Site-Rendering", "preview");
			return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
		}
		// 未生成的公开路径也只返回静态 404，避免爬虫触发 CMS 渲染。
		const assets = (this.env as unknown as { ASSETS: Fetcher }).ASSETS;
		return assets.fetch(request);
	}
}
