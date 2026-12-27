import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackupSettings } from '@/components/BackupSettings';
import { NotificationSettings } from '@/components/NotificationSettings';
import { RecognitionSettings } from '@/components/RecognitionSettings';
import { useSmartRemind } from '@/context/AppContext';
import { copyToClipboard } from '@/services/nativeBridge';
import type { ThemePreference } from '@/types/models';

const THEME_OPTIONS: { key: ThemePreference; label: string }[] = [
  { key: 'system', label: '跟随系统' },
  { key: 'light', label: '浅色模式' },
  { key: 'dark', label: '深色模式' },
];

const SHORTCUT_DEEP_LINK = 'smartreminder://capture?source=快捷指令&text=';

export default function SettingsScreen() {
  const { timing, palette, updateTiming, showToast } = useSmartRemind();
  const handleCopyDeepLink = async () => {
    const ok = await copyToClipboard(SHORTCUT_DEEP_LINK);
    showToast(ok ? '已复制 Smart Reminder 快捷指令地址' : '复制失败，请允许访问剪贴板或手动选择地址');
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.container}>
          <Text style={[styles.subtitle, { color: palette.textMuted }]}>
            Smart Reminder
          </Text>
          <Text style={[styles.headerTitle, { color: palette.text }]}>
            设置
          </Text>

          <View style={{ marginBottom: 14 }}><NotificationSettings /></View>
          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              外观主题
            </Text>
            <View
              style={[
                styles.themeRow,
                { backgroundColor: palette.segmentedBg },
              ]}>
              {THEME_OPTIONS.map((opt) => {
                const active = timing.themePreference === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => updateTiming({ themePreference: opt.key })}
                    style={[
                      styles.themeBtn,
                      active && { backgroundColor: palette.surface },
                    ]}>
                    <Text
                      style={[
                        styles.themeBtnText,
                        {
                          color: active ? palette.text : palette.textMuted,
                          fontWeight: active ? '700' : '600',
                        },
                      ]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={{ borderTopWidth: 1, borderColor: palette.border, marginTop: 16, paddingTop: 8 }}>
              <BackupSettings />
            </View>
          </View>

          <RecognitionSettings />

          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              iPhone 快捷指令
            </Text>
            <Text style={[styles.sectionSub, { color: palette.textMuted }]}>
              安装独立 App 后，可以用系统快捷指令把短信或识别出的文字交给智能捕获。
            </Text>

            <View
              style={[styles.urlBox, { backgroundColor: palette.surfaceSoft }]}>
              <Text
                style={[styles.urlCode, { color: palette.text }]}
                selectable>
                {SHORTCUT_DEEP_LINK}
              </Text>
              <Pressable
                onPress={handleCopyDeepLink}
                style={[styles.copyUrlBtn, { backgroundColor: palette.accent }]}>
                <Text style={styles.copyUrlText}>复制地址</Text>
              </Pressable>
            </View>

            <View
              style={[
                styles.stepItem,
                { backgroundColor: palette.surfaceSoft },
              ]}>
              <Text style={[styles.stepBadge, { color: palette.text }]}>
                从短信导入
              </Text>
              <Text style={[styles.stepText, { color: palette.textSecondary }]}>
                在「快捷指令」中创建指定发件人的信息自动化。将输入文字进行 URL 编码，拼接到上方地址末尾，再添加「打开 URL」操作。
              </Text>
            </View>

            <View
              style={[
                styles.stepItem,
                { backgroundColor: palette.surfaceSoft },
              ]}>
              <Text style={[styles.stepBadge, { color: palette.text }]}>
                从截图导入
              </Text>
              <Text style={[styles.stepText, { color: palette.textSecondary }]}>
                依次添加「拍摄截屏」「从图像提取文本」「URL 编码」和「打开 URL」。把编码后的文字加到上方地址末尾。可在系统辅助功能中将快捷指令绑定到「轻点背面」。
              </Text>
            </View>

          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 36,
  },
  container: {
    width: '100%',
    maxWidth: 740,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 17,
  },
  subtitle: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '800',
    marginBottom: 14,
    letterSpacing: -0.5,
  },
  card: {
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  sectionSub: {
    marginTop: 4,
    marginBottom: 12,
    fontSize: 12.5,
    lineHeight: 18,
  },
  themeRow: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    marginTop: 10,
  },
  themeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  themeBtnText: {
    fontSize: 12.5,
  },
  urlBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    marginBottom: 12,
  },
  urlCode: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  copyUrlBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
  },
  copyUrlText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  stepItem: {
    borderRadius: 12,
    padding: 11,
    marginBottom: 9,
  },
  stepBadge: {
    fontSize: 12.5,
    fontWeight: '700',
    marginBottom: 4,
  },
  stepText: {
    fontSize: 12,
    lineHeight: 18,
  },
});
