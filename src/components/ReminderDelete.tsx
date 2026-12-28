import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionButton, IconButton } from '@/components/Controls';
import { useSmartRemind } from '@/context/AppContext';
import type { ReminderItem } from '@/types/models';

export function ReminderDelete({ item, variant, disabled, onDeleted }: {
  item: ReminderItem;
  variant: 'icon' | 'link' | 'button';
  disabled?: boolean;
  onDeleted?: () => void;
}) {
  const { palette: p, deleteReminder } = useSmartRemind();
  const [confirm, setConfirm] = useState<ReminderItem | null>(null);
  const history = item.occurrenceHistory?.length ?? 0;
  const remove = async () => {
    setConfirm(null);
    if (await deleteReminder(item.id)) onDeleted?.();
  };
  const request = () => item.recurrence || history ? setConfirm(item) : remove();
  const cancel = () => setConfirm(null);
  return (
    <>
      {variant === 'icon' ? (
        <IconButton name="trash-outline" label={'删除 ' + item.title} size={18} color={p.textMuted} onPress={request} />
      ) : variant === 'link' ? (
        <Pressable accessibilityRole="button" style={styles.link} onPress={request}>
          <Text style={{ color: p.red }}>{item.recurrence || history ? '删除整条' : '删除'}</Text>
        </Pressable>
      ) : (
        <ActionButton variant="danger" icon="trash-outline" label={item.recurrence ? '删除整条重复提醒' : '删除记录'}
          disabled={disabled} onPress={request} />
      )}
      {confirm === item && (
        <Modal transparent animationType="fade" onRequestClose={cancel}>
          <View style={styles.scrim}>
            <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: p.surface }]}>
              <Text accessibilityRole="header" style={[styles.heading, { color: p.text }]}>删除整条提醒？</Text>
              <Text numberOfLines={3} style={[styles.title, { color: p.text }]}>{item.title}</Text>
              <Text style={[styles.detail, { color: p.textSecondary }]}>
                {item.recurrence ? '之后不再安排这条提醒。' : ''}
                {history > 0 ? '同时删除 ' + history + ' 条周期记录。' : ''}
                {item.status === 'pending' && item.recurrence ? '只想略过这一次，可以取消后选「跳过本次」。' : ''}
              </Text>
              <View style={styles.actions}>
                <View style={{ flex: 1 }}><ActionButton label="取消" variant="quiet" onPress={cancel} /></View>
                <View style={{ flex: 1 }}><ActionButton label="确认删除" variant="danger" onPress={remove} /></View>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: 39, justifyContent: 'center', paddingHorizontal: 6 },
  scrim: { flex: 1, padding: 22, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center' },
  dialog: { width: '100%', maxWidth: 360, padding: 20, gap: 12, borderRadius: 21 },
  heading: { fontSize: 19, fontWeight: '700' },
  title: { fontSize: 16, lineHeight: 23, fontWeight: '600' },
  detail: { fontSize: 14, lineHeight: 21 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 5 },
});
