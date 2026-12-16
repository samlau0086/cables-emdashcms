import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import { d1, r2 } from "@emdash-cms/cloudflare";
import { defineConfig } from "astro/config";
import emdash from "emdash/astro";
import staticRoutes from "./src/integrations/static-routes.mjs";

export default defineConfig({
	output: "server",
	adapter: cloudflare(),
	image: {
		layout: "constrained",
		responsiveStyles: true,
	},
	integrations: [
		react(),
		staticRoutes(),
		emdash({
			database: d1({ binding: "DB", session: "auto", coalesce: true }),
			storage: r2({ binding: "MEDIA" }),
			plugins: [{
				id: "zhichengxin-rfq",
				version: "1.0.0",
				entrypoint: "./src/plugins/rfq/index.ts",
			}],
		}),
	],
	devToolbar: { enabled: false },
});
