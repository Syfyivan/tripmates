import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { CityEntry, CitySpace, Expense, PackingItem } from '../types';
import type { UpdateStatus } from '../constants';
import { kindLabels, appCapabilityVersion, updateSuccessSignal, expenseCategories } from '../constants';
import { clipText, formatAmount, normalizeAmountInput } from '../lib/helpers';
import type { CityBudgetSummary, ItineraryIssue } from '../lib/helpers';
import { packingTemplates, mergePackingTemplates } from '../data/packingTemplates';
import type { AiConfig, ProbeResult } from '../services/ai';
import type { ParsedExpense, PackingSuggestion } from '../services/aiFeatures';
import type { DailyWeather } from '../services/weather';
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

function formatWeatherDay(date: string): string {
  const parts = date.split('-');

  if (parts.length !== 3) {
    return date;
  }

  return `${Number(parts[1])}/${Number(parts[2])}`;
}

export function WeatherStrip({ place, daily }: { place: string; daily: DailyWeather[] }) {
  if (daily.length === 0) {
    return null;
  }

  return (
    <View style={styles.weatherStrip}>
      <Text style={styles.weatherStripTitle}>{place} · 未来天气</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.weatherRow}
      >
        {daily.map((day) => (
          <View key={day.date} style={styles.weatherCell}>
            <Text style={styles.weatherDay}>{formatWeatherDay(day.date)}</Text>
            <Text style={styles.weatherEmoji}>{day.emoji}</Text>
            <Text style={styles.weatherTemp}>{day.max}°</Text>
            <Text style={styles.weatherTempLow}>{day.min}°</Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

export function ItineraryCheckBanner({
  issues,
  onDismiss,
}: {
  issues: ItineraryIssue[];
  onDismiss: () => void;
}) {
  if (issues.length === 0) {
    return null;
  }

  return (
    <View style={styles.itineraryBanner}>
      <View style={styles.itineraryBannerHeader}>
        <Text style={styles.itineraryBannerTitle}>行程自检 · {issues.length} 条提醒</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="忽略行程自检提醒"
          onPress={onDismiss}
          style={({ pressed }) => [styles.packingDelete, pressed && styles.secondaryButtonPressed]}
        >
          <Text style={styles.packingDeleteText}>忽略</Text>
        </Pressable>
      </View>
      {issues.map((issue, index) => (
        <Text key={`${issue.kind}-${issue.date ?? 'all'}-${index}`} style={styles.itineraryIssueText}>
          · {issue.message}
        </Text>
      ))}
    </View>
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
  defaultStartDate,
  onGenerate,
}: {
  guideCount: number;
  docCount: number;
  defaultStartDate: string;
  onGenerate: (startDate: string) => void;
}) {
  const [startDate, setStartDate] = useState(defaultStartDate);
  const hasGuides = guideCount > 0;

  return (
    <View style={styles.generatorPanel}>
      <View style={styles.generatorCopy}>
        <Text style={styles.sectionLabel}>行程生成</Text>
        <Text style={styles.generatorText}>
          {hasGuides
            ? `已有 ${guideCount} 条攻略，其中 ${docCount} 条关联了文档，可以按天生成行程。`
            : '先在攻略里上传飞书文档或添加攻略草稿，再生成行程。'}
        </Text>
        {hasGuides ? (
          <TextInput
            value={startDate}
            onChangeText={setStartDate}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="出发日期，可不填，如 2026-07-03"
            placeholderTextColor="#8a94a6"
            style={[styles.input, styles.generatorDateInput]}
          />
        ) : null}
        <Text style={styles.generatorWarning}>
          仅建议主整理人使用：攻略和日期未确认前，朋友不要随手生成行程。
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        disabled={!hasGuides}
        onPress={() => onGenerate(startDate)}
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

type ExpenseInput = {
  title: string;
  amount: number;
  payer: string;
  category: string;
  date: string;
};

export function ExpensePanel({
  expenses,
  summary,
  members,
  onAdd,
  onUpdate,
  onDelete,
  aiEnabled = false,
  onAiParse,
}: {
  expenses: Expense[];
  summary: CityBudgetSummary;
  members: string[];
  onAdd: (input: ExpenseInput) => void;
  onUpdate: (id: string, input: ExpenseInput) => void;
  onDelete: (id: string) => void;
  aiEnabled?: boolean;
  onAiParse?: (text: string) => Promise<ParsedExpense | null>;
}) {
  const defaultPayer = members.includes('我') ? '我' : members[0] ?? '我';
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [payer, setPayer] = useState(defaultPayer);
  const [category, setCategory] = useState(expenseCategories[0]);
  const [date, setDate] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [settleMode, setSettleMode] = useState<'transfers' | 'detail'>('transfers');
  const [aiText, setAiText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiHint, setAiHint] = useState<string | null>(null);

  async function runAiParse() {
    const text = aiText.trim();

    if (!text || !onAiParse || aiBusy) {
      return;
    }

    setAiBusy(true);
    setAiError(null);
    setAiHint(null);

    try {
      const parsed = await onAiParse(text);

      if (!parsed || parsed.amount === null || parsed.amount <= 0) {
        setAiError('没认出金额，换个说法或直接手动填。');
        return;
      }

      setEditingId(null);
      setAmount(String(parsed.amount));
      setTitle(parsed.note.trim() || (parsed.category ?? ''));

      if (parsed.payer && members.includes(parsed.payer)) {
        setPayer(parsed.payer);
      }

      if (parsed.category && expenseCategories.includes(parsed.category)) {
        setCategory(parsed.category);
      }

      if (parsed.date) {
        setDate(parsed.date);
      }

      setAiText('');
      const who = parsed.participants && parsed.participants.length > 0 ? `，参与：${parsed.participants.join('、')}` : '';
      setAiHint(`已填好草稿${who}。核对后点「记一笔」保存。`);
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'AI 解析失败');
    } finally {
      setAiBusy(false);
    }
  }

  const parsedAmount = normalizeAmountInput(amount);
  const canSave = parsedAmount !== null && parsedAmount > 0;

  function resetForm() {
    setTitle('');
    setAmount('');
    setPayer(defaultPayer);
    setCategory(expenseCategories[0]);
    setDate('');
    setEditingId(null);
  }

  function startEdit(expense: Expense) {
    setEditingId(expense.id);
    setTitle(expense.title);
    setAmount(String(expense.amount));
    setPayer(expense.payer);
    setCategory(expense.category);
    setDate(expense.date ?? '');
  }

  function submit() {
    if (parsedAmount === null || parsedAmount <= 0) {
      return;
    }

    const input: ExpenseInput = {
      title: title.trim() || category,
      amount: parsedAmount,
      payer: payer.trim() || members[0] || '我',
      category,
      date: date.trim(),
    };

    if (editingId) {
      onUpdate(editingId, input);
    } else {
      onAdd(input);
    }

    resetForm();
  }

  return (
    <View style={styles.budgetPanel}>
      <View style={styles.budgetHeader}>
        <Text style={styles.sectionLabel}>账本 · 花费 / AA</Text>
        <Text style={styles.budgetCount}>{summary.count} 笔</Text>
      </View>

      {summary.count > 0 ? (
        <>
          <View style={styles.budgetTotals}>
            <View>
              <Text style={styles.budgetTotalValue}>{formatAmount(summary.total)}</Text>
              <Text style={styles.budgetTotalLabel}>总花费</Text>
            </View>
            {summary.perPerson !== null ? (
              <View style={styles.budgetPerPerson}>
                <Text style={styles.budgetTotalValue}>{formatAmount(summary.perPerson)}</Text>
                <Text style={styles.budgetTotalLabel}>人均（AA）</Text>
              </View>
            ) : null}
          </View>
          {summary.byCategory.length > 0 ? (
            <View style={styles.budgetTagRow}>
              {summary.byCategory.map((item) => (
                <View key={item.category} style={styles.budgetTagChip}>
                  <Text style={styles.budgetTagText}>{item.category}</Text>
                  <Text style={styles.budgetTagAmount}>{formatAmount(item.amount)}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {summary.transfers.length > 0 ? (
            <View style={styles.settleSection}>
              <Text style={styles.settleLabel}>谁付了多少</Text>
              {summary.people.map((person) => (
                <View key={person.name} style={styles.settleRow}>
                  <Text style={styles.settleName} numberOfLines={1}>
                    {person.name}
                  </Text>
                  <Text style={styles.settlePaid}>已付 {formatAmount(person.paid)}</Text>
                  <Text
                    style={[
                      styles.settleBalance,
                      person.balance < 0 ? styles.settleBalanceNeg : styles.settleBalancePos,
                    ]}
                  >
                    {person.balance >= 0 ? '应收 ' : '应补 '}
                    {formatAmount(Math.abs(person.balance))}
                  </Text>
                </View>
              ))}
              <View style={styles.settleToggleRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: settleMode === 'transfers' }}
                  onPress={() => setSettleMode('transfers')}
                  style={[styles.tagChip, settleMode === 'transfers' && styles.tagChipActive]}
                >
                  <Text style={[styles.tagText, settleMode === 'transfers' && styles.tagTextActive]}>
                    最少转账 · {summary.transfers.length} 笔
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: settleMode === 'detail' }}
                  onPress={() => setSettleMode('detail')}
                  style={[styles.tagChip, settleMode === 'detail' && styles.tagChipActive]}
                >
                  <Text style={[styles.tagText, settleMode === 'detail' && styles.tagTextActive]}>
                    均摊明细
                  </Text>
                </Pressable>
              </View>
              {settleMode === 'transfers' ? (
                <>
                  <Text style={styles.settleLabel}>怎么结清（转账最少）</Text>
                  {summary.transfers.map((transfer, index) => (
                    <Text
                      key={`${transfer.from}-${transfer.to}-${index}`}
                      style={styles.settleTransfer}
                    >
                      {transfer.from} → {transfer.to}　{formatAmount(transfer.amount)}
                    </Text>
                  ))}
                </>
              ) : (
                <>
                  <Text style={styles.settleLabel}>均摊明细（每人应摊 / 已付 / 差额）</Text>
                  {summary.people.map((person) => (
                    <View key={`detail-${person.name}`} style={styles.settleRow}>
                      <Text style={styles.settleName} numberOfLines={1}>
                        {person.name}
                      </Text>
                      <Text style={styles.settlePaid}>
                        应摊 {formatAmount(person.share)} · 已付 {formatAmount(person.paid)}
                      </Text>
                      <Text
                        style={[
                          styles.settleBalance,
                          person.balance < 0 ? styles.settleBalanceNeg : styles.settleBalancePos,
                        ]}
                      >
                        {person.balance >= 0 ? '+' : '-'}
                        {formatAmount(Math.abs(person.balance))}
                      </Text>
                    </View>
                  ))}
                </>
              )}
            </View>
          ) : null}
        </>
      ) : (
        <Text style={styles.expenseEmpty}>旅途中随手记一笔，谁付的、花了多少，最后自动算 AA。</Text>
      )}

      <View style={styles.expenseForm}>
        {aiEnabled && onAiParse ? (
          <View style={styles.aiInlineBox}>
            <View style={styles.aiInlineHeaderRow}>
              <Text style={styles.aiInlineTitle}>AI 记一笔</Text>
              {aiBusy ? <ActivityIndicator color="#2f4a75" /> : null}
            </View>
            <TextInput
              value={aiText}
              onChangeText={setAiText}
              multiline
              placeholder="用一句话说，比如「昨晚烤肉三个人 240 我付的」"
              placeholderTextColor="#8a94a6"
              style={[styles.input, styles.aiInlineInput]}
            />
            <Pressable
              accessibilityRole="button"
              disabled={aiBusy || aiText.trim().length === 0}
              onPress={runAiParse}
              style={({ pressed }) => [
                styles.aiActionButton,
                pressed && styles.aiActionButtonPressed,
                (aiBusy || aiText.trim().length === 0) && styles.buttonDisabled,
              ]}
            >
              <Text style={styles.aiActionButtonText}>{aiBusy ? '解析中…' : '让 AI 填表'}</Text>
            </Pressable>
            {aiHint ? <Text style={styles.aiResultText}>{aiHint}</Text> : null}
            {aiError ? <Text style={styles.aiErrorText}>{aiError}</Text> : null}
          </View>
        ) : null}
        <View style={styles.expenseInputRow}>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="花在哪，可不填"
            placeholderTextColor="#8a94a6"
            style={[styles.input, styles.expenseTitleInput]}
          />
          <TextInput
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            placeholder="金额"
            placeholderTextColor="#8a94a6"
            style={[styles.input, styles.expenseAmountInput]}
          />
        </View>
        <Text style={styles.expenseFieldLabel}>谁付的</Text>
        <View style={styles.tagRow}>
          {members.map((member) => {
            const isActive = payer === member;

            return (
              <Pressable
                key={member}
                accessibilityRole="button"
                accessibilityState={{ selected: isActive }}
                onPress={() => setPayer(member)}
                style={[styles.tagChip, isActive && styles.tagChipActive]}
              >
                <Text style={[styles.tagText, isActive && styles.tagTextActive]}>{member}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.expenseFieldLabel}>分类</Text>
        <View style={styles.tagRow}>
          {expenseCategories.map((item) => {
            const isActive = category === item;

            return (
              <Pressable
                key={item}
                accessibilityRole="button"
                accessibilityState={{ selected: isActive }}
                onPress={() => setCategory(item)}
                style={[styles.tagChip, isActive && styles.tagChipActive]}
              >
                <Text style={[styles.tagText, isActive && styles.tagTextActive]}>{item}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.expenseFieldLabel}>日期（可不填）</Text>
        <TextInput
          value={date}
          onChangeText={setDate}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="如 2026-07-04"
          placeholderTextColor="#8a94a6"
          style={[styles.input, styles.expenseTitleInput]}
        />
        {editingId ? (
          <View style={styles.editActionRow}>
            <Pressable
              accessibilityRole="button"
              onPress={resetForm}
              style={({ pressed }) => [styles.cancelEditButton, pressed && styles.secondaryButtonPressed]}
            >
              <Text style={styles.secondaryButtonText}>取消</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={!canSave}
              onPress={submit}
              style={({ pressed }) => [
                styles.saveEditButton,
                pressed && styles.primaryButtonPressed,
                !canSave && styles.buttonDisabled,
              ]}
            >
              <Text style={styles.primaryButtonText}>保存修改</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            disabled={!canSave}
            onPress={submit}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.primaryButtonPressed,
              !canSave && styles.buttonDisabled,
            ]}
          >
            <Text style={styles.primaryButtonText}>记一笔</Text>
          </Pressable>
        )}
      </View>

      {expenses.map((expense) => (
        <View
          key={expense.id}
          style={[styles.expenseItem, editingId === expense.id && styles.expenseItemEditing]}
        >
          <View style={styles.expenseItemMain}>
            <Text style={styles.expenseItemTitle} numberOfLines={1}>
              {expense.title}
            </Text>
            <Text style={styles.expenseItemMeta}>
              {expense.category} · {expense.payer} 付{expense.date ? ` · ${expense.date}` : ''}
            </Text>
          </View>
          <Text style={styles.expenseItemAmount}>{formatAmount(expense.amount)}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="编辑花费"
            onPress={() => startEdit(expense)}
            style={({ pressed }) => [styles.packingDelete, pressed && styles.secondaryButtonPressed]}
          >
            <Text style={styles.packingDeleteText}>改</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="删除花费"
            onPress={() => onDelete(expense.id)}
            style={({ pressed }) => [styles.packingDelete, pressed && styles.secondaryButtonPressed]}
          >
            <Text style={styles.packingDeleteText}>删</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

export function CityEditor({
  city,
  onSave,
  onCancel,
}: {
  city: CitySpace;
  onSave: (input: {
    title: string;
    destination: string;
    startDate: string;
    endDate: string;
    members: string[];
  }) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(city.title);
  const [destination, setDestination] = useState(city.destination);
  const [startDate, setStartDate] = useState(city.startDate ?? '');
  const [endDate, setEndDate] = useState(city.endDate ?? '');
  const [members, setMembers] = useState(city.members);
  const [memberDraft, setMemberDraft] = useState('');

  function addMember() {
    const name = memberDraft.trim();

    if (name && !members.includes(name)) {
      setMembers([...members, name]);
    }

    setMemberDraft('');
  }

  return (
    <View style={styles.cityEditor}>
      <Text style={styles.sectionLabel}>城市设置</Text>
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder="城市名"
        placeholderTextColor="#8a94a6"
        style={styles.input}
      />
      <TextInput
        value={destination}
        onChangeText={setDestination}
        placeholder="目的地 / 重点，比如 喀什 / 赛里木湖"
        placeholderTextColor="#8a94a6"
        style={[styles.input, styles.cityFocusInput]}
      />
      <View style={styles.cityEditorDates}>
        <TextInput
          value={startDate}
          onChangeText={setStartDate}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="出发日 2026-07-03"
          placeholderTextColor="#8a94a6"
          style={[styles.input, styles.cityEditorDateInput]}
        />
        <TextInput
          value={endDate}
          onChangeText={setEndDate}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="结束日，可不填"
          placeholderTextColor="#8a94a6"
          style={[styles.input, styles.cityEditorDateInput]}
        />
      </View>
      <Text style={styles.expenseFieldLabel}>成员（AA 按这些人均分，点名字可删）</Text>
      <View style={styles.tagRow}>
        {members.map((member) => (
          <Pressable
            key={member}
            accessibilityRole="button"
            accessibilityLabel={`移除成员 ${member}`}
            onPress={() => setMembers(members.filter((name) => name !== member))}
            style={({ pressed }) => [styles.memberChip, pressed && styles.secondaryButtonPressed]}
          >
            <Text style={styles.memberChipText}>{member} ✕</Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.cityEditorAddRow}>
        <TextInput
          value={memberDraft}
          onChangeText={setMemberDraft}
          onSubmitEditing={addMember}
          returnKeyType="done"
          placeholder="加成员，比如 小王"
          placeholderTextColor="#8a94a6"
          style={[styles.input, styles.packingInput]}
        />
        <Pressable
          accessibilityRole="button"
          onPress={addMember}
          style={({ pressed }) => [styles.packingAddButton, pressed && styles.primaryButtonPressed]}
        >
          <Text style={styles.primaryButtonText}>加</Text>
        </Pressable>
      </View>
      <View style={styles.editActionRow}>
        <Pressable
          accessibilityRole="button"
          onPress={onCancel}
          style={({ pressed }) => [styles.cancelEditButton, pressed && styles.secondaryButtonPressed]}
        >
          <Text style={styles.secondaryButtonText}>取消</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => onSave({ title, destination, startDate, endDate, members })}
          style={({ pressed }) => [styles.saveEditButton, pressed && styles.primaryButtonPressed]}
        >
          <Text style={styles.primaryButtonText}>保存</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function PackingPanel({
  items,
  progress,
  draft,
  onDraftChange,
  onAdd,
  onToggle,
  onDelete,
  aiEnabled = false,
  onAiGenerate,
  onAddMany,
}: {
  items: PackingItem[];
  progress: { done: number; total: number; percent: number };
  draft: string;
  onDraftChange: (value: string) => void;
  onAdd: () => void;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  aiEnabled?: boolean;
  onAiGenerate?: () => Promise<PackingSuggestion[]>;
  onAddMany?: (labels: string[]) => void;
}) {
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<PackingSuggestion[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [pickedTemplates, setPickedTemplates] = useState<string[]>([]);
  const [pickedItems, setPickedItems] = useState<string[]>([]);

  const templateGroups = mergePackingTemplates(pickedTemplates);

  function toggleSelected(label: string) {
    setSelected((current) =>
      current.includes(label) ? current.filter((item) => item !== label) : [...current, label],
    );
  }

  function toggleTemplate(id: string) {
    const next = pickedTemplates.includes(id)
      ? pickedTemplates.filter((templateId) => templateId !== id)
      : [...pickedTemplates, id];
    setPickedTemplates(next);
    // Pre-select every item from the new scenario set; the user unchecks the
    // ones they don't need before merging (same pattern as the AI suggestions).
    setPickedItems(mergePackingTemplates(next).flatMap((group) => group.items));
  }

  function toggleTemplateItem(label: string) {
    setPickedItems((current) =>
      current.includes(label) ? current.filter((item) => item !== label) : [...current, label],
    );
  }

  function mergeTemplateItems() {
    if (!onAddMany || pickedItems.length === 0) {
      return;
    }

    onAddMany(pickedItems);
    setPickedTemplates([]);
    setPickedItems([]);
    setTemplateOpen(false);
  }

  async function runAiGenerate() {
    if (!onAiGenerate || aiBusy) {
      return;
    }

    setAiBusy(true);
    setAiError(null);
    setSuggestions(null);
    setSelected([]);

    try {
      const result = await onAiGenerate();

      if (result.length === 0) {
        setAiError('这次没生成出清单，稍后再试一次。');
        return;
      }

      setSuggestions(result);
      // Pre-select every suggested item; the user unchecks what they don't need.
      setSelected(result.flatMap((group) => group.items));
    } catch (error) {
      setAiError(error instanceof Error ? error.message : 'AI 生成失败');
    } finally {
      setAiBusy(false);
    }
  }

  function mergeSelected() {
    if (!onAddMany || selected.length === 0) {
      return;
    }

    onAddMany(selected);
    setSuggestions(null);
    setSelected([]);
  }

  return (
    <View style={styles.packingPanel}>
      <View style={styles.packingHeader}>
        <Text style={styles.sectionLabel}>打包清单</Text>
        <Text style={styles.packingProgress}>
          {progress.total > 0 ? `${progress.done}/${progress.total} 已收拾` : '还没有条目'}
        </Text>
      </View>
      <View style={styles.aiInlineBox}>
        <View style={styles.aiInlineHeaderRow}>
          <Text style={styles.aiInlineTitle}>从模板添加</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setTemplateOpen((value) => !value)}
            style={({ pressed }) => [styles.packingDelete, pressed && styles.secondaryButtonPressed]}
          >
            <Text style={styles.packingDeleteText}>{templateOpen ? '收起' : '展开'}</Text>
          </Pressable>
        </View>
        {templateOpen ? (
          <>
            <Text style={styles.aiHelpText}>选场景（可多选），合并去重后勾选加入清单（已有的自动去重）。</Text>
            <View style={styles.aiSuggestChipRow}>
              {packingTemplates.map((template) => {
                const isActive = pickedTemplates.includes(template.id);

                return (
                  <Pressable
                    key={template.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                    onPress={() => toggleTemplate(template.id)}
                    style={[styles.aiSuggestChip, isActive && styles.aiSuggestChipActive]}
                  >
                    <Text style={[styles.aiSuggestChipText, isActive && styles.aiSuggestChipTextActive]}>
                      {template.emoji} {template.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {templateGroups.map((group) => (
              <View key={`tpl-${group.category}`} style={styles.aiSuggestGroup}>
                <Text style={styles.aiSuggestGroupLabel}>{group.category}</Text>
                <View style={styles.aiSuggestChipRow}>
                  {group.items.map((label) => {
                    const isActive = pickedItems.includes(label);

                    return (
                      <Pressable
                        key={`tpl-${group.category}-${label}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isActive }}
                        onPress={() => toggleTemplateItem(label)}
                        style={[styles.aiSuggestChip, isActive && styles.aiSuggestChipActive]}
                      >
                        <Text style={[styles.aiSuggestChipText, isActive && styles.aiSuggestChipTextActive]}>
                          {isActive ? '✓ ' : ''}
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
            {pickedItems.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={mergeTemplateItems}
                style={({ pressed }) => [styles.aiActionButton, pressed && styles.aiActionButtonPressed]}
              >
                <Text style={styles.aiActionButtonText}>加入清单（{pickedItems.length}）</Text>
              </Pressable>
            ) : null}
          </>
        ) : null}
      </View>
      {aiEnabled && onAiGenerate ? (
        <View style={styles.aiInlineBox}>
          <View style={styles.aiInlineHeaderRow}>
            <Text style={styles.aiInlineTitle}>AI 生成清单</Text>
            {aiBusy ? <ActivityIndicator color="#2f4a75" /> : null}
          </View>
          <Text style={styles.aiHelpText}>按目的地、天数和人数生成建议，勾选后合并进下面的清单（已有的自动去重）。</Text>
          <Pressable
            accessibilityRole="button"
            disabled={aiBusy}
            onPress={runAiGenerate}
            style={({ pressed }) => [
              styles.aiActionButton,
              pressed && styles.aiActionButtonPressed,
              aiBusy && styles.buttonDisabled,
            ]}
          >
            <Text style={styles.aiActionButtonText}>{aiBusy ? '生成中…' : suggestions ? '重新生成' : '生成建议清单'}</Text>
          </Pressable>
          {aiError ? <Text style={styles.aiErrorText}>{aiError}</Text> : null}
          {suggestions
            ? suggestions.map((group) => (
                <View key={group.category} style={styles.aiSuggestGroup}>
                  <Text style={styles.aiSuggestGroupLabel}>{group.category}</Text>
                  <View style={styles.aiSuggestChipRow}>
                    {group.items.map((label) => {
                      const isActive = selected.includes(label);

                      return (
                        <Pressable
                          key={`${group.category}-${label}`}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isActive }}
                          onPress={() => toggleSelected(label)}
                          style={[styles.aiSuggestChip, isActive && styles.aiSuggestChipActive]}
                        >
                          <Text style={[styles.aiSuggestChipText, isActive && styles.aiSuggestChipTextActive]}>
                            {isActive ? '✓ ' : ''}
                            {label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))
            : null}
          {suggestions ? (
            <Pressable
              accessibilityRole="button"
              disabled={selected.length === 0}
              onPress={mergeSelected}
              style={({ pressed }) => [
                styles.aiActionButton,
                pressed && styles.aiActionButtonPressed,
                selected.length === 0 && styles.buttonDisabled,
              ]}
            >
              <Text style={styles.aiActionButtonText}>加入清单（{selected.length}）</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {progress.total > 0 ? (
        <View style={styles.packingBarTrack}>
          <View style={[styles.packingBarFill, { width: `${progress.percent}%` }]} />
        </View>
      ) : null}
      <View style={styles.packingInputRow}>
        <TextInput
          value={draft}
          onChangeText={onDraftChange}
          onSubmitEditing={onAdd}
          returnKeyType="done"
          placeholder="要带的东西，比如 充电宝"
          placeholderTextColor="#8a94a6"
          style={[styles.input, styles.packingInput]}
        />
        <Pressable
          accessibilityRole="button"
          onPress={onAdd}
          style={({ pressed }) => [styles.packingAddButton, pressed && styles.primaryButtonPressed]}
        >
          <Text style={styles.primaryButtonText}>加</Text>
        </Pressable>
      </View>
      {items.map((item) => (
        <View key={item.id} style={styles.packingItem}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: item.done }}
            onPress={() => onToggle(item.id)}
            style={styles.packingCheckRow}
          >
            <View style={[styles.packingCheckbox, item.done && styles.packingCheckboxDone]}>
              {item.done ? <Text style={styles.packingCheckMark}>✓</Text> : null}
            </View>
            <Text style={[styles.packingLabel, item.done && styles.packingLabelDone]}>
              {item.label}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="删除清单项"
            onPress={() => onDelete(item.id)}
            style={({ pressed }) => [styles.packingDelete, pressed && styles.secondaryButtonPressed]}
          >
            <Text style={styles.packingDeleteText}>删</Text>
          </Pressable>
        </View>
      ))}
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
      <Text style={styles.guideText}>
        按旅行的阶段来用：行前收集和查攻略，行前把行程排好（路上可改），路上记花费和回忆。
      </Text>
      <Text style={styles.guideText}>1. 首页先建城市卡片，比如新疆、广西；点进城市开始整理。</Text>
      <Text style={styles.guideText}>
        2. 灵感（行前）：贴小红书 / 抖音链接或写一句想去的地方，先收集起来。
      </Text>
      <Text style={styles.guideText}>
        3. 攻略（行前）：关联飞书文档或写攻略；也能用「按灵感生成攻略草稿」。
      </Text>
      <Text style={styles.guideText}>
        4. 行程（行前定、路上改）：用「按攻略生成行程」，填出发日期就自动排成 Day1/Day2 时间线；条目可填日期、地点，地点能一键打开地图。
      </Text>
      <Text style={styles.guideText}>
        5. 回忆（路上 / 回来后）：记下当时的瞬间；照片功能稍后开。
      </Text>
      <Text style={styles.guideText}>
        6. 账本（路上记）：在城市页「记一笔」——金额 + 谁付 + 分类，底部自动算 AA：谁付了多少、谁该给谁转多少。
      </Text>
      <Text style={styles.guideText}>7. 打包清单：出发前把要带的东西勾一勾，进度一目了然。</Text>
      <Text style={styles.guideText}>
        8. 每条都能编辑或删除；城市页可「导出 / 分享」把整座城市发给朋友或存进备忘录。
      </Text>
      <Text style={styles.guideText}>
        9. 登录后可同步当前城市，再用邀请码邀请朋友加入（账本和打包清单暂时只存在本机）。
      </Text>
    </View>
  );
}

export function AiSettingsPanel({
  config,
  available,
  onSave,
  onTest,
}: {
  config: AiConfig | null;
  available: boolean;
  onSave: (input: { baseUrl: string; model: string; apiKey: string }) => void;
  onTest: (input: { baseUrl: string; model: string; apiKey: string }) => Promise<ProbeResult>;
}) {
  const [baseUrl, setBaseUrl] = useState(config?.baseUrl ?? '');
  const [model, setModel] = useState(config?.model ?? 'qwen3:4b');
  const [apiKey, setApiKey] = useState(config?.apiKey ?? '');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testOk, setTestOk] = useState(false);

  const statusStyle = available ? styles.aiStatusPillOk : styles.aiStatusPillOff;
  const canSubmit = baseUrl.trim().length > 0;

  async function runTest() {
    if (!canSubmit || testing) {
      return;
    }

    setTesting(true);
    setTestResult(null);

    try {
      const result = await onTest({ baseUrl, model, apiKey });
      setTestOk(result.ok);
      setTestResult(
        result.ok
          ? `连接成功 · ${result.latencyMs}ms`
          : `连接失败：${result.error ?? '未知错误'}`,
      );
    } catch (error) {
      setTestOk(false);
      setTestResult(error instanceof Error ? error.message : '连接失败');
    } finally {
      setTesting(false);
    }
  }

  return (
    <View style={styles.aiPanel}>
      <View style={styles.aiPanelHeader}>
        <Text style={styles.sectionLabel}>AI 助手</Text>
        <Text style={[styles.aiStatusPill, statusStyle]}>{available ? '已连接' : '未连接'}</Text>
      </View>
      <Text style={styles.aiHelpText}>
        填入本地或自建的 OpenAI 兼容端点（如 Ollama 的 http://…:11434/v1），即可在记账和打包处用 AI。留空则完全不显示 AI 入口。
      </Text>
      <Text style={styles.aiFieldLabel}>端点 URL</Text>
      <TextInput
        value={baseUrl}
        onChangeText={setBaseUrl}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        placeholder="https://your-host/v1"
        placeholderTextColor="#8a94a6"
        style={styles.input}
      />
      <Text style={styles.aiFieldLabel}>模型名</Text>
      <TextInput
        value={model}
        onChangeText={setModel}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="qwen3:4b"
        placeholderTextColor="#8a94a6"
        style={styles.input}
      />
      <Text style={styles.aiFieldLabel}>API Key（可选）</Text>
      <TextInput
        value={apiKey}
        onChangeText={setApiKey}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        placeholder="本地 Ollama 可留空"
        placeholderTextColor="#8a94a6"
        style={styles.input}
      />
      {testResult ? (
        <Text style={testOk ? styles.aiResultText : styles.aiErrorText}>{testResult}</Text>
      ) : null}
      <View style={styles.editActionRow}>
        <Pressable
          accessibilityRole="button"
          disabled={!canSubmit || testing}
          onPress={runTest}
          style={({ pressed }) => [
            styles.cancelEditButton,
            pressed && styles.secondaryButtonPressed,
            (!canSubmit || testing) && styles.buttonDisabled,
          ]}
        >
          {testing ? (
            <ActivityIndicator color="#32445b" />
          ) : (
            <Text style={styles.secondaryButtonText}>测试连接</Text>
          )}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={!canSubmit}
          onPress={() => onSave({ baseUrl, model, apiKey })}
          style={({ pressed }) => [
            styles.saveEditButton,
            pressed && styles.primaryButtonPressed,
            !canSubmit && styles.buttonDisabled,
          ]}
        >
          <Text style={styles.primaryButtonText}>保存</Text>
        </Pressable>
      </View>
    </View>
  );
}

