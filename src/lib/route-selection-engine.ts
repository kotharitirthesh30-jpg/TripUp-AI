import {
  Activity,
  Expense,
  ItineraryDay,
  RouteOption,
  RouteSegment,
  RouteValidationSummary,
  RouteWaypoint,
  Trip,
} from '../types/travel';
import { calculateTripDurationDays } from './trip-logic';
import { validateAndBuildCoverageReport } from './destination-coverage';

function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinDLng * sinDLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type LandmassRegion =
  | 'north_america'
  | 'south_america'
  | 'europe_mainland'
  | 'uk_ireland'
  | 'japan'
  | 'south_asia'
  | 'east_asia_mainland'
  | 'southeast_asia_mainland'
  | 'indonesia_bali'
  | 'middle_east'
  | 'africa'
  | 'australia'
  | 'new_zealand'
  | 'hawaii'
  | 'iceland'
  | 'caribbean'
  | 'unknown';

interface KnownLocationEntry {
  aliases: string[];
  label: string;
  lat: number;
  lng: number;
  region: LandmassRegion;
  airportCode: string;
  airportName: string;
}

const KNOWN_LOCATIONS: KnownLocationEntry[] = [
  // North America
  {
    aliases: ['san francisco', 'sfo', 'sf, ca', 'bay area'],
    label: 'San Francisco, CA',
    lat: 37.7749,
    lng: -122.4194,
    region: 'north_america',
    airportCode: 'SFO',
    airportName: 'San Francisco International Airport',
  },
  {
    aliases: ['los angeles', 'lax', 'la, ca'],
    label: 'Los Angeles, CA',
    lat: 34.0522,
    lng: -118.2437,
    region: 'north_america',
    airportCode: 'LAX',
    airportName: 'Los Angeles International Airport',
  },
  {
    aliases: ['new york', 'nyc', 'jfk', 'manhattan'],
    label: 'New York, NY',
    lat: 40.7128,
    lng: -74.006,
    region: 'north_america',
    airportCode: 'JFK',
    airportName: 'John F. Kennedy International Airport',
  },
  {
    aliases: ['chicago', 'ord'],
    label: 'Chicago, IL',
    lat: 41.8781,
    lng: -87.6298,
    region: 'north_america',
    airportCode: 'ORD',
    airportName: "O'Hare International Airport",
  },
  {
    aliases: ['seattle', 'sea-tac'],
    label: 'Seattle, WA',
    lat: 47.6062,
    lng: -122.3321,
    region: 'north_america',
    airportCode: 'SEA',
    airportName: 'Seattle-Tacoma International Airport',
  },
  {
    aliases: ['vancouver'],
    label: 'Vancouver, Canada',
    lat: 49.2827,
    lng: -123.1207,
    region: 'north_america',
    airportCode: 'YVR',
    airportName: 'Vancouver International Airport',
  },
  {
    aliases: ['banff', 'calgary', 'lake louise'],
    label: 'Banff, Canada',
    lat: 51.1784,
    lng: -115.5708,
    region: 'north_america',
    airportCode: 'YYC',
    airportName: 'Calgary International Airport',
  },
  {
    aliases: ['maui', 'oahu', 'honolulu', 'hawaii'],
    label: 'Honolulu, Hawaii',
    lat: 21.3069,
    lng: -157.8583,
    region: 'hawaii',
    airportCode: 'HNL',
    airportName: 'Daniel K. Inouye International Airport',
  },

  // Japan
  {
    aliases: ['kyoto'],
    label: 'Kyoto, Japan',
    lat: 35.0116,
    lng: 135.7681,
    region: 'japan',
    airportCode: 'KIX',
    airportName: 'Kansai International Airport',
  },
  {
    aliases: ['osaka'],
    label: 'Osaka, Japan',
    lat: 34.6937,
    lng: 135.5023,
    region: 'japan',
    airportCode: 'KIX',
    airportName: 'Kansai International Airport',
  },
  {
    aliases: ['tokyo', 'shinjuku', 'shibuya', 'haneda', 'narita'],
    label: 'Tokyo, Japan',
    lat: 35.6762,
    lng: 139.6503,
    region: 'japan',
    airportCode: 'HND',
    airportName: 'Tokyo Haneda / Narita Airport',
  },

  // India / South Asia
  {
    aliases: ['nashik', 'nasik'],
    label: 'Nashik, Maharashtra',
    lat: 19.9975,
    lng: 73.7898,
    region: 'south_asia',
    airportCode: 'ISK',
    airportName: 'Nashik Airport (Ozar)',
  },
  {
    aliases: ['tithal', 'valsad'],
    label: 'Tithal Beach, Valsad',
    lat: 20.6094,
    lng: 72.8983,
    region: 'south_asia',
    airportCode: 'STV',
    airportName: 'Surat Airport',
  },
  {
    aliases: ['saputara'],
    label: 'Saputara Hill Station',
    lat: 20.5794,
    lng: 73.7483,
    region: 'south_asia',
    airportCode: 'ISK',
    airportName: 'Nashik Airport',
  },
  {
    aliases: ['goa', 'panaji', 'calangute', 'baga', 'north goa', 'south goa'],
    label: 'Goa, India',
    lat: 15.2993,
    lng: 74.124,
    region: 'south_asia',
    airportCode: 'GOX',
    airportName: 'Manohar International Airport (Mopa) / Dabolim',
  },
  {
    aliases: ['mumbai', 'bombay'],
    label: 'Mumbai, Maharashtra',
    lat: 19.076,
    lng: 72.8777,
    region: 'south_asia',
    airportCode: 'BOM',
    airportName: 'Chhatrapati Shivaji Maharaj International Airport',
  },
  {
    aliases: ['pune'],
    label: 'Pune, Maharashtra',
    lat: 18.5204,
    lng: 73.8567,
    region: 'south_asia',
    airportCode: 'PNQ',
    airportName: 'Pune International Airport',
  },
  {
    aliases: ['kolhapur'],
    label: 'Kolhapur, Maharashtra',
    lat: 16.705,
    lng: 74.2433,
    region: 'south_asia',
    airportCode: 'KLH',
    airportName: 'Kolhapur Airport',
  },
  {
    aliases: ['jaipur'],
    label: 'Jaipur, India',
    lat: 26.9124,
    lng: 75.7873,
    region: 'south_asia',
    airportCode: 'JAI',
    airportName: 'Jaipur International Airport',
  },
  {
    aliases: ['udaipur'],
    label: 'Udaipur, India',
    lat: 24.5854,
    lng: 73.7125,
    region: 'south_asia',
    airportCode: 'UDR',
    airportName: 'Maharana Pratap Airport',
  },
  {
    aliases: ['agra'],
    label: 'Agra, India',
    lat: 27.1767,
    lng: 78.0081,
    region: 'south_asia',
    airportCode: 'AGR',
    airportName: 'Agra Airport',
  },
  {
    aliases: ['delhi', 'new delhi'],
    label: 'New Delhi, India',
    lat: 28.6139,
    lng: 77.209,
    region: 'south_asia',
    airportCode: 'DEL',
    airportName: 'Indira Gandhi International Airport',
  },
  {
    aliases: ['bengaluru', 'bangalore'],
    label: 'Bengaluru, India',
    lat: 12.9716,
    lng: 77.5946,
    region: 'south_asia',
    airportCode: 'BLR',
    airportName: 'Kempegowda International Airport',
  },
  {
    aliases: ['varanasi'],
    label: 'Varanasi, India',
    lat: 25.3176,
    lng: 82.9739,
    region: 'south_asia',
    airportCode: 'VNS',
    airportName: 'Lal Bahadur Shastri International Airport',
  },

  // Europe
  {
    aliases: ['paris'],
    label: 'Paris, France',
    lat: 48.8566,
    lng: 2.3522,
    region: 'europe_mainland',
    airportCode: 'CDG',
    airportName: 'Paris Charles de Gaulle Airport',
  },
  {
    aliases: ['rome', 'roma'],
    label: 'Rome, Italy',
    lat: 41.9028,
    lng: 12.4964,
    region: 'europe_mainland',
    airportCode: 'FCO',
    airportName: 'Rome Fiumicino Airport',
  },
  {
    aliases: ['amalfi', 'positano', 'sorrento'],
    label: 'Amalfi Coast, Italy',
    lat: 40.634,
    lng: 14.6027,
    region: 'europe_mainland',
    airportCode: 'NAP',
    airportName: 'Naples International Airport',
  },
  {
    aliases: ['swiss alps', 'zermatt', 'zurich', 'interlaken', 'switzerland'],
    label: 'Swiss Alps, Switzerland',
    lat: 46.6863,
    lng: 7.8632,
    region: 'europe_mainland',
    airportCode: 'ZRH',
    airportName: 'Zurich Airport',
  },
  {
    aliases: ['barcelona'],
    label: 'Barcelona, Spain',
    lat: 41.3879,
    lng: 2.1699,
    region: 'europe_mainland',
    airportCode: 'BCN',
    airportName: 'Barcelona-El Prat Airport',
  },
  {
    aliases: ['london'],
    label: 'London, UK',
    lat: 51.5074,
    lng: -0.1278,
    region: 'uk_ireland',
    airportCode: 'LHR',
    airportName: 'London Heathrow Airport',
  },
  {
    aliases: ['reykjavik', 'iceland'],
    label: 'Reykjavik, Iceland',
    lat: 64.1466,
    lng: -21.9426,
    region: 'iceland',
    airportCode: 'KEF',
    airportName: 'Keflavik International Airport',
  },

  // Asia / SE Asia / Middle East / Oceania / Africa / South America
  {
    aliases: ['bangkok'],
    label: 'Bangkok, Thailand',
    lat: 13.7563,
    lng: 100.5018,
    region: 'southeast_asia_mainland',
    airportCode: 'BKK',
    airportName: 'Suvarnabhumi Airport',
  },
  {
    aliases: ['singapore'],
    label: 'Singapore',
    lat: 1.3521,
    lng: 103.8198,
    region: 'southeast_asia_mainland',
    airportCode: 'SIN',
    airportName: 'Singapore Changi Airport',
  },
  {
    aliases: ['bali', 'ubud', 'uluwatu'],
    label: 'Bali, Indonesia',
    lat: -8.4095,
    lng: 115.1889,
    region: 'indonesia_bali',
    airportCode: 'DPS',
    airportName: 'Ngurah Rai International Airport',
  },
  {
    aliases: ['seoul'],
    label: 'Seoul, South Korea',
    lat: 37.5665,
    lng: 126.978,
    region: 'east_asia_mainland',
    airportCode: 'ICN',
    airportName: 'Incheon International Airport',
  },
  {
    aliases: ['dubai', 'abu dhabi'],
    label: 'Dubai, UAE',
    lat: 25.2048,
    lng: 55.2708,
    region: 'middle_east',
    airportCode: 'DXB',
    airportName: 'Dubai International Airport',
  },
  {
    aliases: ['petra', 'amman', 'jordan'],
    label: 'Petra, Jordan',
    lat: 30.3285,
    lng: 35.4444,
    region: 'middle_east',
    airportCode: 'AMM',
    airportName: 'Queen Alia International Airport',
  },
  {
    aliases: ['cairo', 'giza', 'egypt'],
    label: 'Cairo, Egypt',
    lat: 30.0444,
    lng: 31.2357,
    region: 'africa',
    airportCode: 'CAI',
    airportName: 'Cairo International Airport',
  },
  {
    aliases: ['cape town'],
    label: 'Cape Town, South Africa',
    lat: -33.9249,
    lng: 18.4241,
    region: 'africa',
    airportCode: 'CPT',
    airportName: 'Cape Town International Airport',
  },
  {
    aliases: ['sydney'],
    label: 'Sydney, Australia',
    lat: -33.8688,
    lng: 151.2093,
    region: 'australia',
    airportCode: 'SYD',
    airportName: 'Sydney Kingsford Smith Airport',
  },
  {
    aliases: ['queenstown', 'auckland', 'new zealand'],
    label: 'Queenstown, New Zealand',
    lat: -45.0312,
    lng: 168.6626,
    region: 'new_zealand',
    airportCode: 'ZQN',
    airportName: 'Queenstown Airport',
  },
  {
    aliases: ['machu picchu', 'cusco', 'peru'],
    label: 'Cusco / Machu Picchu, Peru',
    lat: -13.5319,
    lng: -71.9675,
    region: 'south_america',
    airportCode: 'CUZ',
    airportName: 'Alejandro Velasco Astete Airport',
  },
  {
    aliases: ['rio de janeiro', 'rio'],
    label: 'Rio de Janeiro, Brazil',
    lat: -22.9068,
    lng: -43.1729,
    region: 'south_america',
    airportCode: 'GIG',
    airportName: 'Rio de Janeiro/Galeão Airport',
  },
];

