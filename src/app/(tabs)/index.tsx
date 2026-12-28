import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, SectionList, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AgendaEmpty } from '@/components/AgendaEmpty';
import { IconButton, Options, toggleButtonState } from '@/components/Controls';
import { OccurrenceCard } from '@/components/OccurrenceCard';
import { ReminderCard } from '@/components/ReminderCard';
import { CATEGORIES } from '@/constants/quickEntries';
import { useSmartRemind } from '@/context/AppContext';
import { buildAgenda, type AgendaEntry, type AgendaQuery, type AgendaSection, type AgendaScope } from '@/services/agenda';
import { addDays, dayKey, WEEKDAYS } from '@/services/localCalendar';
import { notificationNote } from '@/services/reminderStore';
import type { ReminderStatus } from '@/types/models';

const DEFAULT_QUERY: AgendaQuery = { status: 'pending', scope: 'all', category: 'all', search: '' };
const SCOPES = [
  { key: 'all', label: '全部' }, { key: 'week', label: '近 7 天' },
  { key: 'important', label: '重要' }, { key: 'overdue', label: '已逾期' },
] as const;

export default function HomeScreen() {
  const router = useRouter();
  const { reminders, now, palette: p, clipboardCandidate, dismissClipboardCandidate, captureAndAnalyze,
    isAnalyzing, showToast, clearFilteredNoise, timing } = useSmartRemind();
  const list = useRef<SectionList<AgendaEntry, AgendaSection>>(null);
  const creating = useRef<{ previous?: string } | null>(null);
  const [query, setQuery] = useState<AgendaQuery>(DEFAULT_QUERY);
  const [searching, setSearching] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const { status, category, search, scope } = query;
  const pending = status === 'pending';
  // Returning after midnight must never leave an invisible day filter active.
  const day = query.day && query.day >= dayKey(now) && query.day <= dayKey(addDays(now, 6)) ? query.day : undefined;
  const { counts, scopes, days, sections } = useMemo(
    () => buildAgenda(reminders, { ...query, day }, now), [reminders, day, query, now]
  );
  const filtered = !!(search.trim() || day || category !== 'all' || scope !== 'all');
  const forecasts = days.reduce((sum, d) => sum + (day && day !== d.key ? 0 : d.forecast), 0);
  const reset = () => {
    setQuery({ ...DEFAULT_QUERY, status });
    setSearching(false);
    setConfirmClear(false);
  };
  const toggleSearch = () => {
    list.current?.getScrollResponder()?.scrollTo({ y: 0, animated: false });
    if (searching) reset();
    else setSearching(true);
  };
  useFocusEffect(useCallback(() => {
    if (!creating.current) return;
    const { previous } = creating.current;
    creating.current = null;
    const added = reminders[0];
    // Cancelling preserves the current view. Reset only when the new reminder would be hidden.
    if (!added || added.id === previous || added.engine !== 'manual' ||
        sections.some(section => section.data.includes(added))) return;
    setQuery(DEFAULT_QUERY);
    setSearching(false);
    setConfirmClear(false);
  }, [reminders, sections]));
  const create = () => {
    creating.current = { previous: reminders[0]?.id };
    router.push({ pathname: '/new', params: day ? { day } : {} });
  };
  const selectScope = (next: AgendaScope) => setQuery({ ...query, scope: next, day: undefined });
  const analyzeClipboard = async () => {
    if (!clipboardCandidate || isAnalyzing) return;
    try {
      const item = await captureAndAnalyze({ text: clipboardCandidate, sourceApp: '剪贴板' });
      setQuery({ ...DEFAULT_QUERY, status: item.status });
      showToast(item.status === 'pending' ? '已保存提醒' + notificationNote([item]) : '已过滤这条消息');
    } catch (e) {
      showToast(e instanceof Error ? e.message : '分析失败');
    }
  };
  const tabs = [
    { key: 'pending', label: '待办 ' + counts.pending },
    { key: 'done', label: '已完成 ' + counts.done },
    { key: 'ignored', label: '已过滤 ' + counts.ignored },
  ] as const;

  const controls = (
    <View style={{ gap: 12 }}>
      {searching && (
        <View style={{ gap: 10 }}>
          <View style={[styles.search, { backgroundColor: p.surface, borderColor: p.borderStrong }]}>
            <Ionicons name="search" size={18} color={p.textMuted} />
            <TextInput accessibilityLabel="搜索提醒" placeholder="搜索取件码、标题、地点或来源" value={search}
              placeholderTextColor={p.textMuted} autoFocus style={{ flex: 1, color: p.text, fontSize: 15, minHeight: 44 }}
              onChangeText={value => { setQuery({ ...query, search: value }); setConfirmClear(false); }} />
            {!!search && <IconButton label="清空搜索" name="close-circle" size={18} color={p.textMuted}
              onPress={() => setQuery({ ...query, search: '' })} />}
          </View>
          {pending && <Options<AgendaQuery['category']> label="按分类筛选"
            options={[{ key: 'all', label: '全部' }, ...CATEGORIES]} value={category}
            onChange={key => setQuery({ ...query, category: key })} />}
        </View>
      )}
      <Options<ReminderStatus> label="提醒状态" options={tabs} value={status} onChange={value => {
        setQuery({ ...DEFAULT_QUERY, status: value, search });
        setConfirmClear(false);
      }} />
      {pending && (
        <>
          <View style={[styles.week, { backgroundColor: p.surface, borderColor: p.border }]}>
            {days.map(({ date, key, count, forecast }, index) => {
              const active = day === key;
              const today = index === 0;
              const color = active ? 'white' : today ? p.accent : p.text;
              return (
                <Pressable accessibilityRole="button" key={key} {...toggleButtonState(active)}
                  accessibilityLabel={key + '，' + count + ' 条待办' + (forecast ? '，预计 ' + forecast + ' 条' : '')}
                  onPress={() => setQuery({ ...query, day: active ? undefined : key, scope: 'all' })}
                  style={({ pressed }) => [styles.day, { backgroundColor: active ? '#305BE0'
                    : today || pressed ? p.accentSoft : 'transparent' }]}>
                  <Text style={{ fontSize: 12, color: active || today ? color : p.textMuted }}>
                    {today ? '今' : WEEKDAYS[date.getDay()]}
                  </Text>
                  <Text style={[styles.dayNumber, { color }]}>{date.getDate()}</Text>
                  <View style={styles.dots}>
                    {!!count && <View style={[styles.dot, { backgroundColor: active ? 'white' : p.accent }]} />}
                    {!!forecast && <View style={[styles.dot, { borderColor: active ? 'white' : p.purple, borderWidth: 1.5 }]} />}
                  </View>
                </Pressable>
              );
            })}
          </View>
          {!!reminders.length && (
            <View style={styles.scopes}>
              {SCOPES.map(option => {
                const selected = !day && option.key === scope;
                const late = option.key === 'overdue' && scopes.overdue > 0;
                return (
                  <Pressable accessibilityRole="button" {...toggleButtonState(selected)}
                    key={option.key} onPress={() => selectScope(option.key)}
                    style={[styles.scope, { backgroundColor: selected ? p.pillActiveBg : 'transparent' }]}>
                    <Text style={{ fontWeight: '600', fontSize: 13,
                      color: selected ? p.pillActiveText : late ? p.red : p.textSecondary }}>
                      {option.label}{late ? ' ' + scopes.overdue : ''}
                    </Text>
                  </Pressable>
                );
              })}
              <IconButton name="options-outline" size={19} color={searching ? p.accent : p.textSecondary}
                label="分类筛选" onPress={toggleSearch} />
            </View>
          )}
          {forecasts > 0 && <Text style={[styles.forecast, { color: p.textSecondary }]}>
            {day || scope === 'week' ? '预计的 ' + forecasts + ' 次提醒需完成或跳过上一条才会安排。'
              : '空心圆表示预计的重复提醒，点日期或「近 7 天」查看。'}
          </Text>}
        </>
      )}
      {clipboardCandidate && timing.autoDetectClipboard && (
        <View style={[styles.banner, { backgroundColor: p.surface }]}>
          <Text numberOfLines={2} style={{ fontSize: 14, color: p.text }}>{clipboardCandidate}</Text>
          <View style={styles.between}>
            <Pressable accessibilityRole="button" onPress={dismissClipboardCandidate} hitSlop={8}>
              <Text style={{ color: p.textMuted }}>忽略这次</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={isAnalyzing} onPress={analyzeClipboard} hitSlop={8}>
              <Text style={{ color: p.accent }}>{isAnalyzing ? '正在分析…' : '分析剪贴板内容'}</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }} edges={['top', 'left', 'right']}>
      <View style={[styles.between, styles.header, styles.container]}>
        <View style={{ flexShrink: 1 }}>
          <Text style={[styles.dateLine, { color: p.textMuted }]}>
            {now.getMonth() + 1} 月 {now.getDate()} 日　星期{WEEKDAYS[now.getDay()]}
          </Text>
          <Text style={[styles.title, { color: p.text }]}>我的提醒</Text>
        </View>
        <View style={styles.row}>
          <IconButton name={searching ? 'close' : 'search-outline'} label={searching ? '关闭搜索' : '搜索提醒'}
            onPress={toggleSearch} color={p.textSecondary} />
          <Pressable accessibilityRole="button" accessibilityLabel="新建" onPress={create}
            style={({ pressed }) => [styles.new, { opacity: pressed ? 0.8 : 1 }]}>
            <Ionicons name="add" size={19} color="white" />
            <Text style={styles.newLabel}>新建</Text>
          </Pressable>
        </View>
      </View>
      <SectionList ref={list} style={[styles.container, { flex: 1 }]} sections={sections}
        showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        stickySectionHeadersEnabled={false} keyExtractor={item => item.id} contentContainerStyle={styles.list}
        ListHeaderComponent={controls}
        renderSectionHeader={({ section }) => (
          <View style={[styles.between, styles.heading]}>
            <View style={styles.row}>
              <Text style={[styles.sectionLabel, { color: section.key === 'overdue' ? p.red : p.text }]}>
                {section.title}
              </Text>
              <Text style={{ color: p.textMuted, fontSize: 14 }}>{section.data.length}</Text>
            </View>
            {status === 'ignored' && !search.trim() && <Pressable accessibilityRole="button" hitSlop={6}
              onPress={() => {
                if (confirmClear) clearFilteredNoise();
                setConfirmClear(!confirmClear);
              }}>
              <Text style={{ color: p.red }}>{confirmClear ? '确认清空全部' : '清空已过滤'}</Text>
            </Pressable>}
            {section.key === 'overdue' && !day && scope === 'all' &&
              <Text style={{ fontSize: 12, color: p.textMuted }}>点 ··· 延后</Text>}
          </View>
        )}
        renderItem={({ item }) => 'kind' in item ? <OccurrenceCard entry={item} /> : <ReminderCard item={item} grouped />}
        ListEmptyComponent={<AgendaEmpty status={status} day={day} filtered={filtered} create={create} reset={reset} />}
        ListFooterComponent={pending && sections.length > 0 && Platform.OS === 'web' ? (
          <Text style={[styles.disclaimer, { color: p.textMuted }]}>网页仅保存到当前浏览器，手机本地通知需安装 App。</Text>
        ) : undefined} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', alignSelf: 'center', maxWidth: 740 },
  header: { paddingHorizontal: 20, paddingTop: 17, paddingBottom: 13 },
  dateLine: { fontSize: 13, fontWeight: '500', marginBottom: 3 },
  title: { fontSize: 28, fontWeight: '700', lineHeight: 37 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  new: { borderRadius: 22, minHeight: 40, paddingHorizontal: 14, flexDirection: 'row', gap: 3,
    backgroundColor: '#305BE0', alignItems: 'center', justifyContent: 'center' },
  newLabel: { color: 'white', fontSize: 15, fontWeight: '600' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 13, paddingLeft: 13, borderWidth: 1 },
  week: { flexDirection: 'row', borderRadius: 19, padding: 6, borderWidth: 1, gap: 2 },
  day: { flex: 1, gap: 4, alignItems: 'center', paddingVertical: 8, borderRadius: 14 },
  dayNumber: { fontVariant: ['tabular-nums'], fontSize: 18, fontWeight: '600' },
  dots: { flexDirection: 'row', gap: 4, minHeight: 6 },
  dot: { width: 6, height: 6, borderRadius: 4 },
  forecast: { fontSize: 12, lineHeight: 18, paddingHorizontal: 4, marginTop: -4 },
  scopes: { flexDirection: 'row', alignItems: 'center', gap: 1, justifyContent: 'space-between' },
  scope: { paddingHorizontal: 9, minHeight: 35, borderRadius: 20, alignItems: 'center',
    justifyContent: 'center', flexShrink: 1 },
  banner: { padding: 16, borderRadius: 16, gap: 14 },
  list: { paddingHorizontal: 16, paddingBottom: 32 },
  heading: { paddingHorizontal: 3, paddingTop: 15, paddingBottom: 10 },
  sectionLabel: { fontSize: 17, fontWeight: '700' },
  disclaimer: { fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 9 },
});
