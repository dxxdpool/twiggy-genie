import { CITY_CENTRES, type City } from "@/lib/cities";
import type { Restaurant } from "@/lib/db/schema";

const SPEED_KMPH = 25;
const EARTH_RADIUS_KM = 6371;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** Straight-line distance over the Earth's surface (the haversine formula). */
export function distanceKm(from: { lat: number; lng: number }, to: { lat: number; lng: number }): number {
  const halfLat = Math.sin(toRadians(to.lat - from.lat) / 2);
  const halfLng = Math.sin(toRadians(to.lng - from.lng) / 2);
  const a = halfLat ** 2 + Math.cos(toRadians(from.lat)) * Math.cos(toRadians(to.lat)) * halfLng ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

/** Cooking time plus travel time, rounded up to a whole minute. */
export function etaMinutes(city: City, restaurant: Pick<Restaurant, "lat" | "lng">, prepMinutes: number): number {
  const travelMinutes = (distanceKm(CITY_CENTRES[city], restaurant) / SPEED_KMPH) * 60;
  return Math.ceil(prepMinutes + travelMinutes);
}

/** Why this restaurant cannot deliver to this city right now, or null if it can. */
export function cannotOrderReason(
  city: City,
  restaurant: Pick<Restaurant, "name" | "city" | "isOpen">,
): string | null {
  if (restaurant.city !== city) return `${restaurant.name} is in ${restaurant.city} and does not deliver to ${city}.`;
  if (!restaurant.isOpen) return `${restaurant.name} is closed right now.`;
  return null;
}
