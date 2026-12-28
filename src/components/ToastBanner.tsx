import { useSegments } from 'expo-router';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSmartRemind } from '@/context/AppContext';

export function ToastBanner() {
  const { toast, palette } = useSmartRemind();
  const insets = useSafeAreaInsets();
  const [route] = useSegments();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const show = Keyboard.addListener('keyboardWillShow', event => setKeyboardHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardWillHide', () => setKeyboardHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  if (!toast) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        { bottom: Math.max(keyboardHeight, (route === '(tabs)' ? 56 : 0) + Math.max(insets.bottom, 8)) + 12 },
      ]}>
      <View
        style={[
          styles.pill,
          { backgroundColor: palette.toastBg, borderColor: palette.borderStrong },
        ]}>
        <Text accessibilityLiveRegion="polite" style={[styles.text, { color: palette.toastText }]} numberOfLines={3}>
          {toast.message}
        </Text>
        {toast.onUndo && (
          <Pressable accessibilityRole="button" onPress={toast.onUndo} style={styles.undoBtn} hitSlop={4}>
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
    maxWidth: 500,
    marginHorizontal: 'auto',
    zIndex: 999,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 7,
    minHeight: 48,
    borderRadius: 20,
    maxWidth: '100%',
    alignSelf: 'center',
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
    backgroundColor: '#305BE0',
    minHeight: 36,
    justifyContent: 'center',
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
