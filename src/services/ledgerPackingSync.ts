import { Session } from '@supabase/supabase-js';

import { CitySpace, Deletion, Expense, LocalCityState, PackingItem } from '../types';
import { supabase } from './supabaseClient';

// Cloud sync status for the ledger + packing collections.
//  - 'synced': the new tables exist and the round-trip succeeded.
//  - 'local':  the DB upgrade has not been applied yet, so we degrade to a
//              local-only mode and stop retrying for the rest of the session.
//  - 'error':  a transient failure (network, RLS blip); safe to retry.
export type LedgerSyncStatus = 'synced' | 'local' | 'error';

export type LedgerSyncResult = {
  state: LocalCityState;
  status: LedgerSyncStatus;
};

// Once we learn the new tables are missing we stay in local mode for the rest of
// the session instead of hammering the API on every sync (same pattern the AI /
// weather features use). A fresh app launch re-probes.
let cloudUnavailable = false;

export function isLedgerCloudKnownUnavailable() {
  return cloudUnavailable;
}

type RemoteExpenseRow = {
  id: string;
  city_id: string;
  title: string;
  amount_cents: number;
  currency: string | null;
  note: string | null;
  category: string;
  payer: string;
  participants: unknown;
  expense_date: string | null;
  author_name: string;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

type RemotePackingRow = {
  id: string;
  city_id: string;
  label: string;
  category: string | null;
  checked: boolean;
  assignee: string | null;
  author_name: string;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

type Tombstone = { id: string; deletedAt: string };

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase 还没有配置。');
  }

  return supabase;
}

type SupabaseError = { message?: string; details?: string; hint?: string; code?: string };

// Definitive "table does not exist" signals: Postgres undefined_table (42P01)
// and the PostgREST schema-cache miss for an unknown relation (PGRST205). These
// mean the R3 migration has not been applied, so we degrade to local mode.
function isMissingRelationError(error: SupabaseError) {
  const code = error.code ?? '';

  if (code === '42P01' || code === 'PGRST205') {
    return true;
  }

  if (code) {
    return false;
  }

  const text = `${error.message ?? ''} ${error.details ?? ''} ${error.hint ?? ''}`.toLowerCase();

  return (
    (text.includes('city_expenses') || text.includes('city_packing_items')) &&
    (text.includes('does not exist') || text.includes('not find') || text.includes('schema cache'))
  );
}

class MissingRelationError extends Error {}

const toCents = (amount: number) => Math.round(amount * 100);
const fromCents = (cents: number) => cents / 100;

function stringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter(
        (item): item is string => typeof item === 'string' && item.trim().length > 0,
      )
    : [];
}

