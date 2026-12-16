# 志成信音频线材网站

基于 Astro、EmDash CMS 和 Cloudflare Workers 构建的英文企业网站，为佛山市志成信线业有限公司展示专业音频线材、OEM/ODM 定制能力和询盘联系方式。

## 页面

| 页面 | 路径 | 内容 |
| --- | --- | --- |
| 首页 | `/` | 产品轮播、产品分类、制造与品控介绍、询盘表单 |
| 产品中心 | `/products` | 话筒线、乐器信号线、音箱线、DC 电源线及分类筛选 |
| 产品详情 | `/products/[slug]` | 产品图片、配置参数、询价入口和配置说明 PDF |
| Blog | `/blog` | Posts 文章列表，按发布日期倒序展示，数字分页位于 `/blog/page/2` 等路径 |
| OEM/ODM | `/customization` | 导体、屏蔽、插头、长度、颜色、品牌及包装定制 |
| 关于工厂 | `/about` | 公司简介、生产说明、工厂资料图库 |
| 联系我们 | `/contact` | 询盘表单、地址、邮箱、手机号和 WhatsApp |

全站提供 Get a Quote 报价弹窗及 WhatsApp 快捷入口。RFQ 表单通过 EmDash 插件公开路由提交，服务器校验字段、同源来源、隐私同意和 honeypot，并对可用的客户端 IP 做短时限流；通过校验的询盘写入 `rfqs` 集合并以草稿状态保存。WhatsApp 按钮仍会在访客设备上打开带预填信息的聊天消息。

后台查看方式：登录 `/_emdash/admin`，在侧栏打开 **RFQ submissions** 集合即可查看提交记录；内容默认是草稿，编辑人员可在 `Follow-up status` 字段填写跟进状态。正式部署前需将新增的 `rfqs` 集合应用到生产 D1 数据库，并部署启用 `zhichengxin-rfq` 插件的站点版本。

## 技术与运行

- **框架：** Astro 7 与 EmDash 1
- **运行环境：** Cloudflare Workers
- **数据库：** D1
- **媒体存储：** R2
- **管理后台：** `/_emdash/admin`

```bash
npm install
npm run dev
```

打开 `http://localhost:4321` 查看网站，打开 `http://localhost:4321/_emdash/admin` 初始化或管理内容。

常用命令：

```bash
npm run typecheck
npm run test:static
npm run build
npx emdash types
npm run deploy
```

首次安装时，EmDash 会应用 `seed/seed.json`。该种子保留模板的 `posts` 和 `pages`，并定义 `products`、`factory` 与 `rfqs` 模型及 11 款产品内容；`posts` 集合启用访客评论。已有数据库不会因修改 seed 自动迁移；本地开发环境可运行 `node scripts/enable-post-comments.mjs` 单独启用 `posts` 评论，或运行 `node scripts/install-catalog.mjs` 增量添加缺失模型、字段和内容并启用评论。这些脚本仅接受 localhost 地址；安装脚本会跳过已存在内容，不覆盖已有字段或内容。生产环境请通过 EmDash 管理后台或经审核的迁移流程更新 schema。

Seed 中 `content` 下的每条示例记录都必须有稳定且唯一的 `id`，即使记录已有 `slug` 也不能省略。修改种子后可运行 `npx emdash seed seed/seed.json --validate` 检查格式，再重新构建并部署 Worker；首次 setup 选用示例内容时会应用该种子。

## 可视化编辑

首页、产品中心、产品详情、定制、工厂、联系和说明页面的主要文案与图片使用 EmDash 字段；全站公用文案与公司资料集中在“全站公共内容”集合。开发模式保持动态渲染。部署后登录后台，打开前台左下角的 **Preview & edit**，或直接访问 `/_preview/`（首页）、`/_preview/products`（产品中心）等路径，再开启底部“编辑模式”，可选择已绑定的文字或图片进行编辑，并使用字段旁的批注入口。动态预览要求有效后台会话及编辑权限（role ≥ 30）；未登录会跳转到后台登录页，权限不足返回 403。预览 HTML 使用 `private, no-store`，并禁止搜索引擎索引；草稿权限仍由 EmDash 校验，预览前缀本身不授予权限。产品参数和图库等重复字段按整体绑定，可在后台编辑；导航菜单和询盘表单等未改造的控件仍通过对应的后台或代码维护。

页面初始字段与内容维护在 `seed/site-pages.json`，执行 `node scripts/prepare-visual-content.mjs` 可将新增字段合并到种子。已有本地数据库需要在开发服务器运行时执行 `node scripts/install-catalog.mjs`，增量创建缺失的 `site_` 集合、字段和初始记录。正式环境需先通过管理后台或经审核的迁移流程建立相同模型及内容，再部署代码；部署代码本身不会迁移已有数据库。

