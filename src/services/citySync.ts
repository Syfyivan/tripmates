import { Session } from '@supabase/supabase-js';

import { LocalCityState, CityEntry, CitySpace } from '../types';
import { supabase } from './supabaseClient';

type RemoteCityRow = {
  id: string;
  title: string;
  destination: string;
  date_range: string;
  invite_code: string;
  member_names: string[] | null;
  start_date?: string | null;
  end_date?: string | null;
  created_at: string;
  updated_at: string;
};

type RemoteEntryRow = {
  id: string;
  city_id: string;
  kind: CityEntry['kind'];
  title: string;
  note: string;
  source_url?: string | null;
  ai_summary?: string | null;
  plan_date?: string | null;
  location?: string | null;
  tag: string;
  author_name: string;
  meta: string;
  created_at: string;
  updated_at: string;
};

type RemoteCodexExportRow = {
  token: string;
  expires_at: string;
};

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase 还没有配置。请先设置 EXPO_PUBLIC_SUPABASE_URL 和 EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY。');
  }

  return supabase;
}

export async function getCurrentSession() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();

  if (error) {
    throw error;
  }

  return data.session;
}

export function subscribeToAuthChanges(onSession: (session: Session | null) => void) {
  const client = requireSupabase();
  const {
    data: { subscription },
  } = client.auth.onAuthStateChange((_event, session) => {
    onSession(session);
  });

  return () => subscription.unsubscribe();
}

// Send a 6-digit email OTP. The default Supabase email template ships both a
// magic link and {{ .Token }}; on-device we only rely on the code, which the
// user types back into the app (magic-link redirects can't return to the app).
export async function sendLoginCode(email: string) {
  const client = requireSupabase();
  const { error } = await client.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: true,
    },
  });

  if (error) {
    throw error;
  }
}

// Complete login by verifying the emailed 6-digit code. Returns the session so
// the caller can react immediately, though the auth listener also fires.
export async function verifyLoginCode(email: string, token: string) {
  const client = requireSupabase();
  const { data, error } = await client.auth.verifyOtp({
    email,
    token,
    type: 'email',
  });

  if (error) {
    throw error;
  }

  return data.session;
}

export async function signOut() {
  const client = requireSupabase();
  const { error } = await client.auth.signOut();

  if (error) {
    throw error;
  }
}

export async function pushActiveCity(state: LocalCityState, session: Session) {
  const client = requireSupabase();
  const activeCity = state.cities.find((city) => city.id === state.activeCityId);

  if (!activeCity) {
    throw new Error('没有找到当前城市空间。');
  }

  const now = new Date().toISOString();

  // The city row can only be updated by its owner under RLS. A joined (non-owner)
  // member still needs to push entries so their Codex export has data, so a city
  // upsert rejection must be swallowed rather than failing the whole operation.
  try {
    const { error: cityError } = await client.from('cities').upsert({
      id: activeCity.id,
      title: activeCity.title,
      destination: activeCity.destination,
      date_range: activeCity.dateRange,
      invite_code: activeCity.inviteCode,
      member_names: activeCity.members,
      owner_id: session.user.id,
      updated_at: now,
    });

    if (cityError) {
      throw cityError;
    }
  } catch {
    // Non-owner member: keep going and push the shared entries.
  }

  const entriesForCity = state.entries.filter((entry) => entry.cityId === activeCity.id);
  await upsertCityEntries(entriesForCity, activeCity.id, session.user.id);

  return {
    ...state,
    cities: state.cities.map((city) =>
      city.id === activeCity.id ? { ...city, remoteId: activeCity.id, updatedAt: now } : city,
    ),
    entries: state.entries.map((entry) =>
      entry.cityId === activeCity.id
        ? { ...entry, remoteId: entry.remoteId ?? entry.id, syncStatus: 'synced' as const }
        : entry,
    ),
  };
}