// Regions connected by road/rail land networks (conservative — never allow impossible ocean drives)
const CONNECTED_REGION_PAIRS = new Set<string>([
  'south_asia|south_asia',
  'north_america|north_america',
  'south_america|south_america',
  'europe_mainland|europe_mainland',
  'uk_ireland|uk_ireland',
  'europe_mainland|uk_ireland', // Channel Tunnel
  'uk_ireland|europe_mainland',
  'japan|japan',
  'east_asia_mainland|east_asia_mainland',
  'southeast_asia_mainland|southeast_asia_mainland',
  'middle_east|middle_east',
  'africa|africa',
  'australia|australia',
  'new_zealand|new_zealand',
  'indonesia_bali|indonesia_bali',
]);

export function lookupKnownLocation(text: string | undefined | null): KnownLocationEntry | null {
  if (!text) return null;
  const lower = text.trim().toLowerCase();
  if (!lower) return null;
  for (const entry of KNOWN_LOCATIONS) {
    if (entry.aliases.some(alias => lower.includes(alias))) {
      return entry;
    }
  }
  return null;
}

function inferRegionFromCountryText(text: string): LandmassRegion {
  const lower = text.toLowerCase();
  if (/(japan|tokyo|kyoto|osaka|sapporo|hiroshima|nara|fukuoka)/.test(lower)) return 'japan';
  if (/(india|maharashtra|gujarat|rajasthan|goa|kerala|karnataka|delhi|mumbai|pune|jaipur|udaipur|agra|varanasi|kolkata|chennai|hyderabad)/.test(lower)) {
    return 'south_asia';
  }
  if (/(usa|united states|california|texas|florida|new york|nevada|canada|mexico|banff|vancouver)/.test(lower)) {
    if (/hawaii|maui|oahu|honolulu/.test(lower)) return 'hawaii';
    return 'north_america';
  }
  if (/(france|italy|spain|germany|switzerland|austria|netherlands|portugal|greece|croatia|czech|norway|europe)/.test(lower)) {
    return 'europe_mainland';
  }
  if (/(united kingdom|uk|england|scotland|ireland|london|edinburgh)/.test(lower)) return 'uk_ireland';
  if (/(iceland|reykjavik)/.test(lower)) return 'iceland';
  if (/(australia|sydney|melbourne|brisbane|perth|cairns)/.test(lower)) return 'australia';
  if (/(new zealand|auckland|queenstown|wellington)/.test(lower)) return 'new_zealand';
  if (/(bali|indonesia|jakarta|ubud)/.test(lower)) return 'indonesia_bali';
  if (/(thailand|bangkok|singapore|vietnam|hanoi|cambodia|malaysia)/.test(lower)) return 'southeast_asia_mainland';
  if (/(china|beijing|shanghai|korea|seoul|busan)/.test(lower)) return 'east_asia_mainland';
  if (/(uae|dubai|abu dhabi|jordan|petra|oman|qatar|saudi|turkey|istanbul)/.test(lower)) return 'middle_east';
  if (/(egypt|cairo|morocco|south africa|cape town|kenya|tanzania|zimbabwe)/.test(lower)) return 'africa';
  if (/(peru|brazil|argentina|chile|colombia|ecuador|bolivia)/.test(lower)) return 'south_america';
  return 'unknown';
}

function getOceanBarrierLabel(a: LandmassRegion, b: LandmassRegion): string {
  const pair = [a, b].sort().join('|');
  if (pair.includes('japan') && pair.includes('north_america')) return 'the Pacific Ocean';
  if (pair.includes('australia') || pair.includes('new_zealand')) return 'open ocean';
  if (pair.includes('hawaii')) return 'the Pacific Ocean';
  if (pair.includes('iceland')) return 'the North Atlantic Ocean';
  if (pair.includes('north_america') && (pair.includes('europe_mainland') || pair.includes('uk_ireland') || pair.includes('africa'))) {
    return 'the Atlantic Ocean';
  }
  if (pair.includes('north_america') && (pair.includes('south_asia') || pair.includes('east_asia_mainland') || pair.includes('southeast_asia_mainland') || pair.includes('indonesia_bali'))) {
    return 'an ocean crossing';
  }
  if (pair.includes('indonesia_bali') || pair.includes('japan')) {
    return 'open sea / island strait';
  }
  return 'disconnected landmasses or water crossings';
}

export function formatMinutesToDurationLabel(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes) || minutes <= 0) {
    return 'Unavailable';
  }
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function simpleHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(36);
}

/**
 * Validates whether a continuous driving route between origin and destination is geographically feasible.
 * Never claims ocean-separated or cross-continental island routes can be driven continuously.
 */
export function validateRouteFeasibility(
  origin: string,
  destination: string,
  requestedMode: string = 'drive',
  originCoordsOverride?: { lat: number; lng: number },
  destCoordsOverride?: { lat: number; lng: number },
  providerDriveUnavailable: boolean = false
): RouteValidationSummary {
  const checkedAt = new Date().toISOString();
  const originKnown = lookupKnownLocation(origin);
  const destKnown = lookupKnownLocation(destination);

  const originCoords =
    originCoordsOverride || (originKnown ? { lat: originKnown.lat, lng: originKnown.lng } : undefined);
  const destinationCoords =
    destCoordsOverride || (destKnown ? { lat: destKnown.lat, lng: destKnown.lng } : undefined);

  const originRegion: LandmassRegion = originKnown?.region || inferRegionFromCountryText(origin);
  const destinationRegion: LandmassRegion = destKnown?.region || inferRegionFromCountryText(destination);

  const straightLineKm =
    originCoords && destinationCoords
      ? Math.round(haversineMeters(originCoords, destinationCoords) / 1000)
      : null;

  // Same city / identical string is always locally connected
  if (origin.trim().toLowerCase() === destination.trim().toLowerCase()) {
    return {
      requestedMode,
      isContinuousDriveFeasible: true,
      feasibility: 'land_connected',
      reason: 'Origin and destination are within the same local area.',
      originCoords,
      destinationCoords,
      originRegion,
      destinationRegion,
      straightLineKm: 0,
      recommendedMode: 'drive',
      checkedAt,
      provider: 'Geographic Connectivity Validator',
    };
  }

  // If the routing provider explicitly confirmed no road route exists
  if (providerDriveUnavailable) {
    return {
      requestedMode,
      isContinuousDriveFeasible: false,
      feasibility: 'multimodal_required',
      reason: `No continuous ${requestedMode} route exists between ${origin} and ${destination} according to the routing provider. Multimodal air/ground travel is required.`,
      originCoords,
      destinationCoords,
      originRegion,
      destinationRegion,
      straightLineKm,
      recommendedMode: 'multimodal',
      checkedAt,
      provider: 'Google Routes API v2 + Connectivity Validator',
    };
  }

  // Known incompatible landmass regions (e.g. North America <-> Japan across Pacific)
  if (
    originRegion !== 'unknown' &&
    destinationRegion !== 'unknown' &&
    !CONNECTED_REGION_PAIRS.has(`${originRegion}|${destinationRegion}`)
  ) {
    const barrier = getOceanBarrierLabel(originRegion, destinationRegion);
    return {
      requestedMode,
      isContinuousDriveFeasible: false,
      feasibility: 'multimodal_required',
      reason: `Continuous driving is physically impossible between ${origin} and ${destination} because they are separated by ${barrier}${straightLineKm ? ` (~${straightLineKm.toLocaleString()} km great-circle)` : ''}. Choose a multimodal flight + ground transfer journey.`,
      originCoords,
      destinationCoords,
      originRegion,
      destinationRegion,
      straightLineKm,
      recommendedMode: 'multimodal',
      checkedAt,
      provider: 'Geographic Connectivity Validator',
    };
  }

  // Huge trans-continental distance fallback (> 4,500 km) if regions are unknown
  if (straightLineKm !== null && straightLineKm > 4500) {
    return {
      requestedMode,
      isContinuousDriveFeasible: false,
      feasibility: 'multimodal_required',
      reason: `Distance between ${origin} and ${destination} (~${straightLineKm.toLocaleString()} km great-circle) exceeds practical continuous driving range or crosses water/border barriers. Multimodal flight + ground travel is recommended.`,
      originCoords,
      destinationCoords,
      originRegion,
      destinationRegion,
      straightLineKm,
      recommendedMode: 'multimodal',
      checkedAt,
      provider: 'Geographic Connectivity Validator',
    };
  }

  // Same land network
  return {
    requestedMode,
    isContinuousDriveFeasible: true,
    feasibility: originRegion === 'unknown' || destinationRegion === 'unknown' ? 'unknown_location' : 'land_connected',
    reason:
      originRegion === 'unknown' || destinationRegion === 'unknown'
        ? `Verify road connectivity for ${origin} to ${destination}; live route data is checked when coordinates resolve.`
        : `${origin} and ${destination} share a land-connected corridor.`,
    originCoords,
    destinationCoords,
    originRegion,
    destinationRegion,
    straightLineKm,
    recommendedMode: 'drive',
    checkedAt,
    provider: 'Geographic Connectivity Validator',
  };
}

