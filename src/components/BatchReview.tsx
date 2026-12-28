import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionButton } from '@/components/Controls';
import { useSmartRemind } from '@/context/AppContext';
import type { ReviewRow } from '@/services/captureReview';
import { reminderTimeLabel } from '@/services/reminderStore';

export function BatchReview({ rows, onBack, onSaved }: {
  rows: ReviewRow[];
  onBack: () => void;
  onSaved: (ids: string[], unresolved: string) => void;
}) {
  const { palette: p, saveBatch, showToast, now } = useSmartRemind();
  const [selected, setSelected] = useState(() => new Set(rows.flatMap(row => row.item ? [row.index] : [])));
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const chosen = rows.flatMap(r => r.item && selected.has(r.index) ? [r.item] : []);
  const kept = chosen.filter(item => item.status === 'pending').length;
  const duplicates = rows.filter(r => r.duplicate).length;
  const unresolved = rows.filter(r => !r.item && !r.duplicate);
  const toggle = (index: number) => {
    const next = new Set(selected);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    setSelected(next);
  };
  const save = async () => {
    if (saving.current || !chosen.length) return;
    saving.current = true;
    setBusy(true);
    try {
      const items = await saveBatch(chosen);
      onSaved(items.map(item => item.id), unresolved.map(r => r.text).join('\n\n'));
    } catch (e) {
      showToast(e instanceof Error ? e.message : '保存失败，请重试');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  return (
    <View style={[styles.panel, { backgroundColor: p.surface, borderColor: p.border }]}>
      <View style={styles.between}>
        <Text style={{ color: p.text, fontWeight: '700', fontSize: 17 }}>确认导入</Text>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={onBack} disabled={busy}>
          <Text style={{ color: p.accent, fontSize: 14 }}>返回编辑</Text>
        </Pressable>
      </View>
      <Text style={[styles.hint, { color: p.textMuted }]}>
        {rows.length} 条消息，{duplicates} 条重复，{unresolved.length} 条时间待调整。确认前不会写入或安排通知。
      </Text>
      <View style={styles.between}>
        <Text style={{ color: p.textSecondary, fontSize: 14 }}>待办 {kept}　已过滤 {chosen.length - kept}</Text>
        <Pressable accessibilityRole="button" disabled={busy} hitSlop={7}
          onPress={() => {
            const includeIgnored = !chosen.some(item => item.status === 'ignored');
            setSelected(new Set(rows.flatMap(r => r.item && (includeIgnored || r.item.status === 'pending') ? [r.index] : [])));
          }}>
          <Text style={{ color: p.accent, fontSize: 14 }}>
            {chosen.some(item => item.status === 'ignored') ? '仅选待办' : '全选'}
          </Text>
        </Pressable>
      </View>
      {rows.map(({ index, text, item, problem, duplicate }) => {
        const checked = selected.has(index);
        const pending = item?.status === 'pending';
        return (
          <Pressable key={index} disabled={!item || busy} accessibilityRole="checkbox"
            aria-checked={checked} accessibilityLabel={'第 ' + (index + 1) + ' 条'}
            onPress={() => toggle(index)} style={[styles.line, { borderColor: p.border }]}>
            <Ionicons name={!item ? 'remove-circle-outline' : checked ? 'checkbox' : 'square-outline'}
              size={21} color={checked ? p.accent : p.textMuted} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[styles.text, { color: checked ? p.text : p.textMuted }]}>{text}</Text>
              <Text style={[styles.hint, { color: pending ? p.accent : problem && !duplicate ? p.red : p.textMuted }]}>
                {item ? pending ? (item.recurrenceLabel || '提醒') + ' · ' + reminderTimeLabel(item, now)
                  : '过滤 · ' + item.reason : problem}
              </Text>
            </View>
          </Pressable>
        );
      })}
      {unresolved.length > 0 && (
        <Text style={[styles.hint, { color: p.amber }]}>时间待调整的消息会留在输入框，方便继续修改。</Text>
      )}
      <ActionButton label={busy ? '正在保存…' : '确认保存 ' + chosen.length + ' 条'} onPress={save}
        disabled={busy || !chosen.length} icon="checkmark" />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 16, gap: 14, borderRadius: 18, borderWidth: 1 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingTop: 13, borderTopWidth: 1 },
  hint: { fontSize: 13, lineHeight: 20 },
  text: { fontSize: 15, lineHeight: 22 },
});
