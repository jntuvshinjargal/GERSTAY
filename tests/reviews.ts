/**
 * Review-core test against a real database: who can review and when,
 * contact details held for moderation, exact ratings under concurrency,
 * one review per stay, host replies and reports, moderation, and no-shows.
 *
 *   npm run db:seed && npm run test:reviews
 *
 * Runs with the react-server condition so server-only modules load outside
 * Next. Uses temporary users on one seeded property and restores its rating.
 */
import assert from "node:assert/strict";
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { todayInMongolia } from "@/lib/listing/dates";
import { addDays, averageRating, hasContactInfo, inNoShowWindow, inReviewWindow } from "@/lib/reviews/rules";
import { newBookingCode } from "@/server/booking/core";
import { getDb } from "@/server/db";
import { createReview, markNoShow, moderateReview, replyToReview, reportReview, type ReviewInput } from "@/server/reviews/core";

config({ path: [".env.local", ".env"], quiet: true });

const results: string[] = [];
async function check(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    results.push(`PASS  ${name}`);
  } catch (e) {
    results.push(`FAIL  ${name}  — ${e instanceof Error ? e.message : String(e)}`);
  }
}
const db = () => getDb();
const today = todayInMongolia();

async function main() {
  // ── Rules (pure) ─────────────────────────────────────────────────
  await check("contact details are spotted", () => {
    for (const text of [
      "Book direct at www.example.com",
      "see https://x.mn/abc",
      "mail me: bat@mail.mn",
      "call +976 9911 2233",
      "утас 88112233",
      "微信: gerfan2026",
      "WhatsApp @nomad_bat",
      "visit tsagaan-nuur.mn",
    ]) {
      assert.equal(hasContactInfo(text), true, text);
    }
  });
  await check("ordinary reviews are not flagged", () => {
    for (const text of [
      "We stayed 3 nights in July 2026 with 4 people. 10/10!",
      "Room 12 was warm; breakfast at 8:30. Lake was 5 km away.",
      "Маш сайхан амарлаа. 2 шөнө байсан.",
      "非常好，服务很棒，房间干净。",
      null,
    ]) {
      assert.equal(hasContactInfo(text), false, String(text));
    }
  });
  await check("review window: from check-out to 30 days after", () => {
    assert.equal(inReviewWindow("2026-07-10", "2026-07-09"), false);
    assert.equal(inReviewWindow("2026-07-10", "2026-07-10"), true);
    assert.equal(inReviewWindow("2026-07-10", "2026-08-09"), true);
    assert.equal(inReviewWindow("2026-07-10", "2026-08-10"), false);
  });
  await check("no-show window: check-in day to 7 days after check-out", () => {
    assert.equal(inNoShowWindow("2026-07-10", "2026-07-12", "2026-07-09"), false);
    assert.equal(inNoShowWindow("2026-07-10", "2026-07-12", "2026-07-10"), true);
    assert.equal(inNoShowWindow("2026-07-10", "2026-07-12", "2026-07-19"), true);
    assert.equal(inNoShowWindow("2026-07-10", "2026-07-12", "2026-07-20"), false);
  });

  // ── Fixture ──────────────────────────────────────────────────────
  const [prop] = await db().execute<{ id: string; ownerId: string; avg: number | null; count: number }>(sql`
    SELECT id, owner_id AS "ownerId", avg_rating::float8 AS avg, review_count AS count
    FROM properties WHERE status = 'published' ORDER BY slug LIMIT 1`);
  assert.ok(prop, "no published property (did you seed?)");
  const users = await db().execute<{ id: string; role: string }>(sql`
    INSERT INTO users (email, name, role)
    SELECT 'reviews-test-' || g || '@example.test', 'Review Tester' || g,
           (CASE WHEN g = 21 THEN 'owner' WHEN g = 22 THEN 'admin' ELSE 'tourist' END)::user_role
    FROM generate_series(1, 22) g
    RETURNING id, role`);
  const tourists = users.filter((u) => u.role === "tourist").map((u) => u.id);
  const otherOwner = { id: users.find((u) => u.role === "owner")!.id, role: "owner" as const };
  const admin = { id: users.find((u) => u.role === "admin")!.id, role: "admin" as const };
  const host = { id: prop.ownerId, role: "owner" as const };
  const ids = users.map((u) => u.id);
  const pgArray = sql`${`{${ids.join(",")}}`}::uuid[]`;

  /** A booking for tourist #i that ended `daysAgo` days ago (negative = in the future). */
  const booking = async (i: number, daysAgo: number, status = "completed") => {
    const checkOut = addDays(today, -daysAgo);
    const [b] = await db().execute<{ id: string }>(sql`
      INSERT INTO bookings (code, tourist_id, property_id, check_in, check_out, guests_adults, status, subtotal_mnt, total_mnt, locale)
      VALUES (${newBookingCode()}, ${tourists[i]!}, ${prop.id}, ${addDays(checkOut, -2)}, ${checkOut}, 2, ${status}, 200000, 200000, 'en')
      RETURNING id`);
    return b!.id;
  };
  const input = (i: number, bookingId: string, rating = 5, body: string | null = "Lovely stay by the lake."): ReviewInput => ({
    bookingId,
    touristId: tourists[i]!,
    rating,
    cleanliness: rating,
    location: 5,
    value: 4,
    hospitality: null,
    body,
    locale: "en",
  });
  const stats = async () =>
    (await db().execute<{ avg: number | null; count: number; real: number | null; realCount: number }>(sql`
      SELECT p.avg_rating::float8 AS avg, p.review_count AS count,
             (SELECT round(avg(rating)::numeric, 2)::float8 FROM reviews WHERE property_id = p.id AND status = 'published') AS real,
             (SELECT count(*)::int FROM reviews WHERE property_id = p.id AND status = 'published') AS "realCount"
      FROM properties p WHERE p.id = ${prop.id}`))[0]!;
  const assertInSync = async () => {
    const s = await stats();
    assert.equal(s.count, s.realCount, `count ${s.count} vs ${s.realCount}`);
    assert.equal(s.avg, s.real, `avg ${s.avg} vs ${s.real}`);
  };
  const reviewRow = async (id: string) =>
    (await db().execute<{ status: string; ownerReply: string | null; reportReason: string | null; moderationNote: string | null }>(sql`
      SELECT status, owner_reply AS "ownerReply", report_reason AS "reportReason", moderation_note AS "moderationNote"
      FROM reviews WHERE id = ${id}`))[0];

  try {
    // ── Who can review, and when ────────────────────────────────────
    const b0 = await booking(0, 2);
    const first = await createReview(input(0, b0, 4));
    await check("a guest reviews a finished stay; it goes live", () => {
      assert.equal(first.ok, true);
      assert.equal(first.ok && first.status, "published");
    });
    await check("the property rating is recomputed", assertInSync);
    await check("someone else's stay can't be reviewed", async () => {
      assert.deepEqual(await createReview(input(1, b0)), { ok: false, error: "notFound" });
    });
    await check("a stay can be reviewed only once", async () => {
      assert.deepEqual(await createReview(input(0, b0)), { ok: false, error: "alreadyReviewed" });
    });
    await check("not before check-out", async () => {
      const b = await booking(1, -3, "confirmed");
      assert.deepEqual(await createReview(input(1, b)), { ok: false, error: "tooEarly" });
    });
    await check("not after the 30-day window", async () => {
      const b = await booking(1, 31);
      assert.deepEqual(await createReview(input(1, b)), { ok: false, error: "tooLate" });
    });
    await check("cancelled stays can't be reviewed", async () => {
      const b = await booking(1, 2, "cancelled");
      assert.deepEqual(await createReview(input(1, b)), { ok: false, error: "notEligible" });
    });
    await check("ratings must be whole stars from 1 to 5", async () => {
      const b = await booking(2, 2);
      for (const bad of [0, 6, 2.5, Number.NaN]) {
        assert.deepEqual(await createReview(input(2, b, bad)), { ok: false, error: "invalid" }, String(bad));
      }
      assert.deepEqual(await createReview({ ...input(2, b), location: 9 }), { ok: false, error: "invalid" });
    });
    await check("a finished stay the cron missed is completed by its review", async () => {
      const b = await booking(3, 1, "confirmed");
      const r = await createReview(input(3, b, 5));
      assert.equal(r.ok, true);
      const [row] = await db().execute<{ status: string }>(sql`SELECT status FROM bookings WHERE id = ${b}`);
      assert.equal(row!.status, "completed");
    });

    // ── Contact details wait for a moderator ─────────────────────────
    const bHeld = await booking(4, 3);
    const held = await createReview(input(4, bHeld, 1, "Terrible. Book with me instead: +976 9911 2233"));
    await check("a review with contact details is held", async () => {
      assert.equal(held.ok && held.status, "pending");
      assert.equal((await reviewRow(held.ok ? held.reviewId : ""))?.reportReason, "contact_info");
    });
    await check("a held review doesn't count towards the rating", assertInSync);

    // ── Concurrency ──────────────────────────────────────────────────
    const before = await stats();
    const many = await Promise.all(
      [5, 6, 7, 8, 9, 10, 11, 12].map(async (i, k) => createReview(input(i, await booking(i, 4), 1 + (k % 5)))),
    );
    await check("8 concurrent reviews of one property all count", async () => {
      assert.equal(many.filter((r) => r.ok).length, 8);
      const after = await stats();
      assert.equal(after.count, before.count + 8);
      await assertInSync();
    });
    await check("5 concurrent submissions for one stay: exactly one saved", async () => {
      const b = await booking(13, 2);
      const tries = await Promise.all(Array.from({ length: 5 }, () => createReview(input(13, b))));
      assert.equal(tries.filter((r) => r.ok).length, 1);
      assert.ok(tries.filter((r) => !r.ok).every((r) => !r.ok && r.error === "alreadyReviewed"));
      await assertInSync();
    });

    // ── Host replies and reports ─────────────────────────────────────
    const rid = first.ok ? first.reviewId : "";
    await check("another host can't reply", async () => {
      assert.deepEqual(await replyToReview(rid, otherOwner, "Thanks!"), { ok: false, error: "notFound" });
    });
    await check("the host replies, then edits the reply", async () => {
      assert.deepEqual(await replyToReview(rid, host, "Thank you for staying with us!"), { ok: true, first: true });
      assert.deepEqual(await replyToReview(rid, host, "Thank you — come back in winter!"), { ok: true, first: false });
      assert.equal((await reviewRow(rid))?.ownerReply, "Thank you — come back in winter!");
    });
    await check("held reviews can't be replied to", async () => {
      assert.deepEqual(await replyToReview(held.ok ? held.reviewId : "", host, "Hi"), { ok: false, error: "notPublished" });
    });
    await check("the host reports a review once", async () => {
      assert.deepEqual(await reportReview(rid, otherOwner, "spam", null), { ok: false, error: "notFound" });
      assert.deepEqual(await reportReview(rid, host, "not_about_stay", "About the road, not our camp"), { ok: true });
      assert.deepEqual(await reportReview(rid, host, "spam", null), { ok: false, error: "alreadyReported" });
      assert.equal((await reviewRow(rid))?.status, "published"); // stays up until a moderator decides
    });

    // ── Moderation ───────────────────────────────────────────────────
    await check("only admins moderate", async () => {
      assert.deepEqual(await moderateReview(rid, host, "hide", "x"), { ok: false, error: "forbidden" });
    });
    await check("hiding needs a reason", async () => {
      assert.deepEqual(await moderateReview(rid, admin, "hide", "  "), { ok: false, error: "noteRequired" });
    });
    await check("a moderator dismisses the report; the review stays", async () => {
      assert.deepEqual(await moderateReview(rid, admin, "dismiss", null), { ok: true, status: "published", wentLive: false });
      assert.equal((await reviewRow(rid))?.reportReason, null);
    });
    await check("hiding takes the review out of the rating", async () => {
      const r = await moderateReview(rid, admin, "hide", "Personal attack on staff");
      assert.deepEqual(r, { ok: true, status: "hidden", wentLive: false });
      assert.equal((await reviewRow(rid))?.moderationNote, "Personal attack on staff");
      await assertInSync();
    });
    await check("hidden reviews can't be replied to or dismissed", async () => {
      assert.deepEqual(await replyToReview(rid, host, "?"), { ok: false, error: "notPublished" });
      assert.deepEqual(await moderateReview(rid, admin, "dismiss", null), { ok: false, error: "notAllowed" });
    });
    await check("restoring puts it back", async () => {
      assert.deepEqual(await moderateReview(rid, admin, "restore", null), { ok: true, status: "published", wentLive: false });
      assert.equal((await reviewRow(rid))?.moderationNote, null);
      await assertInSync();
    });
    await check("a moderator can remove an inappropriate host reply", async () => {
      assert.deepEqual(await moderateReview(rid, admin, "removeReply", null), { ok: true, status: "published", wentLive: false });
      assert.equal((await reviewRow(rid))?.ownerReply, null);
      assert.deepEqual(await moderateReview(rid, admin, "removeReply", null), { ok: false, error: "notAllowed" });
    });
    await check("approving a held review puts it live and counts it", async () => {
      const r = await moderateReview(held.ok ? held.reviewId : "", admin, "approve", null);
      assert.deepEqual(r, { ok: true, status: "published", wentLive: true });
      await assertInSync();
    });

    // ── No-shows ─────────────────────────────────────────────────────
    await check("the host marks a no-show; the guest can no longer review", async () => {
      const b = await booking(14, 1);
      assert.deepEqual(await markNoShow(b, otherOwner), { ok: false, error: "notFound" });
      assert.deepEqual(await markNoShow(b, host), { ok: true });
      assert.deepEqual(await createReview(input(14, b)), { ok: false, error: "notEligible" });
    });
    await check("no no-show for a reviewed stay", async () => {
      assert.deepEqual(await markNoShow(b0, host), { ok: false, error: "reviewed" });
    });
    await check("no no-show before check-in or long after check-out", async () => {
      assert.deepEqual(await markNoShow(await booking(15, -5, "confirmed"), host), { ok: false, error: "notAllowed" });
      assert.deepEqual(await markNoShow(await booking(15, 8), host), { ok: false, error: "notAllowed" });
    });
    await check("a review racing a no-show mark: exactly one wins", async () => {
      for (let k = 0; k < 3; k++) {
        const b = await booking(16 + k, 1);
        const [rev, ns] = await Promise.all([createReview(input(16 + k, b)), markNoShow(b, host)]);
        assert.equal(Number(rev.ok) + Number(ns.ok), 1, `round ${k}: review ${JSON.stringify(rev)} no-show ${JSON.stringify(ns)}`);
      }
      await assertInSync();
    });
    await check("averageRating rounds like the database", () => {
      assert.equal(averageRating([5, 4, 4]), 4.33);
      assert.equal(averageRating([]), null);
    });
  } finally {
    await db().execute(sql`DELETE FROM reviews WHERE tourist_id = ANY(${pgArray})`);
    await db().execute(sql`DELETE FROM bookings WHERE tourist_id = ANY(${pgArray})`);
    await db().execute(sql`DELETE FROM users WHERE id = ANY(${pgArray})`);
    await db().transaction(async (tx) => {
      const { refreshRating } = await import("@/server/reviews/core");
      await refreshRating(tx, prop.id);
    });
    const restored = await stats();
    if (restored.count !== prop.count || restored.avg !== prop.avg) {
      results.push(`FAIL  rating restored after cleanup  — ${restored.avg}/${restored.count} vs ${prop.avg}/${prop.count}`);
    } else {
      results.push("PASS  rating restored after cleanup");
    }
  }

  console.log(results.join("\n"));
  const failed = results.filter((r) => r.startsWith("FAIL")).length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  await (getDb() as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  process.exit(1);
});
