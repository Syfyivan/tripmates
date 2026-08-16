import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Updates from 'expo-updates';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  Share,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Session } from '@supabase/supabase-js';

import { isSupabaseConfigured } from './src/config/env';
import { defaultLocalState } from './src/data/seed';
import {
  createCodexExport,
  deleteCityEntry,
  getCurrentSession,
  joinCityByInvite,
  pushActiveCity,
  syncActiveCity,
  sendLoginCode,
  verifyLoginCode,
  signOut,
  subscribeToAuthChanges,
} from './src/services/citySync';
import { syncCityLedgerAndPacking } from './src/services/ledgerPackingSync';
import type { LedgerSyncStatus } from './src/services/ledgerPackingSync';
import { loadLocalCityState, saveLocalCityState } from './src/storage/localCityStore';
import {
  loadAiConfig,
  saveAiConfig,
  probe as probeAi,
  isAiConfigUsable,
} from './src/services/ai';
import type { AiConfig, ProbeResult } from './src/services/ai';
import { parseExpenseFromText, generatePackingList, suggestDayActivities } from './src/services/aiFeatures';
import type { ParsedExpense, PackingSuggestion } from './src/services/aiFeatures';
import { getCityWeather, summarizeWeatherForPrompt } from './src/services/weather';
import type { DailyWeather } from './src/services/weather';
import { loadNickname, saveNickname } from './src/services/profile';
import { EntryKind, LocalCityState, CityEntry, CitySpace, Expense, PackingItem } from './src/types';
import { tabs, tags, kindLabels, expenseCategories } from './src/constants';
import type { UpdateStatus, CodexExportState } from './src/constants';
import { styles } from './src/ui/styles';
import {
  UpdatePanel,
  GuideGeneratorPanel,
  ItineraryGeneratorPanel,
  ItineraryCheckBanner,
  WeatherStrip,
  ExpensePanel,
  PackingPanel,
  CityEditor,
  EntryCard,
  AiSettingsPanel,
  NicknamePanel,
  DaySuggestPanel,
  Stat,
  MiniStat,
  UsageGuide,
  Collapsible,
} from './src/ui/components';
import type { DaySuggestion } from './src/ui/components';
import {
  getComposerTitle,
  getEmptyStateText,
  getTitlePlaceholder,
  getNotePlaceholder,
  getCountsForCity,
  formatExportExpiry,
  isDeletableEntryKind,
  getDraftTitle,
  getDraftNote,
  normalizeSourceUrl,
  getLinkSourceName,
  isSupportedInspirationLink,
  buildGuideDocSummaryDraft,
  buildGuideDraftFromIdeas,
  buildPlanDayDrafts,
  normalizePlanDate,
  formatPlanDateLabel,
  groupPlanEntriesByDate,
  checkItinerary,
  extractTimeRanges,
  clockToMinutes,
  resolveDisplayName,
  pushDeletion,
  summarizeCityBudget,
  formatAmount,
  getPackingProgress,
  sortPackingItems,
  sortExpenses,
  getTripStatus,
  getLocalDateIso,
  getCityTripDays,
  getCityDateRangeLabel,
  buildCityMarkdown,
} from './src/lib/helpers';
import { confirmDelete } from './src/lib/confirmDelete';
import { isOtaUpdateRuntimeAvailable, getInitialUpdateMessage } from './src/lib/updates';
import { ErrorBoundary } from './src/ui/ErrorBoundary';

