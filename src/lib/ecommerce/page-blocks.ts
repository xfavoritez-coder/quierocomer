/** Bloques de contenido para páginas personalizadas del ecommerce.
 *  Se guardan como JSON array en EcommercePage.content. */

export interface TextBlock {
  type: "text";
  id: string;
  data: { heading?: string; body?: string };
}

export interface ImageBlock {
  type: "image";
  id: string;
  data: { url: string; caption?: string; alt?: string };
}

export interface CtaButtonBlock {
  type: "cta_button";
  id: string;
  data: { label: string; url: string; style?: "primary" | "outline" };
}

export interface GalleryBlock {
  type: "gallery";
  id: string;
  data: { images: { url: string; caption?: string }[]; columns?: 2 | 3 | 4 };
}

export interface EmbedBlock {
  type: "embed";
  id: string;
  data: { url: string; height?: number };
}

export interface SeparatorBlock {
  type: "separator";
  id: string;
  data: Record<string, never>;
}

export type PageBlock = TextBlock | ImageBlock | CtaButtonBlock | GalleryBlock | EmbedBlock | SeparatorBlock;

export interface EcommercePageData {
  id: string;
  slug: string;
  title: string;
  pageType: "external_link" | "content";
  externalUrl: string | null;
  content: PageBlock[];
  position: number;
  published: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  ogImageUrl: string | null;
}
