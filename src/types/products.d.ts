import type { PortableTextBlock } from "emdash";
declare module "emdash" {
  interface EmDashCollections {
    products: {
      id: string; slug: string | null; status: string; title: string;
      category?: string; summary?: string; application?: string; image?: string; alt?: string;
      gallery?: unknown; specifications?: unknown;
      featured_image?: { id: string; src?: string; alt?: string };
      gallery_images?: { image: { id: string; src?: string; alt?: string } }[];
      specification_file?: { src?: string; url?: string; provider?: string; meta?: Record<string, unknown> };
      content?: PortableTextBlock[];
    };
  }
}
