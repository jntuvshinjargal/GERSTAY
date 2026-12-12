/**
 * Resets demo data and seeds fictional properties, curated scenic spots,
 * a year of inventory and a few verified reviews.
 * Run: npm run db:seed   (destructive: truncates all app tables)
 */
import { randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as s from "../src/server/db/schema";
import { importOsmSpots } from "./osm-spots";
import { amenitySeed, hostReplies, propertySeed, reviewSnippets, spotSeed } from "./seed-data";

config({ path: [".env.local", ".env"], quiet: true });

export const DEMO_PASSWORD = "gerstay-demo";

const point = (lng: number, lat: number) =>
  sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)`;

const addDays = (isoDate: string, days: number) => {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const bookingCode = () =>
  "GS-" +
  Array.from(randomBytes(6), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed in production");

  const client = postgres(url, { max: 1, onnotice: () => {} });
  const db = drizzle(client, { schema: s });

  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`
        TRUNCATE users, sessions, accounts, verifications, owner_profiles, properties, property_translations, property_images,
          amenities, property_amenities, room_types, room_type_translations, inventory_days,
          bookings, booking_items, payments, refunds, webhook_events, reviews, favorites,
          scenic_spots, scenic_spot_translations, fx_rates
        RESTART IDENTITY CASCADE`);

      // ── Users ──────────────────────────────────────────────
      // Every demo account signs in with DEMO_PASSWORD (development only).
      const users = await tx
        .insert(s.users)
        .values([
          { email: "bat.host@example.com", name: "Bat-Erdene Dorj", role: "owner", preferredLocale: "mn", emailVerified: true },
          { email: "oyunaa.host@example.com", name: "Oyunaa Ganbold", role: "owner", preferredLocale: "en", emailVerified: true },
          { email: "traveller@example.com", name: "Demo Traveller", role: "tourist", preferredLocale: "en", emailVerified: true },
          { email: "wei.traveller@example.com", name: "Li Wei", role: "tourist", preferredLocale: "zh", preferredCurrency: "CNY", emailVerified: true },
          { email: "saraa.traveller@example.com", name: "Saraa Bold", role: "tourist", preferredLocale: "mn", emailVerified: true },
          { email: "admin@example.com", name: "GERSTAY Admin", role: "admin", emailVerified: true },
        ])
        .returning({ id: s.users.id, name: s.users.name, email: s.users.email });
      const passwordHash = await hashPassword(DEMO_PASSWORD);
      await tx.insert(s.accounts).values(
        users.map((u) => ({ userId: u.id, accountId: u.id, providerId: "credential", password: passwordHash })),
      );
      const [bat, oyunaa, ...tourists] = users;
      const travellers = tourists.slice(0, 3);

      await tx.insert(s.ownerProfiles).values([
        { userId: bat.id, businessName: "Steppe Hospitality LLC", verificationStatus: "verified" },
        { userId: oyunaa.id, businessName: "Blue Sky Stays LLC", verificationStatus: "verified" },
      ]);
      const owners = { bat: bat.id, oyunaa: oyunaa.id };

      // ── Amenities ──────────────────────────────────────────
      const amenityRows = await tx
        .insert(s.amenities)
        .values(amenitySeed)
        .returning({ id: s.amenities.id, code: s.amenities.code });
      const amenityId = Object.fromEntries(amenityRows.map((a) => [a.code, a.id]));

      // ── Properties, rooms, translations ────────────────────
      const locales = ["en", "mn", "zh"] as const;
      let reviewCursor = 0;
      /** Seeded stays were paid by QPay a fortnight before arrival. */
      const seedPayment = (bookingId: string, amount: number, checkIn: string) =>
        tx.insert(s.payments).values({
          bookingId,
          provider: "qpay",
          providerRef: `seed-${bookingId}`,
          providerPaymentId: `seed-pay-${bookingId}`,
          amount,
          currency: "MNT",
          status: "succeeded",
          idempotencyKey: `seed-${bookingId}`,
          paidAt: new Date(`${addDays(checkIn, -14)}T03:00:00Z`),
        });
      const seeded = new Map<string, { id: string; roomId: string; price: number; owner: "bat" | "oyunaa" }>();
      for (const [i, p] of propertySeed.entries()) {
        const [prop] = await tx
          .insert(s.properties)
          .values({
            ownerId: owners[p.owner],
            slug: p.slug,
            type: p.type,
            status: "published",
            location: point(p.lng, p.lat) as unknown as { x: number; y: number },
            aimag: p.aimag,
            soum: p.soum,
            city: p.city,
            starRating: p.stars,
            seasonStartMonth: p.season?.[0],
            seasonEndMonth: p.season?.[1],
            cancellationPolicy: p.policy,
            isFeatured: p.featured,
          })
          .returning({ id: s.properties.id });

        await tx.insert(s.propertyTranslations).values(
          locales.map((locale) => ({
            propertyId: prop.id,
            locale,
            name: p.name[locale],
            shortDescription: p.short[locale],
            description: p.short[locale],
          })),
        );

        await tx
          .insert(s.propertyAmenities)
          .values(p.amenities.map((code) => ({ propertyId: prop.id, amenityId: amenityId[code] })));

        const roomIds: string[] = [];
        for (const r of p.rooms) {
          const [room] = await tx
            .insert(s.roomTypes)
            .values({
              propertyId: prop.id,
              maxGuests: r.maxGuests,
              totalUnits: r.units,
              basePriceMnt: r.priceMnt,
              bedConfig: r.beds,
            })
            .returning({ id: s.roomTypes.id });
          roomIds.push(room.id);
          if (roomIds.length === 1) seeded.set(p.slug, { id: prop.id, roomId: room.id, price: r.priceMnt, owner: p.owner });
          await tx
            .insert(s.roomTypeTranslations)
            .values(locales.map((locale) => ({ roomTypeId: room.id, locale, name: r.name[locale] })));

          // A year of inventory. Off-season nights are not closed here:
          // availability = gerstay_in_season(...) AND NOT is_closed, so a
          // host who changes the season later needs no inventory rewrite.
          await tx.execute(sql`
            INSERT INTO inventory_days (room_type_id, date, units_total)
            SELECT ${room.id}::uuid, d::date, ${r.units}
            FROM generate_series(current_date, current_date + interval '364 days', interval '1 day') AS d`);
        }

        // Naadam festival (11–15 July) is peak season: +30% on open nights.
        await tx.execute(sql`
          UPDATE inventory_days i SET price_mnt = round(rt.base_price_mnt * 1.3)
          FROM room_types rt
          WHERE rt.id = i.room_type_id AND rt.property_id = ${prop.id}
            AND extract(month FROM i.date) = 7 AND extract(day FROM i.date) BETWEEN 11 AND 15
            AND gerstay_in_season(i.date, ${p.season?.[0] ?? null}::smallint, ${p.season?.[1] ?? null}::smallint)`);

        // ── Past completed stays with verified reviews ──────
        const reviewCount = 2 + (i % 3);
        for (let k = 0; k < reviewCount; k++) {
          const snippet = reviewSnippets[reviewCursor++ % reviewSnippets.length];
          const traveller = travellers[(i + k) % travellers.length];
          const nights = 2;
          const checkIn = `2026-0${6 + (k % 3)}-${String(5 + i * 2).padStart(2, "0")}`;
          const price = p.rooms[0].priceMnt;
          const [booking] = await tx
            .insert(s.bookings)
            .values({
              code: bookingCode(),
              touristId: traveller.id,
              propertyId: prop.id,
              checkIn,
              checkOut: addDays(checkIn, nights),
              guestsAdults: 2,
              status: "completed",
              subtotalMnt: price * nights,
              totalMnt: price * nights,
              locale: snippet.locale,
              guestContact: { name: traveller.name, email: traveller.email },
            })
            .returning({ id: s.bookings.id });
          await tx.insert(s.bookingItems).values({
            bookingId: booking.id,
            roomTypeId: roomIds[0],
            units: 1,
            nightlyPrices: Array.from({ length: nights }, (_, n) => ({
              date: addDays(checkIn, n),
              priceMnt: price,
            })),
            lineTotalMnt: price * nights,
          });
          await seedPayment(booking.id, price * nights, checkIn);
          await tx.insert(s.reviews).values({
            bookingId: booking.id,
            propertyId: prop.id,
            touristId: traveller.id,
            rating: snippet.rating,
            cleanliness: snippet.rating,
            location: 5,
            value: Math.max(3, snippet.rating - 1),
            hospitality: 5,
            body: snippet.body,
            locale: snippet.locale,
            // The host answered the oldest review of each stay.
            ...(k === 0 ? { ownerReply: hostReplies[p.owner === "bat" ? "mn" : "en"], ownerRepliedAt: new Date(`${addDays(checkIn, 4)}T10:00:00Z`) } : {}),
          });
        }
      }

      // ── Recent stays (relative to today) for the review flow ──
      // A stay that ended `daysAgo` days ago, 2 nights, paid and completed.
      const today = new Date().toISOString().slice(0, 10);
      const recentStay = async (slug: string, tourist: { id: string; name: string; email: string }, daysAgo: number, locale: "en" | "mn" | "zh") => {
        const prop = seeded.get(slug)!;
        const checkOut = addDays(today, -daysAgo);
        const checkIn = addDays(checkOut, -2);
        const [booking] = await tx
          .insert(s.bookings)
          .values({
            code: bookingCode(),
            touristId: tourist.id,
            propertyId: prop.id,
            checkIn,
            checkOut,
            guestsAdults: 2,
            status: "completed",
            subtotalMnt: prop.price * 2,
            totalMnt: prop.price * 2,
            locale,
            guestContact: { name: tourist.name, email: tourist.email },
          })
          .returning({ id: s.bookings.id });
        await tx.insert(s.bookingItems).values({
          bookingId: booking.id,
          roomTypeId: prop.roomId,
          units: 1,
          nightlyPrices: [0, 1].map((n) => ({ date: addDays(checkIn, n), priceMnt: prop.price })),
          lineTotalMnt: prop.price * 2,
        });
        await seedPayment(booking.id, prop.price * 2, checkIn);
        return { bookingId: booking.id, propertyId: prop.id };
      };
      const [traveller, wei, saraa] = travellers;
      // Waiting for a review from the demo traveller (and from Li Wei, in Chinese).
      await recentStay("tuul-river-boutique-hotel", traveller, 3, "en");
      await recentStay("karakorum-heritage-guesthouse", traveller, 12, "en");
      await recentStay("hustai-wild-horse-homestay", wei, 5, "zh");
      // Ended yesterday at one of Bat's camps: still inside the no-show window.
      await recentStay("turtle-rock-eco-ger-lodge", saraa, 1, "mn");
      // The moderation queue: a review held for contact details, and one a host reported.
      const heldStay = await recentStay("turtle-rock-eco-ger-lodge", traveller, 6, "en");
      await tx.insert(s.reviews).values({
        bookingId: heldStay.bookingId,
        propertyId: heldStay.propertyId,
        touristId: traveller.id,
        rating: 4,
        body: "Great camp! For the horse trek, message the guide directly on +976 8811 2233.",
        locale: "en",
        status: "pending",
        reportReason: "contact_info",
        reportedAt: new Date(),
      });
      const reportedStay = await recentStay("tuul-river-boutique-hotel", saraa, 8, "mn");
      await tx.insert(s.reviews).values({
        bookingId: reportedStay.bookingId,
        propertyId: reportedStay.propertyId,
        touristId: saraa.id,
        rating: 2,
        body: "Улаанбаатарын түгжрэл аймшигтай байлаа. Онгоцны буудлаас 2 цаг явсан.",
        locale: "mn",
        reportReason: "not_about_stay",
        reportNote: "This is about city traffic, not our hotel.",
        reportedAt: new Date(),
        reportedBy: oyunaa.id,
      });

      await tx.execute(sql`
        UPDATE properties p SET avg_rating = r.avg, review_count = r.cnt
        FROM (SELECT property_id, round(avg(rating)::numeric, 2) AS avg, count(*) AS cnt
              FROM reviews WHERE status = 'published' GROUP BY property_id) r
        WHERE r.property_id = p.id`);

      // ── Curated scenic spots ───────────────────────────────
      for (const spot of spotSeed) {
        const [row] = await tx
          .insert(s.scenicSpots)
          .values({
            location: point(spot.lng, spot.lat) as unknown as { x: number; y: number },
            category: spot.category,
            source: "curated",
            externalId: spot.key,
            bestSeason: spot.bestSeason,
            isFeatured: spot.featured,
          })
          .returning({ id: s.scenicSpots.id });
        await tx.insert(s.scenicSpotTranslations).values(
          locales.map((locale) => ({
            spotId: row.id,
            locale,
            name: spot.name[locale],
            description: spot.description[locale],
          })),
        );
      }

      // ── OpenStreetMap spots (scripts/data/osm-spots.json) ──
      // Curated spots above win; OSM duplicates of them are skipped.
      await importOsmSpots(tx);

      // ── Demo FX rates (illustrative values, not live) ──────
      await tx.execute(sql`
        INSERT INTO fx_rates (base, quote, date, rate) VALUES
          ('MNT', 'USD', current_date, 0.00029400),
          ('MNT', 'CNY', current_date, 0.00210000),
          ('MNT', 'EUR', current_date, 0.00027000)`);
    });

    const [counts] = await db.execute<Record<string, number>>(sql`
      SELECT (SELECT count(*) FROM properties)::int AS properties,
             (SELECT count(*) FROM room_types)::int AS room_types,
             (SELECT count(*) FROM inventory_days)::int AS inventory_days,
             (SELECT count(*) FROM reviews)::int AS reviews,
             (SELECT count(*) FROM scenic_spots)::int AS scenic_spots`);
    console.log("✓ seeded", counts);
    console.log(`  demo logins (password "${DEMO_PASSWORD}"): traveller@example.com, bat.host@example.com, admin@example.com`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
