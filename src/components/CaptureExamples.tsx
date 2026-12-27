import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SIMULATION_SCENARIOS } from '@/constants/samples';
import { useSmartRemind } from '@/context/AppContext';
import { analyzeWithLocalEngine } from '@/services/localNlpEngine';

export function CaptureExamples() {
  const { palette: p, timing, now, rules } = useSmartRemind();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const examples = useMemo(() => open ? SIMULATION_SCENARIOS.map(example => ({
    ...example, result: analyzeWithLocalEngine({ text: example.text, now }, rules, timing),
  })) : [], [open, now, rules, timing]);
  const kept = examples.filter(example => example.result.keep).length;
  return (
    <View style={[styles.panel, { backgroundColor: p.surface, borderColor: p.border }]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel="预览示例" onPress={() => setOpen(value => !value)} style={styles.row}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[styles.title, { color: p.text }]}>试试 {SIMULATION_SCENARIOS.length} 条示例</Text>
          <Text style={[styles.note, { color: p.textMuted }]}>仅在本机演示，不写入清单，也不发通知。</Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} color={p.textMuted} size={20} />
      </Pressable>
      {open && (
        <Text style={[styles.note, { color: p.accent }]}>
          按当前偏好将保留 {kept} 条，过滤 {examples.length - kept} 条。点开查看原因。
        </Text>
      )}
      {examples.map(example => {
        const active = expanded === example.id;
        const result = example.result;
        return (
          <Pressable key={example.id} accessibilityRole="button" accessibilityState={{ expanded: active }}
            onPress={() => setExpanded(active ? null : example.id)}
            style={{ gap: 6, paddingTop: 12, borderTopColor: p.border, borderTopWidth: 1 }}>
            <View style={styles.row}>
              <Text style={{ flex: 1, fontWeight: '600', fontSize: 14, color: p.text }}>{example.label}</Text>
              <Text style={[styles.note, { color: result.keep ? p.green : p.textMuted }]}>
                {result.keep ? '提醒' : '过滤'}
              </Text>
            </View>
            {active && <>
              <Text style={[styles.note, { color: p.textMuted }]}>
                {result.redactInput ? '[验证码已隐藏]' : example.text}
              </Text>
              <Text style={[styles.note, { color: p.textSecondary }]}>{result.timeLabel} · {result.reason}</Text>
            </>}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 16, gap: 14, borderWidth: 1, borderRadius: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontWeight: '600', fontSize: 16 },
  note: { fontSize: 13, lineHeight: 19 },
});
