import { getApi } from "@/lib/server";

export async function GET(_req: Request, { params }: { params: Promise<{ callId: string }> }) {
  return getApi().callStatus((await params).callId);
}
