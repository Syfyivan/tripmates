export type EntryKind = 'idea' | 'guide' | 'plan' | 'memory';

export type CityEntry = {
  id: string;
  cityId: string;
  kind: EntryKind;
  title: string;
  note: string;
  sourceUrl?: string;
  aiSummary?: string;
  // Calendar date for itinerary (plan) entries, stored as YYYY-MM-DD. Empty for
  // other kinds or for plan entries not yet scheduled to a specific day.
  date?: string;
  // Local photo URIs (mainly for memory entries). On-device only for now — not
  // sent to Supabase, and preserved locally across syncs.
  photos?: string[];
  // A place: either a "lat,lng" pair or a free-text name. Used to open the
  // system maps app; an embedded map can consume the same field later.
  location?: string;
  tag: string;
  author: string;
  meta: string;
  createdAt: string;
  updatedAt: string;
  remoteId?: string;
  syncStatus: 'local' | 'synced' | 'error';
};

// A money entry, recorded mainly during the trip. Lives in its own ledger,
// separate from the four content boards. Feeds the AA settle-up.
export type Expense = {
  id: string;
  cityId: string;
  title: string;
  amount: number;
  payer: string;
  category: string;
  note?: string;
  date?: string;
  author: string;
  createdAt: string;
  updatedAt: string;
};

export type PackingItem = {
  id: string;
  cityId: string;
  label: string;
  done: boolean;
  author: string;
  createdAt: string;
  updatedAt: string;
};

export type CitySpace = {
  id: string;
  title: string;
  destination: string;
  dateRange: string;
  // Optional real trip dates (YYYY-MM-DD) used for the countdown / day-of-trip
  // status and to seed the itinerary generator.
  startDate?: string;
  endDate?: string;
  inviteCode: string;
  members: string[];
  createdAt: string;
  updatedAt: string;
  remoteId?: string;
};

export type LocalCityState = {
  version: 6;
  activeCityId: string;
  cities: CitySpace[];
  entries: CityEntry[];
  // Per-city packing checklists. Local-first; not yet synced to Supabase.
  packing: PackingItem[];
  // Per-city money ledger. Local-first; not yet synced to Supabase.
  expenses: Expense[];
};
