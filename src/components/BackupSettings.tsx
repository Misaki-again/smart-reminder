import React, { useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Switch, Text, View } from 'react-native';

import { ActionButton } from '@/components/Controls';
import { useSmartRemind } from '@/context/AppContext';
import { makeBackup, planImport, type Backup, type ImportOptions } from '@/services/backup';
import { chooseBackupFile, exportBackupFile } from '@/services/backupFiles';
import { dayKey, clockTime } from '@/services/localCalendar';

function defaults(): ImportOptions {
  return { rules: false, timing: false, notifications: false };
}

export function BackupSettings() {
  const { palette: p, now, reminders, rules, timing, importBackup } = useSmartRemind();
  const [backup, setBackup] = useState<Backup | null>(null);
  const [options, setOptions] = useState<ImportOptions>(defaults);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const plan = useMemo(() => backup && planImport(backup, reminders, rules, now), [backup, reminders, rules, now]);
  const exported = backup && new Date(backup.exportedAt);
  const canImport = plan && (plan.reminders.length || (options.rules && plan.preferenceRules.length) ||
    (options.timing && backup?.timingPreferences));
  const run = async (mode: 'choose' | 'export' | 'restore') => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      if (mode === 'choose') {
        const data = await chooseBackupFile();
        setOptions(defaults());
        setBackup(data);
      } else if (mode === 'export') {
        await exportBackupFile(makeBackup(reminders, rules, timing));
        if (Platform.OS === 'web') setFeedback({ text: '已请求下载 JSON 文件，请妥善保管。' });
      } else if (backup && canImport) {
        const message = await importBackup(backup, options);
        setFeedback({ text: message });
        setBackup(null);
      }
    } catch (e) {
      const reason = mode === 'choose' ? '无法打开备份文件' : mode === 'export' ? '导出失败' : '导入失败，请检查本机存储空间';
      const text = mode === 'choose' && e instanceof Error && /备份|JSON/.test(e.message) ? e.message : reason;
      setFeedback({ text, error: true });
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  const option = (key: keyof ImportOptions, label: string) => (
    <View style={[styles.row, { justifyContent: 'space-between' }]}>
      <Text style={{ color: p.text, fontSize: 14, flex: 1 }}>{label}</Text>
      <Switch accessibilityLabel={label} disabled={busy} value={options[key]}
        onValueChange={value => setOptions(current => ({ ...current, [key]: value }))} />
    </View>
  );
  const note = [styles.note, { color: p.textMuted }];
  return (
    <View style={{ gap: 12 }}>
      <Text style={[styles.title, { color: p.text }]}>备份与迁移</Text>
      {backup && plan && exported ? (
        <View style={{ gap: 12 }}>
          <View style={[styles.summary, { backgroundColor: p.surfaceSoft }]}>
            <Text style={note}>备份于 {dayKey(exported)} {clockTime(exported)}</Text>
            <Text style={{ fontSize: 16, fontWeight: '600', color: p.text }}>可新增 {plan.reminders.length} 条记录</Text>
            <Text style={note}>含 {plan.overdue} 条已逾期待办。跳过 {plan.skippedReminders} 条重复记录和 {plan.skippedRules} 条已有规则。</Text>
          </View>
          {plan.preferenceRules.length > 0 && option('rules', '合并 ' + plan.preferenceRules.length + ' 条新规则')}
          {!!backup.timingPreferences && option('timing', '采用备份中的作息和外观')}
          {Platform.OS !== 'web' && timing.autoSchedulePush && plan.future > 0 &&
            option('notifications', '为 ' + plan.future + ' 条未来待办安排通知')}
          <Text style={note}>同一编号保留本机版本。只导入可信文件，新增规则可能影响之后的过滤和云端分析。原有通知和隐私开关保持不变。</Text>
          <View style={styles.row}>
            <View style={{ flex: 1 }}><ActionButton label="取消导入" variant="quiet" disabled={busy}
              onPress={() => { setBackup(null); setFeedback(null); }} /></View>
            <View style={{ flex: 1 }}><ActionButton label={busy ? '导入中…' : '确认导入'} disabled={busy || !canImport}
              onPress={() => run('restore')} /></View>
          </View>
        </View>
      ) : (
        <>
          <Text style={note}>JSON 明文文件包含消息原文和偏好，不含 API 密钥和截图。请存到可信位置。</Text>
          <View style={styles.row}>
            <View style={{ flex: 1 }}><ActionButton label="导出备份" variant="quiet" icon="share-outline"
              disabled={busy} onPress={() => run('export')} /></View>
            <View style={{ flex: 1 }}><ActionButton label="导入备份" variant="secondary" icon="download-outline"
              disabled={busy} onPress={() => run('choose')} /></View>
          </View>
        </>
      )}
      {!!feedback && <Text accessibilityRole="alert" style={[styles.note, { color: feedback.error ? p.red : p.textSecondary }]}>
        {feedback.text}
      </Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '700', marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  note: { fontSize: 13, lineHeight: 20 },
  summary: { padding: 13, borderRadius: 13, gap: 5 },
});