// Two-way sync for the active city: pull remote entries, merge with local by
// updatedAt (last write wins), push the entries that changed locally, and drop
// entries that were synced before but have since disappeared remotely (treated
// as deleted by another member). Without server tombstones this is the safest
// merge for a small friends group.
export async function syncActiveCity(state: LocalCityState, session: Session) {
  const client = requireSupabase();
  const activeCity = state.cities.find((city) => city.id === state.activeCityId);

  if (!activeCity) {
    throw new Error('没有找到当前城市空间。');
  }

  const remoteEntries = await fetchRemoteEntries(activeCity.id);
  const remoteById = new Map(remoteEntries.map((entry) => [entry.id, entry]));
  const localForCity = state.entries.filter((entry) => entry.cityId === activeCity.id);

  // Photos live only on-device, so a remote-won entry would otherwise drop them.
  // Keep them keyed by sync id and re-attach after the merge.
  const localPhotosByKey = new Map(
    localForCity
      .filter((entry) => entry.photos && entry.photos.length > 0)
      .map((entry) => [entry.remoteId ?? entry.id, entry.photos] as const),
  );

  const merged = new Map<string, CityEntry>();
  const entriesToPush: CityEntry[] = [];

  for (const local of localForCity) {
    const key = local.remoteId ?? local.id;
    const remote = remoteById.get(key);

    if (!remote) {
      // Only treat "gone from remote" as a real deletion when this entry carries
      // a remote receipt: it was assigned a server id AND previously synced.
      // Without that proof a transient/empty remote read (network blip, momentary
      // RLS gap) could silently drop valid local data, so we keep it and
      // re-upload instead of discarding it.
      const hasRemoteReceipt = Boolean(local.remoteId) && local.syncStatus === 'synced';

      if (hasRemoteReceipt) {
        // Previously on the server, now gone → another member deleted it.
        continue;
      }

      const pending = { ...local, remoteId: key };
      merged.set(key, pending);
      entriesToPush.push(pending);
      continue;
    }

    if (Date.parse(local.updatedAt) > Date.parse(remote.updatedAt)) {
      const pending = { ...local, remoteId: key };
      merged.set(key, pending);
      entriesToPush.push(pending);
    } else {
      merged.set(key, remote);
    }
  }

  for (const remote of remoteEntries) {
    if (!merged.has(remote.id)) {
      merged.set(remote.id, remote);
    }
  }

  const now = new Date().toISOString();

  // The city row can only be updated by its owner under RLS; joined members
  // still sync entries, so a city upsert failure must not block the merge.
  try {
    const { error: cityError } = await client.from('cities').upsert({
      id: activeCity.id,
      title: activeCity.title,
      destination: activeCity.destination,
      date_range: activeCity.dateRange,
      invite_code: activeCity.inviteCode,
      member_names: activeCity.members,
      owner_id: session.user.id,
      updated_at: now,
    });

    if (cityError) {
      throw cityError;
    }
  } catch {
    // Non-owner member: keep going and sync the shared entries.
  }

  await upsertCityEntries(entriesToPush, activeCity.id, session.user.id);

  const syncedEntriesForCity = Array.from(merged.values())
    .map((entry) => {
      const key = entry.remoteId ?? entry.id;
      const photos = entry.photos && entry.photos.length > 0 ? entry.photos : localPhotosByKey.get(key);

      return {
        ...entry,
        remoteId: key,
        photos,
        syncStatus: 'synced' as const,
      };
    })
    .sort((first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt));

  return {
    ...state,
    cities: state.cities.map((city) =>
      city.id === activeCity.id ? { ...city, remoteId: activeCity.id, updatedAt: now } : city,
    ),
    entries: [
      ...syncedEntriesForCity,
      ...state.entries.filter((entry) => entry.cityId !== activeCity.id),
    ],
  };
}

export async function joinCityByInvite(inviteCode: string, memberName?: string) {
  const client = requireSupabase();
  const code = inviteCode.trim().toUpperCase();
  const nickname = memberName?.trim();

  // Preferred path: the R3 RPC also appends the joiner's nickname to
  // cities.member_names so they land in the AA split roster. Older databases
  // only have the single-argument version, so fall back to it (the caller still
  // merges the name into the local copy either way).
  let joinedCityId: unknown;

  const primary = await client.rpc('join_city_by_invite', {
    invite_code_input: code,
    member_name_input: nickname && nickname.length > 0 ? nickname : null,
  });

  if (primary.error) {
    if (isMissingFunctionSignatureError(primary.error)) {
      const fallback = await client.rpc('join_city_by_invite', { invite_code_input: code });

      if (fallback.error) {
        throw fallback.error;
      }

      joinedCityId = fallback.data;
    } else {
      throw primary.error;
    }
  } else {
    joinedCityId = primary.data;
  }

  if (typeof joinedCityId !== 'string') {
    throw new Error('邀请码没有返回有效的城市空间。');
  }

  return fetchRemoteCity(joinedCityId);
}

