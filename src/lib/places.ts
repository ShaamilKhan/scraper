// Countries and cities for the location picker, plus the matching rules behind it.
//
// Postings spell the same place many ways ("Bengaluru", "Bangalore, KA, India", "IN-Bangalore",
// "Bangalore, IND"), so the picker stores a canonical id and each place carries its aliases.
// Matching is on whole words: "pune" never matches inside another word, and "india" never
// matches "Indiana".

export interface City { name: string; aliases: string[] }
export interface Country { id: string; name: string; aliases: string[]; cities: City[] }

const c = (name: string, ...aliases: string[]): City => ({ name, aliases: [name.toLowerCase(), ...aliases] });

export const COUNTRIES: Country[] = [
  {
    id: 'in', name: 'India',
    aliases: [
      'india', 'ind', 'karnataka', 'tamil nadu', 'maharashtra', 'telangana', 'haryana', 'uttar pradesh', 'kerala',
      'gujarat', 'west bengal', 'rajasthan', 'andhra pradesh', 'madhya pradesh', 'odisha',
    ],
    cities: [
      c('Bengaluru', 'bangalore', 'bengalore', 'blr'),
      c('Chennai', 'madras'),
      c('Hyderabad', 'secunderabad', 'cyberabad', 'hitech city'),
      c('Mumbai', 'bombay', 'navi mumbai', 'thane', 'powai'),
      c('Pune', 'pimpri', 'pimpri chinchwad', 'hinjewadi'),
      c('Delhi NCR', 'delhi', 'new delhi', 'gurgaon', 'gurugram', 'noida', 'greater noida', 'ghaziabad', 'faridabad', 'ncr'),
      c('Kolkata', 'calcutta'),
      c('Ahmedabad', 'gandhinagar'),
      c('Kochi', 'cochin', 'ernakulam', 'kakkanad'),
      c('Coimbatore', 'kovai'),
      c('Thiruvananthapuram', 'trivandrum'),
      c('Madurai'),
      c('Jaipur'),
      c('Chandigarh', 'mohali', 'panchkula', 'zirakpur'),
      c('Indore'),
      c('Lucknow'),
      c('Nagpur'),
      c('Mysuru', 'mysore'),
      c('Visakhapatnam', 'vizag'),
      c('Bhubaneswar'),
      c('Surat'),
      c('Vadodara', 'baroda'),
    ],
  },
  {
    id: 'us', name: 'United States', aliases: ['usa', 'us', 'u s', 'united states', 'america'],
    cities: [
      c('San Francisco', 'bay area', 'palo alto', 'mountain view', 'sunnyvale', 'san jose', 'menlo park', 'redwood city'),
      c('New York', 'nyc', 'brooklyn'),
      c('Seattle', 'bellevue', 'redmond'),
      c('Austin'),
      c('Los Angeles', 'santa monica', 'irvine', 'burbank', 'culver city'),
      c('Boston'),
      c('Chicago'),
    ],
  },
  {
    id: 'gb', name: 'United Kingdom', aliases: ['uk', 'u k', 'united kingdom', 'england', 'scotland', 'wales', 'great britain'],
    cities: [c('London'), c('Manchester'), c('Edinburgh'), c('Birmingham'), c('Bristol')],
  },
  {
    id: 'ca', name: 'Canada', aliases: ['canada'],
    cities: [c('Toronto'), c('Vancouver'), c('Montreal'), c('Ottawa'), c('Calgary')],
  },
  { id: 'de', name: 'Germany', aliases: ['germany', 'deutschland'], cities: [c('Berlin'), c('Munich', 'munchen'), c('Hamburg'), c('Frankfurt')] },
  { id: 'au', name: 'Australia', aliases: ['australia'], cities: [c('Sydney'), c('Melbourne'), c('Brisbane')] },
  { id: 'sg', name: 'Singapore', aliases: ['singapore'], cities: [] },
  { id: 'ae', name: 'United Arab Emirates', aliases: ['uae', 'united arab emirates'], cities: [c('Dubai'), c('Abu Dhabi')] },
  { id: 'ie', name: 'Ireland', aliases: ['ireland'], cities: [c('Dublin')] },
  { id: 'nl', name: 'Netherlands', aliases: ['netherlands', 'holland'], cities: [c('Amsterdam')] },
  { id: 'fr', name: 'France', aliases: ['france'], cities: [c('Paris')] },
  { id: 'pl', name: 'Poland', aliases: ['poland'], cities: [c('Warsaw'), c('Krakow')] },
];