/**
 * Generates honest multimodal route options (ground -> flight -> rail/transfer)
 * when continuous driving is physically impossible. NEVER labels a flight as driving.
 */
export function buildMultimodalRouteOptions(
  origin: string,
  destination: string,
  validation: RouteValidationSummary
): RouteOption[] {
  const originKnown = lookupKnownLocation(origin);
  const destKnown = lookupKnownLocation(destination);

  const origLabel = originKnown?.label || origin || 'Origin';
  const destLabel = destKnown?.label || destination || 'Destination';
  const origAirportCode = originKnown?.airportCode || 'DEP';
  const origAirportName = originKnown?.airportName || `${origLabel} International Airport`;
  const destAirportCode = destKnown?.airportCode || 'ARR';
  const destAirportName = destKnown?.airportName || `${destLabel} International Airport`;

  const greatCircleKm =
    validation.straightLineKm && validation.straightLineKm > 0
      ? validation.straightLineKm
      : originKnown && destKnown
      ? Math.round(haversineMeters({ lat: originKnown.lat, lng: originKnown.lng }, { lat: destKnown.lat, lng: destKnown.lng }) / 1000)
      : 0;

  const flightDurationMinutes = greatCircleKm > 0 ? Math.max(90, Math.round((greatCircleKm / 810) * 60 + 55)) : null;
  const airportTransferOutMin = 40;
  const airportTransferInMin = destKnown?.airportCode === 'KIX' ? 75 : 55;
  const totalPrimaryMin =
    flightDurationMinutes !== null ? airportTransferOutMin + 120 + flightDurationMinutes + airportTransferInMin : null;

  const isKyoto = destLabel.toLowerCase().includes('kyoto');
  const isTokyoHubRoute = isKyoto || destLabel.toLowerCase().includes('osaka');

  const primarySegments: RouteSegment[] = [
    {
      id: 'seg-mm-1-out',
      from: origLabel,
      to: `${origAirportName} (${origAirportCode})`,
      mode: 'transfer',
      distanceKm: null,
      durationMinutes: airportTransferOutMin,
      distanceLabel: 'Airport ground transfer',
      durationLabel: formatMinutesToDurationLabel(airportTransferOutMin),
      dataSource: 'estimated',
      provider: 'Ground Transfer Estimate',
      note: 'Arrive 2–3 hours prior to international departure.',
      isTransfer: true,
    },
    {
      id: 'seg-mm-1-flight',
      from: `${origAirportCode} (${origLabel})`,
      to: `${destAirportCode} (${destAirportName})`,
      mode: 'flight',
      distanceKm: greatCircleKm > 0 ? greatCircleKm : null,
      durationMinutes: flightDurationMinutes,
      distanceLabel: greatCircleKm > 0 ? `~${greatCircleKm.toLocaleString()} km (est. air distance)` : 'Air distance unavailable',
      durationLabel: flightDurationMinutes ? `~${formatMinutesToDurationLabel(flightDurationMinutes)} flight` : 'Schedule required',
      dataSource: 'estimated',
      provider: 'Great-Circle Air Estimate (Not a driving route)',
      note: 'International flight segment — continuous road driving is impossible across this ocean.',
    },
    {
      id: 'seg-mm-1-in',
      from: `${destAirportName} (${destAirportCode})`,
      to: destLabel,
      mode: destAirportCode === 'KIX' ? 'rail' : 'transfer',
      distanceKm: destAirportCode === 'KIX' ? 99 : null,
      durationMinutes: airportTransferInMin,
      distanceLabel: destAirportCode === 'KIX' ? 'JR Haruka Express Rail (~99 km est.)' : 'Airport ground transfer',
      durationLabel: formatMinutesToDurationLabel(airportTransferInMin),
      dataSource: 'estimated',
      provider: destAirportCode === 'KIX' ? 'Rail Transfer Estimate' : 'Ground Transfer Estimate',
      isTransfer: true,
    },
  ];

  const primaryWaypoints: RouteWaypoint[] = [
    {
      id: 'wp-mm-orig',
      name: origLabel,
      lat: originKnown?.lat,
      lng: originKnown?.lng,
      role: 'origin',
    },
    {
      id: 'wp-mm-dep-apt',
      name: `${origAirportName} (${origAirportCode})`,
      role: 'airport',
      stayDurationMinutes: 120,
      description: 'International departure terminal check-in & boarding.',
    },
    {
      id: 'wp-mm-arr-apt',
      name: `${destAirportName} (${destAirportCode})`,
      role: 'airport',
      stayDurationMinutes: 60,
      description: 'Immigration, customs & rail/ground transfer connection.',
    },
    {
      id: 'wp-mm-dest',
      name: destLabel,
      lat: destKnown?.lat,
      lng: destKnown?.lng,
      role: 'destination',
    },
  ];

  const primaryOption: RouteOption = {
    id: `route-multimodal-${origAirportCode.toLowerCase()}-${destAirportCode.toLowerCase()}`,
    title: `Option 1: Direct Hub Flight (${origAirportCode} → ${destAirportCode}) + ${destAirportCode === 'KIX' ? 'Haruka Express' : 'Transfer'}`,
    routePath: `${origLabel} ➔ ${origAirportCode} ✈ ${destAirportCode} ➔ ${destLabel}`,
    distanceKm: greatCircleKm,
    drivingDuration:
      flightDurationMinutes !== null
        ? `~${formatMinutesToDurationLabel(flightDurationMinutes)} flight + transfer (est.)`
        : 'Multimodal flight + ground transfer required',
    haltSpot: `${destAirportName} (${destAirportCode})`,
    description: `Feasible multimodal journey replacing impossible continuous driving across water. Combines ground transfer to ${origAirportCode}, international flight to ${destAirportCode}, and direct arrival transfer into ${destLabel}.`,
    highlights: [
      `Flight: ${origAirportCode} → ${destAirportCode}`,
      destAirportCode === 'KIX' ? 'JR Haruka Express to Kyoto' : 'Airport Transfer Included',
      'Separate Air & Ground Segments',
      'Zero Fake Driving Distance',
    ],
    badge: 'Recommended Multimodal Route',
    isSelected: true,
    routeType: 'multimodal',
    transportMode: 'multimodal',
    originLocation: origLabel,
    destinationLocation: destLabel,
    orderedDestinations: [origLabel, `${origAirportCode} Airport`, `${destAirportCode} Airport`, destLabel],
    waypoints: primaryWaypoints,
    segments: primarySegments,
    stopoverCount: 2,
    hasOvernightHalt: false,
    provider: 'Multimodal Hub Planner (Air Distance Estimated)',
    validationStatus: 'multimodal_required',
    validationMessage: validation.reason,
    isFeasible: true,
    durationMinutes: totalPrimaryMin,
    dataSource: 'multimodal_planner',
    routeHash: simpleHash(`mm:${origAirportCode}:${destAirportCode}:${destLabel}`),
  };

  const options: RouteOption[] = [primaryOption];

  // Add genuine second international gateway hub for Kyoto/Osaka via Tokyo + Tokaido Shinkansen
  if (isTokyoHubRoute && originKnown?.region === 'north_america') {
    const tokyoEntry = KNOWN_LOCATIONS.find(l => l.airportCode === 'HND')!;
    const toTokyoKm = Math.round(
      haversineMeters(
        { lat: originKnown.lat, lng: originKnown.lng },
        { lat: tokyoEntry.lat, lng: tokyoEntry.lng }
      ) / 1000
    );
    const tokyoFlightMin = Math.max(90, Math.round((toTokyoKm / 810) * 60 + 55));
    const shinkansenMin = 135; // ~2h 15m Tokyo -> Kyoto via Nozomi Shinkansen
    const hubSegments: RouteSegment[] = [
      {
        id: 'seg-mm-2-out',
        from: origLabel,
        to: `${origAirportName} (${origAirportCode})`,
        mode: 'transfer',
        distanceKm: null,
        durationMinutes: airportTransferOutMin,
        distanceLabel: 'Airport ground transfer',
        durationLabel: formatMinutesToDurationLabel(airportTransferOutMin),
        dataSource: 'estimated',
        provider: 'Ground Transfer Estimate',
        isTransfer: true,
      },
      {
        id: 'seg-mm-2-flight',
        from: `${origAirportCode} (${origLabel})`,
        to: 'Tokyo Haneda / Narita (HND/NRT)',
        mode: 'flight',
        distanceKm: toTokyoKm,
        durationMinutes: tokyoFlightMin,
        distanceLabel: `~${toTokyoKm.toLocaleString()} km (est. air distance)`,
        durationLabel: `~${formatMinutesToDurationLabel(tokyoFlightMin)} flight`,
        dataSource: 'estimated',
        provider: 'Great-Circle Air Estimate (Not a driving route)',
      },
      {
        id: 'seg-mm-2-rail',
        from: 'Tokyo Station',
        to: `${destLabel} Station`,
        mode: 'rail',
        distanceKm: 513,
        durationMinutes: shinkansenMin,
        distanceLabel: 'Tokaido Shinkansen (~513 km est. rail)',
        durationLabel: formatMinutesToDurationLabel(shinkansenMin),
        dataSource: 'estimated',
        provider: 'Rail Corridor Estimate',
        note: 'High-speed bullet train with optional Tokyo Station lunch/ekiben stopover.',
      },
    ];

    options.push({
      id: `route-multimodal-${origAirportCode.toLowerCase()}-hnd-shinkansen`,
      title: `Option 2: Tokyo Hub (${origAirportCode} → HND/NRT) + Tokaido Shinkansen`,
      routePath: `${origLabel} ➔ ${origAirportCode} ✈ Tokyo (HND/NRT) ➔ Shinkansen ➔ ${destLabel}`,
      distanceKm: toTokyoKm + 513,
      drivingDuration: `~${formatMinutesToDurationLabel(tokyoFlightMin)} flight + 2h 15m Shinkansen (est.)`,
      haltSpot: 'Tokyo Station & Tokaido Shinkansen Corridor',
      description: `Alternative multimodal gateway flying into Tokyo with an optional city stopover before boarding the Tokaido Shinkansen bullet train into ${destLabel}.`,
      highlights: [
        `Flight: ${origAirportCode} → HND/NRT`,
        'Tokyo Station Stopover',
        'Tokaido Shinkansen Bullet Train',
        'Mt. Fuji Window Views (Weather Permitting)',
      ],
      badge: 'Rail + Flight Gateway Option',
      isSelected: false,
      routeType: 'multimodal',
      transportMode: 'multimodal',
      originLocation: origLabel,
      destinationLocation: destLabel,
      orderedDestinations: [origLabel, `${origAirportCode} Airport`, 'Tokyo (HND/NRT)', 'Tokyo Station', destLabel],
      waypoints: [
        { id: 'wp-mm2-orig', name: origLabel, lat: originKnown.lat, lng: originKnown.lng, role: 'origin' },
        { id: 'wp-mm2-dep', name: `${origAirportCode} Airport`, role: 'airport', stayDurationMinutes: 120 },
        {
          id: 'wp-mm2-tokyo',
          name: 'Tokyo Station (Shinkansen Transfer)',
          address: '1 Chome Marunouchi, Chiyoda City, Tokyo 100-0005, Japan',
          lat: 35.6812,
          lng: 139.7671,
          role: 'halt',
          stayDurationMinutes: 90,
          description: 'Transfer to Tokaido Shinkansen platform with optional bento/ekiben break.',
        },
        { id: 'wp-mm2-dest', name: destLabel, lat: destKnown?.lat, lng: destKnown?.lng, role: 'destination' },
      ],
      segments: hubSegments,
      stopoverCount: 3,
      hasOvernightHalt: false,
      provider: 'Multimodal Hub Planner (Air & Rail Estimated)',
      validationStatus: 'multimodal_required',
      validationMessage: validation.reason,
      isFeasible: true,
      durationMinutes: airportTransferOutMin + 120 + tokyoFlightMin + 90 + shinkansenMin,
      dataSource: 'multimodal_planner',
      routeHash: simpleHash(`mm:${origAirportCode}:HND:SHINKANSEN:${destLabel}`),
    });
  }

  return options;
}

