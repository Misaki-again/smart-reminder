import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ActionButton, IconButton, Options } from '@/components/Controls';
import { TimingSettings } from '@/components/TimingSettings';
import { useSmartRemind } from '@/context/AppContext';
import { analyzeWithLocalEngine } from '@/services/localNlpEngine';
import { parseNaturalLanguageRule, sameCondition } from '@/services/preferenceMemory';
import type { MemoryRuleAction } from '@/types/models';

const TABS = [{ key: 'rules', label: '消息规则' }, { key: 'timing', label: '提醒时间' }] as const;
const EXAMPLES = [
  { title: '紧急联系人', text: '老板老张发的消息一律紧急提醒' },
  { title: '关注报销', text: '包含「报销」的都要提醒我' },
  { title: '忽略推广', text: '来自「潮流服饰旗舰店」的通知别烦我' },
  { title: '忽略直播', text: '包含「直播间」的消息一律忽略' },
];

export default function MemoryScreen() {
  const { rules, timing, now, palette: p, addNaturalRule, toggleRule, deleteRule } = useSmartRemind();
  const [tab, setTab] = useState<'rules' | 'timing'>('rules');
  const [input, setInput] = useState('');
  const [sample, setSample] = useState('');
  const [testing, setTesting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'all' | MemoryRuleAction>('all');
  const draft = useMemo(() => parseNaturalLanguageRule(input), [input]);
  const previous = draft && rules.find(rule => sameCondition(rule, draft));
  const simulation = useMemo(() => {
    if (!testing || !sample.trim()) return null;
    const staged = draft ? [{ ...draft, id: 'preview', createdAt: now.toISOString(), hitCount: 0 },
      ...rules.filter(rule => !sameCondition(rule, draft))] : rules;
    return analyzeWithLocalEngine({ text: sample.trim(), now }, staged, timing);
  }, [draft, now, rules, sample, testing, timing]);
  const enabled = rules.filter(rule => rule.enabled).length;
  const hits = rules.reduce((sum, rule) => sum + rule.hitCount, 0);
  const keep = rules.filter(rule => rule.action === 'always_keep').length;
  const actions = [
    { key: 'all', label: '全部 ' + rules.length },
    { key: 'always_keep', label: '提醒 ' + keep },
    { key: 'always_ignore', label: '忽略 ' + (rules.length - keep) },
  ] as const;
  const visible = rules.filter(rule => filter === 'all' || rule.action === filter);
  const panel = [styles.panel, { borderColor: p.border, backgroundColor: p.surface }];
  const note = [styles.note, { color: p.textMuted }];
  const label = [styles.label, { color: p.text }];
  const field = [styles.input, { color: p.text, backgroundColor: p.surfaceSoft }];
  const save = async () => {
    if (!draft || busy) return;
    setBusy(true);
    Keyboard.dismiss();
    try {
      if (await addNaturalRule(input)) {
        setFilter('all');
        setInput('');
      }
    } finally { setBusy(false); }
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
        <View>
          <Text style={note}>已启用 {enabled} 条规则　共命中 {hits} 次</Text>
          <Text style={[styles.title, { color: p.text }]}>偏好记忆</Text>
        </View>
        <Options label="偏好设置" options={TABS} value={tab} onChange={setTab} />
        {tab === 'timing' ? <TimingSettings /> : (
          <>
            <View style={panel}>
              <Text style={label}>用一句话添加规则</Text>
              <TextInput accessibilityLabel="规则内容" style={field} value={input} onChangeText={setInput}
                placeholder="例如，物业发的消息必须提醒" placeholderTextColor={p.textMuted}
                multiline maxLength={160} editable={!busy} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}
                keyboardShouldPersistTaps="handled">
                {EXAMPLES.map(entry => (
                  <Pressable accessibilityRole="button" key={entry.title} onPress={() => setInput(entry.text)}
                    style={[styles.pill, { borderColor: p.borderStrong }]}>
                    <Text style={{ color: p.textSecondary, fontSize: 13 }}>{entry.title}</Text>
                  </Pressable>
                ))}
              </ScrollView>
              {draft ? (
                <View style={[styles.preview, { backgroundColor: p.accentSoft }]}>
                  <Text style={{ color: p.accent, fontSize: 14, fontWeight: '600', lineHeight: 21 }}>{draft.label}</Text>
                  <Text style={note}>
                    {draft.matchField === 'sender' ? '匹配发件人' : '匹配关键词'}{previous ? ' · 将更新已有规则' : ''}
                  </Text>
                </View>
              ) : !!input.trim() && <Text style={[styles.note, { color: p.red }]}>请写清要匹配的内容，勿添加登录验证码。</Text>}
              <ActionButton label={previous ? '更新规则' : '添加规则'} icon={previous ? 'checkmark' : 'add'}
                disabled={!draft || busy} onPress={save} />
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: testing }}
                style={styles.between} onPress={() => setTesting(v => !v)}>
                <Text style={{ color: p.accent, fontWeight: '600', fontSize: 14 }}>用一条消息试试</Text>
                <Ionicons name={testing ? 'chevron-up' : 'chevron-down'} color={p.accent} size={17} />
              </Pressable>
              {testing && <>
                <Text style={note}>会一起测试尚未添加的规则。消息只在本机分析，不保存、不计入命中次数。</Text>
                <TextInput accessibilityLabel="测试消息" value={sample} onChangeText={setSample} style={field}
                  placeholder="例如，物业：明天上午停水" placeholderTextColor={p.textMuted} multiline />
                {simulation && (
                  <View style={[styles.preview, { backgroundColor: p.surfaceSoft }]}>
                    <Text style={{ color: simulation.keep ? p.green : p.textSecondary, fontWeight: '600' }}>
                      {simulation.keep ? '将提醒 · ' + simulation.timeLabel : '将过滤'}
                    </Text>
                    <Text style={note}>{simulation.reason}</Text>
                  </View>
                )}
              </>}
            </View>
            <View style={panel}>
              <Text style={label}>我的规则</Text>
              <Options label="筛选规则" options={actions} value={filter} onChange={setFilter} />
              {!visible.length && <Text style={note}>还没有这类规则。</Text>}
              {visible.map(rule => (
                <View key={rule.id} style={[styles.rule, { borderColor: p.border }]}>
                  <View style={{ flex: 1, gap: 5 }}>
                    <Text style={{ color: rule.enabled ? p.text : p.textMuted, lineHeight: 21, fontSize: 15 }}>
                      {rule.label}
                    </Text>
                    <Text style={note}>
                      {rule.origin === 'preset' ? '预设' : rule.origin === 'manual' ? '手动添加' : '来自反馈'}
                      {' · '}{rule.enabled ? '命中 ' + rule.hitCount + ' 次' : '已停用'}
                    </Text>
                  </View>
                  <Switch value={rule.enabled} onValueChange={() => toggleRule(rule.id)}
                    accessibilityLabel={'启用规则 ' + rule.pattern} />
                  <IconButton name="trash-outline" label={'删除规则 ' + rule.pattern}
                    onPress={() => deleteRule(rule.id)} size={18} color={p.textMuted} />
                </View>
              ))}
              <Text style={note}>规则只在本机匹配。登录验证码始终会被过滤。</Text>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 740, alignSelf: 'center', gap: 14,
    paddingHorizontal: 16, paddingTop: 17, paddingBottom: 44 },
  title: { fontSize: 28, lineHeight: 37, fontWeight: '700', marginTop: 3 },
  panel: { borderWidth: 1, borderRadius: 19, padding: 15, gap: 13 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 34 },
  label: { fontSize: 16, fontWeight: '600' },
  note: { fontSize: 13, lineHeight: 20 },
  input: { fontSize: 16, lineHeight: 23, borderRadius: 13, textAlignVertical: 'top', padding: 13, minHeight: 80 },
  pill: { borderRadius: 12, paddingHorizontal: 10, minHeight: 36, borderWidth: 1, justifyContent: 'center' },
  preview: { borderRadius: 13, gap: 5, padding: 12 },
  rule: { flexDirection: 'row', gap: 6, paddingTop: 13, borderTopWidth: 1, alignItems: 'center' },
});
