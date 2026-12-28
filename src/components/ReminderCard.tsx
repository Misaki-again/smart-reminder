import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { IconButton } from '@/components/Controls';
import { ReminderDelete } from '@/components/ReminderDelete';
import { SnoozePicker } from '@/components/SnoozePicker';
import { CATEGORY_META } from '@/constants/providers';
import { useSmartRemind } from '@/context/AppContext';
import { dueDate } from '@/services/agenda';
import { dayDistance, clockTime } from '@/services/localCalendar';
import { formatRelativeCountdown, getContextualSnoozeOptions } from '@/services/localNlpEngine';
import { copyToClipboard } from '@/services/nativeBridge';
import { reminderTimeLabel } from '@/services/reminderStore';
import type { ReminderItem } from '@/types/models';

export function ReminderCard({ item, grouped = false }: { item: ReminderItem; grouped?: boolean }) {
  const router = useRouter();
  const { palette: p, now, timing, showToast, completeReminder, skipOccurrence, restoreReminder, snoozeToDate,
    teachPreferenceFromItem, syncReminderToSystem } = useSmartRemind();
  const [expanded, setExpanded] = useState(false);
  const [custom, setCustom] = useState(false);
  const pending = item.status === 'pending';
  const done = item.status === 'done';
  const hidden = item.rawText === '[验证码已隐藏]';
  const due = dueDate(item);
  const overdue = !!due && due < now;
  const urgent = item.priority === 'urgent';
  const priority = urgent ? p.red : item.priority === 'high' ? p.amber : p.textMuted;
  const timeColor = overdue ? p.red : due && dayDistance(now, due) === 0 ? p.accent : p.textSecondary;
  const missing = pending && Platform.OS !== 'web' && !item.notificationId && !item.syncedToSystem;
  const meta = CATEGORY_META[item.category] || CATEGORY_META.task;
  const code = item.keyCode;
  const title = code ? item.title.replace(' (' + code + ')', '').replace(' · ' + code, '') || item.title : item.title;
  const time = due && grouped && !overdue ? clockTime(due) : reminderTimeLabel(item, now);
  const open = () => router.push({ pathname: '/reminder/[id]', params: { id: item.id } });
  const snoozes = getContextualSnoozeOptions(timing, now, item.remindAt);
  const copy = async () => {
    if (!code) return;
    const ok = await copyToClipboard(code);
    showToast(ok ? '已复制关键码' : '复制失败，请允许访问剪贴板');
  };

  return (
    <View style={[styles.card, { backgroundColor: p.surface, borderColor: p.border }]}>
      <View style={styles.main}>
        {pending ? (
          <Pressable accessibilityRole="checkbox" aria-checked={false}
            accessibilityLabel={(item.recurrence ? '完成本次 ' : '完成 ') + title}
            onPress={() => completeReminder(item.id)} style={styles.check}>
            <View style={[styles.ring, { borderColor: item.priority === 'normal' ? p.textMuted : priority }]}>
              {urgent && <View style={[styles.dot, { backgroundColor: priority }]} />}
            </View>
          </Pressable>
        ) : (
          <View style={styles.check}>
            <Ionicons name={done ? 'checkmark-circle' : 'shield-checkmark-outline'} size={23}
              color={done ? p.green : p.textMuted} />
          </View>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel={'查看 ' + title} onPress={open}
          accessibilityHint={pending ? [urgent ? '紧急' : item.priority === 'high' ? '重要' : '',
            reminderTimeLabel(item, now), item.recurrenceLabel, meta.label].filter(Boolean).join('，') : done ? '已完成' : '已过滤'}
          style={({ pressed }) => [styles.body, { opacity: pressed ? 0.6 : 1 }]}>
          <View style={styles.titleRow}>
            <Text numberOfLines={2} style={[styles.title, { color: done ? p.textMuted : p.text,
              textDecorationLine: done ? 'line-through' : 'none' }]}>{title}</Text>
            {pending && item.priority !== 'normal' && (
              <Ionicons name="flag" color={priority} size={15} accessibilityLabel={urgent ? '紧急' : '重要'} />
            )}
          </View>
          {!pending && item.rawText !== title && !hidden && (
            <Text numberOfLines={2} style={[styles.note, { color: p.textSecondary }]}>{item.rawText}</Text>
          )}
          <View style={styles.meta}>
            {pending ? <>
              <Text style={[styles.time, { color: timeColor }]}>{time}</Text>
              {due && (overdue || due.getTime() - now.getTime() < 7200000) && (
                <Text style={[styles.note, { color: overdue ? p.red : p.textMuted }]}>
                  {formatRelativeCountdown(item.remindAt, now)}
                </Text>
              )}
              {!!item.recurrenceLabel && <View style={styles.inline}>
                <Ionicons name="repeat" size={15} color={p.textMuted} />
                <Text style={[styles.note, { color: p.textMuted }]}>{item.recurrenceLabel}</Text>
              </View>}
              <Text style={[styles.note, { color: p.textMuted }]}>{meta.label}</Text>
              {missing && <Text style={[styles.note, { color: p.amber }]}>未安排通知</Text>}
              {item.syncedToSystem && <Text style={[styles.note, { color: p.green }]}>已导出</Text>}
            </> : (
              <Text numberOfLines={2} style={[styles.note, { color: p.textMuted }]}>
                {done ? '已完成' : item.reason}
              </Text>
            )}
            {item.id.startsWith('seed-') && <Text style={[styles.note, { color: p.amber }]}>旧版示例</Text>}
          </View>
        </Pressable>
        {pending ? (
          <IconButton name={expanded ? 'chevron-up' : 'ellipsis-horizontal'}
            label={'延后或更多操作 ' + title} color={expanded ? p.accent : p.textMuted}
            onPress={() => { setExpanded(v => !v); setCustom(false); }} size={20} />
        ) : <ReminderDelete item={item} variant="icon" />}
      </View>

      {pending && (code || (item.location && !title.includes(item.location))) && (
        <View style={styles.extras}>
          {!!code && <Pressable onPress={copy} accessibilityRole="button" accessibilityLabel={'复制 ' + code}
            style={[styles.code, { backgroundColor: p.accentSoft }]}>
            <Ionicons name="copy-outline" color={p.accent} size={15} />
            <Text selectable={false} style={{ color: p.accent, fontSize: 14, fontWeight: '600', flexShrink: 1 }}>{code}</Text>
          </Pressable>}
          {!!item.location && !title.includes(item.location) && (
            <Text style={[styles.note, { flexShrink: 1, color: p.textSecondary }]}>{item.location}</Text>
          )}
        </View>
      )}
      {pending && expanded && (
        <View style={[styles.drawer, { borderColor: p.border }]}>
          <Text style={[styles.note, { color: p.textMuted }]}>
            {item.recurrence ? '只延后这一次' : '延后提醒'}
          </Text>
          {custom ? (
            <SnoozePicker key={item.remindAt} item={item} onCancel={() => setCustom(false)}
              onSaved={() => { setExpanded(false); setCustom(false); }} />
          ) : <>
            <View style={styles.actions}>
              {snoozes.map(option => (
                <Pressable key={option.id} accessibilityRole="button"
                  onPress={() => { setExpanded(false); snoozeToDate(item.id, option.targetDate); }}
                  style={[styles.option, { backgroundColor: p.accentSoft }]}>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: p.accent }}>{option.label}</Text>
                </Pressable>
              ))}
              <Pressable accessibilityRole="button" onPress={() => setCustom(true)}
                style={[styles.option, { backgroundColor: p.accentSoft }]}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: p.accent }}>自选时间</Text>
              </Pressable>
            </View>
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" onPress={open} style={styles.link}>
                <Text style={{ color: p.accent }}>编辑</Text>
              </Pressable>
              {!!item.recurrence && <Pressable accessibilityRole="button" style={styles.link}
                onPress={async () => { if (await skipOccurrence(item.id)) setExpanded(false); }}>
                <Text style={{ color: p.accent }}>跳过本次</Text>
              </Pressable>}
              {(!item.syncedToSystem || Platform.OS === 'web') && (
                <Pressable accessibilityRole="button" onPress={() => syncReminderToSystem(item.id)} style={styles.link}>
                  <Text style={{ color: p.textSecondary }}>{Platform.OS === 'web' ? '导出日历' : '写入系统'}</Text>
                </Pressable>
              )}
              {item.engine !== 'manual' && <Pressable accessibilityRole="button" style={styles.link}
                onPress={() => teachPreferenceFromItem(item.id, 'always_ignore')}>
                <Text style={{ color: p.textSecondary }}>忽略这类</Text>
              </Pressable>}
              <ReminderDelete item={item} variant="link" />
            </View>
          </>}
        </View>
      )}
      {!pending && !hidden && (
        <View style={styles.extras}>
          <Pressable accessibilityRole="button" onPress={() => restoreReminder(item.id)} style={styles.link}>
            <Text style={{ color: p.accent }}>恢复提醒</Text>
          </Pressable>
          {!done && <Pressable accessibilityRole="button" style={styles.link}
            onPress={() => teachPreferenceFromItem(item.id, 'always_keep')}>
            <Text style={{ color: p.purple }}>总是提醒这类</Text>
          </Pressable>}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 17, borderWidth: 1, marginBottom: 9, paddingVertical: 7, paddingHorizontal: 4 },
  main: { flexDirection: 'row', alignItems: 'flex-start' },
  check: { width: 44, minHeight: 40, justifyContent: 'center', alignItems: 'center' },
  ring: { width: 21, height: 21, borderRadius: 12, borderWidth: 1.7, alignItems: 'center', justifyContent: 'center' },
  dot: { borderRadius: 4, width: 8, height: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flexShrink: 1, fontSize: 16, fontWeight: '600', lineHeight: 23 },
  body: { flex: 1, paddingTop: 8, paddingBottom: 8, gap: 5 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, rowGap: 3, alignItems: 'center' },
  note: { fontSize: 13, lineHeight: 19 },
  time: { fontSize: 14, fontWeight: '600', lineHeight: 20, fontVariant: ['tabular-nums'] },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  extras: { paddingLeft: 44, paddingRight: 12, paddingBottom: 5, flexDirection: 'row',
    alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  code: { flexDirection: 'row', maxWidth: '100%', alignItems: 'center', gap: 6, borderRadius: 9,
    paddingHorizontal: 9, minHeight: 35 },
  drawer: { marginHorizontal: 12, borderTopWidth: 1, paddingTop: 11, marginTop: 4, gap: 6 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  link: { minHeight: 39, justifyContent: 'center', paddingHorizontal: 6 },
  option: { minHeight: 38, borderRadius: 11, paddingHorizontal: 9, justifyContent: 'center' },
});
