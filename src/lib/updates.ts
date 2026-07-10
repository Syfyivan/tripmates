import * as Updates from 'expo-updates';

import { appCapabilityVersion } from '../constants';

export function isOtaUpdateRuntimeAvailable() {
  return Updates.isEnabled && Boolean(Updates.channel) && Boolean(Updates.runtimeVersion);
}

export function getInitialUpdateMessage() {
  if (!isOtaUpdateRuntimeAvailable()) {
    return '当前是本地预览环境；安装新的 preview APK 后即可接收 OTA 更新提示。';
  }

  return '启动时会自动检查小更新';
}

export function getUpdateRuntimeLabel() {
  if (!isOtaUpdateRuntimeAvailable()) {
    return 'OTA 未启用';
  }

  return `频道 ${Updates.channel} · runtime ${Updates.runtimeVersion}`;
}

export function getAppCapabilityVersion() {
  return appCapabilityVersion(Updates.createdAt, Updates.isEmbeddedLaunch);
}
