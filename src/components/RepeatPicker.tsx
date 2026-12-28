import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { IconButton, Options } from '@/components/Controls';
import { useSmartRemind } from '@/context/AppContext';
import { clockTime, WEEKDAYS } from '@/services/localCalendar';
import { ISO_DAYS, MAX_INTERVAL, recurrenceLabel, scheduledEvent, upcomingDates, weekdayName,
  type ScheduledRule } from '@/services/recurrence';
import type { RecurrenceFrequency } from '@/types/models';

const REPEAT = [
  { key: 'none', label: '单次' }, { key: 'daily', label: '每天' },
  { key: 'weekdays', label: '工作日' }, { key: 'weekly', label: '每周' },
  { key: 'monthly', label: '每月' }, { key: 'yearly', label: '每年' },
] as const;

export function RepeatPicker({ frequency, interval, days, onFrequency, onInterval, onDays }: {
  frequency: RecurrenceFrequency;
  interval: string;
  days: number[];
  onFrequency: (key: RecurrenceFrequency) => void;
  onInterval: (value: string) => void;
  onDays: (days: number[]) => void;
}) {
  const { palette: p } = useSmartRemind();
  const weekly = frequency === 'weekly';
  const step = Number(interval);
  return (
    <View style={{ gap: 10 }}>
      <Text style={[styles.label, { color: p.textSecondary }]}>重复</Text>
      <Options<RecurrenceFrequency> label="重复周期" options={REPEAT} value={frequency} onChange={onFrequency} />
      {weekly && (
        <View style={styles.days}>
          {ISO_DAYS.map(day => {
            const selected = days.includes(day);
            return (
              <Pressable key={day} accessibilityRole="checkbox" aria-checked={selected}
                accessibilityLabel={'每周' + weekdayName(day)}
                style={({ pressed }) => [styles.day, {
                  backgroundColor: selected ? '#305BE0' : pressed ? p.accentSoft : p.surfaceSoft,
                }]}
                onPress={() => onDays(ISO_DAYS.filter(d => d === day ? !selected : days.includes(d)))}>
                <Text style={{ fontSize: 15, fontWeight: '600', color: selected ? 'white' : p.textSecondary }}>
                  {weekdayName(day)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {(weekly || frequency === 'daily') && (
        <View style={styles.between}>
          <Text style={{ fontSize: 14, color: p.textSecondary }}>重复间隔</Text>
          <View style={styles.inline}>
            <IconButton label="缩短间隔" name="remove-circle-outline" color={p.accent}
              disabled={step <= 1} onPress={() => onInterval(String(step - 1))} />
            <TextInput accessibilityLabel="间隔数值" keyboardType="number-pad" selectTextOnFocus
              maxLength={3} value={interval} onChangeText={v => onInterval(v.replace(/\D/g, ''))}
              style={[styles.interval, { color: p.text, backgroundColor: p.surfaceSoft }]} />
            <Text style={{ color: p.text, fontSize: 15 }}>{weekly ? '周' : '天'}</Text>
            <IconButton label="延长间隔" name="add-circle-outline" color={p.accent}
              disabled={step >= MAX_INTERVAL} onPress={() => onInterval(String(step + 1))} />
          </View>
        </View>
      )}
    </View>
  );
}

export function RepeatPreview({ plan }: { plan: ScheduledRule }) {
  const { now, palette: p } = useSmartRemind();
  const dates = upcomingDates(plan, now, 3);
  if (!dates.length) return null;
  const event = scheduledEvent(plan);
  const rule = recurrenceLabel(plan, event);
  const lead = plan.recurrenceLead;
  const leap = plan.recurrence === 'yearly' && plan.monthlyDay === 29 && event?.getMonth() === 1;
  return (
    <View style={[styles.preview, { backgroundColor: p.accentSoft }]}>
      <View style={styles.inline}>
        <Ionicons name="repeat" size={17} color={p.accent} />
        <Text style={[styles.summary, { color: p.accent }]}>{rule} · 后续提醒</Text>
      </View>
      {dates.map(date => {
        const year = date.getFullYear() === now.getFullYear() ? '' : date.getFullYear() + '年';
        const day = year + (date.getMonth() + 1) + '月' + date.getDate() + '日';
        return (
          <View key={date.toISOString()} style={styles.between}>
            <Text style={[styles.value, { color: p.text }]}>{day}  周{WEEKDAYS[date.getDay()]}</Text>
            <Text style={[styles.value, { color: p.text, fontWeight: '600' }]}>{clockTime(date)}</Text>
          </View>
        );
      })}
      <Text style={[styles.hint, { color: p.textSecondary }]}>
        {lead && event ? '日程时间 ' + clockTime(event) + '，提前 ' + lead + ' 分钟提醒。' : ''}
        {plan.recurrenceClock && '夏令时切换日顺延，之后恢复 ' + plan.recurrenceClock + '。'}
        {leap ? '平年在 2 月 28 日提醒。' : plan.recurrence === 'monthly' && (plan.monthlyDay ?? 0) > 28
          ? '没有该日期的月份会在月底提醒。' : ''}
        完成本次后会安排下一次，也可以跳过本次。
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 15, fontWeight: '600' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' },
  days: { flexDirection: 'row', gap: 5 },
  day: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 40, borderRadius: 11 },
  interval: { width: 52, minHeight: 40, borderRadius: 10, fontSize: 16, fontWeight: '600',
    textAlign: 'center', padding: 0, fontVariant: ['tabular-nums'] },
  preview: { borderRadius: 13, padding: 13, gap: 8 },
  summary: { flexShrink: 1, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  value: { fontSize: 14, lineHeight: 20, fontVariant: ['tabular-nums'] },
  hint: { fontSize: 13, lineHeight: 20 },
});
