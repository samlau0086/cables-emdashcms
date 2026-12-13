import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { parse } from "@astrojs/compiler-rs";

// 一次性将现有模板的静态内容迁入字段；再次执行时只同步种子，不重新编号。
const output = "seed/site-pages.json";
const pages = existsSync(output) ? JSON.parse(readFileSync(output, "utf8")) : {};
  const sources = [
    ["home", "首页", "src/pages/index.astro"],
    ["about", "关于工厂", "src/pages/about.astro"],
    ["customization", "OEM/ODM", "src/pages/customization.astro"],
    ["contact", "联系我们", "src/pages/contact.astro"],
    ["products", "产品中心", "src/pages/products/index.astro"],
    ["shared", "全站公共内容", "src/layouts/Base.astro"],
    ["process", "生产流程", "src/components/Process.astro"],
    ["privacy", "隐私声明", "src/pages/privacy.astro"],
    ["credits", "图片来源", "src/pages/image-credits.astro"],
    ["product_detail", "产品详情公共文案", "src/pages/products/[slug].astro"],
  ];
  const textTags = new Set(["h1", "h2", "h3", "h4", "p", "li", "small", "strong", "span", "a", "button", "address"]);
  for (const [name, label, file] of sources) {
    if (pages[name]) continue;
    const source = readFileSync(file, "utf8");
    const { ast } = parse(source);
    const changes = [];
    const fields = [];
    const data = { title: label };
    let textIndex = 0;
    let imageIndex = 0;
    const addText = (value) => {
      const key = `text_${++textIndex}`;
      data[key] = value;
      fields.push({ slug: key, label: `${textIndex}. ${value.slice(0, 50)}`, type: "text" });
      return key;
    };
    const attr = (element, key) => element.attributes.find((a) => a.name?.name === key);
    function visit(node, blocked = false) {
      if (!node || typeof node !== "object") return;
      if (node.type === "JSXElement") {
        const opening = node.openingElement;
        const tag = opening.name.name;
        const className = attr(opening, "class")?.value?.value ?? "";
        blocked ||= ["script", "style", "head", "nav"].includes(tag)
          || /breadcrumbs|carousel-position|carousel-controls|carousel-dots/.test(className);
        if (!blocked && tag === "img" && attr(opening, "src")?.value?.type === "Literal") {
          const key = `image_${++imageIndex}`;
          data[key] = { provider: "external", id: "", src: attr(opening, "src").value.value, alt: attr(opening, "alt")?.value?.value ?? "" };
          fields.push({ slug: key, label: `图片 ${imageIndex}：${data[key].alt}`, type: "image" });
          const kept = opening.attributes.filter((a) => !["src", "alt"].includes(a.name?.name))
            .map((a) => ["width", "height"].includes(a.name?.name)
              ? `${a.name.name}={${Number(a.value.value)}}` : source.slice(a.start, a.end)).join(" ");
          changes.push({ start: node.start, end: node.end,
            value: `<CmsImage ${kept} image={copy.image("${key}")} {...copy.edit("${key}")} />` });
          return;
        }
        const simple = node.children?.every((child) => child.type === "JSXText"
          || (child.type === "JSXElement" && child.openingElement.name.name === "br"));
        if (!blocked && textTags.has(tag) && simple && node.closingElement) {
          const text = node.children.map((child) => child.type === "JSXText" ? child.value : "\n").join("").trim();
          if (/[a-zA-Z]{3}/.test(text)) {
            const key = addText(text);
            changes.push({ start: opening.end - 1, end: opening.end - 1,
              value: ` data-cms-copy {...copy.edit("${key}")}` });
            changes.push({ start: opening.end, end: node.closingElement.start, value: `{copy.text("${key}")}` });
            return;
          }
        }
        // 图标或计数旁的文字独立绑定，避免编辑时把图标计入字段值。
        if (!blocked && textTags.has(tag)) {
          for (const child of node.children ?? []) {
            if (child.type === "JSXText" && /[a-zA-Z]{3}/.test(child.value)) {
              const key = addText(child.value.trim());
              changes.push({ start: child.start, end: child.end,
                value: `<span data-cms-copy {...copy.edit("${key}")}>{copy.text("${key}")}</span>` });
            }
          }
        }
      }
      for (const [key, value] of Object.entries(node)) {
        if (["openingElement", "closingElement", "frontmatter", "attributes"].includes(key)) continue;
        if (Array.isArray(value)) value.forEach((child) => visit(child, blocked));
        else if (value && typeof value === "object") visit(value, blocked);
      }
    }
    ast.body.forEach((node) => visit(node));
    const importPath = file.includes("/products/") ? "../../data/site-pages" : "../data/site-pages";
    const frontmatterEnd = source.indexOf("---", 3);
    changes.push({ start: frontmatterEnd, end: frontmatterEnd, value:
      `import { getSitePage } from "${importPath}";\n${imageIndex ? 'import { Image as CmsImage } from "emdash/ui";\n' : ""}const copy = await getSitePage("${name}");\nif (Astro.cache?.enabled) Astro.cache.set(copy.cacheHint);\n` });
    let transformed = source;
    for (const change of changes.sort((a, b) => b.start - a.start)) {
      transformed = transformed.slice(0, change.start) + change.value + transformed.slice(change.end);
    }
    writeFileSync(file, transformed);
    pages[name] = { collection: `site_${name}`, label, fields, data };
  }
