import { NextResponse } from "next/server";
import { getPublicContactChannels } from "@/lib/public-data";

export const dynamic = "force-dynamic";

export async function GET() {
  const channels = await getPublicContactChannels();
  return NextResponse.json(channels, {
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
