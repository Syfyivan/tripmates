import { AiConfig, JSON_PREFILL, JSON_STOP, chatCompletion, extractJson } from './ai';

// Feature-level prompts + parsing for the local LLM. Tuned against qwen3:4b via
// Ollama: strict "JSON only" system prompts + an assistant prefill that skips
// the model's reasoning phase, keeping calls in the ~3-9s range.

export type ParsedExpense = {
  amount: number | null;
  date: string | null;
  payer: string | null;
  participants: string[] | null;
  category: string | null;
  note: string;
};

export type ExpenseParseContext = {
  todayIso: string;
  members: string[];
  categories: string[];
};

export type PackingContext = {
  destination: string;
  dateRangeLabel: string;
  days: number | null;
  memberCount: number;
  // Optional Open-Meteo summary; included in the prompt when weather resolved.
  weatherSummary?: string;
};

export type PackingSuggestion = {
  category: string;
  items: string[];
};

export type DayActivitySuggestion = {
  time: string;
  title: string;
  note: string;
};

export type DaySuggestContext = {
  cityName: string;
  dateIso: string;
  // Optional weekday / label (e.g. "周六") shown to the model for context.
  weekdayLabel?: string;
  // Optional Open-Meteo one-liner, included when the forecast resolved.
  weatherSummary?: string;
  // Titles of the city's guide entries — the pool of ideas to draw activities from.
  guideTitles: string[];
  // Already-scheduled itinerary items for this day (title + note), so the model
  // fills gaps and avoids clashing with what is already planned.
  scheduledItems: Array<{ title: string; note: string }>;
};

const PACKING_CATEGORIES = ['证件财务', '衣物', '洗漱护理', '电子设备', '药品', '其他'];

function coerceString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  return null;
}

function coerceStringArray(value: unknown): string[] | null {
  if (Array.isArray(value)) {
    const list = value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim());
    return list.length > 0 ? list : null;
  }

  // The model sometimes returns a delimited string instead of an array.
  if (typeof value === 'string') {
    const list = value
      .split(/[,，、;；/\s]+/)
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    return list.length > 0 ? list : null;
  }

  return null;
}

function coerceNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string') {
    const match = value.replace(/[,，]/g, '').match(/-?\d+(?:\.\d+)?/);

    if (match) {
      const parsed = Number(match[0]);
      return Number.isFinite(parsed) ? parsed : null;
    }
  }

  return null;
}

function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export async function parseExpenseFromText(
  config: AiConfig,
  text: string,
  context: ExpenseParseContext,
): Promise<ParsedExpense | null> {
  const members = context.members.length > 0 ? context.members.join('、') : '我';
  const system =
    '你是旅行记账解析助手。只输出一个 JSON 对象，不要解释、不要 markdown 代码块。\n' +
    `今天是 ${context.todayIso}。同行成员：${members}。费用分类只能从这些里选：${context.categories.join('、')}。\n` +
    '根据用户口语描述，解析这次花费，输出字段：\n' +
    '- amount：金额数字（取总金额；若给了单价×数量要算出总额）\n' +
    '- date：YYYY-MM-DD，"昨天/前天/昨晚/今天"等按今天推算，说不清用 null\n' +
    '- payer：付款人，取成员名之一，说不清用 null\n' +
    '- participants：参与均摊的成员名字符串数组，"三个人/大家/我们"结合成员名单推断，说不清用 null\n' +
    '- category：上面分类枚举之一，说不清用 null\n' +
    '- note：简短备注（原话概括）';

  const raw = await chatCompletion(
    config,
    [
      { role: 'system', content: system },
      { role: 'user', content: text.trim() },
    ],
    { assistantPrefill: JSON_PREFILL, stop: JSON_STOP, maxTokens: 400, timeoutMs: 20000 },
  );

  const parsed = extractJson<Record<string, unknown>>(raw);

  if (!parsed) {
    return null;
  }

  const category = coerceString(parsed.category);

  return {
    amount: coerceNumber(parsed.amount),
    date: (() => {
      const value = coerceString(parsed.date);
      return value && isIsoDate(value) ? value : null;
    })(),
    payer: coerceString(parsed.payer),
    participants: coerceStringArray(parsed.participants),
    category: category && context.categories.includes(category) ? category : null,
    note: coerceString(parsed.note) ?? '',
  };
}