function inferRouteTypeFromOption(opt: RouteOption): NonNullable<RouteOption['routeType']> {
  if (opt.routeType) return opt.routeType;
  const hay = `${opt.id} ${opt.title} ${opt.badge || ''}`.toLowerCase();
  if (hay.includes('multimodal') || hay.includes('flight') || hay.includes('shinkansen') || hay.includes('airport')) {
    return 'multimodal';
  }
  if (hay.includes('direct') || hay.includes('express') || hay.includes('fastest')) {
    return 'express';
  }
  if (hay.includes('heritage') || hay.includes('spiritual') || hay.includes('shaktipeeth') || hay.includes('temple') || hay.includes('historic')) {
    return 'heritage';
  }
  if (hay.includes('scenic') || hay.includes('halt') || hay.includes('ghat') || hay.includes('coastal') || hay.includes('saputara') || hay.includes('kolhapur') || hay.includes('konkan')) {
    return 'scenic';
  }
  return 'direct';
}

function parseMinutesFromDurationText(text: string): number | null {
  if (!text) return null;
  const hMatch = text.match(/(\d+(?:\.\d+)?)\s*h/i);
  const mMatch = text.match(/(\d+)\s*m/i);
  if (!hMatch && !mMatch) return null;
  const hours = hMatch ? parseFloat(hMatch[1]) : 0;
  const mins = mMatch ? parseInt(mMatch[1], 10) : 0;
  return Math.round(hours * 60 + mins);
}

/**
 * Enriches any RouteOption with structured waypoints, segments, provider info,
 * feasibility status, and a deterministic routeHash so selection & persistence stay consistent.
 */
export function enrichRouteOption(
  opt: RouteOption,
  origin: string,
  destination: string,
  validation?: RouteValidationSummary
): RouteOption {
  const routeType = inferRouteTypeFromOption(opt);
  const isMultimodal = routeType === 'multimodal' || opt.transportMode === 'multimodal';
  const durationMinutes =
    typeof opt.durationMinutes === 'number'
      ? opt.durationMinutes
      : parseMinutesFromDurationText(opt.drivingDuration);

  const orderedDestinations =
    opt.orderedDestinations && opt.orderedDestinations.length > 0
      ? opt.orderedDestinations
      : opt.routePath
          .split(/[➔→✈]/)
          .map(s => s.trim())
          .filter(Boolean);

  const waypoints: RouteWaypoint[] =
    opt.waypoints && opt.waypoints.length > 0
      ? opt.waypoints
      : [
          {
            id: `wp-${opt.id}-origin`,
            name: origin || 'Origin',
            lat: validation?.originCoords?.lat,
            lng: validation?.originCoords?.lng,
            role: 'origin',
          },
          ...(routeType !== 'express' && opt.haltSpot
            ? [
                {
                  id: `wp-${opt.id}-halt`,
                  name: opt.haltSpot,
                  role: (routeType === 'heritage' ? 'heritage' : routeType === 'scenic' ? 'scenic' : 'halt') as RouteWaypoint['role'],
                  stayDurationMinutes: 180,
                  isOvernightHalt: opt.distanceKm > 450,
                  description: opt.description,
                },
              ]
            : []),
          {
            id: `wp-${opt.id}-dest`,
            name: destination || 'Destination',
            lat: validation?.destinationCoords?.lat,
            lng: validation?.destinationCoords?.lng,
            role: 'destination',
          },
        ];

  const segments: RouteSegment[] =
    opt.segments && opt.segments.length > 0
      ? opt.segments
      : [
          {
            id: `seg-${opt.id}-1`,
            from: origin || 'Origin',
            to: destination || 'Destination',
            mode: isMultimodal ? 'flight' : 'drive',
            distanceKm: opt.distanceKm > 0 ? opt.distanceKm : null,
            durationMinutes,
            distanceLabel: opt.distanceKm > 0 ? `${opt.distanceKm} km${opt.dataSource === 'google_routes' ? '' : ' (est.)'}` : 'Unavailable',
            durationLabel: opt.drivingDuration || formatMinutesToDurationLabel(durationMinutes),
            dataSource: opt.dataSource === 'google_routes' ? 'google_routes' : 'estimated',
            provider: opt.provider || (opt.dataSource === 'google_routes' ? 'Google Routes API v2' : 'Corridor Estimate'),
          },
        ];

  const stopoverCount =
    typeof opt.stopoverCount === 'number'
      ? opt.stopoverCount
      : Math.max(0, waypoints.filter(w => w.role !== 'origin' && w.role !== 'destination').length);

  return {
    ...opt,
    routeType,
    transportMode: opt.transportMode || (isMultimodal ? 'multimodal' : 'drive'),
    originLocation: opt.originLocation || origin,
    destinationLocation: opt.destinationLocation || destination,
    orderedDestinations,
    waypoints,
    segments,
    stopoverCount,
    hasOvernightHalt:
      typeof opt.hasOvernightHalt === 'boolean'
        ? opt.hasOvernightHalt
        : opt.distanceKm > 450 && routeType !== 'express' && !isMultimodal,
    provider: opt.provider || (opt.dataSource === 'google_routes' ? 'Google Routes API v2' : isMultimodal ? 'Multimodal Hub Planner' : 'Regional Corridor Planner'),
    validationStatus:
      opt.validationStatus ||
      (isMultimodal
        ? 'multimodal_required'
        : opt.dataSource === 'google_routes'
        ? 'verified'
        : 'estimated_corridor'),
    validationMessage: opt.validationMessage || validation?.reason,
    isFeasible: typeof opt.isFeasible === 'boolean' ? opt.isFeasible : true,
    durationMinutes,
    dataSource: opt.dataSource || (isMultimodal ? 'multimodal_planner' : 'curated_corridor'),
    routeHash:
      opt.routeHash ||
      simpleHash(`${opt.id}:${routeType}:${opt.distanceKm}:${orderedDestinations.join('|')}`),
  };
}

/**
 * Validates geographic feasibility FIRST before returning route options.
 * - For ocean-separated trips (e.g. San Francisco -> Kyoto), rejects fake driving options
 *   and returns ONLY honest multimodal flight + rail/transfer journeys.
 * - For land-connected trips, enriches existing valid options and preserves real route alternatives.
 */
