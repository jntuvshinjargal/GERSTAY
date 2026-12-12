import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/server/auth";

const handler = (req: Request) => toNextJsHandler(getAuth())[req.method as "GET" | "POST"](req);

export const GET = handler;
export const POST = handler;
