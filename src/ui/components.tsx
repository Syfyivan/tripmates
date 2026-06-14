import { ActivityIndicator, Modal, Pressable, Text, View } from 'react-native';

import { CityEntry } from '../types';
import type { UpdateStatus } from '../constants';
import { kindLabels, appCapabilityVersion, updateSuccessSignal } from '../constants';
import { clipText } from '../lib/helpers';
import { getUpdateRuntimeLabel } from '../lib/updates';
import { styles } from './styles';

export function UpdatePanel({
  status,
  message,
  onCheck,
  onRestart,
}: {
  status: UpdateStatus;
  message: string;
  onCheck: () => void;
  onRestart: () => void;
}) {
  const isBusy = status === 'checking' || status === 'downloading' || status === 'restarting';
  const isReady = status === 'ready';
  const isUnsupported = status === 'unsupported';
  const buttonLabel = isReady ? '重启更新' : isBusy ? '处理中' : '检查更新';

  return (
    <View style={styles.updatePanel}>
      <View style={styles.updateCopy}>
        <View style={styles.updateHeaderRow}>
          <Text style={styles.sectionLabel}>应用更新</Text>
          {isBusy ? <ActivityIndicator color="#152033" /> : null}
        </View>
        <Text style={styles.updateMessage}>{message}</Text>
        <Text style={styles.updateMeta}>{getUpdateRuntimeLabel()}</Text>
        <Text style={styles.updateMeta}>{appCapabilityVersion}</Text>
        <View style={styles.updateHelpBox}>
          <Text style={styles.updateHelpText}>{updateSuccessSignal}</Text>
          <Text style={styles.updateHelpText}>
            如果还显示“添加到灵感”，点检查更新；下载后必须点“重启更新”。
          </Text>
          <Text style={styles.updateHelpText}>
            仍无变化时，安装最新 Android preview APK。
          </Text>
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        disabled={isBusy || isUnsupported}
        onPress={isReady ? onRestart : onCheck}
        style={({ pressed }) => [
          styles.updateButton,
          isReady && styles.updateButtonReady,
          pressed && styles.secondaryButtonPressed,
          (isBusy || isUnsupported) && styles.buttonDisabled,
        ]}
      >
        <Text style={[styles.updateButtonText, isReady && styles.updateButtonReadyText]}>
          {buttonLabel}
        </Text>
      </Pressable>
    </View>
  );
}

