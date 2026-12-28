import { AI_PROVIDER_PRESETS } from '@/constants/providers';
import {
  analyzeWithLocalEngine,
  detectRecurrence,
  formatFriendlyDateTime,
  RECURRENCE_LABELS,
  resolveChineseSchedule,
} from '@/services/localNlpEngine';
import { invalidTimeHint } from '@/services/timeExpressions';
import {
  applyQuietHours,
  buildTimingPrompt,
  evaluatePreferenceRules,
  extractSenderTag,
  isLoginOtp,
} from '@/services/preferenceMemory';
import type {
  AIConfig,
  AnalysisInput,
  AnalysisResult,
  PreferenceRule,
  RecurrenceFrequency,
  ReminderCategory,
  ReminderPriority,
  TimingPreferences,
} from '@/types/models';

const VALID_CATEGORIES: ReminderCategory[] = [
  'parcel',
  'schedule',
  'finance',
  'travel',
  'task',
  'noise',
];

const VALID_PRIORITIES: ReminderPriority[] = ['urgent', 'high', 'normal'];

const VALID_RECURRENCES: RecurrenceFrequency[] = [
  'none',
  'daily',
  'weekdays',
  'weekly',
  'monthly',
  'yearly',
];

export function normalizeBaseUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    throw new Error('请检查服务地址');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  if ((parsed.protocol !== 'https:' && !(local && parsed.protocol === 'http:')) ||
      parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error('请使用不含密钥和查询参数的 HTTPS 服务地址');
  }
  return parsed.toString().replace(/\/+$/, '');
}

async function requestCompletion(endpoint: string, options: RequestInit): Promise<Response> {
  try {
    return await fetch(endpoint, options);
  } catch {
    // Some runtimes include invalid authorization header values in their exception text.
    throw new Error(options.signal?.aborted ? '连接超时，请稍后再试' : '无法连接识别服务，请检查地址和网络');
  }
}