function App() {
  const [screen, setScreen] = useState<'home' | 'detail'>('home');
  const [detailSection, setDetailSection] = useState<'content' | 'expense' | 'packing'>('content');
  const [activeTab, setActiveTab] = useState<EntryKind>('idea');
  const [cityState, setCityState] = useState<LocalCityState>(defaultLocalState);
  const [isHydrated, setIsHydrated] = useState(false);
  const [storageMessage, setStorageMessage] = useState('读取本地数据');
  const [session, setSession] = useState<Session | null>(null);
  const [remoteMessage, setRemoteMessage] = useState(
    isSupabaseConfigured ? 'Supabase 已准备连接' : '本地模式',
  );
  const [isRemoteBusy, setIsRemoteBusy] = useState(false);
  // Cloud status for the ledger + packing tables specifically. 'unknown' until
  // the first sync tells us whether the R3 DB upgrade has been applied.
  const [ledgerSyncStatus, setLedgerSyncStatus] = useState<LedgerSyncStatus | 'unknown'>('unknown');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const [draftUrl, setDraftUrl] = useState('');
  const [draftAiSummary, setDraftAiSummary] = useState('');
  const [draftDate, setDraftDate] = useState('');
  const [draftLocation, setDraftLocation] = useState('');
  const [draftTag, setDraftTag] = useState(tags[0]);
  const [packingDraft, setPackingDraft] = useState('');
  const [isEditingCity, setIsEditingCity] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');
  const [filterTag, setFilterTag] = useState<string | null>(null);
  const [itineraryChecksDismissed, setItineraryChecksDismissed] = useState(false);
  const [codexExport, setCodexExport] = useState<CodexExportState | null>(null);
  const [cityName, setCityName] = useState('');
  const [cityFocus, setCityFocus] = useState('');
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [aiConfig, setAiConfig] = useState<AiConfig | null>(null);
  const [aiAvailable, setAiAvailable] = useState(false);
  const [nickname, setNickname] = useState('');
  const [weather, setWeather] = useState<DailyWeather[] | null>(null);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>(
    isOtaUpdateRuntimeAvailable() ? 'idle' : 'unsupported',
  );
  const [updateMessage, setUpdateMessage] = useState(getInitialUpdateMessage());
  const updateStatusRef = useRef(updateStatus);

  useEffect(() => {
    let isMounted = true;

    loadLocalCityState()
      .then((storedState) => {
        if (!isMounted) {
          return;
        }

        setCityState(storedState);
        setStorageMessage('本机已保存');
      })
      .catch(() => {
        if (!isMounted) {
          return;
        }

        setCityState(defaultLocalState);
        setStorageMessage('本机数据已重置');
      })
      .finally(() => {
        if (isMounted) {
          setIsHydrated(true);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    saveLocalCityState(cityState)
      .then(() => setStorageMessage('本机已保存'))
      .catch(() => setStorageMessage('本机保存失败'));
  }, [isHydrated, cityState]);

  useEffect(() => {
    let isMounted = true;

    loadAiConfig()
      .then((config) => {
        if (!isMounted) {
          return;
        }

        setAiConfig(config);

        if (!isAiConfigUsable(config)) {
          setAiAvailable(false);
          return;
        }

        // Liveness check decides whether AI entry points show at all.
        probeAi(config)
          .then((result) => {
            if (isMounted) {
              setAiAvailable(result.ok);
            }
          })
          .catch(() => {
            if (isMounted) {
              setAiAvailable(false);
            }
          });
      })
      .catch(() => {
        if (isMounted) {
          setAiConfig(null);
          setAiAvailable(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    let isMounted = true;

    loadNickname()
      .then((stored) => {
        if (isMounted) {
          setNickname(stored);
        }
      })
      .catch(() => {
        // A failed read just leaves the nickname empty; display falls back to
        // the email prefix, so there is nothing to surface to the user.
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      return;
    }

    let isMounted = true;

    getCurrentSession()
      .then((currentSession) => {
        if (isMounted) {
          setSession(currentSession);
          setRemoteMessage(currentSession ? '已登录 Supabase' : '等待登录');
        }
      })
      .catch((error: Error) => {
        if (isMounted) {
          setRemoteMessage(error.message);
        }
      });

    const unsubscribe = subscribeToAuthChanges((nextSession) => {
      setSession(nextSession);
      setRemoteMessage(nextSession ? '已登录 Supabase' : '等待登录');
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    updateStatusRef.current = updateStatus;
  }, [updateStatus]);

  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    checkForAppUpdate(true);

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        checkForAppUpdate(true);
      }
    });

    return () => subscription.remove();
  }, [isHydrated]);

  useEffect(() => {
    // Clear list filters when the user switches tab or city so the new view
    // always starts from the full list.
    setSearchText('');
    setFilterTag(null);
    setItineraryChecksDismissed(false);
  }, [activeTab, cityState.activeCityId]);

  const activeCity = useMemo(
    () =>
      cityState.cities.find((city) => city.id === cityState.activeCityId) ??
      cityState.cities[0] ??
      defaultLocalState.cities[0],
    [cityState.activeCityId, cityState.cities],
  );

  const entriesForCity = useMemo(
    () => cityState.entries.filter((entry) => entry.cityId === activeCity.id),
    [activeCity.id, cityState.entries],
  );

  const activeEntries = useMemo(
    () => entriesForCity.filter((entry) => entry.kind === activeTab),
    [activeTab, entriesForCity],
  );

  const visibleEntries = useMemo(() => {
    const keyword = searchText.trim().toLowerCase();

    return activeEntries.filter((entry) => {
      if (filterTag && entry.tag !== filterTag) {
        return false;
      }

      if (!keyword) {
        return true;
      }

      const haystack = `${entry.title} ${entry.note} ${entry.aiSummary ?? ''}`.toLowerCase();

      return haystack.includes(keyword);
    });
  }, [activeEntries, filterTag, searchText]);

  const isFiltering = Boolean(searchText.trim() || filterTag);

  // Itinerary entries are shown as a day-by-day timeline instead of a flat list.
  const planGroups = useMemo(
    () => (activeTab === 'plan' ? groupPlanEntriesByDate(visibleEntries) : []),
    [activeTab, visibleEntries],
  );

  const ideaEntries = useMemo(
    () => entriesForCity.filter((entry) => entry.kind === 'idea'),
    [entriesForCity],
  );

  const guideEntries = useMemo(
    () => entriesForCity.filter((entry) => entry.kind === 'guide'),
    [entriesForCity],
  );

  const planEntriesForCity = useMemo(
    () => entriesForCity.filter((entry) => entry.kind === 'plan'),
    [entriesForCity],
  );

  // Distinct scheduled day dates (YYYY-MM-DD), sorted — quick-pick targets for
  // the AI day-suggestion panel.
  const planDayDates = useMemo(() => {
    const dates = new Set<string>();

    for (const entry of planEntriesForCity) {
      const date = entry.date ? normalizePlanDate(entry.date) : '';

      if (date) {
        dates.add(date);
      }
    }

    return Array.from(dates).sort();
  }, [planEntriesForCity]);

  // Local-only itinerary reflection: overlaps, over-full days, out-of-window
  // dates, empty gap days. Surfaced as an ignorable banner on the plan tab.
  const itineraryIssues = useMemo(
    () => checkItinerary(activeCity, planEntriesForCity),
    [activeCity, planEntriesForCity],
  );

  const counts = useMemo(
    () => getCountsForCity(activeCity.id, cityState.entries),
    [activeCity.id, cityState.entries],
  );

  const expensesForCity = useMemo(
    () => sortExpenses(cityState.expenses.filter((expense) => expense.cityId === activeCity.id)),
    [activeCity.id, cityState.expenses],
  );

  const budgetSummary = useMemo(
    () => summarizeCityBudget(expensesForCity, activeCity.members),
    [expensesForCity, activeCity.members],
  );

  const packingForCity = useMemo(
    () => sortPackingItems(cityState.packing.filter((item) => item.cityId === activeCity.id)),
    [activeCity.id, cityState.packing],
  );

  const packingProgress = useMemo(() => getPackingProgress(packingForCity), [packingForCity]);

  const activeTripStatus = getTripStatus(activeCity, getLocalDateIso());

  // Preferred name for the current user: nickname, else the email prefix, else
  // '我'. Used for new joins, ledger/packing authorship, and the member roster.
  const selfDisplayName = useMemo(
    () => resolveDisplayName(nickname, session?.user.email ?? ''),
    [nickname, session],
  );
  const accountStatusSummary = session ? `已登录 · ${selfDisplayName}` : '未登录 · 本地模式';

  // Open-Meteo forecast for the active city. Resolved by city name (cached), and
  // silently hidden on any failure — no key, no native deps, OTA-friendly.
  useEffect(() => {
    let cancelled = false;
    setWeather(null);

    const name = activeCity.title.trim() || activeCity.destination.trim();

    if (!name) {
      return;
    }

    getCityWeather(name)
      .then((result) => {
        if (!cancelled) {
          setWeather(result);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWeather(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeCity.id, activeCity.title, activeCity.destination]);

  const normalizedDraftUrl = useMemo(
    () => (activeTab === 'idea' || activeTab === 'guide' ? normalizeSourceUrl(draftUrl) : ''),
    [activeTab, draftUrl],
  );

  const cityCards = useMemo(
    () =>
      cityState.cities.map((city) => ({
        city,
        counts: getCountsForCity(city.id, cityState.entries),
        latestEntry: cityState.entries.find((entry) => entry.cityId === city.id),
        expenseTotal: cityState.expenses
          .filter((expense) => expense.cityId === city.id)
          .reduce((sum, expense) => sum + expense.amount, 0),
        packing: getPackingProgress(cityState.packing.filter((item) => item.cityId === city.id)),
        tripStatus: getTripStatus(city, getLocalDateIso()),
      })),
    [cityState.entries, cityState.cities, cityState.expenses, cityState.packing],
  );

  function openCity(cityId: string) {
    setCityState((current) => ({
      ...current,
      activeCityId: cityId,
    }));
    setCodexExport(null);
    setDetailSection('content');
    setActiveTab('idea');
    setIsEditingCity(false);
    resetDraft();
    setScreen('detail');
  }

  function addCity() {
    const title = cityName.trim();
    const destination = cityFocus.trim();

    if (!title) {
      setStorageMessage('先填城市名再创建');
      return;
    }

    const now = new Date().toISOString();
    const slug = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const fallbackSlug = Math.random().toString(36).slice(2, 8);
    const cityId = `city-${slug || fallbackSlug}-${Date.now()}`;
    const codeStem = slug ? slug.replace(/-/g, '').slice(0, 6).toUpperCase() : 'CITY';
    const inviteCode = `${codeStem}${Math.floor(Math.random() * 90 + 10)}`;
    const nextCity: CitySpace = {
      id: cityId,
      title,
      destination: destination || '待整理',
      dateRange: '城市资料库',
      inviteCode,
      members: [selfDisplayName],
      createdAt: now,
      updatedAt: now,
    };

    setCityState((current) => ({
      ...current,
      activeCityId: nextCity.id,
      cities: [nextCity, ...current.cities],
    }));
    setCityName('');
    setCityFocus('');
    setActiveTab('idea');
    resetDraft();
    setScreen('detail');
  }

  function updateCity(input: {
    title: string;
    destination: string;
    startDate: string;
    endDate: string;
    members: string[];
  }) {
    const now = new Date().toISOString();

    setCityState((current) => ({
      ...current,
      cities: current.cities.map((city) =>
        city.id === activeCity.id
          ? {
              ...city,
              title: input.title.trim() || city.title,
              destination: input.destination.trim() || '待整理',
              startDate: normalizePlanDate(input.startDate) || undefined,
              endDate: normalizePlanDate(input.endDate) || undefined,
              members: input.members.length > 0 ? input.members : city.members,
              updatedAt: now,
            }
          : city,
      ),
    }));
    setIsEditingCity(false);
    setStorageMessage('城市设置已更新');
  }

  function resetDraft() {
    setDraftTitle('');
    setDraftNote('');
    setDraftUrl('');
    setDraftAiSummary('');
    setDraftDate('');
    setDraftLocation('');
    setDraftTag(tags[0]);
    setEditingEntryId(null);
  }

  const startEditEntry = useCallback((entry: CityEntry) => {
    setActiveTab(entry.kind);
    setEditingEntryId(entry.id);
    setDraftTitle(entry.title);
    setDraftNote(entry.note);
    setDraftUrl(entry.sourceUrl ?? '');
    setDraftAiSummary(entry.aiSummary ?? '');
    setDraftDate(entry.date ?? '');
    setDraftLocation(entry.location ?? '');
    setDraftTag(entry.tag);
    setStorageMessage(`正在编辑${kindLabels[entry.kind]}，改完点保存`);
  }, []);

  function cancelEdit() {
    resetDraft();
    setStorageMessage('已取消编辑');
  }

  function addEntry() {
    const note = draftNote.trim();
    const sourceUrl =
      activeTab === 'idea' || activeTab === 'guide'
        ? normalizedDraftUrl || normalizeSourceUrl(note)
        : '';

    if (activeTab === 'idea' && sourceUrl && !isSupportedInspirationLink(sourceUrl)) {
      setStorageMessage('灵感链接目前只支持小红书或抖音');
      return;
    }

    const title = getDraftTitle(draftTitle, note, sourceUrl, activeTab);
    const finalNote = getDraftNote(note, sourceUrl, activeTab);

    if (!title || !finalNote) {
      setStorageMessage('标题或内容还没填，补一句再保存');
      return;
    }

    const trimmedDate = activeTab === 'plan' ? draftDate.trim() : '';
    const planDate = trimmedDate ? normalizePlanDate(trimmedDate) : '';

    if (trimmedDate && !planDate) {
      setStorageMessage('日期格式认不出，试试 2026-06-22 这样的写法');
      return;
    }

    const location = draftLocation.trim() || undefined;

    const now = new Date().toISOString();

    // Editing an existing entry: update in place and queue it for re-sync.
    if (editingEntryId) {
      setCityState((current) => ({
        ...current,
        entries: current.entries.map((entry) =>
          entry.id === editingEntryId
            ? {
                ...entry,
                title,
                note: finalNote,
                sourceUrl: sourceUrl || undefined,
                aiSummary: draftAiSummary || undefined,
                date: planDate || undefined,
                location,
                tag: draftTag,
                meta: '已编辑',
                updatedAt: now,
                syncStatus: entry.syncStatus === 'synced' ? 'local' : entry.syncStatus,
              }
            : entry,
        ),
      }));
      resetDraft();
      setStorageMessage(`${kindLabels[activeTab]}已更新`);
      return;
    }

    const randomSuffix = Math.random().toString(36).slice(2, 8);

    setCityState((current) => ({
      ...current,
      entries: [
        {
          id: `${activeTab}-${Date.now()}-${randomSuffix}`,
          cityId: activeCity.id,
          kind: activeTab,
          title,
          note: finalNote,
          sourceUrl: sourceUrl || undefined,
          aiSummary: draftAiSummary || undefined,
          date: planDate || undefined,
          location,
          tag: draftTag,
          author: selfDisplayName,
          meta: '刚刚添加',
          createdAt: now,
          updatedAt: now,
          syncStatus: 'local',
        },
        ...current.entries,
      ],
    }));
    resetDraft();
    setStorageMessage(`${kindLabels[activeTab]}已添加`);
  }

  function addPackingItem() {
    const label = packingDraft.trim();

    if (!label) {
      setStorageMessage('先写一句要带的东西');
      return;
    }

    const now = new Date().toISOString();
    const randomSuffix = Math.random().toString(36).slice(2, 8);
    const newItem: PackingItem = {
      id: `pack-${Date.now()}-${randomSuffix}`,
      cityId: activeCity.id,
      label,
      done: false,
      author: selfDisplayName,
      createdAt: now,
      updatedAt: now,
    };

    setCityState((current) => ({ ...current, packing: [newItem, ...current.packing] }));
    setPackingDraft('');
    setStorageMessage('打包清单已添加一项');
  }

  const togglePackingItem = useCallback((itemId: string) => {
    const now = new Date().toISOString();

    setCityState((current) => ({
      ...current,
      packing: current.packing.map((item) =>
        item.id === itemId ? { ...item, done: !item.done, updatedAt: now } : item,
      ),
    }));
  }, []);

  const deletePackingItem = useCallback((itemId: string) => {
    confirmDelete('删除打包项？', '确定删除这个打包项吗？删除后不能恢复。', () => {
      setCityState((current) => {
        const target = current.packing.find((item) => item.id === itemId);

        return {
          ...current,
          packing: current.packing.filter((item) => item.id !== itemId),
          deletions: target
            ? pushDeletion(current.deletions, {
                id: target.id,
                scope: 'packing' as const,
                cityId: target.cityId,
                deletedAt: new Date().toISOString(),
              })
            : current.deletions,
        };
      });
    });
  }, []);

  function addPackingItems(labels: string[]) {
    const now = new Date().toISOString();

    setCityState((current) => {
      const existing = new Set(
        current.packing
          .filter((item) => item.cityId === activeCity.id)
          .map((item) => item.label.trim().toLowerCase()),
      );
      const additions: PackingItem[] = [];

      for (const raw of labels) {
        const label = raw.trim();
        const key = label.toLowerCase();

        if (!label || existing.has(key)) {
          continue;
        }

        existing.add(key);
        additions.push({
          id: `pack-${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${additions.length}`,
          cityId: activeCity.id,
          label,
          done: false,
          author: selfDisplayName,
          createdAt: now,
          updatedAt: now,
        });
      }

      if (additions.length === 0) {
        return current;
      }

      return { ...current, packing: [...additions, ...current.packing] };
    });

    setStorageMessage('已合并进打包清单');
  }

  async function handleSaveNickname(value: string) {
    const trimmed = value.trim();

    try {
      await saveNickname(trimmed);
      setNickname(trimmed);
      setStorageMessage(trimmed ? `昵称已设为「${trimmed}」` : '已清除昵称，改用邮箱前缀');
    } catch {
      setStorageMessage('昵称保存失败');
    }
  }

  async function handleSaveAiConfig(input: { baseUrl: string; model: string; apiKey: string }) {
    const nextConfig: AiConfig = {
      baseUrl: input.baseUrl,
      model: input.model,
      apiKey: input.apiKey,
    };

    await saveAiConfig(nextConfig);
    const stored = await loadAiConfig();
    setAiConfig(stored);

    if (!isAiConfigUsable(stored)) {
      setAiAvailable(false);
      setStorageMessage('已清空 AI 配置');
      return;
    }

    const result = await probeAi(stored);
    setAiAvailable(result.ok);
    setStorageMessage(result.ok ? 'AI 助手已连接' : 'AI 已保存，但暂时连不上');
  }

  async function handleTestAiConfig(input: {
    baseUrl: string;
    model: string;
    apiKey: string;
  }): Promise<ProbeResult> {
    // A one-off connectivity test of *unsaved* inputs must not flip the global
    // AI availability: doing so either turns AI entry points on while aiConfig
    // is still stale/null (calls then silently no-op) or turns off a working
    // saved config after a typo'd test. Availability tracks the saved config
    // only (see the mount effect and handleSaveAiConfig).
    const result = await probeAi({
      baseUrl: input.baseUrl,
      model: input.model || 'qwen3:4b',
      apiKey: input.apiKey,
    });
    return result;
  }

  async function handleAiParseExpense(text: string): Promise<ParsedExpense | null> {
    if (!isAiConfigUsable(aiConfig)) {
      return null;
    }

    return parseExpenseFromText(aiConfig, text, {
      todayIso: getLocalDateIso(),
      members: activeCity.members.length > 0 ? activeCity.members : ['我'],
      categories: expenseCategories,
    });
  }

  async function handleAiGeneratePacking(): Promise<PackingSuggestion[]> {
    if (!isAiConfigUsable(aiConfig)) {
      return [];
    }

    return generatePackingList(aiConfig, {
      destination: activeCity.destination,
      dateRangeLabel: getCityDateRangeLabel(activeCity),
      days: getCityTripDays(activeCity),
      memberCount: activeCity.members.length,
      weatherSummary: weather && weather.length > 0 ? summarizeWeatherForPrompt(weather) : undefined,
    });
  }

  async function handleAiSuggestDay(dateIso: string): Promise<DaySuggestion[]> {
    if (!isAiConfigUsable(aiConfig)) {
      return [];
    }

    const normalized = normalizePlanDate(dateIso) || dateIso;
    const dayEntries = planEntriesForCity.filter(
      (entry) => entry.date && normalizePlanDate(entry.date) === normalized,
    );

    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const parsed = new Date(`${normalized}T00:00:00`);
    const weekdayLabel = Number.isNaN(parsed.getTime()) ? undefined : weekdays[parsed.getDay()];

    const suggestions = await suggestDayActivities(aiConfig, {
      cityName: activeCity.title.trim() || activeCity.destination.trim(),
      dateIso: normalized,
      weekdayLabel,
      weatherSummary: weather && weather.length > 0 ? summarizeWeatherForPrompt(weather) : undefined,
      guideTitles: guideEntries.map((entry) => entry.title).filter((title) => title.trim()),
      scheduledItems: dayEntries.map((entry) => ({ title: entry.title, note: entry.note })),
    });

    // Local reflection (R2 checkItinerary building block): flag any suggestion
    // whose start time falls inside a time range already scheduled that day.
    const scheduledRanges = dayEntries.flatMap((entry) =>
      extractTimeRanges(`${entry.title} ${entry.note}`),
    );

    return suggestions.map((item) => {
      const minutes = clockToMinutes(item.time);
      const conflict =
        minutes !== null && scheduledRanges.some((range) => minutes >= range.start && minutes < range.end);
      return { ...item, conflict };
    });
  }

  function adoptDaySuggestions(dateIso: string, items: DaySuggestion[]) {
    const normalized = normalizePlanDate(dateIso) || dateIso;

    if (items.length === 0) {
      return;
    }

    const now = new Date().toISOString();
    const baseTime = Date.now();

    setCityState((current) => {
      // Dedupe against titles already scheduled that day so re-suggested items
      // (e.g. an activity the model echoed back) don't create duplicates.
      const existingTitles = new Set(
        current.entries
          .filter(
            (entry) =>
              entry.cityId === activeCity.id &&
              entry.kind === 'plan' &&
              entry.date &&
              normalizePlanDate(entry.date) === normalized,
          )
          .map((entry) => entry.title.trim().toLowerCase()),
      );

      const additions: CityEntry[] = [];

      for (const item of items) {
        const title = item.title.trim();
        const key = title.toLowerCase();

        if (!title || existingTitles.has(key)) {
          continue;
        }

        existingTitles.add(key);
        additions.push({
          id: `plan-${baseTime}-${additions.length}-${Math.random().toString(36).slice(2, 6)}`,
          cityId: activeCity.id,
          kind: 'plan',
          title,
          note: item.time ? `${item.time} ${item.note}`.trim() : item.note,
          date: normalized,
          tag: '景点',
          author: selfDisplayName,
          meta: 'AI 建议',
          createdAt: now,
          updatedAt: now,
          syncStatus: 'local',
        });
      }

      if (additions.length === 0) {
        return current;
      }

      return { ...current, entries: [...additions, ...current.entries] };
    });

    setActiveTab('plan');
    setStorageMessage('已把 AI 建议加入当天行程');
  }

  type ExpenseInput = {
    title: string;
    amount: number;
    payer: string;
    participants: string[];
    category: string;
    date: string;
  };

  function addExpense(input: ExpenseInput) {
    const now = new Date().toISOString();
    const randomSuffix = Math.random().toString(36).slice(2, 8);
    const newExpense: Expense = {
      id: `exp-${Date.now()}-${randomSuffix}`,
      cityId: activeCity.id,
      title: input.title,
      amount: input.amount,
      payer: input.payer,
      participants: input.participants,
      category: input.category,
      date: normalizePlanDate(input.date) || undefined,
      author: selfDisplayName,
      createdAt: now,
      updatedAt: now,
    };

    setCityState((current) => ({ ...current, expenses: [newExpense, ...current.expenses] }));
    setStorageMessage('账本已记一笔');
  }

  function updateExpense(expenseId: string, input: ExpenseInput) {
    const now = new Date().toISOString();

    setCityState((current) => ({
      ...current,
      expenses: current.expenses.map((expense) =>
        expense.id === expenseId
          ? {
              ...expense,
              title: input.title,
              amount: input.amount,
              payer: input.payer,
              participants: input.participants,
              category: input.category,
              date: normalizePlanDate(input.date) || undefined,
              updatedAt: now,
            }
          : expense,
      ),
    }));
    setStorageMessage('账本已更新');
  }

  const deleteExpense = useCallback((expenseId: string) => {
    confirmDelete('删除账目？', '确定删除这笔账吗？金额和均摊结果会立即更新，删除后不能恢复。', () => {
      setCityState((current) => {
        const target = current.expenses.find((expense) => expense.id === expenseId);

        return {
          ...current,
          expenses: current.expenses.filter((expense) => expense.id !== expenseId),
          // Record a tombstone so the deletion propagates to the cloud on the next
          // sync instead of the row resurrecting from a remote pull. Bounded FIFO
          // per city so permanent local mode can't grow the list without limit.
          deletions: target
            ? pushDeletion(current.deletions, {
                id: target.id,
                scope: 'expense' as const,
                cityId: target.cityId,
                deletedAt: new Date().toISOString(),
              })
            : current.deletions,
        };
      });
    });
  }, []);

  async function handleShareCity() {
    const markdown = buildCityMarkdown({
      city: activeCity,
      entries: entriesForCity,
      packing: cityState.packing.filter((item) => item.cityId === activeCity.id),
      expenses: expensesForCity,
    });

    try {
      await Share.share({ title: activeCity.title, message: markdown });
    } catch {
      setStorageMessage('分享没有完成，可稍后再试');
    }
  }

  function handlePrepareInspirationLink() {
    const sourceUrl = normalizedDraftUrl || normalizeSourceUrl(draftNote);

    if (!sourceUrl) {
      setStorageMessage('先粘贴小红书或抖音链接');
      return;
    }

    if (!isSupportedInspirationLink(sourceUrl)) {
      setStorageMessage('灵感链接目前只支持小红书或抖音');
      return;
    }

    const sourceName = getLinkSourceName(sourceUrl);

    setDraftUrl(sourceUrl);
    setDraftAiSummary('');
    setDraftNote((current) =>
      current.trim()
        ? current
        : `已收集 ${sourceName} 链接。图文或长文更适合后续用 Codex 整理；如果是短视频，建议补一句视频重点。`,
    );
    setStorageMessage('链接已准备保存，点添加完成收集');
  }

  function handleDraftUrlChange(value: string) {
    setDraftUrl(value);

    const sourceUrl = normalizeSourceUrl(value);

    if (!sourceUrl) {
      setDraftAiSummary('');
      return;
    }

    if (activeTab === 'idea') {
      setDraftAiSummary('');
      return;
    }

    if (activeTab === 'guide') {
      setDraftAiSummary(
        buildGuideDocSummaryDraft({
          city: activeCity,
          note: draftNote,
          rawSourceText: value,
          sourceUrl,
          title: draftTitle,
        }),
      );
    }
  }

  function handlePrepareGuideDoc() {
    const sourceUrl = normalizedDraftUrl || normalizeSourceUrl(draftNote);

    if (!sourceUrl) {
      setStorageMessage('先粘贴一个飞书文档链接');
      return;
    }

    const sourceName = getLinkSourceName(sourceUrl);
    const nextSummary = buildGuideDocSummaryDraft({
      city: activeCity,
      note: draftNote,
      rawSourceText: draftUrl,
      sourceUrl,
      title: draftTitle,
    });

    setDraftUrl(sourceUrl);
    setDraftAiSummary(nextSummary);
    setDraftNote((current) =>
      current.trim()
        ? current
        : `已关联 ${sourceName} 攻略文档。下一步需要从文档里核对日期、地点、交通、预约和预算。`,
    );
    setStorageMessage('攻略文档已关联');
  }

  function handleGenerateGuideFromIdeas() {
    if (ideaEntries.length === 0) {
      setStorageMessage('先在灵感里放一些想去的地方');
      return;
    }

    const now = new Date().toISOString();
    const randomSuffix = Math.random().toString(36).slice(2, 8);
    const guideNote = buildGuideDraftFromIdeas(activeCity, ideaEntries);

    setCityState((current) => ({
      ...current,
      entries: [
        {
          id: `guide-${Date.now()}-${randomSuffix}`,
          cityId: activeCity.id,
          kind: 'guide',
          title: `${activeCity.title} 每日攻略草稿`,
          note: guideNote,
          tag: '景点',
          author: selfDisplayName,
          meta: `由 ${ideaEntries.length} 条灵感生成`,
          createdAt: now,
          updatedAt: now,
          syncStatus: 'local',
        },
        ...current.entries,
      ],
    }));
    setActiveTab('guide');
    resetDraft();
    setStorageMessage('攻略草稿已生成');
  }

  function handleGeneratePlanFromGuides(startDate: string) {
    if (guideEntries.length === 0) {
      setStorageMessage('先在攻略里添加飞书文档或攻略草稿');
      return;
    }

    const trimmedStart = startDate.trim();
    const normalizedStart = trimmedStart ? normalizePlanDate(trimmedStart) : '';

    if (trimmedStart && !normalizedStart) {
      setStorageMessage('出发日期认不出，试试 2026-07-03 这样的写法');
      return;
    }

    const now = new Date().toISOString();
    const baseTime = Date.now();
    const drafts = buildPlanDayDrafts(activeCity, guideEntries, normalizedStart);
    const newEntries: CityEntry[] = drafts.map((draft, index) => ({
      id: `plan-${baseTime}-${index}-${Math.random().toString(36).slice(2, 6)}`,
      cityId: activeCity.id,
      kind: 'plan',
      title: draft.title,
      note: draft.note,
      date: draft.date,
      tag: draft.tag,
      author: selfDisplayName,
      meta: `由 ${guideEntries.length} 条攻略生成`,
      createdAt: now,
      updatedAt: now,
      syncStatus: 'local',
    }));

    setCityState((current) => ({ ...current, entries: [...newEntries, ...current.entries] }));
    setActiveTab('plan');
    resetDraft();
    setStorageMessage(
      normalizedStart ? '已按天生成行程并排好日期' : '已按天生成行程，可逐条补日期',
    );
  }

  const openEntryLink = useCallback(async (sourceUrl: string) => {
    try {
      await Linking.openURL(sourceUrl);
    } catch {
      setStorageMessage('链接打开失败');
    }
  }, []);

  const confirmDeleteEntry = useCallback((entry: CityEntry) => {
    if (!isDeletableEntryKind(entry.kind)) {
      return;
    }

    const syncScope =
      entry.remoteId && entry.syncStatus === 'synced'
        ? '确认后会先尝试删除共享空间里的记录。'
        : '确认后会从当前城市里删除。';

    confirmDelete(
      `删除${kindLabels[entry.kind]}？`,
      `确定删除「${entry.title}」吗？删除后不能恢复。${syncScope}`,
      () => {
        void handleDeleteEntry(entry);
      },
    );
  }, [session]);

  function handleDeleteCity(city: CitySpace) {
    if (cityState.cities.length <= 1) {
      setStorageMessage('至少保留一个城市');
      return;
    }

    confirmDelete(
      `删除城市「${city.title}」？`,
      '会从本机移除这个城市及它的全部灵感、攻略、行程和回忆。已同步到共享空间的内容不受影响。',
      () => {
        setCityState((current) => {
          const remaining = current.cities.filter((item) => item.id !== city.id);
          const nextCities = remaining.length ? remaining : defaultLocalState.cities;
          const nextActiveId =
            current.activeCityId === city.id ? nextCities[0].id : current.activeCityId;

          return {
            ...current,
            activeCityId: nextActiveId,
            cities: nextCities,
            entries: current.entries.filter((entry) => entry.cityId !== city.id),
          };
        });
        resetDraft();
        setCodexExport(null);
        setScreen('home');
        setStorageMessage(`已删除城市「${city.title}」`);
      },
    );
  }

  async function handleDeleteEntry(entry: CityEntry) {
    if (!isDeletableEntryKind(entry.kind)) {
      return;
    }

    if (entry.remoteId && entry.syncStatus === 'synced') {
      if (!session) {
        setRemoteMessage('已同步记录需要登录后删除');
        return;
      }

      setIsRemoteBusy(true);
      setRemoteMessage('正在删除远端记录');

      try {
        await deleteCityEntry(entry);
      } catch (error) {
        setRemoteMessage(error instanceof Error ? error.message : '远端删除失败');
        setIsRemoteBusy(false);
        return;
      }

      setIsRemoteBusy(false);
      setRemoteMessage('记录已删除');
    }

    setCityState((current) => ({
      ...current,
      entries: current.entries.filter((candidate) => candidate.id !== entry.id),
    }));
    setStorageMessage(`${kindLabels[entry.kind]}已删除`);
  }

  async function checkForAppUpdate(isAutomatic = false) {
    if (
      isAutomatic &&
      ['checking', 'downloading', 'ready', 'restarting'].includes(updateStatusRef.current)
    ) {
      return;
    }

    if (!isOtaUpdateRuntimeAvailable()) {
      setUpdateStatus('unsupported');
      setUpdateMessage(getInitialUpdateMessage());
      return;
    }

    setUpdateStatus('checking');
    setUpdateMessage(isAutomatic ? '正在检查有没有新版本' : '正在手动检查更新');

    try {
      const update = await Updates.checkForUpdateAsync();

      if (!update.isAvailable) {
        setUpdateStatus('idle');
        setUpdateMessage('当前已经是最新版本');
        return;
      }

      setUpdateStatus('downloading');
      setUpdateMessage('发现新版本，正在下载');
      await Updates.fetchUpdateAsync();
      setUpdateStatus('ready');
      setUpdateMessage('新版本已下载，点重启后生效');
    } catch (error) {
      setUpdateStatus('error');
      setUpdateMessage(error instanceof Error ? error.message : '检查更新失败');
    }
  }

  async function applyDownloadedUpdate() {
    if (!isOtaUpdateRuntimeAvailable()) {
      setUpdateStatus('unsupported');
      setUpdateMessage(getInitialUpdateMessage());
      return;
    }

    setUpdateStatus('restarting');
    setUpdateMessage('正在重启应用');

    try {
      await Updates.reloadAsync();
    } catch (error) {
      setUpdateStatus('error');
      setUpdateMessage(error instanceof Error ? error.message : '重启更新失败');
    }
  }

  async function handleSendLoginCode() {
    const normalizedEmail = email.trim();

    if (!normalizedEmail) {
      setRemoteMessage('请输入邮箱');
      return;
    }

    setIsRemoteBusy(true);
    setRemoteMessage('正在发送验证码');

    try {
      await sendLoginCode(normalizedEmail);
      setOtpCode('');
      setOtpSent(true);
      setRemoteMessage('验证码已发送到邮箱，请查收 6 位数字');
    } catch (error) {
      setRemoteMessage(error instanceof Error ? error.message : '发送失败');
    } finally {
      setIsRemoteBusy(false);
    }
  }

  async function handleVerifyLoginCode() {
    const normalizedEmail = email.trim();
    const token = otpCode.trim();

    if (!/^\d{6}$/.test(token)) {
      setRemoteMessage('请输入 6 位验证码');
      return;
    }

    setIsRemoteBusy(true);
    setRemoteMessage('正在验证验证码');

    try {
      const verifiedSession = await verifyLoginCode(normalizedEmail, token);

      if (verifiedSession) {
        setSession(verifiedSession);
      }

      setOtpCode('');
      setOtpSent(false);
      setRemoteMessage('登录成功');
    } catch (error) {
      setRemoteMessage(error instanceof Error ? error.message : '验证码不正确或已过期');
    } finally {
      setIsRemoteBusy(false);
    }
  }

  function handleResetLogin() {
    setOtpSent(false);
    setOtpCode('');
    setRemoteMessage('请重新输入邮箱');
  }

  async function handleSignOut() {
    setIsRemoteBusy(true);

    try {
      await signOut();
      setSession(null);
      setCodexExport(null);
      setOtpSent(false);
      setOtpCode('');
      setRemoteMessage('已退出登录');
    } catch (error) {
      setRemoteMessage(error instanceof Error ? error.message : '退出失败');
    } finally {
      setIsRemoteBusy(false);
    }
  }

  async function handleSyncCity() {
    if (!session) {
      setRemoteMessage('请先登录');
      return;
    }

    setIsRemoteBusy(true);
    setRemoteMessage('正在与共享空间双向同步');

    try {
      const syncedState = await syncActiveCity(cityState, session);
      const ledger = await syncCityLedgerAndPacking(syncedState, session);
      setCityState(ledger.state);

      if (ledger.status === 'local') {
        setLedgerSyncStatus('local');
        setRemoteMessage('条目已同步 · 账本与打包为本地模式（需升级数据库）');
      } else if (ledger.status === 'error') {
        // Entries synced fine; ledger hit a transient error, keep last status.
        setRemoteMessage('已同步条目 · 账本与打包稍后重试');
      } else {
        setLedgerSyncStatus('synced');
        setRemoteMessage('已与共享空间双向同步');
      }
    } catch (error) {
      setCityState((current) => ({
        ...current,
        entries: current.entries.map((entry) =>
          entry.cityId === activeCity.id && entry.syncStatus === 'local'
            ? { ...entry, syncStatus: 'error' }
            : entry,
        ),
      }));
      setRemoteMessage(error instanceof Error ? error.message : '同步失败');
    } finally {
      setIsRemoteBusy(false);
    }
  }

  async function handleCreateCodexExport() {
    if (!session) {
      setRemoteMessage('请先登录');
      return;
    }

    setIsRemoteBusy(true);
    setRemoteMessage('正在同步并生成 Codex 导出码');

    try {
      const syncedState = await pushActiveCity(cityState, session);
      setCityState(syncedState);

      const nextExport = await createCodexExport(syncedState.activeCityId);
      setCodexExport(nextExport);
      setRemoteMessage('Codex 导出码已生成');
    } catch (error) {
      setRemoteMessage(error instanceof Error ? error.message : 'Codex 导出码生成失败');
    } finally {
      setIsRemoteBusy(false);
    }
  }

  async function handleJoinInvite() {
    const code = inviteCode.trim();

    if (!session) {
      setRemoteMessage('请先登录');
      return;
    }

    if (!code) {
      setRemoteMessage('请输入邀请码');
      return;
    }

    setIsRemoteBusy(true);
    setRemoteMessage('正在加入城市');

    try {
      // Prefer the nickname (falling back to the email prefix) both for the RPC
      // that appends to cities.member_names and for the local roster merge, so
      // joined friends show up in the AA split as a name, not a raw email.
      const selfName = selfDisplayName;
      const remoteCity = await joinCityByInvite(code, selfName);

      // Auto-add the joiner to the city's member roster so AA split (which is
      // driven by members) counts them. The R3 RPC also persists this remotely;
      // the local merge covers pre-R3 databases where the RPC ignores the name.
      const joinedCity =
        selfName && !remoteCity.city.members.includes(selfName)
          ? { ...remoteCity.city, members: [...remoteCity.city.members, selfName] }
          : remoteCity.city;

      setCityState((current) => ({
        version: 6,
        activeCityId: joinedCity.id,
        cities: [joinedCity, ...current.cities.filter((city) => city.id !== joinedCity.id)],
        entries: [
          ...remoteCity.entries,
          ...current.entries.filter((entry) => entry.cityId !== remoteCity.city.id),
        ],
        packing: current.packing,
        expenses: current.expenses,
        deletions: current.deletions,
      }));
      setInviteCode('');
      setCodexExport(null);
      setActiveTab('idea');
      setScreen('detail');
      setRemoteMessage('已加入城市');
    } catch (error) {
      setRemoteMessage(error instanceof Error ? error.message : '加入失败');
    } finally {
      setIsRemoteBusy(false);
    }
  }

  function renderAccountPanel() {
    return (
      <View style={styles.remotePanel}>
        <View style={styles.remoteHeader}>
          <Text style={styles.sectionLabel}>账号与同步</Text>
          {isRemoteBusy ? <ActivityIndicator color="#152033" /> : null}
        </View>
        <Text style={styles.codexExportText}>当前城市 · {activeCity.title}</Text>
        {session ? (
          <>
            <Text style={styles.codexExportText}>已登录 · {session.user.email}</Text>
            <Text style={styles.codexExportText}>
              {ledgerSyncStatus === 'synced'
                ? '账本与打包：已上云'
                : ledgerSyncStatus === 'local'
                  ? '账本与打包：本地模式（需在 Supabase 执行数据库升级 SQL）'
                  : '账本与打包：同步后确认云端状态'}
            </Text>
            <View style={styles.actionRow}>
              <Pressable
                accessibilityRole="button"
                disabled={isRemoteBusy}
                onPress={handleSyncCity}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.secondaryButtonPressed,
                  isRemoteBusy && styles.buttonDisabled,
                ]}
              >
                <Text style={styles.secondaryButtonText}>同步</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isRemoteBusy}
                onPress={handleSignOut}
                style={({ pressed }) => [
                  styles.iconButton,
                  pressed && styles.secondaryButtonPressed,
                  isRemoteBusy && styles.buttonDisabled,
                ]}
              >
                <Text style={styles.iconButtonText}>退</Text>
              </Pressable>
            </View>
          </>
        ) : otpSent ? (
          <>
            <TextInput
              autoCapitalize="none"
              inputMode="numeric"
              keyboardType="number-pad"
              maxLength={6}
              value={otpCode}
              onChangeText={setOtpCode}
              placeholder="6 位邮箱验证码"
              placeholderTextColor="#8a94a6"
              style={styles.input}
            />
            <View style={styles.actionRow}>
              <Pressable
                accessibilityRole="button"
                disabled={isRemoteBusy}
                onPress={handleVerifyLoginCode}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.secondaryButtonPressed,
                  isRemoteBusy && styles.buttonDisabled,
                ]}
              >
                <Text style={styles.secondaryButtonText}>登录</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isRemoteBusy}
                onPress={handleSendLoginCode}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.secondaryButtonPressed,
                  isRemoteBusy && styles.buttonDisabled,
                ]}
              >
                <Text style={styles.secondaryButtonText}>重发</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={isRemoteBusy}
                onPress={handleResetLogin}
                style={({ pressed }) => [
                  styles.iconButton,
                  pressed && styles.secondaryButtonPressed,
                  isRemoteBusy && styles.buttonDisabled,
                ]}
              >
                <Text style={styles.iconButtonText}>换</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <TextInput
              autoCapitalize="none"
              inputMode="email"
              value={email}
              onChangeText={setEmail}
              placeholder="邮箱"
              placeholderTextColor="#8a94a6"
              style={styles.input}
            />
            <View style={styles.actionRow}>
              <Pressable
                accessibilityRole="button"
                disabled={!isSupabaseConfigured || isRemoteBusy}
                onPress={handleSendLoginCode}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed && styles.secondaryButtonPressed,
                  (!isSupabaseConfigured || isRemoteBusy) && styles.buttonDisabled,
                ]}
              >
                <Text style={styles.secondaryButtonText}>发送验证码</Text>
              </Pressable>
            </View>
          </>
        )}
        <View style={styles.joinRow}>
          <TextInput
            autoCapitalize="characters"
            value={inviteCode}
            onChangeText={setInviteCode}
            placeholder="输入邀请码"
            placeholderTextColor="#8a94a6"
            style={[styles.input, styles.joinInput]}
          />
          <Pressable
            accessibilityRole="button"
            disabled={!session || isRemoteBusy}
            onPress={handleJoinInvite}
            style={({ pressed }) => [
              styles.joinButton,
              pressed && styles.primaryButtonPressed,
              (!session || isRemoteBusy) && styles.buttonDisabled,
            ]}
          >
            <Text style={styles.primaryButtonText}>加入</Text>
          </Pressable>
        </View>
        <View style={styles.codexExportSection}>
          <Text style={styles.inputLabel}>Codex 自动整理</Text>
          <Text style={styles.codexExportText}>
            登录后生成 15 分钟导出码。把导出码发给 Codex，Codex 就能读取当前城市已同步的灵感和攻略。
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={!session || isRemoteBusy}
            onPress={handleCreateCodexExport}
            style={({ pressed }) => [
              styles.codexExportButton,
              pressed && styles.secondaryButtonPressed,
              (!session || isRemoteBusy) && styles.buttonDisabled,
            ]}
          >
            <Text style={styles.secondaryButtonText}>生成 Codex 导出码</Text>
          </Pressable>
          {codexExport ? (
            <View style={styles.codexTokenRow}>
              <View>
                <Text style={styles.codexTokenLabel}>导出码</Text>
                <Text style={styles.codexToken}>{codexExport.token}</Text>
              </View>
              <Text style={styles.codexTokenMeta}>
                {formatExportExpiry(codexExport.expiresAt)} 前有效
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    );
  }

  const renderEntryCard = useCallback(
    (entry: CityEntry) => (
      <EntryCard
        key={entry.id}
        entry={entry}
        isBusy={isRemoteBusy}
        onOpenLink={openEntryLink}
        onEdit={startEditEntry}
        onDelete={confirmDeleteEntry}
      />
    ),
    [isRemoteBusy, openEntryLink, startEditEntry, confirmDeleteEntry],
  );

  if (!isHydrated) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingScreen}>
          <ActivityIndicator color="#152033" />
          <Text style={styles.loadingText}>读取本地城市库</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (screen === 'home') {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="dark" />
        <KeyboardAvoidingView
          style={styles.keyboardAvoider}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
        <ScrollView
          contentContainerStyle={styles.screen}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <View>
              <Text style={styles.kicker}>Tripmates</Text>
              <Text style={styles.title}>我的旅行</Text>
            </View>
            <View style={styles.shareBadge}>
              <Text style={styles.shareBadgeText}>{cityState.cities.length} 城</Text>
            </View>
          </View>

          <View style={styles.cityGrid}>
            {cityCards.map(({ city, counts: cityCounts, latestEntry, expenseTotal, packing, tripStatus }) => (
              <Pressable
                key={city.id}
                accessibilityRole="button"
                onPress={() => openCity(city.id)}
                style={({ pressed }) => [styles.cityCard, pressed && styles.cityCardPressed]}
              >
                <View style={styles.cityCardHeader}>
                  <View style={styles.cityTitleBlock}>
                    <Text style={styles.cityName}>{city.title}</Text>
                    <Text style={styles.cityDestination}>{city.destination}</Text>
                  </View>
                  <View style={styles.cityCardHeaderRight}>
                    {tripStatus ? <Text style={styles.cityStatusPill}>{tripStatus}</Text> : null}
                    <Text style={styles.cityMembers}>{city.members.length} 人</Text>
                  </View>
                </View>
                <View style={styles.cityStatsRow}>
                  <MiniStat label="灵感" value={cityCounts.idea} />
                  <MiniStat label="攻略" value={cityCounts.guide} />
                  <MiniStat label="行程" value={cityCounts.plan} />
                  <MiniStat label="回忆" value={cityCounts.memory} />
                </View>
                {expenseTotal > 0 || packing.total > 0 ? (
                  <View style={styles.cityExtraRow}>
                    {expenseTotal > 0 ? (
                      <Text style={styles.cityExtraText}>账本 {formatAmount(expenseTotal)}</Text>
                    ) : null}
                    {packing.total > 0 ? (
                      <Text style={styles.cityExtraText}>
                        打包 {packing.done}/{packing.total}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                <Text style={styles.cityLatest} numberOfLines={2}>
                  {latestEntry ? latestEntry.title : '还没有内容，点开开始整理。'}
                </Text>
              </Pressable>
            ))}
          </View>

          <Collapsible title="＋ 新增旅行" summary="创建城市卡片">
            <View style={styles.composer}>
              <Text style={styles.sectionLabel}>新增旅行</Text>
              <TextInput
                value={cityName}
                onChangeText={setCityName}
                placeholder="城市名，比如 东京"
                placeholderTextColor="#8a94a6"
                style={styles.input}
              />
              <TextInput
                value={cityFocus}
                onChangeText={setCityFocus}
                placeholder="这个城市想整理什么，比如 咖啡 / 博物馆 / 住宿区"
                placeholderTextColor="#8a94a6"
                style={[styles.input, styles.cityFocusInput]}
              />
              <Pressable
                accessibilityRole="button"
                onPress={addCity}
                style={({ pressed }) => [
                  styles.primaryButton,
                  pressed && styles.primaryButtonPressed,
                ]}
              >
                <Text style={styles.primaryButtonText}>创建城市卡片</Text>
              </Pressable>
            </View>
          </Collapsible>

          <Collapsible title="⚙️ 设置与帮助" summary={accountStatusSummary}>
            <View style={styles.statusRow}>
              <Text style={styles.statusPill}>{storageMessage}</Text>
              <Text style={styles.statusPill}>{remoteMessage}</Text>
            </View>
            <UpdatePanel
              status={updateStatus}
              message={updateMessage}
              onCheck={() => checkForAppUpdate(false)}
              onRestart={applyDownloadedUpdate}
            />
            <View style={styles.homeIntro}>
              <Text style={styles.homeIntroTitle}>先选城市，再整理攻略。</Text>
              <Text style={styles.homeIntroText}>
                每座城市都有自己的灵感、攻略、行程和回忆，适合慢慢积累成你和朋友的私人资料库。
              </Text>
            </View>
            <UsageGuide />
            <NicknamePanel
              key={nickname}
              nickname={nickname}
              emailPrefix={session?.user.email ? session.user.email.split('@')[0] : ''}
              onSave={handleSaveNickname}
            />
            <AiSettingsPanel
              key={aiConfig?.baseUrl ?? 'ai-unconfigured'}
              config={aiConfig}
              available={aiAvailable}
              onSave={handleSaveAiConfig}
              onTest={handleTestAiConfig}
            />
            {renderAccountPanel()}
          </Collapsible>
        </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.keyboardAvoider}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
      <ScrollView
        contentContainerStyle={styles.screen}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.kicker}>Tripmates</Text>
            <Text style={styles.title}>{activeCity.title}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => setScreen('home')}
            style={({ pressed }) => [styles.backButton, pressed && styles.secondaryButtonPressed]}
          >
            <Text style={styles.backButtonText}>城市</Text>
          </Pressable>
        </View>

        <View style={styles.cityPanel}>
          <View style={styles.citySummary}>
            <View style={styles.cityDateRow}>
              <Text style={styles.cityDate}>
                {activeCity.dateRange} · {activeCity.destination}
              </Text>
              {activeTripStatus ? (
                <Text style={styles.cityStatusPill}>{activeTripStatus}</Text>
              ) : null}
            </View>
            <Text style={styles.cityHeadline}>把这座城市想去的地方、确认过的信息和路上的瞬间放在一起。</Text>
          </View>
          <View style={styles.inviteStrip}>
            <Text style={styles.inviteLabel}>邀请码</Text>
            <Text style={styles.inviteCode}>{activeCity.inviteCode}</Text>
          </View>
          <View style={styles.statsRow}>
            <Stat label="灵感" value={counts.idea} tone="mint" />
            <Stat label="攻略" value={counts.guide} tone="sky" />
            <Stat label="行程" value={counts.plan} tone="amber" />
            <Stat label="回忆" value={counts.memory} tone="rose" />
          </View>
          <View style={styles.cityActionRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setIsEditingCity((value) => !value)}
              style={({ pressed }) => [styles.cityActionButton, pressed && styles.secondaryButtonPressed]}
            >
              <Text style={styles.secondaryButtonText}>{isEditingCity ? '收起设置' : '城市设置'}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={handleShareCity}
              style={({ pressed }) => [styles.cityActionButton, pressed && styles.secondaryButtonPressed]}
            >
              <Text style={styles.secondaryButtonText}>导出 / 分享</Text>
            </Pressable>
          </View>
          {cityState.cities.length > 1 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => handleDeleteCity(activeCity)}
              style={({ pressed }) => [
                styles.deleteCityButton,
                pressed && styles.secondaryButtonPressed,
              ]}
            >
              <Text style={styles.deleteCityText}>删除这个城市</Text>
            </Pressable>
          ) : null}
        </View>

        {isEditingCity ? (
          <CityEditor city={activeCity} onSave={updateCity} onCancel={() => setIsEditingCity(false)} />
        ) : null}

        {weather && weather.length > 0 ? (
          <WeatherStrip place={activeCity.title} daily={weather} />
        ) : null}

        <View style={styles.segmentedControl}>
          {([
            ['content', '内容'],
            ['expense', '记账'],
            ['packing', '打包'],
          ] as const).map(([key, label]) => {
            const isActive = detailSection === key;

            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityState={{ selected: isActive }}
                onPress={() => setDetailSection(key)}
                style={[styles.segmentButton, isActive && styles.segmentButtonActive]}
              >
                <Text style={[styles.segmentText, isActive && styles.segmentTextActive]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        {detailSection === 'expense' ? (
          <View style={styles.detailModule}>
            <ExpensePanel
              key={`${activeCity.id}:${activeCity.members.join('|')}`}
              expenses={expensesForCity}
              summary={budgetSummary}
              members={activeCity.members}
              selfName={selfDisplayName}
              onAdd={addExpense}
              onUpdate={updateExpense}
              onDelete={deleteExpense}
              aiEnabled={aiAvailable}
              onAiParse={handleAiParseExpense}
            />
          </View>
        ) : null}

        {detailSection === 'packing' ? (
          <View style={styles.detailModule}>
            <PackingPanel
              items={packingForCity}
              progress={packingProgress}
              draft={packingDraft}
              onDraftChange={setPackingDraft}
              onAdd={addPackingItem}
              onToggle={togglePackingItem}
              onDelete={deletePackingItem}
              aiEnabled={aiAvailable}
              onAiGenerate={handleAiGeneratePacking}
              onAddMany={addPackingItems}
            />
          </View>
        ) : null}

        {detailSection === 'content' ? (
          <>
        <View style={styles.segmentedControl}>
          {tabs.map((tab) => {
            const isActive = activeTab === tab.key;

            return (
              <Pressable
                key={tab.key}
                accessibilityRole="button"
                accessibilityState={{ selected: isActive }}
                onPress={() => setActiveTab(tab.key)}
                style={[styles.segmentButton, isActive && styles.segmentButtonActive]}
              >
                <Text style={[styles.segmentText, isActive && styles.segmentTextActive]}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {activeTab === 'guide' ? (
          <Collapsible title="✨ 从灵感生成攻略" summary={`${ideaEntries.length} 条灵感`}>
            <GuideGeneratorPanel
              ideaCount={ideaEntries.length}
              onGenerate={handleGenerateGuideFromIdeas}
            />
          </Collapsible>
        ) : null}

        {activeTab === 'plan' ? (
          <Collapsible title="✨ 从攻略生成行程" summary={`${guideEntries.length} 条攻略`}>
            <ItineraryGeneratorPanel
              key={activeCity.id}
              guideCount={guideEntries.length}
              docCount={guideEntries.filter((entry) => entry.sourceUrl).length}
              defaultStartDate={activeCity.startDate ?? ''}
              onGenerate={handleGeneratePlanFromGuides}
            />
          </Collapsible>
        ) : null}

        {activeTab === 'plan' && !itineraryChecksDismissed ? (
          <ItineraryCheckBanner
            issues={itineraryIssues}
            onDismiss={() => setItineraryChecksDismissed(true)}
          />
        ) : null}

        {activeTab === 'plan' && aiAvailable ? (
          <Collapsible title="✨ AI 建议这一天" summary="按天气补充活动">
            <DaySuggestPanel
              key={activeCity.id}
              defaultDate={planDayDates[0] ?? activeCity.startDate ?? ''}
              dayOptions={planDayDates}
              onSuggest={handleAiSuggestDay}
              onAdopt={adoptDaySuggestions}
            />
          </Collapsible>
        ) : null}

        <Collapsible
          key={`${activeTab}-${editingEntryId ?? 'add'}`}
          title={editingEntryId ? `编辑${kindLabels[activeTab]}` : `＋ 添加${kindLabels[activeTab]}`}
          summary={editingEntryId ? '正在编辑' : '展开表单'}
          defaultOpen={Boolean(editingEntryId)}
        >
          <View style={styles.composer}>
          <Text style={styles.sectionLabel}>
            {editingEntryId ? `编辑${kindLabels[activeTab]}` : getComposerTitle(activeTab)}
          </Text>
          <TextInput
            value={draftTitle}
            onChangeText={setDraftTitle}
            placeholder={getTitlePlaceholder(activeTab)}
            placeholderTextColor="#8a94a6"
            style={styles.input}
          />
          {activeTab === 'plan' ? (
            <>
              <View style={styles.inputLabelRow}>
                <Text style={styles.inputLabel}>日期</Text>
                <Text style={styles.inputMeta}>可不填 · 按天排成时间线</Text>
              </View>
              <TextInput
                autoCapitalize="none"
                autoCorrect={false}
                value={draftDate}
                onChangeText={setDraftDate}
                placeholder="如 2026-06-22"
                placeholderTextColor="#8a94a6"
                style={[styles.input, styles.linkInput]}
              />
              {draftDate.trim() ? (
                <Text style={styles.planDatePreview}>
                  {normalizePlanDate(draftDate)
                    ? `将排到 ${formatPlanDateLabel(normalizePlanDate(draftDate))}`
                    : '日期格式认不出，试试 2026-06-22'}
                </Text>
              ) : null}
            </>
          ) : null}
          {activeTab === 'idea' || activeTab === 'guide' ? (
            <>
              <View style={styles.inputLabelRow}>
                <Text style={styles.inputLabel}>
                  {activeTab === 'idea' ? '小红书 / 抖音链接' : '飞书文档链接'}
                </Text>
                <Text style={styles.inputMeta}>
                  {activeTab === 'idea' ? '图文/长文优先' : '粘贴分享链接'}
                </Text>
              </View>
              <TextInput
                autoCapitalize="none"
                autoCorrect={false}
                value={draftUrl}
                onChangeText={handleDraftUrlChange}
                placeholder={
                  activeTab === 'idea'
                    ? '贴小红书/抖音链接；图文或长文更好整理'
                    : '粘贴飞书文档链接，比如 https://...'
                }
                placeholderTextColor="#8a94a6"
                style={[styles.input, styles.linkInput]}
              />
              <View style={styles.linkActionRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={activeTab === 'idea' ? handlePrepareInspirationLink : handlePrepareGuideDoc}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    styles.summaryButton,
                    pressed && styles.secondaryButtonPressed,
                  ]}
                >
                  <Text style={styles.secondaryButtonText}>
                    {activeTab === 'idea' ? '确认链接' : '关联文档'}
                  </Text>
                </Pressable>
                <Text style={styles.linkHint}>
                  {activeTab === 'idea'
                    ? '只保存链接；之后可让 Codex 读取内容再整理。'
                    : '保存文档来源，供行程生成引用。'}
                </Text>
              </View>
              {draftAiSummary ? <Text style={styles.aiSummaryPreview}>{draftAiSummary}</Text> : null}
            </>
          ) : null}
          <TextInput
            value={draftNote}
            onChangeText={setDraftNote}
            placeholder={getNotePlaceholder(activeTab)}
            placeholderTextColor="#8a94a6"
            multiline
            style={[styles.input, styles.noteInput]}
          />
          {activeTab === 'memory' ? (
            <Text style={styles.photoHint}>
              📷 照片：安装 expo-image-picker 后即可从相册添加（见 README 的 Photos 步骤）。
            </Text>
          ) : null}
          <View style={styles.inputLabelRow}>
            <Text style={styles.inputLabel}>地点</Text>
            <Text style={styles.inputMeta}>可不填 · 地名或坐标，可一键导航</Text>
          </View>
          <TextInput
            autoCapitalize="none"
            value={draftLocation}
            onChangeText={setDraftLocation}
            placeholder="如 喀什古城 或 39.47,75.99"
            placeholderTextColor="#8a94a6"
            style={[styles.input, styles.linkInput]}
          />
          <View style={styles.tagRow}>
            {tags.map((tag) => {
              const isActive = draftTag === tag;

              return (
                <Pressable
                  key={tag}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                  onPress={() => setDraftTag(tag)}
                  style={[styles.tagChip, isActive && styles.tagChipActive]}
                >
                  <Text style={[styles.tagText, isActive && styles.tagTextActive]}>{tag}</Text>
                </Pressable>
              );
            })}
          </View>
          {editingEntryId ? (
            <View style={styles.editActionRow}>
              <Pressable
                accessibilityRole="button"
                onPress={cancelEdit}
                style={({ pressed }) => [
                  styles.cancelEditButton,
                  pressed && styles.secondaryButtonPressed,
                ]}
              >
                <Text style={styles.secondaryButtonText}>取消</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={addEntry}
                style={({ pressed }) => [
                  styles.saveEditButton,
                  pressed && styles.primaryButtonPressed,
                ]}
              >
                <Text style={styles.primaryButtonText}>保存修改</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={addEntry}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.primaryButtonPressed]}
            >
              <Text style={styles.primaryButtonText}>添加</Text>
            </Pressable>
          )}
          </View>
        </Collapsible>

        <View style={styles.listHeader}>
          <Text style={styles.sectionTitle}>{kindLabels[activeTab]}</Text>
          <Text style={styles.sectionCount}>
            {isFiltering ? `${visibleEntries.length} / ${activeEntries.length} 条` : `${activeEntries.length} 条`}
          </Text>
        </View>

        {activeEntries.length > 0 ? (
          <View style={styles.filterPanel}>
            <TextInput
              value={searchText}
              onChangeText={setSearchText}
              placeholder={`搜索${kindLabels[activeTab]}标题或内容`}
              placeholderTextColor="#8a94a6"
              style={[styles.input, styles.searchInput]}
            />
            <View style={styles.filterTagRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: filterTag === null }}
                onPress={() => setFilterTag(null)}
                style={[styles.tagChip, filterTag === null && styles.tagChipActive]}
              >
                <Text style={[styles.tagText, filterTag === null && styles.tagTextActive]}>全部</Text>
              </Pressable>
              {tags.map((tag) => {
                const isActive = filterTag === tag;

                return (
                  <Pressable
                    key={tag}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                    onPress={() => setFilterTag(isActive ? null : tag)}
                    style={[styles.tagChip, isActive && styles.tagChipActive]}
                  >
                    <Text style={[styles.tagText, isActive && styles.tagTextActive]}>{tag}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <View style={styles.entryList}>
          {activeEntries.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyStateText}>{getEmptyStateText(activeTab)}</Text>
            </View>
          ) : null}
          {activeEntries.length > 0 && visibleEntries.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyStateText}>没有匹配的记录，换个关键词或标签试试。</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setSearchText('');
                  setFilterTag(null);
                }}
                style={({ pressed }) => [
                  styles.clearFilterButton,
                  pressed && styles.secondaryButtonPressed,
                ]}
              >
                <Text style={styles.secondaryButtonText}>清除筛选</Text>
              </Pressable>
            </View>
          ) : null}
          {activeTab === 'plan' && visibleEntries.length > 0
            ? planGroups.map((group) => (
                <View key={group.key} style={styles.planDayGroup}>
                  <View style={styles.planDayHeader}>
                    <View
                      style={[
                        styles.planDayBadge,
                        group.date === null && styles.planDayBadgeMuted,
                      ]}
                    >
                      <Text style={styles.planDayBadgeText}>{group.dayLabel}</Text>
                    </View>
                    <Text style={styles.planDayDate}>{group.dateLabel}</Text>
                    <Text style={styles.planDayCount}>{group.entries.length} 项</Text>
                  </View>
                  {group.entries.map(renderEntryCard)}
                </View>
              ))
            : visibleEntries.map(renderEntryCard)}
        </View>
          </>
        ) : null}
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export default function Root() {
  return (
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}