export async function suggestDayActivities(
  config: AiConfig,
  context: DaySuggestContext,
): Promise<DayActivitySuggestion[]> {
  const guides =
    context.guideTitles.length > 0
      ? context.guideTitles.slice(0, 12).join('、')
      : '（暂无攻略条目）';
  const scheduled =
    context.scheduledItems.length > 0
      ? context.scheduledItems
          .map((item) => `${item.title}${item.note ? `（${item.note}）` : ''}`)
          .join('；')
      : '（这一天还没排任何行程）';
  const weekday = context.weekdayLabel ? `（${context.weekdayLabel}）` : '';
  const weather = context.weatherSummary ? `\n天气参考：${context.weatherSummary}` : '';

  const system =
    '你是本地向导，帮旅行者安排某一天的行程。只输出一个 JSON 对象，不要解释、不要 markdown 代码块。\n' +
    'JSON 形如 {"activities":[{"time":"09:00","title":"活动名","note":"一句话说明"}]}。\n' +
    '要求：\n' +
    '- activities 数组 3 到 6 条，按时间从早到晚排序\n' +
    '- time 用 24 小时制 HH:MM（如 09:00、14:30）\n' +
    '- title 简短（4-12 字），note 一句话（不超过 30 字）\n' +
    '- 优先安排在同一片区域、就近串联，减少往返奔波\n' +
    '- 必须避开“已排行程”里已经占用的时间段，围绕它们补空档，不要与它们时间冲突\n' +
    '- 尽量参考“可选攻略点”，但可以补充合理的吃饭、休息、通勤安排';

  const user =
    `城市：${context.cityName || '未知'}\n日期：${context.dateIso}${weekday}\n` +
    `可选攻略点：${guides}\n已排行程：${scheduled}${weather}`;

  const raw = await chatCompletion(
    config,
    [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    { assistantPrefill: JSON_PREFILL, stop: JSON_STOP, maxTokens: 700, timeoutMs: 20000 },
  );

  const parsed = extractJson<Record<string, unknown>>(raw);

  if (!parsed) {
    return [];
  }

  const list = Array.isArray(parsed.activities) ? parsed.activities : [];
  const suggestions: DayActivitySuggestion[] = [];

  for (const item of list) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }

    const record = item as Record<string, unknown>;
    const title = coerceString(record.title);

    if (!title) {
      continue;
    }

    suggestions.push({
      time: normalizeTime(coerceString(record.time)),
      title,
      note: coerceString(record.note) ?? '',
    });

    if (suggestions.length >= 6) {
      break;
    }
  }

  // Keep the model's time ordering deterministic even if it slips up.
  suggestions.sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));

  return suggestions;
}

// Coerce a loose model time ("9:00", "9点", "上午9:00") into HH:MM, or '' when
// it isn't a recognisable clock time (the UI then shows it without a time chip).
function normalizeTime(value: string | null): string {
  if (!value) {
    return '';
  }

  const match = value.match(/(\d{1,2})\s*[:：点]\s*(\d{2})?/);

  if (!match) {
    return '';
  }

  const hour = Number(match[1]);
  const minute = match[2] ? Number(match[2]) : 0;

  if (hour > 23 || minute > 59) {
    return '';
  }

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function timeToMinutes(time: string): number {
  const match = time.match(/^(\d{2}):(\d{2})$/);

  if (!match) {
    // Unparseable / empty times sort to the end.
    return 24 * 60 + 1;
  }

  return Number(match[1]) * 60 + Number(match[2]);
}

export async function generatePackingList(
  config: AiConfig,
  context: PackingContext,
): Promise<PackingSuggestion[]> {
  const system =
    '你是旅行打包助手。只输出一个 JSON 对象，不要解释、不要 markdown 代码块。\n' +
    `JSON 的键必须从这些固定分类里选：${PACKING_CATEGORIES.join('、')}。\n` +
    '每个键的值是该分类物品名的字符串数组，每类不超过 6 项，物品名简短（2-6 字）。\n' +
    '根据目的地气候、天数、人数给出实用清单，只保留有物品的分类。';

  const daysLabel = context.days && context.days > 0 ? `共${context.days}天` : '';
  const weatherLabel = context.weatherSummary ? `；${context.weatherSummary}` : '';
  const user =
    `目的地：${context.destination || '未知'}；日期：${context.dateRangeLabel || '未定'}${daysLabel}；成员${context.memberCount || 1}人${weatherLabel}`;

  const raw = await chatCompletion(
    config,
    [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    { assistantPrefill: JSON_PREFILL, stop: JSON_STOP, maxTokens: 700, timeoutMs: 20000 },
  );

  const parsed = extractJson<Record<string, unknown>>(raw);

  if (!parsed) {
    return [];
  }

  const suggestions: PackingSuggestion[] = [];

  for (const [category, value] of Object.entries(parsed)) {
    const items = coerceStringArray(value);

    if (category.trim() && items) {
      suggestions.push({ category: category.trim(), items });
    }
  }

  return suggestions;
}
