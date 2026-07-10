import { EntryKind, CityEntry } from './types';

export const tabs: Array<{ key: EntryKind; label: string }> = [
  { key: 'idea', label: '灵感' },
  { key: 'guide', label: '攻略' },
  { key: 'plan', label: '行程' },
  { key: 'memory', label: '回忆' },
];

export const tags = ['吃喝', '景点', '住宿', '交通', '预算', '高光'];

export const expenseCategories = ['吃喝', '住宿', '交通', '门票', '购物', '其他'];

export const kindLabels: Record<EntryKind, string> = {
  idea: '灵感',
  guide: '攻略',
  plan: '行程',
  memory: '回忆',
};

export const syncLabels: Record<CityEntry['syncStatus'], string> = {
  local: '本机',
  synced: '已同步',
  error: '待重试',
};

function padDatePart(value: number): string {
  return String(value).padStart(2, '0');
}

export function appCapabilityVersion(createdAt: Date | null, isEmbeddedLaunch: boolean): string {
  if (!createdAt || isEmbeddedLaunch) {
    return '版本 1.0.0 · 内置包';
  }

  const date = [
    createdAt.getFullYear(),
    padDatePart(createdAt.getMonth() + 1),
    padDatePart(createdAt.getDate()),
  ].join('-');
  const time = `${padDatePart(createdAt.getHours())}:${padDatePart(createdAt.getMinutes())}`;

  return `版本 1.0.0 · 更新 ${date} ${time}`;
}
export const updateSuccessSignal = '首页出现「设置与帮助」、城市页可切换「内容 / 记账 / 打包」，就是新版本。';

export type UpdateStatus = 'idle' | 'unsupported' | 'checking' | 'downloading' | 'ready' | 'restarting' | 'error';
export type CodexExportState = { token: string; expiresAt: string };
