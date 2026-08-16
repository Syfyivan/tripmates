import { EntryKind, CityEntry, CitySpace, Deletion, Expense, PackingItem } from '../types';
import { tabs, kindLabels } from '../constants';
import { normalizeParticipants } from './expenseParticipants';

// Cap the number of pending deletion tombstones kept per city. In permanent
// local mode (DB not upgraded) deletions never resolve via sync, so without a
// bound the array would grow unbounded. Oldest-first (FIFO) eviction keeps the
// most recent deletions, which are the ones most likely still un-propagated.
const MAX_DELETIONS_PER_CITY = 500;

// Append a deletion tombstone, enforcing the per-city FIFO cap. When a city is
// already at the cap the oldest tombstone for that city is dropped so the list
// can't grow without bound (other cities are left untouched).
export function pushDeletion(deletions: Deletion[], next: Deletion): Deletion[] {
  const sameCity = deletions.filter((del) => del.cityId === next.cityId);
  const others = deletions.filter((del) => del.cityId !== next.cityId);
  const kept =
    sameCity.length >= MAX_DELETIONS_PER_CITY
      ? sameCity.slice(sameCity.length - (MAX_DELETIONS_PER_CITY - 1))
      : sameCity;

  return [...others, ...kept, next];
}

export function getComposerTitle(activeTab: EntryKind) {
  if (activeTab === 'idea') {
    return '收集灵感';
  }

  if (activeTab === 'guide') {
    return '添加攻略';
  }

  if (activeTab === 'plan') {
    return '添加行程';
  }

  return `添加到${kindLabels[activeTab]}`;
}

export function getEmptyStateText(activeTab: EntryKind) {
  if (activeTab === 'idea') {
    return '还没有灵感。粘贴一条小红书/抖音链接，或写一句想去的地方。';
  }

  if (activeTab === 'guide') {
    return '还没有攻略。可以关联飞书文档，或在上方用灵感一键生成攻略草稿。';
  }

  if (activeTab === 'plan') {
    return '还没有行程。先准备好攻略，再用上方按钮生成行程草稿。';
  }

  return '还没有回忆。旅行回来后，把想留下的瞬间记在这里。';
}

export function getTitlePlaceholder(activeTab: EntryKind) {
  if (activeTab === 'idea') {
    return '标题，可不填，比如 喀什咖啡店';
  }

  if (activeTab === 'guide') {
    return '攻略标题，可不填，比如 飞书攻略文档';
  }

  if (activeTab === 'plan') {
    return '行程标题，比如 Day 1 喀什';
  }

  return '标题';
}

export function getNotePlaceholder(activeTab: EntryKind) {
  if (activeTab === 'idea') {
    return '可补一句：为什么想去 / 视频里提到什么';
  }

  if (activeTab === 'guide') {
    return '补充攻略重点，或粘贴飞书文档里的关键段落';
  }

  if (activeTab === 'plan') {
    return '写每天安排、交通、住宿和待确认事项';
  }

  return '记录一点细节';
}

export function getCountsForCity(cityId: string, entries: CityEntry[]) {
  return tabs.reduce(
    (memo, tab) => ({
      ...memo,
      [tab.key]: entries.filter((entry) => entry.cityId === cityId && entry.kind === tab.key)
        .length,
    }),
    {} as Record<EntryKind, number>,
  );
}

export function formatExportExpiry(expiresAt: string) {
  const expiryDate = new Date(expiresAt);

  if (Number.isNaN(expiryDate.getTime())) {
    return '15 分钟内';
  }

  const hours = String(expiryDate.getHours()).padStart(2, '0');
  const minutes = String(expiryDate.getMinutes()).padStart(2, '0');

  return `${hours}:${minutes}`;
}

export function isDeletableEntryKind(_kind: EntryKind) {
  // All entry kinds can be removed; synced ones still go through the remote
  // delete path inside handleDeleteEntry when the user is logged in.
  return true;
}

export function getDraftTitle(
  rawTitle: string,
  note: string,
  sourceUrl: string,
  activeTab: EntryKind,
) {
  const title = rawTitle.trim();

  if (title) {
    return title;
  }

  if (activeTab === 'idea' && sourceUrl) {
    return `${getLinkSourceName(sourceUrl)} 灵感`;
  }

  if (activeTab === 'guide' && sourceUrl) {
    return `${getLinkSourceName(sourceUrl)} 攻略文档`;
  }

  if (activeTab === 'idea' && note) {
    const firstLine = note.split('\n')[0].trim();
    return firstLine.length > 18 ? `${firstLine.slice(0, 18)}...` : firstLine;
  }

  return '';
}

export function getDraftNote(note: string, sourceUrl: string, activeTab: EntryKind) {
  if (note) {
    return note;
  }

  if (activeTab === 'idea' && sourceUrl) {
    return '先收进来，稍后整理地点、亮点和注意事项。';
  }

  if (activeTab === 'guide' && sourceUrl) {
    return `已关联 ${getLinkSourceName(sourceUrl)} 攻略文档，待核对日期、地点、交通、预约和预算。`;
  }

  return note;
}

