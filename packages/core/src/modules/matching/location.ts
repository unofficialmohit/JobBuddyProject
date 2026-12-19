import { simplify } from '@core/modules/jobs/text';

/** ISO-2 → words that identify the country in a location or description. */
const COUNTRIES: Record<string, string[]> = {
  in: [
    'india',
    'bharat',
    'bengaluru',
    'bangalore',
    'mumbai',
    'pune',
    'hyderabad',
    'chennai',
    'delhi',
    'new delhi',
    'gurgaon',
    'gurugram',
    'noida',
    'kolkata',
    'ahmedabad',
    'jaipur',
    'kochi',
    'cochin',
    'chandigarh',
    'mohali',
    'indore',
    'coimbatore',
    'thiruvananthapuram',
    'trivandrum',
    'nagpur',
    'bhubaneswar',
    'visakhapatnam',
    'vizag',
    'lucknow',
    'surat',
    'vadodara',
    'mysore',
    'mysuru',
    'mangalore',
    'ncr',
  ],
  us: [
    'united states',
    'usa',
    'us',
    'u s',
    'america',
    'new york',
    'san francisco',
    'seattle',
    'austin',
    'boston',
    'chicago',
    'los angeles',
    'california',
    'texas',
    'washington dc',
  ],
  gb: ['united kingdom', 'uk', 'england', 'london', 'manchester', 'scotland', 'edinburgh', 'britain'],
  ca: ['canada', 'toronto', 'vancouver', 'montreal'],
  de: ['germany', 'deutschland', 'berlin', 'munich', 'hamburg'],
  nl: ['netherlands', 'amsterdam'],
  fr: ['france', 'paris'],
  ie: ['ireland', 'dublin'],
  es: ['spain', 'madrid', 'barcelona'],
  pl: ['poland', 'warsaw', 'krakow'],
  au: ['australia', 'sydney', 'melbourne'],
  nz: ['new zealand', 'auckland'],
  sg: ['singapore'],
  ae: ['uae', 'united arab emirates', 'dubai', 'abu dhabi'],
  jp: ['japan', 'tokyo'],
  br: ['brazil', 'sao paulo'],
  mx: ['mexico'],
  ph: ['philippines', 'manila'],
  pk: ['pakistan', 'karachi', 'lahore'],
  bd: ['bangladesh', 'dhaka'],
  lk: ['sri lanka', 'colombo'],
  np: ['nepal', 'kathmandu'],
  pr: ['puerto rico'],
  il: ['israel', 'tel aviv'],
  cn: ['china', 'beijing', 'shanghai', 'shenzhen'],
  hk: ['hong kong'],
  tw: ['taiwan', 'taipei'],
  kr: ['south korea', 'korea', 'seoul'],
  my: ['malaysia', 'kuala lumpur', 'penang'],
  id: ['indonesia', 'jakarta'],
  vn: ['vietnam', 'ho chi minh', 'hanoi'],
  th: ['thailand', 'bangkok'],
  it: ['italy', 'milan', 'rome'],
  pt: ['portugal', 'lisbon', 'porto'],
  ch: ['switzerland', 'zurich', 'geneva'],
  at: ['austria', 'vienna'],
  be: ['belgium', 'brussels'],
  se: ['sweden', 'stockholm'],
  dk: ['denmark', 'copenhagen'],
  no: ['norway', 'oslo'],
  fi: ['finland', 'helsinki'],
  cz: ['czech republic', 'czechia', 'prague'],
  ro: ['romania', 'bucharest'],
  hu: ['hungary', 'budapest'],
  ua: ['ukraine', 'kyiv'],
  tr: ['turkey', 'turkiye', 'istanbul'],
  sa: ['saudi arabia', 'riyadh'],
  qa: ['qatar', 'doha'],
  eg: ['egypt', 'cairo'],
  ng: ['nigeria', 'lagos'],
  ke: ['kenya', 'nairobi'],
  za: ['south africa', 'cape town', 'johannesburg'],
  ar: ['argentina', 'buenos aires'],
  cl: ['chile', 'santiago'],
  co: ['colombia', 'bogota'],
  cr: ['costa rica'],
  gr: ['greece', 'athens'],
  ee: ['estonia', 'tallinn'],
  lv: ['latvia', 'riga'],
  lt: ['lithuania', 'vilnius'],
  rs: ['serbia', 'belgrade'],
  hr: ['croatia', 'zagreb'],
  bg: ['bulgaria', 'sofia'],
  sk: ['slovakia', 'bratislava'],
  si: ['slovenia', 'ljubljana'],
  lu: ['luxembourg'],
  is: ['iceland', 'reykjavik'],
  pe: ['peru', 'lima'],
  uy: ['uruguay', 'montevideo'],
  ma: ['morocco', 'casablanca'],
  gh: ['ghana', 'accra'],
  jo: ['jordan', 'amman'],
  bh: ['bahrain'],
  kw: ['kuwait'],
  om: ['oman', 'muscat'],
};

