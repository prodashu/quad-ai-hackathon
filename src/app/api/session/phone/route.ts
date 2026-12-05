import { getApi } from "@/lib/server";

export const POST = (req: Request) => getApi().phoneSession(req);
