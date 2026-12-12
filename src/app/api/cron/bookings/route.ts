import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { completeFinishedStays, releaseExpiredHolds } from "@/server/booking/core";

// Run every minute by a scheduler (Vercel Cron, systemd timer, …):
//   GET /api/cron/bookings  with  Authorization: Bearer $CRON_SECRET
// Expires unpaid holds and completes stays whose check-out day has come.
// Holds are also released whenever someone books, so a missed run never
// blocks rooms for long.

function authorized(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const [expired, completed] = [await releaseExpiredHolds(), await completeFinishedStays()];
  return NextResponse.json({ expired, completed });
}
