import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { AppState, Linking, Platform, StyleSheet, Switch, Text, View } from 'react-native';

import { ActionButton } from '@/components/Controls';
import { useSmartRemind } from '@/context/AppContext';
import { readNotificationPermission, sendTestNotification } from '@/services/nativeBridge';

export function NotificationSettings() {
  const { timing, updateTiming, repairNotifications, showToast, palette: p } = useSmartRemind();
  const [permission, setPermission] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const web = Platform.OS === 'web';

  useEffect(() => {
    let active = true;
    const refresh = () => readNotificationPermission().then(result => {
      if (active) setPermission(result);
    });
    void refresh();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
    });
    return () => { active = false; sub.remove(); };
  }, []);

  const run = async (mode: 'test' | 'repair') => {
    if (busy) return;
    setBusy(true);
    try {
      if (mode === 'repair') await repairNotifications();
      else showToast((await sendTestNotification()).message);
      setPermission(await readNotificationPermission());
    } catch {
      showToast('无法访问系统通知，请检查权限');
    } finally {
      setBusy(false);
    }
  };
  const granted = permission === 'granted';
  const denied = permission === 'denied';
  const description = [styles.note, { color: p.textMuted }];
  return (
    <View style={[styles.panel, { backgroundColor: p.surface, borderColor: p.border }]}>
      <View style={styles.row}>
        <Ionicons name="notifications-outline" size={20} color={p.accent} />
        <Text style={[styles.title, { color: p.text, flex: 1 }]}>通知</Text>
        <Text style={{ fontSize: 13, color: granted ? p.green : denied ? p.red : p.textMuted }}>
          {web ? '网页预览' : granted ? '已允许' : denied ? '未允许' :
            permission === 'unavailable' ? '不可用' : '尚未请求权限'}
        </Text>
      </View>
      {web ? (
        <Text style={description}>网页可以测试浏览器通知。定时提醒、通知操作和锁屏隐私设置需在手机 App 中使用。</Text>
      ) : (
        <>
          <View style={styles.row}>
            <View style={styles.column}>
              <Text style={[styles.label, { color: p.text }]}>自动安排通知</Text>
              <Text style={description}>新建和改期时安排通知。关闭后不会取消已经安排的通知。</Text>
            </View>
            <Switch accessibilityLabel="自动安排通知" value={timing.autoSchedulePush}
              onValueChange={autoSchedulePush => updateTiming({ autoSchedulePush })} />
          </View>
          <View style={styles.row}>
            <View style={styles.column}>
              <Text style={[styles.label, { color: p.text }]}>通知隐藏内容</Text>
              <Text style={description}>新通知仅提示时间到了。点下方检查按钮可将此设置应用到已安排的通知。</Text>
            </View>
            <Switch accessibilityLabel="通知隐藏内容" value={timing.hideNotificationDetails}
              onValueChange={hideNotificationDetails => updateTiming({ hideNotificationDetails })} />
          </View>
          {denied && <ActionButton label="打开系统设置" variant="secondary" icon="settings-outline"
            onPress={() => Linking.openSettings().catch(() => showToast('请手动打开系统设置'))} />}
          <ActionButton label={busy ? '正在检查…' : '检查并补排通知'} icon="refresh-outline" variant="secondary"
            disabled={busy || denied || !timing.autoSchedulePush} onPress={() => run('repair')} />
          <Text style={description}>只检查未来的待办。已导出的系统提醒和日历副本需在系统中单独修改。</Text>
        </>
      )}
      <ActionButton label={web ? '测试浏览器通知' : '发送测试通知'} icon="paper-plane-outline" variant="quiet"
        onPress={() => run('test')} disabled={busy || denied} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderRadius: 18, padding: 16, gap: 13, borderWidth: 1 },
  title: { fontWeight: '700', fontSize: 17 },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  label: { fontSize: 15, fontWeight: '600' },
  column: { flex: 1, gap: 5 },
  note: { fontSize: 13, lineHeight: 20 },
});
