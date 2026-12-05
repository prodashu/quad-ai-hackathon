import { getApi } from "@/lib/server";

export async function GET(req: Request, { params }: { params: Promise<{ callId: string }> }) {
  return getApi().captions(req, (await params).callId);
}
