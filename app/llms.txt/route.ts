import { NextResponse } from "next/server";
import { listPublicProductsByType, type ProductRow } from "@/lib/public-data";
import { buildLlmsTxt } from "@/lib/seo/llms";

export const dynamic = "force-dynamic";

export async function GET() {
  let products: ProductRow[] = [];
  try {
    products = await listPublicProductsByType();
  } catch {
    products = [];
  }

  const body = buildLlmsTxt(products);
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
