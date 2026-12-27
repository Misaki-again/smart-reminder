import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CATEGORY_META } from '@/constants/providers';
import { useSmartRemind } from '@/context/AppContext';
import {
  formatRelativeCountdown,
  getContextualSnoozeOptions,
} from '@/services/localNlpEngine';
import { reminderTimeLabel } from '@/services/reminderStore';
import { copyToClipboard } from '@/services/nativeBridge';
import type { ReminderItem } from '@/types/models';

interface Props {
  item: ReminderItem;
}

export function ReminderCard({ item }: Props) {
  const router = useRouter();
  const {
    timing,
    now,
    snoozeReminder,
    palette,
    completeReminder,
    restoreReminder,
    snoozeToDate,
    deleteReminder,
    teachPreferenceFromItem,
    syncReminderToSystem,
    showToast,
  } = useSmartRemind();

  const [showSnoozeBar, setShowSnoozeBar] = useState(false);

  const cat = CATEGORY_META[item.category] || CATEGORY_META.task;
  const countdown =
    item.status === 'pending' ? formatRelativeCountdown(item.remindAt, now) : '';
  const isOverdue = countdown.startsWith('已超时');

  const snoozeOptions = useMemo(
    () => (showSnoozeBar ? getContextualSnoozeOptions(timing, now, item.remindAt) : []),
    [showSnoozeBar, timing, now, item.remindAt]
  );

  const priorityConfig =
    item.status === 'ignored'
      ? { label: '已过滤', bg: palette.surfaceSoft, fg: palette.textMuted }
      : item.status === 'done'
      ? { label: '已完成', bg: palette.greenSoft, fg: palette.green }
      : item.priority === 'urgent'
      ? { label: '紧急', bg: palette.redSoft, fg: palette.red }
      : item.priority === 'high'
      ? { label: '重要', bg: palette.amberSoft, fg: palette.amber }
      : { label: '普通', bg: palette.accentSoft, fg: palette.accent };

  const handleCopyCode = async () => {
    if (!item.keyCode) return;
    await copyToClipboard(item.keyCode);
    showToast(`已复制关键码：${item.keyCode}`);
  };

  const openDetail = () => {
    router.push(`/reminder/${item.id}` as never);
  };

  return (
    <Pressable
      onPress={openDetail}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
        },
        pressed && styles.cardPressed,
      ]}>
      {/* Top Row */}
      <View style={styles.topRow}>
        <View
          style={[
            styles.iconBox,
            {
              backgroundColor:
                palette.mode === 'dark' ? `${cat.color}26` : cat.softBg,
            },
          ]}>
          <Ionicons name={cat.icon as never} size={20} color={cat.color} />
        </View>

        <View style={styles.titleArea}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: palette.text }]} numberOfLines={1}>
              {item.title}
            </Text>
            <View style={[styles.badge, { backgroundColor: priorityConfig.bg }]}>
              <Text style={[styles.badgeText, { color: priorityConfig.fg }]}>
                {priorityConfig.label}
              </Text>
            </View>
          </View>

          <Text
            style={[styles.rawText, { color: palette.textMuted }]}
            numberOfLines={2}>
            {item.rawText}
          </Text>
        </View>
      </View>

      {/* Meta Chips */}
      <View style={styles.chipsRow}>
        {item.status === 'pending' && (
          <View
            style={[
              styles.chip,
              {
                backgroundColor: isOverdue ? palette.redSoft : palette.accentSoft,
              },
            ]}>
            <Ionicons
              name="time-outline"
              size={13}
              color={isOverdue ? palette.red : palette.accent}
            />
            <Text
              style={[
                styles.chipText,
                { color: isOverdue ? palette.red : palette.accent },
              ]}>
              {reminderTimeLabel(item, now)} · {countdown}
            </Text>
          </View>
        )}

        {item.status === 'pending' && !item.notificationId && !item.syncedToSystem && (
          <View style={[styles.chip, { backgroundColor: palette.amberSoft }]}>
            <Text style={[styles.chipText, { color: palette.amber }]}>未安排系统通知</Text>
          </View>
        )}

        {Boolean(item.recurrenceLabel) && (
          <View style={[styles.chip, { backgroundColor: palette.purpleSoft }]}>
            <Ionicons name="repeat-outline" size={13} color={palette.purple} />
            <Text style={[styles.chipText, { color: palette.purple }]}>
              {item.recurrenceLabel}
            </Text>
          </View>
        )}

        {Boolean(item.keyCode) && (
          <Pressable
            onPress={handleCopyCode}
            style={[
              styles.chip,
              {
                backgroundColor: palette.amberSoft,
                borderWidth: 1,
                borderColor: palette.amberBorder,
              },
            ]}>
            <Ionicons name="key-outline" size={13} color={palette.amber} />
            <Text style={[styles.chipText, { color: palette.amber }]}>
              {item.keyCode} · 复制
            </Text>
          </Pressable>
        )}

        {Boolean(item.location) && (
          <View style={[styles.chip, { backgroundColor: palette.surfaceSoft }]}>
            <Ionicons
              name="location-outline"
              size={13}
              color={palette.textSecondary}
            />
            <Text style={[styles.chipText, { color: palette.textSecondary }]}>
              {item.location}
            </Text>
          </View>
        )}

        <View style={[styles.chip, { backgroundColor: palette.surfaceSoft }]}>
          <Text style={[styles.chipMutedText, { color: palette.textMuted }]}>
            {item.sourceApp} · {item.engine === 'llm' ? 'AI 大模型' : '本机引擎'}
          </Text>
        </View>

        {item.syncedToSystem && (
          <View style={[styles.chip, { backgroundColor: palette.greenSoft }]}>
            <Ionicons name="checkmark-done" size={12} color={palette.green} />
            <Text style={[styles.chipText, { color: palette.green }]}>系统提醒</Text>
          </View>
        )}
      </View>

      {/* Transparent AI / Preference Memory Reasoning */}
      <View
        style={[
          styles.reasonBar,
          {
            backgroundColor: item.matchedRuleId
              ? palette.purpleSoft
              : palette.surfaceSoft,
          },
        ]}>
        <Ionicons
          name={item.matchedRuleId ? 'sparkles' : 'information-circle-outline'}
          size={13}
          color={item.matchedRuleId ? palette.purple : palette.textMuted}
        />
        <Text
          style={[
            styles.reasonText,
            {
              color: item.matchedRuleId ? palette.purple : palette.textMuted,
              fontWeight: item.matchedRuleId ? '600' : '400',
            },
          ]}
          numberOfLines={1}>
          {item.reason.replace(/时间规划「[^」]*」/g, '已识别时间信息')}
        </Text>
      </View>

      {/* Contextual Smart Snooze Strip */}
      {showSnoozeBar && item.status === 'pending' && (
        <View
          style={[
            styles.snoozeDrawer,
            {
              backgroundColor: palette.surfaceSoft,
              borderColor: palette.border,
            },
          ]}>
          <Text style={[styles.snoozeLabel, { color: palette.textMuted }]}>
            智能延后到：
          </Text>
          <View style={styles.snoozePills}>
            {snoozeOptions.map((opt) => (
              <Pressable
                key={opt.id}
                onPress={async () => {
                  if (opt.id === '15m' || opt.id === '1h') {
                    await snoozeReminder(item.id, opt.id === '15m' ? 15 : 60);
                  } else {
                    await snoozeToDate(item.id, opt.targetDate, opt.label);
                  }
                  setShowSnoozeBar(false);
                }}
                style={[
                  styles.snoozePill,
                  { backgroundColor: palette.accentSoft },
                ]}>
                <Text style={[styles.snoozePillText, { color: palette.accent }]}>
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {/* Action Buttons */}
      <View style={[styles.actionsRow, { borderTopColor: palette.border }]}>
        {item.status === 'pending' && (
          <>
            <Pressable
              onPress={() => teachPreferenceFromItem(item.id, 'always_ignore')}
              style={styles.btnGhost}>
              <Text style={[styles.btnGhostText, { color: palette.textMuted }]}>
                🚫 这类别烦我
              </Text>
            </Pressable>

            <View style={styles.actionsRight}>
              <Pressable
                onPress={() => syncReminderToSystem(item.id)}
                style={[styles.btnSoft, { backgroundColor: palette.surfaceSoft }]}>
                <Ionicons name="logo-apple" size={13} color={palette.text} />
                <Text style={[styles.btnSoftText, { color: palette.text }]}>
                  系统提醒
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setShowSnoozeBar((v) => !v)}
                style={[
                  styles.btnSoft,
                  {
                    backgroundColor: showSnoozeBar
                      ? palette.accentSoft
                      : palette.surfaceSoft,
                  },
                ]}>
                <Text
                  style={[
                    styles.btnSoftText,
                    { color: showSnoozeBar ? palette.accent : palette.text },
                  ]}>
                  ⏰ 延后
                </Text>
              </Pressable>

              <Pressable
                onPress={() => completeReminder(item.id)}
                style={[styles.btnPrimary, { backgroundColor: palette.accent }]}>
                <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                <Text style={styles.btnPrimaryText}>
                  {item.recurrence ? '打卡' : '完成'}
                </Text>
              </Pressable>
            </View>
          </>
        )}

        {item.status === 'ignored' && (
          <>
            <Pressable
              onPress={() => deleteReminder(item.id)}
              style={styles.btnGhost}>
              <Text style={[styles.btnGhostText, { color: palette.red }]}>删除</Text>
            </Pressable>

            <View style={styles.actionsRight}>
              <Pressable
                onPress={() => restoreReminder(item.id)}
                style={[styles.btnSoft, { backgroundColor: palette.surfaceSoft }]}>
                <Text style={[styles.btnSoftText, { color: palette.text }]}>
                  仅本次恢复
                </Text>
              </Pressable>

              <Pressable
                onPress={() => teachPreferenceFromItem(item.id, 'always_keep')}
                style={[styles.btnPrimary, { backgroundColor: '#7C3AED' }]}>
                <Text style={styles.btnPrimaryText}>⭐ 这类必提醒</Text>
              </Pressable>
            </View>
          </>
        )}

        {item.status === 'done' && (
          <View style={[styles.actionsRight, { marginLeft: 'auto' }]}>
            <Pressable
              onPress={() => restoreReminder(item.id)}
              style={[styles.btnSoft, { backgroundColor: palette.surfaceSoft }]}>
              <Text style={[styles.btnSoftText, { color: palette.text }]}>
                重新提醒
              </Text>
            </Pressable>
            <Pressable
              onPress={() => deleteReminder(item.id)}
              style={[styles.btnSoft, { backgroundColor: palette.redSoft }]}>
              <Text style={[styles.btnSoftText, { color: palette.red }]}>删除</Text>
            </Pressable>
          </View>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    padding: 15,
    marginBottom: 11,
    borderWidth: 1,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 10,
    elevation: 2,
  },
  cardPressed: {
    opacity: 0.95,
    transform: [{ scale: 0.995 }],
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleArea: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: 15.5,
    fontWeight: '700',
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  rawText: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 19,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 11,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 9,
  },
  chipText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  chipMutedText: {
    fontSize: 11,
    fontWeight: '500',
  },
  reasonBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 10,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
  },
  reasonText: {
    flex: 1,
    fontSize: 11.5,
  },
  snoozeDrawer: {
    marginTop: 10,
    padding: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  snoozeLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginBottom: 6,
  },
  snoozePills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  snoozePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  snoozePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 11,
    paddingTop: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  actionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  btnGhost: {
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  btnGhostText: {
    fontSize: 12,
    fontWeight: '600',
  },
  btnSoft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
  },
  btnSoftText: {
    fontSize: 12,
    fontWeight: '600',
  },
  btnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
  },
  btnPrimaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
