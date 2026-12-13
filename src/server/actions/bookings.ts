"use server";

import { getLocale } from "next-intl/server";
import { revalidatePath } from "next/cache";
import QRCode from "qrcode";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { allow } from "@/server/rate-limit";
import { getCurrentUser } from "@/server/auth/session";
import { createHold, releaseExpiredHolds, type HoldError } from "@/server/booking/core";
import { cancelAndRefund, enabledProviders, startPayment, syncBookingPayments } from "@/server/payments/service";
import type { BankLink, ProviderId } from "@/server/payments/types";
import { getBooking } from "@/server/queries/bookings";
import type { BookingStatus } from "@/server/queries/dashboard";

// ── Reserve: create the hold ───────────────────────────────────────

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const holdSchema = z.object({
  propertyId: z.uuid(),
  roomTypeId: z.uuid(),
  checkIn: isoDate,
  checkOut: isoDate,
  guests: z.coerce.number().int().min(1).max(30),
  name: z.string().trim().min(2).max(120),
  email: z.email().max(200),
  phone: z
    .string()
    .trim()
    .max(40)
    .regex(/^[+\d\s()-]*$/)
    .optional()
    .transform((v) => v || undefined),
  requests: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || undefined),
});

export type HoldFormState = {
  error?: HoldError | "signIn" | "invalid" | "rateLimited";
  fields?: Partial<Record<"name" | "email" | "phone" | "requests", "invalid">>;
  /** What was typed, so the form keeps it (React resets the form after an action). */
  values?: Record<"name" | "email" | "phone" | "requests", string>;
};

export async function reserveAction(_prev: HoldFormState, form: FormData): Promise<HoldFormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "signIn" };
  if (user.role !== "tourist") return { error: "signIn" };

  const parsed = holdSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const fields: HoldFormState["fields"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if (key === "name" || key === "email" || key === "phone" || key === "requests") fields[key] = "invalid";
    }
    const typed = (k: string) => String(form.get(k) ?? "").slice(0, 500);
    const values = { name: typed("name"), email: typed("email"), phone: typed("phone"), requests: typed("requests") };
    return { error: "invalid", fields, values };
  }
  const v = parsed.data;
  if (!(await allow("hold", user.id))) return { error: "rateLimited", values: { name: v.name, email: v.email, phone: v.phone ?? "", requests: v.requests ?? "" } };
  const locale = (await getLocale()) as Locale;
  const result = await createHold({
    touristId: user.id,
    propertyId: v.propertyId,
    roomTypeId: v.roomTypeId,
    checkIn: v.checkIn,
    checkOut: v.checkOut,
    guests: v.guests,
    contact: { name: v.name, email: v.email, phone: v.phone },
    specialRequests: v.requests,
    locale,
  });
  if (!result.ok) return { error: result.error };
  revalidatePath("/[locale]/tourist", "layout");
  redirect({ href: `/checkout/${result.code}`, locale });
  return {};
}

// ── Checkout ───────────────────────────────────────────────────────

/** The signed-in traveller's own booking, or null. */
async function ownBooking(code: string) {
  const user = await getCurrentUser();
  if (!user) return null;
  const booking = await getBooking({ code }, (await getLocale()) as Locale);
  return booking && booking.touristId === user.id ? booking : null;
}

export type PayResult =
  | { ok: true; redirectUrl?: string; qr?: { svg: string; shortUrl?: string; links: BankLink[] } }
  | { ok: false; error: "notFound" | "notPayable" | "expired" | "unavailable" | "provider" };

export async function payAction(code: string, provider: ProviderId): Promise<PayResult> {
  if (!enabledProviders().includes(provider)) return { ok: false, error: "unavailable" };
  const booking = await ownBooking(code);
  if (!booking) return { ok: false, error: "notFound" };
  const started = await startPayment(booking.id, provider);
  if (!started.ok) return started;
  if (started.qr) {
    const svg = await QRCode.toString(started.qr.text, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
    return { ok: true, qr: { svg, shortUrl: started.qr.shortUrl, links: started.qr.links } };
  }
  return { ok: true, redirectUrl: started.redirectUrl };
}

/** Polled by the checkout page while the guest pays. */
export async function checkPaymentAction(code: string): Promise<{ status: BookingStatus | "notFound" }> {
  const booking = await ownBooking(code);
  if (!booking) return { status: "notFound" };
  if (booking.status === "pending_payment" || booking.status === "expired") {
    await syncBookingPayments(booking.id);
    // Payment checked first, so a last-second payment wins; then let a lapsed hold go.
    if (booking.holdExpiresAt && new Date(booking.holdExpiresAt) <= new Date()) await releaseExpiredHolds();
    const fresh = await getBooking({ id: booking.id }, booking.locale);
    if (fresh && fresh.status !== booking.status) revalidatePath("/[locale]/tourist", "layout");
    return { status: fresh?.status ?? "notFound" };
  }
  return { status: booking.status };
}

// ── Cancellation ───────────────────────────────────────────────────

export type CancelActionResult =
  | { ok: true; refundMnt: number; refund: "succeeded" | "pending" | "manual" | "failed" | null }
  | { ok: false; error: "notFound" | "notCancellable" | "tooLate" };

/** The traveller cancels their own booking (an unpaid hold or a paid stay). */
export async function cancelTripAction(code: string): Promise<CancelActionResult> {
  const booking = await ownBooking(code);
  if (!booking) return { ok: false, error: "notFound" };
  const result = await cancelAndRefund(booking.id, "guest");
  if (!result.ok) return result;
  revalidatePath("/[locale]/tourist", "layout");
  revalidatePath("/[locale]/owner", "layout");
  return { ok: true, refundMnt: result.refundMnt, refund: result.refund };
}

/** The host cancels a guest's booking; the guest is refunded in full. */
export async function hostCancelAction(code: string): Promise<CancelActionResult> {
  const user = await getCurrentUser();
  if (!user || (user.role !== "owner" && user.role !== "admin")) return { ok: false, error: "notFound" };
  const booking = await getBooking({ code }, (await getLocale()) as Locale);
  if (!booking || (booking.ownerId !== user.id && user.role !== "admin")) return { ok: false, error: "notFound" };
  if (booking.status !== "confirmed") return { ok: false, error: "notCancellable" };
  const result = await cancelAndRefund(booking.id, "host");
  if (!result.ok) return result;
  revalidatePath("/[locale]/owner", "layout");
  revalidatePath("/[locale]/tourist", "layout");
  return { ok: true, refundMnt: result.refundMnt, refund: result.refund };
}
