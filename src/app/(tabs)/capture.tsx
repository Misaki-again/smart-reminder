import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BatchReview } from '@/components/BatchReview';
import { CaptureExamples } from '@/components/CaptureExamples';
import { ActionButton, IconButton, Options } from '@/components/Controls';
import { ReminderCard } from '@/components/ReminderCard';
import { ReminderEditor } from '@/components/ReminderEditor';
import { AI_PROVIDER_PRESETS } from '@/constants/providers';
import { useSmartRemind } from '@/context/AppContext';
import { existingMessages, messageKey, type ReviewRow } from '@/services/captureReview';
import { analyzeWithLocalEngine, splitBatchMessages } from '@/services/localNlpEngine';
import { readClipboardText } from '@/services/nativeBridge';
import { notificationNote } from '@/services/reminderStore';
import { invalidTimeHint } from '@/services/timeExpressions';

const MODES = [{ key: 'single', label: '单条消息' }, { key: 'batch', label: '批量导入' }] as const;
const SOURCES = ['微信', '短信', '系统通知', '网页/笔记'].map(label => ({ key: label, label }));

interface Attachment {
  uri: string;
  base64: string;
  mimeType: string;
}

export default function CaptureScreen() {
  const router = useRouter();
  const { aiConfig, activeApiKey, reminders, rules, timing, palette: p, isAnalyzing, now,
    captureAndAnalyze, reviewBatch, showToast } = useSmartRemind();
  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [singleText, setSingleText] = useState('');
  const [batchText, setBatchText] = useState('');
  const [source, setSource] = useState('微信');
  const [image, setImage] = useState<Attachment | null>(null);
  const [rows, setRows] = useState<ReviewRow[] | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const batch = mode === 'batch';
  const text = batch ? batchText : singleText;
  const preset = AI_PROVIDER_PRESETS[aiConfig.providerId];
  const cloud = aiConfig.providerId !== 'local_only' && !!activeApiKey && !!aiConfig.baseUrl.trim();
  const vision = cloud && preset.supportsVision && !!(aiConfig.visionModel.trim() || aiConfig.textModel.trim());
  const lines = useMemo(() => batch ? splitBatchMessages(batchText) : [], [batch, batchText]);
  const preview = useMemo(() => !batch && !image && singleText.trim()
    ? analyzeWithLocalEngine({ text: singleText, sourceApp: source, now }, rules, timing)
    : null, [batch, image, singleText, source, now, rules, timing]);
  const duplicate = useMemo(() => preview && !preview.redactInput
    ? existingMessages(reminders, now).get(messageKey(singleText)) : undefined, [now, preview, reminders, singleText]);
  const invalid = preview?.keep && (invalidTimeHint(singleText, now) ||
    (preview.remindAt && Date.parse(preview.remindAt) <= now.getTime() ? '时间已过，请手动调整' : undefined));
  const saved = useMemo(() => {
    const ids = new Set(recent);
    return reminders.filter(item => ids.has(item.id));
  }, [recent, reminders]);
  const canSend = batch ? !!lines.length : (!!singleText.trim() || !!image) && (!image || vision) &&
    !duplicate && (!invalid || cloud);
  const submitLabel = isAnalyzing ? '正在分析…' : batch ? '分析并预览' : image ? '识别截图并保存'
    : cloud ? '分析并保存' : preview && !preview.keep ? '记入已过滤' : '保存提醒';

  const updateText = (next: string) => {
    if (batch) setBatchText(next);
    else setSingleText(next);
    setError('');
  };
  const paste = async () => {
    const value = await readClipboardText();
    if (value) updateText(value);
    else showToast('没有读到文字，也可以长按输入框粘贴');
  };
  const pick = async () => {
    if (!vision) {
      router.push('/settings');
      return;
    }
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], base64: true, quality: 0.75,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset?.base64) throw new Error('没有读到图片，请重新选择');
      setImage({ uri: asset.uri, base64: asset.base64, mimeType: asset.mimeType || 'image/jpeg' });
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : '无法读取所选图片');
    }
  };
  const submit = async () => {
    if (!canSend || isAnalyzing || submitting.current) return;
    submitting.current = true;
    Keyboard.dismiss();
    setError('');
    try {
      if (batch) {
        const review = await reviewBatch(lines.map(line => ({ text: line, sourceApp: source + '批量' })));
        setRows(review);
        scroll.current?.scrollTo({ y: 0, animated: false });
      } else {
        const item = await captureAndAnalyze({
          text: singleText, sourceApp: image ? source + '截图' : source,
          imageBase64: image?.base64, imageMimeType: image?.mimeType, imageUri: image?.uri,
        });
        setRecent([item.id]);
        setSingleText('');
        setImage(null);
        showToast(item.status === 'pending' ? '已保存 ' + item.timeLabel + notificationNote([item]) : '已记入过滤记录');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : '分析失败，请重试');
    } finally {
      submitting.current = false;
    }
  };

  if (editing) {
    return <ReminderEditor initialTitle={singleText} onClose={success => {
      setEditing(false);
      if (success) {
        setSingleText('');
        setError('');
        router.navigate('/');
      }
    }} />;
  }

  const note = [styles.note, { color: p.textMuted }];
  const link = [styles.link, { color: p.accent }];
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }} edges={['top', 'left', 'right']}>
      <ScrollView ref={scroll} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false} automaticallyAdjustKeyboardInsets>
        <View style={styles.between}>
          <View style={{ flex: 1 }}>
            <Text style={note}>从消息中提取待办</Text>
            <Text style={[styles.title, { color: p.text }]}>智能捕获</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => router.push('/settings')}
            style={[styles.engine, { backgroundColor: p.accentSoft }]}>
            <Ionicons name={cloud ? 'cloud-outline' : 'lock-closed-outline'} size={15} color={p.accent} />
            <Text style={link}>{cloud ? '云端处理' : '本机处理'}</Text>
          </Pressable>
        </View>

        {rows ? (
          <BatchReview rows={rows} onBack={() => setRows(null)} onSaved={(ids, remainder) => {
            setRows(null);
            setRecent(ids);
            setBatchText(remainder);
            scroll.current?.scrollTo({ y: 0, animated: false });
          }} />
        ) : (
          <>
            <Options label="捕获模式" options={MODES} value={mode}
              onChange={value => { if (!isAnalyzing) { setMode(value); setError(''); } }} />
            <View style={[styles.panel, { backgroundColor: p.surface, borderColor: p.border }]}>
              <View style={styles.between}>
                <Text style={[styles.label, { color: p.text }]}>{batch ? '批量消息' : '消息内容'}</Text>
                <View style={styles.row}>
                  {!!text && <Pressable disabled={isAnalyzing} accessibilityRole="button" hitSlop={7} onPress={() => updateText('')}>
                    <Text style={note}>清空</Text>
                  </Pressable>}
                  <Pressable disabled={isAnalyzing} accessibilityRole="button" hitSlop={7} onPress={paste} style={styles.row}>
                    <Ionicons name="clipboard-outline" size={15} color={p.accent} />
                    <Text style={link}>粘贴</Text>
                  </Pressable>
                </View>
              </View>
              <TextInput accessibilityLabel={batch ? '输入批量消息' : '输入单条消息'}
                placeholder={batch ? '每行一条。若一条消息有多行，用空行分隔消息。' : '例如，明天下午 3 点在会议室讨论方案'}
                placeholderTextColor={p.textMuted} multiline editable={!isAnalyzing}
                style={[styles.input, { backgroundColor: p.surfaceSoft, color: p.text, minHeight: batch ? 162 : 110 }]}
                value={text} onChangeText={updateText} />
              <Options label="消息来源" value={source} options={SOURCES} onChange={value => {
                if (!isAnalyzing) setSource(value);
              }} />

              {batch ? (
                <Text style={note}>已拆分成 {lines.length} 条消息。下一步可逐条选择，重复消息自动跳过。</Text>
              ) : (
                <>
                  <View style={styles.between}>
                    <Pressable accessibilityRole="button" disabled={isAnalyzing} onPress={pick} style={styles.row}>
                      <Ionicons name="image-outline" size={18} color={p.textSecondary} />
                      <Text style={[styles.link, { color: p.textSecondary }]}>
                        {vision ? image ? '更换截图' : '选择截图' : '配置截图识别'}
                      </Text>
                    </Pressable>
                    {!!preview && !preview.redactInput && (
                      <Pressable accessibilityRole="button" onPress={() => setEditing(true)} disabled={isAnalyzing} hitSlop={6}>
                        <Text style={link}>手动设置</Text>
                      </Pressable>
                    )}
                  </View>
                  {!!image && (
                    <View style={styles.row}>
                      <Image source={{ uri: image.uri }} style={{ width: 56, height: 68, borderRadius: 9 }} contentFit="cover" />
                      <Text style={[note, { flex: 1 }]}>
                        {vision ? '提交时会上传所选图片，请先遮住验证码和其他敏感信息。' : '服务配置已更改，请先启用截图识别。'}
                      </Text>
                      <IconButton name="close-circle" label="移除截图" disabled={isAnalyzing} onPress={() => setImage(null)} />
                    </View>
                  )}
                </>
              )}
              {duplicate ? (
                <Pressable accessibilityRole="button" style={styles.between}
                  onPress={() => router.push({ pathname: '/reminder/[id]', params: { id: duplicate.id } })}>
                  <Text style={[styles.note, { color: p.amber }]}>这条消息已经在待办中</Text>
                  <Text style={link}>查看已有提醒</Text>
                </Pressable>
              ) : preview && (
                <View style={[styles.preview, { backgroundColor: invalid ? p.redSoft : preview.keep ? p.accentSoft : p.surfaceSoft }]}>
                  <Text style={[styles.link, { color: invalid ? p.red : preview.keep ? p.accent : p.textSecondary }]}>
                    本地预览 · {invalid || (preview.keep ? preview.timeLabel : '将过滤')}
                  </Text>
                  <Text style={{ color: p.text, fontSize: 15, fontWeight: '600' }}>{preview.title}</Text>
                  <Text numberOfLines={3} style={note}>{preview.reason}</Text>
                </View>
              )}
              {cloud && !duplicate && (
                <Text style={note}>提交后由{preset.name.split(' ')[0]}处理，可能发送消息原文和偏好规则。手动设置只在本机处理。</Text>
              )}
              {!!error && <Text accessibilityRole="alert" style={[styles.note, { color: p.red }]}>{error}</Text>}
              <ActionButton label={submitLabel} icon={batch ? 'layers-outline' : 'checkmark'}
                disabled={isAnalyzing || !canSend} onPress={submit} />
            </View>
            {saved.length > 0 && (
              <View>
                <View style={[styles.between, { marginBottom: 10 }]}>
                  <Text style={[styles.label, { color: p.text }]}>最近保存 · {saved.length}</Text>
                  <Pressable accessibilityRole="button" onPress={() => setRecent([])} hitSlop={8}>
                    <Text style={note}>收起</Text>
                  </Pressable>
                </View>
                {saved.slice(0, 4).map(item => <ReminderCard key={item.id} item={item} />)}
                {saved.length > 4 && <ActionButton label="回到清单查看" variant="secondary" onPress={() => router.navigate('/')} />}
              </View>
            )}
            <CaptureExamples />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 17,
    paddingBottom: 44, gap: 14 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  engine: { paddingHorizontal: 11, minHeight: 34, gap: 5, borderRadius: 18, flexDirection: 'row', alignItems: 'center' },
  title: { fontSize: 28, lineHeight: 37, fontWeight: '700', marginTop: 3 },
  label: { fontSize: 16, fontWeight: '600' },
  link: { fontSize: 14, lineHeight: 21, fontWeight: '600' },
  note: { fontSize: 13, lineHeight: 20 },
  panel: { padding: 15, gap: 14, borderRadius: 19, borderWidth: 1 },
  input: { fontSize: 16, lineHeight: 24, borderRadius: 13, textAlignVertical: 'top', padding: 13, maxHeight: 260 },
  preview: { borderRadius: 13, padding: 13, gap: 5 },
});
