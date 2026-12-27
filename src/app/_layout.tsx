import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, Button, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ToastBanner } from '@/components/ToastBanner';
import { AppProvider, useSmartRemind } from '@/context/AppContext';

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const { ready, loadFailed, retryLoad, themeMode, palette } = useSmartRemind();

  useEffect(() => {
    if (ready || loadFailed) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [ready, loadFailed]);

  // No editable screens or deep-link captures until the saved data is available.
  if (!ready) {
    return (
      <View style={{ flex: 1, padding: 28, justifyContent: 'center', gap: 16, backgroundColor: palette.bg }}>
        {loadFailed ? (
          <>
            <Text style={{ color: palette.text, textAlign: 'center' }}>
              无法读取本地数据。已暂停写入以保护原有记录，请检查设备存储后重试。
            </Text>
            <Button title="重新读取" onPress={retryLoad} />
          </>
        ) : <ActivityIndicator color={palette.accent} />}
      </View>
    );
  }

  return (
    <>
      <StatusBar style={themeMode === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: palette.bg },
        }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="new" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="reminder/[id]" options={{ animation: 'slide_from_bottom' }} />
      </Stack>
      <ToastBanner />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <RootNavigator />
      </AppProvider>
    </SafeAreaProvider>
  );
}
