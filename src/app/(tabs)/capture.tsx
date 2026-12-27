import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ReminderCard } from '@/components/ReminderCard';
import { AI_PROVIDER_PRESETS } from '@/constants/providers';
import { SIMULATION_SCENARIOS } from '@/constants/samples';
import { useSmartRemind } from '@/context/AppContext';
import {
  analyzeWithLocalEngine,
  splitBatchMessages,
} from '@/services/localNlpEngine';
import { notificationNote } from '@/services/reminderStore';
import { readClipboardText } from '@/services/nativeBridge';
import type { TriageBatchSummary } from '@/types/models';

const SOURCES = ['微信', '短信', '系统通知', '网页/笔记'];

export default function CaptureScreen() {
  const router = useRouter();
  const {
    aiConfig,
    activeApiKey,
    reminders,
    rules,
    timing,
    palette,
    isAnalyzing,
    now,
    captureAndAnalyze,
    captureBatchAndAnalyze,
    showToast,
  } = useSmartRemind();

  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [inputText, setInputText] = useState('');
  const [batchText, setBatchText] = useState('');
  const [selectedSource, setSelectedSource] = useState('微信');
  const [pickedImage, setPickedImage] = useState<{
    uri: string;
    base64: string;
    mimeType: string;
  } | null>(null);
  const [lastCreatedId, setLastCreatedId] = useState<string | null>(null);
  const lastCreated = reminders.find(item => item.id === lastCreatedId);
  const [batchDigest, setBatchDigest] = useState<TriageBatchSummary | null>(null);

  const preset = AI_PROVIDER_PRESETS[aiConfig.providerId];
  const hasVisionReady =
    aiConfig.providerId !== 'local_only' &&
    activeApiKey.trim().length > 0 &&
    preset.supportsVision &&
    Boolean(aiConfig.visionModel.trim() || aiConfig.textModel.trim());

  // Live instant NLP preview as the user types (inspired by QuickRemind & modern AI capture UX)
  const livePreview = useMemo(() => {
    const trimmed = inputText.trim();
    if (trimmed.length < 4 || mode !== 'single') return null;
    return analyzeWithLocalEngine(
      { text: trimmed, sourceApp: selectedSource },
      rules,
      timing
    );
  }, [inputText, mode, now, rules, selectedSource, timing]);

  const parsedBatchLines = useMemo(
    () => (mode === 'batch' ? splitBatchMessages(batchText) : []),
    [batchText, mode]
  );

  const handlePasteFromClipboard = async () => {
    const text = await readClipboardText();
    if (!text) {
      showToast('剪贴板里暂时没有文字');
      return;
    }
    if (mode === 'batch') {
      setBatchText(text);
    } else {
      setInputText(text);
    }
    showToast('已从剪贴板粘贴');
  };

  const handlePickScreenshot = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        showToast('请允许访问相册以选择聊天截图');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        base64: true,
        quality: 0.65,
      });
      if (!res.canceled && res.assets[0]?.base64) {
        setPickedImage({
          uri: res.assets[0].uri,
          base64: res.assets[0].base64,
          mimeType: res.assets[0].mimeType || 'image/jpeg',
        });
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : '读取图片失败');
    }
  };

  const handleAnalyzeSubmit = async () => {
    if (!inputText.trim() && !pickedImage) {
      showToast('请先输入/粘贴内容，或选择一张截图');
      return;
    }
    try {
      const created = await captureAndAnalyze({
        text: inputText,
        sourceApp: pickedImage ? `${selectedSource}截图` : selectedSource,
        imageBase64: pickedImage?.base64,
        imageMimeType: pickedImage?.mimeType,
        imageUri: pickedImage?.uri,
      });
      setLastCreatedId(created.id);
      setBatchDigest(null);
      setInputText('');
      setPickedImage(null);
      showToast(
        created.status === 'pending'
          ? `✓ 已保存：${created.timeLabel}${notificationNote([created])}`
          : `🛡️ 已自动过滤：${created.title}`
      );
    } catch (e) {
      showToast(e instanceof Error ? e.message : '分析失败');
    }
  };

  const handleBatchSubmit = async () => {
    if (parsedBatchLines.length === 0) {
      showToast('请先粘贴多行聊天记录或通知内容');
      return;
    }
    try {
      const summary = await captureBatchAndAnalyze(
        parsedBatchLines.map((line) => ({
          text: line,
          sourceApp: `${selectedSource}批量`,
        }))
      );
      setBatchDigest(summary);
      setLastCreatedId(null);
      setBatchText('');
      showToast(
        `⚡ 批量分拣完成：留下 ${summary.kept} 条提醒，拦截 ${summary.filtered} 条噪音${notificationNote(summary.items)}`
      );
    } catch (e) {
      showToast(e instanceof Error ? e.message : '批量分析失败');
    }
  };

  const handleRunAllScenarios = async () => {
    try {
      const summary = await captureBatchAndAnalyze(
        SIMULATION_SCENARIOS.map((sc) => ({
          text: sc.text,
          sourceApp: sc.sourceApp,
        }))
      );
      setBatchDigest(summary);
      setLastCreatedId(null);
      showToast(
        `⚡ 并发分拣完成：保留 ${summary.kept} 条待办，挡掉 ${summary.filtered} 条噪音${notificationNote(summary.items)}`
      );
    } catch (e) {
      showToast(e instanceof Error ? e.message : '模拟失败');
    }
  };

  const handleRunScenario = async (text: string, sourceApp: string) => {
    try {
      const created = await captureAndAnalyze({ text, sourceApp });
      setLastCreatedId(created.id);
      setBatchDigest(null);
      showToast(
        created.status === 'pending'
          ? `✓ 已保存：${created.title}${notificationNote([created])}`
          : `🛡️ 判定无需提醒：${created.title}`
      );
    } catch (e) {
      showToast(e instanceof Error ? e.message : '模拟失败');
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <View style={styles.container}>
          <Text style={[styles.subtitle, { color: palette.textMuted }]}>
            实时意图预览 · 批量聊天分拣 · 截图视觉识别
          </Text>
          <Text style={[styles.headerTitle, { color: palette.text }]}>智能捕获</Text>

          {/* Single vs Batch Mode Switcher */}
          <View
            style={[styles.modeBar, { backgroundColor: palette.segmentedBg }]}>
            <Pressable
              onPress={() => setMode('single')}
              style={[
                styles.modeBtn,
                mode === 'single' && { backgroundColor: palette.surface },
              ]}>
              <Text
                style={[
                  styles.modeBtnText,
                  {
                    color: mode === 'single' ? palette.text : palette.textMuted,
                    fontWeight: mode === 'single' ? '700' : '600',
                  },
                ]}>
                ✨ 单条消息 / 截图
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setMode('batch')}
              style={[
                styles.modeBtn,
                mode === 'batch' && { backgroundColor: palette.surface },
              ]}>
              <Text
                style={[
                  styles.modeBtnText,
                  {
                    color: mode === 'batch' ? palette.text : palette.textMuted,
                    fontWeight: mode === 'batch' ? '700' : '600',
                  },
                ]}>
                ⚡ 批量聊天分拣
              </Text>
            </Pressable>
          </View>

          {/* Main Input Card */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <View style={styles.cardTopRow}>
              <Text style={[styles.sectionTitle, { color: palette.text }]}>
                {mode === 'single'
                  ? '输入或粘贴一句话（边打字边实时预览）'
                  : '粘贴一整段微信群聊或多条短信（每行一条）'}
              </Text>
              <Pressable
                onPress={handlePasteFromClipboard}
                style={[styles.pasteBtn, { backgroundColor: palette.accentSoft }]}>
                <Ionicons name="clipboard-outline" size={14} color={palette.accent} />
                <Text style={[styles.pasteBtnText, { color: palette.accent }]}>
                  粘贴
                </Text>
              </Pressable>
            </View>

            {/* Source Selector */}
            <View style={styles.sourceRow}>
              {SOURCES.map((src) => {
                const active = selectedSource === src;
                return (
                  <Pressable
                    key={src}
                    onPress={() => setSelectedSource(src)}
                    style={[
                      styles.sourcePill,
                      {
                        backgroundColor: active
                          ? palette.pillActiveBg
                          : palette.surfaceSoft,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.sourcePillText,
                        {
                          color: active
                            ? palette.pillActiveText
                            : palette.textSecondary,
                        },
                      ]}>
                      {src}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {mode === 'single' ? (
              <>
                <TextInput
                  value={inputText}
                  onChangeText={setInputText}
                  multiline
                  numberOfLines={4}
                  placeholder="试试输入：每周五下午5点交周报 / 明天3点开会 / 菜鸟取件码 5-2-3041…"
                  placeholderTextColor={palette.textMuted}
                  style={[
                    styles.textArea,
                    {
                      backgroundColor: palette.surfaceSoft,
                      borderColor: palette.borderStrong,
                      color: palette.text,
                    },
                  ]}
                  textAlignVertical="top"
                />

                {/* Live Instant NLP Preview Ribbon */}
                {livePreview && (
                  <View
                    style={[
                      styles.livePreviewBox,
                      {
                        backgroundColor: livePreview.keep
                          ? palette.accentSoft
                          : palette.surfaceSoft,
                        borderColor: livePreview.keep
                          ? palette.accent
                          : palette.borderStrong,
                      },
                    ]}>
                    <View style={styles.liveTop}>
                      <Ionicons
                        name={
                          livePreview.keep
                            ? 'checkmark-circle'
                            : 'shield-checkmark-outline'
                        }
                        size={15}
                        color={livePreview.keep ? palette.accent : palette.textMuted}
                      />
                      <Text
                        style={[
                          styles.liveTitle,
                          {
                            color: livePreview.keep
                              ? palette.accent
                              : palette.textSecondary,
                          },
                        ]}>
                        {livePreview.keep
                          ? `实时预览 · 建议设提醒：${livePreview.title}`
                          : `实时预览 · 疑似噪音将被忽略`}
                      </Text>
                    </View>
                    <View style={styles.liveChips}>
                      {livePreview.keep && (
                        <Text
                          style={[
                            styles.liveChip,
                            {
                              backgroundColor: palette.surface,
                              color: palette.accent,
                            },
                          ]}>
                          🕒 {livePreview.timeLabel}
                        </Text>
                      )}
                      {livePreview.recurrenceLabel && (
                        <Text
                          style={[
                            styles.liveChip,
                            {
                              backgroundColor: palette.purpleSoft,
                              color: palette.purple,
                            },
                          ]}>
                          🔁 {livePreview.recurrenceLabel}
                        </Text>
                      )}
                      {livePreview.keyCode && (
                        <Text
                          style={[
                            styles.liveChip,
                            {
                              backgroundColor: palette.amberSoft,
                              color: palette.amber,
                            },
                          ]}>
                          🔑 {livePreview.keyCode}
                        </Text>
                      )}
                      {livePreview.matchedRuleSummary && (
                        <Text
                          style={[
                            styles.liveChip,
                            {
                              backgroundColor: palette.purpleSoft,
                              color: palette.purple,
                            },
                          ]}>
                          🧠 {livePreview.matchedRuleSummary}
                        </Text>
                      )}
                    </View>
                  </View>
                )}

                {/* Screenshot Picker Preview */}
                {pickedImage ? (
                  <View
                    style={[
                      styles.imagePreviewRow,
                      {
                        backgroundColor: palette.surfaceSoft,
                        borderColor: palette.borderStrong,
                      },
                    ]}>
                    <Image
                      source={{ uri: pickedImage.uri }}
                      style={styles.previewThumb}
                      contentFit="cover"
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.previewLabel, { color: palette.text }]}>
                        已附带手机截图
                      </Text>
                      <Text
                        style={[styles.previewHint, { color: palette.textMuted }]}>
                        {hasVisionReady
                          ? `将使用 ${aiConfig.visionModel || aiConfig.textModel} 提取图中文字与时间`
                          : '提示：截图识别需在「AI 与上架」填入支持视觉的密钥（或用 iPhone 敲背面免费 OCR）'}
                      </Text>
                    </View>
                    <Pressable onPress={() => setPickedImage(null)}>
                      <Ionicons
                        name="close-circle"
                        size={22}
                        color={palette.textMuted}
                      />
                    </Pressable>
                  </View>
                ) : (
                  <View style={styles.visionBar}>
                    <Pressable
                      onPress={handlePickScreenshot}
                      style={[
                        styles.imageBtn,
                        { backgroundColor: palette.surfaceSoft },
                      ]}>
                      <Ionicons name="image-outline" size={17} color={palette.text} />
                      <Text style={[styles.imageBtnText, { color: palette.text }]}>
                        选择微信/短信截图
                      </Text>
                    </Pressable>

                    {!hasVisionReady && (
                      <Pressable
                        onPress={() => router.push('/(tabs)/settings' as never)}
                        style={styles.visionHintLink}>
                        <Text
                          style={[styles.visionHintText, { color: palette.accent }]}>
                          配置识图 AI →
                        </Text>
                      </Pressable>
                    )}
                  </View>
                )}

                <Pressable
                  disabled={isAnalyzing}
                  onPress={handleAnalyzeSubmit}
                  style={[
                    styles.submitBtn,
                    { backgroundColor: palette.accent },
                    isAnalyzing && { opacity: 0.7 },
                  ]}>
                  {isAnalyzing ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <>
                      <Ionicons name="sparkles" size={17} color="#FFFFFF" />
                      <Text style={styles.submitBtnText}>
                        智能判断是否重要并自动设提醒
                      </Text>
                    </>
                  )}
                </Pressable>
              </>
            ) : (
              <>
                <TextInput
                  value={batchText}
                  onChangeText={setBatchText}
                  multiline
                  numberOfLines={6}
                  placeholder={
                    '把多条聊天记录或短信粘到这里（每行一条）：\n老张：明天下午3点开评审会\n【XX商店】满300减50限时领券，退订回TD\n每月25号记得还房贷 4500元'
                  }
                  placeholderTextColor={palette.textMuted}
                  style={[
                    styles.textArea,
                    {
                      minHeight: 130,
                      backgroundColor: palette.surfaceSoft,
                      borderColor: palette.borderStrong,
                      color: palette.text,
                    },
                  ]}
                  textAlignVertical="top"
                />
                <Text style={[styles.batchCountHint, { color: palette.textMuted }]}>
                  已识别出 {parsedBatchLines.length} 条独立消息，点击下方按钮将自动过滤广告并提取所有待办与周期提醒
                </Text>
                <Pressable
                  disabled={isAnalyzing}
                  onPress={handleBatchSubmit}
                  style={[
                    styles.submitBtn,
                    { backgroundColor: '#7C3AED' },
                    isAnalyzing && { opacity: 0.7 },
                  ]}>
                  {isAnalyzing ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <>
                      <Ionicons name="layers-outline" size={17} color="#FFFFFF" />
                      <Text style={styles.submitBtnText}>
                        一键批量分拣 ({parsedBatchLines.length} 条)
                      </Text>
                    </>
                  )}
                </Pressable>
              </>
            )}
          </View>

          {/* Batch Triage Digest Summary */}
          {batchDigest && (
            <View
              style={[
                styles.digestCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.purpleBorder,
                },
              ]}>
              <View style={styles.digestTop}>
                <Text style={[styles.digestTitle, { color: palette.text }]}>
                  📊 批量分拣简报
                </Text>
                <Pressable
                  onPress={() => router.push('/(tabs)' as never)}
                  style={[
                    styles.digestJumpBtn,
                    { backgroundColor: palette.accentSoft },
                  ]}>
                  <Text style={[styles.digestJumpText, { color: palette.accent }]}>
                    去时间轴查看 →
                  </Text>
                </Pressable>
              </View>
              <Text style={[styles.digestSub, { color: palette.textSecondary }]}>
                共处理 {batchDigest.total} 条消息，已保存{' '}
                <Text style={{ fontWeight: '800', color: palette.accent }}>
                  {batchDigest.kept} 条提醒
                </Text>
                ，帮你静默挡掉{' '}
                <Text style={{ fontWeight: '800', color: palette.green }}>
                  {batchDigest.filtered} 条噪音
                </Text>
                {notificationNote(batchDigest.items)}。
              </Text>
            </View>
          )}

          {/* Latest Analysis Result Feedback */}
          {lastCreated && (
            <View style={styles.resultSection}>
              <View style={styles.resultHeader}>
                <Text
                  style={[styles.resultHeaderTitle, { color: palette.textSecondary }]}>
                  刚分析完成的结果
                </Text>
                <Text style={[styles.resultHeaderHint, { color: palette.purple }]}>
                  点下方按钮可随时纠偏并教会 AI
                </Text>
              </View>
              <ReminderCard item={lastCreated} />
            </View>
          )}

          {/* Live Notification Triage Simulator */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <View style={styles.simHeaderRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.sectionTitle, { color: palette.text }]}>
                  通知流演练台（检验过滤与记忆）
                </Text>
              </View>
              <Pressable
                disabled={isAnalyzing}
                onPress={handleRunAllScenarios}
                style={[styles.batchAllBtn, { backgroundColor: palette.purpleSoft }]}>
                <Text style={[styles.batchAllText, { color: palette.purple }]}>
                  ⚡ 一键分拣全部 {SIMULATION_SCENARIOS.length} 条
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.sectionSub, { color: palette.textMuted }]}>
              点单条或一键批量测试，检验 Smart Reminder 能否准确识别周期提醒、取件码、账单，并拦下广告和一次性登录验证码：
            </Text>

            <View style={styles.scenarioList}>
              {SIMULATION_SCENARIOS.map((sc) => (
                <Pressable
                  key={sc.id}
                  disabled={isAnalyzing}
                  onPress={() => handleRunScenario(sc.text, sc.sourceApp)}
                  style={({ pressed }) => [
                    styles.scenarioItem,
                    {
                      backgroundColor: pressed
                        ? palette.accentSoft
                        : palette.surfaceSoft,
                      borderColor: palette.border,
                    },
                  ]}>
                  <View style={styles.scenarioTop}>
                    <Text style={[styles.scenarioLabel, { color: palette.text }]}>
                      {sc.label}
                    </Text>
                    <View
                      style={[
                        styles.expectTag,
                        {
                          backgroundColor:
                            sc.expectedHint === 'keep'
                              ? palette.greenSoft
                              : palette.surface,
                        },
                      ]}>
                      <Text
                        style={[
                          styles.expectText,
                          {
                            color:
                              sc.expectedHint === 'keep'
                                ? palette.green
                                : palette.textMuted,
                          },
                        ]}>
                        {sc.expectedHint === 'keep' ? '应自动提醒' : '应自动过滤'}
                      </Text>
                    </View>
                  </View>
                  <Text
                    style={[styles.scenarioBody, { color: palette.textMuted }]}
                    numberOfLines={2}>
                    {sc.text}
                  </Text>
                </Pressable>
              ))}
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
    marginBottom: 12,
    letterSpacing: -0.5,
  },
  modeBar: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    marginBottom: 12,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  modeBtnText: {
    fontSize: 13,
  },
  card: {
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  sectionTitle: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '700',
  },
  sectionSub: {
    marginTop: 5,
    marginBottom: 12,
    fontSize: 12.5,
    lineHeight: 18,
  },
  pasteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  pasteBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sourceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  sourcePill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  sourcePillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  textArea: {
    minHeight: 96,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    fontSize: 14,
    lineHeight: 20,
  },
  livePreviewBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  liveTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveTitle: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '700',
  },
  liveChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 7,
  },
  liveChip: {
    fontSize: 11.5,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    overflow: 'hidden',
  },
  batchCountHint: {
    marginTop: 8,
    fontSize: 12,
    lineHeight: 17,
  },
  visionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  imageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
  },
  imageBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  visionHintLink: {
    paddingVertical: 4,
  },
  visionHintText: {
    fontSize: 12,
    fontWeight: '600',
  },
  imagePreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  previewThumb: {
    width: 52,
    height: 52,
    borderRadius: 9,
  },
  previewLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  previewHint: {
    fontSize: 11.5,
    marginTop: 2,
  },
  submitBtn: {
    marginTop: 12,
    borderRadius: 14,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  digestCard: {
    borderRadius: 18,
    padding: 15,
    marginBottom: 14,
    borderWidth: 1.5,
  },
  digestTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  digestTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  digestJumpBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  digestJumpText: {
    fontSize: 12,
    fontWeight: '700',
  },
  digestSub: {
    fontSize: 13,
    lineHeight: 20,
  },
  resultSection: {
    marginBottom: 6,
  },
  resultHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  resultHeaderTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  resultHeaderHint: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  simHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  batchAllBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  batchAllText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  scenarioList: {
    gap: 8,
  },
  scenarioItem: {
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
  },
  scenarioTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  scenarioLabel: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  expectTag: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  expectText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  scenarioBody: {
    fontSize: 12.5,
    lineHeight: 18,
  },
});
