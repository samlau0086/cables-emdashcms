# 志成信音频线材网站

基于 Astro、EmDash CMS 和 Cloudflare Workers 构建的英文企业网站，为佛山市志成信线业有限公司展示专业音频线材、OEM/ODM 定制能力和询盘联系方式。

## 页面

| 页面 | 路径 | 内容 |
| --- | --- | --- |
| 首页 | `/` | 产品轮播、产品分类、制造与品控介绍、询盘表单 |
| 产品中心 | `/products` | 话筒线、音频信号线、音箱线、定制线束及分类筛选 |
| 产品详情 | `/products/[slug]` | 产品图片、配置参数、询价入口和配置说明 PDF |
| OEM/ODM | `/customization` | 导体、屏蔽、插头、长度、颜色、品牌及包装定制 |
| 关于工厂 | `/about` | 公司简介、生产说明、工厂资料图库 |
| 联系我们 | `/contact` | 询盘表单、地址、邮箱和 WhatsApp |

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

首次安装时，EmDash 会应用 `seed/seed.json`。该种子保留模板的 `posts` 和 `pages`，并定义 `products`、`factory` 与 `rfqs` 模型及四条初始产品内容。已有数据库不会因修改 seed 自动迁移；本地开发环境可运行 `node scripts/install-catalog.mjs` 增量添加缺失模型、字段和内容（包括 `rfqs` 集合）。脚本会跳过已存在项目，不覆盖现有内容。生产环境请通过 EmDash 管理后台或经审核的迁移流程更新 schema。

## 可视化编辑

首页、产品中心、产品详情、定制、工厂、联系和说明页面的主要文案与图片使用 EmDash 字段；全站公用文案与公司资料集中在“全站公共内容”集合。登录后台后访问页面，开启底部“编辑模式”，可选择已绑定的文字或图片进行编辑，并使用字段旁的批注入口。产品参数和图库等重复字段按整体绑定，可在后台编辑；导航菜单和询盘表单等未改造的控件仍通过对应的后台或代码维护。

页面初始字段与内容维护在 `seed/site-pages.json`，执行 `node scripts/prepare-visual-content.mjs` 可将新增字段合并到种子。已有本地数据库需要在开发服务器运行时执行 `node scripts/install-catalog.mjs`，增量创建缺失的 `site_` 集合、字段和初始记录。正式环境需先通过管理后台或经审核的迁移流程建立相同模型及内容，再部署代码；部署代码本身不会迁移已有数据库。

`seed/catalog.json` 是初始产品目录来源；`node scripts/prepare-catalog.mjs` 将其合并至 seed。产品 PDF 位于 `public/specifications/`，可用 `python scripts/generate-specifications.py` 重新生成。PDF 是询价配置说明，不代表已验证的电气规格书。

## Cloudflare 部署

```bash
npx wrangler login
npm run deploy
```

项目通过 `astro.config.mjs` 与 `wrangler.jsonc` 配置 Cloudflare Workers、D1 和 R2。首次部署前请按 [Cloudflare 部署文档](https://docs.emdashcms.com/deployment/cloudflare/) 完成账号、数据库和存储配置。

## 内容与素材说明

产品目录、公司资料和英文页面内容位于 `seed/`、`src/data/` 与 `src/pages/`。媒体素材的来源与限制见[设计与素材说明](docs/设计与素材说明.md)。当前展示照片是第三方参考图片，不是志成信产品、员工或厂房实拍；网站不展示未经核实的证书或测试结果。
