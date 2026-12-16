import { preview } from "astro";
import cloudflare from "@astrojs/cloudflare";

const server = await preview({
	server: { host: "127.0.0.1", port: 4323, open: false },
	adapter: cloudflare({
		remoteBindings: false,
		...(process.env.STATIC_LOCAL_STATE ? { persistState: { path: process.env.STATIC_LOCAL_STATE } } : {}),
	}),
});
for (const signal of ["SIGINT", "SIGTERM"]) {
	process.once(signal, async () => { await server.stop(); process.exit(0); });
}
