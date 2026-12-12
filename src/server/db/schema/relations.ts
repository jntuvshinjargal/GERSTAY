import { relations } from "drizzle-orm";
import { bookingItems, bookings } from "./bookings";
import { payments, refunds } from "./payments";
import {
  amenities,
  properties,
  propertyAmenities,
  propertyImages,
  propertyTranslations,
  roomTypes,
  roomTypeTranslations,
} from "./properties";
import { inventoryDays } from "./inventory";
import { favorites, reviews } from "./reviews";
import { scenicSpots, scenicSpotTranslations } from "./spots";
import { accounts, ownerProfiles, sessions, users } from "./users";

export const usersRelations = relations(users, ({ one, many }) => ({
  ownerProfile: one(ownerProfiles, { fields: [users.id], references: [ownerProfiles.userId] }),
  sessions: many(sessions),
  accounts: many(accounts),
  bookings: many(bookings),
  reviews: many(reviews),
  favorites: many(favorites),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const accountsRelations = relations(accounts, ({ one }) => ({
  user: one(users, { fields: [accounts.userId], references: [users.id] }),
}));

export const ownerProfilesRelations = relations(ownerProfiles, ({ one, many }) => ({
  user: one(users, { fields: [ownerProfiles.userId], references: [users.id] }),
  properties: many(properties),
}));

export const propertiesRelations = relations(properties, ({ one, many }) => ({
  owner: one(ownerProfiles, { fields: [properties.ownerId], references: [ownerProfiles.userId] }),
  translations: many(propertyTranslations),
  images: many(propertyImages),
  amenities: many(propertyAmenities),
  roomTypes: many(roomTypes),
  bookings: many(bookings),
  reviews: many(reviews),
}));

export const propertyTranslationsRelations = relations(propertyTranslations, ({ one }) => ({
  property: one(properties, { fields: [propertyTranslations.propertyId], references: [properties.id] }),
}));

export const propertyImagesRelations = relations(propertyImages, ({ one }) => ({
  property: one(properties, { fields: [propertyImages.propertyId], references: [properties.id] }),
}));

export const propertyAmenitiesRelations = relations(propertyAmenities, ({ one }) => ({
  property: one(properties, { fields: [propertyAmenities.propertyId], references: [properties.id] }),
  amenity: one(amenities, { fields: [propertyAmenities.amenityId], references: [amenities.id] }),
}));

export const roomTypesRelations = relations(roomTypes, ({ one, many }) => ({
  property: one(properties, { fields: [roomTypes.propertyId], references: [properties.id] }),
  translations: many(roomTypeTranslations),
  inventory: many(inventoryDays),
}));

export const roomTypeTranslationsRelations = relations(roomTypeTranslations, ({ one }) => ({
  roomType: one(roomTypes, { fields: [roomTypeTranslations.roomTypeId], references: [roomTypes.id] }),
}));

export const inventoryDaysRelations = relations(inventoryDays, ({ one }) => ({
  roomType: one(roomTypes, { fields: [inventoryDays.roomTypeId], references: [roomTypes.id] }),
}));

export const bookingsRelations = relations(bookings, ({ one, many }) => ({
  tourist: one(users, { fields: [bookings.touristId], references: [users.id] }),
  property: one(properties, { fields: [bookings.propertyId], references: [properties.id] }),
  items: many(bookingItems),
  payments: many(payments),
  review: one(reviews),
}));

export const bookingItemsRelations = relations(bookingItems, ({ one }) => ({
  booking: one(bookings, { fields: [bookingItems.bookingId], references: [bookings.id] }),
  roomType: one(roomTypes, { fields: [bookingItems.roomTypeId], references: [roomTypes.id] }),
}));

export const paymentsRelations = relations(payments, ({ one, many }) => ({
  booking: one(bookings, { fields: [payments.bookingId], references: [bookings.id] }),
  refunds: many(refunds),
}));

export const refundsRelations = relations(refunds, ({ one }) => ({
  payment: one(payments, { fields: [refunds.paymentId], references: [payments.id] }),
}));

export const reviewsRelations = relations(reviews, ({ one }) => ({
  booking: one(bookings, { fields: [reviews.bookingId], references: [bookings.id] }),
  property: one(properties, { fields: [reviews.propertyId], references: [properties.id] }),
  tourist: one(users, { fields: [reviews.touristId], references: [users.id] }),
}));

export const favoritesRelations = relations(favorites, ({ one }) => ({
  user: one(users, { fields: [favorites.userId], references: [users.id] }),
  property: one(properties, { fields: [favorites.propertyId], references: [properties.id] }),
}));

export const scenicSpotsRelations = relations(scenicSpots, ({ many }) => ({
  translations: many(scenicSpotTranslations),
}));

export const scenicSpotTranslationsRelations = relations(scenicSpotTranslations, ({ one }) => ({
  spot: one(scenicSpots, { fields: [scenicSpotTranslations.spotId], references: [scenicSpots.id] }),
}));