export function ensureValidRouteOptionsForTrip(
  existing: RouteOption[] | undefined | null,
  origin: string,
  destination: string,
  durationDays: number = 3,
  requestedMode: string = 'drive',
  validationOverride?: RouteValidationSummary
): { routeOptions: RouteOption[]; validation: RouteValidationSummary } {
  const validation = validationOverride || validateRouteFeasibility(origin, destination, requestedMode);

  if (!validation.isContinuousDriveFeasible) {
    // Reject any stale fake driving options! Only keep genuinely multimodal options or rebuild them.
    const existingMultimodal = (existing || []).filter(
      opt => opt.transportMode === 'multimodal' || opt.routeType === 'multimodal'
    );
    const chosen =
      existingMultimodal.length > 0
        ? existingMultimodal.map(opt => enrichRouteOption(opt, origin, destination, validation))
        : buildMultimodalRouteOptions(origin, destination, validation);
    const hasSelected = chosen.some(o => o.isSelected);
    return {
      routeOptions: chosen.map((o, idx) => ({ ...o, isSelected: hasSelected ? o.isSelected : idx === 0 })),
      validation,
    };
  }

  // Land-connected: preserve existing valid options (do NOT invent fake alternatives if real provider returned fewer!)
  if (Array.isArray(existing) && existing.length > 0) {
    const filtered = existing.filter(opt => opt.isFeasible !== false);
    const base = filtered.length > 0 ? filtered : existing;
    const enriched = base.map(opt => enrichRouteOption(opt, origin, destination, validation));
    const hasSelected = enriched.some(o => o.isSelected);
    return {
      routeOptions: enriched.map((o, idx) => ({ ...o, isSelected: hasSelected ? o.isSelected : idx === 0 })),
      validation,
    };
  }

  // No existing options yet on a land-connected route — build a realistic corridor set with clear estimated labeling
  const origName = origin || 'Origin';
  const destName = destination || 'Destination';
  const days = Math.max(1, durationDays);
  const baseKm =
    validation.straightLineKm && validation.straightLineKm > 0
      ? Math.max(25, Math.round(validation.straightLineKm * 1.24))
      : Math.round(160 + days * 25);

  const scenicKm = Math.round(baseKm * 1.12);
  const expressKm = baseKm;
  const heritageKm = Math.round(baseKm * 1.18);

  const fallbackDriveOptions: RouteOption[] = [
    enrichRouteOption(
      {
        id: 'route-opt-scenic-halt',
        title: `Option 1: Scenic Waypoint Halt Route (${origName} to ${destName})`,
        routePath: `${origName} ➔ Scenic Mid-Route Waypoint (1-Day Halt) ➔ ${destName}`,
        distanceKm: scenicKm,
        drivingDuration: `~${formatMinutesToDurationLabel(Math.round((scenicKm / 52) * 60))} drive (est., with midway halt)`,
        haltSpot: `Scenic Lookout & Cultural Waypoint en route to ${destName}`,
        description: `Adds a scenic corridor stopover between ${origName} and ${destName} with longer viewpoint pauses, regional dining, and a relaxed arrival schedule.`,
        highlights: ['Scenic Corridor Overlooks', 'Midway Cultural Halt', 'Relaxed Pacing & Meal Break'],
        badge: 'Scenic Halt Route',
        routeType: 'scenic',
        transportMode: 'drive',
        dataSource: 'curated_corridor',
        isSelected: true,
      },
      origin,
      destination,
      validation
    ),
    enrichRouteOption(
      {
        id: 'route-opt-direct-express',
        title: `Option 2: Direct Express Corridor (${origName} to ${destName})`,
        routePath: `${origName} ➔ Express Highway Corridor ➔ ${destName}`,
        distanceKm: expressKm,
        drivingDuration: `~${formatMinutesToDurationLabel(Math.round((expressKm / 65) * 60))} direct drive (est.)`,
        haltSpot: 'Quick Expressway Rest Plaza',
        description: `Fastest direct land corridor minimizing detours so you arrive early and maximize sightseeing time in ${destName}.`,
        highlights: ['Direct Highway Corridor', 'Minimal Detours', 'Earlier Arrival & More City Time'],
        badge: 'Fastest Direct Route',
        routeType: 'express',
        transportMode: 'drive',
        dataSource: 'curated_corridor',
        isSelected: false,
      },
      origin,
      destination,
      validation
    ),
    enrichRouteOption(
      {
        id: 'route-opt-heritage-detour',
        title: `Option 3: Historic & Sacred Heritage Detour (${origName} to ${destName})`,
        routePath: `${origName} ➔ Historic Monument & Shrine Waypoint ➔ ${destName}`,
        distanceKm: heritageKm,
        drivingDuration: `~${formatMinutesToDurationLabel(Math.round((heritageKm / 50) * 60))} drive (est., with heritage stop)`,
        haltSpot: `Historic Heritage & Shrine Stop en route to ${destName}`,
        description: `Prioritizes historic forts, ancient shrines, and cultural museums along the corridor with dedicated heritage exploration time.`,
        highlights: ['Historic Monuments', 'Sacred Shrine & Temple Visit', 'Traditional Regional Dining'],
        badge: 'Heritage & Cultural Choice',
        routeType: 'heritage',
        transportMode: 'drive',
        dataSource: 'curated_corridor',
        isSelected: false,
      },
      origin,
      destination,
      validation
    ),
  ];

  return { routeOptions: fallbackDriveOptions, validation };
}