// The two-argument RPC is missing (pre-R3 DB): PostgREST can't find the overload
// and reports PGRST202. Fall back to the legacy single-argument signature.
function isMissingFunctionSignatureError(error: {
  message?: string;
  details?: string;
  hint?: string;
  code?: string;
}) {
  if (error.code === 'PGRST202') {
    return true;
  }

  const text = `${error.message ?? ''} ${error.details ?? ''} ${error.hint ?? ''}`.toLowerCase();

  return (
    text.includes('member_name_input') ||
    (text.includes('join_city_by_invite') && text.includes('function'))
  );
}

export async function deleteCityEntry(entry: CityEntry) {
  const client = requireSupabase();
  const { data, error } = await client
    .from('city_entries')
    .delete()
    .eq('id', entry.remoteId ?? entry.id)
    .eq('city_id', entry.cityId)
    .select('id');

  if (error) {
    throw error;
  }

  if (!data?.length) {
    throw new Error('远端记录没有删除成功，请确认已在 Supabase 跑删除权限 SQL。');
  }
}

export async function createCodexExport(cityId: string) {
  const client = requireSupabase();
  const { data, error } = await client
    .rpc('create_codex_export', { city_id_input: cityId })
    .single<RemoteCodexExportRow>();

  if (error) {
    if (isCodexExportSchemaError(error)) {
      throw new Error('请先在 Supabase SQL 编辑器跑 Codex 导出码 SQL。');
    }

    throw error;
  }

  if (!data) {
    throw new Error('Codex 导出码没有生成成功。');
  }

  return {
    expiresAt: data.expires_at,
    token: data.token,
  };
}

async function fetchRemoteCity(cityId: string) {
  const client = requireSupabase();
  // Trip dates were added in R3; older databases lack the columns, so retry
  // without them when the wider select fails on a missing column.
  const columnTiers = [
    'id,title,destination,date_range,invite_code,member_names,start_date,end_date,created_at,updated_at',
    'id,title,destination,date_range,invite_code,member_names,created_at,updated_at',
  ];

  let city: RemoteCityRow | null = null;
  let lastError: { message?: string; details?: string; hint?: string; code?: string } | null = null;

  for (const columns of columnTiers) {
    const { data, error } = await client
      .from('cities')
      .select(columns)
      .eq('id', cityId)
      .single<RemoteCityRow>();

    if (!error) {
      city = data;
      break;
    }

    lastError = error;

    if (!isMissingColumnError(error, ['start_date', 'end_date'])) {
      throw error;
    }
  }

  if (!city) {
    throw lastError ?? new Error('没有找到城市空间。');
  }

  const entries = await fetchRemoteEntries(cityId);

  return {
    city: mapRemoteCity(city),
    entries,
  };
}

async function fetchRemoteEntries(cityId: string): Promise<CityEntry[]> {
  const client = requireSupabase();
  let lastError: { message?: string; details?: string; hint?: string } | null = null;

  for (const included of optionalColumnTiers()) {
    const { data, error } = await client
      .from('city_entries')
      .select(
        `id,city_id,kind,title,note${selectOptionalColumns(included)},tag,author_name,meta,created_at,updated_at`,
      )
      .eq('city_id', cityId)
      .order('created_at', { ascending: false })
      .returns<RemoteEntryRow[]>();

    if (!error) {
      return (data ?? []).map(mapRemoteEntry);
    }

    lastError = error;

    if (!isMissingColumnError(error, ALL_OPTIONAL_COLUMNS)) {
      throw error;
    }
  }

  if (lastError) {
    throw lastError;
  }

  return [];
}

