import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useSmartRemind } from '@/context/AppContext';
import type { OccurrenceView } from '@/services/agenda';
import { clockTime } from '@/services/localCalendar';
import { formatFriendlyDateTime } from '@/services/localNlpEngine';

/** Projections and past completions are read-only links, never an action on the current alert. */
export function OccurrenceCard({ entry }: { entry: OccurrenceView }) {
  const { palette: p, now } = useSmartRemind();
  const router = useRouter();
  const forecast = entry.kind === 'forecast';
  const { series } = entry;
  const color = forecast ? p.purple : p.green;
  const due = new Date(entry.due);
  const primary = forecast ? '预计 ' + clockTime(due)
    : formatFriendlyDateTime(new Date(entry.completedAt), now) + ' 完成';
  const detail = forecast ? series.recurrenceLabel : '原定' + formatFriendlyDateTime(due, now);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[primary, series.title, '查看原提醒'].join('，')}
      onPress={() => router.push({ pathname: '/reminder/[id]', params: { id: series.id } })}
      style={({ pressed }) => [styles.card, { backgroundColor: p.surface, borderColor: p.border,
        borderStyle: forecast ? 'dashed' : 'solid', opacity: pressed ? 0.7 : 1 }]}>
      <Ionicons name={forecast ? 'repeat-outline' : 'checkmark-circle'} color={color} size={22} />
      <View style={styles.body}>
        <Text numberOfLines={2} style={[styles.title, { color: forecast ? p.text : p.textSecondary }]}>
          {series.title}
        </Text>
        <View style={styles.details}>
          <Text style={[styles.text, { color, fontWeight: '600' }]}>{primary}</Text>
          <Text style={[styles.text, { color: p.textMuted }]}>{detail || '重复提醒'}</Text>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={16} color={p.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 17, borderWidth: 1, marginBottom: 9, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  body: { flex: 1, gap: 4 },
  title: { fontSize: 16, fontWeight: '600', lineHeight: 23 },
  details: { flexDirection: 'row', columnGap: 9, flexWrap: 'wrap' },
  text: { fontSize: 13, lineHeight: 19, fontVariant: ['tabular-nums'] },
});
