import {
  Activity,
  CandidateLocationMatch,
  CoverageSummary,
  DestinationPriority,
  GeographicCluster,
  ItineraryDay,
  RequestedDestinationItem,
  TravelCategory,
  Trip,
  TripCoverageReport,
} from '../types/travel';
import { isValidCoordinate } from './route-map-logic';

export interface CuratedLandmarkRecord {
  name: string;
  aliases?: string[];
  city: string;
  neighborhood: string;
  address: string;
  latitude: number;
  longitude: number;
  category: TravelCategory;
  estimatedDurationMinutes: number;
  estimatedCostUsd: number;
  openingHourStart: string;
  openingHourEnd: string;
  closedDays?: string[];
}

/**
 * Curated real-world landmarks with verified coordinates, opening windows, and visit durations.
 * Unknown user-entered locations are NEVER given fabricated coordinates here; they remain
 * `unverified` or `needs_clarification` until verified by Google Places / Geocoding API.
 */
export const CURATED_LANDMARK_CATALOG: CuratedLandmarkRecord[] = [
  // Jaipur, India
  { name: 'Amber Fort', aliases: ['amer fort', 'amber palace', 'amer palace'], city: 'Jaipur', neighborhood: 'Amer', address: 'Devisinghpura, Amer, Jaipur, Rajasthan 302001', latitude: 26.9855, longitude: 75.8513, category: 'heritage', estimatedDurationMinutes: 120, estimatedCostUsd: 7, openingHourStart: '08:00', openingHourEnd: '17:30' },
  { name: 'Jaigarh Fort', aliases: ['jaigarh'], city: 'Jaipur', neighborhood: 'Amer', address: 'Devisinghpura, Amer, Jaipur, Rajasthan 302028', latitude: 26.9851, longitude: 75.8456, category: 'heritage', estimatedDurationMinutes: 75, estimatedCostUsd: 4, openingHourStart: '09:00', openingHourEnd: '17:00' },
  { name: 'Nahargarh Fort', aliases: ['nahargarh'], city: 'Jaipur', neighborhood: 'Aravalli Hills', address: 'Krishna Nagar, Brahampuri, Jaipur, Rajasthan 302002', latitude: 26.9373, longitude: 75.8155, category: 'heritage', estimatedDurationMinutes: 90, estimatedCostUsd: 3, openingHourStart: '10:00', openingHourEnd: '17:30' },
  { name: 'Jal Mahal', aliases: ['water palace'], city: 'Jaipur', neighborhood: 'Amer Road', address: 'Amer Rd, Jal Mahal, Amer, Jaipur, Rajasthan 302002', latitude: 26.9535, longitude: 75.8462, category: 'architecture', estimatedDurationMinutes: 40, estimatedCostUsd: 0, openingHourStart: '06:00', openingHourEnd: '21:00' },
  { name: 'Hawa Mahal', aliases: ['palace of winds'], city: 'Jaipur', neighborhood: 'Badi Choupad', address: 'Hawa Mahal Rd, Badi Choupad, Pink City, Jaipur, Rajasthan 302002', latitude: 26.9239, longitude: 75.8267, category: 'architecture', estimatedDurationMinutes: 60, estimatedCostUsd: 3, openingHourStart: '09:00', openingHourEnd: '17:00' },
  { name: 'City Palace Jaipur', aliases: ['city palace', 'chandra mahal'], city: 'Jaipur', neighborhood: 'Old City', address: 'Tulsi Marg, Gangori Bazaar, J.D.A. Market, Pink City, Jaipur 302002', latitude: 26.9258, longitude: 75.8237, category: 'heritage', estimatedDurationMinutes: 105, estimatedCostUsd: 10, openingHourStart: '09:30', openingHourEnd: '17:00' },
  { name: 'Jantar Mantar Jaipur', aliases: ['jantar mantar'], city: 'Jaipur', neighborhood: 'Old City', address: 'Gangori Bazaar, J.D.A. Market, Pink City, Jaipur 302002', latitude: 26.9247, longitude: 75.8246, category: 'heritage', estimatedDurationMinutes: 60, estimatedCostUsd: 3, openingHourStart: '09:00', openingHourEnd: '17:00' },
  { name: 'Govind Dev Ji Temple', aliases: ['govind dev ji'], city: 'Jaipur', neighborhood: 'Old City', address: 'Jalebi Chowk, Old City, Jaipur, Rajasthan 302002', latitude: 26.9287, longitude: 75.8240, category: 'culture', estimatedDurationMinutes: 45, estimatedCostUsd: 0, openingHourStart: '04:30', openingHourEnd: '20:30' },
  { name: 'Johari Bazaar', aliases: ['johari market'], city: 'Jaipur', neighborhood: 'Old City', address: 'Johari Bazar Rd, Pink City, Jaipur, Rajasthan 302003', latitude: 26.9197, longitude: 75.8265, category: 'shopping', estimatedDurationMinutes: 75, estimatedCostUsd: 0, openingHourStart: '10:00', openingHourEnd: '21:00' },
  { name: 'Bapu Bazaar', aliases: ['bapu market'], city: 'Jaipur', neighborhood: 'Old City', address: 'Bapu Bazar, Pink City, Jaipur, Rajasthan 302003', latitude: 26.9163, longitude: 75.8213, category: 'shopping', estimatedDurationMinutes: 60, estimatedCostUsd: 0, openingHourStart: '10:30', openingHourEnd: '21:00' },
  { name: 'Albert Hall Museum', aliases: ['albert hall', 'central museum jaipur'], city: 'Jaipur', neighborhood: 'Ram Niwas Garden', address: 'Museum Rd, Ram Niwas Garden, Jaipur, Rajasthan 302004', latitude: 26.9116, longitude: 75.8194, category: 'art', estimatedDurationMinutes: 75, estimatedCostUsd: 4, openingHourStart: '09:00', openingHourEnd: '17:00' },
  { name: 'Birla Mandir Jaipur', aliases: ['birla mandir', 'lakshmi narayan temple'], city: 'Jaipur', neighborhood: 'Tilak Nagar', address: 'Jawahar Lal Nehru Marg, Tilak Nagar, Jaipur, Rajasthan 302004', latitude: 26.8920, longitude: 75.8153, category: 'culture', estimatedDurationMinutes: 45, estimatedCostUsd: 0, openingHourStart: '08:00', openingHourEnd: '20:00' },
  { name: 'Patrika Gate', aliases: ['jawahar circle'], city: 'Jaipur', neighborhood: 'Malviya Nagar', address: 'Jawahar Circle Garden, JLN Marg, Jaipur, Rajasthan 302017', latitude: 26.8417, longitude: 75.8007, category: 'architecture', estimatedDurationMinutes: 45, estimatedCostUsd: 0, openingHourStart: '06:00', openingHourEnd: '21:00' },
  { name: 'Galtaji Temple', aliases: ['monkey temple jaipur', 'galta ji'], city: 'Jaipur', neighborhood: 'Galta Hills', address: 'Shri Galta Peetham, Galta Ji, Jaipur, Rajasthan 302031', latitude: 26.9164, longitude: 75.8594, category: 'heritage', estimatedDurationMinutes: 75, estimatedCostUsd: 0, openingHourStart: '05:00', openingHourEnd: '20:00' },
  { name: 'Panna Meena ka Kund', aliases: ['panna meena stepwell', 'panna meena'], city: 'Jaipur', neighborhood: 'Amer', address: 'Amer, Jaipur, Rajasthan 302028', latitude: 26.9896, longitude: 75.8511, category: 'architecture', estimatedDurationMinutes: 35, estimatedCostUsd: 0, openingHourStart: '07:00', openingHourEnd: '18:00' },
  { name: 'Laxmi Mishthan Bhandar (LMB)', aliases: ['lmb', 'lmb restaurant'], city: 'Jaipur', neighborhood: 'Johari Bazaar', address: '98-99 Johari Bazar Rd, Bapu Bazar, Pink City, Jaipur 302003', latitude: 26.9207, longitude: 75.8266, category: 'food', estimatedDurationMinutes: 60, estimatedCostUsd: 12, openingHourStart: '08:00', openingHourEnd: '22:30' },
  { name: 'Rawat Mishthan Bhandar', aliases: ['rawat', 'rawat kachori'], city: 'Jaipur', neighborhood: 'Sindhi Camp', address: 'Opposite Polovictory Cinema, Station Rd, Jaipur 302006', latitude: 26.9211, longitude: 75.8012, category: 'food', estimatedDurationMinutes: 45, estimatedCostUsd: 8, openingHourStart: '06:00', openingHourEnd: '22:30' },
  { name: 'Chokhi Dhani Village', aliases: ['chokhi dhani'], city: 'Jaipur', neighborhood: 'Tonk Road', address: '12 Miles Tonk Road, Via Vatika, Jaipur, Rajasthan 303905', latitude: 26.7675, longitude: 75.8364, category: 'food', estimatedDurationMinutes: 150, estimatedCostUsd: 15, openingHourStart: '17:00', openingHourEnd: '22:30' },

  // Kyoto, Japan
  { name: 'Fushimi Inari Taisha', aliases: ['fushimi inari'], city: 'Kyoto', neighborhood: 'Fushimi', address: '68 Fukakusa Yabunouchicho, Fushimi Ward, Kyoto 612-0882', latitude: 34.9671, longitude: 135.7727, category: 'heritage', estimatedDurationMinutes: 120, estimatedCostUsd: 0, openingHourStart: '06:00', openingHourEnd: '21:00' },
  { name: 'Kiyomizu-dera Temple', aliases: ['kiyomizu-dera', 'kiyomizu dera'], city: 'Kyoto', neighborhood: 'Higashiyama', address: '1-294 Kiyomizu, Higashiyama Ward, Kyoto 605-0862', latitude: 34.9949, longitude: 135.7850, category: 'heritage', estimatedDurationMinutes: 90, estimatedCostUsd: 4, openingHourStart: '06:00', openingHourEnd: '18:00' },
  { name: 'Sannenzaka & Ninenzaka', aliases: ['ninenzaka', 'sannenzaka'], city: 'Kyoto', neighborhood: 'Higashiyama', address: 'Kiyomizu, Higashiyama Ward, Kyoto 605-0862', latitude: 34.9977, longitude: 135.7808, category: 'culture', estimatedDurationMinutes: 60, estimatedCostUsd: 0, openingHourStart: '08:00', openingHourEnd: '20:00' },
  { name: 'Gion Hanamikoji Street', aliases: ['gion', 'hanamikoji'], city: 'Kyoto', neighborhood: 'Gion', address: 'Gionmachi Minamigawa, Higashiyama Ward, Kyoto 605-0074', latitude: 35.0029, longitude: 135.7751, category: 'culture', estimatedDurationMinutes: 75, estimatedCostUsd: 0, openingHourStart: '08:00', openingHourEnd: '22:00' },
  { name: 'Nishiki Market', aliases: ['nishiki'], city: 'Kyoto', neighborhood: 'Nakagyo', address: 'Nishikikoji-dori, Nakagyo Ward, Kyoto 604-8054', latitude: 35.0050, longitude: 135.7649, category: 'food', estimatedDurationMinutes: 75, estimatedCostUsd: 18, openingHourStart: '09:30', openingHourEnd: '18:00' },
  { name: 'Kinkaku-ji Golden Pavilion', aliases: ['kinkaku-ji', 'kinkakuji', 'golden pavilion'], city: 'Kyoto', neighborhood: 'Kita', address: '1 Kinkakujicho, Kita Ward, Kyoto 603-8361', latitude: 35.0394, longitude: 135.7292, category: 'architecture', estimatedDurationMinutes: 75, estimatedCostUsd: 4, openingHourStart: '09:00', openingHourEnd: '17:00' },
  { name: 'Arashiyama Bamboo Grove', aliases: ['arashiyama', 'bamboo grove', 'bamboo forest'], city: 'Kyoto', neighborhood: 'Arashiyama', address: 'Sagaogurayama Tabuchiyamacho, Ukyo Ward, Kyoto 616-8394', latitude: 35.0170, longitude: 135.6710, category: 'nature', estimatedDurationMinutes: 90, estimatedCostUsd: 0, openingHourStart: '06:00', openingHourEnd: '20:00' },
  { name: 'Nijo Castle', aliases: ['nijo'], city: 'Kyoto', neighborhood: 'Nakagyo', address: '541 Nijojocho, Nakagyo Ward, Kyoto 604-8301', latitude: 35.0142, longitude: 135.7482, category: 'heritage', estimatedDurationMinutes: 90, estimatedCostUsd: 9, openingHourStart: '08:45', openingHourEnd: '17:00' },
  { name: 'Philosopher Path', aliases: ["philosopher's path", 'tetsugaku no michi'], city: 'Kyoto', neighborhood: 'Sakyo', address: 'Tetsugaku no Michi, Sakyo Ward, Kyoto 606-8425', latitude: 35.0268, longitude: 135.7955, category: 'nature', estimatedDurationMinutes: 60, estimatedCostUsd: 0, openingHourStart: '06:00', openingHourEnd: '20:00' },
  { name: 'Ginkaku-ji Silver Pavilion', aliases: ['ginkaku-ji', 'ginkakuji', 'silver pavilion'], city: 'Kyoto', neighborhood: 'Sakyo', address: '2 Ginkakujicho, Sakyo Ward, Kyoto 606-8402', latitude: 35.0270, longitude: 135.7982, category: 'heritage', estimatedDurationMinutes: 60, estimatedCostUsd: 4, openingHourStart: '08:30', openingHourEnd: '17:00' },

  // Udaipur & Agra (for multi-city Rajasthan / Golden Triangle testing)
  { name: 'City Palace Udaipur', aliases: ['udaipur city palace'], city: 'Udaipur', neighborhood: 'Old City', address: 'Old City, Udaipur, Rajasthan 313001', latitude: 24.5764, longitude: 73.6835, category: 'heritage', estimatedDurationMinutes: 120, estimatedCostUsd: 8, openingHourStart: '09:30', openingHourEnd: '17:30' },
  { name: 'Lake Pichola', aliases: ['pichola'], city: 'Udaipur', neighborhood: 'Old City', address: 'Lake Pichola, Udaipur, Rajasthan 313001', latitude: 24.5720, longitude: 73.6790, category: 'nature', estimatedDurationMinutes: 90, estimatedCostUsd: 6, openingHourStart: '09:00', openingHourEnd: '19:30' },
  { name: 'Taj Mahal', aliases: ['taj'], city: 'Agra', neighborhood: 'Tajganj', address: 'Dharmapuri, Forest Colony, Tajganj, Agra, Uttar Pradesh 282001', latitude: 27.1751, longitude: 78.0421, category: 'heritage', estimatedDurationMinutes: 120, estimatedCostUsd: 15, openingHourStart: '06:00', openingHourEnd: '18:30', closedDays: ['friday'] },
  { name: 'Agra Fort', aliases: ['red fort agra'], city: 'Agra', neighborhood: 'Rakabganj', address: 'Agra Fort, Rakabganj, Agra, Uttar Pradesh 282003', latitude: 27.1795, longitude: 78.0211, category: 'heritage', estimatedDurationMinutes: 90, estimatedCostUsd: 8, openingHourStart: '06:00', openingHourEnd: '18:00' },
];

