import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton, IconButton, Options } from '@/components/Controls';
import { DateTimeField } from '@/components/DateTimeField';
import { OccurrenceHistory } from '@/components/OccurrenceHistory';
import { ReminderDelete } from '@/components/ReminderDelete';
import { RepeatPicker, RepeatPreview } from '@/components/RepeatPicker';
import { CATEGORIES } from '@/constants/quickEntries';
import { useSmartRemind } from '@/context/AppContext';
import { dayKey, fromLocalTime, minutesFrom, toLocalTime, type LocalTime } from '@/services/localCalendar';
import { formatFriendlyDateTime } from '@/services/localNlpEngine';
import { copyToClipboard, sendTestNotification } from '@/services/nativeBridge';
import { notificationContent } from '@/services/notificationPlan';
import { alignWeekday, BUSINESS_DAYS, isoDay, scheduledEvent } from '@/services/recurrence';
import { editOccurrence, restoredTitle, samePlanAs, suggestReminder, validateDraft, type ReminderDraft } from '@/services/reminderEdits';
import type { RecurrenceFrequency, ReminderCategory, ReminderItem, ReminderPriority } from '@/types/models';

const PRIORITIES = [
  { key: 'normal', label: '普通' }, { key: 'high', label: '重要' }, { key: 'urgent', label: '紧急' },
] as const;
function initialTime(item: ReminderItem | undefined, now: Date) {
  if (item) {
    const due = new Date(item.remindAt || '');
    return toLocalTime(Number.isFinite(due.getTime()) ? due : minutesFrom(now, 60));
  }
}

