/**
 * Everything that makes this copy of the planner yours lives here: the name,
 * inks, type, limits, sources, and which parts are switched on. Change a value,
 * save, and every page follows. Nothing in this file is secret.
 */
export type MealName = 'breakfast' | 'lunch' | 'dinner';

export const config = {
  name: 'Detour',
  tagline: 'A trip planner a group fills in together',
  description:
    'Plan a trip together, 1 day on 1 strip. See if the day fits before you are standing in it.',

  /** Printed inks. Text colors must keep 4.5:1 contrast on `paper`. */
  colors: {
    paper: '#ffffff',
    ink: '#121212',
    /** Quiet text. */
    inkSoft: '#4d4d4d',
    /** Hairlines and the shaded side of a fold. */
    fold: '#ececec',
    rule: '#c9c9c9',
    route: '#d91e18',
    water: '#006672',
    /** Flat water tint for the big map, where labels sit on top. */
    waterLight: '#8cc4c8',
    town: '#ffc629',
    woods: '#dfe8d3'
  },

  /** CSS font stacks. The files are imported in src/styles/design-system.css. */
  fonts: {
    road: "'Archivo Variable', 'Arial Narrow', sans-serif",
    place: "'Gloock', Georgia, serif",
    /** Width of the grotesque, in percent (62 to 125). */
    roadWidth: 76
  },

  limits: {
    tripDays: 45,
    stopsPerDay: 24,
    stopsPerTrip: 500,
    travelers: 24,
    tripsPerAccount: 60,
    photosPerTrip: 120,
    photoBytes: 10 * 1024 * 1024,
    /** Longest side of a stored photo, in pixels. */
    photoEdge: 2000,
    tripFileBytes: 2 * 1024 * 1024,
    invitationDays: 14,
    emailsPerDay: 60,
    /** How often an open, visible trip asks for changes. */
    pollSeconds: 10
  },

  /** Switch parts of the planner off without deleting them. */
  parts: {
    map: true,
    placeSearch: true,
    bookings: true,
    packing: true,
    money: true,
    photos: true,
    calendar: true,
    print: true
  },

  map: {
    /**
     * OpenFreeMap serves OpenStreetMap vector tiles for public sites with no
     * key and no request limit. Any OpenMapTiles-schema TileJSON works here.
     */
    tiles: 'https://tiles.openfreemap.org/planet',
    credit:
      '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
  },

  places: {
    /**
     * Nominatim's usage policy: at most 1 request a second in total, an app
     * name in the User-Agent, stored results, and no search while typing.
     * Give your copy its own app name before you publish it.
     */
    endpoint: 'https://nominatim.openstreetmap.org/search',
    appName: 'DetourTripPlanner/1.0 (group trip planner template)',
    secondsBetweenRequests: 1,
    keepResultsDays: 90,
    credit: 'Places from OpenStreetMap'
  },

  planning: {
    /** Minutes after midnight. */
    dayStart: 8 * 60 + 30,
    dayEnd: 22 * 60,
    meals: {
      breakfast: [7 * 60, 10 * 60 + 30],
      lunch: [12 * 60, 14 * 60 + 30],
      dinner: [18 * 60 + 30, 21 * 60 + 30]
    } satisfies Record<MealName, [number, number]>,
    /** Straight-line meters under which people walk unless told otherwise. */
    walkUnder: 1800,
    /** A shortened visit is never cut below this many minutes. */
    shortestVisit: 20,
    /**
     * Rough speeds for estimates: km/h in a straight line after `detour`
     * stretches the distance, plus `extra` minutes for waiting and parking.
     */
    travel: {
      walk: { kmh: 4.6, detour: 1.25, extra: 0 },
      bike: { kmh: 14, detour: 1.25, extra: 3 },
      transit: { kmh: 20, detour: 1.3, extra: 8 },
      train: { kmh: 75, detour: 1.2, extra: 8 },
      car: { kmh: 65, detour: 1.3, extra: 4 },
      ferry: { kmh: 25, detour: 1.1, extra: 12 },
      flight: { kmh: 720, detour: 1.05, extra: 40 }
    }
  },

  /** Sample trips in `samples/`, in the order they are listed. The first one is the landing page. */
  samples: ['portugal', 'mexico-city', 'iceland']
} as const;

export type Config = typeof config;

/** CSS variables for the inks and type above; set on <html>. */
export function configVars(): Record<string, string> {
  const { colors, fonts } = config;
  return {
    '--paper': colors.paper,
    '--ink': colors.ink,
    '--ink-soft': colors.inkSoft,
    '--fold': colors.fold,
    '--rule': colors.rule,
    '--route': colors.route,
    '--water': colors.water,
    '--water-light': colors.waterLight,
    '--town': colors.town,
    '--woods': colors.woods,
    '--type-road': fonts.road,
    '--type-place': fonts.place,
    '--type-road-width': `${fonts.roadWidth}%`
  };
}