const GENERIC_AMBIGUOUS_PATTERNS: Array<{
  pattern: RegExp;
  label: string;
  category: TravelCategory;
  prompt: string;
  candidateCategory: TravelCategory;
}> = [
  {
    pattern: /^(?:local\s+)?(?:markets?|bazaars?|shopping(?:\s+(?:areas?|places?|streets?|locations?))?)$/i,
    label: 'Local Markets',
    category: 'shopping',
    prompt: 'Which specific local markets or bazaars would you like to visit?',
    candidateCategory: 'shopping',
  },
  {
    pattern: /^(?:good\s+|best\s+|local\s+|famous\s+)?(?:restaurants?|cafes?|dining|food(?:\s+(?:places?|spots?|stalls?))?|eateries)$/i,
    label: 'Local Restaurants',
    category: 'food',
    prompt: 'Which specific restaurants, cafes, or cuisine spots do you prefer?',
    candidateCategory: 'food',
  },
  {
    pattern: /^(?:all\s+)?(?:famous|popular|top|best|must[- ]see)\s+(?:places?|attractions?|spots?|sights?)(?:\s+in\s+.+)?$/i,
    label: 'Famous Places',
    category: 'heritage',
    prompt: 'This phrase is broad — pick the specific landmarks you want guaranteed in your itinerary.',
    candidateCategory: 'heritage',
  },
  {
    pattern: /^(?:hidden\s+gems?|offbeat\s+(?:places?|spots?)|secret\s+spots?)$/i,
    label: 'Hidden Gems',
    category: 'culture',
    prompt: 'Clarify which hidden or offbeat neighborhoods/attractions you want to include.',
    candidateCategory: 'culture',
  },
];

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function slugifyId(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

function makeUniqueReqId(name: string, idx: number, existingIds: Set<string>): string {
  const base = `req-${slugifyId(name) || 'place'}-${idx + 1}`;
  let id = base;
  let counter = 1;
  while (existingIds.has(id)) {
    counter += 1;
    id = `${base}-${counter}`;
  }
  existingIds.add(id);
  return id;
}

export function timeToMinutes(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!match) return 9 * 60;
  return Math.min(23, Number(match[1])) * 60 + Math.min(59, Number(match[2]));
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Estimates transit duration ONLY for internal feasibility/slot-packing math.
 * User-facing route distances & durations always come from the real Google Routes API.
 */
function estimateInternalTransitMinutes(
  a: RequestedDestinationItem | null,
  b: RequestedDestinationItem,
  transportPreferences: string[]
): number {
  if (!a) return 0;
  if (
    a.latitude === undefined ||
    a.longitude === undefined ||
    b.latitude === undefined ||
    b.longitude === undefined
  ) {
    return 25;
  }
  const straightKm = haversineKm(
    { lat: a.latitude, lng: a.longitude },
    { lat: b.latitude, lng: b.longitude }
  );
  // Road factor ~1.35x for realistic slot spacing
  const roadKm = straightKm * 1.35;
  const isWalkingOnly =
    transportPreferences.length === 1 && transportPreferences[0] === 'walking';
  const speedKmh = isWalkingOnly ? 4.5 : roadKm > 40 ? 48 : 22;
  const rawMin = (roadKm / speedKmh) * 60 + (roadKm < 1 ? 5 : 10);
  return Math.max(10, Math.min(240, Math.round(rawMin / 5) * 5));
}

function getDayOfWeekName(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return '';
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return DAY_NAMES[dt.getUTCDay()] || '';
}

function inferCategoryFromName(name: string): TravelCategory {
  const lower = name.toLowerCase();
  if (/(restaurant|cafe|bistro|diner|thali|food|kitchen|bakery|kachori|sweet|lmb|dhani|market\s+food|ramen|sushi|street\s+food)/.test(lower)) {
    return 'food';
  }
  if (/(market|bazaar|bazar|mall|souk|shopping|emporium|atelier|street\s+shop)/.test(lower)) {
    return 'shopping';
  }
  if (/(fort|palace|mahal|castle|monument|ruin|stepwell|kund|tomb|gate|tower|memorial|unesco)/.test(lower)) {
    return 'heritage';
  }
  if (/(temple|mandir|mosque|church|basilica|shrine|cathedral|monastery|ghat|gurdwara|synagogue)/.test(lower)) {
    return 'culture';
  }
  if (/(lake|park|garden|beach|waterfall|hill|mountain|trail|grove|forest|valley|island|sanctuary|safari)/.test(lower)) {
    return 'nature';
  }
  if (/(trek|rafting|zip|kayak|climb|paragliding|watersport|dive|safari|adventure|cycling|hike)/.test(lower)) {
    return 'adventure';
  }
  if (/(museum|gallery|art|opera|theater|theatre)/.test(lower)) {
    return 'art';
  }
  if (/(spa|wellness|resort|retreat|thermal|onsen)/.test(lower)) {
    return 'relaxation';
  }
  return 'culture';
}

function inferPriorityFromPhrase(rawPhrase: string): {
  cleaned: string;
  priority: DestinationPriority;
} {
  let cleaned = rawPhrase.trim();
  let priority: DestinationPriority = 'normal';

  if (/\b(must[- ]visit|must see|essential|priority\s*1|don'?t miss|required)\b/i.test(cleaned)) {
    priority = 'must_visit';
    cleaned = cleaned.replace(/\s*\(?\b(must[- ]visit|must see|essential|priority\s*1|don'?t miss|required)\b\)?\s*/gi, ' ');
  } else if (/\b(high[- ]priority|important|really want|top choice)\b/i.test(cleaned)) {
    priority = 'high';
    cleaned = cleaned.replace(/\s*\(?\b(high[- ]priority|important|really want|top choice)\b\)?\s*/gi, ' ');
  } else if (/\b(optional|if time permits|maybe|skip if busy|bonus|low priority)\b/i.test(cleaned)) {
    priority = 'optional';
    cleaned = cleaned.replace(/\s*\(?\b(optional|if time permits|maybe|skip if busy|bonus|low priority)\b\)?\s*/gi, ' ');
  }

  return { cleaned: cleaned.replace(/^[-•*\d.)\s]+/, '').replace(/\s+/g, ' ').trim(), priority };
}

function findCuratedCatalogMatch(
  queryName: string,
  cityHint?: string
): CuratedLandmarkRecord | null {
  const norm = queryName.trim().toLowerCase();
  if (!norm || norm.length < 2) return null;
  const cityNorm = (cityHint || '').toLowerCase();

  let best: CuratedLandmarkRecord | null = null;
  let bestScore = 0;

  for (const rec of CURATED_LANDMARK_CATALOG) {
    const names = [rec.name, ...(rec.aliases || [])].map(n => n.toLowerCase());
    for (const candidate of names) {
      let score = 0;
      if (candidate === norm) score = 100;
      else if (candidate.includes(norm) && norm.length >= 4) score = 80;
      else if (norm.includes(candidate) && candidate.length >= 4) score = 75;

      if (score > 0 && cityNorm && cityNorm.includes(rec.city.toLowerCase())) {
        score += 15;
      }
      if (score > bestScore) {
        bestScore = score;
        best = rec;
      }
    }
  }
  return bestScore >= 75 ? best : null;
}

function buildCandidatesForCategory(
  category: TravelCategory,
  cityHint?: string
): CandidateLocationMatch[] {
  const cityNorm = (cityHint || '').toLowerCase();
  const cityMatches = CURATED_LANDMARK_CATALOG.filter(
    r => cityNorm && cityNorm.includes(r.city.toLowerCase()) && r.category === category
  );
  const pool =
    cityMatches.length > 0
      ? cityMatches
      : CURATED_LANDMARK_CATALOG.filter(r => cityNorm && cityNorm.includes(r.city.toLowerCase()));
  return pool.slice(0, 5).map(r => ({
    name: r.name,
    address: r.address,
    city: r.city,
    neighborhood: r.neighborhood,
    latitude: r.latitude,
    longitude: r.longitude,
    category: r.category,
    estimatedDurationMinutes: r.estimatedDurationMinutes,
  }));
}

function extractCityName(defaultDestination: string): string {
  const firstPart = (defaultDestination || '').split(',')[0]?.trim();
  return firstPart || defaultDestination || 'Destination';
}

/**
 * Extracts structured requested destinations from natural-language text, comma lists,
 * semicolons, or bulleted lines. Never silently discards ambiguous or unknown places.
 */
export function extractRequestedDestinationsFromText(
  rawText: string,
  defaultDestination: string,
  existingIds: Set<string> = new Set(),
  source: RequestedDestinationItem['source'] = 'natural_language'
): RequestedDestinationItem[] {
  const trimmed = (rawText || '').trim();
  if (!trimmed) return [];

  const defaultCity = extractCityName(defaultDestination);

  // Strip natural-language lead-ins while preserving the clause after "including / such as / visit"
  let normalized = trimmed
    .replace(/\r\n/g, '\n')
    .replace(/\b(?:i\s+(?:want|would like|plan|hope)\s+to\s+(?:visit|see|explore|cover|go to))\s+/gi, '')
    .replace(/\b(?:please\s+)?(?:include|add|cover|schedule)\s+/gi, '')
    .replace(/\b(?:all\s+famous\s+places\s+in\s+[^,.\n]+,?\s*including\s*)/gi, '')
    .replace(/\b(?:including|such as|like|especially)\s+/gi, ', ')
    .replace(/[.!]+$/g, '');

  // Split by newlines, semicolons, commas, bullet separators, or " and "
  const rawTokens = normalized
    .split(/(?:\n+|;+|,\s*|\s+\band\b\s+|\s+\&\s+(?=[A-Z]))/)
    .map(tok => tok.trim())
    .filter(tok => tok.length >= 2 && tok.length <= 120);

  const seenNames = new Set<string>();
  const items: RequestedDestinationItem[] = [];

  for (let i = 0; i < rawTokens.length; i++) {
    const token = rawTokens[i];
    // Skip pure filler clauses
    if (/^(?:etc\.?|more|nearby|around|there|everything|all of them|for \d+ days?)$/i.test(token)) {
      continue;
    }

    const { cleaned, priority } = inferPriorityFromPhrase(token);
    if (!cleaned || cleaned.length < 2) continue;

    // Detect "Place Name in City" or "Place Name (City)"
    let itemName = cleaned;
    let itemCity = defaultCity;
    const parenCityMatch = /^(.+?)\s*\(([^)]+)\)$/.exec(cleaned);
    if (parenCityMatch) {
      itemName = parenCityMatch[1].trim();
      itemCity = parenCityMatch[2].trim();
    }

    const dedupeKey = itemName.toLowerCase();
    if (seenNames.has(dedupeKey)) continue;
    seenNames.add(dedupeKey);

    // Check ambiguous generic terms first (must NOT silently drop!)
    const ambigRule = GENERIC_AMBIGUOUS_PATTERNS.find(r => r.pattern.test(itemName));
    if (ambigRule) {
      const candidates = buildCandidatesForCategory(ambigRule.candidateCategory, defaultDestination);
      items.push({
        id: makeUniqueReqId(itemName, items.length, existingIds),
        requestedName: itemName,
        city: itemCity,
        category: ambigRule.category,
        priority,
        estimatedDurationMinutes: ambigRule.category === 'food' ? 60 : 75,
        estimatedCost: 0,
        verificationStatus: 'needs_clarification',
        schedulingStatus: 'needs_clarification',
        clarificationPrompt: ambigRule.prompt,
        candidateMatches: candidates,
        unscheduledReason: 'Ambiguous request — please clarify which specific place(s) to include.',
        source,
      });
      continue;
    }

    const catalogMatch = findCuratedCatalogMatch(itemName, itemCity || defaultDestination);
    if (catalogMatch) {
      items.push({
        id: makeUniqueReqId(catalogMatch.name, items.length, existingIds),
        requestedName: itemName,
        resolvedName: catalogMatch.name,
        city: catalogMatch.city,
        neighborhood: catalogMatch.neighborhood,
        address: catalogMatch.address,
        latitude: catalogMatch.latitude,
        longitude: catalogMatch.longitude,
        category: catalogMatch.category,
        priority,
        estimatedDurationMinutes: catalogMatch.estimatedDurationMinutes,
        estimatedCost: catalogMatch.estimatedCostUsd,
        openingHourStart: catalogMatch.openingHourStart,
        openingHourEnd: catalogMatch.openingHourEnd,
        closedDays: catalogMatch.closedDays,
        verificationStatus: 'verified',
        schedulingStatus: 'unverified',
        source,
      });
      continue;
    }

    // Specific place name not yet in curated catalog — keep honestly unverified until geocoded
    items.push({
      id: makeUniqueReqId(itemName, items.length, existingIds),
      requestedName: itemName,
      city: itemCity,
      category: inferCategoryFromName(itemName),
      priority,
      estimatedDurationMinutes: inferCategoryFromName(itemName) === 'food' ? 60 : 90,
      estimatedCost: 0,
      verificationStatus: 'unverified',
      schedulingStatus: 'unverified',
      unscheduledReason: 'Awaiting geographical verification via Google Maps / Geocoding.',
      source,
    });
  }

  return items;
}

/**
 * Resolves a single requested destination item against either an external verified lookup
 * (from Google Places/Geocoding proxy) or the curated landmark catalog.
 * NEVER fabricates fake coordinates.
 */
export function resolveRequestedDestination(
  item: RequestedDestinationItem,
  defaultDestination: string,
  externalCoord?: { lat: number; lng: number; formattedAddress?: string; placeId?: string } | null
): RequestedDestinationItem {
  if (
    externalCoord &&
    isValidCoordinate(externalCoord.lat, externalCoord.lng)
  ) {
    return {
      ...item,
      resolvedName: item.resolvedName || item.requestedName,
      address: externalCoord.formattedAddress || item.address || `${item.requestedName}, ${defaultDestination}`,
      placeId: externalCoord.placeId || item.placeId,
      latitude: externalCoord.lat,
      longitude: externalCoord.lng,
      verificationStatus: 'verified',
      clarificationPrompt: undefined,
    };
  }

  if (
    item.latitude !== undefined &&
    item.longitude !== undefined &&
    isValidCoordinate(item.latitude, item.longitude)
  ) {
    return { ...item, verificationStatus: 'verified' };
  }

  if (item.verificationStatus === 'needs_clarification') {
    return item;
  }

  const catalogMatch = findCuratedCatalogMatch(
    item.resolvedName || item.requestedName,
    item.city || defaultDestination
  );
  if (catalogMatch) {
    return {
      ...item,
      resolvedName: catalogMatch.name,
      city: item.city || catalogMatch.city,
      neighborhood: item.neighborhood || catalogMatch.neighborhood,
      address: catalogMatch.address,
      latitude: catalogMatch.latitude,
      longitude: catalogMatch.longitude,
      category: item.category || catalogMatch.category,
      openingHourStart: item.openingHourStart || catalogMatch.openingHourStart,
      openingHourEnd: item.openingHourEnd || catalogMatch.openingHourEnd,
      closedDays: item.closedDays || catalogMatch.closedDays,
      verificationStatus: 'verified',
      clarificationPrompt: undefined,
    };
  }

  return {
    ...item,
    verificationStatus: item.verificationStatus === 'ambiguous' ? 'ambiguous' : 'unverified',
  };
}

/**
 * Groups verified destinations into geographical clusters using city + Haversine proximity.
 * Prevents distant cities or opposite metro edges from being wrongly lumped onto one day.
 */
export function clusterDestinationsGeographically(
  items: RequestedDestinationItem[],
  maxClusterRadiusKm = 6.5
): GeographicCluster[] {
  const located = items.filter(
    i =>
      i.latitude !== undefined &&
      i.longitude !== undefined &&
      isValidCoordinate(i.latitude, i.longitude) &&
      !i.isTemporarilyUnavailable
  );

  // Separate by city first so multi-city trips keep city integrity
  const byCity = new Map<string, RequestedDestinationItem[]>();
  for (const item of located) {
    const cityKey = (item.city || 'General').trim();
    const list = byCity.get(cityKey) || [];
    list.push(item);
    byCity.set(cityKey, list);
  }

  const clusters: GeographicCluster[] = [];
  let clusterIdx = 1;

  for (const [city, cityItems] of byCity.entries()) {
    const assigned = new Set<string>();

    for (const seed of cityItems) {
      if (assigned.has(seed.id)) continue;
      assigned.add(seed.id);
      const members: RequestedDestinationItem[] = [seed];
      let sumLat = seed.latitude as number;
      let sumLng = seed.longitude as number;

      for (const candidate of cityItems) {
        if (assigned.has(candidate.id)) continue;
        const centerLat = sumLat / members.length;
        const centerLng = sumLng / members.length;
        const dist = haversineKm(
          { lat: centerLat, lng: centerLng },
          { lat: candidate.latitude as number, lng: candidate.longitude as number }
        );
        if (dist <= maxClusterRadiusKm) {
          assigned.add(candidate.id);
          members.push(candidate);
          sumLat += candidate.latitude as number;
          sumLng += candidate.longitude as number;
        }
      }

      const centerLat = sumLat / members.length;
      const centerLng = sumLng / members.length;
      const neighborhoods = Array.from(
        new Set(members.map(m => m.neighborhood).filter(Boolean))
      );
      const label =
        neighborhoods.length > 0
          ? `${city} · ${neighborhoods.slice(0, 2).join(' & ')}`
          : `${city} Area ${clusterIdx}`;

      clusters.push({
        id: `cluster-${clusterIdx++}`,
        label,
        city,
        centerLat,
        centerLng,
        destinationIds: members.map(m => m.id),
        totalEstimatedMinutes: members.reduce(
          (sum, m) => sum + (m.estimatedDurationMinutes || 90),
          0
        ),
      });
    }
  }

  // Sort clusters by city name then total minutes desc so major hubs schedule cleanly
  return clusters.sort((a, b) => {
    if (a.city !== b.city) return a.city.localeCompare(b.city);
    return b.totalEstimatedMinutes - a.totalEstimatedMinutes;
  });
}

function getPaceWindow(travelStyle: 'relaxed' | 'balanced' | 'packed'): {
  dayStartMin: number;
  dayEndMin: number;
  lunchBreakMin: number;
  restBufferMin: number;
} {
  if (travelStyle === 'relaxed') {
    return { dayStartMin: 10 * 60, dayEndMin: 19 * 60, lunchBreakMin: 60, restBufferMin: 20 };
  }
  if (travelStyle === 'packed') {
    return { dayStartMin: 8 * 60, dayEndMin: 21 * 60 + 30, lunchBreakMin: 40, restBufferMin: 10 };
  }
  return { dayStartMin: 9 * 60, dayEndMin: 20 * 60 + 30, lunchBreakMin: 50, restBufferMin: 15 };
}

function priorityWeight(priority: DestinationPriority): number {
  switch (priority) {
    case 'must_visit':
      return 1000;
    case 'high':
      return 300;
    case 'normal':
      return 100;
    case 'optional':
      return 20;
  }
}

function isOpenOnDay(item: RequestedDestinationItem, isoDate: string): boolean {
  if (!item.closedDays || item.closedDays.length === 0) return true;
  const dayName = getDayOfWeekName(isoDate);
  if (!dayName) return true;
  return !item.closedDays.some(d => d.trim().toLowerCase() === dayName);
}

/**
 * Computes nearest-neighbor visit sequence inside a day to minimize unnecessary backtracking.
 */
function orderStopsNearestNeighbor(
  stops: RequestedDestinationItem[]
): RequestedDestinationItem[] {
  if (stops.length <= 2) return stops;
  // Sort opening-restricted evening places (e.g., opens >= 16:00) to the end
  const earlyOrAllDay = stops.filter(s => timeToMinutes(s.openingHourStart || '08:00') < 16 * 60);
  const eveningOnly = stops.filter(s => timeToMinutes(s.openingHourStart || '08:00') >= 16 * 60);

  if (earlyOrAllDay.length <= 1) return [...earlyOrAllDay, ...eveningOnly];

  const remaining = [...earlyOrAllDay];
  // Start with highest priority or earliest closing place
  remaining.sort((a, b) => {
    const closeA = timeToMinutes(a.openingHourEnd || '22:00');
    const closeB = timeToMinutes(b.openingHourEnd || '22:00');
    if (priorityWeight(b.priority) !== priorityWeight(a.priority)) {
      return priorityWeight(b.priority) - priorityWeight(a.priority);
    }
    return closeA - closeB;
  });

  const ordered: RequestedDestinationItem[] = [remaining.shift() as RequestedDestinationItem];
  while (remaining.length > 0) {
    const current = ordered[ordered.length - 1];
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      if (
        current.latitude !== undefined &&
        current.longitude !== undefined &&
        cand.latitude !== undefined &&
        cand.longitude !== undefined
      ) {
        const d = haversineKm(
          { lat: current.latitude, lng: current.longitude },
          { lat: cand.latitude, lng: cand.longitude }
        );
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
    }
    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }
  return [...ordered, ...eveningOnly];
}

export interface DayPackingResult {
  activities: Activity[];
  scheduledPlacements: Array<{
    itemId: string;
    activityId: string;
    startTime: string;
    endTime: string;
  }>;
  unplacedIds: string[];
  usedMinutes: number;
}

/**
 * Packs a candidate list of stops into a single day honoring opening hours, visit durations,
 * transit estimates, meal break, and closing times. NO fixed maximum attraction count per day.
 */
function packStopsIntoDay(params: {
  dayId: string;
  dayNumber: number;
  isoDate: string;
  currency: string;
  stops: RequestedDestinationItem[];
  travelStyle: 'relaxed' | 'balanced' | 'packed';
  transportPreferences: string[];
}): DayPackingResult {
  const { dayId, isoDate, currency, stops, travelStyle, transportPreferences } = params;
  const windowCfg = getPaceWindow(travelStyle);
  const ordered = orderStopsNearestNeighbor(stops);

  let cursor = windowCfg.dayStartMin;
  let hasHadMiddayMeal = false;
  let prevItem: RequestedDestinationItem | null = null;
  const activities: Activity[] = [];
  const scheduledPlacements: DayPackingResult['scheduledPlacements'] = [];
  const unplacedIds: string[] = [];

  for (const item of ordered) {
    if (!isOpenOnDay(item, isoDate)) {
      unplacedIds.push(item.id);
      continue;
    }

    const transitMin = prevItem
      ? estimateInternalTransitMinutes(prevItem, item, transportPreferences)
      : 0;
    const bufferMin = prevItem ? windowCfg.restBufferMin : 0;

    let arrival = cursor + transitMin + bufferMin;

    // Insert realistic lunch break around midday if user hasn't scheduled a food venue yet
    if (
      !hasHadMiddayMeal &&
      item.category !== 'food' &&
      cursor >= 12 * 60 &&
      cursor < 14 * 60 + 30
    ) {
      arrival += windowCfg.lunchBreakMin;
      hasHadMiddayMeal = true;
    }
    if (item.category === 'food' && arrival >= 11 * 60 + 30 && arrival <= 15 * 60) {
      hasHadMiddayMeal = true;
    }

    const openMin = item.openingHourStart ? timeToMinutes(item.openingHourStart) : windowCfg.dayStartMin;
    const closeMin = item.openingHourEnd ? timeToMinutes(item.openingHourEnd) : windowCfg.dayEndMin;
    const durMin = Math.max(25, Math.round(item.estimatedDurationMinutes || 90));

    const startMin = Math.max(arrival, openMin);
    const endMin = startMin + durMin;

    if (endMin > windowCfg.dayEndMin || endMin > closeMin + 5) {
      unplacedIds.push(item.id);
      continue;
    }

    const activityId = `act-cov-${dayId}-${activities.length + 1}-${slugifyId(item.resolvedName || item.requestedName).slice(0, 12)}`;
    const startTime = minutesToTime(startMin);
    const endTime = minutesToTime(endMin);

    activities.push({
      id: activityId,
      title: item.resolvedName || item.requestedName,
      description:
        item.notes ||
        `User-requested ${item.priority.replace('_', ' ')} stop${item.neighborhood ? ` in ${item.neighborhood}` : ''}.`,
      address: item.address || `${item.resolvedName || item.requestedName}, ${item.city || ''}`.trim(),
      placeId: item.placeId,
      latitude: item.latitude,
      longitude: item.longitude,
      startTime,
      endTime,
      durationMinutes: durMin,
      estimatedCost: item.estimatedCost || 0,
      currency,
      category: item.category,
      sortOrder: activities.length,
      verificationStatus: item.verificationStatus === 'verified' ? 'verified' : 'suggested',
    });

    scheduledPlacements.push({
      itemId: item.id,
      activityId,
      startTime,
      endTime,
    });

    cursor = endMin;
    prevItem = item;
  }

  return {
    activities,
    scheduledPlacements,
    unplacedIds,
    usedMinutes: Math.max(0, cursor - windowCfg.dayStartMin),
  };
}

export interface OptimizeScheduleParams {
  requestedDestinations: RequestedDestinationItem[];
  startDate: string;
  dayCount: number;
  currency: string;
  budgetAmount: number;
  travelStyle: 'relaxed' | 'balanced' | 'packed';
  transportPreferences: string[];
  defaultDestination: string;
  existingDays?: ItineraryDay[];
  preserveUnaffectedDays?: boolean;
}

export interface OptimizeScheduleResult {
  days: ItineraryDay[];
  updatedDestinations: RequestedDestinationItem[];
  clusters: GeographicCluster[];
  coverageReport: TripCoverageReport;
}

function addDaysIso(startIso: string, offset: number): string {
  const parts = startIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) {
    const fallback = new Date(Date.now() + offset * 86400000);
    return fallback.toISOString().split('T')[0];
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + offset));
  return dt.toISOString().split('T')[0];
}

/**
 * Constraint-aware Maximum Destination Coverage optimization algorithm.
 * Maximizes scheduled requested destinations while preserving must-visit priority,
 * geographic clustering, opening hours, closed days, realistic visit durations,
 * transit spacing, meal/rest breaks, and budget ceiling.
 */
export function optimizeDayWiseSchedule(
  params: OptimizeScheduleParams
): OptimizeScheduleResult {
  const safeDayCount = Math.max(1, Math.min(30, params.dayCount));
  const windowCfg = getPaceWindow(params.travelStyle);
  const dailyUsableMinutes = Math.max(
    180,
    windowCfg.dayEndMin - windowCfg.dayStartMin - windowCfg.lunchBreakMin
  );

  // 1. Resolve every requested item without fabricating unknown coordinates
  const resolvedItems = params.requestedDestinations.map(item =>
    resolveRequestedDestination(item, params.defaultDestination)
  );

  // 2. Separate unschedulable items explicitly (never silently dropped!)
  const eligibleItems: RequestedDestinationItem[] = [];
  const statusOverrides = new Map<string, Partial<RequestedDestinationItem>>();

  for (const item of resolvedItems) {
    if (item.isTemporarilyUnavailable) {
      statusOverrides.set(item.id, {
        schedulingStatus: 'temporarily_unavailable',
        assignedDayId: undefined,
        assignedDayNumber: undefined,
        assignedActivityId: undefined,
        assignedStartTime: undefined,
        assignedEndTime: undefined,
        unscheduledReason: item.unavailableReason || 'Marked temporarily unavailable or closed during trip.',
      });
      continue;
    }

    if (item.verificationStatus === 'needs_clarification' || item.verificationStatus === 'ambiguous') {
      statusOverrides.set(item.id, {
        schedulingStatus: 'needs_clarification',
        assignedDayId: undefined,
        assignedDayNumber: undefined,
        assignedActivityId: undefined,
        assignedStartTime: undefined,
        assignedEndTime: undefined,
        unscheduledReason:
          item.clarificationPrompt || 'Ambiguous location — please select or specify the exact place.',
      });
      continue;
    }

    if (
      item.verificationStatus === 'unverified' ||
      item.latitude === undefined ||
      item.longitude === undefined ||
      !isValidCoordinate(item.latitude, item.longitude)
    ) {
      statusOverrides.set(item.id, {
        schedulingStatus: 'unverified',
        assignedDayId: undefined,
        assignedDayNumber: undefined,
        assignedActivityId: undefined,
        assignedStartTime: undefined,
        assignedEndTime: undefined,
        unscheduledReason:
          'Missing verified geographical coordinates — awaiting Google Maps verification before adding to route.',
      });
      continue;
    }

    eligibleItems.push(item);
  }

  // 3. Geographic clustering (respecting city boundaries & Haversine proximity)
  const clusters = clusterDestinationsGeographically(eligibleItems);
  const clusterByDestId = new Map<string, string>();
  for (const cl of clusters) {
    for (const dId of cl.destinationIds) {
      clusterByDestId.set(dId, cl.id);
    }
  }

  // 4. Priority-sorted assignment into days using best-fit cluster affinity
  const dayBuckets: Array<{
    dayId: string;
    dayNumber: number;
    date: string;
    items: RequestedDestinationItem[];
    city?: string;
    estimatedCostTotal: number;
  }> = Array.from({ length: safeDayCount }, (_, idx) => ({
    dayId: params.existingDays?.[idx]?.id || `day-${idx + 1}`,
    dayNumber: idx + 1,
    date: addDaysIso(params.startDate, idx),
    items: [],
    estimatedCostTotal: 0,
  }));

  // Budget ceiling strictly applies when user entered budget > 0
  const maxActivityBudget = params.budgetAmount > 0 ? params.budgetAmount * 0.65 : Infinity;
  let totalScheduledCost = 0;

  // Check if any day in the entire trip has an open day for each item
  const sortedEligible = [...eligibleItems].sort((a, b) => {
    if (priorityWeight(b.priority) !== priorityWeight(a.priority)) {
      return priorityWeight(b.priority) - priorityWeight(a.priority);
    }
    // Same priority: keep items in the same city & cluster together
    const cA = clusterByDestId.get(a.id) || '';
    const cB = clusterByDestId.get(b.id) || '';
    if (cA !== cB) return cA.localeCompare(cB);
    return (a.estimatedDurationMinutes || 90) - (b.estimatedDurationMinutes || 90);
  });

  // Pre-assign multi-city proportional days when >= 2 cities exist
  const uniqueCities = Array.from(new Set(eligibleItems.map(i => i.city || 'General')));
  const dayCityPreference: Array<string | undefined> = Array(safeDayCount).fill(undefined);
  if (uniqueCities.length > 1 && safeDayCount >= uniqueCities.length) {
    const cityMinutes = uniqueCities.map(city => ({
      city,
      mins: eligibleItems
        .filter(i => (i.city || 'General') === city)
        .reduce((s, i) => s + (i.estimatedDurationMinutes || 90), 0),
    }));
    const totalMins = cityMinutes.reduce((s, c) => s + c.mins, 0) || 1;
    let cursorDay = 0;
    for (let ci = 0; ci < cityMinutes.length; ci++) {
      const remainingCities = cityMinutes.length - ci - 1;
      const share = Math.max(
        1,
        Math.min(
          safeDayCount - cursorDay - remainingCities,
          Math.round((cityMinutes[ci].mins / totalMins) * safeDayCount)
        )
      );
      for (let k = 0; k < share && cursorDay < safeDayCount; k++) {
        dayCityPreference[cursorDay++] = cityMinutes[ci].city;
      }
    }
    while (cursorDay < safeDayCount) {
      dayCityPreference[cursorDay++] = cityMinutes[cityMinutes.length - 1].city;
    }
    dayBuckets.forEach((b, i) => {
      b.city = dayCityPreference[i];
    });
  }

  const unplacedItems: RequestedDestinationItem[] = [];
  const itemPlacementMap = new Map<
    string,
    { dayId: string; dayNumber: number; activityId: string; startTime: string; endTime: string }
  >();

  for (const item of sortedEligible) {
    // Check closed across ALL trip dates first
    const openDays = dayBuckets.filter(d => isOpenOnDay(item, d.date));
    if (openDays.length === 0) {
      statusOverrides.set(item.id, {
        schedulingStatus: 'temporarily_unavailable',
        assignedDayId: undefined,
        assignedDayNumber: undefined,
        assignedActivityId: undefined,
        assignedStartTime: undefined,
        assignedEndTime: undefined,
        unscheduledReason: `Closed on all selected trip days (${(item.closedDays || []).join(', ')}).`,
      });
      continue;
    }

    // Budget guard for non-must-visit stops
    if (
      item.priority !== 'must_visit' &&
      totalScheduledCost + (item.estimatedCost || 0) > maxActivityBudget
    ) {
      statusOverrides.set(item.id, {
        schedulingStatus: item.priority === 'optional' ? 'optional' : 'infeasible',
        assignedDayId: undefined,
        assignedDayNumber: undefined,
        assignedActivityId: undefined,
        assignedStartTime: undefined,
        assignedEndTime: undefined,
        unscheduledReason: 'Skipped to stay within target activity budget.',
      });
      continue;
    }

    // Score candidate open days by cluster proximity, city match, and remaining capacity
    const rankedDays = openDays
      .map(bucket => {
        const cityMatchBonus =
          bucket.city && item.city && bucket.city.toLowerCase() === item.city.toLowerCase()
            ? -15
            : bucket.city && item.city && bucket.city.toLowerCase() !== item.city.toLowerCase()
            ? 80
            : 0;

        let proximityPenalty = 0;
        if (bucket.items.length > 0 && item.latitude !== undefined && item.longitude !== undefined) {
          const avgLat =
            bucket.items.reduce((s, x) => s + (x.latitude as number), 0) / bucket.items.length;
          const avgLng =
            bucket.items.reduce((s, x) => s + (x.longitude as number), 0) / bucket.items.length;
          proximityPenalty = haversineKm(
            { lat: avgLat, lng: avgLng },
            { lat: item.latitude, lng: item.longitude }
          );
        }

        const sameClusterBonus = bucket.items.some(
          x => clusterByDestId.get(x.id) === clusterByDestId.get(item.id)
        )
          ? -12
          : 0;

        const usedEstimate = bucket.items.reduce(
          (s, x) => s + (x.estimatedDurationMinutes || 90) + 20,
          0
        );
        const loadPenalty = usedEstimate / 60;

        return {
          bucket,
          score: cityMatchBonus + proximityPenalty * 2.2 + sameClusterBonus + loadPenalty * 0.9,
        };
      })
      .sort((a, b) => a.score - b.score);

    let placed = false;
    for (const candidate of rankedDays) {
      const trialStops = [...candidate.bucket.items, item];
      const packed = packStopsIntoDay({
        dayId: candidate.bucket.dayId,
        dayNumber: candidate.bucket.dayNumber,
        isoDate: candidate.bucket.date,
        currency: params.currency,
        stops: trialStops,
        travelStyle: params.travelStyle,
        transportPreferences: params.transportPreferences,
      });

      if (packed.unplacedIds.length === 0) {
        candidate.bucket.items = trialStops;
        candidate.bucket.estimatedCostTotal += item.estimatedCost || 0;
        totalScheduledCost += item.estimatedCost || 0;
        placed = true;
        break;
      }
    }

    if (!placed) {
      unplacedItems.push(item);
    }
  }

  // Finalize packed days & record exact placements
  const finalDays: ItineraryDay[] = dayBuckets.map(bucket => {
    const packed = packStopsIntoDay({
      dayId: bucket.dayId,
      dayNumber: bucket.dayNumber,
      isoDate: bucket.date,
      currency: params.currency,
      stops: bucket.items,
      travelStyle: params.travelStyle,
      transportPreferences: params.transportPreferences,
    });

    for (const p of packed.scheduledPlacements) {
      itemPlacementMap.set(p.itemId, {
        dayId: bucket.dayId,
        dayNumber: bucket.dayNumber,
        activityId: p.activityId,
        startTime: p.startTime,
        endTime: p.endTime,
      });
    }

    const citiesOnDay = Array.from(
      new Set(bucket.items.map(i => i.city).filter(Boolean))
    );
    const neighborhoods = Array.from(
      new Set(bucket.items.map(i => i.neighborhood).filter(Boolean))
    );

    const summary =
      bucket.items.length > 0
        ? `Optimized ${citiesOnDay.join(' & ') || params.defaultDestination} day covering ${bucket.items.length} requested stops${neighborhoods.length > 0 ? ` (${neighborhoods.slice(0, 3).join(', ')})` : ''}.`
        : params.existingDays?.[bucket.dayNumber - 1]?.summary ||
          `Flexible buffer day in ${bucket.city || params.defaultDestination} for rest, exploration, or additional requested stops.`;

    return {
      id: bucket.dayId,
      dayNumber: bucket.dayNumber,
      date: bucket.date,
      summary,
      routeSegment: citiesOnDay.length > 0 ? citiesOnDay.join(' ➔ ') : bucket.city,
      activities: packed.activities,
    };
  });

  // Record unplaced items honestly with priority-aware statuses
  for (const item of unplacedItems) {
    const isOptional = item.priority === 'optional';
    statusOverrides.set(item.id, {
      schedulingStatus: isOptional ? 'optional' : 'infeasible',
      assignedDayId: undefined,
      assignedDayNumber: undefined,
      assignedActivityId: undefined,
      assignedStartTime: undefined,
      assignedEndTime: undefined,
      unscheduledReason: isOptional
        ? 'Marked optional and deferred because all selected days are full.'
        : `Insufficient daily time window within ${safeDayCount} day(s) without overloading schedule or violating opening hours.`,
    });
  }

  // Assign cluster day numbers from majority placement
  const finalizedClusters = clusters.map(cl => {
    const dayCounts = new Map<number, number>();
    for (const dId of cl.destinationIds) {
      const p = itemPlacementMap.get(dId);
      if (p) dayCounts.set(p.dayNumber, (dayCounts.get(p.dayNumber) || 0) + 1);
    }
    let bestDay: number | undefined;
    let bestCount = 0;
    for (const [dayNum, count] of dayCounts.entries()) {
      if (count > bestCount) {
        bestCount = count;
        bestDay = dayNum;
      }
    }
    return { ...cl, assignedDayNumber: bestDay };
  });

  const updatedDestinations: RequestedDestinationItem[] = resolvedItems.map(item => {
    const placement = itemPlacementMap.get(item.id);
    const clusterId = clusterByDestId.get(item.id);
    if (placement) {
      return {
        ...item,
        clusterId,
        schedulingStatus: 'scheduled',
        assignedDayId: placement.dayId,
        assignedDayNumber: placement.dayNumber,
        assignedActivityId: placement.activityId,
        assignedStartTime: placement.startTime,
        assignedEndTime: placement.endTime,
        unscheduledReason: undefined,
      };
    }
    const override = statusOverrides.get(item.id) || {};
    return {
      ...item,
      clusterId,
      ...override,
      schedulingStatus: override.schedulingStatus || 'infeasible',
    };
  });

  const coverageReport = validateAndBuildCoverageReport(
    updatedDestinations,
    finalDays,
    finalizedClusters,
    {
      travelStyle: params.travelStyle,
      dailyUsableMinutes,
    }
  );

  return {
    days: finalDays,
    updatedDestinations,
    clusters: finalizedClusters,
    coverageReport,
  };
}

/**
 * Validates every original user-requested destination against the final generated itinerary
 * and computes exact coverage totals, percentages, and extra-day recommendations.
 * Never counts unverified, optional-only, infeasible, unavailable, or needs_clarification
 * locations as scheduled.
 */
export function validateAndBuildCoverageReport(
  requestedDestinations: RequestedDestinationItem[],
  itineraryDays: ItineraryDay[],
  existingClusters?: GeographicCluster[],
  options?: {
    travelStyle?: 'relaxed' | 'balanced' | 'packed';
    dailyUsableMinutes?: number;
  }
): TripCoverageReport {
  const windowCfg = getPaceWindow(options?.travelStyle || 'balanced');
  const dayCount = Math.max(1, itineraryDays.length);
  const dailyUsableMinutes =
    options?.dailyUsableMinutes ||
    Math.max(180, windowCfg.dayEndMin - windowCfg.dayStartMin - windowCfg.lunchBreakMin);

  // Build quick activity lookup
  const activityMap = new Map<string, { day: ItineraryDay; activity: Activity }>();
  const normalizedTitleMap = new Map<string, { day: ItineraryDay; activity: Activity }>();
  for (const day of itineraryDays) {
    for (const act of day.activities || []) {
      activityMap.set(act.id, { day, activity: act });
      normalizedTitleMap.set(act.title.trim().toLowerCase(), { day, activity: act });
    }
  }

  const audited: RequestedDestinationItem[] = requestedDestinations.map(item => {
    const matchedById = item.assignedActivityId
      ? activityMap.get(item.assignedActivityId)
      : undefined;
    const matchedByTitle =
      !matchedById &&
      item.verificationStatus === 'verified' &&
      !item.isTemporarilyUnavailable
        ? normalizedTitleMap.get((item.resolvedName || item.requestedName).trim().toLowerCase())
        : undefined;

    const match = matchedById || matchedByTitle;
    if (match) {
      return {
        ...item,
        schedulingStatus: 'scheduled',
        assignedDayId: match.day.id,
        assignedDayNumber: match.day.dayNumber,
        assignedActivityId: match.activity.id,
        assignedStartTime: match.activity.startTime,
        assignedEndTime: match.activity.endTime,
        unscheduledReason: undefined,
      };
    }

    // Never silently claim unscheduled item is scheduled
    if (item.schedulingStatus === 'scheduled') {
      return {
        ...item,
        schedulingStatus: item.priority === 'optional' ? 'optional' : 'infeasible',
        assignedDayId: undefined,
        assignedDayNumber: undefined,
        assignedActivityId: undefined,
        assignedStartTime: undefined,
        assignedEndTime: undefined,
        unscheduledReason: 'Removed from itinerary timeline — click Re-Optimize to re-schedule.',
      };
    }
    return item;
  });

  const totalRequested = audited.length;
  const totalVerified = audited.filter(i => i.verificationStatus === 'verified').length;
  const totalScheduled = audited.filter(i => i.schedulingStatus === 'scheduled').length;
  const totalOptional = audited.filter(i => i.schedulingStatus === 'optional').length;
  const totalInfeasible = audited.filter(i => i.schedulingStatus === 'infeasible').length;
  const totalUnavailable = audited.filter(i => i.schedulingStatus === 'temporarily_unavailable').length;
  const totalUnverified = audited.filter(i => i.schedulingStatus === 'unverified').length;
  const totalNeedsClarification = audited.filter(
    i => i.schedulingStatus === 'needs_clarification'
  ).length;

  const mustVisitTotal = audited.filter(i => i.priority === 'must_visit').length;
  const mustVisitScheduled = audited.filter(
    i => i.priority === 'must_visit' && i.schedulingStatus === 'scheduled'
  ).length;

  // Formula strictly required: Scheduled requested destinations / Total requested destinations × 100
  const coveragePercent =
    totalRequested > 0 ? Math.round((totalScheduled / totalRequested) * 1000) / 10 : 100;

  const scheduledMinutes = audited
    .filter(i => i.schedulingStatus === 'scheduled')
    .reduce((sum, i) => sum + (i.estimatedDurationMinutes || 90), 0);

  // Only verified, available, infeasible or deferred-optional stops drive extra-day math
  const unscheduledFeasibleItems = audited.filter(
    i => i.schedulingStatus === 'infeasible' || i.schedulingStatus === 'optional'
  );
  const unscheduledFeasibleMinutes = unscheduledFeasibleItems.reduce(
    (sum, i) => sum + (i.estimatedDurationMinutes || 90) + 25,
    0
  );

  const recommendedExtraDays =
    unscheduledFeasibleItems.length > 0
      ? Math.max(1, Math.ceil(unscheduledFeasibleMinutes / (dailyUsableMinutes * 0.85)))
      : 0;

  const extraDayReason =
    recommendedExtraDays > 0
      ? `Your itinerary includes ${totalRequested} requested location(s). Only ${totalScheduled} can comfortably fit into ${dayCount} day(s) under your current pace and opening hours. We recommend adding ${recommendedExtraDays} day(s) to cover the remaining ${unscheduledFeasibleItems.length} feasible location(s) without overloading any day.`
      : undefined;

  const validationWarnings: string[] = [];
  if (mustVisitScheduled < mustVisitTotal) {
    validationWarnings.push(
      `${mustVisitTotal - mustVisitScheduled} must-visit location(s) could not be scheduled.`
    );
  }
  if (totalNeedsClarification > 0) {
    validationWarnings.push(
      `${totalNeedsClarification} ambiguous location(s) need clarification before scheduling.`
    );
  }
  if (totalUnverified > 0) {
    validationWarnings.push(
      `${totalUnverified} requested location(s) are missing verified geographical coordinates.`
    );
  }
  if (totalUnavailable > 0) {
    validationWarnings.push(
      `${totalUnavailable} location(s) are closed or temporarily unavailable during the selected dates.`
    );
  }

  const accountedCount =
    totalScheduled +
    totalOptional +
    totalInfeasible +
    totalUnavailable +
    totalUnverified +
    totalNeedsClarification;

  const summary: CoverageSummary = {
    totalRequested,
    totalVerified,
    totalScheduled,
    totalOptional,
    totalInfeasible,
    totalUnavailable,
    totalUnverified,
    totalNeedsClarification,
    coveragePercent,
    mustVisitTotal,
    mustVisitScheduled,
    recommendedExtraDays,
    extraDayReason,
    feasibleCapacityMinutes: dayCount * dailyUsableMinutes,
    scheduledMinutes,
    unscheduledFeasibleMinutes,
  };

  return {
    summary,
    destinations: audited,
    clusters: existingClusters || clusterDestinationsGeographically(audited),
    validationPassed: accountedCount === totalRequested,
    validationWarnings,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Incrementally places newly added requested destinations into the best-fitting existing day
 * WITHOUT regenerating or disturbing unaffected days. Falls back to full report update if a
 * stop cannot fit cleanly.
 */
export function applyIncrementalDestinationAdd(
  trip: Trip,
  newItems: RequestedDestinationItem[]
): {
  updatedItinerary: ItineraryDay[];
  updatedRequested: RequestedDestinationItem[];
  coverageReport: TripCoverageReport;
  affectedDayNumbers: number[];
} {
  const existingReq = trip.requestedDestinations || [];
  const existingItinerary = trip.itinerary.map(d => ({
    ...d,
    activities: [...d.activities],
  }));
  const affected = new Set<number>();
  const resolvedNew = newItems.map(item =>
    resolveRequestedDestination(item, trip.destination)
  );
  const windowCfg = getPaceWindow(trip.travelStyle);

  const appendedResults: RequestedDestinationItem[] = [];

  for (const item of resolvedNew) {
    if (
      item.isTemporarilyUnavailable ||
      item.verificationStatus !== 'verified' ||
      item.latitude === undefined ||
      item.longitude === undefined
    ) {
      appendedResults.push({
        ...item,
        schedulingStatus: item.isTemporarilyUnavailable
          ? 'temporarily_unavailable'
          : item.verificationStatus === 'needs_clarification'
          ? 'needs_clarification'
          : 'unverified',
        unscheduledReason:
          item.unavailableReason ||
          item.clarificationPrompt ||
          'Awaiting geographical verification before scheduling.',
      });
      continue;
    }

    // Choose best open day with lowest proximity distance & sufficient remaining window
    let bestDayIdx = -1;
    let bestScore = Infinity;

    for (let i = 0; i < existingItinerary.length; i++) {
      const day = existingItinerary[i];
      if (!isOpenOnDay(item, day.date)) continue;
      const lastAct = day.activities[day.activities.length - 1];
      const cursor = lastAct
        ? timeToMinutes(lastAct.endTime) + windowCfg.restBufferMin + 20
        : windowCfg.dayStartMin;
      const openMin = item.openingHourStart ? timeToMinutes(item.openingHourStart) : windowCfg.dayStartMin;
      const closeMin = item.openingHourEnd ? timeToMinutes(item.openingHourEnd) : windowCfg.dayEndMin;
      const startMin = Math.max(cursor, openMin);
      const endMin = startMin + (item.estimatedDurationMinutes || 90);
      if (endMin > windowCfg.dayEndMin || endMin > closeMin + 5) continue;

      let distKm = 15;
      if (lastAct?.latitude !== undefined && lastAct?.longitude !== undefined) {
        distKm = haversineKm(
          { lat: lastAct.latitude, lng: lastAct.longitude },
          { lat: item.latitude, lng: item.longitude }
        );
      }
      const score = distKm + day.activities.length * 1.5;
      if (score < bestScore) {
        bestScore = score;
        bestDayIdx = i;
      }
    }

    if (bestDayIdx >= 0) {
      const targetDay = existingItinerary[bestDayIdx];
      const lastAct = targetDay.activities[targetDay.activities.length - 1];
      const cursor = lastAct
        ? timeToMinutes(lastAct.endTime) + windowCfg.restBufferMin + 20
        : windowCfg.dayStartMin;
      const openMin = item.openingHourStart ? timeToMinutes(item.openingHourStart) : windowCfg.dayStartMin;
      const startMin = Math.max(cursor, openMin);
      const durMin = Math.max(25, Math.round(item.estimatedDurationMinutes || 90));
      const endMin = startMin + durMin;
      const actId = `act-inc-${targetDay.dayNumber}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

      targetDay.activities.push({
        id: actId,
        title: item.resolvedName || item.requestedName,
        description: item.notes || `Added ${item.priority.replace('_', ' ')} destination.`,
        address: item.address || `${item.resolvedName || item.requestedName}, ${trip.destination}`,
        placeId: item.placeId,
        latitude: item.latitude,
        longitude: item.longitude,
        startTime: minutesToTime(startMin),
        endTime: minutesToTime(endMin),
        durationMinutes: durMin,
        estimatedCost: item.estimatedCost || 0,
        currency: trip.currency,
        category: item.category,
        sortOrder: targetDay.activities.length,
        verificationStatus: 'verified',
      });

      affected.add(targetDay.dayNumber);
      appendedResults.push({
        ...item,
        schedulingStatus: 'scheduled',
        assignedDayId: targetDay.id,
        assignedDayNumber: targetDay.dayNumber,
        assignedActivityId: actId,
        assignedStartTime: minutesToTime(startMin),
        assignedEndTime: minutesToTime(endMin),
      });
    } else {
      appendedResults.push({
        ...item,
        schedulingStatus: item.priority === 'optional' ? 'optional' : 'infeasible',
        unscheduledReason:
          'Could not fit into existing days without overloading schedules — add recommended extra day(s) or re-optimize.',
      });
    }
  }

  const updatedRequested = [...existingReq, ...appendedResults];
  const coverageReport = validateAndBuildCoverageReport(updatedRequested, existingItinerary, undefined, {
    travelStyle: trip.travelStyle,
  });

  return {
    updatedItinerary: existingItinerary,
    updatedRequested: coverageReport.destinations,
    coverageReport,
    affectedDayNumbers: Array.from(affected).sort((a, b) => a - b),
  };
}

/**
 * Computes new endDate ISO string when adding extra days (ONLY called after explicit user consent).
 */
export function computeExtendedEndDate(startDate: string, newDayCount: number): string {
  return addDaysIso(startDate, Math.max(0, newDayCount - 1));
}