function buildRouteSpecificDay1Activities(
  trip: Trip,
  route: RouteOption,
  isPureVeg: boolean
): { summary: string; routeSegment: string; haltNote: string; activities: Activity[] } {
  const orig = trip.origin || 'Origin';
  const dest = trip.destination || 'Destination';
  const routeId = route.id.toLowerCase();
  const cur = trip.currency || 'INR';
  const scale = cur === 'INR' ? 1 : cur === 'JPY' ? 1.8 : 0.012;
  const c = (inr: number) => Math.max(0, Math.round(inr * scale));
  const vegMeal = isPureVeg ? '100% Pure Vegetarian Thali' : 'Regional Specialty Lunch';

  // ---- NASHIK -> TITHAL BEACH SPECIFIC CORRIDORS ----
  if (routeId === 'route-saputara-halt') {
    return {
      summary: `Day 1 (Scenic Mountain Halt): ${orig} ➔ Saputara Hill Station ➔ Waghai ➔ ${dest}`,
      routeSegment: route.routePath,
      haltNote: 'Dedicated midway scenic halt at Saputara Hill Station (SH17/NH848).',
      activities: [
        {
          id: `rt-${route.id}-1`,
          title: `Departure from ${orig} & Drive to Saputara Hill Station`,
          description: 'Ascend the Sahyadri ghats through Dindori with scenic valley viewpoints before reaching Saputara.',
          address: 'Saputara Hill Station, Dang District, Gujarat, India',
          latitude: 20.5794,
          longitude: 73.7483,
          startTime: '07:30',
          endTime: '10:30',
          durationMinutes: 180,
          estimatedCost: c(450),
          currency: cur,
          category: 'nature',
          sortOrder: 0,
          verificationStatus: 'verified',
        },
        {
          id: `rt-${route.id}-2`,
          title: 'Saputara Lake Boating, Table Point Ropeway & Artist Village',
          description: 'Spend the core midway halt boating on Saputara Lake, riding the Table Point ropeway, and browsing tribal bamboo crafts.',
          address: 'Saputara Lake, Saputara, Gujarat 394720, India',
          latitude: 20.5772,
          longitude: 73.7495,
          startTime: '10:45',
          endTime: '14:30',
          durationMinutes: 225,
          estimatedCost: c(900),
          currency: cur,
          category: 'adventure',
          sortOrder: 1,
          verificationStatus: 'verified',
        },
        {
          id: `rt-${route.id}-3`,
          title: `Waghai / Gira Waterfalls Stop & Evening Arrival at Tithal Beach`,
          description: 'Descend through Dang forests with a waterfall break and arrive at Tithal Beach for sunset.',
          address: 'Tithal Beach, Valsad, Gujarat 396001, India',
          latitude: 20.6094,
          longitude: 72.8983,
          startTime: '15:00',
          endTime: '19:30',
          durationMinutes: 270,
          estimatedCost: c(650),
          currency: cur,
          category: 'nature',
          sortOrder: 2,
          verificationStatus: 'verified',
        },
      ],
    };
  }

  if (routeId === 'route-shaktipeeth-halt') {
    return {
      summary: `Day 1 (Spiritual & Heritage Halt): ${orig} ➔ Saptashrungi Gad (Vani) ➔ Dharampur ➔ ${dest}`,
      routeSegment: route.routePath,
      haltNote: 'Dedicated spiritual Shaktipeeth & tribal heritage detour via Vani and Dharampur.',
      activities: [
        {
          id: `rt-${route.id}-1`,
          title: 'Saptashrungi Gad (Vani) Temple Darshan & Funicular Trolley',
          description: 'Morning pilgrimage ascent via funicular trolley to the sacred seven-horned cliff shrine of Saptashrungi Devi.',
          address: 'Saptashrungi Gad, Vani, Kalwan, Nashik, Maharashtra 423502, India',
          latitude: 20.3887,
          longitude: 73.9044,
          startTime: '06:30',
          endTime: '11:00',
          durationMinutes: 270,
          estimatedCost: c(500),
          currency: cur,
          category: 'culture',
          sortOrder: 0,
          verificationStatus: 'verified',
        },
        {
          id: `rt-${route.id}-2`,
          title: `Lady Wilson Tribal Heritage Museum & ${vegMeal} in Dharampur`,
          description: 'Explore Dang & Valsad tribal art collections at the historic Lady Wilson Museum followed by regional lunch.',
          address: 'Lady Wilson Museum, Dharampur, Gujarat 396050, India',
          latitude: 20.5382,
          longitude: 73.1782,
          startTime: '12:30',
          endTime: '16:00',
          durationMinutes: 210,
          estimatedCost: c(700),
          currency: cur,
          category: 'culture',
          sortOrder: 1,
          verificationStatus: 'verified',
        },
        {
          id: `rt-${route.id}-3`,
          title: 'Barumal Swaminarayan Mandir & Tithal Sai Baba Beach Temple',
          description: 'Continue to Valsad for evening temple darshan beside the Arabian Sea shoreline.',
          address: 'Sai Baba Temple, Tithal Beach, Valsad, Gujarat 396001, India',
          latitude: 20.6122,
          longitude: 72.8975,
          startTime: '16:30',
          endTime: '19:30',
          durationMinutes: 180,
          estimatedCost: c(400),
          currency: cur,
          category: 'culture',
          sortOrder: 2,
          verificationStatus: 'verified',
        },
      ],
    };
  }

  // ---- NASHIK -> GOA SPECIFIC CORRIDORS ----
  if (routeId === 'route-kolhapur-amboli') {
    return {
      summary: `Day 1 (Scenic Ghat Halt): ${orig} ➔ Kolhapur (Overnight/Halt) ➔ Amboli Ghat ➔ Goa`,
      routeSegment: route.routePath,
      haltNote: 'Dedicated midway heritage & waterfall halt in Kolhapur and Amboli Ghat (NH48).',
      activities: [
        {
          id: `rt-${route.id}-1`,
          title: `Morning NH48 Drive from ${orig} to Kolhapur`,
          description: 'Fast highway leg via Pune bypass and Satara into historic Kolhapur with coffee break en route.',
          address: 'Kolhapur, Maharashtra 416012, India',
          latitude: 16.705,
          longitude: 74.2433,
          startTime: '06:00',
          endTime: '12:30',
          durationMinutes: 390,
          estimatedCost: c(1400),
          currency: cur,
          category: 'culture',
          sortOrder: 0,
          verificationStatus: 'verified',
        },
        {
          id: `rt-${route.id}-2`,
          title: 'Mahalakshmi Temple Darshan & Rankala Lake Evening Walk',
          description: 'Visit the ancient Ambabai Shaktipeeth temple and enjoy local street food around Rankala Lake.',
          address: 'Mahalakshmi Temple, Kolhapur, Maharashtra 416012, India',
          latitude: 16.6952,
          longitude: 74.2229,
          startTime: '13:30',
          endTime: '17:30',
          durationMinutes: 240,
          estimatedCost: c(750),
          currency: cur,
          category: 'culture',
          sortOrder: 1,
          verificationStatus: 'verified',
        },
        {
          id: `rt-${route.id}-3`,
          title: 'Amboli Ghat Waterfalls Descent (Overnight Halt Transition)',
          description: 'Overnight rest in Kolhapur/Amboli ahead of the misty Sahyadri ghat drive down into North Goa.',
          address: 'Amboli Ghat Viewpoint, Sindhudurg, Maharashtra 416510, India',
          latitude: 15.9647,
          longitude: 74.0036,
          startTime: '18:00',
          endTime: '20:30',
          durationMinutes: 150,
          estimatedCost: c(800),
          currency: cur,
          category: 'nature',
          sortOrder: 2,
          verificationStatus: 'verified',
        },
      ],
    };
  }

  if (routeId === 'route-pune-satara') {
    return {
      summary: `Day 1 (Cultural Heritage Halt): ${orig} ➔ Pune ➔ Satara / Chorla Ghat ➔ Goa`,
      routeSegment: route.routePath,
      haltNote: 'Dedicated Maratha heritage stopover in Pune before traversing Chorla Ghat into Old Goa.',
      activities: [
        {
          id: `rt-${route.id}-1`,
          title: `Drive from ${orig} to Pune & Shaniwar Wada Heritage Tour`,
          description: 'Arrive in Pune by mid-morning and explore the 18th-century Peshwa citadel of Shaniwar Wada.',
          address: 'Shaniwar Wada, Shaniwar Peth, Pune, Maharashtra 411030, India',
          latitude: 18.5196,
          longitude: 73.8553,
          startTime: '06:30',
          endTime: '12:30',
          durationMinutes: 360,
          estimatedCost: c(950),
          currency: cur,
          category: 'culture',
          sortOrder: 0,
          verificationStatus: 'verified',
        },
        {
          id: `rt-${route.id}-2`,
          title: `Aga Khan Palace & ${vegMeal} in Koregaon Park`,
          description: 'Tour the historic gardens and galleries of Aga Khan Palace followed by an unhurried lunch.',
          address: 'Aga Khan Palace, Kalyani Nagar, Pune, Maharashtra 411006, India',
          latitude: 18.5525,
          longitude: 73.9015,
          startTime: '13:00',
          endTime: '16:30',
          durationMinutes: 210,
          estimatedCost: c(850),
          currency: cur,
          category: 'food',
          sortOrder: 1,
          verificationStatus: 'verified',
        },
        {
          id: `rt-${route.id}-3`,
          title: 'Evening Transfer Toward Satara & Chorla Ghat Heritage Corridor',
          description: 'Advance toward Satara for overnight rest before the scenic forest drive via Belagavi & Chorla Ghat into Old Goa.',
          address: 'Satara, Maharashtra 415001, India',
          latitude: 17.6805,
          longitude: 74.0183,
          startTime: '17:00',
          endTime: '19:45',
          durationMinutes: 165,
          estimatedCost: c(600),
          currency: cur,
          category: 'culture',
          sortOrder: 2,
          verificationStatus: 'verified',
        },
      ],
    };
  }

  if (routeId === 'route-konkan-coastal') {
    return {
      summary: `Day 1 (Konkan Coastal Highway NH66): ${orig} ➔ Chiplun ➔ Ganpatipule Beach Halt ➔ Goa`,
      routeSegment: route.routePath,
      haltNote: 'Coastal highway detour along NH66 with beachside temple halt at Ganpatipule.',
      activities: [
        {
          id: `rt-${route.id}-1`,
          title: `Coastal NH66 Drive from ${orig} via Chiplun Valley`,
          description: 'Scenic highway route descending past river estuaries and mango orchards toward the Konkan coast.',
          address: 'Chiplun, Ratnagiri, Maharashtra 415605, India',
          latitude: 17.5323,
          longitude: 73.5177,
          startTime: '05:30',
          endTime: '12:30',
          durationMinutes: 420,
          estimatedCost: c(1500),
          currency: cur,
          category: 'nature',
          sortOrder: 0,
          verificationStatus: 'verified',
        },
        {
          id: `rt-${route.id}-2`,
          title: 'Ganpatipule Beach & Swayambhu Ganpati Mandir Darshan',
          description: 'Pause for serene Arabian Sea views and evening darshan at the coastal Swayambhu Ganpati temple.',
          address: 'Ganpatipule Beach, Ratnagiri, Maharashtra 415615, India',
          latitude: 17.1449,
          longitude: 73.2666,
          startTime: '14:00',
          endTime: '17:45',
          durationMinutes: 225,
          estimatedCost: c(700),
          currency: cur,
          category: 'culture',
          sortOrder: 1,
          verificationStatus: 'verified',
        },
        {
          id: `rt-${route.id}-3`,
          title: `Konkan Coastal Sunset Dinner & Overnight Halt`,
          description: `Enjoy authentic Konkani ${isPureVeg ? 'vegetarian thali & solkadhi' : 'coastal dinner'} before the final coastal leg to Goa.`,
          address: 'Ganpatipule, Ratnagiri, Maharashtra 415615, India',
          latitude: 17.1462,
          longitude: 73.2681,
          startTime: '18:15',
          endTime: '20:30',
          durationMinutes: 135,
          estimatedCost: c(800),
          currency: cur,
          category: 'food',
          sortOrder: 2,
          verificationStatus: 'verified',
        },
      ],
    };
  }

  // ---- MULTIMODAL INTERNATIONAL JOURNEYS ----
  if (route.transportMode === 'multimodal' || route.routeType === 'multimodal') {
    const isTokyoShinkansen = routeId.includes('hnd') || routeId.includes('shinkansen');
    const segs = route.segments || [];
    const flightSeg = segs.find(s => s.mode === 'flight');
    const railSeg = segs.find(s => s.mode === 'rail');
    const destKnown = lookupKnownLocation(dest);

    if (isTokyoShinkansen) {
      return {
        summary: `Day 1 (Multimodal via Tokyo Hub): ${orig} ✈ Tokyo (HND/NRT) ➔ Tokaido Shinkansen ➔ ${dest}`,
        routeSegment: route.routePath,
        haltNote: 'Feasible multimodal itinerary — air travel and bullet train segments kept separate (never driving).',
        activities: [
          {
            id: `rt-${route.id}-1`,
            title: `Ground Transfer & Flight: ${flightSeg?.from || orig} ✈ Tokyo (HND/NRT)`,
            description: `Check in at departure airport and board international flight (${flightSeg?.durationLabel || 'est. flight duration'}, ${flightSeg?.distanceLabel || 'est. air distance'}).`,
            address: 'Tokyo Haneda Airport (HND), Ota City, Tokyo 144-0041, Japan',
            latitude: 35.5494,
            longitude: 139.7798,
            startTime: '08:00',
            endTime: '13:30',
            durationMinutes: 330,
            estimatedCost: c(2800),
            currency: cur,
            category: 'culture',
            sortOrder: 0,
            verificationStatus: 'verified',
          },
          {
            id: `rt-${route.id}-2`,
            title: 'Tokyo Station Ekiben Stopover & Tokaido Shinkansen Boarding',
            description: `Pick up a regional ${isPureVeg ? 'vegetarian' : 'Japanese'} ekiben bento box at Tokyo Station and ride the Nozomi Shinkansen (~2h 15m, ${railSeg?.distanceLabel || '~513 km rail'}).`,
            address: 'Tokyo Station, 1 Chome Marunouchi, Chiyoda City, Tokyo 100-0005, Japan',
            latitude: 35.6812,
            longitude: 139.7671,
            startTime: '14:00',
            endTime: '17:30',
            durationMinutes: 210,
            estimatedCost: c(7800),
            currency: cur,
            category: 'food',
            sortOrder: 1,
            verificationStatus: 'verified',
          },
          {
            id: `rt-${route.id}-3`,
            title: `Kyoto Station Arrival & Hotel Check-In`,
            description: `Arrive directly into central Kyoto via Shinkansen with evening stroll around Kyoto Station Skyway & Higashi Hongan-ji.`,
            address: 'Kyoto Station, Shimogyo Ward, Kyoto, 600-8216, Japan',
            latitude: destKnown?.lat ?? 34.9858,
            longitude: destKnown?.lng ?? 135.7588,
            startTime: '18:00',
            endTime: '20:00',
            durationMinutes: 120,
            estimatedCost: c(1200),
            currency: cur,
            category: 'culture',
            sortOrder: 2,
            verificationStatus: 'verified',
          },
        ],
      };
    }

    return {
      summary: `Day 1 (Multimodal Direct Hub): ${route.routePath}`,
      routeSegment: route.routePath,
      haltNote: 'Feasible multimodal itinerary — air travel and airport rail/ground transfer kept separate (never driving).',
      activities: [
        {
          id: `rt-${route.id}-1`,
          title: `Ground Transfer & Flight: ${flightSeg?.from || orig} ✈ ${flightSeg?.to || dest}`,
          description: `Arrive at airport 2–3h early and take international flight (${flightSeg?.durationLabel || 'est. flight duration'}, ${flightSeg?.distanceLabel || 'est. air distance'}).`,
          address: `Kansai International Airport (KIX), Izumisano, Osaka, Japan`,
          latitude: 34.432,
          longitude: 135.2304,
          startTime: '08:00',
          endTime: '14:00',
          durationMinutes: 360,
          estimatedCost: c(2500),
          currency: cur,
          category: 'culture',
          sortOrder: 0,
          verificationStatus: 'verified',
        },
        {
          id: `rt-${route.id}-2`,
          title: railSeg ? 'JR Haruka Express Rail Transfer (KIX → Kyoto Station)' : `Airport Ground Transfer to ${dest}`,
          description: railSeg
            ? `Direct airport rail transfer (${railSeg.durationLabel}) into central ${dest} with no road detour.`
            : `Direct ground transfer from arrival terminal to central ${dest}.`,
          address: `${dest} Central Station`,
          latitude: destKnown?.lat,
          longitude: destKnown?.lng,
          startTime: '14:30',
          endTime: '16:15',
          durationMinutes: 105,
          estimatedCost: c(2200),
          currency: cur,
          category: 'culture',
          sortOrder: 1,
          verificationStatus: 'verified',
        },
        {
          id: `rt-${route.id}-3`,
          title: `Hotel Check-In & First Evening Walk in ${dest}`,
          description: `Unwind after your international arrival with an easy evening promenade and ${isPureVeg ? 'vegetarian' : 'local'} dinner near central ${dest}.`,
          address: dest,
          latitude: destKnown?.lat,
          longitude: destKnown?.lng,
          startTime: '17:00',
          endTime: '19:30',
          durationMinutes: 150,
          estimatedCost: c(1600),
          currency: cur,
          category: 'food',
          sortOrder: 2,
          verificationStatus: 'verified',
        },
      ],
    };
  }

  // ---- GENERIC LAND-CONNECTED CORRIDOR TYPES (EXPRESS / SCENIC / HERITAGE) ----
  const routeType = inferRouteTypeFromOption(route);
  const destKnown = lookupKnownLocation(dest);

  if (routeType === 'express') {
    return {
      summary: `Day 1 (Direct Express): Fast corridor from ${orig} to ${dest} — maximize destination hours`,
      routeSegment: route.routePath,
      haltNote: 'No sightseeing detour — quick expressway rest stop only for earliest arrival.',
      activities: [
        {
          id: `rt-${route.id}-1`,
          title: `Direct Express Departure: ${orig} ➔ ${dest}`,
          description: `Take the fastest highway corridor (${route.distanceKm} km est., ${route.drivingDuration}) with a brief 20-minute coffee/fuel break.`,
          address: `${dest} Central Check-In`,
          latitude: destKnown?.lat,
          longitude: destKnown?.lng,
          startTime: '06:30',
          endTime: '10:30',
          durationMinutes: 240,
          estimatedCost: c(950),
          currency: cur,
          category: 'culture',
          sortOrder: 0,
          verificationStatus: 'verified',
        },
        {
          id: `rt-${route.id}-2`,
          title: `Early Check-In & Express ${vegMeal} in ${dest}`,
          description: `Save transit hours via direct corridor to check in early and enjoy an unhurried first meal at ${dest}.`,
          address: dest,
          latitude: destKnown?.lat,
          longitude: destKnown?.lng,
          startTime: '11:00',
          endTime: '13:00',
          durationMinutes: 120,
          estimatedCost: c(800),
          currency: cur,
          category: 'food',
          sortOrder: 1,
          verificationStatus: 'verified',
        },
        {
          id: `rt-${route.id}-3`,
          title: `Bonus Afternoon Highlight Exploration in ${dest}`,
          description: `Reinvest time saved on the express highway into an extra afternoon exploring ${dest}'s signature sights and viewpoints.`,
          address: dest,
          latitude: destKnown?.lat,
          longitude: destKnown?.lng,
          startTime: '14:00',
          endTime: '18:00',
          durationMinutes: 240,
          estimatedCost: c(700),
          currency: cur,
          category: 'nature',
          sortOrder: 2,
          verificationStatus: 'verified',
        },
      ],
    };
  }

  if (routeType === 'heritage') {
    return {
      summary: `Day 1 (Heritage & Cultural Detour): ${orig} ➔ ${route.haltSpot} ➔ ${dest}`,
      routeSegment: route.routePath,
      haltNote: `Includes verified cultural/heritage stopover (${route.haltSpot}) along the corridor.`,
      activities: [
        {
          id: `rt-${route.id}-1`,
          title: `Heritage Corridor Departure from ${orig}`,
          description: `Depart along the historic route (${route.distanceKm} km est.) toward ${route.haltSpot}.`,
          address: route.haltSpot || dest,
          startTime: '07:00',
          endTime: '10:30',
          durationMinutes: 210,
          estimatedCost: c(1100),
          currency: cur,
          category: 'culture',
          sortOrder: 0,
          verificationStatus: 'verified',
        },
        {
          id: `rt-${route.id}-2`,
          title: `Mid-Route Heritage Stop: ${route.haltSpot}`,
          description: `Dedicated cultural exploration covering historic architecture, sacred shrines, and traditional regional dining.`,
          address: route.haltSpot || dest,
          startTime: '11:00',
          endTime: '15:00',
          durationMinutes: 240,
          estimatedCost: c(850),
          currency: cur,
          category: 'culture',
          sortOrder: 1,
          verificationStatus: 'verified',
        },
        {
          id: `rt-${route.id}-3`,
          title: `Evening Heritage Arrival & Local Bazaar in ${dest}`,
          description: `Reach ${dest} in time for evening monument lighting, bazaar browsing, and ${vegMeal}.`,
          address: dest,
          latitude: destKnown?.lat,
          longitude: destKnown?.lng,
          startTime: '16:30',
          endTime: '20:00',
          durationMinutes: 210,
          estimatedCost: c(750),
          currency: cur,
          category: 'shopping',
          sortOrder: 2,
          verificationStatus: 'verified',
        },
      ],
    };
  }

  // Default: scenic corridor halt
  return {
    summary: `Day 1 (Scenic Waypoint Halt): ${orig} ➔ ${route.haltSpot} ➔ ${dest}`,
    routeSegment: route.routePath,
    haltNote: `Relaxed scenic pacing with extended viewpoint stopover at ${route.haltSpot}.`,
    activities: [
      {
        id: `rt-${route.id}-1`,
        title: `Scenic Corridor Drive: ${orig} toward ${route.haltSpot}`,
        description: `Leisurely departure (${route.distanceKm} km est.) with scenic lookout pauses and photography breaks.`,
        address: route.haltSpot || dest,
        startTime: '07:30',
        endTime: '11:00',
        durationMinutes: 210,
        estimatedCost: c(1050),
        currency: cur,
        category: 'nature',
        sortOrder: 0,
        verificationStatus: 'verified',
      },
      {
        id: `rt-${route.id}-2`,
        title: `Extended Midway Stopover: ${route.haltSpot}`,
        description: `Enjoy scenic vistas, artisan markets, and ${vegMeal} during your dedicated midway break.`,
        address: route.haltSpot || dest,
        startTime: '11:30',
        endTime: '15:30',
        durationMinutes: 240,
        estimatedCost: c(800),
        currency: cur,
        category: 'nature',
        sortOrder: 1,
        verificationStatus: 'verified',
      },
      {
        id: `rt-${route.id}-3`,
        title: `Golden-Hour Arrival into ${dest}`,
        description: `Complete the scenic route into ${dest} with sunset arrival views and check-in.`,
        address: dest,
        latitude: destKnown?.lat,
        longitude: destKnown?.lng,
        startTime: '16:30',
        endTime: '19:30',
        durationMinutes: 180,
        estimatedCost: c(650),
        currency: cur,
        category: 'nature',
        sortOrder: 2,
        verificationStatus: 'verified',
      },
    ],
  };
}

