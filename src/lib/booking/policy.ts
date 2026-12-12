/**
 * Booking rules shared by the server (holds, refunds) and pages (what the
 * guest is told). Pure functions, no I/O.
 */

/** Unpaid bookings hold their rooms for this long. */
export const HOLD_MINUTES = 15;

/** A traveller can have this many unpaid bookings at once (stops room squatting). */
export const MAX_OPEN_HOLDS = 3;

export type CancellationPolicy = "flexible" | "moderate" | "strict";

/**
 * Matches the wording in messages (Listing.policy.*):
 * - flexible: full refund up to 24 hours before arrival
 * - moderate: full refund up to 5 days before arrival
 * - strict:   50% refund up to 14 days before arrival
 * After the deadline nothing is refunded.
 */
export const policyRules: Record<CancellationPolicy, { hoursBefore: number; percent: number }> = {
  flexible: { hoursBefore: 24, percent: 100 },
  moderate: { hoursBefore: 5 * 24, percent: 100 },
  strict: { hoursBefore: 14 * 24, percent: 50 },
};

/** Arrival as an instant: check-in date at the property's check-in time, Mongolia time (UTC+8, no DST). */
export function arrivalInstant(checkIn: string, checkInTime = "14:00"): Date {
  return new Date(`${checkIn}T${checkInTime.slice(0, 5)}:00+08:00`);
}

export type RefundQuote = {
  /** Last moment the refund below applies (ISO). */
  deadline: string;
  /** Percent of the total refunded if cancelled now. */
  percent: number;
  amountMnt: number;
  /** False once the guest has arrived: bookings can't be cancelled then. */
  cancellable: boolean;
};

/** What the guest gets back if they cancel at `now`. */
export function refundQuote(
  policy: CancellationPolicy,
  totalMnt: number,
  checkIn: string,
  checkInTime: string,
  now = new Date(),
): RefundQuote {
  const rule = policyRules[policy];
  const arrival = arrivalInstant(checkIn, checkInTime);
  const deadline = new Date(arrival.getTime() - rule.hoursBefore * 3_600_000);
  const percent = now <= deadline ? rule.percent : 0;
  return {
    deadline: deadline.toISOString(),
    percent,
    amountMnt: Math.floor((totalMnt * percent) / 100),
    cancellable: now < arrival,
  };
}