async function readCompletion(response: Response): Promise<string> {
  const data = await response.json().catch(() => null);
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw new Error('服务没有返回有效消息');
  return content;
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

/**
 * Call configured OpenAI-compatible LLM (DeepSeek / Qwen / Gemini / OpenAI / Custom)
 * with text or a screenshot, local time and scheduling preferences.
 * Falls back cleanly to the enhanced local NLP engine when unconfigured or offline.
 */
export async function analyzeSmartMessage(
  input: AnalysisInput,
  aiConfig: AIConfig,
  apiKey: string,
  rules: PreferenceRule[],
  timing: TimingPreferences
): Promise<AnalysisResult> {
  const now = input.now || new Date();
  const hasImage = Boolean(input.imageBase64);
  const trimmedKey = (apiKey || '').trim();

  if (aiConfig.providerId === 'local_only' || !trimmedKey || !aiConfig.baseUrl.trim()) {
    if (hasImage) {
      throw new Error(
        '截图视觉识别需要配置支持识图的 AI 密钥（推荐在「设置」中选择通义千问 Qwen、Google Gemini 或 GPT-4o）'
      );
    }
    return analyzeWithLocalEngine(input, rules, timing);
  }

  // Apply personal rules on the device. A cloud classifier need not know unrelated senders or topics.
  let textRule: PreferenceRule | undefined;
  if (input.text.trim()) {
    const local = analyzeWithLocalEngine(input, rules, timing);
    if (isLoginOtp(input.text) || (!local.keep && local.matchedRuleId)) return local;
    if (local.matchedRuleId) textRule = rules.find(rule => rule.id === local.matchedRuleId);
  }

  const preset = AI_PROVIDER_PRESETS[aiConfig.providerId];
  const modelToUse = hasImage
    ? aiConfig.visionModel.trim() || aiConfig.textModel.trim()
    : aiConfig.textModel.trim();

  if (hasImage && !preset.supportsVision) {
    throw new Error(
      `当前选择的「${preset.name}」默认模型不支持图片识别，请在「设置」中切换到通义千问 Qwen、Gemini 或自定义视觉模型`
    );
  }

  const timingBlock = buildTimingPrompt(timing);
  const weekNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const nowDesc = `${now.toISOString()}（本地时间：${now.getFullYear()}年${
    now.getMonth() + 1
  }月${now.getDate()}日 ${weekNames[now.getDay()]} ${String(now.getHours()).padStart(
    2,
    '0'
  )}:${String(now.getMinutes()).padStart(2, '0')}）`;

  const systemPrompt = `你是 iPhone 智能提醒应用「Smart Reminder」的核心决策大脑。
当前参考时间：${nowDesc}

你的任务是分析用户收到的手机通知、聊天消息或截图内容，判断它是否对用户有实际行动价值（需要到时候提醒），还是属于无需提醒的噪音（促销广告、一次性登录验证码、纯闲聊）。

${timingBlock}

请严格只输出一个合法 JSON 对象（不要输出任何 Markdown 代码块以外的解释），字段定义如下：
{
  "keep": boolean, // true=需要加入提醒, false=过滤忽略
  "extractedText": string, // 如果是图片截图，请先提炼图片里的核心原文；如果是纯文本，留空即可
  "title": string, // 简明扼要的行动标题（18字以内，例如 "去菜鸟驿站取快递 (5-2-3041)"）
  "senderTag": string, // 发送方或来源简称（如 "菜鸟驿站"、"老张"、"招商银行"，无则 ""）
  "category": "parcel" | "schedule" | "finance" | "travel" | "task" | "noise",
  "priority": "urgent" | "high" | "normal",
  "recurrence": "none" | "daily" | "weekdays" | "weekly" | "monthly" | "yearly",
  "remindAt": string | null, // 若 keep=true，给出最合理的提醒触发时间（ISO 8601 格式）；若 keep=false 则为 null
  "keyCode": string, // 提取的关键凭证（如取件码 "5-2-3041"、车次检票口 "G7305 · 12B"、账单金额 "¥2,360.50"，无则 ""）
  "location": string, // 地点（如 "幸福里3号店"、"3楼会议室"，无则 ""）
  "reason": string, // 用一句自然中文告诉用户为什么保留或为什么过滤（35字以内）
  "confidence": number // 0.0 ~ 1.0
}`;

  const userContent: unknown = hasImage
    ? [
        {
          type: 'text',
          text: input.text.trim()
            ? `附加说明：${input.text.trim()}\n请识别这张手机截图中的关键信息并判断是否需要提醒。`
            : '请识别这张手机截图中的文字和关键信息，判断是否需要为用户创建提醒。',
        },
        {
          type: 'image_url',
          image_url: {
            url: `data:${input.imageMimeType || 'image/jpeg'};base64,${input.imageBase64}`,
          },
        },
      ]
    : `消息来源：${input.sourceApp || '手机消息'}\n消息内容：${input.text}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20000);

  try {
    const endpoint = `${normalizeBaseUrl(aiConfig.baseUrl)}/chat/completions`;
    const response = await requestCompletion(endpoint, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${trimmedKey}`,
      },
      body: JSON.stringify({
        model: modelToUse,
        temperature: aiConfig.temperature ?? 0.1,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error('AI 请求失败，HTTP ' + response.status + '，请检查密钥和模型设置');
    }

    const content = await readCompletion(response);
    const parsed = extractJsonObject(content);
    if (!parsed || typeof parsed.keep !== 'boolean') {
      throw new Error('AI 返回格式无法解析为 JSON');
    }

    const effectiveText =
      input.text.trim() || String(parsed.extractedText || parsed.title || '').trim();
    const privateText = [parsed.extractedText, parsed.title, parsed.keyCode, parsed.reason, parsed.senderTag, parsed.location]
      .find(value => typeof value === 'string' && isLoginOtp(value));
    if (typeof privateText === 'string') {
      return analyzeWithLocalEngine({ text: privateText, now }, rules, timing);
    }
    const senderTag =
      String(parsed.senderTag || '').trim() || extractSenderTag(effectiveText);

    const rawCategory = String(parsed.category || 'task') as ReminderCategory;
    const category: ReminderCategory = VALID_CATEGORIES.includes(rawCategory)
      ? rawCategory
      : 'task';

    const rawPriority = String(parsed.priority || 'normal') as ReminderPriority;
    let priority: ReminderPriority = VALID_PRIORITIES.includes(rawPriority)
      ? rawPriority
      : 'normal';

    const rawRec = String(parsed.recurrence || 'none') as RecurrenceFrequency;
    const localRec = detectRecurrence(effectiveText);
    // A model's single frequency cannot express a list of weekdays or a day interval.
    const recurrence: RecurrenceFrequency = localRec.recurrence !== 'none' ? localRec.recurrence
      : VALID_RECURRENCES.includes(rawRec) ? rawRec : 'none';
    const recurrenceLabel =
      recurrence !== 'none'
        ? localRec.recurrenceLabel || RECURRENCE_LABELS[recurrence]
        : undefined;

    const matchedRule = textRule ?? evaluatePreferenceRules(effectiveText, senderTag, category, rules);

    let keep = parsed.keep;
    let reason = String(parsed.reason || 'AI 智能语义分析完成').trim();

    if (matchedRule) {
      keep = matchedRule.action === 'always_keep';
      if (matchedRule.priorityOverride) {
        priority = matchedRule.priorityOverride;
      }
      reason = `命中偏好记忆「${matchedRule.label}」· ${reason}`;
    }

    let remindAtIso: string | null = null;
    let timeLabel = keep ? '稍后提醒' : '无需提醒';

    const explicitRule = keep && localRec.recurrence !== 'none';
    const plan = explicitRule ? resolveChineseSchedule(effectiveText, category, priority, timing, now) : null;
    if (plan) {
      const invalid = invalidTimeHint(effectiveText, now);
      if (invalid) throw new Error(invalid);
      remindAtIso = plan.remindAt.toISOString();
      timeLabel = plan.timeLabel;
    } else if (keep) {
      const parsedDate = parsed.remindAt ? new Date(String(parsed.remindAt)) : null;
      if (parsedDate && !Number.isNaN(parsedDate.getTime())) {
        const adjusted = parsedDate <= now ? parsedDate : applyQuietHours(parsedDate, priority, timing, now);
        remindAtIso = adjusted.toISOString();
        timeLabel = formatFriendlyDateTime(adjusted, now);
      } else {
        const localFallback = analyzeWithLocalEngine(
          { text: effectiveText, now },
          rules,
          timing
        );
        remindAtIso =
          localFallback.remindAt || new Date(now.getTime() + 3600000).toISOString();
        timeLabel = formatFriendlyDateTime(new Date(remindAtIso), now);
      }
    }

    return {
      keep,
      title: String(parsed.title || '智能提醒事项').trim().slice(0, 32),
      senderTag: senderTag || undefined,
      category: keep ? (category === 'noise' ? 'task' : category) : 'noise',
      priority,
      remindAt: remindAtIso,
      timeLabel,
      ...(explicitRule ? localRec : {}),
      recurrenceLead: plan?.recurrenceLead,
      recurrenceAnchor: plan?.recurrenceAnchor,
      recurrenceClock: plan?.recurrenceClock,
      recurrence: keep ? recurrence : 'none',
      recurrenceLabel: keep ? recurrenceLabel : undefined,
      keyCode: String(parsed.keyCode || '').trim() || undefined,
      location: String(parsed.location || '').trim() || undefined,
      reason,
      confidence:
        typeof parsed.confidence === 'number'
          ? Math.max(0, Math.min(1, parsed.confidence))
          : 0.92,
      engine: 'llm',
      matchedRuleId: matchedRule?.id,
      matchedRuleSummary: matchedRule?.label,
    };
  } catch (err) {
    if (aiConfig.enableFallbackToLocal && !hasImage && input.text.trim()) {
      const fallback = analyzeWithLocalEngine(input, rules, timing);
      return {
        ...fallback,
        reason: `${fallback.reason}（云端暂不可用，已由本地引擎兜底）`,
      };
    }
    throw err instanceof Error ? err : new Error('AI 分析请求失败');
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Test connectivity and API Key validity from the Settings UI.
 */
export async function testAIConnection(
  aiConfig: AIConfig,
  apiKey: string
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  if (aiConfig.providerId === 'local_only') {
    return {
      ok: true,
      latencyMs: 0,
      message: '当前使用本机识别，无需连接云端。',
    };
  }

  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    return {
      ok: false,
      latencyMs: 0,
      message: '请先填入对应服务商的 API Key 密钥。',
    };
  }

  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const endpoint = `${normalizeBaseUrl(aiConfig.baseUrl)}/chat/completions`;
    const res = await requestCompletion(endpoint, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${trimmedKey}`,
      },
      body: JSON.stringify({
        model: aiConfig.textModel.trim(),
        max_tokens: 24,
        temperature: 0,
        messages: [{ role: 'user', content: '请只回复“连接成功”四个字' }],
      }),
      signal: controller.signal,
    });

    const latencyMs = Date.now() - start;
    if (!res.ok) {
      return {
        ok: false,
        latencyMs,
        message: 'HTTP ' + res.status + '，请检查 API Key、模型名称或账户余额',
      };
    }

    await readCompletion(res);
    return {
      ok: true,
      latencyMs,
      message: '连接成功，用时 ' + latencyMs + ' 毫秒',
    };
  } catch (e) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      message: e instanceof Error ? `请求失败：${e.message}` : '网络连接超时或接口地址有误',
    };
  } finally {
    clearTimeout(timer);
  }
}
