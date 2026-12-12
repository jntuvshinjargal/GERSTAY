import { pgEnum } from "drizzle-orm/pg-core";

export const localeEnum = pgEnum("locale", ["en", "mn", "zh"]);
export const userRoleEnum = pgEnum("user_role", ["tourist", "owner", "admin"]);
export const verificationStatusEnum = pgEnum("verification_status", [
  "pending",
  "verified",
  "rejected",
]);
export const propertyTypeEnum = pgEnum("property_type", [
  "ger_camp",
  "hotel",
  "guesthouse",
  "hostel",
  "lodge",
  "homestay",
]);
export const propertyStatusEnum = pgEnum("property_status", [
  "draft",
  "pending_review",
  "published",
  "suspended",
]);
export const cancellationPolicyEnum = pgEnum("cancellation_policy", [
  "flexible",
  "moderate",
  "strict",
]);
export const bookingStatusEnum = pgEnum("booking_status", [
  "pending_payment",
  "confirmed",
  "cancelled",
  "expired",
  "completed",
  "no_show",
]);
export const paymentProviderEnum = pgEnum("payment_provider", ["qpay", "stripe", "socialpay"]);
export const paymentStatusEnum = pgEnum("payment_status", [
  "initiated",
  "pending",
  "succeeded",
  "failed",
  "refunded",
  "partially_refunded",
]);
export const refundStatusEnum = pgEnum("refund_status", ["pending", "succeeded", "failed"]);
export const spotCategoryEnum = pgEnum("spot_category", [
  "lake",
  "mountain",
  "waterfall",
  "desert",
  "steppe",
  "forest",
  "hot_spring",
  "historic",
  "viewpoint",
  "national_park",
]);
export const spotSourceEnum = pgEnum("spot_source", ["curated", "osm", "wikidata"]);
/** pending = held for a moderator (e.g. it contains contact details); hidden = removed by a moderator. */
export const reviewStatusEnum = pgEnum("review_status", ["published", "pending", "hidden"]);
/** Why a review was reported. "contact_info" is set automatically, the rest by hosts. */
export const reviewReportReasonEnum = pgEnum("review_report_reason", [
  "offensive",
  "personal_info",
  "not_about_stay",
  "spam",
  "other",
  "contact_info",
]);