export const countryById = (id: string): Country | undefined => COUNTRIES.find((x) => x.id === id);

// ---- matching ----

function norm(s: string): string {
  const flat = s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return ` ${flat} `;
}
const has = (padded: string, alias: string) => padded.includes(` ${alias} `);

interface Found { countries: Set<string>; cities: Set<string>; padded: string }
const cache = new Map<string, Found>();

/** Key for a city inside a country, e.g. "in:Chennai". */
export const cityKey = (countryId: string, city: string) => `${countryId}:${city}`;

/** Every country and city a posting's location text names. Cached: the same strings repeat thousands of times. */
export function placesIn(location: string): Found {
  const hit = cache.get(location);
  if (hit) return hit;
  const padded = norm(location);
  const found: Found = { countries: new Set(), cities: new Set(), padded };
  for (const country of COUNTRIES) {
    if (country.aliases.some((a) => has(padded, a))) found.countries.add(country.id);
    for (const city of country.cities) {
      if (city.aliases.some((a) => has(padded, a))) {
        found.cities.add(cityKey(country.id, city.name));
        found.countries.add(country.id); // naming a city implies its country
      }
    }
  }
  if (cache.size > 20_000) cache.clear();
  cache.set(location, found);
  return found;
}

// A remote role that does not name a country can still be open to anyone. A region such as
// "APAC" is not on this list: it can mean a sales territory that excludes the user's country.
const OPEN_TO_ALL = /\b(worldwide|anywhere|global|everywhere|world)\b/;

export interface Place { country: string; city: string }
export const NO_PLACE: Place = { country: '', city: '' };

/**
 * Does a posting fit the chosen place?
 * - No country chosen: everything fits.
 * - A city: postings in that city, plus remote roles open to its country or to everyone.
 * - A country: postings anywhere in it, plus remote roles open to everyone.
 */
export function matchesPlace(location: string, remote: boolean, place: Place): boolean {
  if (!place.country) return true;
  const found = placesIn(location);
  const inCountry = found.countries.has(place.country);
  if (place.city ? found.cities.has(cityKey(place.country, place.city)) : inCountry) return true;
  if (!remote) return false;
  return inCountry || found.padded.trim() === '' || OPEN_TO_ALL.test(found.padded);
}

export function placeLabel(place: Place): string {
  const country = countryById(place.country);
  if (!country) return 'anywhere';
  return place.city ? `${place.city}, ${country.name}` : country.name;
}

/** How well a posting's location fits the chosen place: 2 = in the city, 1 = in the country, 0 = only remote-open. */
export function placeFit(location: string, place: Place): 0 | 1 | 2 {
  if (!place.country) return 0;
  const found = placesIn(location);
  if (place.city && found.cities.has(cityKey(place.country, place.city))) return 2;
  return found.countries.has(place.country) ? 1 : 0;
}

/**
 * A spelling-proof key for "where is this job", used to spot the same opening on two sites.
 * Indeed says "Chennai, TN, India" and Glassdoor says "Chennai, India": both become "in:Chennai".
 * A place we do not know falls back to its first two words.
 */
export function locationKey(location: string): string {
  const found = placesIn(location);
  if (found.cities.size) return [...found.cities].sort().join('+');
  return found.padded.trim().split(' ').slice(0, 2).join(' ');
}
