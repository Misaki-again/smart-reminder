import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { IconButton, toggleButtonState } from '@/components/Controls';
import { useSmartRemind } from '@/context/AppContext';
import {
  addDays, dayKey, dayLabel, fromLocalTime, minutesFrom, monthGrid, toLocalTime, WEEKDAYS, type LocalTime,
} from '@/services/localCalendar';

function presets(now: Date) {
  const evening = new Date(now);
  evening.setHours(19, 30, 0, 0);
  const morning = addDays(now, 1);
  morning.setHours(9, 0, 0, 0);
  const afternoon = new Date(morning);
  afternoon.setHours(15);
  return [
    { label: '15 分钟后', due: minutesFrom(now, 15) },
    { label: '1 小时后', due: minutesFrom(now, 60) },
    { label: '今晚 19:30', due: evening },
    { label: '明早 09:00', due: morning },
    { label: '明天 15:00', due: afternoon },
  ].filter(p => p.due > now);
}

export function DateTimeField({ value, onChange, after }: {
  value: LocalTime;
  onChange: (time: LocalTime) => void;
  after?: Date;
}) {
  const { now, palette: p } = useSmartRemind();
  const date = fromLocalTime({ day: value.day, hour: '12', minute: '00' }) || now;
  const [month, setMonth] = useState<Date | null>(null);
  const today = dayKey(now);
  const earliest = after && after > now ? after : now;
  const currentMonth = new Date(earliest.getFullYear(), earliest.getMonth(), 1);
  const selectedDay = dayLabel(date, now);
  const open = month !== null;

  const clockField = (field: 'hour' | 'minute') => (
    <TextInput accessibilityLabel={field === 'hour' ? '小时' : '分钟'}
      style={[styles.clock, { color: p.accent, backgroundColor: p.accentSoft }]}
      value={value[field]} placeholder="00" selectTextOnFocus keyboardType="number-pad"
      placeholderTextColor={p.textMuted} maxLength={2}
      onChangeText={text => onChange({ ...value, [field]: text.replace(/\D/g, '') })}
      onBlur={() => {
        if (value[field].length === 1) onChange({ ...value, [field]: '0' + value[field] });
      }} />
  );

  return (
    <View style={{ gap: 10 }}>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" aria-expanded={open}
          accessibilityLabel={'选择日期 ' + value.day}
          onPress={() => {
            Keyboard.dismiss();
            setMonth(open ? null : new Date(date.getFullYear(), date.getMonth(), 1));
          }}
          style={[styles.date, { backgroundColor: p.surfaceSoft }]}>
          <Ionicons name="calendar-outline" size={17} color={p.accent} />
          <View style={styles.dateLabel}>
            {selectedDay.includes('年') && (
              <Text style={[styles.dateText, { color: p.textSecondary }]}>{date.getFullYear()}年</Text>
            )}
            <Text style={[styles.dateText, { color: p.text }]}>{selectedDay.replace(/^\d+年/, '')}</Text>
            <Text style={[styles.dateText, { color: p.textSecondary }]}>周{WEEKDAYS[date.getDay()]}</Text>
          </View>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={p.textMuted} />
        </Pressable>
        <View style={[styles.row, { gap: 3 }]}>
          {clockField('hour')}
          <Text style={{ color: p.text, fontWeight: '700' }}>:</Text>
          {clockField('minute')}
        </View>
      </View>

      {month && (
        <View style={[styles.calendar, { borderColor: p.border }]}>
          <View style={styles.row}>
            <IconButton name="chevron-back" label="上个月" disabled={month <= currentMonth}
              onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} />
            <Pressable accessibilityRole="button" accessibilityLabel={after ? '回到最早可选月份' : '回到本月'}
              onPress={() => setMonth(currentMonth)}>
              <Text style={{ fontSize: 16, fontWeight: '600', color: p.text }}>
                {month.getFullYear()} 年 {month.getMonth() + 1} 月
              </Text>
            </Pressable>
            <IconButton name="chevron-forward" label="下个月"
              onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} />
          </View>
          <View style={styles.grid}>
            {['一', '二', '三', '四', '五', '六', '日'].map(d => (
              <Text key={d} style={[styles.weekday, { color: p.textMuted }]}>{d}</Text>
            ))}
            {monthGrid(month).map(d => {
              const key = dayKey(d);
              if (d.getMonth() !== month.getMonth()) return <View key={key} style={styles.cell} />;
              const selected = value.day === key;
              const disabled = key < dayKey(earliest);
              return (
                <Pressable accessibilityLabel={key} accessibilityRole="button" {...toggleButtonState(selected)}
                  key={key} disabled={disabled} style={styles.cell}
                  onPress={() => { onChange({ ...value, day: key }); setMonth(null); }}>
                  <Text style={[styles.day, {
                    color: selected ? 'white' : today === key ? p.accent : p.text,
                    backgroundColor: selected ? '#305BE0' : today === key ? p.accentSoft : undefined,
                    opacity: disabled ? 0.28 : 1,
                  }]}>{d.getDate()}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      {!after && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {presets(now).map(({ label, due }) => (
          <Pressable key={label} accessibilityRole="button"
            style={[styles.preset, { borderColor: p.borderStrong }]}
            onPress={() => { onChange(toLocalTime(due)); setMonth(null); }}>
            <Text style={{ color: p.textSecondary, fontSize: 13, fontWeight: '500' }}>{label}</Text>
          </Pressable>
        ))}
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  date: { flex: 1, minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderRadius: 12, gap: 6, paddingHorizontal: 6, paddingVertical: 5 },
  dateLabel: { flexShrink: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 4 },
  dateText: { fontSize: 14, lineHeight: 18, fontWeight: '600' },
  clock: { width: 46, minHeight: 46, borderRadius: 12, fontWeight: '600', textAlign: 'center', fontSize: 20,
    fontVariant: ['tabular-nums'], padding: 0 },
  preset: { minHeight: 38, paddingHorizontal: 9, flexGrow: 1, alignItems: 'center', borderRadius: 10, borderWidth: 1, justifyContent: 'center' },
  calendar: { paddingBottom: 8, borderRadius: 14, borderWidth: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: '14.2857%', textAlign: 'center', fontSize: 12, lineHeight: 30 },
  cell: { width: '14.2857%', alignItems: 'center', justifyContent: 'center', height: 40 },
  day: { width: 34, height: 34, borderRadius: 17, textAlign: 'center', lineHeight: 34, overflow: 'hidden', fontSize: 15 },
});