function mapRemoteExpense(row: RemoteExpenseRow): Expense {
  return {
    id: row.id,
    cityId: row.city_id,
    title: row.title,
    amount: fromCents(row.amount_cents),
    payer: row.payer,
    participants: stringArray(row.participants),
    category: row.category,
    note: row.note ?? undefined,
    date: row.expense_date ?? undefined,
    author: row.author_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function expensePayload(expense: Expense, userId: string) {
  return {
    id: expense.id,
    city_id: expense.cityId,
    title: expense.title,
    amount_cents: toCents(expense.amount),
    currency: 'CNY',
    note: expense.note ?? null,
    category: expense.category,
    payer: expense.payer,
    participants: expense.participants ?? [],
    expense_date: expense.date ?? null,
    author_name: expense.author,
    created_by: userId,
    deleted_at: null,
    created_at: expense.createdAt,
    updated_at: expense.updatedAt,
  };
}

function mapRemotePacking(row: RemotePackingRow): PackingItem {
  return {
    id: row.id,
    cityId: row.city_id,
    label: row.label,
    done: row.checked,
    author: row.author_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function packingPayload(item: PackingItem, userId: string) {
  return {
    id: item.id,
    city_id: item.cityId,
    label: item.label,
    category: null as string | null,
    checked: item.done,
    assignee: null as string | null,
    author_name: item.author,
    created_by: userId,
    deleted_at: null,
    created_at: item.createdAt,
    updated_at: item.updatedAt,
  };
}

// Generic last-write-wins merge with deleted_at tombstones. A row that is simply
// absent from the remote is kept locally and re-pushed (never inferred as a
// deletion), which is the P0-3 fix; only an explicit remote tombstone deletes a
// local row.
type MergeConfig<Local, Remote> = {
  localForCity: Local[];
  remote: Remote[];
  deletions: Deletion[]; // already filtered to this city + scope
  localId: (item: Local) => string;
  localUpdatedAt: (item: Local) => string;
  remoteId: (row: Remote) => string;
  remoteUpdatedAt: (row: Remote) => string;
  remoteDeletedAt: (row: Remote) => string | null;
  remoteToLocal: (row: Remote) => Local;
};

type MergeOutcome<Local> = {
  active: Local[];
  toUpsert: Local[];
  tombstones: Tombstone[];
  resolvedDeletionIds: Set<string>;
};

function mergeCollection<Local, Remote>(config: MergeConfig<Local, Remote>): MergeOutcome<Local> {
  const remoteById = new Map(config.remote.map((row) => [config.remoteId(row), row] as const));
  const deletionById = new Map(config.deletions.map((del) => [del.id, del] as const));

  const activeMap = new Map<string, Local>();
  const toUpsert: Local[] = [];
  const tombstones: Tombstone[] = [];
  const resolvedDeletionIds = new Set<string>();

  for (const local of config.localForCity) {
    const id = config.localId(local);

    if (deletionById.has(id)) {
      // Deleted locally but somehow still in the active array — trust the delete.
      continue;
    }

    const remote = remoteById.get(id);

    if (remote && config.remoteDeletedAt(remote)) {
      // Explicit remote tombstone → another member deleted it → drop locally.
      continue;
    }

    if (!remote) {
      // Never reached the server (or a transient empty read): keep and re-push
      // rather than discarding valid local data.
      activeMap.set(id, local);
      toUpsert.push(local);
      continue;
    }

    if (Date.parse(config.localUpdatedAt(local)) > Date.parse(config.remoteUpdatedAt(remote))) {
      activeMap.set(id, local);
      toUpsert.push(local);
    } else {
      activeMap.set(id, config.remoteToLocal(remote));
    }
  }

  for (const remote of config.remote) {
    const id = config.remoteId(remote);

    if (activeMap.has(id)) {
      continue;
    }

    if (config.remoteDeletedAt(remote)) {
      if (deletionById.has(id)) {
        resolvedDeletionIds.add(id);
      }
      continue;
    }

    const pendingDeletion = deletionById.get(id);

    if (pendingDeletion) {
      // We deleted it locally, remote still active → push a tombstone.
      tombstones.push({ id, deletedAt: pendingDeletion.deletedAt });
      resolvedDeletionIds.add(id);
      continue;
    }

    // Genuinely new remote row → adopt it.
    activeMap.set(id, config.remoteToLocal(remote));
  }

  // Deletions whose remote row never existed have nothing to propagate.
  for (const del of config.deletions) {
    if (!remoteById.has(del.id)) {
      resolvedDeletionIds.add(del.id);
    }
  }

  return {
    active: Array.from(activeMap.values()),
    toUpsert,
    tombstones,
    resolvedDeletionIds,
  };
}

async function fetchRemoteExpenses(cityId: string): Promise<RemoteExpenseRow[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('city_expenses')
    .select(
      'id,city_id,title,amount_cents,currency,note,category,payer,participants,expense_date,author_name,deleted_at,created_at,updated_at',
    )
    .eq('city_id', cityId)
    .returns<RemoteExpenseRow[]>();

  if (error) {
    if (isMissingRelationError(error)) {
      throw new MissingRelationError();
    }

    throw error;
  }

  return data ?? [];
}

async function fetchRemotePacking(cityId: string): Promise<RemotePackingRow[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('city_packing_items')
    .select('id,city_id,label,category,checked,assignee,author_name,deleted_at,created_at,updated_at')
    .eq('city_id', cityId)
    .returns<RemotePackingRow[]>();

  if (error) {
    if (isMissingRelationError(error)) {
      throw new MissingRelationError();
    }

    throw error;
  }

  return data ?? [];
}

async function upsertRows(table: string, rows: Record<string, unknown>[]) {
  if (rows.length === 0) {
    return;
  }

  const client = requireSupabase();
  const { error } = await client.from(table).upsert(rows);

  if (error) {
    if (isMissingRelationError(error)) {
      throw new MissingRelationError();
    }

    throw error;
  }
}

// Minimal tombstone upsert: on an existing row this only flips deleted_at /
// updated_at and leaves the rest intact, so the deleted expense/item is still
// recoverable server-side.
function tombstoneRows(cityId: string, tombstones: Tombstone[]) {
  return tombstones.map((tombstone) => ({
    id: tombstone.id,
    city_id: cityId,
    deleted_at: tombstone.deletedAt,
    updated_at: tombstone.deletedAt,
  }));
}

// Owner-only, best-effort push of the trip dates so joiners get the countdown.
// Silently ignores missing columns (pre-migration) and RLS rejections (non-owner).
async function pushCityDates(activeCity: CitySpace) {
  const client = requireSupabase();

  try {
    const { error } = await client
      .from('cities')
      .update({ start_date: activeCity.startDate ?? null, end_date: activeCity.endDate ?? null })
      .eq('id', activeCity.id);

    if (error && !isMissingColumnLike(error)) {
      // Non-owner RLS rejection or similar — not fatal, keep quiet.
    }
  } catch {
    // Ignore: trip-date sync is a nice-to-have.
  }
}

function isMissingColumnLike(error: SupabaseError) {
  const code = error.code ?? '';

  if (code === '42703' || code === 'PGRST204') {
    return true;
  }

  const text = `${error.message ?? ''} ${error.details ?? ''} ${error.hint ?? ''}`.toLowerCase();

  return text.includes('start_date') || text.includes('end_date') || text.includes('schema cache');
}

// Two-way sync of the active city's ledger + packing with LWW + tombstones.
// Returns the (possibly updated) state and a status the UI uses to show
// "已上云" vs "本地模式". Never throws for the missing-table case — it degrades.
export async function syncCityLedgerAndPacking(
  state: LocalCityState,
  session: Session,
): Promise<LedgerSyncResult> {
  if (!supabase || cloudUnavailable) {
    return { state, status: cloudUnavailable ? 'local' : 'synced' };
  }

  const activeCity = state.cities.find((city) => city.id === state.activeCityId);

  if (!activeCity) {
    return { state, status: 'synced' };
  }

  const userId = session.user.id;

  try {
    const [remoteExpenses, remotePacking] = await Promise.all([
      fetchRemoteExpenses(activeCity.id),
      fetchRemotePacking(activeCity.id),
    ]);

    const expenseMerge = mergeCollection<Expense, RemoteExpenseRow>({
      localForCity: state.expenses.filter((expense) => expense.cityId === activeCity.id),
      remote: remoteExpenses,
      deletions: state.deletions.filter(
        (del) => del.scope === 'expense' && del.cityId === activeCity.id,
      ),
      localId: (expense) => expense.id,
      localUpdatedAt: (expense) => expense.updatedAt,
      remoteId: (row) => row.id,
      remoteUpdatedAt: (row) => row.updated_at,
      remoteDeletedAt: (row) => row.deleted_at,
      remoteToLocal: mapRemoteExpense,
    });

    const packingMerge = mergeCollection<PackingItem, RemotePackingRow>({
      localForCity: state.packing.filter((item) => item.cityId === activeCity.id),
      remote: remotePacking,
      deletions: state.deletions.filter(
        (del) => del.scope === 'packing' && del.cityId === activeCity.id,
      ),
      localId: (item) => item.id,
      localUpdatedAt: (item) => item.updatedAt,
      remoteId: (row) => row.id,
      remoteUpdatedAt: (row) => row.updated_at,
      remoteDeletedAt: (row) => row.deleted_at,
      remoteToLocal: mapRemotePacking,
    });

    await upsertRows(
      'city_expenses',
      expenseMerge.toUpsert.map((expense) => expensePayload(expense, userId)),
    );
    await upsertRows('city_expenses', tombstoneRows(activeCity.id, expenseMerge.tombstones));
    await upsertRows(
      'city_packing_items',
      packingMerge.toUpsert.map((item) => packingPayload(item, userId)),
    );
    await upsertRows('city_packing_items', tombstoneRows(activeCity.id, packingMerge.tombstones));

    await pushCityDates(activeCity);

    const resolvedDeletions = new Set<string>([
      ...Array.from(expenseMerge.resolvedDeletionIds),
      ...Array.from(packingMerge.resolvedDeletionIds),
    ]);

    const nextExpenses = [
      ...expenseMerge.active,
      ...state.expenses.filter((expense) => expense.cityId !== activeCity.id),
    ];
    const nextPacking = [
      ...packingMerge.active,
      ...state.packing.filter((item) => item.cityId !== activeCity.id),
    ];
    const nextDeletions = state.deletions.filter(
      (del) => del.cityId !== activeCity.id || !resolvedDeletions.has(del.id),
    );

    return {
      state: {
        ...state,
        expenses: nextExpenses,
        packing: nextPacking,
        deletions: nextDeletions,
      },
      status: 'synced',
    };
  } catch (error) {
    if (error instanceof MissingRelationError) {
      cloudUnavailable = true;
      return { state, status: 'local' };
    }

    return { state, status: 'error' };
  }
}
