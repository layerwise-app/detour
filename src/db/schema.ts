import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex
} from 'drizzle-orm/sqlite-core';
import type { MealName } from '../config';
import type { Op } from '../lib/trip/ops';
import type { Beside, Kind, Mode, Role } from '../lib/trip/types';

// Better Auth tables. After adding an auth plugin, run
// `pnpm run auth:generate --yes`, copy only its new tables and columns from the
// generated `auth-schema.ts` into this section, then delete that file.

export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' })
    .notNull()
    .default(false),
  image: text('image'),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
  role: text('role'),
  banned: integer('banned', { mode: 'boolean' }).default(false),
  banReason: text('ban_reason'),
  banExpires: integer('ban_expires', { mode: 'timestamp' })
});

export const session = sqliteTable('session', {
  id: text('id').primaryKey(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  impersonatedBy: text('impersonated_by')
});

export const account = sqliteTable('account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: integer('access_token_expires_at', {
    mode: 'timestamp'
  }),
  refreshTokenExpiresAt: integer('refresh_token_expires_at', {
    mode: 'timestamp'
  }),
  scope: text('scope'),
  password: text('password'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull()
});

export const verification = sqliteTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  ),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).$defaultFn(
    () => new Date()
  )
});

// Trip tables. Field names match the records in src/lib/trip/types.ts, so the
// same operation can run in the browser and here.

const tripRef = () =>
  text('trip_id')
    .notNull()
    .references(() => trip.id, { onDelete: 'cascade' });
const bool = (name: string) => integer(name, { mode: 'boolean' }).notNull().default(false);

export const trip = sqliteTable(
  'trip',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    summary: text('summary').notNull().default(''),
    currency: text('currency').notNull(),
    rates: text('rates', { mode: 'json' }).$type<Record<string, string>>().notNull(),
    mode: text('mode').$type<Mode>().notNull(),
    pace: real('pace').notNull().default(1),
    finePrint: text('fine_print'),
    moment: text('moment', { mode: 'json' }).$type<{ date: string; min: number }>(),
    /** 128 random bits. Null while the reader link is off. */
    readerToken: text('reader_token').unique(),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date())
  },
  (t) => [index('trip_owner_idx').on(t.ownerId)]
);

export const traveler = sqliteTable(
  'traveler',
  {
    id: text('id').primaryKey(),
    tripId: tripRef(),
    /** Set while this person has access. Cleared the moment they are removed. */
    userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
    name: text('name').notNull(),
    role: text('role').$type<Role>().notNull(),
    joined: bool('joined'),
    left: bool('left'),
    about: text('about').notNull().default('')
  },
  (t) => [
    uniqueIndex('traveler_trip_user_idx').on(t.tripId, t.userId),
    index('traveler_user_idx').on(t.userId)
  ]
);

export const day = sqliteTable(
  'day',
  {
    id: text('id').primaryKey(),
    tripId: tripRef(),
    date: text('date').notNull(),
    title: text('title').notNull().default(''),
    note: text('note').notNull().default(''),
    notePrivate: bool('note_private'),
    startMin: integer('start_min').notNull(),
    endMin: integer('end_min').notNull()
  },
  (t) => [index('day_trip_idx').on(t.tripId)]
);

const place = () => ({
  id: text('id').primaryKey(),
  tripId: tripRef(),
  name: text('name').notNull(),
  short: text('short'),
  kind: text('kind').$type<Kind>().notNull(),
  lat: real('lat').notNull(),
  lng: real('lng').notNull(),
  tz: text('tz').notNull(),
  address: text('address').notNull().default(''),
  minutes: integer('minutes').notNull(),
  opens: integer('opens'),
  closes: integer('closes'),
  meal: text('meal').$type<MealName>(),
  note: text('note').notNull().default(''),
  notePrivate: bool('note_private'),
  addedBy: text('added_by')
});

export const stop = sqliteTable(
  'stop',
  {
    ...place(),
    dayId: text('day_id').notNull(),
    pos: real('pos').notNull(),
    fixedAt: integer('fixed_at'),
    mode: text('mode').$type<Mode>(),
    travelMinutes: integer('travel_minutes'),
    transportId: text('transport_id'),
    beside: text('beside', { mode: 'json' }).$type<Beside[]>().notNull(),
    dropAskedBy: text('drop_asked_by')
  },
  (t) => [index('stop_trip_idx').on(t.tripId)]
);

export const idea = sqliteTable(
  'idea',
  {
    ...place(),
    status: text('status').$type<'waiting' | 'dropped'>().notNull(),
    dayId: text('day_id'),
    reason: text('reason').notNull().default(''),
    droppedBy: text('dropped_by')
  },
  (t) => [index('idea_trip_idx').on(t.tripId)]
);

export const vote = sqliteTable(
  'vote',
  {
    tripId: tripRef(),
    targetId: text('target_id').notNull(),
    travelerId: text('traveler_id').notNull(),
    value: integer('value').$type<1 | -1>().notNull()
  },
  (t) => [primaryKey({ columns: [t.travelerId, t.targetId] }), index('vote_trip_idx').on(t.tripId)]
);

/** The traveler is the key, so nobody can hold 2 stars. */
export const star = sqliteTable(
  'star',
  {
    travelerId: text('traveler_id').primaryKey(),
    tripId: tripRef(),
    targetId: text('target_id').notNull()
  },
  (t) => [index('star_trip_idx').on(t.tripId)]
);

