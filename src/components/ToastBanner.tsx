import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSmartRemind } from '@/context/AppContext';

export function ToastBanner() {
  const { toast, palette } = useSmartRemind();
  const insets = useSafeAreaInsets();

  if (!toast) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        { top: Math.max(insets.top + 8, Platform.OS === 'web' ? 18 : 48) },
      ]}>
      <View
        style={[
          styles.pill,
          { backgroundColor: palette.toastBg, borderColor: palette.borderStrong },
        ]}>
        <Text style={[styles.text, { color: palette.toastText }]} numberOfLines={2}>
          {toast.message}
        </Text>
        {toast.onUndo && (
          <Pressable onPress={toast.onUndo} style={styles.undoBtn}>
            <Text style={styles.undoText}>{toast.undoLabel || '撤销'}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 999,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 999,
    maxWidth: 500,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 8,
  },
  text: {
    flexShrink: 1,
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 19,
  },
  undoBtn: {
    backgroundColor: '#3B82F6',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  undoText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});