export function normalizeSourceUrl(rawValue: string) {
  const raw = rawValue.trim();

  if (!raw) {
    return '';
  }

  const match = raw.match(/https?:\/\/[^\s，。；、)）]+/i) ?? raw.match(/www\.[^\s，。；、)）]+/i);

  if (!match) {
    return '';
  }

  const withoutTrailingPunctuation = match[0].replace(/[，。；、,.!?！？)）]+$/g, '');

  return withoutTrailingPunctuation.startsWith('www.')
    ? `https://${withoutTrailingPunctuation}`
    : withoutTrailingPunctuation;
}

export function getLinkSourceName(sourceUrl: string) {
  const sourceKind = getLinkSourceKind(sourceUrl);

  if (sourceKind === 'xiaohongshu') {
    return '小红书';
  }

  if (sourceKind === 'douyin') {
    return '抖音';
  }

  if (sourceKind === 'feishu') {
    return '飞书文档';
  }

  try {
    const host = new URL(sourceUrl).hostname.replace(/^www\./, '');
    return host;
  } catch {
    return '链接';
  }
}

export function getLinkSourceKind(sourceUrl: string) {
  try {
    const host = new URL(sourceUrl).hostname.replace(/^www\./, '');

    if (host.includes('xiaohongshu') || host.includes('xhslink')) {
      return 'xiaohongshu';
    }

    if (host.includes('douyin') || host.includes('iesdouyin')) {
      return 'douyin';
    }

    if (host.includes('feishu') || host.includes('larksuite')) {
      return 'feishu';
    }
  } catch {
    return 'other';
  }

  return 'other';
}

export function isSupportedInspirationLink(sourceUrl: string) {
  const sourceKind = getLinkSourceKind(sourceUrl);

  return sourceKind === 'xiaohongshu' || sourceKind === 'douyin';
}

export function buildGuideDocSummaryDraft({
  city,
  note,
  rawSourceText,
  sourceUrl,
  title,
}: {
  city: CitySpace;
  note: string;
  rawSourceText: string;
  sourceUrl: string;
  title: string;
}) {
  const sourceName = getLinkSourceName(sourceUrl);
  const cleanShareText = getUsefulShareText(rawSourceText, sourceUrl);
  const signal = cleanShareText || title.trim() || note.trim() || `${city.title} 攻略文档`;

  return [
    `文档来源：${sourceName}`,
    `文档主题：${clipText(signal, 56)}`,
    '可用于生成：每日路线、交通衔接、住宿区域、预约/门票待办。',
    '待接入：服务端读取飞书正文后，自动抽取地点、时间和注意事项。',
  ].join('\n');
}

export function buildGuideDraftFromIdeas(city: CitySpace, ideas: CityEntry[]) {
  const selectedIdeas = [...ideas]
    .sort((first, second) => Date.parse(first.createdAt) - Date.parse(second.createdAt))
    .slice(0, 10);
  const dayCount = Math.min(5, Math.max(2, Math.ceil(selectedIdeas.length / 2)));
  const lines = [
    `目标：把 ${city.title} 的 ${selectedIdeas.length} 条灵感先排成 ${dayCount} 天攻略草稿。`,
    `范围：${city.destination}`,
    '出发前核对：位置、开放时间、门票/预约、天气、交通耗时和闭店日。',
    '',
  ];

  for (let dayIndex = 0; dayIndex < dayCount; dayIndex += 1) {
    const morningIdea = selectedIdeas[dayIndex * 2] ?? selectedIdeas[0];
    const afternoonIdea = selectedIdeas[dayIndex * 2 + 1] ?? selectedIdeas[dayIndex] ?? selectedIdeas[0];
    const eveningIdea = selectedIdeas[(dayIndex * 2 + 2) % selectedIdeas.length] ?? afternoonIdea;

    lines.push(
      `Day ${dayIndex + 1}：${clipText(morningIdea.title, 22)}`,
      `上午：${summarizeIdeaForGuide(morningIdea)}`,
      `下午：${summarizeIdeaForGuide(afternoonIdea)}`,
      `晚上：围绕 ${clipText(eveningIdea.title, 18)} 安排吃饭、散步或休息。`,
      '待查：把当天地点按地图顺路排序，再确认营业时间和交通方式。',
      '',
    );
  }

  lines.push('下一步：把确认后的地址、时间和预约信息补到攻略里，再把已定日期放进行程。');

  return lines.join('\n');
}

export type PlanDayDraft = { title: string; note: string; tag: string; date?: string };

type GuideDaySection = {
  title: string;
  content: string;
  guide: CityEntry;
};

