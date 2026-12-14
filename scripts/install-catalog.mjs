import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const url = process.argv[2] ?? "http://localhost:4321";
if (!["localhost","127.0.0.1"].includes(new URL(url).hostname)) throw new Error("此脚本仅用于本地开发环境。");
const seed = JSON.parse(readFileSync("seed/seed.json","utf8"));
const cli = (...args) => JSON.parse(execFileSync(process.execPath,["node_modules/emdash/dist/cli/index.mjs",...args,"--url",url,"--json"],{encoding:"utf8",maxBuffer:4e6}));
const auth = await fetch(`${url}/_emdash/api/auth/dev-bypass`,{redirect:"manual"});
const cookie = auth.headers.getSetCookie().map((s) => s.split(";")[0]).join("; ");
if (!cookie) throw new Error("本地认证不可用；请先完成 EmDash 管理员初始化。");
const api = async (path, method = "GET", body) => {
  const response = await fetch(`${url}/_emdash/api${path}`,{method,headers:{"Content-Type":"application/json","Cookie":cookie,"Origin":url,"X-EmDash-Request":"1"},body:body ? JSON.stringify(body) : undefined});
  const result = await response.json();
  if (!response.ok) throw new Error(`${response.status} ${path}: ${JSON.stringify(result)}`);
  return result.data ?? result;
};
const existing = await api("/schema/collections");
for (const model of seed.collections.filter((m) => ["posts","products","factory","rfqs"].includes(m.slug) || m.slug.startsWith("site_"))) {
  if (!existing.items.some((c) => c.slug === model.slug)) {
    const {fields,...definition} = model;
    await api("/schema/collections","POST",definition);
    console.log(`新增模型 ${model.slug}`);
  }
  if (model.slug === "posts") {
    const currentCollection = existing.items.find((collection) => collection.slug === "posts");
    if (!currentCollection?.commentsEnabled) {
      await api("/schema/collections/posts","PUT",{commentsEnabled:true});
      console.log("已为 posts 集合启用评论");
    }
  }
  const fields = await api(`/schema/collections/${model.slug}/fields`);
  for (const field of model.fields) {
    if (!fields.items.some((f) => f.slug === field.slug)) {
      await api(`/schema/collections/${model.slug}/fields`,"POST",field);
      console.log(`新增字段 ${model.slug}.${field.slug}`);
    }
  }
  const listed = cli("content","list",model.slug,"--limit","100");
  const entries = listed.items ?? listed;
  for (const item of seed.content[model.slug] ?? []) {
    if (!entries.some((e) => e.slug === item.slug)) {
      cli("content","create",model.slug,"--slug",item.slug,"--data",JSON.stringify(item.data));
      console.log(`新增内容 ${model.slug}/${item.slug}`);
    }
  }
}
console.log("增量安装完成；未覆盖已有字段或内容。");