export function DeleteConfirmModal({
  entry,
  onCancel,
  onConfirm,
}: {
  entry: CityEntry | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const kindLabel = entry ? kindLabels[entry.kind] : '记录';
  const syncScope =
    entry?.remoteId && entry.syncStatus === 'synced'
      ? '这条记录已同步，确认后会先尝试删除共享空间里的记录。'
      : '确认后会从当前城市里删除。';

  return (
    <Modal
      animationType="fade"
      onRequestClose={onCancel}
      transparent
      visible={Boolean(entry)}
    >
      <View style={styles.modalBackdrop}>
        <View style={styles.confirmDialog}>
          <Text style={styles.confirmTitle}>删除{kindLabel}？</Text>
          <Text style={styles.confirmText}>
            确定删除「{entry ? clipText(entry.title, 22) : ''}」吗？删除后不能在 app 内恢复。
          </Text>
          <Text style={styles.confirmHint}>{syncScope}</Text>
          <View style={styles.confirmActions}>
            <Pressable
              accessibilityRole="button"
              onPress={onCancel}
              style={({ pressed }) => [
                styles.cancelDeleteButton,
                pressed && styles.secondaryButtonPressed,
              ]}
            >
              <Text style={styles.cancelDeleteText}>取消</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onConfirm}
              style={({ pressed }) => [
                styles.confirmDeleteButton,
                pressed && styles.confirmDeleteButtonPressed,
              ]}
            >
              <Text style={styles.confirmDeleteText}>删除</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function GuideGeneratorPanel({
  ideaCount,
  onGenerate,
}: {
  ideaCount: number;
  onGenerate: () => void;
}) {
  const hasIdeas = ideaCount > 0;

  return (
    <View style={styles.generatorPanel}>
      <View style={styles.generatorCopy}>
        <Text style={styles.sectionLabel}>攻略生成</Text>
        <Text style={styles.generatorText}>
          {hasIdeas
            ? `已有 ${ideaCount} 条灵感，可以先排成每日攻略草稿。`
            : '先在灵感里放链接或想法，再回来生成攻略草稿。'}
        </Text>
        <Text style={styles.generatorWarning}>
          仅建议主整理人使用：灵感未核对前，朋友不要随手生成攻略。
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        disabled={!hasIdeas}
        onPress={onGenerate}
        style={({ pressed }) => [
          styles.generatorButton,
          pressed && styles.primaryButtonPressed,
          !hasIdeas && styles.buttonDisabled,
        ]}
      >
        <Text style={styles.primaryButtonText}>一键生成攻略</Text>
      </Pressable>
    </View>
  );
}

export function ItineraryGeneratorPanel({
  guideCount,
  docCount,
  onGenerate,
}: {
  guideCount: number;
  docCount: number;
  onGenerate: () => void;
}) {
  const hasGuides = guideCount > 0;

  return (
    <View style={styles.generatorPanel}>
      <View style={styles.generatorCopy}>
        <Text style={styles.sectionLabel}>行程生成</Text>
        <Text style={styles.generatorText}>
          {hasGuides
            ? `已有 ${guideCount} 条攻略，其中 ${docCount} 条关联了文档，可以生成行程草稿。`
            : '先在攻略里上传飞书文档或添加攻略草稿，再生成行程。'}
        </Text>
        <Text style={styles.generatorWarning}>
          仅建议主整理人使用：攻略和日期未确认前，朋友不要随手生成行程。
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        disabled={!hasGuides}
        onPress={onGenerate}
        style={({ pressed }) => [
          styles.generatorButton,
          pressed && styles.primaryButtonPressed,
          !hasGuides && styles.buttonDisabled,
        ]}
      >
        <Text style={styles.primaryButtonText}>按攻略生成行程</Text>
      </Pressable>
    </View>
  );
}

export function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'mint' | 'sky' | 'amber' | 'rose';
}) {
  return (
    <View style={[styles.statCard, styles[`stat${tone}`]]}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.miniStat}>
      <Text style={styles.miniStatValue}>{value}</Text>
      <Text style={styles.miniStatLabel}>{label}</Text>
    </View>
  );
}

export function UsageGuide() {
  return (
    <View style={styles.guidePanel}>
      <Text style={styles.sectionLabel}>使用说明</Text>
      <Text style={styles.guideText}>1. 首页先建城市卡片，比如新疆、广西。</Text>
      <Text style={styles.guideText}>2. 点进城市后，把内容分到灵感、攻略、行程、回忆。</Text>
      <Text style={styles.guideText}>3. 灵感页只收集小红书或抖音链接，保存后可以让 Codex 读取内容再整理。</Text>
      <Text style={styles.guideText}>4. 图文或长文更容易整理地点、路线、价格和注意事项；短视频最好补一句重点。</Text>
      <Text style={styles.guideText}>5. 灵感和攻略卡片底部可以删除；已同步内容需要登录后删除。</Text>
      <Text style={styles.guideText}>6. 攻略和行程生成建议只由主整理人操作，朋友先负责收集和补充。</Text>
      <Text style={styles.guideText}>7. 如果仍看到“添加到灵感”，说明还在旧版本；回到顶部检查更新或安装新版 APK。</Text>
      <Text style={styles.guideText}>8. 登录后可以同步当前城市，再用邀请码邀请朋友加入。</Text>
    </View>
  );
}

