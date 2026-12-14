const url = process.argv[2] ?? "http://localhost:4321";
const parsedUrl = new URL(url);

if (!["localhost", "127.0.0.1"].includes(parsedUrl.hostname)) {
	throw new Error("此脚本仅用于本地开发环境。");
}

const auth = await fetch(`${url}/_emdash/api/auth/dev-bypass`, { redirect: "manual" });
const cookie = auth.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");

if (!cookie) {
	throw new Error("本地认证不可用；请先完成 EmDash 管理员初始化。");
}

const response = await fetch(`${url}/_emdash/api/schema/collections/posts`, {
	method: "PUT",
	headers: {
		"Content-Type": "application/json",
		Cookie: cookie,
		Origin: url,
		"X-EmDash-Request": "1",
	},
	body: JSON.stringify({ commentsEnabled: true }),
});
const result = await response.json();

if (!response.ok) {
	throw new Error(`${response.status}: ${JSON.stringify(result)}`);
}

console.log("已为本地 posts 集合启用评论。");