/** "Austin, TX" / "Toronto, ON": state and province codes only count in their usual ", XX" form, upper case. IN is left out (India). */
const US_STATES =
  /,\s*(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b/;
const CA_PROVINCES = /,\s*(ON|BC|QC|AB|MB|NS|SK|NB|NL|PE)\b/;

/** "in" → "india": the first word list entry is the country's English name. */
export const countryName = (code: string): string | null => COUNTRIES[code]?.[0] ?? null;

/** Region words → the countries they include. */
const REGIONS: Record<string, string[]> = {
  apac: ['in', 'sg', 'au', 'nz', 'jp', 'ph', 'pk', 'bd', 'lk', 'np'],
  asia: ['in', 'sg', 'jp', 'ph', 'pk', 'bd', 'lk', 'np', 'ae'],
  emea: ['gb', 'de', 'nl', 'fr', 'ie', 'es', 'pl', 'ae'],
  europe: ['gb', 'de', 'nl', 'fr', 'ie', 'es', 'pl'],
  eu: ['de', 'nl', 'fr', 'ie', 'es', 'pl'],
  'north america': ['us', 'ca', 'mx'],
  americas: ['us', 'ca', 'mx', 'br'],
  latam: ['mx', 'br'],
};

const CITY_ALIASES: [RegExp, string][] = [
  [/\bbengaluru\b/g, 'bangalore'],
  [/\bgurugram\b/g, 'gurgaon'],
  [/\bmumbai\b|\bbombay\b/g, 'mumbai'],
  [/\bchennai\b|\bmadras\b/g, 'chennai'],
  [/\bkolkata\b|\bcalcutta\b/g, 'kolkata'],
  [/\bnew delhi\b|\bdelhi ncr\b|\bncr\b/g, 'delhi'],
  [/\bcochin\b/g, 'kochi'],
  [/\btrivandrum\b/g, 'thiruvananthapuram'],
  [/\bvizag\b/g, 'visakhapatnam'],
  [/\bmysuru\b/g, 'mysore'],
];

export const normalizePlace = (s: string): string => {
  let t = ` ${simplify(s)} `;
  for (const [re, to] of CITY_ALIASES) t = t.replace(re, to);
  return t.replace(/\s+/g, ' ').trim();
};

const has = (text: string, word: string) => new RegExp(`(?<![a-z])${word.replace(/ /g, '\\s')}(?![a-z])`).test(text);

/** Countries a location string points at (empty when unknown). */
export function countriesIn(location: string): Set<string> {
  const t = normalizePlace(location);
  const out = new Set<string>();
  for (const [code, words] of Object.entries(COUNTRIES)) if (words.some(w => has(t, normalizePlace(w)))) out.add(code);
  for (const [region, codes] of Object.entries(REGIONS)) if (has(t, region)) codes.forEach(c => out.add(c));
  // only when nothing else placed it: "Chennai, TN" is Tamil Nadu, "Panaji, GA" is Goa
  if (out.size === 0 && US_STATES.test(location)) out.add('us');
  if (out.size === 0 && CA_PROVINCES.test(location)) out.add('ca');
  return out;
}

/** Does the location mention one of the user's cities (with aliases)? */
export function matchesCity(location: string, cities: string[]): string | null {
  const t = normalizePlace(location);
  return cities.find(c => normalizePlace(c) && has(t, normalizePlace(c))) ?? null;
}

const WORLDWIDE =
  /\b(worldwide|anywhere|global(ly)?|all countries|any country|any location|work from anywhere|international)\b/;

/**
 * For a remote job: may someone in `country` apply?
 * true = explicitly open (worldwide or names the country) · false = restricted to other countries · null = not stated.
 * Country names are only trusted in the location field; the description is checked for explicit restriction phrases
 * ("US residents only", "must be based in the UK"), so words like "join us" can't be read as a country.
 */
export function remoteEligible(
  location: string,
  description: string,
  country: string,
): { eligible: boolean | null; evidence: string | null } {
  const loc = normalizePlace(location);
  const body = normalizePlace(description.slice(0, 4000));
  const both = `${loc} . ${body}`;
  const mine = COUNTRIES[country] ?? [];
  const named = (s: string) => {
    const c = countriesIn(s);
    c.delete('us'); // re-added below only for unambiguous forms
    if (/\b(usa|united states|u s a|u s)\b/.test(s) || /\bus (only|based|residents|citizens)\b/.test(s)) c.add('us');
    return c;
  };

  if (mine.some(w => new RegExp(`(not|no|excluding|except)\\s(in\\s|from\\s)?${normalizePlace(w)}\\b`).test(both)))
    return { eligible: false, evidence: 'excludes your country' };

  const restricted =
    /\b([a-z]{2,15}( [a-z]{2,15})?) only\b/.exec(both) ??
    /\bonly (in|within|from|for|open to) (the )?([a-z]{2,15}( [a-z]{2,15})?)/.exec(both) ??
    /\bmust (be )?(based|reside|live|located|authori[sz]ed to work) in (the )?([a-z]{2,15}( [a-z]{2,15})?)/.exec(
      both,
    ) ??
    /\b([a-z]{2,15}( [a-z]{2,15})?) (residents|citizens|work authori[sz]ation) (only|required)\b/.exec(both);
  if (restricted) {
    const places = named(restricted[0]);
    if (places.size > 0) {
      return places.has(country)
        ? { eligible: true, evidence: restricted[0].trim() }
        : { eligible: false, evidence: restricted[0].trim() };
    }
  }
  if (WORLDWIDE.test(loc) || /\b(work from anywhere|open worldwide|anywhere in the world)\b/.test(body))
    return { eligible: true, evidence: 'open worldwide' };

  // a location field doesn't say "join us": a bare "US" there is the country
  const inLocation = countriesIn(location);
  if (inLocation.has(country)) return { eligible: true, evidence: 'lists your country' };
  if (inLocation.size > 0)
    return { eligible: false, evidence: `listed for ${[...inLocation].join(', ').toUpperCase()}` };
  return { eligible: null, evidence: null };
}