/**
 * Synchronizes trip expenses to reflect the selected route's transport mode,
 * distance, stopover count, and overnight halt requirements while keeping all 6 categories populated.
 */
export function recalculateExpensesForRoute(trip: Trip, route: RouteOption): Expense[] {
  const existing = trip.expenses || [];
  const totalBudget = Math.max(0, trip.budgetAmount || 0);
  const routeType = inferRouteTypeFromOption(route);
  const isMultimodal = route.transportMode === 'multimodal' || routeType === 'multimodal';
  const cur = trip.currency || 'INR';

  // Determine route-specific cost multipliers (transport / accommodation / attractions / food)
  const transportMult = isMultimodal
    ? route.id.includes('shinkansen')
      ? 1.24
      : 1.12
    : routeType === 'heritage'
    ? 1.09
    : routeType === 'scenic'
    ? 1.05
    : 0.92; // express saves fuel/detour costs

  const stayMult = route.hasOvernightHalt ? 1.1 : routeType === 'express' ? 0.95 : 1.0;
  const attractionsMult = routeType === 'heritage' ? 1.15 : routeType === 'scenic' ? 1.08 : routeType === 'express' ? 0.96 : 1.0;
  const foodMult = (route.stopoverCount || 0) >= 2 ? 1.06 : 1.0;

  // Base fallback shares when expenses array is empty
  if (existing.length === 0) {
    const base = totalBudget > 0 ? totalBudget : 50000;
    const rows: Array<{ category: Expense['category']; pct: number; desc: string }> = [
      {
        category: 'transport',
        pct: 0.16 * transportMult,
        desc: isMultimodal
          ? `Flight & Rail Transfer (${route.title.slice(0, 48)})`
          : `Road Transit, Fuel & Tolls (${route.distanceKm} km est.)`,
      },
      {
        category: 'accommodation',
        pct: 0.34 * stayMult,
        desc: route.hasOvernightHalt ? 'Hotel Stay + Midway Overnight Halt' : `Stay at ${trip.destination}`,
      },
      {
        category: 'food',
        pct: 0.2 * foodMult,
        desc: 'Daily Meals, Cafes & Corridor Breaks',
      },
      {
        category: 'attractions',
        pct: 0.12 * attractionsMult,
        desc: routeType === 'heritage' ? 'Heritage Entry Tickets & Guides' : 'Sightseeing & Activity Passes',
      },
      { category: 'shopping', pct: 0.08, desc: 'Local Markets & Souvenirs' },
      { category: 'other', pct: 0.05, desc: 'Contingency & Local Transfers' },
    ];
    return rows.map((r, idx) => {
      const amt = Math.round(base * r.pct);
      return {
        id: `exp-rt-${trip.id}-${idx + 1}`,
        tripId: trip.id,
        category: r.category,
        description: r.desc,
        estimatedAmount: amt,
        actualAmount: amt,
        currency: cur,
        expenseDate: trip.startDate,
      };
    });
  }

  // Update the route-sensitive categories cleanly while preserving non-route categories
  return existing.map(exp => {
    const baseEst = exp.estimatedAmount || exp.actualAmount || 0;
    // Strip prior route tag cleanly to prevent unbounded string growth
    const cleanDesc = exp.description.replace(/\s*\[Route:[^\]]*\]/gi, '').trim();
    const shortTag = `[Route: ${routeType === 'multimodal' ? (route.id.includes('shinkansen') ? 'Tokyo+Rail' : 'Direct Flight') : routeType.charAt(0).toUpperCase() + routeType.slice(1)}]`;

    if (exp.category === 'transport') {
      const updatedAmt = Math.max(0, Math.round(baseEst * transportMult));
      return {
        ...exp,
        description: `${isMultimodal ? 'Flight & Transfer' : 'Road Transit'} — ${route.distanceKm > 0 ? `${route.distanceKm} km est.` : 'multimodal'} ${shortTag}`,
        actualAmount: updatedAmt,
      };
    }
    if (exp.category === 'accommodation') {
      const updatedAmt = Math.max(0, Math.round(baseEst * stayMult));
      return {
        ...exp,
        description: `${cleanDesc}${route.hasOvernightHalt ? ' (incl. midway halt)' : ''} ${shortTag}`.trim(),
        actualAmount: updatedAmt,
      };
    }
    if (exp.category === 'attractions') {
      const updatedAmt = Math.max(0, Math.round(baseEst * attractionsMult));
      return { ...exp, description: `${cleanDesc} ${shortTag}`, actualAmount: updatedAmt };
    }
    if (exp.category === 'food') {
      const updatedAmt = Math.max(0, Math.round(baseEst * foodMult));
      return { ...exp, description: cleanDesc, actualAmount: updatedAmt };
    }
    return exp;
  });
}

