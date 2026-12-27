import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { ActionButton, IconButton } from '@/components/Controls';
import { AI_PROVIDER_PRESETS, switchProvider } from '@/constants/providers';
import { useSmartRemind } from '@/context/AppContext';
import { normalizeBaseUrl, testAIConnection } from '@/services/aiAnalyzer';
import type { AIConfig, AIProviderId } from '@/types/models';

const providers: AIProviderId[] = ['local_only', 'deepseek', 'qwen', 'gemini', 'openai', 'custom'];

export function RecognitionSettings() {
  const { aiConfig, apiKeys, activeApiKey, applyRecognitionSettings, palette: p } = useSmartRemind();
  const [draft, setDraft] = useState(aiConfig);
  const [key, setKey] = useState(activeApiKey);
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState<'save' | 'test'>();
  const working = useRef(false);
  const [result, setResult] = useState<{ ok: boolean; message: string }>();
  const provider = draft.providerId;
  const preset = AI_PROVIDER_PRESETS[provider];
  const saved = switchProvider(aiConfig, provider);
  const changedAddress = saved.baseUrl !== draft.baseUrl;
  const editing = aiConfig.providerId !== provider || changedAddress || draft.textModel !== saved.textModel ||
    draft.visionModel !== saved.visionModel || draft.enableFallbackToLocal !== saved.enableFallbackToLocal ||
    key.trim() !== apiKeys[provider];
  const local = provider === 'local_only';
  const clearing = !key.trim() && !!apiKeys[provider] && !changedAddress;
  const active = activeApiKey ? AI_PROVIDER_PRESETS[aiConfig.providerId].name : '本机识别';

  function select(id: AIProviderId) {
    const next = switchProvider(aiConfig, id);
    setDraft(next);
    setKey(apiKeys[id]);
    setReveal(false);
    setResult(undefined);
  }

  function change(patch: Partial<AIConfig>) {
    if (patch.baseUrl !== undefined && patch.baseUrl !== draft.baseUrl) {
      // Never carry the displayed credential to a new endpoint, including during a test.
      setKey('');
      setReveal(false);
    }
    setDraft(current => ({ ...current, ...patch }));
    setResult(undefined);
  }

  async function run(mode: 'save' | 'test') {
    if (working.current) return;
    working.current = true;
    setBusy(mode);
    setResult(undefined);
    try {
      const next = local || clearing ? saved : {
        ...draft, baseUrl: normalizeBaseUrl(draft.baseUrl), textModel: draft.textModel.trim(),
        visionModel: preset.supportsVision ? draft.visionModel.trim() : '',
      };
      const credential = local ? '' : key.trim();
      if (!local && !clearing) {
        if (!next.textModel) throw new Error('请填写文本模型名称');
        if (!credential) throw new Error('请填写该地址对应的密钥');
        if (credential.length >= 6 && [next.baseUrl, next.textModel, next.visionModel].some(v => v.includes(credential))) {
          throw new Error('密钥只能填写在 API Key 栏中');
        }
      }
      if (mode === 'test') {
        setResult(await testAIConnection(next, credential));
      } else if (await applyRecognitionSettings(next, credential)) {
        setDraft(next);
        setKey(credential);
        setReveal(false);
      }
    } catch (error) {
      setResult({ ok: false, message: error instanceof Error ? error.message : '请检查服务设置' });
    } finally {
      working.current = false;
      setBusy(undefined);
    }
  }

  const note = [styles.note, { color: p.textSecondary }];
  const label = [styles.label, { color: p.text }];
  const input = [styles.input, { backgroundColor: p.surfaceSoft, color: p.text, borderColor: p.border }];
  const field = (name: string, prop: 'baseUrl' | 'textModel' | 'visionModel') => (
    <View style={{ gap: 6 }}>
      <Text style={label}>{name}</Text>
      <TextInput accessibilityLabel={name} value={draft[prop]} style={input} editable={!busy}
        autoCapitalize="none" autoCorrect={false} onChangeText={v => change({ [prop]: v })} />
    </View>
  );

  return (
    <View style={[styles.panel, { backgroundColor: p.surface, borderColor: p.border }]}>
      <Text style={[styles.title, { color: p.text }]}>识别服务</Text>
      <Text style={[styles.label, { color: p.accent }]}>正在使用 · {active}</Text>
      <Text style={note}>启用云端后，提交的消息、快捷指令输入、所选截图和时间偏好会发给所选服务商。个人规则在本机匹配。请勿上传含验证码或其他敏感信息的截图。</Text>
      <View style={{ gap: 5 }}>
        {providers.map(id => {
          const selected = id === provider;
          const option = AI_PROVIDER_PRESETS[id];
          return (
            <Pressable key={id} accessibilityRole="radio" accessibilityLabel={option.name}
              accessibilityState={{ checked: selected, disabled: !!busy }}
              disabled={!!busy} onPress={() => { if (!selected) select(id); }}
              style={[styles.row, styles.provider, {
                backgroundColor: selected ? p.accentSoft : p.surfaceSoft,
                borderColor: selected ? p.accent : p.border,
              }]}>
              <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={18}
                color={selected ? p.accent : p.textMuted} />
              <Text style={[label, { flex: 1 }]}>{option.name}</Text>
              <Text style={note}>{option.badge}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={note}>{preset.description}</Text>
      {!local && <>
        {field('接口地址', 'baseUrl')}
        {changedAddress && <Text style={note}>地址已修改。请核对服务商后重新输入对应密钥。</Text>}
        {field('文本模型', 'textModel')}
        {preset.supportsVision && field('截图模型（可选）', 'visionModel')}
        <View style={{ gap: 6 }}>
          <Text style={label}>API Key</Text>
          <View style={styles.row}>
            <TextInput accessibilityLabel="API Key" value={key} editable={!busy}
              onChangeText={v => { setKey(v); setResult(undefined); }} secureTextEntry={!reveal}
              autoComplete="off" autoCapitalize="none" autoCorrect={false}
              placeholder="输入服务商密钥" placeholderTextColor={p.textMuted} style={[input, { flex: 1 }]} />
            <IconButton name={reveal ? 'eye-off-outline' : 'eye-outline'} label={reveal ? '隐藏密钥' : '显示密钥'}
              onPress={() => setReveal(v => !v)} />
          </View>
          <Text style={note}>{preset.keyGuide}</Text>
          <Text style={note}>{Platform.OS === 'web' ? '网页仅在当前页面使用密钥，刷新后清除。' : '保存后密钥存入本机安全存储。'}</Text>
        </View>
        <View style={styles.row}>
          <Text style={[label, { flex: 1 }]}>云端失败时在本机分析文字</Text>
          <Switch accessibilityLabel="云端失败时在本机分析文字" disabled={!!busy}
            value={draft.enableFallbackToLocal} onValueChange={v => change({ enableFallbackToLocal: v })} />
        </View>
        <Text style={note}>测试只发送一条固定短句，可能消耗额度。保存后，智能捕获才会使用这组设置。</Text>
        <ActionButton label={busy === 'test' ? '测试中…' : '测试连接'} variant="secondary"
          icon="flash-outline" disabled={!!busy || !key.trim()} onPress={() => run('test')} />
      </>}
      {!!result && <Text accessibilityLiveRegion="polite" style={[styles.note, { color: result.ok ? p.green : p.red }]}>
        {result.message}
      </Text>}
      {editing && <>
        <ActionButton label={busy === 'save' ? '正在保存…' : local ? '切换为本机识别' : clearing ? '清除密钥' : '保存并启用'}
          disabled={!!busy || (!local && !clearing && !key.trim())} variant={clearing ? 'danger' : 'primary'}
          onPress={() => run('save')} />
        <ActionButton label="放弃修改" variant="quiet" disabled={!!busy} onPress={() => select(aiConfig.providerId)} />
      </>}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 16, borderRadius: 20, marginBottom: 14, borderWidth: 1, gap: 12 },
  title: { fontSize: 16, fontWeight: '700' },
  note: { fontSize: 13, lineHeight: 19 },
  label: { fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  provider: { padding: 11, borderWidth: 1, borderRadius: 12, minHeight: 44 },
  input: { paddingHorizontal: 12, paddingVertical: 11, minHeight: 44, borderRadius: 10, borderWidth: 1, fontSize: 14 },
});
