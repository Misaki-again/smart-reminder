import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useSmartRemind } from '@/context/AppContext';

const QUICK_HABIT_TEMPLATES = [
  '老板老张发的消息一律紧急提醒',
  '包含「报销」的都要提醒我',
  '来自「潮流服饰旗舰店」的通知别烦我',
  '包含「直播间」的消息一律忽略',
];

const PARCEL_HOURS = [
  { label: '17:30', h: 17, m: 30 },
  { label: '18:30', h: 18, m: 30 },
  { label: '19:30', h: 19, m: 30 },
  { label: '20:30', h: 20, m: 30 },
];

const LEAD_MINUTES = [10, 15, 30, 60];

export default function MemoryScreen() {
  const {
    rules,
    timing,
    palette,
    addNaturalRule,
    toggleRule,
    deleteRule,
    updateTiming,
    showToast,
  } = useSmartRemind();

  const [ruleInput, setRuleInput] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'always_keep' | 'always_ignore'>(
    'all'
  );

  const stats = useMemo(() => {
    const keepCount = rules.filter((r) => r.action === 'always_keep').length;
    const ignoreCount = rules.filter((r) => r.action === 'always_ignore').length;
    const totalHits = rules.reduce((acc, r) => acc + r.hitCount, 0);
    return { total: rules.length, keepCount, ignoreCount, totalHits };
  }, [rules]);

  const displayedRules = useMemo(() => {
    if (filterType === 'all') return rules;
    return rules.filter((r) => r.action === filterType);
  }, [filterType, rules]);

  const handleAddRule = async () => {
    if (!ruleInput.trim()) {
      showToast('先输入一句你的偏好习惯吧');
      return;
    }
    const created = await addNaturalRule(ruleInput);
    if (created) {
      setRuleInput('');
    } else {
      showToast('未能识别这句话，试试「包含报销的必提醒」');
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
            越用越懂你 · 自动同步至 AI 提示词
          </Text>
          <Text style={[styles.headerTitle, { color: palette.text }]}>偏好记忆</Text>

          {/* Hero Card */}
          <View
            style={[
              styles.heroCard,
              {
                backgroundColor: palette.surface,
                borderColor: palette.purpleBorder,
              },
            ]}>
            <View style={styles.heroTop}>
              <View
                style={[styles.heroIconWrap, { backgroundColor: palette.purpleSoft }]}>
                <Ionicons name="sparkles" size={22} color={palette.purple} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.heroTitle, { color: palette.text }]}>
                  你的专属判断大脑
                </Text>
                <Text style={[styles.heroDesc, { color: palette.textSecondary }]}>
                  无论你在卡片上点过「⭐ 这类必提醒」还是「🚫 这类别烦我」，都会沉淀到这里，永久影响后续所有 AI 与本机引擎判断。
                </Text>
              </View>
            </View>

            <View style={[styles.heroStats, { borderTopColor: palette.border }]}>
              <View style={styles.statBox}>
                <Text style={[styles.statNum, { color: palette.text }]}>
                  {stats.keepCount}
                </Text>
                <Text style={[styles.statLabel, { color: palette.textMuted }]}>
                  必提醒白名单
                </Text>
              </View>
              <View
                style={[styles.statDivider, { backgroundColor: palette.border }]}
              />
              <View style={styles.statBox}>
                <Text style={[styles.statNum, { color: palette.text }]}>
                  {stats.ignoreCount}
                </Text>
                <Text style={[styles.statLabel, { color: palette.textMuted }]}>
                  免打扰黑名单
                </Text>
              </View>
              <View
                style={[styles.statDivider, { backgroundColor: palette.border }]}
              />
              <View style={styles.statBox}>
                <Text style={[styles.statNum, { color: palette.purple }]}>
                  {stats.totalHits}
                </Text>
                <Text style={[styles.statLabel, { color: palette.textMuted }]}>
                  累计生效次数
                </Text>
              </View>
            </View>
          </View>

          {/* Teach via Natural Language */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              用一句话教它新习惯
            </Text>
            <Text style={[styles.sectionSub, { color: palette.textMuted }]}>
              直接像平时说话一样输入你想关注或想屏蔽的人、商家、关键词：
            </Text>

            <View style={styles.inputRow}>
              <TextInput
                value={ruleInput}
                onChangeText={setRuleInput}
                placeholder="例如：物业发的消息必提醒 / 拼多多促销别烦我"
                placeholderTextColor={palette.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: palette.surfaceSoft,
                    borderColor: palette.borderStrong,
                    color: palette.text,
                  },
                ]}
                onSubmitEditing={handleAddRule}
              />
              <Pressable onPress={handleAddRule} style={styles.addBtn}>
                <Text style={styles.addBtnText}>记住</Text>
              </Pressable>
            </View>

            <View style={styles.templateWrap}>
              {QUICK_HABIT_TEMPLATES.map((tpl) => (
                <Pressable
                  key={tpl}
                  onPress={() => setRuleInput(tpl)}
                  style={[styles.tplChip, { backgroundColor: palette.purpleSoft }]}>
                  <Text style={[styles.tplText, { color: palette.purple }]}>
                    + {tpl}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          {/* Learned Rules List */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <View style={styles.rulesHeader}>
              <Text style={[styles.sectionTitle, { color: palette.text }]}>
                已记住的规则 ({rules.length})
              </Text>
            </View>

            <View style={styles.filterRow}>
              {(
                [
                  { key: 'all', label: '全部' },
                  { key: 'always_keep', label: '⭐ 必提醒' },
                  { key: 'always_ignore', label: '🚫 别烦我' },
                ] as const
              ).map((f) => {
                const active = filterType === f.key;
                return (
                  <Pressable
                    key={f.key}
                    onPress={() => setFilterType(f.key)}
                    style={[
                      styles.filterBtn,
                      {
                        backgroundColor: active
                          ? palette.pillActiveBg
                          : palette.surfaceSoft,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.filterBtnText,
                        {
                          color: active
                            ? palette.pillActiveText
                            : palette.textSecondary,
                        },
                      ]}>
                      {f.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {displayedRules.length === 0 ? (
              <Text style={[styles.emptyRules, { color: palette.textMuted }]}>
                该分类下还没有规则，在上方输入或在提醒卡片上点反馈按钮即可自动生成。
              </Text>
            ) : (
              displayedRules.map((rule) => {
                const isKeep = rule.action === 'always_keep';
                const originLabel =
                  rule.origin === 'user_feedback'
                    ? '来自卡片纠偏反馈'
                    : rule.origin === 'manual'
                    ? '手动添加习惯'
                    : '系统基础护栏';
                const fieldLabel =
                  rule.matchField === 'sender'
                    ? '来源'
                    : rule.matchField === 'keyword'
                    ? '关键词'
                    : '类别';

                return (
                  <View
                    key={rule.id}
                    style={[
                      styles.ruleItem,
                      { borderTopColor: palette.border },
                      !rule.enabled && { opacity: 0.5 },
                    ]}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.ruleTagRow}>
                        <View
                          style={[
                            styles.actionTag,
                            {
                              backgroundColor: isKeep
                                ? palette.greenSoft
                                : palette.surfaceSoft,
                            },
                          ]}>
                          <Text
                            style={[
                              styles.actionTagText,
                              { color: isKeep ? palette.green : palette.textMuted },
                            ]}>
                            {isKeep ? '⭐ 必提醒' : '🚫 别烦我'}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.ruleMetaBadge,
                            { color: palette.textMuted },
                          ]}>
                          {fieldLabel}：{rule.pattern}
                        </Text>
                      </View>

                      <Text style={[styles.ruleLabel, { color: palette.text }]}>
                        {rule.label}
                      </Text>
                      <Text style={[styles.ruleSub, { color: palette.textMuted }]}>
                        {originLabel} · 已命中 {rule.hitCount} 次
                      </Text>
                    </View>

                    <View style={styles.ruleControls}>
                      <Switch
                        value={rule.enabled}
                        onValueChange={() => toggleRule(rule.id)}
                        thumbColor="#FFFFFF"
                        trackColor={{ false: '#D1D5DB', true: '#7C3AED' }}
                      />
                      <Pressable
                        onPress={() => deleteRule(rule.id)}
                        hitSlop={8}
                        style={styles.trashBtn}>
                        <Ionicons
                          name="trash-outline"
                          size={17}
                          color={palette.red}
                        />
                      </Pressable>
                    </View>
                  </View>
                );
              })
            )}
          </View>

          {/* Timing Habits */}
          <View
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>
              作息与默认提醒习惯
            </Text>
            <Text style={[styles.sectionSub, { color: palette.textMuted }]}>
              当消息里没有写死具体几点提醒时，按你的生活节奏自动安排：
            </Text>

            <Text style={[styles.prefGroupLabel, { color: palette.textSecondary }]}>
              📦 快递取件默认提醒时间（下班顺路）
            </Text>
            <View style={styles.choiceRow}>
              {PARCEL_HOURS.map((opt) => {
                const active =
                  timing.parcelDefaultHour === opt.h &&
                  timing.parcelDefaultMinute === opt.m;
                return (
                  <Pressable
                    key={opt.label}
                    onPress={() =>
                      updateTiming({
                        parcelDefaultHour: opt.h,
                        parcelDefaultMinute: opt.m,
                      })
                    }
                    style={[
                      styles.choicePill,
                      {
                        backgroundColor: active
                          ? palette.accent
                          : palette.surfaceSoft,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.choiceText,
                        { color: active ? '#FFFFFF' : palette.textSecondary },
                      ]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text
              style={[
                styles.prefGroupLabel,
                { marginTop: 14, color: palette.textSecondary },
              ]}>
              📅 会议 / 日程默认提前多久喊你
            </Text>
            <View style={styles.choiceRow}>
              {LEAD_MINUTES.map((min) => {
                const active = timing.meetingLeadMinutes === min;
                return (
                  <Pressable
                    key={min}
                    onPress={() => updateTiming({ meetingLeadMinutes: min })}
                    style={[
                      styles.choicePill,
                      {
                        backgroundColor: active
                          ? palette.accent
                          : palette.surfaceSoft,
                      },
                    ]}>
                    <Text
                      style={[
                        styles.choiceText,
                        { color: active ? '#FFFFFF' : palette.textSecondary },
                      ]}>
                      提前 {min} 分钟
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={[styles.switchRow, { borderTopColor: palette.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.switchTitle, { color: palette.text }]}>
                  🌙 夜间免打扰顺延 (23:00 - 08:30)
                </Text>
                <Text style={[styles.switchDesc, { color: palette.textMuted }]}>
                  深夜收到的非紧急快递或待办，自动顺延到第二天早上 08:30 提醒
                </Text>
              </View>
              <Switch
                value={timing.quietHoursEnabled}
                onValueChange={(v) => updateTiming({ quietHoursEnabled: v })}
                thumbColor="#FFFFFF"
                trackColor={{ false: '#D1D5DB', true: palette.accent }}
              />
            </View>

            <View style={[styles.switchRow, { borderTopColor: palette.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.switchTitle, { color: palette.text }]}>
                  📋 打开应用自动感应剪贴板
                </Text>
                <Text style={[styles.switchDesc, { color: palette.textMuted }]}>
                  在微信/短信长按复制后切回应用，顶部直接提示一键设提醒
                </Text>
              </View>
              <Switch
                value={timing.autoDetectClipboard}
                onValueChange={(v) => updateTiming({ autoDetectClipboard: v })}
                thumbColor="#FFFFFF"
                trackColor={{ false: '#D1D5DB', true: palette.accent }}
              />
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
  heroCard: {
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1.5,
  },
  heroTop: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  heroIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: 16.5,
    fontWeight: '800',
  },
  heroDesc: {
    marginTop: 4,
    fontSize: 12.5,
    lineHeight: 18,
  },
  heroStats: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
  },
  statDivider: {
    width: 1,
    height: 26,
  },
  statNum: {
    fontSize: 19,
    fontWeight: '800',
  },
  statLabel: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: '600',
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
  inputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
  },
  addBtn: {
    backgroundColor: '#7C3AED',
    paddingHorizontal: 18,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  templateWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  tplChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  tplText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  rulesHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 12,
  },
  filterBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  filterBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyRules: {
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 20,
  },
  ruleItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  ruleTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  actionTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  actionTagText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  ruleMetaBadge: {
    fontSize: 11,
    fontWeight: '600',
  },
  ruleLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  ruleSub: {
    marginTop: 2,
    fontSize: 11.5,
  },
  ruleControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  trashBtn: {
    padding: 4,
  },
  prefGroupLabel: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
  },
  choiceRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  choicePill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 10,
  },
  choiceText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  switchTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  switchDesc: {
    marginTop: 2,
    fontSize: 12,
    lineHeight: 17,
  },
});