export function ReminderEditor({ item, day, initialTitle, onClose }: {
  item?: ReminderItem;
  day?: string;
  initialTitle?: string;
  onClose?: (saved: boolean) => void;
}) {
  const router = useRouter();
  const { palette: p, timing, saveReminder, now, showToast, completeReminder, skipOccurrence,
    syncReminderToSystem, teachPreferenceFromItem } = useSmartRemind();
  const [opened] = useState(() => new Date());
  const [title, setTitle] = useState(item ? restoredTitle(item) : initialTitle ?? '');
  const [rawText, setRawText] = useState(
    item?.engine === 'manual' && item.rawText === item.title ? '' : item?.rawText ?? ''
  );
  const [manualTime, setManualTime] = useState(() => initialTime(item, opened));
  const [manualCategory, setManualCategory] = useState<ReminderCategory | undefined>(item?.category === 'noise' ? 'task' : item?.category);
  const [manualRepeat, setManualRepeat] = useState<RecurrenceFrequency | undefined>(
    item ? item.recurrence || 'none' : undefined
  );
  const [manualDays, setManualDays] = useState<number[] | undefined>(item?.weeklyDays);
  const [manualInterval, setManualInterval] = useState<string | undefined>(
    item?.repeatEvery ? String(item.repeatEvery) : undefined
  );
  const [priority, setPriority] = useState<ReminderPriority>(item?.priority || 'normal');
  const [code, setCode] = useState(item ? item.keyCode || '' : undefined);
  const [place, setPlace] = useState(item ? item.location || '' : undefined);
  const [expanded, setExpanded] = useState(Boolean(item?.keyCode || item?.location));
  const [saving, setSaving] = useState(false);
  const [titleFocused, setTitleFocused] = useState(false);
  const savingRef = useRef(false);
  const suggestion = useMemo(() => suggestReminder(title, opened, timing, day), [title, opened, timing, day]);
  const time: LocalTime = manualTime ?? suggestion.time;
  const category = manualCategory ?? suggestion.category;
  const recurrence = manualRepeat ?? suggestion.recurrence;
  const due = fromLocalTime(time);
  const sameTime = item?.remindAt && due &&
    Math.floor(new Date(item.remindAt).getTime() / 60000) === due.getTime() / 60000;
  const interval = manualInterval ?? String(manualRepeat ? 1 : suggestion.repeatEvery ?? 1);
  const weeklyDays = recurrence === 'weekly' ? manualDays ?? (manualRepeat ? undefined : suggestion.weeklyDays) : undefined;
  const selectedDate = fromLocalTime({ ...time, hour: '12', minute: '00' }) ?? opened;
  const scheduleDay = sameTime && item ? scheduledEvent(item) ?? selectedDate : selectedDate;
  const days = weeklyDays ?? [isoDay(scheduleDay)];
  const setTime = (next: LocalTime) => {
    if (weeklyDays?.length === 1 && next.day !== time.day) {
      const start = fromLocalTime({ ...next, hour: '12', minute: '00' });
      if (start) setManualDays([isoDay(start)]);
    }
    setManualTime(next);
  };
  const alignStart = (selection: number[]) => {
    const day = dayKey(alignWeekday(selectedDate, selection));
    if (day !== time.day) setManualTime({ ...time, day });
  };
  const changeRepeat = (value: RecurrenceFrequency) => {
    if (value === recurrence) return;
    setManualRepeat(value);
    setManualDays(undefined);
    setManualInterval(undefined);
    if (value === 'weekdays') alignStart(BUSINESS_DAYS);
  };
  const keyCode = code ?? suggestion.keyCode ?? '';
  const location = place ?? suggestion.location ?? '';
  const suggestedDate = !item && !suggestion.calendarError && recurrence === suggestion.recurrence &&
    time.day === suggestion.time.day;
  const draft: ReminderDraft = {
    title: title.trim(), keyCode: keyCode.trim() || undefined, location: location.trim() || undefined,
    rawText: rawText.trim() || title.trim(), category, recurrence, priority,
    remindAt: (sameTime && item?.remindAt) || due?.toISOString() || '',
    monthlyDay: suggestedDate ? suggestion.monthlyDay : undefined,
    recurrenceClock: suggestedDate && !manualTime ? suggestion.recurrenceClock : undefined,
    weeklyDays,
    repeatEvery: (recurrence === 'weekly' || recurrence === 'daily') && Number(interval) !== 1
      ? Number(interval) : undefined,
  };
  const restoring = !!item && item.status !== 'pending';
  const dirty = !!item && (!samePlanAs(item, draft) || draft.title !== item.title || draft.rawText !== item.rawText ||
    item.category !== category || item.priority !== priority ||
    draft.keyCode !== item.keyCode || draft.location !== item.location);
  const error = (!manualTime && suggestion.calendarError) || (!due && '请检查日期和时间，使用 24 小时制') ||
    (title.trim() ? validateDraft(draft, now, item) : undefined);
  const close = () => onClose ? onClose(false) : router.canGoBack() ? router.back() : router.replace('/');
  const canSave = !saving && !!title.trim() && !error && (!item || restoring || dirty);
  const plan = recurrence !== 'none' && due && (!error || (item && !dirty && due <= now))
    ? item ? editOccurrence(item, draft, now) : draft : undefined;
  const save = async () => {
    if (!canSave || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      if (await saveReminder(draft, item)) {
        if (onClose) onClose(true);
        else close();
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };
  const label = (text: string) => <Text style={[styles.label, { color: p.textSecondary }]}>{text}</Text>;
  const surface = [styles.panel, { backgroundColor: p.surface, borderColor: p.border }];
  const field = [styles.field, { backgroundColor: p.surfaceSoft, color: p.text }];
  const hint = [styles.hint, { color: p.textMuted }];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={[styles.header, { borderColor: p.border, backgroundColor: p.surface }]}>
        <View style={styles.headerRow}>
          <Pressable style={styles.navButton} accessibilityRole="button" onPress={close}>
            <Text style={{ color: p.textSecondary, fontSize: 16 }}>取消</Text>
          </Pressable>
          <Text style={[styles.heading, { color: p.text }]}>{!item ? '新建提醒' : restoring ? '恢复提醒' : '编辑提醒'}</Text>
          <Pressable accessibilityRole="button" disabled={!canSave} onPress={save}
            style={[styles.navButton, { alignItems: 'flex-end', opacity: canSave ? 1 : 0.42 }]}>
            <Text style={[styles.heading, { color: p.accent }]}>{!item ? '添加' : restoring ? '恢复' : '保存'}</Text>
          </Pressable>
        </View>
      </View>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.scroll}>
          <View style={[surface, titleFocused && { borderColor: p.accent }]}>
            <TextInput accessibilityLabel="提醒内容" autoFocus={!item} placeholder="例如，明晚八点给家里打电话"
              onFocus={() => setTitleFocused(true)} onBlur={() => setTitleFocused(false)}
              placeholderTextColor={p.textMuted} value={title} onChangeText={setTitle} multiline
              style={[styles.title, { color: p.text }, Platform.OS === 'web' && { outlineStyle: 'solid', outlineWidth: 0 }]} />
            {!item && (
              <View style={styles.row}>
                <Ionicons name="lock-closed-outline" size={14} color={p.textMuted} />
                <Text style={hint}>在本机识别时间，短句也能添加</Text>
              </View>
            )}
          </View>
          <View style={surface}>
            <View style={styles.between}>
              {label('提醒时间')}
              {!item && (manualTime || manualRepeat !== undefined || manualInterval !== undefined || manualDays ? (
                <Pressable accessibilityRole="button" hitSlop={8} onPress={() => {
                  setManualTime(undefined);
                  setManualDays(undefined);
                  setManualInterval(undefined);
                  setManualRepeat(undefined);
                }}>
                  <Text style={{ color: p.accent, fontSize: 13 }}>恢复自动识别</Text>
                </Pressable>
              ) : (
                <Text style={{ fontSize: 13, color: suggestion.timed ? p.accent : p.textMuted }}>
                  {suggestion.timed ? '已根据内容填写' : suggestion.selected ? '已带入所选日期' : '默认 1 小时后'}
                </Text>
              ))}
            </View>
            <DateTimeField value={time} onChange={setTime} />
            <View style={[styles.line, { borderColor: p.border }]} />
            <RepeatPicker frequency={recurrence} interval={interval} days={days} onFrequency={changeRepeat}
              onInterval={setManualInterval} onDays={selection => { setManualDays(selection); alignStart(selection); }} />
            {!!error && <Text accessibilityRole="alert" style={[styles.hint, { color: p.red }]}>{error}</Text>}
            {!!weeklyDays?.length && !days.includes(isoDay(selectedDate)) && (!item || !samePlanAs(item, draft)) && (
              <ActionButton variant="quiet" label="选择下一个匹配的日期" onPress={() => alignStart(days)} />
            )}
            {!!item?.recurrenceAnchor && samePlanAs(item, draft) &&
              <Text style={hint}>本次已延后。完成后继续原计划，修改时间会更改之后的计划。</Text>}
            {plan && <RepeatPreview plan={plan} />}
          </View>
          {!!item?.occurrenceHistory?.length && <OccurrenceHistory history={item.occurrenceHistory} />}
          <View style={surface}>
            {label('优先级')}
            <Options<ReminderPriority> options={PRIORITIES} label="优先级" value={priority} onChange={setPriority} />
            {label('分类')}
            <Options<ReminderCategory> options={CATEGORIES} label="分类" value={category} onChange={setManualCategory} />
            <Pressable accessibilityRole="button" aria-expanded={expanded} style={styles.between}
              onPress={() => setExpanded(v => !v)}>
              {label('备注、地点和关键码')}
              <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={p.textMuted} />
            </Pressable>
            {expanded && <>
              <TextInput accessibilityLabel="备注或原文" style={[field, { minHeight: 68 }]}
                placeholder="备注或原文" placeholderTextColor={p.textMuted} multiline
                value={rawText} onChangeText={setRawText} />
              <TextInput accessibilityLabel="地点" style={field} placeholder="地点" placeholderTextColor={p.textMuted}
                value={location} onChangeText={setPlace} />
              <View style={styles.row}>
                <TextInput accessibilityLabel="关键码" style={[field, { flex: 1 }]} placeholder="取件码、金额或车次"
                  placeholderTextColor={p.textMuted} value={keyCode} onChangeText={setCode} />
                {!!keyCode && <IconButton name="copy-outline" label="复制关键码" color={p.accent}
                  onPress={async () => showToast(await copyToClipboard(keyCode) ? '已复制关键码' : '复制失败，请允许访问剪贴板')} />}
              </View>
            </>}
          </View>

          {item && item.engine !== 'manual' && (
            <View style={surface}>
              {label((item.engine === 'llm' ? 'AI 分析' : '本地分析') + ' · ' + item.sourceApp)}
              <Text style={[styles.hint, { color: p.textSecondary }]}>{item.reason}</Text>
              <Text style={hint}>初次识别置信度 {Math.round(item.confidence * 100)}%</Text>
              {item.status !== 'done' && (
                <View style={styles.row}>
                  {(['always_keep', 'always_ignore'] as const).map(action => (
                    <View key={action} style={{ flex: 1 }}>
                      <ActionButton variant={action === 'always_keep' ? 'secondary' : 'quiet'}
                        label={action === 'always_keep' ? '总是提醒这类' : '忽略这类'}
                        onPress={async () => { await teachPreferenceFromItem(item.id, action); close(); }} />
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}
          {item && !restoring && <>
            <View style={surface}>
              {label(item.notificationId ? '已安排本地通知' : '尚未安排本地通知')}
              <Text style={hint}>{dirty ? '保存修改后可导出新的时间和内容。'
                : item.syncedToSystem ? '已导出一份独立副本。之后的更改需在系统中单独更新。'
                : '导出后会生成独立副本，修改提醒不会自动更新副本。'}</Text>
              <ActionButton label={Platform.OS === 'web' ? '导出日历文件' : Platform.OS === 'ios' ? '写入系统提醒事项' : '写入系统日历'}
                variant="secondary" icon="calendar-outline"
                disabled={dirty || (item.syncedToSystem && Platform.OS !== 'web')}
                onPress={() => syncReminderToSystem(item.id)} />
              <ActionButton label="发送测试通知" variant="quiet" icon="notifications-outline"
                onPress={async () => {
                  const content = notificationContent(item, timing.hideNotificationDetails);
                  const result = await sendTestNotification(content.title, content.body);
                  showToast(result.message);
                }} />
            </View>
            <ActionButton label={item.recurrence ? '完成本次并安排下一次' : '标记为已完成'} icon="checkmark-circle-outline"
              disabled={dirty || saving} onPress={async () => { if (await completeReminder(item.id)) close(); }} />
            {!!item.recurrence && <ActionButton label="跳过本次" variant="secondary" icon="play-skip-forward-outline"
              disabled={dirty || saving} onPress={async () => { if (await skipOccurrence(item.id)) close(); }} />}
          </>}
          {item && <ReminderDelete item={item} variant="button" disabled={saving} onDeleted={close} />}
          {!item && !!title.trim() && due && !error &&
            <Text style={[hint, { textAlign: 'center' }]}>首次提醒在{formatFriendlyDateTime(due, now)}</Text>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { borderBottomWidth: StyleSheet.hairlineWidth },
  headerRow: { width: '100%', alignSelf: 'center', maxWidth: 680, paddingHorizontal: 20, minHeight: 56,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heading: { fontSize: 17, fontWeight: '700' },
  navButton: { minWidth: 56, minHeight: 44, justifyContent: 'center' },
  scroll: { padding: 16, paddingBottom: 42, gap: 14, width: '100%', maxWidth: 680, alignSelf: 'center' },
  panel: { borderWidth: 1, padding: 16, borderRadius: 19, gap: 12 },
  title: { fontSize: 19, lineHeight: 28, minHeight: 58, fontWeight: '600', textAlignVertical: 'top', padding: 0 },
  hint: { fontSize: 13, lineHeight: 20, flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28 },
  line: { borderBottomWidth: 1, marginVertical: 2 },
  label: { fontSize: 15, fontWeight: '600' },
  field: { paddingHorizontal: 12, paddingVertical: 11, fontSize: 15, minHeight: 44, borderRadius: 12 },
});
