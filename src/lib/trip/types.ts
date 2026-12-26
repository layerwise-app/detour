import type { MealName } from '~/config';

export const MODES = ['walk', 'bike', 'transit', 'train', 'car', 'ferry', 'flight'] as const;
export type Mode = (typeof MODES)[number];

export const KINDS = ['sight', 'outdoors', 'food', 'shop', 'station', 'stay', 'other'] as const;
export type Kind = (typeof KINDS)[number];

export type Role = 'planner' | 'traveler';

/** Something drawn next to the road: on its true side, worked out from its coordinates. */
export type Beside = {
  kind: 'river' | 'water' | 'hills' | 'woods' | 'town' | 'ice';
  name: string;
  lat: number;
  lng: number;
};

export type Trip = {
  id: string;
  name: string;
  summary: string;
  /** Home currency: totals and payments are in this one. */
  currency: string;
  /** What 1 unit of a currency is worth in the home currency, typed by hand. */
  rates: Record<string, string>;
  /** How people get around when it is too far to walk. */
  mode: Mode;
  /** 1 is a normal walking pace; 0.7 suits a 5-year-old. */
  pace: number;
  /** 1 small line under the trip, such as what in it is made up. */
  finePrint?: string | null;
  /** The day and minute Today opens on once the trip is over. Sample trips have one. */
  moment?: { date: string; min: number } | null;
};

export type Traveler = { id: string; name: string; role: Role; joined: boolean; left: boolean; about: string };

export type Day = {
  id: string;
  date: string;
  title: string;
  note: string;
  notePrivate: boolean;
  startMin: number;
  endMin: number;
};

export type Place = {
  id: string;
  name: string;
  /** A name of 1 or 2 short lines for the small strips. Without it, the full name is cut with "…". */
  short?: string | null;
  kind: Kind;
  lat: number;
  lng: number;
  /** IANA time zone of the place itself. */
  tz: string;
  address: string;
  minutes: number;
  opens: number | null;
  closes: number | null;
  meal: MealName | null;
  note: string;
  notePrivate: boolean;
  addedBy: string | null;
};

export type Stop = Place & {
  dayId: string;
  pos: number;
  /** Minutes after midnight on the day's date, in the place's own time zone. */
  fixedAt: number | null;
  /** How you get here from the stop before. Null lets the planner pick. */
  mode: Mode | null;
  /** Typed-over travel time in minutes. */
  travelMinutes: number | null;
  /** A booked train, bus, or flight that brings you here. */
  transportId: string | null;
  beside: Beside[];
  /** A traveler asked to drop this starred stop and is waiting for its owner. */
  dropAskedBy: string | null;
};

export type Idea = Place & {
  status: 'waiting' | 'dropped';
  /** The day it was on before it was dropped. */
  dayId: string | null;
  reason: string;
  droppedBy: string | null;
};

export type Vote = { id: string; targetId: string; travelerId: string; value: 1 | -1 };
export type Star = { id: string; targetId: string; travelerId: string };

export type Stay = {
  id: string;
  name: string;
  address: string;
  lat: number | null;
  lng: number | null;
  tz: string;
  checkIn: string;
  checkInMin: number | null;
  checkOut: string;
  checkOutMin: number | null;
  booking: string;
  note: string;
  notePrivate: boolean;
};

export type Transport = {
  id: string;
  mode: Mode;
  name: string;
  fromName: string;
  fromTz: string;
  departDate: string;
  departMin: number;
  toName: string;
  toTz: string;
  arriveDate: string;
  arriveMin: number;
  booking: string;
  note: string;
  notePrivate: boolean;
};

export type Expense = {
  id: string;
  title: string;
  /** Minor units: cents, or whole yen and krónur. */
  amount: number;
  currency: string;
  date: string;
  paidBy: string;
  splitWith: string[];
};

export type Photo = {
  id: string;
  /** Stop or idea it shows. */
  targetId: string | null;
  dayId: string | null;
  /** `sample:<name>` for files in public/photos, otherwise a Storage key. */
  key: string;
  alt: string;
  caption: string;
  credit: string;
  width: number;
  height: number;
  /** Focal point in percent, for crops. */
  focus: string;
  addedBy: string | null;
};

export type Packing = { id: string; text: string; travelerId: string | null; done: boolean };

export type TripDoc = {
  trip: Trip;
  travelers: Traveler[];
  days: Day[];
  stops: Stop[];
  ideas: Idea[];
  votes: Vote[];
  stars: Star[];
  stays: Stay[];
  transports: Transport[];
  expenses: Expense[];
  photos: Photo[];
  packing: Packing[];
};

export type EntityName =
  | 'trip' | 'traveler' | 'day' | 'stop' | 'idea' | 'stay' | 'transport' | 'expense' | 'photo' | 'packing';

export const COLLECTION = {
  traveler: 'travelers',
  day: 'days',
  stop: 'stops',
  idea: 'ideas',
  stay: 'stays',
  transport: 'transports',
  expense: 'expenses',
  photo: 'photos',
  packing: 'packing'
} as const satisfies Record<Exclude<EntityName, 'trip'>, keyof TripDoc>;

export function emptyDoc(trip: Trip): TripDoc {
  return {
    trip, travelers: [], days: [], stops: [], ideas: [], votes: [], stars: [],
    stays: [], transports: [], expenses: [], photos: [], packing: []
  };
}