function mapRemoteCity(row: RemoteCityRow): CitySpace {
  return {
    id: row.id,
    remoteId: row.id,
    title: row.title,
    destination: row.destination,
    dateRange: row.date_range,
    inviteCode: row.invite_code,
    members: row.member_names ?? [],
    startDate: row.start_date ?? undefined,
    endDate: row.end_date ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRemoteEntry(row: RemoteEntryRow): CityEntry {
  return {
    id: row.id,
    remoteId: row.id,
    cityId: row.city_id,
    kind: row.kind,
    title: row.title,
    note: row.note,
    sourceUrl: row.source_url ?? undefined,
    aiSummary: row.ai_summary ?? undefined,
    date: row.plan_date ?? undefined,
    location: row.location ?? undefined,
    tag: row.tag,
    author: row.author_name,
    meta: row.meta,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    syncStatus: 'synced',
  };
}

// Optional entry columns were added to remote schemas over time, newest first.
// Older databases may be missing the newer ones, so reads and writes retry with
// progressively fewer optional groups until the request succeeds. Adding a new
// optional column is just a new group at the front of this list.
const OPTIONAL_ENTRY_COLUMN_GROUPS = [
  { key: 'location', columns: ['location'] },
  { key: 'planDate', columns: ['plan_date'] },
  { key: 'source', columns: ['source_url', 'ai_summary'] },
] as const;

type OptionalColumnKey = (typeof OPTIONAL_ENTRY_COLUMN_GROUPS)[number]['key'];

const ALL_OPTIONAL_COLUMNS = OPTIONAL_ENTRY_COLUMN_GROUPS.flatMap((group) => group.columns);

// Tiers widest-first: the full set, then drop the newest group at each step,
// down to no optional columns at all.
function optionalColumnTiers(): Set<OptionalColumnKey>[] {
  const keys = OPTIONAL_ENTRY_COLUMN_GROUPS.map((group) => group.key);

  return keys
    .map((_, index) => new Set<OptionalColumnKey>(keys.slice(index)))
    .concat(new Set<OptionalColumnKey>());
}

function selectOptionalColumns(included: Set<OptionalColumnKey>) {
  const columns = OPTIONAL_ENTRY_COLUMN_GROUPS.filter((group) => included.has(group.key)).flatMap(
    (group) => group.columns,
  );

  return columns.length > 0 ? `,${columns.join(',')}` : '';
}

function mapLocalEntryToRemotePayload(
  entry: CityEntry,
  cityId: string,
  userId: string,
  included: Set<OptionalColumnKey>,
) {
  const payload: Record<string, unknown> = {
    id: entry.remoteId ?? entry.id,
    city_id: cityId,
    kind: entry.kind,
    title: entry.title,
    note: entry.note,
    tag: entry.tag,
    author_name: entry.author,
    author_user_id: userId,
    meta: entry.meta,
    created_at: entry.createdAt,
    updated_at: entry.updatedAt,
  };

  if (included.has('source')) {
    payload.source_url = entry.sourceUrl ?? null;
    payload.ai_summary = entry.aiSummary ?? null;
  }

  if (included.has('planDate')) {
    payload.plan_date = entry.date ?? null;
  }

  if (included.has('location')) {
    payload.location = entry.location ?? null;
  }

  return payload;
}

// Upsert entries, retrying with fewer optional columns whenever the database is
// missing one. Any non-schema error surfaces immediately.
async function upsertCityEntries(entries: CityEntry[], cityId: string, userId: string) {
  if (entries.length === 0) {
    return;
  }

  const client = requireSupabase();
  let lastError: { message?: string; details?: string; hint?: string } | null = null;

  for (const included of optionalColumnTiers()) {
    const { error } = await client
      .from('city_entries')
      .upsert(entries.map((entry) => mapLocalEntryToRemotePayload(entry, cityId, userId, included)));

    if (!error) {
      return;
    }

    lastError = error;

    if (!isMissingColumnError(error, ALL_OPTIONAL_COLUMNS)) {
      throw error;
    }
  }

  if (lastError) {
    throw lastError;
  }
}


function isMissingColumnError(
  error: { message?: string; details?: string; hint?: string; code?: string },
  names: string[],
) {
  // Definitive signals: Postgres undefined_column (42703) and the PostgREST
  // schema-cache miss (PGRST204). Prefer these over fuzzy text matching so a
  // constraint/validation error that merely mentions a column name (e.g.
  // "location") is not misread as a missing column and silently nulled out.
  const code = error.code ?? '';

  if (code === '42703' || code === 'PGRST204') {
    return true;
  }

  // A known-but-different error code means it is definitely not a missing column.
  if (code) {
    return false;
  }

  // Fallback only when no code is available.
  const text = `${error.message ?? ''} ${error.details ?? ''} ${error.hint ?? ''}`.toLowerCase();

  return names.some((name) => text.includes(name)) || text.includes('schema cache');
}

function isCodexExportSchemaError(error: { message?: string; details?: string; hint?: string }) {
  const text = `${error.message ?? ''} ${error.details ?? ''} ${error.hint ?? ''}`.toLowerCase();

  return text.includes('create_codex_export') || text.includes('codex_exports');
}
