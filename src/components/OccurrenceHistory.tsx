import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useSmartRemind } from '@/context/AppContext';
import { formatFriendlyDateTime } from '@/services/localNlpEngine';
import { HISTORY_LIMIT } from '@/services/recurrence';
import type { OccurrenceRecord } from '@/types/models';

export function OccurrenceHistory({ history }: { history: OccurrenceRecord[] }) {
  const { now, palette: p } = useSmartRemind();
  const [expanded, setExpanded] = useState(false);
  const done = history.filter(entry => entry.action === 'done').length;
  return (
    <View style={[styles.panel, { backgroundColor: p.surface, borderColor: p.border }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="查看周期记录"
        aria-expanded={expanded} onPress={() => setExpanded(v => !v)} style={styles.heading}>
        <Ionicons name="time-outline" size={19} color={p.textSecondary} />
        <Text style={{ fontWeight: '600', fontSize: 15, color: p.text }}>周期记录</Text>
        <Text style={{ flex: 1, textAlign: 'right', fontSize: 13, color: p.textMuted }}>
          完成 {done} · 跳过 {history.length - done}
        </Text>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={17} color={p.textMuted} />
      </Pressable>
      {expanded && (
        <View style={{ gap: 10, paddingBottom: 5 }}>
          {history.map(({ action, at, due }, index) => {
            const completed = action === 'done';
            const color = completed ? p.green : p.textSecondary;
            return (
              <View key={index} style={[styles.row, { borderColor: p.border }]}>
                <Ionicons name={completed ? 'checkmark-circle' : 'play-skip-forward-circle-outline'}
                  size={20} color={color} />
                <View style={{ gap: 3, flex: 1 }}>
                  <Text style={{ color, fontSize: 14, lineHeight: 20 }}>
                    {formatFriendlyDateTime(new Date(at), now)} {completed ? '完成' : '跳过'}
                  </Text>
                  <Text style={[styles.hint, { color: p.textMuted }]}>
                    计划提醒于{formatFriendlyDateTime(new Date(due), now)}
                  </Text>
                </View>
              </View>
            );
          })}
          <Text style={[styles.hint, { color: p.textMuted }]}>
            每条提醒保留最近 {HISTORY_LIMIT} 次操作。删除提醒也会删除这些记录。
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, paddingHorizontal: 16, paddingVertical: 7, borderRadius: 19 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center', borderTopWidth: 1, paddingTop: 10 },
  hint: { fontSize: 13, lineHeight: 19 },
});
