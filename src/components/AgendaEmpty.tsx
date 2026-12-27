import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionButton } from '@/components/Controls';
import { QUICK_ENTRIES } from '@/constants/quickEntries';
import { useSmartRemind } from '@/context/AppContext';
import type { ReminderStatus } from '@/types/models';

export function AgendaEmpty({ status, day, filtered, reset, create }: {
  status: ReminderStatus;
  day?: string;
  filtered: boolean;
  reset: () => void;
  create: () => void;
}) {
  const { palette: p, reminders } = useSmartRemind();
  const router = useRouter();
  const initial = !reminders.length && status === 'pending' && !filtered;
  const title = filtered ? (day ? '这天还没有安排' : '没有符合条件的提醒')
    : status === 'done' ? '还没有完成记录' : status === 'ignored' ? '还没有过滤记录'
    : initial ? '记下第一件事' : '待办都处理好了';
  const hint = filtered ? '' : status === 'done' ? '轻点提醒左侧的圆圈，就能完成一件事。'
    : status === 'ignored' ? '被过滤的消息会显示在这里，方便找回。'
    : initial ? '写一句话，或从聊天消息里提取时间。' : '有新安排时，点右上角新建。';
  const colors = [p.accent, p.amber, p.green];
  const fills = [p.accentSoft, p.amberSoft, p.greenSoft];

  return (
    <View style={{ paddingTop: 20, gap: 22 }}>
      <View style={styles.intro}>
        <View style={[styles.mark, { backgroundColor: p.accentSoft }]}>
          <Ionicons name={initial ? 'notifications-outline' : filtered ? 'search' :
            status === 'ignored' ? 'shield-checkmark-outline' : 'checkmark-done-outline'} size={33} color={p.accent} />
          {initial && <View style={[styles.check, { borderColor: p.bg }]}>
            <Ionicons name="checkmark" size={16} color="white" />
          </View>}
        </View>
        <Text style={[styles.title, { color: p.text }]}>{title}</Text>
        {!!hint && <Text style={[styles.hint, { color: p.textMuted }]}>{hint}</Text>}
      </View>
      {initial && (
        <View style={{ gap: 21 }}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}><ActionButton label="新建提醒" icon="add" onPress={create} /></View>
            <View style={{ flex: 1 }}><ActionButton label="粘贴消息" variant="secondary" icon="clipboard-outline"
              onPress={() => router.push('/capture')} /></View>
          </View>
          <View style={{ gap: 10 }}>
            <Text style={[styles.section, { color: p.textSecondary }]}>试试这些常用提醒</Text>
            <View style={[styles.templates, { backgroundColor: p.surface, borderColor: p.border }]}>
              {QUICK_ENTRIES.map((entry, index) => (
                <Pressable accessibilityRole="button" accessibilityLabel={'试用 ' + entry.title} key={entry.id}
                  style={({ pressed }) => [styles.template, { opacity: pressed ? 0.6 : 1 }]}
                  onPress={() => router.push({ pathname: '/new', params: { template: entry.id } })}>
                  <View style={[styles.symbol, { backgroundColor: fills[index] }]}>
                    <Ionicons name={entry.icon} size={19} color={colors[index]} />
                  </View>
                  <View style={[styles.description, { borderColor: p.border, borderTopWidth: index ? 1 : 0 }]}>
                    <Text style={{ color: p.text, fontWeight: '600', fontSize: 15 }}>{entry.title}</Text>
                    <Text style={{ color: p.textMuted, flex: 1, textAlign: 'right', fontSize: 13 }}>{entry.when}</Text>
                    <Ionicons name="chevron-forward" size={16} color={p.textMuted} />
                  </View>
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      )}
      {filtered && <View style={styles.row}>
        <View style={{ flex: 1 }}><ActionButton label="清除筛选" onPress={reset} variant="secondary" /></View>
        {day && <View style={{ flex: 1 }}><ActionButton label="为这天新建" icon="add" onPress={create} /></View>}
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { alignItems: 'center', gap: 7, paddingTop: 6 },
  title: { fontSize: 21, lineHeight: 30, fontWeight: '700' },
  hint: { fontSize: 14, textAlign: 'center', lineHeight: 21 },
  mark: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center', borderRadius: 22, marginBottom: 5 },
  check: { position: 'absolute', bottom: -3, right: -5, width: 26, height: 26, borderRadius: 13,
    backgroundColor: '#149471', borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', gap: 10 },
  section: { fontWeight: '600', fontSize: 14, marginLeft: 2 },
  templates: { borderRadius: 18, borderWidth: 1, paddingHorizontal: 14 },
  template: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  description: { flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 55, flex: 1 },
  symbol: { width: 33, height: 33, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
});
