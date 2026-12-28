import { useState } from 'react';
import { Text, View } from 'react-native';

import { ActionButton } from '@/components/Controls';
import { DateTimeField } from '@/components/DateTimeField';
import { useSmartRemind } from '@/context/AppContext';
import { addDays, fromLocalTime, minutesFrom, toLocalTime } from '@/services/localCalendar';
import { formatFriendlyDateTime } from '@/services/localNlpEngine';
import { followingOccurrence } from '@/services/recurrence';
import { postpone } from '@/services/reminderEdits';
import type { ReminderItem } from '@/types/models';

export function SnoozePicker({ item, onCancel, onSaved }: {
  item: ReminderItem;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { palette: p, now, snoozeToDate } = useSmartRemind();
  const due = new Date(item.remindAt || '');
  const [time, setTime] = useState(() => toLocalTime(due > now ? addDays(due, 1) : minutesFrom(now, 60)));
  const [saving, setSaving] = useState(false);
  const date = fromLocalTime(time);
  const moved = date && postpone(item, date, now);
  const next = moved && item.recurrence ? followingOccurrence(moved, now) : null;
  const save = async () => {
    if (!date || !moved || saving) return;
    setSaving(true);
    try {
      if (await snoozeToDate(item.id, date)) onSaved();
    } finally {
      setSaving(false);
    }
  };
  return (
    <View style={{ gap: 10, paddingBottom: 8 }}>
      <DateTimeField value={time} onChange={setTime} after={due} />
      {!moved ? (
        <Text accessibilityRole="alert" style={{ color: p.red, fontSize: 13 }}>
          {date ? '请选择晚于原提醒和当前时间的日期' : '请检查日期和时间，使用 24 小时制'}
        </Text>
      ) : next ? (
        <Text style={{ color: p.textSecondary, fontSize: 13, lineHeight: 19 }}>
          完成本次后，下一次预计在{formatFriendlyDateTime(new Date(next.remindAt), now)}。
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <ActionButton label="取消" variant="quiet" onPress={onCancel} disabled={saving} />
        </View>
        <View style={{ flex: 1.5 }}>
          <ActionButton label={saving ? '保存中…' : '确认延后'} onPress={save} disabled={!moved || saving} />
        </View>
      </View>
    </View>
  );
}