export const stay = sqliteTable(
  'stay',
  {
    id: text('id').primaryKey(),
    tripId: tripRef(),
    name: text('name').notNull(),
    address: text('address').notNull().default(''),
    lat: real('lat'),
    lng: real('lng'),
    tz: text('tz').notNull(),
    checkIn: text('check_in').notNull(),
    checkInMin: integer('check_in_min'),
    checkOut: text('check_out').notNull(),
    checkOutMin: integer('check_out_min'),
    booking: text('booking').notNull().default(''),
    note: text('note').notNull().default(''),
    notePrivate: bool('note_private')
  },
  (t) => [index('stay_trip_idx').on(t.tripId)]
);

export const transport = sqliteTable(
  'transport',
  {
    id: text('id').primaryKey(),
    tripId: tripRef(),
    mode: text('mode').$type<Mode>().notNull(),
    name: text('name').notNull(),
    fromName: text('from_name').notNull(),
    fromTz: text('from_tz').notNull(),
    departDate: text('depart_date').notNull(),
    departMin: integer('depart_min').notNull(),
    toName: text('to_name').notNull(),
    toTz: text('to_tz').notNull(),
    arriveDate: text('arrive_date').notNull(),
    arriveMin: integer('arrive_min').notNull(),
    booking: text('booking').notNull().default(''),
    note: text('note').notNull().default(''),
    notePrivate: bool('note_private')
  },
  (t) => [index('transport_trip_idx').on(t.tripId)]
);

export const expense = sqliteTable(
  'expense',
  {
    id: text('id').primaryKey(),
    tripId: tripRef(),
    title: text('title').notNull(),
    amount: integer('amount').notNull(),
    currency: text('currency').notNull(),
    date: text('date').notNull(),
    paidBy: text('paid_by').notNull(),
    splitWith: text('split_with', { mode: 'json' }).$type<string[]>().notNull()
  },
  (t) => [index('expense_trip_idx').on(t.tripId)]
);

export const photo = sqliteTable(
  'photo',
  {
    id: text('id').primaryKey(),
    tripId: tripRef(),
    targetId: text('target_id'),
    dayId: text('day_id'),
    key: text('key').notNull(),
    alt: text('alt').notNull().default(''),
    caption: text('caption').notNull().default(''),
    credit: text('credit').notNull().default(''),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    focus: text('focus').notNull().default('50% 50%'),
    addedBy: text('added_by')
  },
  (t) => [index('photo_trip_idx').on(t.tripId)]
);

export const packing = sqliteTable(
  'packing',
  {
    id: text('id').primaryKey(),
    tripId: tripRef(),
    text: text('text').notNull(),
    travelerId: text('traveler_id'),
    done: bool('done')
  },
  (t) => [index('packing_trip_idx').on(t.tripId)]
);

/** Every edit, in order. `seq` is the cursor open trips ask from. */
export const change = sqliteTable(
  'change',
  {
    seq: integer('seq').primaryKey({ autoIncrement: true }),
    tripId: tripRef(),
    /** Made by the device that edits, so sending an edit twice is harmless. */
    opId: text('op_id').notNull(),
    by: text('by').notNull(),
    at: integer('at').notNull(),
    label: text('label').notNull().default(''),
    /** `|stopId:place|stopId:note|`, to find 2 edits of the same thing. */
    touches: text('touches').notNull().default(''),
    op: text('op', { mode: 'json' }).$type<Op>().notNull(),
    lostTo: integer('lost_to')
  },
  (t) => [
    uniqueIndex('change_op_idx').on(t.tripId, t.opId),
    index('change_trip_seq_idx').on(t.tripId, t.seq)
  ]
);

export const invitation = sqliteTable(
  'invitation',
  {
    id: text('id').primaryKey(),
    tripId: tripRef(),
    /** Only a hash is stored, so a leaked database opens no trips. */
    tokenHash: text('token_hash').notNull().unique(),
    /** The traveler this link is for, or null to join as someone new. */
    travelerId: text('traveler_id'),
    role: text('role').$type<Role>().notNull(),
    name: text('name').notNull().default(''),
    email: text('email').notNull().default(''),
    invitedBy: text('invited_by').notNull(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
    usedAt: integer('used_at'),
    usedBy: text('used_by'),
    revokedAt: integer('revoked_at'),
    emailState: text('email_state').notNull().default('')
  },
  (t) => [index('invitation_trip_idx').on(t.tripId)]
);

/** Emails sent per UTC day, for the daily limit. */
export const emailDay = sqliteTable('email_day', {
  day: text('day').primaryKey(),
  count: integer('count').notNull()
});

/** Stored place searches, so the same question is asked once. */
export const placeSearch = sqliteTable('place_search', {
  query: text('query').primaryKey(),
  results: text('results', { mode: 'json' }).$type<FoundPlace[]>().notNull(),
  at: integer('at').notNull()
});

/** Next moment each outside service may be asked again. */
export const throttle = sqliteTable('throttle', {
  key: text('key').primaryKey(),
  nextAt: integer('next_at').notNull()
});

export type FoundPlace = { name: string; address: string; lat: number; lng: number };