const GUIDE_DAY_HEADING = /^(?:(?:day|d)\s*(\d{1,2})|第\s*(\d{1,2})\s*天)\s*(?:[:：、.\-—])?\s*(.*)$/gim;

function parseGuideDaySections(guide: CityEntry): GuideDaySection[] {
  const candidates = [guide.note, guide.aiSummary ?? ''].filter((value) => value.trim());
  const text =
    candidates.find((value) => {
      GUIDE_DAY_HEADING.lastIndex = 0;
      return GUIDE_DAY_HEADING.test(value);
    }) ||
    guide.aiSummary ||
    guide.note;
  GUIDE_DAY_HEADING.lastIndex = 0;
  const matches = Array.from(text.matchAll(GUIDE_DAY_HEADING));

  if (matches.length === 0) {
    return [];
  }

  const preface = text.slice(0, matches[0].index).trim();

  return matches.map((match, index) => {
    const nextMatch = matches[index + 1];
    const headingTitle = match[3].trim();
    const body = text
      .slice((match.index ?? 0) + match[0].length, nextMatch?.index ?? text.length)
      .trim();
    const content = [index === 0 ? preface : '', headingTitle, body].filter(Boolean).join('\n');
    const firstContentLine = content.split('\n').find((line) => line.trim()) ?? guide.title;

    return {
      title: headingTitle || firstContentLine,
      content,
      guide,
    };
  });
}

function getGuideText(guide: CityEntry) {
  return (guide.aiSummary || guide.note || guide.title).trim();
}

function splitGuideContent(guide: CityEntry) {
  return getGuideText(guide)
    .replace(/([。！？；;，,])/g, '$1\n')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((content) => ({ content, guide }));
}

function getPlanRangeDayCount(city: CitySpace, startDate: string) {
  const endDate = city.endDate ? normalizePlanDate(city.endDate) : '';
  const start = parsePlanDate(startDate);
  const end = parsePlanDate(endDate);

  if (!start || !end) {
    return null;
  }

  const days = toDayNumber(end) - toDayNumber(start) + 1;

  return days > 0 ? days : null;
}

function spreadGuidesAcrossRange(
  city: CitySpace,
  guides: CityEntry[],
  dayCount: number,
): GuideDaySection[] {
  const units = guides.flatMap(splitGuideContent);
  const fallbackGuide = guides[0];
  const buckets = Array.from({ length: dayCount }, () => [] as typeof units);

  for (let index = 0; index < units.length; index += 1) {
    const bucketIndex = Math.min(dayCount - 1, Math.floor((index * dayCount) / units.length));
    buckets[bucketIndex].push(units[index]);
  }

  return buckets.map((bucket, index) => {
    const guide = bucket[0]?.guide ?? guides[index % guides.length] ?? fallbackGuide;
    const content = bucket.map((unit) => unit.content).join('\n');

    return {
      title: content.split('\n')[0] || guide?.title || `${city.title}第 ${index + 1} 天`,
      content: content || `继续核对「${guide?.title ?? city.title}」里的路线和预约信息。`,
      guide,
    };
  });
}

export function inferPlanTag(text: string) {
  const normalized = text.toLowerCase();

  if (/酒店|住宿|民宿|入住|退房/.test(normalized)) {
    return '住宿';
  }

  if (/机场|航班|返程|到达|车站|高铁|地铁|自驾|打车|交通|接驳/.test(normalized)) {
    return '交通';
  }

  if (/早餐|午餐|晚餐|小吃|美食|餐厅|夜市|咖啡|吃|饭|料理/.test(normalized)) {
    return '吃喝';
  }

  if (/预算|花费|价格|费用/.test(normalized)) {
    return '预算';
  }

  if (/日出|日落|高光/.test(normalized)) {
    return '高光';
  }

  return '景点';
}

// Turn the city's guides into one itinerary entry per day. When a start date is
// given, days are dated sequentially so they drop straight onto the timeline;
// otherwise they stay undated for the user to schedule.
export function buildPlanDayDrafts(
  city: CitySpace,
  guides: CityEntry[],
  startDate: string,
): PlanDayDraft[] {
  const selectedGuides = [...guides]
    .sort((first, second) => Date.parse(first.createdAt) - Date.parse(second.createdAt))
    .slice(0, 7);
  const normalizedStart = startDate ? normalizePlanDate(startDate) : '';
  const parsedSections = selectedGuides.flatMap((guide) => {
    const sections = parseGuideDaySections(guide);

    return sections.length > 0
      ? sections
      : [{ title: guide.title, content: getGuideText(guide), guide }];
  });
  const hasDayHeadings = selectedGuides.some((guide) => parseGuideDaySections(guide).length > 0);
  const rangeDayCount = normalizedStart
    ? getPlanRangeDayCount(city, normalizedStart)
    : null;
  const sections =
    !hasDayHeadings && rangeDayCount
      ? spreadGuidesAcrossRange(city, selectedGuides, rangeDayCount)
      : parsedSections;

  return sections.map((section, index) => {
    const guide = section.guide;
    const sourceLabel = guide?.sourceUrl ? `来源：${getLinkSourceName(guide.sourceUrl)}` : '来源：手写攻略';
    const focus = clipText(section.title || guide?.title || city.title, 18);
    const planText = `${focus}\n${section.content}`;

    return {
      title: `Day ${index + 1}：${focus}`,
      note: [
        `依据：${sourceLabel}`,
        section.content,
        '待确认：实际地址、营业时间、门票/预约、跨城交通、住宿位置。',
      ].join('\n'),
      tag: inferPlanTag(planText),
      date: normalizedStart ? addDays(normalizedStart, index) : undefined,
    };
  });
}

