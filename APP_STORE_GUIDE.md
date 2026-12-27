# Smart Reminder (`smart-reminder`) · 零基础运行与上架 App Store 完整指南

这是一个按 **Apple App Store 正式客户端工程标准** 构建的 iPhone 智能提醒应用（基于 Expo SDK 58 + React Native + TypeScript）。

---

## 一、核心成熟特性一览

1. **双引擎智能大脑（可视化随时切换）**
   - 内置 **DeepSeek**、**通义千问 Qwen（支持截图视觉识图）**、**Google Gemini（支持截图识图）**、**OpenAI GPT-4o** 及任意兼容接口的一键预设。
   - iPhone 使用 `SecureStore` 保存 API Key。开启云端后，密钥用于向所选服务商认证，消息、截图和偏好信息可能发送到该接口。网页版仅在当前页面内存中保留密钥。
   - **免密钥兜底模式**：未填任何密钥或手机断网时，自动使用本地中文语义与日期推算引擎（精准区分取件码 vs 5分钟失效的登录验证码 vs 电商促销短信，自动换算“明天下午3点”“本周五”“21:00关门”等真实提醒时间）。

2. **越用越懂你的「偏好记忆」**
   - 在任意提醒卡片上点 **「🚫 这类别烦我」** 或在已过滤列表点 **「⭐ 这类必提醒」**，系统自动提炼发送方或核心特征词生成记忆规则。
   - 支持在「偏好记忆」页直接用大白话教它（例如：`老板老张发的消息一律紧急提醒`、`拼多多促销别烦我`），所有偏好实时注入大模型提示词与本地引擎，并统计命中次数。
   - 支持按你的生活节奏设置**快递下班顺路提醒时间**、**会议默认提前量**以及 **23:00–08:30 夜间免打扰自动顺延**。

3. **iPhone 原生联动能力**
   - **本地锁屏推送通知** (`expo-notifications`)：到点自动触发手机通知并携带取件码/车次。
   - **一键写入 iPhone 自带「提醒事项 / 日历」** (`expo-calendar`)：享受苹果系统级常驻锁屏与 Apple Watch 同步。
   - **剪贴板自动感应** (`expo-clipboard`)：在微信长按复制消息后切回 App，顶部自动弹出“一键分析设提醒”。
   - **快捷指令 URL Scheme 协议** (`smartreminder://capture?source=快捷指令&text=...`)：配合 iPhone「快捷指令」实现**收到短信自动分析提醒**与**敲两下手机背面免费 OCR 截屏识别**。

---

## 二、今天怎么在 Windows 电脑和你的 iPhone 上跑起来？

打开终端进入项目目录 `E:\AI\antigravity creation\smart-reminder`：

### 方式 1：直接在你的 iPhone 真机上体验（推荐！）
1. 打开你的 iPhone **App Store**，搜索并免费下载官方应用 **`Expo Go`**。
2. 确保你的 iPhone 和 Windows 电脑连在同一个 Wi-Fi 下（若校园网/公司网隔离，可把命令改为 `npx expo start --tunnel`）。
3. 在电脑终端运行：
   ```powershell
   npm start
   ```
4. 用 iPhone 自带**相机**扫描终端屏幕上出现的二维码，即可直接在手机上真机体验！

### 方式 2：直接在电脑浏览器上预览调试
```powershell
npm run web
```
浏览器打开显示的本地地址（默认 `http://localhost:8081`）即可完整操作四大页面。

---

## 三、怎么在没有 Mac 电脑的情况下正式打包上架 App Store？

本项目已经为你配好了 `app.json`（含 Bundle ID `com.smartreminder.app`、苹果加密合规豁免 `ITSAppUsesNonExemptEncryption`、全套中文隐私权限说明）以及 `eas.json` 云编译配置。

当你准备正式发布上架时，只需 4 步：

1. **准备账号**
   - 注册一个免费 [Expo 账号](https://expo.dev/signup)
   - 注册 Apple Developer Program 开发者账号（苹果官方年费 $99，所有上架 App Store 的软件均需此账号）

2. **在 Windows 终端登录 EAS 云编译工具**
   ```powershell
   npx eas-cli login
   ```

3. **一键在云端苹果服务器编译生成 `.ipa` 安装包**
   ```powershell
   npx eas-cli build --platform ios --profile production
   ```
   > 过程中命令会自动引导你登录 Apple ID 并自动管理苹果证书和签名文件，完全不需要你自己有 Mac 电脑。

4. **一键提交到 TestFlight 内测与 App Store 审核**
   ```powershell
   npx eas-cli submit --platform ios
   ```
   随后登录 [App Store Connect](https://appstoreconnect.apple.com) 上传几张手机截图和应用简介即可提审上线！
