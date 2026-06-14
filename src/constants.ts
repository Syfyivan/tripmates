import { EntryKind, CityEntry } from './types';

export const tabs: Array<{ key: EntryKind; label: string }> = [
  { key: 'idea', label: '灵感' },
  { key: 'guide', label: '攻略' },
  { key: 'plan', label: '行程' },
  { key: 'memory', label: '回忆' },
];

export const tags = ['吃喝', '景点', '住宿', '交通', '预算', '高光'];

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

export const appCapabilityVersion = '版本 1.0.10 · 功能 2026-06-14.3';
export const updateSuccessSignal = '同步会双向合并、列表上方有搜索框，就是新版本。';

export type UpdateStatus = 'idle' | 'unsupported' | 'checking' | 'downloading' | 'ready' | 'restarting' | 'error';
export type CodexExportState = { token: string; expiresAt: string };