export function summarizeIdeaForGuide(entry: CityEntry) {
  const source = entry.sourceUrl ? `（来源：${getLinkSourceName(entry.sourceUrl)}）` : '';
  const summary = entry.aiSummary || entry.note;

  return `${clipText(entry.title, 18)}${source}：${clipText(summary, 54)}`;
}

export function getUsefulShareText(rawSourceText: string, sourceUrl: string) {
  return rawSourceText
    .replace(sourceUrl, '')
    .replace(/https?:\/\/[^\s，。；、)）]+/gi, '')
    .replace(/www\.[^\s，。；、)）]+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function clipText(value: string, maxLength: number) {
  const normalized = value.replace(/\s+/g, ' ').trim();

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength)}...`;
}

// The name to show for the current user across joins / ledger / member roster:
// the nickname when set, otherwise the email's local part (before '@') so the
// roster shows "alice" instead of "alice@example.com", and '我' as a last resort.
export function resolveDisplayName(nickname: string, email: string): string {
  const trimmedNickname = nickname.trim();

  if (trimmedNickname) {
    return trimmedNickname;
  }

  const trimmedEmail = email.trim();

  if (trimmedEmail) {
    const prefix = trimmedEmail.split('@')[0].trim();

    if (prefix) {
      return prefix;
    }
  }

  return '我';
}

// --- Itinerary date helpers -------------------------------------------------

const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

// Parse a loosely typed date string (2026-06-22, 2026/6/22, 20260622) into a
// canonical YYYY-MM-DD, or '' when it is not a real calendar date.
export function normalizePlanDate(rawValue: string) {
  const raw = rawValue.trim();

  if (!raw) {
    return '';
  }

  const dashed = raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  const compact = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
  const parts = dashed ?? compact;

  if (!parts) {
    return '';
  }

  const [, year, month, day] = parts;
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  const probe = new Date(y, m - 1, d);

  // Reject impossible dates like 2026-02-31, which Date would silently roll over.
  if (probe.getFullYear() !== y || probe.getMonth() !== m - 1 || probe.getDate() !== d) {
    return '';
  }

  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

function parsePlanDate(date: string) {
  const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (!match) {
    return null;
  }

  const [, year, month, day] = match;

  return new Date(Number(year), Number(month) - 1, Number(day));
}

export function formatPlanDateLabel(date: string) {
  const parsed = parsePlanDate(date);

  if (!parsed) {
    return date;
  }

  return `${parsed.getMonth() + 1}月${parsed.getDate()}日 ${WEEKDAY_LABELS[parsed.getDay()]}`;
}

const toDayNumber = (date: Date) => Math.round(date.getTime() / 86400000);

// Local-timezone date-only string (YYYY-MM-DD). Using Date#toISOString here would
// convert to UTC and can land on the wrong calendar day for +8 users late at
// night, throwing the trip countdown / "day N" off by one.
export function getLocalDateIso(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

// Human trip status from the city's real dates: countdown before, day-of-trip
// during, finished after. Returns null when no usable start date is set.
export function getTripStatus(city: CitySpace, todayIso: string): string | null {
  const start = city.startDate ? parsePlanDate(normalizePlanDate(city.startDate)) : null;
  const today = parsePlanDate(todayIso.slice(0, 10));

  if (!start || !today) {
    return null;
  }

  const end = city.endDate ? parsePlanDate(normalizePlanDate(city.endDate)) ?? start : start;
  const startDay = toDayNumber(start);
  const endDay = toDayNumber(end);
  const todayDay = toDayNumber(today);

  if (todayDay < startDay) {
    const days = startDay - todayDay;
    return days === 1 ? '明天出发' : `距出发 ${days} 天`;
  }

  if (todayDay <= endDay) {
    return `旅行中 · 第 ${todayDay - startDay + 1} 天`;
  }

  return '旅行已结束';
}

// Trip length in days from the city's real dates (inclusive). Null when the
// start date is missing or unparseable; falls back to a single day when only a
// start date is set.
export function getCityTripDays(city: CitySpace): number | null {
  const start = city.startDate ? parsePlanDate(normalizePlanDate(city.startDate)) : null;

  if (!start) {
    return null;
  }

  const end = city.endDate ? parsePlanDate(normalizePlanDate(city.endDate)) ?? start : start;
  const days = toDayNumber(end) - toDayNumber(start) + 1;

  return days > 0 ? days : 1;
}

// A short, human date-range label for AI prompts. Prefers the real start/end
// dates, otherwise the free-text dateRange the user typed.
export function getCityDateRangeLabel(city: CitySpace): string {
  const start = city.startDate ? normalizePlanDate(city.startDate) : '';
  const end = city.endDate ? normalizePlanDate(city.endDate) : '';

  if (start && end) {
    return `${start} 到 ${end}`;
  }

  if (start) {
    return `${start} 出发`;
  }

  return city.dateRange || '未定';
}

// Add a number of days to a canonical YYYY-MM-DD date, returning the same format.
export function addDays(date: string, days: number) {
  const parsed = parsePlanDate(date);

  if (!parsed) {
    return '';
  }

  parsed.setDate(parsed.getDate() + days);

  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

export type PlanDayGroup = {
  key: string;
  date: string | null;
  dateLabel: string;
  dayLabel: string;
  entries: CityEntry[];
};

// Group itinerary entries into ordered day buckets: dated entries first in
// chronological order (labelled Day 1, Day 2, ... from the earliest scheduled
// day), then any not-yet-scheduled entries in a trailing bucket.
export function groupPlanEntriesByDate(entries: CityEntry[]): PlanDayGroup[] {
  const dated = new Map<string, CityEntry[]>();
  const undated: CityEntry[] = [];

  for (const entry of entries) {
    const date = entry.date ? normalizePlanDate(entry.date) : '';

    if (date) {
      const bucket = dated.get(date) ?? [];
      bucket.push(entry);
      dated.set(date, bucket);
    } else {
      undated.push(entry);
    }
  }

  const groups: PlanDayGroup[] = Array.from(dated.keys())
    .sort()
    .map((date, index) => ({
      key: date,
      date,
      dateLabel: formatPlanDateLabel(date),
      dayLabel: `Day ${index + 1}`,
      entries: dated.get(date) ?? [],
    }));

  if (undated.length > 0) {
    groups.push({
      key: 'undated',
      date: null,
      dateLabel: '还没排到具体某天',
      dayLabel: '未排期',
      entries: undated,
    });
  }

  return groups;
}

// --- Itinerary self-check (local reflection) --------------------------------

export type ItineraryIssueKind = 'overlap' | 'overload' | 'out-of-range' | 'empty-day';

export type ItineraryIssue = {
  kind: ItineraryIssueKind;
  date?: string;
  message: string;
};

const MAX_ITEMS_PER_DAY = 8;

// A single clock time ("09:00", "9:30") as minutes-of-day, or null when it isn't
// a recognisable HH:MM. Used to flag AI day-suggestions that land inside an
// already-scheduled time range.
export function clockToMinutes(time: string): number | null {
  const match = time.trim().match(/^(\d{1,2})[:：](\d{2})$/);

  if (!match) {
    return null;
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);

  if (hours > 23 || minutes > 59) {
    return null;
  }

  return hours * 60 + minutes;
}

function minutesToLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

// Pull explicit HH:MM–HH:MM time ranges (as minutes-of-day) out of free text.
// Only real ranges count toward overlap detection — loose single times and
// "上午/下午" prose are ignored so we don't cry wolf on the generated notes.
export function extractTimeRanges(text: string): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  const pattern = /(\d{1,2})[:：](\d{2})\s*[-–—~～至到]\s*(\d{1,2})[:：](\d{2})/g;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    const startH = Number(match[1]);
    const startM = Number(match[2]);
    const endH = Number(match[3]);
    const endM = Number(match[4]);

    if (startH > 23 || endH > 23 || startM > 59 || endM > 59) {
      continue;
    }

    const start = startH * 60 + startM;
    const end = endH * 60 + endM;

    // Skip zero-length or backwards ranges (e.g. crossing midnight) — treating
    // them as overlaps would be misleading.
    if (end > start) {
      ranges.push({ start, end });
    }
  }

  return ranges;
}

// Purely local sanity checks over the itinerary (no AI): same-day time
// overlaps, over-stuffed days, dates outside the city's trip window, and empty
// gap days. Returns a flat, ordered issue list the UI can surface as an
// ignorable banner. Undated plan entries are skipped.
export function checkItinerary(city: CitySpace, planEntries: CityEntry[]): ItineraryIssue[] {
  const issues: ItineraryIssue[] = [];

  const byDate = new Map<string, CityEntry[]>();
  for (const entry of planEntries) {
    const date = entry.date ? normalizePlanDate(entry.date) : '';

    if (!date) {
      continue;
    }

    const bucket = byDate.get(date) ?? [];
    bucket.push(entry);
    byDate.set(date, bucket);
  }

  if (byDate.size === 0) {
    return issues;
  }

  const sortedDates = Array.from(byDate.keys()).sort();
  const start = city.startDate ? normalizePlanDate(city.startDate) : '';
  const end = city.endDate ? normalizePlanDate(city.endDate) || start : start;

  for (const date of sortedDates) {
    const entries = byDate.get(date) ?? [];
    const label = formatPlanDateLabel(date);

    if (entries.length > MAX_ITEMS_PER_DAY) {
      issues.push({
        kind: 'overload',
        date,
        message: `${label} 排了 ${entries.length} 项，可能太满，考虑分到别的天。`,
      });
    }

    if (start && (date < start || (end !== '' && date > end))) {
      const window = end && end !== start ? `${start} 到 ${end}` : start;
      issues.push({
        kind: 'out-of-range',
        date,
        message: `${label} 不在城市日期（${window}）内。`,
      });
    }

    const ranges = entries
      .flatMap((entry) => extractTimeRanges(`${entry.title} ${entry.note}`))
      .sort((first, second) => first.start - second.start);

    for (let index = 1; index < ranges.length; index += 1) {
      if (ranges[index].start < ranges[index - 1].end) {
        issues.push({
          kind: 'overlap',
          date,
          message: `${label} 有时间重叠：${minutesToLabel(ranges[index - 1].start)}-${minutesToLabel(
            ranges[index - 1].end,
          )} 与 ${minutesToLabel(ranges[index].start)}-${minutesToLabel(ranges[index].end)}。`,
        });
        break;
      }
    }
  }

  // Empty gap days across the itinerary span (bounded by the city window when it
  // reaches wider than the scheduled days). Capped so a stray far-off date can't
  // spin the loop.
  const firstScheduled = sortedDates[0];
  const lastScheduled = sortedDates[sortedDates.length - 1];
  const spanStart = start && start < firstScheduled ? start : firstScheduled;
  const spanEnd = end && end > lastScheduled ? end : lastScheduled;

  const emptyDays: string[] = [];
  let cursor = spanStart;
  let guard = 0;
  while (cursor && cursor <= spanEnd && guard < 90) {
    if (!byDate.has(cursor)) {
      emptyDays.push(cursor);
    }
    cursor = addDays(cursor, 1);
    guard += 1;
  }

  if (emptyDays.length > 0) {
    const shown = emptyDays.slice(0, 3).map(formatPlanDateLabel).join('、');
    issues.push({
      kind: 'empty-day',
      message: `有 ${emptyDays.length} 个空档天还没安排：${shown}${emptyDays.length > 3 ? ' 等' : ''}。`,
    });
  }

  return issues;
}

// --- Budget helpers ---------------------------------------------------------

// Parse a loosely typed amount ("￥1,200", "1200.5 元", "300") into a
// non-negative number of CNY, or null when it is not a usable number.
export function normalizeAmountInput(rawValue: string) {
  const cleaned = rawValue.replace(/[^\d.]/g, '');

  if (!cleaned) {
    return null;
  }

  const amount = Number(cleaned);

  if (!Number.isFinite(amount) || amount < 0) {
    return null;
  }

  // Keep at most two decimal places so the stored value matches what is shown.
  return Math.round(amount * 100) / 100;
}

export function formatAmount(amount: number) {
  const rounded = Math.round(amount * 100) / 100;
  const text = Number.isInteger(rounded)
    ? rounded.toLocaleString('zh-CN')
    : rounded.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return `¥${text}`;
}

// Each person's AA position: what they paid, their equal share of the total,
// and the balance (paid - share). Positive balance = owed money back.
export type BudgetPerson = { name: string; paid: number; share: number; balance: number };
export type BudgetTransfer = { from: string; to: string; amount: number };

export type CityBudgetSummary = {
  total: number;
  count: number;
  perPerson: number | null;
  byCategory: Array<{ category: string; amount: number }>;
  people: BudgetPerson[];
  transfers: BudgetTransfer[];
};

// Money is handled in integer cents throughout the settle-up so repeated
// splitting never accumulates floating-point drift (0.1 + 0.2 !== 0.3); we
// only divide back to yuan for display. See Spliit/SplitPro for the pattern.
const toCents = (amount: number) => Math.round(amount * 100);
const fromCents = (cents: number) => cents / 100;

type CentBalance = { name: string; balance: number };

// Greedy minimal-transfer settlement over integer-cent balances: repeatedly
// send the largest debt to the largest credit until everyone is square. Because
// balances are exact cents that sum to zero, this needs no epsilon fuzzing and
// terminates cleanly. Name is the deterministic tie-break so every device
// produces the identical transfer list.
function settleBalancesCents(balances: CentBalance[]): BudgetTransfer[] {
  const creditors = balances
    .filter((person) => person.balance > 0)
    .map((person) => ({ name: person.name, amount: person.balance }))
    .sort((first, second) => second.amount - first.amount || first.name.localeCompare(second.name));
  const debtors = balances
    .filter((person) => person.balance < 0)
    .map((person) => ({ name: person.name, amount: -person.balance }))
    .sort((first, second) => second.amount - first.amount || first.name.localeCompare(second.name));

  const transfers: BudgetTransfer[] = [];
  let debtorIndex = 0;
  let creditorIndex = 0;

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const amount = Math.min(debtor.amount, creditor.amount);

    if (amount > 0) {
      transfers.push({ from: debtor.name, to: creditor.name, amount: fromCents(amount) });
    }

    debtor.amount -= amount;
    creditor.amount -= amount;

    if (debtor.amount === 0) {
      debtorIndex += 1;
    }

    if (creditor.amount === 0) {
      creditorIndex += 1;
    }
  }

  return transfers;
}

// Split totalCents equally among the given names. Everyone owes
// floor(total / n) cents, and the leftover cents (total mod n) are handed out
// one each in a stable order (most-paid first, then by name) so the shares
// always sum back to the exact total identically on every device.
export function splitSharesCents(totalCents: number, orderedNames: string[]): Map<string, number> {
  const shares = new Map<string, number>();
  const count = orderedNames.length;

  if (count === 0) {
    return shares;
  }

  const baseShare = Math.floor(totalCents / count);
  let remainder = totalCents - baseShare * count;

  for (const name of orderedNames) {
    const extra = remainder > 0 ? 1 : 0;
    shares.set(name, baseShare + extra);
    remainder -= extra;
  }

  return shares;
}

export function sortExpenses(expenses: Expense[]) {
  return [...expenses].sort(
    (first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt),
  );
}

// Sum the city's ledger, break it down by category, and compute an AA settle-up:
// how much each person paid, their balance against an equal share, and who
// should transfer what to square up.
export function summarizeCityBudget(expenses: Expense[], members: string[]): CityBudgetSummary {
  const categoryTotals = new Map<string, number>();
  const paidByName = new Map<string, number>();
  const participantNames = new Set<string>();
  let totalCents = 0;

  for (const expense of expenses) {
    const cents = toCents(expense.amount);
    totalCents += cents;
    categoryTotals.set(expense.category, (categoryTotals.get(expense.category) ?? 0) + cents);
    const payer = expense.payer || '我';
    paidByName.set(payer, (paidByName.get(payer) ?? 0) + cents);
    const selected = normalizeParticipants(expense.participants, members);

    for (const participant of selected.length > 0 ? selected : [payer]) {
      participantNames.add(participant);
    }
  }

  const byCategory = Array.from(categoryTotals.entries())
    .map(([category, cents]) => ({ category, amount: fromCents(cents) }))
    .sort((first, second) => second.amount - first.amount);

  const names = Array.from(new Set([...members, ...paidByName.keys(), ...participantNames]));
  const peopleCount = names.length;
  const shareByName = new Map(names.map((name) => [name, 0]));

  // Split every row independently, so a dinner for two does not charge other
  // trip members. Legacy rows with no participants still mean "all members".
  for (const expense of expenses) {
    const payer = expense.payer || '我';
    const selected = normalizeParticipants(expense.participants, members);
    const orderedNames = (selected.length > 0 ? selected : [payer]).sort((first, second) => {
      const paidFirst = paidByName.get(first) ?? 0;
      const paidSecond = paidByName.get(second) ?? 0;
      return paidSecond - paidFirst || first.localeCompare(second);
    });
    const shares = splitSharesCents(toCents(expense.amount), orderedNames);

    for (const [name, cents] of shares) {
      shareByName.set(name, (shareByName.get(name) ?? 0) + cents);
    }
  }

  const people: BudgetPerson[] = [];
  const centBalances: CentBalance[] = [];
  for (const name of names) {
    const paidCents = paidByName.get(name) ?? 0;
    const shareCents = shareByName.get(name) ?? 0;
    const balanceCents = paidCents - shareCents;
    people.push({
      name,
      paid: fromCents(paidCents),
      share: fromCents(shareCents),
      balance: fromCents(balanceCents),
    });
    centBalances.push({ name, balance: balanceCents });
  }
  people.sort((first, second) => second.paid - first.paid);

  const allMembers = normalizeParticipants([], members);
  const allMemberSet = new Set(allMembers);
  const everyExpenseIncludesAllMembers = expenses.every((expense) => {
    const selected = normalizeParticipants(expense.participants, members);
    return (
      selected.length === allMembers.length &&
      selected.every((participant) => allMemberSet.has(participant))
    );
  });

  return {
    total: fromCents(totalCents),
    count: expenses.length,
    perPerson:
      peopleCount > 0 && everyExpenseIncludesAllMembers
        ? fromCents(totalCents) / peopleCount
        : null,
    byCategory,
    people,
    transfers: expenses.length > 0 ? settleBalancesCents(centBalances) : [],
  };
}

// --- City export ------------------------------------------------------------

function entryMarkdownLines(entry: CityEntry): string[] {
  const lines: string[] = [`- **${entry.title}**`];

  if (entry.note) {
    lines.push(`  ${entry.note.replace(/\n+/g, ' ').trim()}`);
  }

  if (entry.location) {
    lines.push(`  📍 ${entry.location}`);
  }

  if (entry.sourceUrl) {
    lines.push(`  🔗 ${getLinkSourceName(entry.sourceUrl)}: ${entry.sourceUrl}`);
  }

  return lines;
}

// Render the whole city — budget, every board (itinerary as a dated timeline),
// and the packing list — as Markdown for the system share sheet.
export function buildCityMarkdown({
  city,
  entries,
  packing,
  expenses,
}: {
  city: CitySpace;
  entries: CityEntry[];
  packing: PackingItem[];
  expenses: Expense[];
}) {
  const lines: string[] = [`# ${city.title}`, '', `${city.dateRange} · ${city.destination}`];

  const budget = summarizeCityBudget(expenses, city.members);
  if (budget.count > 0) {
    lines.push('', '## 账本', `- 总花费：${formatAmount(budget.total)}`);
    if (budget.perPerson !== null) {
      lines.push(`- 人均（AA）：${formatAmount(budget.perPerson)}`);
    }
    for (const item of budget.byCategory) {
      lines.push(`- ${item.category}：${formatAmount(item.amount)}`);
    }

    if (budget.transfers.length > 0) {
      lines.push('', '### 谁付了多少');
      for (const person of budget.people) {
        const sign = person.balance >= 0 ? '应收' : '应补';
        lines.push(`- ${person.name}：已付 ${formatAmount(person.paid)}（${sign} ${formatAmount(Math.abs(person.balance))}）`);
      }
      lines.push('', '### 怎么结清');
      for (const transfer of budget.transfers) {
        lines.push(`- ${transfer.from} → ${transfer.to}　${formatAmount(transfer.amount)}`);
      }
    }

    lines.push('', '### 明细');
    for (const expense of expenses) {
      const datePrefix = expense.date ? `${expense.date} ` : '';
      lines.push(
        `- ${datePrefix}${expense.title}（${expense.category}）${formatAmount(expense.amount)} · ${expense.payer} 付`,
      );
    }
  }

  for (const tab of tabs) {
    const board = entries.filter((entry) => entry.kind === tab.key);
    if (board.length === 0) {
      continue;
    }

    lines.push('', `## ${tab.label}`);

    if (tab.key === 'plan') {
      for (const group of groupPlanEntriesByDate(board)) {
        lines.push('', `### ${group.dayLabel}　${group.dateLabel}`);
        for (const entry of group.entries) {
          lines.push(...entryMarkdownLines(entry));
        }
      }
    } else {
      for (const entry of board) {
        lines.push(...entryMarkdownLines(entry));
      }
    }
  }

  if (packing.length > 0) {
    lines.push('', '## 打包清单');
    for (const item of packing) {
      lines.push(`- [${item.done ? 'x' : ' '}] ${item.label}`);
    }
  }

  lines.push('', '_由 Tripmates 导出_');

  return lines.join('\n');
}