// 动态列表使用独立字段，避免将嵌套路径误当成可直接保存的字段。
function literal(node) {
  if (node.type === "Literal") return node.value;
  if (node.type === "ArrayExpression") return node.elements.map(literal);
  if (node.type === "ObjectExpression") return Object.fromEntries(
    node.properties.map((property) => [property.key.name ?? property.key.value, literal(property.value)]),
  );
  throw new Error(`不支持的静态内容类型：${node.type}`);
}
const companyAst = parse(`---\n${readFileSync("src/data/company.ts", "utf8")}\n---`).ast;
const companyValues = Object.fromEntries(companyAst.frontmatter.program.body
  .flatMap((node) => node.declaration?.declarations ?? [])
  .map((declaration) => [declaration.id.name, literal(declaration.init)]));
const { company, capabilities } = companyValues;
function addField(page, key, value, type = "text") {
  if (Object.hasOwn(page.data, key)) return;
  page.fields.push({ slug: key, label: type === "image" ? key : String(value).slice(0, 60), type });
  page.data[key] = value;
}
for (const [key, value] of Object.entries(company)) addField(pages.shared, `company_${key}`, value);
capabilities.forEach((row, index) => {
  for (const [key, value] of Object.entries(row)) addField(pages.customization, `capability_${index}_${key}`, value);
});
const processAst = parse(readFileSync("src/components/Process.astro", "utf8")).ast;
const stepDeclaration = processAst.frontmatter.program.body
  .flatMap((node) => node.declarations ?? []).find((node) => node.id.name === "steps");
if (stepDeclaration?.init.type === "ArrayExpression" && stepDeclaration.init.elements[0]?.type === "ObjectExpression") {
  stepDeclaration.init.elements.forEach((element, index) => {
    const row = Object.fromEntries(element.properties.map((p) => [p.key.name, p.value.value]));
    addField(pages.process, `step_${index}_title`, row.title);
    addField(pages.process, `step_${index}_body`, row.body);
    addField(pages.process, `step_${index}_image`, { provider: "external", id: "", src: row.image, alt: row.alt }, "image");
  });
}
writeFileSync(output, JSON.stringify(pages, null, 2) + "\n");
const seed = JSON.parse(readFileSync("seed/seed.json", "utf8"));
for (const page of Object.values(pages)) {
  const existing = seed.collections.find((c) => c.slug === page.collection);
  if (!existing) {
    seed.collections.push({
      slug: page.collection, label: page.label, labelSingular: page.label,
      supports: ["drafts", "revisions"],
      fields: [{ slug: "title", label: "名称", type: "string", required: true }, ...page.fields],
    });
  }
  else for (const field of page.fields) {
    if (!existing.fields.some((f) => f.slug === field.slug)) existing.fields.push(field);
  }
  seed.content[page.collection] ??= [{ slug: "content", status: "published", data: {} }];
  seed.content[page.collection][0].data = { ...page.data, ...seed.content[page.collection][0].data };
}
writeFileSync("seed/seed.json", JSON.stringify(seed, null, 2) + "\n");
console.log("页面内容模型与种子已同步。");
