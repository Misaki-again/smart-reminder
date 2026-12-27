import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CATEGORY_META } from '@/constants/providers';
import { useSmartRemind } from '@/context/AppContext';
import {
  formatFriendlyDateTime,
  RECURRENCE_LABELS,
} from '@/services/localNlpEngine';
import { copyToClipboard, sendTestNotification } from '@/services/nativeBridge';
import type {
  RecurrenceFrequency,
  ReminderCategory,
  ReminderPriority,
} from '@/types/models';

const EDIT_CATEGORIES: ReminderCategory[] = [
  'parcel',
  'schedule',
  'finance',
  'travel',
  'task',
];

const PRIORITIES: { key: ReminderPriority; label: string }[] = [
  { key: 'urgent', label: '🔥 紧急' },
  { key: 'high', label: '⭐ 重要' },
  { key: 'normal', label: '🔔 普通' },
];

const RECURRENCE_OPTIONS: RecurrenceFrequency[] = [
  'none',
  'daily',
  'weekdays',
  'weekly',
  'monthly',
];

export default function ReminderDetailModal() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const {
    reminders,
    palette,
    updateReminder,
    deleteReminder,
    completeReminder,
    teachPreferenceFromItem,
    syncReminderToSystem,
    showToast,
  } = useSmartRemind();

  const item = useMemo(
    () => reminders.find((r) => r.id === id),
    [id, reminders]
  );

  const [title, setTitle] = useState(item?.title || '');
  const [keyCode, setKeyCode] = useState(item?.keyCode || '');
  const [location, setLocation] = useState(item?.location || '');
  const [rawText, setRawText] = useState(item?.rawText || '');
  const [category, setCategory] = useState<ReminderCategory>(
    item?.category && item.category !== 'noise' ? item.category : 'task'
  );
  const [priority, setPriority] = useState<ReminderPriority>(
    item?.priority || 'normal'
  );
  const [recurrence, setRecurrence] = useState<RecurrenceFrequency>(
    item?.recurrence || 'none'
  );
  const [remindAt, setRemindAt] = useState<string | null>(
    item?.remindAt || null
  );

  if (!item) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
        <View style={styles.missingWrap}>
          <Text style={[styles.missingText, { color: palette.textMuted }]}>
            该条提醒不存在或已被删除
          </Text>
          <Pressable
            onPress={() => router.back()}
            style={[styles.saveBtn, { backgroundColor: palette.accent }]}>
            <Text style={styles.saveBtnText}>返回</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const confidencePct = Math.round((item.confidence || 0.88) * 100);

  const applyQuickTime = (
    preset: '15m' | '1h' | 'tonight' | 'tomorrow9' | 'tomorrow15'
  ) => {
    const now = new Date();
    let d = new Date(now);
    if (preset === '15m') d = new Date(now.getTime() + 15 * 60000);
    else if (preset === '1h') d = new Date(now.getTime() + 60 * 60000);
    else if (preset === 'tonight') {
      d.setHours(19, 30, 0, 0);
      if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
    } else if (preset === 'tomorrow9') {
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
    } else {
      d.setDate(d.getDate() + 1);
      d.setHours(15, 0, 0, 0);
    }
    setRemindAt(d.toISOString());
  };

  const handleSave = async () => {
    const saved = await updateReminder(item.id, {
      title: title.trim() || item.title,
      keyCode: keyCode.trim() || undefined,
      location: location.trim() || undefined,
      rawText: rawText.trim() || item.rawText,
      category,
      priority,
      recurrence,
      remindAt,
    });
    if (saved) router.back();
  };

  const handleSimulateRing = async () => {
    const res = await sendTestNotification(
      `⏰ ${title || item.title}`,
      [keyCode ? `关键码：${keyCode}` : '', rawText].filter(Boolean).join(' · ')
    );
    showToast(res.message);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <View
        style={[
          styles.topBar,
          { backgroundColor: palette.surface, borderBottomColor: palette.border },
        ]}>
        <Pressable onPress={() => router.back()} style={styles.topBtn}>
          <Text style={[styles.cancelText, { color: palette.textMuted }]}>
            关闭
          </Text>
        </Pressable>
        <Text style={[styles.topTitle, { color: palette.text }]}>
          详情与提醒调整
        </Text>
        <Pressable onPress={handleSave} style={styles.topBtn}>
          <Text style={[styles.doneText, { color: palette.accent }]}>保存</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled">
        <View style={styles.container}>
          {/* Title & Code */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>
              提醒标题
            </Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              style={[
                styles.input,
                {
                  backgroundColor: palette.surfaceSoft,
                  borderColor: palette.borderStrong,
                  color: palette.text,
                },
              ]}
            />

            <View style={styles.twoCol}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: palette.textSecondary }]}>
                  关键码 / 金额 / 车次
                </Text>
                <View style={styles.codeRow}>
                  <TextInput
                    value={keyCode}
                    onChangeText={setKeyCode}
                    placeholder="如 5-2-3041"
                    placeholderTextColor={palette.textMuted}
                    style={[
                      styles.input,
                      {
                        flex: 1,
                        backgroundColor: palette.surfaceSoft,
                        borderColor: palette.borderStrong,
                        color: palette.text,
                      },
                    ]}
                  />
                  {Boolean(keyCode.trim()) && (
                    <Pressable
                      onPress={async () => {
                        await copyToClipboard(keyCode.trim());
                        showToast(`已复制：${keyCode.trim()}`);
                      }}
                      style={[
                        styles.copyIconBtn,
                        { backgroundColor: palette.accentSoft },
                      ]}>
                      <Ionicons
                        name="copy-outline"
                        size={16}
                        color={palette.accent}
                      />
                    </Pressable>
                  )}
                </View>
              </View>

              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: palette.textSecondary }]}>
                  地点
                </Text>
                <TextInput
                  value={location}
                  onChangeText={setLocation}
                  placeholder="如 幸福里3号店"
                  placeholderTextColor={palette.textMuted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.surfaceSoft,
                      borderColor: palette.borderStrong,
                      color: palette.text,
                    },
                  ]}
                />
              </View>
            </View>

            <Text style={[styles.label, { color: palette.textSecondary }]}>
              原始信息内容
            </Text>
            <TextInput
              value={rawText}
              onChangeText={setRawText}
              multiline
              style={[
                styles.input,
                {
                  minHeight: 74,
                  backgroundColor: palette.surfaceSoft,
                  borderColor: palette.borderStrong,
                  color: palette.text,
                },
              ]}
              textAlignVertical="top"
            />
          </View>

          {/* Time, Recurrence & Priority */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <Text style={[styles.label, { color: palette.textSecondary }]}>
              当前设定提醒时间：{' '}
              <Text style={{ color: palette.accent }}>
                {remindAt ? formatFriendlyDateTime(new Date(remindAt)) : '未设置'}
              </Text>
            </Text>

            <View style={styles.pillRow}>
              {[
                { k: '15m', label: '15分钟后' },
                { k: '1h', label: '1小时后' },
                { k: 'tonight', label: '今晚 19:30' },
                { k: 'tomorrow9', label: '明早 09:00' },
                { k: 'tomorrow15', label: '明天 15:00' },
              ].map((p) => (
                <Pressable
                  key={p.k}
                  onPress={() => applyQuickTime(p.k as never)}
                  style={[
                    styles.quickPill,
                    { backgroundColor: palette.accentSoft },
                  ]}>
                  <Text
                    style={[styles.quickPillText, { color: palette.accent }]}>
                    {p.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text
              style={[
                styles.label,
                { marginTop: 14, color: palette.textSecondary },
              ]}>
              重复周期（打卡完成后自动顺延下一周期）
            </Text>
            <View style={styles.pillRow}>
              {RECURRENCE_OPTIONS.map((rec) => {
                const active = recurrence === rec;
                return (
                  <Pressable
                    key={rec}
                    onPress={() => setRecurrence(rec)}
                    style={[
                      styles.choicePill,
                      {
                        backgroundColor: active
                          ? palette.purple
                          : palette.surfaceSoft,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.choiceText,
                        { color: active ? '#FFFFFF' : palette.textSecondary },
                      ]}>
                      {RECURRENCE_LABELS[rec]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text
              style={[
                styles.label,
                { marginTop: 14, color: palette.textSecondary },
              ]}>
              重要程度
            </Text>
            <View style={styles.pillRow}>
              {PRIORITIES.map((p) => {
                const active = priority === p.key;
                return (
                  <Pressable
                    key={p.key}
                    onPress={() => setPriority(p.key)}
                    style={[
                      styles.choicePill,
                      {
                        backgroundColor: active
                          ? palette.pillActiveBg
                          : palette.surfaceSoft,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.choiceText,
                        {
                          color: active
                            ? palette.pillActiveText
                            : palette.textSecondary,
                        },
                      ]}>
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text
              style={[
                styles.label,
                { marginTop: 14, color: palette.textSecondary },
              ]}>
              所属分类
            </Text>
            <View style={styles.pillRow}>
              {EDIT_CATEGORIES.map((c) => {
                const active = category === c;
                return (
                  <Pressable
                    key={c}
                    onPress={() => setCategory(c)}
                    style={[
                      styles.choicePill,
                      {
                        backgroundColor: active
                          ? palette.pillActiveBg
                          : palette.surfaceSoft,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.choiceText,
                        {
                          color: active
                            ? palette.pillActiveText
                            : palette.textSecondary,
                        },
                      ]}>
                      {CATEGORY_META[c].label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Explainable AI Reasoning & Confidence Meter */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <View style={styles.confHeader}>
              <Text style={[styles.label, { color: palette.textSecondary }]}>
                AI 决策透明说明与偏好训练
              </Text>
              <Text style={[styles.confPct, { color: palette.purple }]}>
                置信度 {confidencePct}%
              </Text>
            </View>

            <View
              style={[
                styles.confTrack,
                { backgroundColor: palette.surfaceSoft },
              ]}>
              <View
                style={[
                  styles.confFill,
                  {
                    width: `${confidencePct}%`,
                    backgroundColor: palette.purple,
                  },
                ]}
              />
            </View>

            <Text
              style={[
                styles.reasonDetail,
                {
                  color: palette.textSecondary,
                  backgroundColor: palette.surfaceSoft,
                },
              ]}>
              {item.reason}
            </Text>

            <View style={styles.teachRow}>
              <Pressable
                onPress={async () => {
                  await teachPreferenceFromItem(item.id, 'always_keep');
                  router.back();
                }}
                style={[
                  styles.teachBtn,
                  { backgroundColor: palette.purpleSoft },
                ]}>
                <Text style={[styles.teachBtnText, { color: palette.purple }]}>
                  ⭐ 记住：这类必提醒
                </Text>
              </Pressable>

              <Pressable
                onPress={async () => {
                  await teachPreferenceFromItem(item.id, 'always_ignore');
                  router.back();
                }}
                style={[
                  styles.teachBtn,
                  { backgroundColor: palette.surfaceSoft },
                ]}>
                <Text
                  style={[
                    styles.teachBtnText,
                    { color: palette.textSecondary },
                  ]}>
                  🚫 记住：这类别烦我
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Native Actions */}
          <View style={styles.actionStack}>
            <Pressable
              onPress={() => syncReminderToSystem(item.id)}
              style={[
                styles.sysBtn,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}>
              <Ionicons name="logo-apple" size={17} color={palette.text} />
              <Text style={[styles.sysBtnText, { color: palette.text }]}>
                写入 iPhone 原生提醒事项 / 日历
              </Text>
            </Pressable>

            <Pressable
              onPress={handleSimulateRing}
              style={[
                styles.sysBtn,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}>
              <Ionicons
                name="notifications-outline"
                size={17}
                color={palette.accent}
              />
              <Text style={[styles.sysBtnText, { color: palette.accent }]}>
                立即测试锁屏提醒弹窗
              </Text>
            </Pressable>

            {item.status === 'pending' && (
              <Pressable
                onPress={async () => {
                  await completeReminder(item.id);
                  router.back();
                }}
                style={styles.completeBtn}>
                <Text style={styles.completeBtnText}>
                  ✓ {recurrence !== 'none' ? '完成本次并安排下一周期' : '标记为已完成'}
                </Text>
              </Pressable>
            )}

            <Pressable
              onPress={async () => {
                await deleteReminder(item.id);
                router.back();
              }}
              style={[styles.deleteBtn, { backgroundColor: palette.redSoft }]}>
              <Text style={[styles.deleteBtnText, { color: palette.red }]}>
                删除此条记录
              </Text>
            </Pressable>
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
  },
  topBtn: {
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  topTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '600',
  },
  doneText: {
    fontSize: 15,
    fontWeight: '700',
  },
  scroll: {
    paddingBottom: 40,
  },
  container: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    padding: 16,
  },
  card: {
    borderRadius: 18,
    padding: 15,
    marginBottom: 12,
    borderWidth: 1,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 14,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  copyIconBtn: {
    padding: 9,
    borderRadius: 10,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  quickPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
  },
  quickPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  choicePill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  choiceText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  confHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  confPct: {
    fontSize: 12,
    fontWeight: '700',
  },
  confTrack: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
    marginBottom: 10,
  },
  confFill: {
    height: '100%',
    borderRadius: 999,
  },
  reasonDetail: {
    fontSize: 13,
    lineHeight: 19,
    padding: 10,
    borderRadius: 10,
    overflow: 'hidden',
  },
  teachRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  teachBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 11,
    alignItems: 'center',
  },
  teachBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  actionStack: {
    gap: 9,
    marginTop: 4,
  },
  sysBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 13,
    borderRadius: 14,
    borderWidth: 1,
  },
  sysBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  completeBtn: {
    backgroundColor: '#059669',
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
  },
  completeBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  deleteBtn: {
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
  },
  deleteBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  missingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 14,
  },
  missingText: {
    fontSize: 15,
  },
  saveBtn: {
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 12,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
