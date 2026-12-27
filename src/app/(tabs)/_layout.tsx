import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { Platform } from 'react-native';

import { useSmartRemind } from '@/context/AppContext';

export default function TabsLayout() {
  const { reminders, rules, palette } = useSmartRemind();
  const pendingCount = reminders.filter((r) => r.status === 'pending').length;
  const userLearnedCount = rules.filter(
    (r) => r.enabled && r.origin !== 'preset'
  ).length;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.accent,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarStyle: {
          backgroundColor: palette.tabBarBg,
          borderTopColor: palette.border,
          height: Platform.OS === 'ios' ? 84 : 64,
          paddingTop: 6,
          paddingBottom: Platform.OS === 'ios' ? 24 : 8,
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
            backgroundColor: palette.accent,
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
              name={focused ? 'add-circle' : 'add-circle-outline'}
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
          tabBarBadge: userLearnedCount > 0 ? userLearnedCount : undefined,
          tabBarBadgeStyle: {
            backgroundColor: '#7C3AED',
            fontSize: 10,
            fontWeight: '700',
          },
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
          title: 'AI 与上架',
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
