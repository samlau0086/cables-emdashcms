import { readFileSync, writeFileSync } from "node:fs";
import categories from "../seed/product-categories.json" with { type: "json" };
const seed = JSON.parse(readFileSync("seed/seed.json", "utf8"));
const catalog = JSON.parse(readFileSync("seed/catalog.json", "utf8"));
const field = (slug, label, type, extra = {}) => ({ slug, label, type, ...extra });
const imageRows = { subFields: [field("image", "Image", "image", { required: true })] };
const models = [
  { slug: "products", label: "Products", labelSingular: "Product", urlPattern: "/products/{slug}", supports: ["drafts","revisions","preview","search","seo"], fields: [
    field("title","Title","string",{ required:true,searchable:true }),
    field("category","Category","string"),
    field("product_category","产品类目","select",{validation:{options:categories.map(({id}) => id)}}),
    field("label","Category label","string"),field("code","Display code","string"),
    field("summary","Summary","text",{searchable:true}),field("application","Applications","string"),
    field("image","Reference image path","string"),field("alt","Reference image alt","string"),
    field("gallery","Reference image paths","json"),
    field("specifications","Configuration options","repeater",{validation:{subFields:[field("name","Parameter","string",{required:true}),field("value","Value","text",{required:true})]}}),
    field("featured_image","Product image","image"),
    field("gallery_images","Product gallery","repeater",{validation:imageRows}),
    field("specification_file","PDF specification sheet","file"),
    field("content","Additional product information","portableText")
  ]},
  { slug:"factory",label:"Factory documentation",labelSingular:"Factory document",supports:["drafts","revisions"],fields:[
    field("title","Title","string",{required:true}),field("content","Factory information & certification documents","portableText"),
    field("gallery","Workshop and warehouse photos","repeater",{validation:imageRows})
  ]}
];
for (const model of models) {
  const existing = seed.collections.find((c) => c.slug === model.slug);
  if (!existing) seed.collections.push(model);
  else if (model.slug === "products") {
    const category = model.fields.find((f) => f.slug === "category");
    const index = existing.fields.findIndex((f) => f.slug === "category");
    if (category && index >= 0) existing.fields[index] = category;
    const selection = model.fields.find((f) => f.slug === "product_category");
    if (!existing.fields.some((f) => f.slug === "product_category")) existing.fields.push(selection);
  }
}
seed.meta = { ...seed.meta, name:"Zhichengxin Wire & Cable",description:"专业音频线材及 OEM/ODM 制造商英文网站" };
seed.settings = { ...seed.settings,title:"ZHICHENGXIN",tagline:"Audio cables, made to your specification." };
seed.content.products = catalog.map(({slug,hasConfigurationSheet,...data}) => ({slug,status:"published",data:{...data,product_category:data.category}}));
seed.content.factory ??= [{id:"factory-info",slug:"our-factory",status:"published",data:{title:"Factory documentation",gallery:[]}}];
writeFileSync("seed/seed.json", JSON.stringify(seed,null,2)+"\n");
console.log(`已同步种子文件：${catalog.length} 个产品；保留原有文章、页面、菜单及工厂资料。`);
