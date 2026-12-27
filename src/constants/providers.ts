import type { AIConfig, AIProviderId, ReminderCategory } from '@/types/models';

export interface AIProviderPreset {
  id: AIProviderId;
  name: string;
  badge: string;
  description: string;
  baseUrl: string;
  textModel: string;
  visionModel: string;
  supportsVision: boolean;
  keyGuide: string;
}

export const AI_PROVIDER_PRESETS: Record<AIProviderId, AIProviderPreset> = {
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek',
    badge: '文字',
    description: '适合解析中文消息和时间表达。当前预设仅处理文字。',
    baseUrl: 'https://api.deepseek.com/v1',
    textModel: 'deepseek-chat',
    visionModel: '',
    supportsVision: false,
    keyGuide: '前往 platform.deepseek.com 创建 API Key（sk-...）',
  },
  qwen: {
    id: 'qwen',
    name: '通义千问 Qwen',
    badge: '文字和截图',
    description: '文字和截图可分别指定模型。请核对百炼账户所用的服务区域。',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    textModel: 'qwen-plus',
    visionModel: 'qwen-vl-max',
    supportsVision: true,
    keyGuide: '前往阿里云百炼 bailian.console.aliyun.com 获取 API Key',
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    badge: '文字和截图',
    description: '通过 Gemini 的 OpenAI 兼容接口处理文字或图片。',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    textModel: 'gemini-2.5-flash',
    visionModel: 'gemini-2.5-flash',
    supportsVision: true,
    keyGuide: '前往 aistudio.google.com 获取 Gemini API Key',
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    badge: '文字和截图',
    description: '使用支持聊天补全的模型。识别截图需要模型支持图片输入。',
    baseUrl: 'https://api.openai.com/v1',
    textModel: 'gpt-4o-mini',
    visionModel: 'gpt-4o-mini',
    supportsVision: true,
    keyGuide: '前往 platform.openai.com 获取 API Key',
  },
  custom: {
    id: 'custom',
    name: '自定义接口',
    badge: '兼容模式',
    description: '需要兼容 OpenAI 的聊天补全接口。请确认地址归属和数据处理方式。',
    baseUrl: 'https://api.siliconflow.cn/v1',
    textModel: 'Qwen/Qwen2.5-72B-Instruct',
    visionModel: 'Qwen/Qwen2.5-VL-72B-Instruct',
    supportsVision: true,
    keyGuide: '填入对应服务商的 Base URL、模型名和 API Key 即可',
  },
  local_only: {
    id: 'local_only',
    name: '本机识别',
    badge: '离线',
    description: '在设备上识别中文时间、匹配个人偏好并过滤常见验证码和促销信息。无需密钥。',
    baseUrl: '',
    textModel: 'local-nlp-v2',
    visionModel: '',
    supportsVision: false,
    keyGuide: '无需配置任何密钥，随时可切换到云端大模型',
  },
};

export const DEFAULT_AI_CONFIG: AIConfig = {
  providerId: 'local_only',
  baseUrl: '',
  textModel: AI_PROVIDER_PRESETS.local_only.textModel,
  visionModel: '',
  enableFallbackToLocal: true,
  temperature: 0.1,
};

export function switchProvider(config: AIConfig, providerId: AIProviderId): AIConfig {
  const { baseUrl, textModel, visionModel } = config;
  const providerSettings = {
    ...config.providerSettings,
    [config.providerId]: { baseUrl, textModel, visionModel },
  };
  const preset = AI_PROVIDER_PRESETS[providerId];
  const chosen = providerSettings[providerId] ?? preset;
  return {
    ...config, providerId, providerSettings,
    baseUrl: chosen.baseUrl,
    textModel: chosen.textModel,
    visionModel: preset.supportsVision ? chosen.visionModel : '',
  };
}

export const CATEGORY_META: Record<
  ReminderCategory,
  { label: string; icon: string; color: string; softBg: string }
> = {
  parcel: {
    label: '快递取件',
    icon: 'cube-outline',
    color: '#D97706',
    softBg: '#FEF3C7',
  },
  schedule: {
    label: '日程会议',
    icon: 'calendar-outline',
    color: '#007AFF',
    softBg: '#E5F1FF',
  },
  finance: {
    label: '账单财务',
    icon: 'card-outline',
    color: '#DC2626',
    softBg: '#FEE2E2',
  },
  travel: {
    label: '出行票务',
    icon: 'airplane-outline',
    color: '#7C3AED',
    softBg: '#EDE9FE',
  },
  task: {
    label: '重要待办',
    icon: 'checkmark-circle-outline',
    color: '#059669',
    softBg: '#D1FAE5',
  },
  noise: {
    label: '噪音过滤',
    icon: 'shield-checkmark-outline',
    color: '#6B7280',
    softBg: '#F3F4F6',
  },
};
