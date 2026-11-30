import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { listPublicProductsByType, type ProductRow } from "@/lib/public-data";
import {
  buildLlmsFullTxt,
  type LlmsTechnicalDocumentInput,
} from "@/lib/seo/llms";

export const dynamic = "force-dynamic";

export async function GET() {
  let products: ProductRow[] = [];
  let technicalDocs: LlmsTechnicalDocumentInput[] = [];

  try {
    products = await listPublicProductsByType();
    if (products.length > 0) {
      const cookieStore = await cookies();
      const supabase = createClient(cookieStore);
      const { data } = await supabase
        .from("technical_documents")
        .select(
          "id, product_id, title, file_type, file_size_kb, requires_lead, file_url, storage_path",
        )
        .in(
          "product_id",
          products.map((p) => p.id),
        )
        .eq("requires_lead", false);

      if (Array.isArray(data)) {
        technicalDocs = data as LlmsTechnicalDocumentInput[];
      }
    }
  } catch {
    products = [];
    technicalDocs = [];
  }

  const body = buildLlmsFullTxt(products, undefined, technicalDocs);
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
