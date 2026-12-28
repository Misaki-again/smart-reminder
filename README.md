<div align="center">

<img src="./assets/images/icon.png" width="96" height="96" alt="Smart Reminder 图标" />

# Smart Reminder

**用一句中文记下待办，把短信和聊天里的取件码、会议、账单变成可操作的提醒。**

[![CI Check](https://github.com/Misaki-again/smart-reminder/actions/workflows/ci.yml/badge.svg)](https://github.com/Misaki-again/smart-reminder/actions/workflows/ci.yml)
[![Build iOS IPA](https://github.com/Misaki-again/smart-reminder/actions/workflows/build-ios-ipa.yml/badge.svg)](https://github.com/Misaki-again/smart-reminder/actions/workflows/build-ios-ipa.yml)
[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo)](https://expo.dev)
[![MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

[快速上手](#快速上手) · [安排重复提醒](#安排重复提醒) · [安装与开发](#安装与开发) · [iPhone 真机与上架](./APP_STORE_GUIDE.md) · [数据与隐私](#数据与隐私)

</div>

这个项目来自一位 iPhone 用户的日常困扰。取件码在短信里，周报截止时间在群聊里，想起时还要翻消息。Smart Reminder 把时间、地点和关键码放进同一张卡片。默认在本机处理文字，无需注册或配置 API Key。

<table>
  <tr>
    <th>七日清单</th>
    <th>中文时间与日历</th>
    <th>批量导入预览</th>
  </tr>
  <tr>
    <td width="33%"><img src="./docs/screenshots/agenda.png" alt="按日期排列的快递、会议和周报提醒" /></td>
    <td width="33%"><img src="./docs/screenshots/editor.png" alt="识别每周五下午五点，展开日历调整日期和时间" /></td>
    <td width="33%"><img src="./docs/screenshots/batch.png" alt="逐条确认待办、重复消息和过滤结果" /></td>
  </tr>
</table>

以上为网页端小屏截图，使用虚构数据。新安装的清单中没有这些记录。

## 快速上手

第一次打开时清单为空。任选一个模板试用，点「添加」才会保存。

| 想做什么 | 操作 | 可以看到什么 |
| --- | --- | --- |
| 准时提醒 | 首页「新建」输入 `明天下午三点开会` | 提醒时间为明天 15:00，可以点日期或直接编辑时、分 |
| 提前准备 | 「智能捕获」粘贴同一条消息 | 本机默认提前 15 分钟，预览显示明天 14:45 |
| 安排周报 | 试用「交周报」，添加后点卡片上的「⋯」再选「+15分钟」 | 只延后本次，完成后下次仍在周五 17:00 |
| 找快递 | 搜索 `幸福里 3041` | 同时匹配地点和取件码，点关键码可复制 |
| 过滤消息 | 「偏好记忆」输入 `来自「潮流服饰旗舰店」的通知别烦我` | 点「用一条消息试试」本机模拟，确认后再添加规则 |

「近 7 天」从本地今天算起。点日期看当天安排，点「重要」查看重要和紧急事项。点卡片编辑，点左侧圆圈完成。出现「撤销」时可在 4.5 秒内恢复。

**批量处理消息**

在「智能捕获 → 批量导入」试试下面的示例。通常一行一条，有空行时按段落拆分。

```text
【幸福里驿站】快递已到幸福里3号店，取件码 5-2-3041，晚上9点关门
明天下午三点开会
明天下午三点开会
【商场】限时领券，退订回TD
```

点「分析并预览」，检查时间后选择需要的条目，再确认保存。可以只选待办，也可以保留过滤记录。预览不写入清单，已保存的本批记录可一起撤销。批内重复、当天已捕获且仍待办的相同文字、仍生效的相同周期消息会被识别为重复。手动创建的待办独立处理。时间有问题的文字会留在输入框，方便改完再试。

## 安排重复提醒

试用「跑步」模板，或在「新建」里输入 `每周一、三、五晚上七点跑步`。编辑页会显示首次时间和之后三次的日期。可以直接点选星期、修改间隔，再检查预览。

| 输入示例 | 排期 |
| --- | --- |
| `每周末上午十点买菜` | 周六和周日 10:00 |
| `隔天早上八点浇花` | 每 2 天 08:00，可改为每 3 天等其他间隔 |
| `每两周周一、周三下午三点开会` | 首次所在周的周一、周三，从周一算起，每隔一周重复 |
| `每月31号上午十点交房租` | 短月份落在月末，之后恢复 31 日 |
| `每年2月29日早上九点庆生` | 平年用 2 月 28 日，闰年恢复 2 月 29 日 |

天和周的间隔可选 1 至 365。工作日按周一至周五计算，不包含节假日调休。

**每组只保留一条当前待办。**「近 7 天」中的空心圆和「预计」卡片显示未来安排，不增加待办数，也不会提前发送通知。点预计卡片可查看当前提醒。

- **完成或跳过**　点左侧圆圈完成，或从「⋯」选择「跳过本次」。两者都会安排下一次，只有完成计入「已完成」。错过的日期自动略过。
- **只延后这一次**　「+15分钟」和「+1小时」从原定时间顺延，逾期时从现在算起。也可点「自选时间」跨天延后。比如周五的跑步改到周六，完成后仍按周一 19:00 提醒。
- **查看记录**　详情页保留最近 30 次手动完成或跳过的记录。删除整条提醒会一起删除记录，确认前可取消。

<details>
<summary>查看跑步提醒的设置、七日预览和单次延后截图</summary>

<table>
  <tr><th>选择重复日</th><th>查看未来安排</th><th>只延后这一次</th></tr>
  <tr>
    <td width="33%"><img src="./docs/screenshots/repeat.png" alt="选择周一、三、五，预览接下来三次跑步提醒" /></td>
    <td width="33%"><img src="./docs/screenshots/forecast-dark.png" alt="深色模式下的七日安排，一条待办与两次预计提醒" /></td>
    <td width="33%"><img src="./docs/screenshots/snooze.png" alt="周五跑步延后至周六晚，周一仍按原时间提醒" /></td>
  </tr>
</table>

</details>

## 安装与开发

使用 Node.js 24，在含 `package.json` 的项目目录运行命令。Windows、macOS、Linux 都可以先用浏览器体验。

```sh
npm ci
npm run web
```

按终端提示打开本地地址。Windows 也可以在首次安装依赖后双击 `启动电脑预览.bat` 或 `iPhone真机扫码启动.bat`。用手机扫码需要支持 SDK 58 的 Expo Go。独立安装、签名和真机验收见 [iPhone 指南](./APP_STORE_GUIDE.md)。

| 命令 | 用途 |
| --- | --- |
| `npm run lint` | 用 Oxlint 检查应用代码、测试和脚本 |
| `npm run typecheck` | TypeScript 严格检查 |
| `npm test` | 运行 Node 测试，包括提醒排期、撤销、备份、偏好和设备接口模拟 |
| `npm run build:web` | 构建生产网页到 `dist/` |
| `npm run test:web` | 在构建后用本机 Chrome 或 Chromium 跑完整流程，可用 `CHROME_BIN` 指定可执行文件 |
| `npm run preview` | 在构建后启动生产预览，默认地址为 [127.0.0.1:3000](http://127.0.0.1:3000) |

[GitHub CI](./.github/workflows/ci.yml) 在面向 `main` 的拉取请求和推送到 `main` 时运行。它会检查代码和类型，分别用上海、UTC、洛杉矶时区跑单元测试，再构建网页并用 Chrome 验证关键操作。浏览器测试使用独立数据和模拟识别服务，无需真实密钥。

## 手机通知与系统日历

- 在手机 App 的「设置 → 通知」允许通知，先发送一条测试通知。新建和改期时可自动安排本地通知。系统的专注模式、通知权限和设备限制都可能影响实际送达。
- 点通知可以打开对应提醒。支持的设备上也可直接选择「完成」或「延后 15 分钟」。设置「通知隐藏内容」后，新通知隐藏标题、关键码和地点。点「检查并补排通知」可更新已排入系统的未来待办。
- 关闭自动安排只影响之后的安排。已经写入系统的提醒事项或日历是独立副本，需要在系统中单独修改或删除。
- iPhone 优先写入「提醒事项」，无法写入时可回退到日历。Android 写入系统日历。网页可导出单次 `.ics` 文件并测试浏览器通知。手机的锁屏定时提醒需要安装 App。

## 数据与隐私

| 数据 | 处理方式 |
| --- | --- |
| 提醒、原文、规则与偏好 | 存在本机 AsyncStorage 或当前浏览器的站点存储中，属于普通本地数据。清除站点数据或卸载前请先备份 |
| 剪贴板 | 自动检查默认关闭。可在「偏好记忆 → 提醒时间」开启，回到应用时只显示候选文字，点分析才提交。忽略的文字仅在当前会话保留 |
| 云端识别 | 可选 DeepSeek、通义千问、Gemini、OpenAI 或自定义兼容接口。实际可用模型、图片支持和费用由服务商决定 |
| API Key | 新保存的原生密钥通过 SecureStore 存储并绑定服务地址。网页版密钥只在页面内存中使用，刷新后清除 |
| 备份 | 「设置 → 备份与迁移」可导出明文 JSON。备份包含消息原文、取件码、规则等个人信息，请存放在可信位置。备份排除 API Key、原始图片、设备通知编号和权限开关 |

**启用云端前**，先核对接口地址和模型。除本机回环调试外要求 HTTPS。「测试连接」会向当前填写的地址发送固定短句，可能消耗额度。点「保存并启用」后，智能捕获才会使用该配置。提交的消息、来源、快捷指令文字、所选图片和时间偏好可能发往该服务商。个人规则在设备上匹配。手动新建、示例演示和规则试验在本地运行。

应用会拦截识别出的文字登录验证码，但识别有局限。截图需要先发送给视觉模型才能识别，请勿上传含验证码或其他敏感信息的图片。新提醒不保存原始截图。

**迁移到新设备**时，先在旧设备导出备份，再在新设备导入并查看预览。同一编号保留本机记录，同条件规则跳过。合并新规则、采用备份的作息和外观、安排未来通知分别选择。导入后请检查手机通知权限。备份未加密，建议先用虚构内容练习。

新版可读取旧备份。含多选星期、间隔、按年重复、提前量、特殊时刻或操作记录的备份会使用第 3 版格式，请在新版应用中恢复。其余备份沿用第 2 版格式。

## 借鉴的开源实践

| 参考项目 | 在 Smart Reminder 中的做法 |
| --- | --- |
| [Super Productivity](https://github.com/super-productivity/super-productivity/blob/master/README.md) 的离线快速录入 | 直接输入中文时间，手动新建时保留用户写出的时刻 |
| [Planify](https://github.com/alainm23/planify/blob/main/README.md) 的重复任务、筛选与搜索 | 日期、逾期、重要程度和分类筛选，结合取件码与地点搜索 |
| [Loop Habit Tracker](https://github.com/iSoron/uhabits/blob/dev/README.md) 的灵活排期和历史记录 | 每周能选多天，区分完成和跳过，显示最近的操作记录 |
| [rrule.js](https://github.com/jkbrzt/rrule/blob/master/README.md) 的间隔与星期规则、[lib-recur](https://github.com/dmfs/lib-recur/blob/main/README.md) 的按需计算 | 采用本地日历计算下次日期，清单预览与实际排期使用同一套逻辑 |
| [Tasks.org](https://github.com/tasks/tasks/blob/main/fastlane/metadata/android/en-US/full_description.txt) 的离线管理和系统联动 | 在本机维护清单，通过 iPhone 快捷指令主动导入消息 |
| [Super Productivity 备份恢复指南](https://github.com/super-productivity/super-productivity/blob/master/docs/wiki/2.02-Restore-Data-From-Backup.md) 的恢复前核对 | 先看备份日期、可新增条数与冲突，再按需合并，保留本机修改 |

欢迎提交问题和改进建议。复现问题时请使用虚构消息，避免公开真实短信、取件码、密钥或个人备份。

本项目按 [MIT 许可证](./LICENSE) 开源。