手机号显示在首页、联系页和全站页脚，可点击拨号；默认值为 `+86 13543625583`。要在已有数据库中通过后台编辑，请先增量添加全站公共内容的 `company_mobile` 字段并填写号码；旧的 WhatsApp 联系方式保持不变。

## 产品资料导入

产品资料来源为 `产品图/`：每个子文件夹名称为产品标题，`description.txt`（亦兼容 `description.text`）为完整描述，文件夹内图片按文件名自然排序，第一张作为主图，其余作为图库。当前目录包含 11 款产品、55 张图片：话筒线 3 款、乐器信号线 1 款、音箱线 6 款、DC 电源延长线 1 款。耐寒 PVC 线依据描述中的 speaker cable 归入音箱线。

```bash
node scripts/import-product-folders.mjs
node scripts/sync-products.mjs http://localhost:4322
```

第一条命令生成 `seed/catalog.json`、更新产品种子并将图片复制至 `public/media/products/`；原始文件保持完整。类目统一维护在 `seed/product-categories.json`，后台新增“产品类目”（`product_category`）下拉字段，前台优先读取此字段并兼容旧 `category` 字段。第二条命令仅同步本地 CMS，上传图片到媒体库，保存现有产品备份至 `.codex/`，创建或更新同 slug 产品，并将四条模板示例转为未发布；不会删除记录。实际端口以本项目开发服务器为准，避免连接其他项目。生产环境尚未同步，需在目标站点另行导入并部署。

将当前 11 款产品导入 Cloudflare 线上站点时，运行远程脚本；若当前 PowerShell 会话未设置 `EMDASH_TOKEN`，脚本会安全提示输入。Token 需要 `content:create`、`content:read`、`schema:read` 和 `media:upload` 权限；脚本不会输出或保存 Token，会校验身份、线上字段和本地图片，并按 slug 跳过已存在产品，不覆盖或删除线上内容。上传使用内容哈希去重，脚本可在中断后重新运行。

```powershell
$env:EMDASH_TOKEN = "ec_pat_本站API令牌"
.\scripts\import-products-remote.ps1
```

`node scripts/prepare-catalog.mjs` 可将当前目录重新合并至种子，保留菜单和工厂资料。当前资料未提供独立规格参数和 PDF，详情页不显示空参数表和默认 PDF 下载入口；旧模板 PDF 保留在 `public/specifications/`，不与新产品关联。

## Cloudflare 部署

```bash
npx wrangler login
npm run deploy
```

