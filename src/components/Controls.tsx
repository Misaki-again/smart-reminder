import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { useSmartRemind } from '@/context/AppContext';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

// Web buttons expose the toggle state as aria-pressed. Native buttons use selected.
export function toggleButtonState(selected: boolean) {
  return Platform.OS === 'web' ? { 'aria-pressed': selected } : { accessibilityState: { selected } };
}

export function IconButton({ name, label, onPress, color, background, size = 22, disabled }: {
  name: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  background?: string;
  size?: number;
  disabled?: boolean;
}) {
  const { palette } = useSmartRemind();
  return (
    <Pressable accessibilityLabel={label} accessibilityRole="button" disabled={disabled}
      hitSlop={3} onPress={onPress}
      style={({ pressed }) => [styles.icon, { backgroundColor: background, opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }]}>
      <Ionicons name={name} size={size} color={color ?? palette.text} />
    </Pressable>
  );
}

export function Options<T extends string>({ options, value, onChange, label }: {
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
  label: string;
}) {
  const { palette } = useSmartRemind();
  return (
    <View style={[styles.options, { backgroundColor: palette.surfaceSoft }]} accessibilityLabel={label}>
      {options.map(option => {
        const active = option.key === value;
        return (
          <Pressable key={option.key} onPress={() => onChange(option.key)}
            accessibilityRole="button" {...toggleButtonState(active)}
            style={({ pressed }) => [styles.option, {
              backgroundColor: active ? palette.surface : pressed ? palette.accentSoft : 'transparent',
              borderColor: active ? palette.border : 'transparent',
            }]}>
            <Text style={{ fontSize: 13, textAlign: 'center', color: active ? palette.accent : palette.textSecondary,
              fontWeight: active ? '700' : '500' }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ActionButton({ label, icon, onPress, disabled, variant = 'primary' }: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
}) {
  const { palette } = useSmartRemind();
  const color = { primary: '#FFFFFF', secondary: palette.accent, quiet: palette.textSecondary, danger: palette.red }[variant];
  const backgroundColor = {
    primary: palette.mode === 'dark' ? '#305BE0' : palette.accent,
    secondary: palette.accentSoft, quiet: palette.surfaceSoft, danger: palette.redSoft,
  }[variant];
  return (
    <Pressable disabled={disabled} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [styles.button, { backgroundColor, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}>
      {icon && <Ionicons name={icon} color={color} size={18} />}
      <Text style={{ fontWeight: '600', fontSize: 15, color, flexShrink: 1 }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  icon: { height: 40, width: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  options: { flexDirection: 'row', padding: 3, borderRadius: 13 },
  option: { flex: 1, minHeight: 37, borderWidth: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  button: { minHeight: 46, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, gap: 7,
    flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
});