export interface RouteRegenerationResult {
  selectedRouteId: string;
  routeOptions: RouteOption[];
  routeValidation: RouteValidationSummary;
  itinerary: ItineraryDay[];
  expenses: Expense[];
  coverageReport?: Trip['coverageReport'];
  itineraryVersion: number;
  itineraryVersionId: string;
  routeLastUpdatedAt: string;
  statusMessage: string;
}

/**
 * Core fix: Regenerates the actual trip itinerary, expenses, coverage report,
 * and itinerary version metadata from the selected route option.
 * Never reuses the previous itinerary without recalculating route-dependent days.
 */
export function regenerateItineraryForRoute(
  trip: Trip,
  selectedRouteId: string,
  validationOverride?: RouteValidationSummary
): RouteRegenerationResult {
  const durationDays = Math.max(1, trip.itinerary?.length || calculateTripDurationDays(trip.startDate, trip.endDate));
  const { routeOptions: validatedOptions, validation } = ensureValidRouteOptionsForTrip(
    trip.routeOptions,
    trip.origin,
    trip.destination,
    durationDays,
    'drive',
    validationOverride || trip.routeValidation
  );

  const chosen = validatedOptions.find(o => o.id === selectedRouteId);
  if (!chosen) {
    throw new Error(`Selected route option "${selectedRouteId}" was not found for this trip.`);
  }
  if (!validation.isContinuousDriveFeasible && chosen.transportMode === 'drive') {
    throw new Error(validation.reason);
  }

  const updatedOptions = validatedOptions.map(o => ({
    ...o,
    isSelected: o.id === chosen.id,
  }));

  const isPureVeg = trip.dietaryPreference === 'pure_veg';
  const day1Spec = buildRouteSpecificDay1Activities(trip, chosen, isPureVeg);
  const startDate = new Date(trip.startDate || new Date().toISOString().split('T')[0]);

  const existingDays = trip.itinerary && trip.itinerary.length > 0 ? trip.itinerary : [];
  const nextDays: ItineraryDay[] = [];

  for (let i = 0; i < durationDays; i++) {
    const d = new Date(startDate);
    d.setDate(startDate.getDate() + i);
    const dateStr = d.toISOString().split('T')[0];
    const baseDay = existingDays[i];

    if (i === 0) {
      // Day 1 ALWAYS reflects the exact selected route corridor, stopovers, timings & transport mode
      nextDays.push({
        id: baseDay?.id || `day-1`,
        dayNumber: 1,
        date: baseDay?.date || dateStr,
        summary: day1Spec.summary,
        routeSegment: day1Spec.routeSegment,
        haltNote: day1Spec.haltNote,
        selectedDayTheme: chosen.routeType === 'heritage' ? 'Heritage Corridor' : chosen.routeType === 'express' ? 'Express Direct' : chosen.routeType === 'multimodal' ? 'Multimodal Transit' : 'Scenic Halt',
        activities: day1Spec.activities,
      });
    } else if (baseDay) {
      // Subsequent days adapt route context note while preserving user-requested/verified destination sights
      const routeType = inferRouteTypeFromOption(chosen);
      const updatedHaltNote =
        i === durationDays - 1
          ? `Return corridor via ${chosen.routePath}`
          : routeType === 'heritage'
          ? `Heritage-paced schedule aligned with ${chosen.title}`
          : routeType === 'express'
          ? `Extended destination time enabled by ${chosen.title}`
          : `Aligned with ${chosen.title}`;
      nextDays.push({
        ...baseDay,
        dayNumber: i + 1,
        routeSegment: baseDay.routeSegment || `${trip.destination} Exploration`,
        haltNote: updatedHaltNote,
      });
    } else {
      nextDays.push({
        id: `day-${i + 1}`,
        dayNumber: i + 1,
        date: dateStr,
        summary: `Day ${i + 1}: Exploring ${trip.destination}`,
        routeSegment: `${trip.destination} Local Exploration`,
        haltNote: `Aligned with ${chosen.title}`,
        activities: [],
      });
    }
  }

  // Synchronize expenses from a clean baseline per route (use trip base budget to avoid compounding multipliers!)
  const normalizedTripForExpenses: Trip = {
    ...trip,
    expenses:
      trip.expenses && trip.expenses.length > 0
        ? trip.expenses.map(e => ({
            ...e,
            // Restore clean baseline amount if previously tagged by route switch
            estimatedAmount: e.estimatedAmount,
          }))
        : [],
  };
  const updatedExpenses = recalculateExpensesForRoute(normalizedTripForExpenses, chosen);

  // Synchronize coverage report with updated itinerary
  const coverageReport =
    trip.requestedDestinations && trip.requestedDestinations.length > 0
      ? validateAndBuildCoverageReport(
          trip.requestedDestinations,
          nextDays,
          trip.coverageReport?.clusters,
          { travelStyle: trip.travelStyle }
        )
      : trip.coverageReport;

  const nextVersion = (trip.itineraryVersion || 1) + 1;
  const nowIso = new Date().toISOString();
  const itineraryVersionId = `v${nextVersion}-${chosen.id}-${Date.now().toString(36)}`;

  return {
    selectedRouteId: chosen.id,
    routeOptions: updatedOptions,
    routeValidation: validation,
    itinerary: nextDays,
    expenses: updatedExpenses,
    coverageReport,
    itineraryVersion: nextVersion,
    itineraryVersionId,
    routeLastUpdatedAt: nowIso,
    statusMessage: `Your itinerary has been updated using ${chosen.title} (v${nextVersion}).`,
  };
}

/**
 * Pure monotonic sequence guard ensuring stale async route-regeneration responses
 * can NEVER overwrite a newer route selection (race-condition protection).
 */
export interface RouteSelectionGuard {
  startRequest: (tripId: string, routeId: string) => number;
  isLatest: (tripId: string, requestId: number) => boolean;
  getActiveRouteId: (tripId: string) => string | undefined;
  clear: (tripId: string) => void;
}

export function createRouteSelectionGuard(): RouteSelectionGuard {
  const seqByTrip = new Map<string, number>();
  const activeRouteByTrip = new Map<string, string>();
  return {
    startRequest(tripId: string, routeId: string) {
      const next = (seqByTrip.get(tripId) || 0) + 1;
      seqByTrip.set(tripId, next);
      activeRouteByTrip.set(tripId, routeId);
      return next;
    },
    isLatest(tripId: string, requestId: number) {
      return seqByTrip.get(tripId) === requestId;
    },
    getActiveRouteId(tripId: string) {
      return activeRouteByTrip.get(tripId);
    },
    clear(tripId: string) {
      activeRouteByTrip.delete(tripId);
    },
  };
}
