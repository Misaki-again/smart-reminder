# Smart Reminder 的 iPhone 运行与发布指南

用浏览器可以检查清单、识别和备份。要验收锁屏通知、快捷指令和系统提醒事项，需要在 iPhone 上安装并测试相应的客户端。

| 目标 | 使用方式 | 需要准备 |
| --- | --- | --- |
| 在电脑上试用 | `npm run web` | Node.js 24 和浏览器 |
| 快速检查手机版界面 | Expo Go 扫码 | 支持 Expo SDK 58 的 Expo Go、同一局域网中的电脑和手机 |
| 获取未签名 IPA | 手动运行 GitHub Actions | 仓库工作流运行权限、可用的 macOS 运行额度、后续签名方式 |
| 在已注册设备上内测 | EAS 的 `preview` 配置 | Expo 项目、开发者团队和设备注册 |
| TestFlight 或 App Store | EAS 的 `production` 配置 | Expo 项目、Apple Developer Program 和 App Store Connect 权限 |

## 1. 本地运行

从准备测试的分支下载源码并解压。在含 `package.json` 和 `package-lock.json` 的目录打开终端。先确认 Node.js 主版本为 24。

```sh
node --version
npm ci
npm run lint
npm run typecheck
npm test
```

- **电脑浏览器**　运行 `npm run web`，打开终端显示的地址。Windows 可双击 `启动电脑预览.bat`。
- **iPhone 扫码**　运行 `npx expo start --go`，用 iPhone 相机扫描二维码。Windows 也可以双击 `iPhone真机扫码启动.bat`。如果连接失败，请检查手机是否允许访问本地网络、电脑防火墙和 Wi-Fi 客户端隔离。
- **生产网页**　先运行 `npm run build:web`，再运行 `npm run test:web`。需要本机 Chrome 或 Chromium，找不到时将环境变量 `CHROME_BIN` 设为浏览器可执行文件的完整路径。要手动查看，运行 `npm run preview`，访问 [本机预览](http://127.0.0.1:3000)。

Expo Go 自带的原生模块和 URL Scheme 可能与独立 App 不同。如果版本不兼容，或需要测试自定义协议和完整权限流程，请使用签名的独立构建。

## 2. 在 GitHub 构建未签名 IPA

打开 [Build iOS IPA (Cloud Mac)](https://github.com/Misaki-again/smart-reminder/actions/workflows/build-ios-ipa.yml)，选择 **Run workflow**。请确认所选分支包含待测试的修改。未合并的修改不会自动出现在 `main` 的构建中。

1. 仅构建时保持 `create_release` 为 `false`，从普通分支启动。
2. 等待 macOS 工作流完成，在该次运行页面的 **Artifacts** 中下载 `SmartReminder-unsigned-ipa`。下载可能需要登录 GitHub，当前配置保留 30 天。
3. 解压得到 `SmartReminder-unsigned.ipa`。这个文件尚未签名，直接发到手机无法完成正常安装。需要使用你有权使用的证书和描述文件签名，或者按个人设备适用的签名工具说明操作。
4. 如果使用 [AltStore](https://altstore.io/) 或 [Sideloadly](https://sideloadly.io/)，请先了解工具来源、签名有效期和设备限制。不要在仓库、Issue 或聊天中提交 Apple 账号凭据、证书或私钥。

[工作流](./.github/workflows/build-ios-ipa.yml) 在推送 `v*` 标签或手动启用 `create_release` 时还会发布 GitHub Release。公开发布前先确认版本、构建来源和下载说明。工作流不会向 App Store Connect 提交应用。

## 3. 使用 EAS 生成签名构建

先在 [Expo](https://expo.dev/) 和 [Apple Developer](https://developer.apple.com/programs/) 确认团队、应用标识和可用权限。云端服务和开发者计划可能产生费用。

- 检查 [app.json](./app.json) 的名称、图标、版本、`ios.bundleIdentifier` 和 URL Scheme。当前标识为 `com.smartreminder.app`。新团队需要使用有权注册的标识。已有上架应用升级必须沿用对应应用标识。
- 检查 [eas.json](./eas.json) 的项目关联、构建配置和提交参数。当前版本来源为远端，生产构建开启自动递增。首次使用按提示把项目关联到正确的 Expo 账号。
- 核对权限说明、隐私政策和加密合规声明。尤其需要根据实际发行内容确认 `ITSAppUsesNonExemptEncryption` 的取值。

```sh
npx eas-cli login
npx eas-cli whoami
npx eas-cli project:info
```

如果还没关联项目，可使用 `npx eas-cli init` 按提示创建或关联。内部分发通常需要先注册设备，再创建包含相应设备的构建。

```sh
npx eas-cli device:create
npx eas-cli build --platform ios --profile preview
```

准备上传到 App Store Connect 时单独运行生产构建。

```sh
npx eas-cli build --platform ios --profile production
```

确认已完成的构建、版本号和团队后再提交。选择刚核对过的生产构建。

```sh
npx eas-cli submit --platform ios --profile production
```

在 [App Store Connect](https://appstoreconnect.apple.com/) 等待处理完成。先通过 TestFlight 验证，外部测试可能需要 Beta 审核。正式发布还需填写元数据、隐私信息、隐私政策地址、审核说明，上传实际截图并提交审核。审核和发布状态以 Apple 的结果为准。

参考 [EAS iOS 内部分发](https://docs.expo.dev/build/internal-distribution/) 与 [EAS Submit iOS](https://docs.expo.dev/submit/ios/)。

## 4. 快捷指令

安装注册了 `smartreminder` 协议的独立客户端后，在「设置 → iPhone 快捷指令」复制地址。先用虚构内容测试。

```text
smartreminder://capture?source=Shortcuts&text=15%E5%88%86%E9%92%9F%E5%90%8E%E5%96%9D%E6%B0%B4
```

上面的文字解码为「15分钟后喝水」。在 iPhone「快捷指令」中添加获取文字、URL 编码和打开 URL 的操作。只编码参数的值，保留 `?`、`&` 和 `=` 这些分隔符。来源包含中文或特殊字符时也应单独编码。

- **短信**　仅选择可信发件人，将自动化提供的文字作为输入。系统可能要求解锁或确认。应用无法直接读取所有短信和其他 App 的通知。
- **截图**　先用系统「从图像提取文本」得到文字，再编码并传入。这样传给应用的是文字。应用内选择图片进行云端识别时，提交的是图片本身。

打开此协议会触发捕获，可能保存记录并安排通知。云端模式下输入可能发给已配置的服务商。避免把私密文字或 API Key 放入 URL，勿打开不可信来源提供的快捷指令链接。普通网页的查询参数不会自动触发捕获。

## 5. 真机验收

请用测试数据逐项检查。浏览器测试和模拟设备接口无法确认真实锁屏送达、系统授权弹窗或苹果签名是否可用。

- [ ] 全新安装打开空清单，拒绝通知权限后仍能保存提醒。允许权限后点「设置 → 通知 → 检查并补排通知」。
- [ ] 创建几分钟后的提醒，分别在前台、后台和锁屏测试。点横幅打开正确的详情，验证冷启动只处理一次。
- [ ] 试用通知上的「完成」和「延后 15 分钟」。完成周期提醒后再点旧通知，下一次安排应保持不变。
- [ ] 试用「跑步」，在一周内选三天。确认只安排本次通知，「近 7 天」可看到预计日期。跳过一次再撤销，检查原日期、历史记录与通知均恢复，且没有重复通知。
- [ ] 用「自选时间」把本次延后到第二天，重启后完成，核对下次仍按原计划。用包含间隔、按年重复和跳过记录的备份恢复，确认排期与记录一致。
- [ ] 开启「通知隐藏内容」后补排，核对锁屏不显示标题、备注、地点和取件码。系统日历副本的通知隐私需另行配置。
- [ ] 拒绝和允许写入「提醒事项」，检查日历回退及时间。重复点击导出，确认没有多余副本。修改 App 内提醒后检查系统副本仍保持导出时的内容。
- [ ] 试用上面的快捷指令。分别在应用未启动、已启动时执行一次，检查重复消息和验证码过滤。
- [ ] 用虚构消息导出明文备份，保存到「文件」。先取消一次导入，再在测试设备恢复，核对记录、冲突、通知与规则选项。
- [ ] 测试深色模式、大字体、较小屏幕和横跨月底的周期提醒。使用线上识别时检查服务商地址、权限告知、密钥清除和文本失败回退。

正式提交前，请按真实的数据流和服务商政策核对 [Apple App 隐私详情](https://developer.apple.com/app-store/app-privacy-details/)。本机默认处理文字，用户启用云端后提交的消息、选定截图和时间偏好可能离开设备。请勿在审核说明或演示截图中放入真实用户数据。
