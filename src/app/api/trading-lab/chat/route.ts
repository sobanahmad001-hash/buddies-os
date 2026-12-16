import { NextResponse } from "next/server";

// Deliberately return before authentication, database access or model calls.
export async function POST() {
  return NextResponse.json({ error: "Trading Lab chat is disabled" }, { status: 410, headers: { "Cache-Control": "no-store" } });
}

export const GET = POST;
export const PATCH = POST;
