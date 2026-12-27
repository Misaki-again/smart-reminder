import React from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { Options } from '@/components/Controls';
import { useSmartRemind } from '@/context/AppContext';
import { twoDigits } from '@/services/localCalendar';

function NumberOptions({ label, values, current, format, change }: {
  label: string;
  values: number[];
  current: number;
  format: (value: number) => string;
  change: (value: number) => void;
}) {
  const { palette } = useSmartRemind();
  const choices = values.includes(current) ? values : [...values, current].sort((a, b) => a - b);
  return (
    <View style={{ gap: 9 }}>
      <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
      <Options label={label} value={String(current)} options={choices.map(n => ({ key: String(n), label: format(n) }))}
        onChange={value => change(Number(value))} />
    </View>
  );
}

export function TimingSettings() {
  const { timing, palette: p, updateTiming } = useSmartRemind();
  const panel = [styles.panel, { borderColor: p.border, backgroundColor: p.surface }];
  const note = [styles.note, { color: p.textMuted }];
  const hourLabel = (n: number) => twoDigits(n) + ':00';
  const halfHour = (n: number) => twoDigits(n) + ':30';
  return (
    <>
      <View style={panel}>
        <NumberOptions label="快递默认提醒时间" values={[1050, 1110, 1170, 1230]}
          current={timing.parcelDefaultHour * 60 + timing.parcelDefaultMinute}
          format={n => twoDigits(Math.floor(n / 60)) + ':' + twoDigits(n % 60)}
          change={n => updateTiming({ parcelDefaultHour: Math.floor(n / 60), parcelDefaultMinute: n % 60 })} />
        <NumberOptions label="会议提前多久提醒" values={[0, 10, 15, 30, 60]} current={timing.meetingLeadMinutes}
          format={n => n ? n + ' 分' : '准时'} change={meetingLeadMinutes => updateTiming({ meetingLeadMinutes })} />
        <NumberOptions label="账单默认提醒时间" values={[8, 9, 10, 11]} current={timing.billRemindHour}
          format={hourLabel} change={billRemindHour => updateTiming({ billRemindHour })} />
        <Text style={note}>用于之后捕获的消息。已经保存的提醒和手动指定的时间保持不变。</Text>
      </View>
      <View style={panel}>
        <View style={styles.row}>
          <Text style={[styles.label, { color: p.text }]}>夜间免打扰</Text>
          <Switch accessibilityLabel="夜间免打扰" value={timing.quietHoursEnabled}
            onValueChange={quietHoursEnabled => updateTiming({ quietHoursEnabled })} />
        </View>
        {timing.quietHoursEnabled && <>
          <NumberOptions label="开始" values={[21, 22, 23]} current={timing.quietStartHour}
            format={hourLabel} change={quietStartHour => updateTiming({ quietStartHour })} />
          <NumberOptions label="顺延至次日" values={[7, 8, 9]} current={timing.quietEndHour}
            format={halfHour} change={quietEndHour => updateTiming({ quietEndHour })} />
        </>}
        <Text style={note}>夜间自动估算的普通提醒会顺延。紧急事项和手动指定的时间不受影响。</Text>
      </View>
      <View style={panel}>
        <View style={styles.row}>
          <Text style={[styles.label, { color: p.text }]}>回到应用时检查剪贴板</Text>
          <Switch accessibilityLabel="回到应用时检查剪贴板" value={timing.autoDetectClipboard}
            onValueChange={autoDetectClipboard => updateTiming({ autoDetectClipboard })} />
        </View>
        <Text style={note}>在首页预览刚复制的文字，点“分析剪贴板内容”后才会提交。忽略的文字只在本次使用期间保留。</Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: 1, padding: 16, borderRadius: 19, gap: 16 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  label: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  note: { fontSize: 13, lineHeight: 20 },
});