// --- Location helpers -------------------------------------------------------

// Build a maps URL from a place that is either a "lat,lng" pair or a free-text
// name, picking a scheme that works on the given platform — importantly also in
// mainland China, where Google Maps is unavailable:
//   - iOS/macOS: Apple Maps (uses AutoNavi data in China).
//   - Android: a geo: URI, so the OS opens whatever map app is installed
//     (Gaode/Baidu/Tencent in China, Google elsewhere).
//   - web/others: Google Maps query link.
export function buildMapUrl(location: string, platform = 'android') {
  const value = location.trim();

  if (!value) {
    return '';
  }

  const coordMatch = value.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  const query = coordMatch ? `${coordMatch[1]},${coordMatch[2]}` : value;

  if (platform === 'ios' || platform === 'macos') {
    return `http://maps.apple.com/?q=${encodeURIComponent(query)}`;
  }

  if (platform === 'web' || platform === 'windows') {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }

  if (coordMatch) {
    return `geo:${coordMatch[1]},${coordMatch[2]}?q=${encodeURIComponent(query)}`;
  }

  return `geo:0,0?q=${encodeURIComponent(value)}`;
}

// --- Packing helpers --------------------------------------------------------

export function getPackingProgress(items: PackingItem[]) {
  const total = items.length;
  const done = items.filter((item) => item.done).length;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;

  return { done, total, percent };
}

// Unchecked items first (still to pack), then checked, each newest-first so a
// freshly added item shows at the top of its group.
export function sortPackingItems(items: PackingItem[]) {
  return [...items].sort((first, second) => {
    if (first.done !== second.done) {
      return first.done ? 1 : -1;
    }

    return Date.parse(second.createdAt) - Date.parse(first.createdAt);
  });
}
