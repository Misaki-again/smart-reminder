import { Ionicons } from '@expo/vector-icons';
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
import { AI_PROVIDER_PRESETS, CATEGORY_META } from '@/constants/providers';
import { useSmartRemind } from '@/context/AppContext';
import {
  getTimelineBucket,
  TimelineBucketKey,
} from '@/services/localNlpEngine';
import type { ReminderCategory, ReminderItem, ReminderStatus } from '@/types/models';

const CATEGORY_FILTERS: { key: 'all' | ReminderCategory; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'parcel', label: CATEGORY_META.parcel.label },
  { key: 'schedule', label: CATEGORY_META.schedule.label },
  { key: 'finance', label: CATEGORY_META.finance.label },
  { key: 'travel', label: CATEGORY_META.travel.label },
  { key: 'task', label: CATEGORY_META.task.label },
];

const BUCKET_META: Record<TimelineBucketKey, { title: string; accent: string }> = {
  soon: { title: '🔥 即将到来 / 已超时', accent: '#DC2626' },
  today: { title: '☀️ 今天', accent: '#007AFF' },
  tomorrow: { title: '📅 明天', accent: '#7C3AED' },
  upcoming: { title: '🗓️ 后续日程', accent: '#6B7280' },
};

const BUCKET_ORDER: TimelineBucketKey[] = ['soon', 'today', 'tomorrow', 'upcoming'];

