import { getApi } from "@/lib/server";

export const GET = () => getApi().health();
