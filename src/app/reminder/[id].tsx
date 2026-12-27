import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton } from '@/components/Controls';
import { ReminderEditor } from '@/components/ReminderEditor';
import { useSmartRemind } from '@/context/AppContext';

export default function ReminderDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { reminders, palette, deleteReminder } = useSmartRemind();
  const router = useRouter();
  const item = reminders.find(r => r.id === id);
  if (item && item.rawText !== '[验证码已隐藏]') {
    return <ReminderEditor key={item.id + item.remindAt + item.status} item={item} />;
  }
  const close = () => router.canGoBack() ? router.back() : router.replace('/');
  return (
    <SafeAreaView style={{ flex: 1, padding: 24, justifyContent: 'center', gap: 16 }}>
      <Text style={{ textAlign: 'center', color: palette.text }}>
        {item ? '验证码已在本机隐藏，无法恢复为提醒。' : '这条提醒已删除或不存在'}
      </Text>
      {item && <ActionButton label="删除记录" variant="danger" onPress={async () => {
        await deleteReminder(item.id);
        close();
      }} />}
      <ActionButton label="返回" onPress={close} />
    </SafeAreaView>
  );
}
