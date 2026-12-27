import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AI_PROVIDER_PRESETS } from '@/constants/providers';
import { useSmartRemind } from '@/context/AppContext';
import { testAIConnection } from '@/services/aiAnalyzer';
import { copyToClipboard, sendTestNotification } from '@/services/nativeBridge';
import type { AIProviderId, ThemePreference } from '@/types/models';

const PROVIDER_ORDER: AIProviderId[] = [
  'local_only',
  'deepseek',
  'qwen',
  'gemini',
  'openai',
  'custom',
];

const THEME_OPTIONS: { key: ThemePreference; label: string }[] = [
  { key: 'system', label: '跟随系统' },
  { key: 'light', label: '浅色模式' },
  { key: 'dark', label: '深色护眼' },
];

const SHORTCUT_DEEP_LINK = 'smartreminder://capture?source=快捷指令&text=';

export default function SettingsScreen() {
  const {
    aiConfig,
    activeApiKey,
    timing,
    palette,
    selectAIProvider,
    updateAIConfig,
    saveApiKey,
    updateTiming,
    backupDataNow,
    showToast,
  } = useSmartRemind();

  const [keyDraft, setKeyDraft] = useState(activeApiKey);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    setKeyDraft(activeApiKey);
    setTestResult(null);
  }, [activeApiKey, aiConfig.providerId]);

  const currentPreset = AI_PROVIDER_PRESETS[aiConfig.providerId];
  const isLocal = aiConfig.providerId === 'local_only';

  const handleSaveKey = async () => {
    await saveApiKey(aiConfig.providerId, keyDraft);
  };

  const handleTestAI = async () => {
    if (!isLocal && keyDraft.trim() !== activeApiKey) {
      await saveApiKey(aiConfig.providerId, keyDraft);
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testAIConnection(aiConfig, keyDraft);
      setTestResult({ ok: res.ok, message: res.message });
    } finally {
      setTesting(false);
    }
  };

  const handleTestPush = async () => {
    const res = await sendTestNotification();
    showToast(res.message);
  };

  const handleCopyDeepLink = async () => {
    await copyToClipboard(SHORTCUT_DEEP_LINK);
    showToast('已复制 Smart Reminder 快捷指令地址');
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.container}>
          <Text style={[styles.subtitle, { color: palette.textMuted }]}>
            可视化大模型配置 · 外观隐私 · 快捷指令 · 上架工程
          </Text>
          <Text style={[styles.headerTitle, { color: palette.text }]}>
            AI 与上架
          </Text>

          {/* 0. Appearance & Data Sovereignty */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              外观主题与本机数据主权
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

            <Pressable
              onPress={backupDataNow}
              style={[
                styles.backupBtn,
                {
                  backgroundColor: palette.surfaceSoft,
                  borderColor: palette.border,
                },
              ]}>
              <Ionicons
                name="download-outline"
                size={16}
                color={palette.text}
              />
              <Text style={[styles.backupBtnText, { color: palette.text }]}>
                导出全部提醒与偏好记忆备份 (JSON)
              </Text>
            </Pressable>
          </View>

          {/* 1. Visual AI Brain Configuration */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              1. 选择识别大脑（隐私离线 / 云端大模型随时切换）
            </Text>
            <Text style={[styles.sectionSub, { color: palette.textMuted }]}>
              本地模式离线运行。启用云端后，消息原文、快捷指令输入、截图和偏好规则会发送给所选服务商。识别出的文字验证码会在本机拦截，请勿上传含验证码的截图。
            </Text>

            <View style={styles.providerList}>
              {PROVIDER_ORDER.map((pid) => {
                const p = AI_PROVIDER_PRESETS[pid];
                const selected = aiConfig.providerId === pid;
                return (
                  <Pressable
                    key={pid}
                    onPress={() => selectAIProvider(pid)}
                    style={[
                      styles.providerCard,
                      {
                        backgroundColor: selected
                          ? palette.accentSoft
                          : palette.surfaceSoft,
                        borderColor: selected
                          ? palette.accent
                          : palette.borderStrong,
                      },
                    ]}>
                    <View style={styles.providerTop}>
                      <View
                        style={[
                          styles.radioOuter,
                          { borderColor: palette.accent },
                        ]}>
                        {selected && (
                          <View
                            style={[
                              styles.radioInner,
                              { backgroundColor: palette.accent },
                            ]}
                          />
                        )}
                      </View>
                      <Text
                        style={[styles.providerName, { color: palette.text }]}>
                        {p.name}
                      </Text>
                      <View
                        style={[
                          styles.providerBadge,
                          {
                            backgroundColor: p.supportsVision
                              ? palette.purpleSoft
                              : palette.surface,
                          },
                        ]}>
                        <Text
                          style={[
                            styles.providerBadgeText,
                            {
                              color: p.supportsVision
                                ? palette.purple
                                : palette.textSecondary,
                            },
                          ]}>
                          {p.badge}
                        </Text>
                      </View>
                    </View>
                    <Text
                      style={[
                        styles.providerDesc,
                        { color: palette.textMuted },
                      ]}>
                      {p.description}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {!isLocal && (
              <View
                style={[styles.configForm, { borderTopColor: palette.border }]}>
                <Text
                  style={[
                    styles.guideHint,
                    {
                      color: palette.accent,
                      backgroundColor: palette.accentSoft,
                    },
                  ]}>
                  💡 {currentPreset.keyGuide}
                </Text>

                <Text
                  style={[styles.fieldLabel, { color: palette.textSecondary }]}>
                  {Platform.OS === 'web'
                    ? 'API Key 仅本页有效，刷新或关闭后需重新输入'
                    : 'API Key 密钥（本机安全存储）'}
                </Text>
                <View style={styles.keyRow}>
                  <TextInput
                    value={keyDraft}
                    onChangeText={setKeyDraft}
                    secureTextEntry={!showKey}
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="粘贴 sk-... 或 AIza... 密钥"
                    placeholderTextColor={palette.textMuted}
                    style={[
                      styles.fieldInput,
                      {
                        flex: 1,
                        backgroundColor: palette.surfaceSoft,
                        borderColor: palette.borderStrong,
                        color: palette.text,
                      },
                    ]}
                  />
                  <Pressable
                    onPress={() => setShowKey((s) => !s)}
                    style={[
                      styles.eyeBtn,
                      { backgroundColor: palette.surfaceSoft },
                    ]}>
                    <Ionicons
                      name={showKey ? 'eye-off-outline' : 'eye-outline'}
                      size={18}
                      color={palette.textSecondary}
                    />
                  </Pressable>
                  <Pressable
                    onPress={handleSaveKey}
                    style={[
                      styles.saveKeyBtn,
                      { backgroundColor: palette.pillActiveBg },
                    ]}>
                    <Text
                      style={[
                        styles.saveKeyText,
                        { color: palette.pillActiveText },
                      ]}>
                      保存
                    </Text>
                  </Pressable>
                </View>

                <Text
                  style={[styles.fieldLabel, { color: palette.textSecondary }]}>
                  接口地址 (Base URL)
                </Text>
                <TextInput
                  value={aiConfig.baseUrl}
                  onChangeText={(v) => updateAIConfig({ baseUrl: v })}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[
                    styles.fieldInput,
                    {
                      backgroundColor: palette.surfaceSoft,
                      borderColor: palette.borderStrong,
                      color: palette.text,
                    },
                  ]}
                />

                <View style={styles.twoCol}>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: palette.textSecondary },
                      ]}>
                      文本模型
                    </Text>
                    <TextInput
                      value={aiConfig.textModel}
                      onChangeText={(v) => updateAIConfig({ textModel: v })}
                      autoCapitalize="none"
                      style={[
                        styles.fieldInput,
                        {
                          backgroundColor: palette.surfaceSoft,
                          borderColor: palette.borderStrong,
                          color: palette.text,
                        },
                      ]}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.fieldLabel,
                        { color: palette.textSecondary },
                      ]}>
                      {currentPreset.supportsVision ? '截图视觉模型（可选）' : '此服务不支持截图'}
                    </Text>
                    <TextInput
                      editable={currentPreset.supportsVision}
                      value={aiConfig.visionModel}
                      onChangeText={(v) => updateAIConfig({ visionModel: v })}
                      autoCapitalize="none"
                      placeholder={currentPreset.supportsVision ? '如 qwen-vl-max' : '仅支持文字'}
                      placeholderTextColor={palette.textMuted}
                      style={[
                        styles.fieldInput,
                        {
                          backgroundColor: palette.surfaceSoft,
                          borderColor: palette.borderStrong,
                          color: palette.text,
                        },
                      ]}
                    />
                  </View>
                </View>

                <View style={styles.fallbackSwitchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.switchTitle, { color: palette.text }]}>
                      断网或额度不足时自动降级兜底
                    </Text>
                    <Text
                      style={[styles.switchDesc, { color: palette.textMuted }]}>
                      云端请求失败时在本地分析文字。截图需要可用的视觉模型。
                    </Text>
                  </View>
                  <Switch
                    value={aiConfig.enableFallbackToLocal}
                    onValueChange={(v) =>
                      updateAIConfig({ enableFallbackToLocal: v })
                    }
                    thumbColor="#FFFFFF"
                    trackColor={{ false: '#D1D5DB', true: palette.accent }}
                  />
                </View>
              </View>
            )}

            <Pressable
              disabled={testing}
              onPress={handleTestAI}
              style={[styles.testBtn, { backgroundColor: palette.accentSoft }]}>
              {testing ? (
                <ActivityIndicator size="small" color={palette.accent} />
              ) : (
                <>
                  <Ionicons
                    name="flash-outline"
                    size={16}
                    color={palette.accent}
                  />
                  <Text
                    style={[styles.testBtnText, { color: palette.accent }]}>
                    测试当前大脑连接状态
                  </Text>
                </>
              )}
            </Pressable>

            {testResult && (
              <View
                style={[
                  styles.testResultBox,
                  {
                    backgroundColor: testResult.ok
                      ? palette.greenSoft
                      : palette.redSoft,
                  },
                ]}>
                <Text
                  style={[
                    styles.testResultText,
                    { color: testResult.ok ? palette.green : palette.red },
                  ]}>
                  {testResult.message}
                </Text>
              </View>
            )}
          </View>

          {/* 2. iPhone Shortcuts & Native Notification Bridge */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              2. iPhone 快捷指令自动化与锁屏联动
            </Text>
            <Text style={[styles.sectionSub, { color: palette.textMuted }]}>
              已注册原生协议 smartreminder://，配合 iPhone 快捷指令即可实现“短信全自动识别”和“敲两下背面免费 OCR 截屏识别”：
            </Text>

            <View
              style={[styles.urlBox, { backgroundColor: palette.surfaceSoft }]}>
              <Text
                style={[styles.urlCode, { color: palette.text }]}
                numberOfLines={1}>
                {SHORTCUT_DEEP_LINK}【编码后的文本】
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
                玩法 A · 收到短信全自动分析
              </Text>
              <Text style={[styles.stepText, { color: palette.textSecondary }]}>
                iPhone「快捷指令 → 自动化 → 信息 → 立即运行」→ 添加「URL 编码（快捷指令输入）」→「打开 URL」拼接到上方地址，收到快递/账单/高铁短信自动设好提醒。
              </Text>
            </View>

            <View
              style={[
                styles.stepItem,
                { backgroundColor: palette.surfaceSoft },
              ]}>
              <Text style={[styles.stepBadge, { color: palette.text }]}>
                玩法 B · 敲两下手机背面免费 OCR 识图（无需付费 API！）
              </Text>
              <Text style={[styles.stepText, { color: palette.textSecondary }]}>
                新建快捷指令依次添加：①拍摄截屏 → ②从图像提取文本（苹果免费离线OCR）→ ③URL 编码 → ④打开上方 URL；然后在「设置 → 辅助功能 → 触控 → 轻点背面」绑定该指令即可！
              </Text>
            </View>

            <Pressable
              onPress={handleTestPush}
              style={[
                styles.pushTestBtn,
                { backgroundColor: palette.pillActiveBg },
              ]}>
              <Ionicons
                name="notifications-outline"
                size={17}
                color={palette.pillActiveText}
              />
              <Text
                style={[
                  styles.pushTestText,
                  { color: palette.pillActiveText },
                ]}>
                发送一条测试锁屏推送通知
              </Text>
            </Pressable>
          </View>

          {/* 3. Real iPhone Preview & App Store Submission Roadmap */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              3. App Store 标准工程与云端打包
            </Text>
            <Text style={[styles.sectionSub, { color: palette.textMuted }]}>
              Bundle ID: com.smartreminder.app · 已内置中文隐私权限声明、加密合规豁免与 EAS 云端构建配置：
            </Text>

            <View style={styles.roadmapRow}>
              <View
                style={[styles.roadmapNum, { backgroundColor: palette.accent }]}>
                <Text style={styles.roadmapNumText}>1</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.roadmapTitle, { color: palette.text }]}>
                  今天就在你的 iPhone 真机运行
                </Text>
                <Text
                  style={[styles.roadmapDesc, { color: palette.textSecondary }]}>
                  iPhone App Store 下载免费官方「Expo Go」→ 双击项目里的「iPhone真机扫码启动.bat」→ 相机扫码即可真机体验。
                </Text>
              </View>
            </View>

            <View style={styles.roadmapRow}>
              <View
                style={[styles.roadmapNum, { backgroundColor: palette.accent }]}>
                <Text style={styles.roadmapNumText}>2</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.roadmapTitle, { color: palette.text }]}>
                  无需 Mac · Windows 云端构建 .ipa 上架
                </Text>
                <Text
                  style={[styles.roadmapDesc, { color: palette.textSecondary }]}>
                  终端执行 npx eas-cli build -p ios --profile production 即可由云端 Mac 自动签名编译并直传 TestFlight / App Store Connect。
                </Text>
              </View>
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
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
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
  backupBtn: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  backupBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  providerList: {
    gap: 8,
  },
  providerCard: {
    borderRadius: 14,
    padding: 12,
    borderWidth: 1.5,
  },
  providerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 999,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 999,
  },
  providerName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
  },
  providerBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  providerBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  providerDesc: {
    marginTop: 5,
    marginLeft: 26,
    fontSize: 12,
    lineHeight: 17,
  },
  configForm: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  guideHint: {
    fontSize: 12,
    padding: 9,
    borderRadius: 10,
    marginBottom: 10,
    overflow: 'hidden',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 5,
    marginTop: 8,
  },
  fieldInput: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13,
  },
  keyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  eyeBtn: {
    padding: 9,
    borderRadius: 10,
  },
  saveKeyBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  saveKeyText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  twoCol: {
    flexDirection: 'row',
    gap: 8,
  },
  fallbackSwitchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
  },
  switchTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  switchDesc: {
    fontSize: 11.5,
    marginTop: 2,
    lineHeight: 16,
  },
  testBtn: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
  },
  testBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  testResultBox: {
    marginTop: 10,
    padding: 11,
    borderRadius: 11,
  },
  testResultText: {
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 18,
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
  pushTestBtn: {
    marginTop: 6,
    borderRadius: 13,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  pushTestText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  roadmapRow: {
    flexDirection: 'row',
    gap: 11,
    marginBottom: 12,
  },
  roadmapNum: {
    width: 24,
    height: 24,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  roadmapNumText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  roadmapTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  roadmapDesc: {
    marginTop: 3,
    fontSize: 12.5,
    lineHeight: 18,
  },
});
