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
    name: 'DeepSeek (深度求索)',
    badge: '中文高性价比',
    description: '中文语义与时间推理极强，价格极低，适合日常微信/短信智能分析。',
    baseUrl: 'https://api.deepseek.com/v1',
    textModel: 'deepseek-chat',
    visionModel: '',
    supportsVision: false,
    keyGuide: '前往 platform.deepseek.com 创建 API Key（sk-...）',
  },
  qwen: {
    id: 'qwen',
    name: '通义千问 Qwen (阿里云百炼)',
    badge: '支持文字 + 截图识图',
    description: '同时支持中文文本与聊天截图/海报图片多模态识别，新用户有免费额度。',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    textModel: 'qwen-plus',
    visionModel: 'qwen-vl-max',
    supportsVision: true,
    keyGuide: '前往阿里云百炼 bailian.console.aliyun.com 获取 API Key',
  },
  gemini: {
    id: 'gemini',
    name: 'Google Gemini',
    badge: '高速多模态',
    description: '响应极快，原生支持长文本与手机截图视觉解析，提供免费开发者额度。',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    textModel: 'gemini-2.5-flash',
    visionModel: 'gemini-2.5-flash',
    supportsVision: true,
    keyGuide: '前往 aistudio.google.com 获取 Gemini API Key',
  },
  openai: {
    id: 'openai',
    name: 'OpenAI (GPT-4o)',
    badge: '通用旗舰',
    description: '标准 OpenAI 接口，支持高精度结构化提取与多模态图片分析。',
    baseUrl: 'https://api.openai.com/v1',
    textModel: 'gpt-4o-mini',
    visionModel: 'gpt-4o-mini',
    supportsVision: true,
    keyGuide: '前往 platform.openai.com 获取 API Key',
  },
  custom: {
    id: 'custom',
    name: '自定义 OpenAI 兼容接口',
    badge: '任意中转 / 硅基流动 / 智谱',
    description: '兼容所有支持 /chat/completions 的服务商（如 SiliconFlow、智谱 GLM、Moonshot 等）。',
    baseUrl: 'https://api.siliconflow.cn/v1',
    textModel: 'Qwen/Qwen2.5-72B-Instruct',
    visionModel: 'Qwen/Qwen2.5-VL-72B-Instruct',
    supportsVision: true,
    keyGuide: '填入对应服务商的 Base URL、模型名和 API Key 即可',
  },
  local_only: {
    id: 'local_only',
    name: '本地智能引擎（免密钥离线模式）',
    badge: '零成本开箱即用',
    description: '完全在手机本地运行：内置中文日期时间推算、验证码/促销过滤与偏好记忆学习，隐私不出本机。',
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
