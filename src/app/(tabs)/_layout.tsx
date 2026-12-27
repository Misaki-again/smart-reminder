import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSmartRemind } from '@/context/AppContext';

export default function TabsLayout() {
  const { bottom } = useSafeAreaInsets();
  const { reminders, palette } = useSmartRemind();
  const pendingCount = reminders.filter((r) => r.status === 'pending').length;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarStyle: {
          backgroundColor: palette.tabBarBg,
          borderTopColor: palette.border,
          height: 56 + Math.max(bottom, 8),
          paddingTop: 6,
          paddingBottom: Math.max(bottom, 8),
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: '提醒',
          tabBarBadge: pendingCount > 0 ? pendingCount : undefined,
          tabBarBadgeStyle: {
            backgroundColor: '#305BE0',
            fontSize: 10,
            fontWeight: '700',
          },
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'notifications' : 'notifications-outline'}
              size={22}
              color={typeof color === 'string' ? color : palette.accent}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="capture"
        options={{
          title: '智能捕获',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'scan-circle' : 'scan-circle-outline'}
              size={24}
              color={typeof color === 'string' ? color : palette.accent}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="memory"
        options={{
          title: '偏好记忆',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'sparkles' : 'sparkles-outline'}
              size={22}
              color={typeof color === 'string' ? color : palette.accent}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: '设置',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'settings' : 'settings-outline'}
              size={22}
              color={typeof color === 'string' ? color : palette.accent}
            />
          ),
        }}
      />
    </Tabs>
  );
}