export default function HomeScreen() {
  const router = useRouter();
  const {
    reminders,
    now,
    rules,
    aiConfig,
    activeApiKey,
    isAnalyzing,
    clipboardCandidate,
    palette,
    captureAndAnalyze,
    dismissClipboardCandidate,
    checkClipboardForMessage,
    clearFilteredNoise,
    showToast,
  } = useSmartRemind();

  const [statusTab, setStatusTab] = useState<ReminderStatus>('pending');
  const [catFilter, setCatFilter] = useState<'all' | ReminderCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const counts = useMemo(() => {
    const pending = reminders.filter((r) => r.status === 'pending').length;
    const ignored = reminders.filter((r) => r.status === 'ignored').length;
    const done = reminders.filter((r) => r.status === 'done').length;
    const highPriority = reminders.filter(
      (r) =>
        r.status === 'pending' &&
        (r.priority === 'urgent' || r.priority === 'high')
    ).length;
    const totalHits = rules.reduce((acc, r) => acc + r.hitCount, 0);
    return { pending, ignored, done, highPriority, totalHits };
  }, [reminders, rules]);

  const filteredReminders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = reminders.filter((item) => {
      if (item.status !== statusTab) return false;
      if (
        statusTab === 'pending' &&
        catFilter !== 'all' &&
        item.category !== catFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${item.title} ${item.rawText} ${item.keyCode || ''} ${
          item.location || ''
        } ${item.sourceApp}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (statusTab === 'pending') {
      return [...list].sort((a, b) => {
        const ta = a.remindAt
          ? new Date(a.remindAt).getTime()
          : Number.MAX_SAFE_INTEGER;
        const tb = b.remindAt
          ? new Date(b.remindAt).getTime()
          : Number.MAX_SAFE_INTEGER;
        return ta - tb;
      });
    }
    return list;
  }, [catFilter, reminders, searchQuery, statusTab]);

  // Group pending reminders into clean chronological timeline buckets
  const timelineGroups = useMemo(() => {
    if (statusTab !== 'pending') return [];
    const map: Record<TimelineBucketKey, ReminderItem[]> = {
      soon: [],
      today: [],
      tomorrow: [],
      upcoming: [],
    };
    for (const item of filteredReminders) {
      map[getTimelineBucket(item.remindAt, now)].push(item);
    }
    return BUCKET_ORDER.filter((key) => map[key].length > 0).map((key) => ({
      key,
      title: BUCKET_META[key].title,
      items: map[key],
    }));
  }, [filteredReminders, now, statusTab]);

  const isCloudAIActive =
    aiConfig.providerId !== 'local_only' && activeApiKey.trim().length > 0;
  const providerName =
    AI_PROVIDER_PRESETS[aiConfig.providerId]?.name.split(' ')[0] || '本地';

  const handleAnalyzeClipboard = async () => {
    if (!clipboardCandidate) return;
    try {
      const created = await captureAndAnalyze({
        text: clipboardCandidate,
        sourceApp: '剪贴板',
      });
      if (created.status === 'pending') {
        setStatusTab('pending');
        showToast(created.notificationId ? '已安排通知：' + created.title : '已保存，未安排系统通知');
      } else {
        setStatusTab('ignored');
        showToast(`已自动过滤：${created.title}`);
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : '分析失败');
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        <View style={styles.container}>
          {/* Brand Header */}
          <View style={styles.headerRow}>
            <View>
              <Text style={[styles.subtitle, { color: palette.textMuted }]}>
                智能筛选手机信息 · 准点提醒
              </Text>
              <Text style={[styles.headerTitle, { color: palette.text }]}>
                Smart Reminder
              </Text>
            </View>

            <Pressable
              onPress={() => router.push('/(tabs)/settings' as never)}
              style={[
                styles.enginePill,
                {
                  backgroundColor: isCloudAIActive
                    ? palette.greenSoft
                    : palette.accentSoft,
                },
              ]}>
              <Ionicons
                name={isCloudAIActive ? 'cloud-done-outline' : 'lock-closed-outline'}
                size={13}
                color={isCloudAIActive ? palette.green : palette.accent}
              />
              <Text
                style={[
                  styles.engineText,
                  { color: isCloudAIActive ? palette.green : palette.accent },
                ]}>
                {isCloudAIActive ? `AI · ${providerName}` : '本机隐私引擎'}
              </Text>
            </Pressable>
          </View>

          {/* Smart Clipboard Detection Banner */}
          {clipboardCandidate && (
            <View
              style={[
                styles.clipBanner,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.accent,
                },
              ]}>
              <View style={styles.clipHeader}>
                <Ionicons name="clipboard-outline" size={16} color={palette.accent} />
                <Text style={[styles.clipTitle, { color: palette.accent }]}>
                  检测到剪贴板有新复制内容
                </Text>
              </View>
              <Text
                style={[styles.clipPreview, { color: palette.textSecondary }]}
                numberOfLines={2}>
                {clipboardCandidate}
              </Text>
              <View style={styles.clipActions}>
                <Pressable
                  onPress={dismissClipboardCandidate}
                  style={[
                    styles.clipDismissBtn,
                    { backgroundColor: palette.surfaceSoft },
                  ]}>
                  <Text
                    style={[styles.clipDismissText, { color: palette.textMuted }]}>
                    忽略
                  </Text>
                </Pressable>
                <Pressable
                  disabled={isAnalyzing}
                  onPress={handleAnalyzeClipboard}
                  style={[styles.clipAcceptBtn, { backgroundColor: palette.accent }]}>
                  {isAnalyzing ? (
                    <ActivityIndicator size="small" color="#FFF" />
                  ) : (
                    <Text style={styles.clipAcceptText}>一键分析是否需提醒</Text>
                  )}
                </Pressable>
              </View>
            </View>
          )}

          {/* KPI Overview Strip */}
          <View style={styles.kpiGrid}>
            <View
              style={[
                styles.kpiCard,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}>
              <Text style={[styles.kpiValue, { color: palette.accent }]}>
                {counts.pending}
              </Text>
              <Text style={[styles.kpiLabel, { color: palette.textMuted }]}>
                待提醒
              </Text>
            </View>
            <View
              style={[
                styles.kpiCard,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}>
              <Text style={[styles.kpiValue, { color: palette.amber }]}>
                {counts.highPriority}
              </Text>
              <Text style={[styles.kpiLabel, { color: palette.textMuted }]}>
                重要/紧急
              </Text>
            </View>
            <View
              style={[
                styles.kpiCard,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}>
              <Text style={[styles.kpiValue, { color: palette.textMuted }]}>
                {counts.ignored}
              </Text>
              <Text style={[styles.kpiLabel, { color: palette.textMuted }]}>
                已挡噪音
              </Text>
            </View>
            <Pressable
              onPress={() => router.push('/(tabs)/memory' as never)}
              style={[
                styles.kpiCard,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}>
              <Text style={[styles.kpiValue, { color: palette.purple }]}>
                {counts.totalHits}
              </Text>
              <Text style={[styles.kpiLabel, { color: palette.textMuted }]}>
                记忆命中
              </Text>
            </Pressable>
          </View>

          {/* Quick Entry Bar */}
          <View style={styles.quickBar}>
            <Pressable
              onPress={() => router.push('/(tabs)/capture' as never)}
              style={[styles.quickCaptureBtn, { backgroundColor: palette.accent }]}>
              <Ionicons name="sparkles" size={16} color="#FFFFFF" />
              <Text style={styles.quickCaptureText}>
                粘贴消息 / 批量分拣 / 截图识别
              </Text>
            </Pressable>

            <Pressable
              onPress={async () => {
                await checkClipboardForMessage();
                showToast('已扫描剪贴板');
              }}
              style={[
                styles.quickClipIconBtn,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}>
              <Ionicons name="clipboard-outline" size={19} color={palette.accent} />
            </Pressable>
          </View>

          {/* Search Input */}
          <View
            style={[
              styles.searchBox,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <Ionicons name="search-outline" size={17} color={palette.textMuted} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="搜索取件码、会议、账单或关键词…"
              placeholderTextColor={palette.textMuted}
              style={[styles.searchInput, { color: palette.text }]}
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={17} color={palette.textMuted} />
              </Pressable>
            )}
          </View>

          {/* Segmented Control */}
          <View
            style={[styles.segmented, { backgroundColor: palette.segmentedBg }]}>
            {(
              [
                { key: 'pending', label: '待提醒', count: counts.pending },
                { key: 'ignored', label: '已过滤', count: counts.ignored },
                { key: 'done', label: '已完成', count: counts.done },
              ] as const
            ).map((seg) => {
              const active = statusTab === seg.key;
              return (
                <Pressable
                  key={seg.key}
                  onPress={() => setStatusTab(seg.key)}
                  style={[
                    styles.segBtn,
                    active && { backgroundColor: palette.surface },
                  ]}>
                  <Text
                    style={[
                      styles.segText,
                      {
                        color: active ? palette.text : palette.textMuted,
                        fontWeight: active ? '700' : '600',
                      },
                    ]}>
                    {seg.label} {seg.count}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Category Filter Chips (Pending tab) */}
          {statusTab === 'pending' && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.catScroll}>
              {CATEGORY_FILTERS.map((cat) => {
                const active = catFilter === cat.key;
                return (
                  <Pressable
                    key={cat.key}
                    onPress={() => setCatFilter(cat.key)}
                    style={[
                      styles.catPill,
                      {
                        backgroundColor: active
                          ? palette.pillActiveBg
                          : palette.surface,
                        borderColor: active
                          ? palette.pillActiveBg
                          : palette.border,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.catPillText,
                        {
                          color: active
                            ? palette.pillActiveText
                            : palette.textSecondary,
                        },
                      ]}>
                      {cat.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {/* One-tap clear noise bar on Ignored tab */}
          {statusTab === 'ignored' && counts.ignored > 0 && (
            <View style={styles.noiseHeaderRow}>
              <Text style={[styles.noiseHint, { color: palette.textMuted }]}>
                点「⭐ 这类必提醒」可永久纠偏 AI
              </Text>
              <Pressable onPress={clearFilteredNoise}>
                <Text style={[styles.clearNoiseText, { color: palette.red }]}>
                  一键清空噪音
                </Text>
              </Pressable>
            </View>
          )}

          {/* Reminder Cards / Timeline Sections */}
          {filteredReminders.length === 0 ? (
            <View
              style={[
                styles.emptyBox,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}>
              <Ionicons
                name={
                  statusTab === 'pending'
                    ? 'notifications-off-outline'
                    : statusTab === 'ignored'
                    ? 'shield-checkmark-outline'
                    : 'checkmark-done-circle-outline'
                }
                size={40}
                color={palette.textMuted}
              />
              <Text style={[styles.emptyTitle, { color: palette.text }]}>
                {statusTab === 'pending'
                  ? '当前没有待处理的提醒'
                  : statusTab === 'ignored'
                  ? '暂无被过滤的广告或闲聊'
                  : '还没有已完成的事项'}
              </Text>
              <Text style={[styles.emptySub, { color: palette.textMuted }]}>
                {statusTab === 'pending'
                  ? '前往「智能捕获」粘贴单条消息或整段群聊记录，支持实时语义预览与批量分拣'
                  : statusTab === 'ignored'
                  ? '如果某条信息被误判，点「⭐ 这类必提醒」AI 就会永远记住你的偏好'
                  : '完成的提醒会归档在这里，重复提醒打卡后会自动顺延到下一周期'}
              </Text>
            </View>
          ) : statusTab === 'pending' ? (
            timelineGroups.map((group) => (
              <View key={group.key} style={styles.sectionBlock}>
                <View style={styles.sectionHeader}>
                  <Text
                    style={[styles.sectionHeaderTitle, { color: palette.textSecondary }]}>
                    {group.title}
                  </Text>
                  <Text
                    style={[styles.sectionHeaderCount, { color: palette.textMuted }]}>
                    {group.items.length} 条
                  </Text>
                </View>
                {group.items.map((item) => (
                  <ReminderCard key={item.id} item={item} />
                ))}
              </View>
            ))
          ) : (
            filteredReminders.map((item) => (
              <ReminderCard key={item.id} item={item} />
            ))
          )}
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
    paddingBottom: 32,
  },
  container: {
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  subtitle: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  enginePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
  },
  engineText: {
    fontSize: 12,
    fontWeight: '700',
  },
  clipBanner: {
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1.5,
  },
  clipHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  clipTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  clipPreview: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 10,
  },
  clipActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  clipDismissBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  clipDismissText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  clipAcceptBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
  },
  clipAcceptText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  kpiGrid: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  kpiCard: {
    flex: 1,
    borderRadius: 16,
    paddingVertical: 11,
    alignItems: 'center',
    borderWidth: 1,
  },
  kpiValue: {
    fontSize: 20,
    fontWeight: '800',
  },
  kpiLabel: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: '600',
  },
  quickBar: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  quickCaptureBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
    borderRadius: 14,
  },
  quickCaptureText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  quickClipIconBtn: {
    width: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    borderWidth: 1,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 12,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  segmented: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    marginBottom: 12,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  segText: {
    fontSize: 13,
  },
  catScroll: {
    gap: 7,
    paddingBottom: 12,
  },
  catPill: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  catPillText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  noiseHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  noiseHint: {
    fontSize: 12,
  },
  clearNoiseText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  sectionBlock: {
    marginBottom: 6,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  sectionHeaderTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  sectionHeaderCount: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  emptyBox: {
    borderRadius: 20,
    paddingVertical: 40,
    paddingHorizontal: 24,
    alignItems: 'center',
    borderWidth: 1,
  },
  emptyTitle: {
    marginTop: 10,
    fontSize: 15.5,
    fontWeight: '700',
  },
  emptySub: {
    marginTop: 6,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
});
