import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const cli = path.resolve(path.dirname(require.resolve("wrangler")), "../bin/wrangler.js");

function run(args, cwd) {
	return new Promise((resolve, reject) => {
		const child = spawn(process.execPath, [cli, ...args], {
			cwd, windowsHide: true,
			timeout: 180000,
			env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" },
			stdio: ["ignore", "pipe", "pipe"],
		});
		let output = "";
		let errors = "";
		child.stdout.on("data", (data) => { output += data; });
		child.stderr.on("data", (data) => { errors += data; });
		child.once("error", reject);
		// 导出输出包含临时签名 URL，不回显命令输出。
		child.once("exit", (code) => code === 0 ? resolve(output) :
			reject(new Error(`Cloudflare 快照命令 ${args.slice(0, 2).join(" ")} 失败（${code}）。${errors.replace(/https?:\/\/\S+/g, "[URL]")}`)));
	});
}

export function snapshotTables(rows) {
	return rows.filter(({ name, sql }) => name !== "_cf_KV" &&
		!name.startsWith("sqlite_") && !name.startsWith("_emdash_fts_") &&
		!/^CREATE VIRTUAL TABLE\b/i.test(sql ?? "")).map(({ name }) => name);
}

export async function createStaticSnapshot(root, config) {
	const database = config.d1_databases?.find((item) => item.binding === "DB");
	const bucket = config.r2_buckets?.find((item) => item.binding === "MEDIA");
	if (!database?.database_id || !bucket?.bucket_name) throw new Error("静态快照需要明确的 DB 数据库 ID 和 MEDIA 存储桶。");
	const directory = await mkdtemp(path.join(root, "dist/.cms-snapshot-"));
	const state = path.join(directory, "state");
	const localConfig = path.join(directory, "wrangler.json");
	const sqlFile = path.join(directory, "snapshot.sql");
	let proxy;
	try {
		await writeFile(localConfig, JSON.stringify({
			name: "cables-static-snapshot", compatibility_date: config.compatibility_date,
			compatibility_flags: config.compatibility_flags,
			d1_databases: [{ ...database, remote: false }],
			r2_buckets: [{ ...bucket, remote: false }],
		}));
		const remoteConfig = path.join(root, "wrangler.jsonc");
		const query = JSON.parse(await run(["d1", "execute", database.database_id, "--config", remoteConfig,
			"--remote", "--json", "--command", "SELECT name, sql FROM sqlite_master WHERE type = 'table' ORDER BY name"], root));
		if (!Array.isArray(query) || query.some((result) => !result.success)) throw new Error("读取生产数据库表清单失败。");
		const rows = query.flatMap((result) => result.results);
		const tables = snapshotTables(rows);
		if (!tables.includes("_emdash_collections")) throw new Error("生产数据库缺少 CMS 集合表。");
		console.log(`[static] 正在下载生产 D1 快照（${tables.length} 张表）。`);
		await run(["d1", "export", database.database_id, "--config", remoteConfig, "--remote",
			"--output", sqlFile, "--skip-confirmation", ...tables.flatMap((table) => ["--table", table])], root);
		// D1 导出按表交错输出结构和数据；先创建所有表，避免前向外键找不到表。
		const schemaFile = path.join(directory, "schema.sql");
		await writeFile(schemaFile, rows.filter((row) => tables.includes(row.name)).map((row) => `${row.sql};`).join("\n"));
		await run(["d1", "execute", "DB", "--config", localConfig, "--local",
			"--persist-to", state, "--file", schemaFile, "--yes"], root);
		await run(["d1", "execute", "DB", "--config", localConfig, "--local",
			"--persist-to", state, "--file", sqlFile, "--yes"], root);
		const { getPlatformProxy } = await import("wrangler");
		proxy = await getPlatformProxy({ configPath: localConfig, remoteBindings: false, persist: { path: path.join(state, "v3") } });
		const result = await proxy.env.DB.prepare("SELECT storage_key, mime_type FROM media WHERE status = 'ready'").all();
		const media = [...new Map(result.results.map((item) => [item.storage_key, item])).values()];
		let next = 0;
		let failure;
		let downloaded = 0;
		await mkdir(path.join(directory, "media"));
		// 任一下载失败后等待其他在途操作结束，才能安全关闭本地存储并清理目录。
		await Promise.allSettled(Array.from({ length: Math.min(4, media.length) }, async () => {
			while (!failure && next < media.length) {
				const index = next++;
				const item = media[index];
				const file = path.join(directory, "media", String(index));
				try {
					await run(["r2", "object", "get", `${bucket.bucket_name}/${item.storage_key}`,
						"--config", remoteConfig, "--remote", "--file", file], root);
					await proxy.env.MEDIA.put(item.storage_key, await readFile(file), {
						httpMetadata: { contentType: item.mime_type },
					});
					await rm(file);
					console.log(`[static] 媒体快照 ${++downloaded}/${media.length}`);
				} catch (error) { failure ??= error; }
			}
		}));
		if (failure) throw failure;
		await proxy.dispose();
		proxy = undefined;
		return { state, dispose: () => rm(directory, { recursive: true, force: true }) };
	} catch (error) {
		if (proxy) await proxy.dispose();
		await rm(directory, { recursive: true, force: true });
		throw error;
	}
}
