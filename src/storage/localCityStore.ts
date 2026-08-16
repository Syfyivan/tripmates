import AsyncStorage from '@react-native-async-storage/async-storage';

import { defaultLocalState } from '../data/seed';
import {
  CityEntry,
  CitySpace,
  Deletion,
  EntryKind,
  Expense,
  LocalCityState,
  PackingItem,
  SyncScope,
} from '../types';

const LOCAL_STATE_KEY = 'tripmates:v3:city-library-state';

const ENTRY_KINDS: EntryKind[] = ['idea', 'guide', 'plan', 'memory'];
const SYNC_SCOPES: SyncScope[] = ['expense', 'packing'];
const SYNC_STATUSES: CityEntry['syncStatus'][] = ['local', 'synced', 'error'];

export async function loadLocalCityState(): Promise<LocalCityState> {
  const storedValue = await AsyncStorage.getItem(LOCAL_STATE_KEY);

  if (!storedValue) {
    return defaultLocalState;
  }

  try {
    const parsed = JSON.parse(storedValue) as Partial<LocalCityState>;

    return migrateLocalCityState(parsed);
  } catch {
    // Corrupted JSON: fall back to seed rather than crashing the app.
    return defaultLocalState;
  }
}

// Normalize any previously stored shape into the current LocalCityState instead
// of discarding user data whenever the version number changes. Only data that
// is structurally unusable falls back to the seed.
function migrateLocalCityState(parsed: Partial<LocalCityState>): LocalCityState {
  if (!Array.isArray(parsed.cities) || !Array.isArray(parsed.entries)) {
    return defaultLocalState;
  }

  const cities = parsed.cities
    .map((city) => normalizeCity(city))
    .filter((city): city is CitySpace => city !== null);

  if (cities.length === 0) {
    return defaultLocalState;
  }

  const cityIds = new Set(cities.map((city) => city.id));
  const entries = parsed.entries
    .map((entry) => normalizeEntry(entry))
    .filter((entry): entry is CityEntry => entry !== null && cityIds.has(entry.cityId));

  // Packing was added later, so older saved states won't have the array at all.
  const packing = Array.isArray(parsed.packing)
    ? parsed.packing
        .map((item) => normalizePackingItem(item))
        .filter((item): item is PackingItem => item !== null && cityIds.has(item.cityId))
    : [];

  const expenses = Array.isArray(parsed.expenses)
    ? parsed.expenses
        .map((item) => normalizeExpense(item))
        .filter((item): item is Expense => item !== null && cityIds.has(item.cityId))
    : [];

  // Deletions were added with cloud ledger/packing sync, so older saved states
  // won't have the array at all.
  const deletions = Array.isArray(parsed.deletions)
    ? parsed.deletions
        .map((item) => normalizeDeletion(item))
        .filter((item): item is Deletion => item !== null && cityIds.has(item.cityId))
    : [];

  const activeCityId =
    typeof parsed.activeCityId === 'string' && cityIds.has(parsed.activeCityId)
      ? parsed.activeCityId
      : cities[0].id;

  return {
    version: 6,
    activeCityId,
    cities,
    entries,
    packing,
    expenses,
    deletions,
  };
}

function normalizeDeletion(raw: unknown): Deletion | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.cityId !== 'string') {
    return null;
  }

  if (!SYNC_SCOPES.includes(raw.scope as SyncScope)) {
    return null;
  }

  return {
    id: raw.id,
    cityId: raw.cityId,
    scope: raw.scope as SyncScope,
    deletedAt: asString(raw.deletedAt, new Date().toISOString()),
  };
}