项目通过 `astro.config.mjs` 与 `wrangler.jsonc` 配置 Cloudflare Workers、D1 和 R2。首次部署前请按 [Cloudflare 部署文档](https://docs.emdashcms.com/deployment/cloudflare/) 完成账号、数据库和存储配置。

### 前台静态生成

`npm run build` 先构建 EmDash Worker，再启动临时的本机构建预览服务器，读取当前 D1 的已发布内容，生成前台 HTML 至 `dist/client/`。模板保留 SSR 供构建和动态预览使用，不使用 `getStaticPaths()`；公开浏览由 Cloudflare 静态资源服务直接返回文件，无需运行 CMS、查询 D1 或读取登录会话。无静态文件的公开路径返回静态 404，不回退到 SSR。

- 首页、产品、CMS 页面、文章、分类和标签均在构建时导出；文章分页使用独立数字路径，导出脚本会继续抓取后续页。
- 产品分类路径为 `/products/category/microphone` 等；旧的 `/products?category=...` 链接由浏览器跳转到新路径。
- 页面引用的内部 CMS 图片、响应式图片和 PDF 会复制到 `/_static-media/`；外部媒体保持原地址。后台媒体接口仍可用。
- `/_emdash/*`（后台、认证、询盘、评论等 API）、`/_image`、`/.well-known/*` 和 `/_preview/*` 保留动态处理。
- 评论列表点击 **Load comments** 时从 API 加载；评论表单仍调用 EmDash API，无需为新评论重新部署文章。
- 发布、修改、下架、菜单和全站设置变更，都需要再次执行 `npm run deploy` 才会更新公开 HTML 和静态媒体；目前未配置发布后自动构建。定时发布同样需要后续构建才能在静态前台生效。
- `sitemap.xml` 按实际导出的可索引页面生成，`robots.txt` 同步导出。页面内的 `noindex` 会被尊重。

构建通过 Wrangler 管理 API 下载 `wrangler.jsonc` 指定的生产 D1 普通表快照和 R2 媒体，在 `dist/.cms-snapshot-*` 的独立本地 D1/R2 中渲染，再导出前台。这避免了本机 remote bindings 代理的 D1 内部错误；不会使用开发数据库或旧静态文件代替生产内容。全文检索虚拟表及其内部表不参与快照，搜索接口仍由生产 Worker 提供。构建环境需要 Cloudflare 授权、D1 导出和 R2 读取权限；所有 ready 媒体均需下载，因此大型媒体库会增加构建时间。构建期间建议暂停内容编辑，避免 D1 与媒体之间的跨资源变更。

该流程要求 CMS 已完成初始化；全新 D1 需先完成 EmDash 初始化与迁移。快照仅写入临时本地存储，不写回生产；构建只检查 EmDash 迁移状态，不自动迁移生产数据库。导出结束或失败后清理快照；强制结束进程时可能留下含生产数据的临时目录，应在下次构建前检查并清理，勿上传分享。待迁移、快照下载失败、CMS 查询失败、媒体导出失败或页面异常均会终止 `npm run deploy`，不会继续发布。`seed` 仅用于安装与字段默认值，不作为数据库失败时的产品目录替代。

正式站点地址可通过 `SITE_URL` 或 `EMDASH_SITE_URL` 指定，供静态 SEO、站点地图和结构化数据使用；未设置时优先使用 CMS 的 `url`，再回退到当前项目的 `https://my-emdash-site.hanhuiwang0.workers.dev`。更换域名时必须更新此地址并重新构建。

```powershell
$env:SITE_URL = "https://你的正式域名"
npm run deploy
```

`npm run build:server` 仅构建动态 Worker，供排错使用，不产生完整静态前台。正式发布应使用 `npm run deploy`。构建成功后，`dist/static-site.json` 记录生成时间、公开页面清单和媒体数量；`npm run preview` 可预览部署产物。静态响应包含 `X-Site-Rendering: static`，动态预览包含 `X-Site-Rendering: preview`。

已构建 Worker 后，可执行 `node scripts/export-static.mjs --local`，使用本机 D1/R2 验证导出流程，结果标记为 `local-verification`；这不能替代线上内容验证。正式 `npm run deploy` 会重新构建并从配置的 CMS 导出，不复用这份本地验证产物。

`npm run preview:local` 在 `http://127.0.0.1:4323` 启动无需 Cloudflare 授权的本地产物预览（端口占用时自动顺延）。静态前台直接读取产物，后台和预览入口使用本地绑定；需要指定本地验证状态目录时设置 `STATIC_LOCAL_STATE`。本地数据库为空时，后台和动态预览不能代表线上内容，但已有静态页面仍可浏览。

`npm run verify:static` 检查导出页面的静态标记、本机地址残留及媒体文件完整性。启动带有效 CMS 本地绑定的预览后，可执行 `npm run verify:static -- http://127.0.0.1:4323`，同时检查静态首页、产品分类、静态 404、动态预览、构建入口封锁和健康接口。

静态化减少访客浏览产生的 Worker CPU 和内存工作量；后台、提交接口、动态预览以及已有每分钟维护 Cron 仍会运行。实际节省比例需结合 Cloudflare 线上指标衡量。

`wrangler.jsonc` 中 D1 的 `binding` 必须为 `DB`，R2 的 `binding` 必须为 `MEDIA`，与 `astro.config.mjs` 一致；实际数据库名称和存储桶名称分别填写在 `database_name` 和 `bucket_name`。修改后须重新构建并部署，已运行的本地开发服务器也须重启。可先执行 `npm run build` 和 `npx wrangler deploy --dry-run` 检查部署配置；dry-run 不会发布站点，也不验证远端资源访问权限。

## 内容与素材说明

产品目录、公司资料和英文页面内容位于 `seed/`、`src/data/` 与 `src/pages/`。媒体素材的来源与限制见[设计与素材说明](docs/设计与素材说明.md)。产品目录图片来自用户提供的 `产品图/`。首页“Behind every connection”区域使用 `zcx_factory_photos/` 提供的 10 张照片，发布副本位于 `public/media/factory/`，可通过左右箭头或触屏滑动查看；轮播图片由代码维护。关于页面的 “Factory tour” 展示 `zcx_4_factory_workshop_photos_hd/` 提供的 4 张工厂及车间照片，发布副本位于 `public/media/factory-tour/`。首页其他位置及工厂页面仍包含第三方参考图片，不代表员工或厂房实拍；网站不展示未经核实的证书或测试结果。
