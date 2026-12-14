import { NextResponse } from "next/server";
import { requireAdminRoleFromBearerToken } from "@/app/api/admin/_lib/auth";
import { authErrorStatus, jsonError } from "@/app/api/admin/_lib/http";
import { getBackendUrl } from "@/lib/backend-url";

/**
 * The forms library (Gus, 14 Dec 2026): the Forms tab of the Permit rules page talks to approvai-api through here, with
 * the signed-in admin's own token. The API holds the forms and checks the admin role again; this only passes the call
 * on. Only the calls the tab makes are let through.
 */
const ALLOWED: { method: "GET" | "POST"; path: RegExp }[] = [
  { method: "GET", path: /^$/ },
  { method: "POST", path: /^$/ },
  { method: "POST", path: /^check$/ },
  { method: "POST", path: /^[0-9a-f-]{36}\/(approve|reject)$/i },
  { method: "GET", path: /^[0-9a-f-]{36}\/file$/i },
];

async function pass(req: Request, method: "GET" | "POST", parts: string[] | undefined) {
  const path = (parts ?? []).join("/");
  try {
    const authorization = req.headers.get("authorization");
    await requireAdminRoleFromBearerToken(authorization);
    if (!ALLOWED.some((a) => a.method === method && a.path.test(path))) {
      return jsonError("Not found.", 404);
    }
    const res = await fetch(`${getBackendUrl()}/admin/permit-forms${path ? `/${path}` : ""}`, {
      method,
      headers: { Authorization: authorization as string, "Content-Type": "application/json" },
      body: method === "POST" ? (await req.text()) || "{}" : undefined,
      cache: "no-store",
    });
    const body = (await res.json().catch(() => ({}))) as { detail?: unknown };
    if (!res.ok) {
      // The API's own words ("That link is not on a government's own site...") are written for the admin: show them.
      const detail = typeof body.detail === "string" ? body.detail : "The forms service could not do that.";
      console.error(`permit-forms proxy: ${method} /${path} answered ${res.status}: ${detail}`);
      return jsonError(detail, res.status);
    }
    return NextResponse.json(body);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error(`permit-forms proxy: ${method} /${path} failed: ${message}`);
    return jsonError(message, authErrorStatus(message));
  }
}

export async function GET(req: Request, ctx: { params: Promise<{ path?: string[] }> }) {
  return pass(req, "GET", (await ctx.params).path);
}

export async function POST(req: Request, ctx: { params: Promise<{ path?: string[] }> }) {
  return pass(req, "POST", (await ctx.params).path);
}
