import { getApi } from "@/lib/server";

export const dynamic = "force-dynamic";
export const GET = () => getApi().family();
