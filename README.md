<div align="center">

<img src="./assets/images/icon.png" width="96" height="96" alt="Smart Reminder Icon" />

# Smart Reminder

**自动分辨“有用信息 vs 废话噪音”、越用越懂你的 iPhone 智能提醒独立应用**

[![CI Check](https://github.com/Misaki-again/smart-reminder/actions/workflows/ci.yml/badge.svg)](https://github.com/Misaki-again/smart-reminder/actions/workflows/ci.yml)
[![Build iOS IPA](https://github.com/Misaki-again/smart-reminder/actions/workflows/build-ios-ipa.yml/badge.svg)](https://github.com/Misaki-again/smart-reminder/actions/workflows/build-ios-ipa.yml)
[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo)](https://expo.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

[核心特性](#-核心特性) · [直接下载 iOS .ipa](#-获取独立-ios-ipa-安装包无需-mac) · [iPhone 快捷指令全自动联动](#-iphone-快捷指令全自动联动) · [本地运行与开发](#-本地运行与测试)

</div>

---

## 💡 为什么做这个项目？

每天手机都会弹出几十条短信、微信群消息、快递通知、银行账单和促销广告：
- 真正重要的事（取件码、明天下午开会、周五还信用卡、每周五发周报），当时瞥了一眼转身就忘；
- 没用的噪音（满 300 减 50、5 分钟失效的登录验证码、群里闲聊），却一直在打扰你。

> **关于作者**：这是一个由零代码基础的普通 iPhone 用户带着真实痛点，与 AI 深度协作从 0 到 1 打造并持续打磨的开源独立应用。欢迎任何 Star、体验反馈与 PR！

---

## ✨ 核心特性

| 能力 | 说明 |
| :--- | :--- |
| **🧠 双引擎智能大脑** | 可视化一键切换 **DeepSeek / 通义千问 Qwen（支持截图识图）/ Google Gemini / OpenAI / 自定义兼容接口**；未填任何密钥或断网时，默认以**纯本机离线中文 NLP 引擎**零成本运行，数据不出手机。 |
| **⭐ 越用越懂你的「偏好记忆」** | 任意卡片一键点击 **「🚫 这类别烦我」** 或 **「⭐ 这类必提醒」**，自动提炼发送方/关键词沉淀为你的个人记忆规则，支持用大白话手动教它（如“老板老张发的消息一律紧急提醒”），实时注入 AI 提示词并统计命中次数。 |
| **⚡ 实时语义预览 + 批量聊天分拣** | 边打字边实时预览识别结果与换算时间；支持粘贴一整段群聊/多条短信一键批量分拣，自动输出分拣简报（保留几条待办、拦掉几条广告和一次性验证码）。 |
| **🔁 周期性重复提醒 & 智能延后** | 自动识别“每天”“每个工作日”“每周五”“每月25号”等周期表达，打卡后自动顺延下一周期（工作日自动跳过周末）；支持动态情境延后（`+15分钟` / `+1小时` / `今晚下班` / `明早09:00`）与 4.5 秒防误触 **「撤销」**。 |
| **📱 iPhone 原生系统联动** | 支持原生锁屏推送通知（`expo-notifications`）、一键写入 iPhone 自带 **「提醒事项 / 日历」**（`expo-calendar`）、剪贴板自动感应、以及 `smartreminder://` 快捷指令自动化协议。 |
| **🌙 浅色/深色护眼 & 数据主权** | 原生支持跟随系统 / 浅色 / 深色 OLED 主题；API Key 使用 iPhone Keychain (`SecureStore`) 加密保存；支持一键导出完整 JSON 备份。 |

---

## 提醒时间和隐私

- 工作日按周一至周五计算。每月 29 到 31 日的提醒遇到短月份时落在月末，之后恢复原日号。例如 1 月 31 日打卡后，非闰年接下来两次为 2 月 28 日和 3 月 31 日。
- 卡片上的“+15分钟”和“+1小时”从原提醒时间顺延，已超时的从当前时间算起。撤销时会重新安排仍在未来的通知。如果看到“未安排系统通知”，请检查通知权限。网页版仅供预览，不会定时推送。
- 本机模式不会调用云端 AI。启用云端后，快捷指令输入、手动提交的消息、截图和偏好规则可能发送给所选服务商。程序会在本机拦截识别出的文字验证码。截图需要上传后才能识别，请勿提交含敏感信息的截图。
- iPhone 使用 SecureStore 保存密钥。网页版只在当前页面内存中保留密钥，升级后会清除旧版保存在浏览器中的明文密钥，刷新后需重新输入。

---

## 📦 获取独立 iOS `.ipa` 安装包（无需 Mac！）

本仓库已配置好 [GitHub Actions 云端 macOS 自动编译流水线](./.github/workflows/build-ios-ipa.yml)：

1. 打开本仓库顶部的 **[Actions → Build iOS IPA (Cloud Mac)](https://github.com/Misaki-again/smart-reminder/actions/workflows/build-ios-ipa.yml)**，点击最新的成功构建记录（或前往 **[Releases](https://github.com/Misaki-again/smart-reminder/releases)**）下载 **`SmartReminder-unsigned.ipa`**。
2. 在 Windows / macOS 安装免费的 **[Sideloadly](https://sideloadly.io/)** 或 **[AltStore](https://altstore.io/)**。
3. 数据线连接 iPhone，拖入 `SmartReminder-unsigned.ipa`，使用你自己的免费 Apple ID 完成签名安装。
4. 首次打开前，前往 iPhone **「设置 → 通用 → VPN 与设备管理」** 信任开发者证书，即可作为独立 iOS App 使用！

> 如需正式上架 Apple App Store（无 7 天自签续签限制），项目已内置完整 [eas.json](./eas.json) 与 [APP_STORE_GUIDE.md](./APP_STORE_GUIDE.md)，支持在 Windows 通过 `npx eas-cli build -p ios --profile production` 云端签名直传 TestFlight / App Store。

---

## ⚡ iPhone 快捷指令全自动联动

装好独立 `.ipa` 后，配合 iPhone 自带 **「快捷指令」** 即可解锁系统级自动识别（零额外费用）：

### 1. 收到短信 → 全自动分析并设提醒
- **快捷指令 → 自动化 → 信息 → 勾选「立即运行」**
- 添加动作：① **URL 编码**（输入选「快捷指令输入」）→ ② **打开 URL**：`smartreminder://capture?source=短信&text=` + 上一步编码后的文本。

### 2. 微信 / 任意页面 → 敲两下手机背面免费 OCR 截屏识别
- 新建快捷指令依次添加 4 个动作：
  1. **拍摄截屏**
  2. **从图像提取文本**（使用苹果自带免费离线 OCR，无需付费视觉 API！）
  3. **URL 编码**（输入选上一步文本）
  4. **打开 URL**：`smartreminder://capture?source=背面截屏&text=` + 上一步编码后的文本
- 前往 iPhone **「设置 → 辅助功能 → 触控 → 轻点背面 → 轻点两下」** 绑定此快捷指令即可！

---

## 💻 本地运行与测试

```bash
# 使用 Node.js 24 安装依赖
npm ci

# 运行 TypeScript 严格类型检查与核心引擎单元测试
npm run typecheck
npm test

# 启动电脑浏览器预览 (http://localhost:8081)
npm run web

# 启动 Expo Go 扫码真机调试
npx expo start --go
```

Windows 用户也可直接双击项目根目录的 `启动电脑预览.bat` 或 `iPhone真机扫码启动.bat`。

---

## 🗂️ 项目结构

```text
smart-reminder/
├── .github/workflows/
│   ├── build-ios-ipa.yml       # GitHub Actions 免费云端 Mac 自动编译 .ipa
│   └── ci.yml                  # 自动类型检查、单元测试与 Web 构建检查
├── src/
│   ├── app/
│   │   ├── (tabs)/
│   │   │   ├── index.tsx       # 首页时间轴分组、搜索、智能延后与剪贴板感应
│   │   │   ├── capture.tsx     # 实时预览、截图识图与批量聊天分拣
│   │   │   ├── memory.tsx      # 偏好记忆大脑、自然语言教规则与作息设置
│   │   │   └── settings.tsx    # 可视化大模型配置、主题、备份与快捷指令中心
│   │   └── reminder/[id].tsx   # 提醒详情微调、重复周期与 AI 置信度面板
│   ├── services/
│   │   ├── aiAnalyzer.ts       # 多大模型 OpenAI 兼容协议 + 视觉识图 + 自动兜底
│   │   ├── localNlpEngine.ts   # 中文日期推算、周期识别、验证码/促销过滤引擎
│   │   ├── preferenceMemory.ts # 卡片纠偏提炼、自然语言规则解析与 Prompt 注入
│   │   ├── nativeBridge.ts     # iOS 锁屏通知、原生提醒事项/日历、剪贴板与备份
│   │   └── storage.ts          # AsyncStorage + iPhone SecureStore 加密存储
│   └── context/AppContext.tsx  # 全局状态、撤销栈与 smartreminder:// 协议监听
├── tests/engine.test.mjs       # 核心 NLP 与偏好记忆自动化测试套件
├── app.json                    # iOS Bundle ID、中文权限声明与协议配置
└── eas.json                    # Expo EAS 云端正式签名与 App Store 发布配置
```

---

## 📄 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
