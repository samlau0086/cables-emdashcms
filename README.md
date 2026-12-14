# 志成信音频线材网站

基于 Astro、EmDash CMS 和 Cloudflare Workers 构建的英文企业网站，为佛山市志成信线业有限公司展示专业音频线材、OEM/ODM 定制能力和询盘联系方式。

## 页面

| 页面 | 路径 | 内容 |
| --- | --- | --- |
| 首页 | `/` | 产品轮播、产品分类、制造与品控介绍、询盘表单 |
| 产品中心 | `/products` | 话筒线、乐器信号线、音箱线、DC 电源线及分类筛选 |
| 产品详情 | `/products/[slug]` | 产品图片、配置参数、询价入口和配置说明 PDF |
| Blog | `/blog` | Posts 文章列表，按发布日期倒序展示并支持游标分页 |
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
npm run build
npx emdash types
npm run deploy
```

首次安装时，EmDash 会应用 `seed/seed.json`。该种子保留模板的 `posts` 和 `pages`，并定义 `products`、`factory` 与 `rfqs` 模型及 11 款产品内容；`posts` 集合启用访客评论。已有数据库不会因修改 seed 自动迁移；本地开发环境可运行 `node scripts/enable-post-comments.mjs` 单独启用 `posts` 评论，或运行 `node scripts/install-catalog.mjs` 增量添加缺失模型、字段和内容并启用评论。这些脚本仅接受 localhost 地址；安装脚本会跳过已存在内容，不覆盖已有字段或内容。生产环境请通过 EmDash 管理后台或经审核的迁移流程更新 schema。

## 可视化编辑

首页、产品中心、产品详情、定制、工厂、联系和说明页面的主要文案与图片使用 EmDash 字段；全站公用文案与公司资料集中在“全站公共内容”集合。登录后台后访问页面，开启底部“编辑模式”，可选择已绑定的文字或图片进行编辑，并使用字段旁的批注入口。产品参数和图库等重复字段按整体绑定，可在后台编辑；导航菜单和询盘表单等未改造的控件仍通过对应的后台或代码维护。

页面初始字段与内容维护在 `seed/site-pages.json`，执行 `node scripts/prepare-visual-content.mjs` 可将新增字段合并到种子。已有本地数据库需要在开发服务器运行时执行 `node scripts/install-catalog.mjs`，增量创建缺失的 `site_` 集合、字段和初始记录。正式环境需先通过管理后台或经审核的迁移流程建立相同模型及内容，再部署代码；部署代码本身不会迁移已有数据库。

手机号显示在首页、联系页和全站页脚，可点击拨号；默认值为 `+86 13543625583`。要在已有数据库中通过后台编辑，请先增量添加全站公共内容的 `company_mobile` 字段并填写号码；旧的 WhatsApp 联系方式保持不变。

## 产品资料导入

产品资料来源为 `产品图/`：每个子文件夹名称为产品标题，`description.txt`（亦兼容 `description.text`）为完整描述，文件夹内图片按文件名自然排序，第一张作为主图，其余作为图库。当前目录包含 11 款产品、55 张图片：话筒线 3 款、乐器信号线 1 款、音箱线 6 款、DC 电源延长线 1 款。耐寒 PVC 线依据描述中的 speaker cable 归入音箱线。

```bash
node scripts/import-product-folders.mjs
node scripts/sync-products.mjs http://localhost:4322
```

第一条命令生成 `seed/catalog.json`、更新产品种子并将图片复制至 `public/media/products/`；原始文件保持完整。类目统一维护在 `seed/product-categories.json`，后台新增“产品类目”（`product_category`）下拉字段，前台优先读取此字段并兼容旧 `category` 字段。第二条命令仅同步本地 CMS，上传图片到媒体库，保存现有产品备份至 `.codex/`，创建或更新同 slug 产品，并将四条模板示例转为未发布；不会删除记录。实际端口以本项目开发服务器为准，避免连接其他项目。生产环境尚未同步，需在目标站点另行导入并部署。

`node scripts/prepare-catalog.mjs` 可将当前目录重新合并至种子，保留菜单和工厂资料。当前资料未提供独立规格参数和 PDF，详情页不显示空参数表和默认 PDF 下载入口；旧模板 PDF 保留在 `public/specifications/`，不与新产品关联。

## Cloudflare 部署

```bash
npx wrangler login
npm run deploy
```

项目通过 `astro.config.mjs` 与 `wrangler.jsonc` 配置 Cloudflare Workers、D1 和 R2。首次部署前请按 [Cloudflare 部署文档](https://docs.emdashcms.com/deployment/cloudflare/) 完成账号、数据库和存储配置。

## 内容与素材说明

产品目录、公司资料和英文页面内容位于 `seed/`、`src/data/` 与 `src/pages/`。媒体素材的来源与限制见[设计与素材说明](docs/设计与素材说明.md)。产品目录图片来自用户提供的 `产品图/`，首页及工厂页面仍包含第三方参考图片，不代表员工或厂房实拍；网站不展示未经核实的证书或测试结果。
