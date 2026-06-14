import { EntryKind, CityEntry, CitySpace } from '../types';
import { tabs, kindLabels } from '../constants';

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

export function buildPlanDraftFromGuides(city: CitySpace, guides: CityEntry[], ideas: CityEntry[]) {
  const selectedGuides = [...guides]
    .sort((first, second) => Date.parse(first.createdAt) - Date.parse(second.createdAt))
    .slice(0, 10);
  const dayCount = Math.min(7, Math.max(1, selectedGuides.length));
  const inspirationAuthors = Array.from(new Set(ideas.map((entry) => entry.author))).slice(0, 4);
  const lines = [
    `目标：根据 ${city.title} 的 ${selectedGuides.length} 条攻略生成 ${dayCount} 天行程草稿。`,
    `攻略范围：${city.destination}`,
    inspirationAuthors.length
      ? `已参考灵感作者：${inspirationAuthors.join('、')}`
      : '已参考灵感作者：暂无同步灵感',
    '生成原则：每天地点尽量顺路，上午安排核心点，下午安排体验/移动，晚上留给吃饭和休息。',
    '',
  ];

  for (let index = 0; index < dayCount; index += 1) {
    const guide = selectedGuides[index];
    const backupGuide = selectedGuides[(index + 1) % selectedGuides.length] ?? guide;
    const sourceLabel = guide.sourceUrl ? `来源：${getLinkSourceName(guide.sourceUrl)}` : '来源：手写攻略';
    const guideSummary = guide.aiSummary || guide.note;

    lines.push(
      `Day ${index + 1}：${clipText(guide.title, 22)}`,
      `依据：${sourceLabel}`,
      `上午：按「${clipText(guide.title, 18)}」里的核心地点安排，先核对开放时间和预约。`,
      `下午：继续处理 ${clipText(guideSummary, 46)}，并把交通耗时留足。`,
      `晚上：围绕 ${clipText(backupGuide.title, 18)} 附近吃饭、散步或休息。`,
      '待确认：实际地址、营业时间、门票/预约、跨城交通、住宿位置。',
      '',
    );
  }

  lines.push('下一步：接入飞书正文读取后，可以把文档里的具体时间、地址和交通直接填进每天安排。');

  return lines.join('\n');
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