function normalizeExpense(raw: unknown): Expense | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.cityId !== 'string') {
    return null;
  }

  const amount = typeof raw.amount === 'number' && Number.isFinite(raw.amount) ? raw.amount : NaN;

  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  const now = new Date().toISOString();
  const createdAt = asString(raw.createdAt, now);

  return {
    id: raw.id,
    cityId: raw.cityId,
    title: asString(raw.title, '花费'),
    amount,
    payer: asString(raw.payer, '我'),
    participants: Array.isArray(raw.participants)
      ? raw.participants.filter(
          (participant): participant is string =>
            typeof participant === 'string' && participant.trim().length > 0,
        )
      : undefined,
    category: asString(raw.category, '其他'),
    note: typeof raw.note === 'string' && raw.note.length > 0 ? raw.note : undefined,
    date: typeof raw.date === 'string' && raw.date.length > 0 ? raw.date : undefined,
    author: asString(raw.author, '我'),
    createdAt,
    updatedAt: asString(raw.updatedAt, createdAt),
  };
}

function normalizePackingItem(raw: unknown): PackingItem | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.cityId !== 'string') {
    return null;
  }

  const label = asString(raw.label, '');

  if (!label) {
    return null;
  }

  const now = new Date().toISOString();
  const createdAt = asString(raw.createdAt, now);

  return {
    id: raw.id,
    cityId: raw.cityId,
    label,
    done: raw.done === true,
    author: asString(raw.author, '我'),
    createdAt,
    updatedAt: asString(raw.updatedAt, createdAt),
  };
}

function normalizeCity(raw: unknown): CitySpace | null {
  if (!isRecord(raw) || typeof raw.id !== 'string') {
    return null;
  }

  const now = new Date().toISOString();
  const createdAt = asString(raw.createdAt, now);

  return {
    id: raw.id,
    title: asString(raw.title, '未命名城市'),
    destination: asString(raw.destination, '待整理'),
    dateRange: asString(raw.dateRange, '城市资料库'),
    startDate: typeof raw.startDate === 'string' && raw.startDate.length > 0 ? raw.startDate : undefined,
    endDate: typeof raw.endDate === 'string' && raw.endDate.length > 0 ? raw.endDate : undefined,
    inviteCode: asString(raw.inviteCode, ''),
    members: Array.isArray(raw.members)
      ? raw.members.filter((member): member is string => typeof member === 'string')
      : [],
    createdAt,
    updatedAt: asString(raw.updatedAt, createdAt),
    remoteId: typeof raw.remoteId === 'string' ? raw.remoteId : undefined,
  };
}

function normalizeEntry(raw: unknown): CityEntry | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.cityId !== 'string') {
    return null;
  }

  const now = new Date().toISOString();
  const createdAt = asString(raw.createdAt, now);
  const kind = ENTRY_KINDS.includes(raw.kind as EntryKind) ? (raw.kind as EntryKind) : 'idea';
  const syncStatus = SYNC_STATUSES.includes(raw.syncStatus as CityEntry['syncStatus'])
    ? (raw.syncStatus as CityEntry['syncStatus'])
    : 'local';

  return {
    id: raw.id,
    cityId: raw.cityId,
    kind,
    title: asString(raw.title, ''),
    note: asString(raw.note, ''),
    sourceUrl: typeof raw.sourceUrl === 'string' ? raw.sourceUrl : undefined,
    aiSummary: typeof raw.aiSummary === 'string' ? raw.aiSummary : undefined,
    date: typeof raw.date === 'string' && raw.date.length > 0 ? raw.date : undefined,
    photos: Array.isArray(raw.photos)
      ? raw.photos.filter((uri): uri is string => typeof uri === 'string' && uri.length > 0)
      : undefined,
    location: typeof raw.location === 'string' && raw.location.length > 0 ? raw.location : undefined,
    tag: asString(raw.tag, '景点'),
    author: asString(raw.author, '我'),
    meta: asString(raw.meta, ''),
    createdAt,
    updatedAt: asString(raw.updatedAt, createdAt),
    remoteId: typeof raw.remoteId === 'string' ? raw.remoteId : undefined,
    syncStatus,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

export async function saveLocalCityState(state: LocalCityState) {
  await AsyncStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(state));
}

export async function resetLocalCityState() {
  await AsyncStorage.removeItem(LOCAL_STATE_KEY);
}
