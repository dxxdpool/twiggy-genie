export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export type City = (typeof CITIES)[number];

// Eval users give only a city, so they are delivered to a fixed central address.
// Delivery distance is measured from this point for everyone: we do not look up street addresses.
export const CITY_CENTRES: Record<City, { address: string; lat: number; lng: number }> = {
  Bengaluru: { address: "City Centre, Bengaluru", lat: 12.9716, lng: 77.5946 },
  Mumbai: { address: "City Centre, Mumbai", lat: 19.076, lng: 72.8777 },
  Delhi: { address: "City Centre, Delhi", lat: 28.6139, lng: 77.209 },
  Hyderabad: { address: "City Centre, Hyderabad", lat: 17.385, lng: 78.4867 },
  Chennai: { address: "City Centre, Chennai", lat: 13.0827, lng: 80.2707 },
  Pune: { address: "City Centre, Pune", lat: 18.5204, lng: 73.8567 },
};
