import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';

import { webServer } from '../scripts/serve-web.mjs';

let browser;
let server;
let origin;

before(async () => {
  const executablePath = [
    process.env.CHROME_BIN, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ].find(path => path && existsSync(path));
  assert.ok(executablePath, '请设置 CHROME_BIN 指向本机 Chrome 或 Chromium');
  browser = await chromium.launch({ executablePath, headless: true });
  server = webServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
});

after(async () => {
  await browser?.close();
  server?.close();
});

async function openApp(t, path = '/', width = 390, {
  timezoneId = 'Asia/Shanghai', now = '2026-12-25T09:00:00+08:00', offset = -480,
} = {}) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, locale: 'zh-CN', timezoneId });
  const errors = [];
  const external = [];
  page.setDefaultTimeout(35000);
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    external.push(url.origin);
    return route.abort();
  });
  await page.clock.setFixedTime(new Date(now));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
    assert.deepEqual(external, [], 'offline features should not send network requests');
  });
  await page.goto(origin + path);
  assert.equal(await page.evaluate(() => new Date().getTimezoneOffset()), offset, 'fixture time zone');
  const text = value => page.getByText(value, { exact: true }).filter({ visible: true }).first();
  const label = value => page.getByLabel(value, { exact: true }).filter({ visible: true }).first();
  const click = value => text(value).click();
  const wait = value => page.getByText(value, { exact: false }).filter({ visible: true }).first().waitFor();
  const read = key => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
  const items = () => read('sr_reminders_v1');
  return { page, text, label, click, wait, items, read };
}

test('empty start, recurring entry, snooze, undo, date filters and precise editing', async t => {
  const { page, label, click, wait, items } = await openApp(t, '/', 320);
  await wait('记下第一件事');
  assert.deepEqual(await items(), []);
  await label('试用 交周报').click();
  await wait('完成本次后');
  assert.deepEqual(await items(), []);
  await click('添加');
  await wait('每周五下午五点交周报');
  assert.equal((await items())[0].remindAt, '2026-12-25T09:00:00.000Z');
  await page.getByLabel(/^延后或更多操作/).first().click();
  await click('+15分钟');
  await wait('17:15');
  await page.getByLabel(/^完成本次 /).first().click();
  await wait('下次提醒');
  assert.equal((await items())[0].remindAt, '2027-01-01T09:00:00.000Z');
  await click('撤销');
  await wait('17:15');
  await page.reload();
  await page.getByLabel(/^2026-12-26，/).click();
  await wait('这天还没有安排');
  await click('为这天新建');
  await label('提醒内容').fill('下午三点买菜');
  assert.equal(await label('小时').inputValue(), '15');
  await label('选择日期 2026-12-26').waitFor();
  await click('取消');
  await wait('这天还没有安排');
  await click('为这天新建');
  await label('选择日期 2026-12-26').click();
  await label('下个月').click();
  await label('2027-01-08').click();
  await label('小时').fill('19');
  await label('分钟').fill('76');
  await label('提醒内容').fill('给家里打电话');
  await wait('请检查日期和时间');
  await label('分钟').fill('26');
  await click('重要');
  await click('添加');
  await page.waitForURL(origin + '/');
  await label('查看 给家里打电话').waitFor();
  await click('重要');
  await label('查看 给家里打电话').click();
  await label('分钟').fill('30');
  await click('保存');
  await page.waitForURL(origin + '/');
  assert.equal((await items())[0].remindAt, '2027-01-08T11:30:00.000Z');
  await label('搜索提醒').click();
  await page.getByPlaceholder('搜索取件码', { exact: false }).fill('家里 电话');
  await wait('给家里打电话');
});

test('sample dry run, local preview, selective import, duplicate and OTP handling', async t => {
  const { page, label, click, wait, items, read } = await openApp(t, '/capture');
  await label('预览示例').click();
  await wait('按当前偏好');
  assert.deepEqual(await items(), []);
  assert.ok((await read('sr_pref_rules_v1')).every(r => r.hitCount === 0));
  await label('预览示例').click();
  const box = label('输入单条消息');
  await box.fill('本周五下午3点开会');
  await wait('今天 14:45');
  await click('保存提醒');
  await wait('最近保存');
  await box.fill('本周五下午3点开会');
  await wait('查看已有提醒');
  await click('批量导入');
  const batch = label('输入批量消息');
  await batch.fill('本周五下午3点开会\n明天下午3点买牛奶\n明天下午3点买牛奶\n登录验证码 123456\n今天上午七点买菜');
  await click('分析并预览');
  await wait('2 条重复，1 条时间待调整');
  assert.equal((await items()).length, 1);
  assert.doesNotMatch(await page.locator('body').innerText(), /123456/);
  await click('仅选待办');
  await click('确认保存 1 条');
  await wait('撤销');
  assert.equal((await items()).length, 2);
  assert.equal(await batch.inputValue(), '今天上午七点买菜');
  await click('撤销');
  await wait('已撤销本次导入');
  assert.equal((await items()).length, 1);
  await batch.fill('明天下午3点买牛奶\n登录验证码 123456');
  await click('分析并预览');
  await click('确认保存 2 条');
  await wait('最近保存 · 2');
  assert.doesNotMatch(JSON.stringify(await items()), /123456/);
  await page.goto(origin + '/?text=明天提交报告');
  await wait('我的提醒');
  assert.equal((await items()).length, 3);
});

test('preview, update and disable a rule without duplicating it or counting a simulation', async t => {
  const { page, label, click, wait, read } = await openApp(t, '/memory');
  await label('规则内容').fill('所有来自拼多多的消息都别烦我');
  await wait('忽略来自「拼多多」的消息');
  await click('用一条消息试试');
  await label('测试消息').fill('【拼多多】明天下午3点开会');
  await wait('将过滤');
  assert.equal((await read('sr_pref_rules_v1')).length, 3);
  await click('添加规则');
  await wait('已添加规则');
  await label('规则内容').fill('来自拼多多的消息一律紧急提醒');
  await wait('将提醒');
  await click('更新规则');
  await wait('已更新这条规则');
  const rules = await read('sr_pref_rules_v1');
  assert.equal(rules.length, 4);
  assert.equal(rules[0].priorityOverride, 'urgent');
  assert.equal(rules[0].hitCount, 0);
  await label('启用规则 拼多多').click();
  await wait('已停用');
  await click('提醒时间');
  await click('准时');
  await click('21:00');
  await page.reload();
  await wait('消息规则');
  const timing = await read('sr_timing_v1');
  assert.equal(timing.meetingLeadMinutes, 0);
  assert.equal(timing.quietStartHour, 21);
  assert.equal(timing.autoDetectClipboard, false);
});

test('file restore previews and cancels, imports only missing records and protects device choices', async t => {
  const { page, label, click, wait, items, read } = await openApp(t, '/new');
  await label('提醒内容').fill('一个半小时后散步');
  await click('添加');
  await wait('我的提醒');
  await page.goto(origin + '/settings');
  const download = page.waitForEvent('download');
  await click('导出备份');
  const payload = JSON.parse(await readFile(await (await download).path(), 'utf8'));
  assert.equal(payload.reminders.length, 1);
  assert.equal(payload.version, 2);
  async function choose(data) {
    const picker = page.waitForEvent('filechooser');
    await click('导入备份');
    await (await picker).setFiles({
      name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
    });
  }
  await choose({ app: 'other' });
  await wait('请选择 Smart Reminder');
  payload.reminders.push({ ...payload.reminders[0], id: 'imported', title: '导入项目', notificationId: 'obsolete' });
  payload.timingPreferences.themePreference = 'dark';
  payload.timingPreferences.autoDetectClipboard = true;
  await choose(payload);
  await wait('可新增 1 条记录');
  await click('取消导入');
  assert.equal((await items()).length, 1);
  await choose(payload);
  await label('采用备份中的作息和外观').click();
  await click('确认导入');
  await wait('已导入 1 条提醒');
  await page.reload();
  await wait('导入备份');
  assert.equal((await items()).length, 2);
  assert.equal((await items())[0].notificationId, undefined);
  const timing = await read('sr_timing_v1');
  assert.equal(timing.autoDetectClipboard, false);
  assert.equal(timing.themePreference, 'dark');
  await choose(payload);
  await wait('可新增 0 条记录');
  assert.ok(await page.getByRole('button', { name: '确认导入' }).isDisabled());
});

test('a calendar download preserves the reminder time, multiline notes and location', async t => {
  const { page, label, click, wait, items } = await openApp(t, '/new');
  const title = '明天下午三点开会';
  await label('提醒内容').fill(title);
  await click('备注、地点和关键码');
  await label('备注或原文').fill('第一行\n第二行');
  await label('地点').fill('A, B; C');
  await click('添加');
  await label('查看 ' + title).click();
  await wait('编辑提醒');
  const download = page.waitForEvent('download');
  await click('导出日历文件');
  const file = await download;
  assert.match(file.suggestedFilename(), /\.ics$/);
  const ics = await readFile(await file.path(), 'utf8');
  assert.ok(ics.includes('DTSTART:20261226T070000Z\r\n'));
  assert.ok(ics.includes('TRIGGER:PT0S\r\n'));
  assert.ok(ics.includes('DESCRIPTION:第一行\\n第二行\r\n'));
  assert.ok(ics.includes('LOCATION:A\\, B\\; C\r\n'));
  await wait('已导出一份独立副本');
  assert.equal((await items())[0].syncedToSystem, true);
});

test('connection tests use only a draft, credentials clear on address changes and never persist on web', async t => {
  const { page, label, click, wait, read } = await openApp(t, '/settings', 320);
  const requests = [];
  await page.route('https://model.example.test/v1/chat/completions', async route => {
    const request = route.request();
    requests.push([request.headers().authorization, request.postDataJSON().messages]);
    await route.fulfill({ json: { choices: [{ message: { content: '连接成功' } }] } });
  });
  await wait('正在使用 · 本机识别');
  await label('自定义接口').click();
  await label('接口地址').fill('https://model.example.test/v1');
  const credential = label('API Key');
  await credential.fill('only-for-this-test');
  await click('测试连接');
  await wait('连接成功，用时');
  assert.deepEqual(requests, [['Bearer only-for-this-test', [{ role: 'user', content: '请只回复“连接成功”四个字' }]]]);
  assert.equal(await read('sr_ai_config_v1'), null);
  await wait('正在使用 · 本机识别');
  await click('保存并启用');
  await wait('正在使用 · 自定义接口');
  assert.equal((await read('sr_ai_config_v1')).baseUrl, 'https://model.example.test/v1');
  await label('接口地址').fill('https://other.example.test/v1');
  assert.equal(await credential.inputValue(), '');
  await click('放弃修改');
  assert.equal(await credential.inputValue(), 'only-for-this-test');
  await label('DeepSeek').click();
  assert.equal(await credential.inputValue(), '');
  assert.doesNotMatch(await page.evaluate(() => JSON.stringify(localStorage)), /only-for-this-test/);
  await page.reload();
  await wait('正在使用 · 本机识别');
  assert.equal(await credential.inputValue(), '');
  assert.equal(requests.length, 1);
});

test('weekly plans preview upcoming dates, project read-only rows and track skip, undo and completion', async t => {
  const { page, text, label, click, wait, items } = await openApp(t, '/new', 320);
  const title = '每周一、三、五晚上七点跑步';
  await label('提醒内容').fill(title);
  await wait('每周一、三、五 · 后续提醒');
  await wait('2027年1月1日');
  for (const day of ['一', '三', '五']) assert.equal(await label('每周' + day).getAttribute('aria-checked'), 'true');
  await click('添加');
  await label('查看 ' + title).waitFor();
  assert.equal((await items()).length, 1);
  assert.deepEqual((await items())[0].weeklyDays, [1, 3, 5]);
  await label('2026-12-28，0 条待办，预计 1 条').click();
  await wait('预计 19:00');
  assert.equal(await page.getByRole('checkbox', { name: /^完成本次/ }).count(), 0);
  await label('预计 19:00，' + title + '，查看原提醒').click();
  await label('选择日期 2026-12-25').waitFor();
  await click('取消');
  await click('近 7 天');
  await wait('预计的 2 次提醒');
  assert.equal(await page.getByRole('checkbox', { name: /^完成本次/ }).count(), 1);
  await label('延后或更多操作 ' + title).click();
  await click('跳过本次');
  await wait('已跳过本次');
  assert.equal((await items())[0].remindAt, '2026-12-28T11:00:00.000Z');
  assert.equal((await items())[0].occurrenceHistory[0].action, 'skipped');
  await click('撤销');
  await label('2026-12-25，1 条待办').waitFor();
  assert.equal((await items())[0].occurrenceHistory, undefined);
  await label('完成本次 ' + title).click();
  await wait('已完成 1');
  assert.equal((await items())[0].occurrenceHistory[0].action, 'done');
  await page.reload();
  await click('已完成 1');
  await label('今天 09:00 完成，' + title + '，查看原提醒').click();
  await label('查看周期记录').click();
  await text('计划提醒于今天 19:00').waitFor();
  await click('跳过本次');
  await page.waitForURL(origin + '/');
  await wait('已跳过本次');
  const [result] = await items();
  assert.equal(result.remindAt, '2026-12-30T11:00:00.000Z');
  assert.deepEqual(result.occurrenceHistory.map(row => row.action), ['skipped', 'done']);
  assert.equal((await items()).length, 1);
});

test('manual weekday selection and intervals validate edits, survive reload and clear on conversion to once', async t => {
  const { page, label, click, wait, items } = await openApp(t, '/new');
  await label('提醒内容').fill('整理书架');
  await click('每周');
  await label('每周五').click();
  await wait('请至少选择一个重复的星期');
  assert.ok(await page.getByRole('button', { name: '添加', exact: true }).isDisabled());
  await label('每周一').click();
  await label('每周三').click();
  await label('选择日期 2026-12-28').waitFor();
  await label('间隔数值').fill('0');
  await wait('重复间隔应在');
  await label('间隔数值').fill('2');
  await wait('每2周的周一、三 · 后续提醒');
  await wait('2027年1月11日');
  await click('添加');
  await wait('我的提醒');
  await page.reload();
  await label('查看 整理书架').click();
  await wait('每2周的周一、三');
  assert.equal(await label('间隔数值').inputValue(), '2');
  await label('每周三').click();
  await label('延长间隔').click();
  await click('保存');
  await page.waitForURL(origin + '/');
  assert.deepEqual((await items())[0].weeklyDays, [1]);
  assert.equal((await items())[0].repeatEvery, 3);
  await label('查看 整理书架').click();
  await click('单次');
  await click('保存');
  await page.waitForURL(origin + '/');
  const [result] = await items();
  for (const field of ['recurrence', 'weeklyDays', 'repeatEvery', 'recurrenceLabel']) assert.equal(result[field], undefined);
});

test('batch review shows the repeat pattern and a new-device import retains the schedule and its history', async t => {
  const { page, label, click, wait, items } = await openApp(t, '/capture', 360);
  const title = '隔天晚上八点浇花';
  await click('批量导入');
  await label('输入批量消息').fill(title + '\n每年2月29日早上九点庆生');
  await click('分析并预览');
  await wait('每2天 · 今天 20:00');
  await wait('每年2月29日 · 2027年2月28日 09:00');
  await click('确认保存 2 条');
  await wait('最近保存 · 2');
  await label('完成本次 ' + title).click();
  await wait('下次提醒');
  await page.goto(origin + '/settings');
  const download = page.waitForEvent('download');
  await click('导出备份');
  const data = await readFile(await (await download).path(), 'utf8');
  assert.equal(JSON.parse(data).version, 3);
  const original = await items();
  const second = await openApp(t, '/settings');
  const picker = second.page.waitForEvent('filechooser');
  await second.click('导入备份');
  await (await picker).setFiles({ name: 'repeat.json', mimeType: 'application/json', buffer: Buffer.from(data) });
  await second.wait('可新增 2 条记录');
  assert.equal((await second.items()).length, 0);
  await second.click('确认导入');
  await second.wait('已导入 2 条提醒');
  const restored = await second.items();
  assert.deepEqual(restored[0].occurrenceHistory, original[0].occurrenceHistory);
  assert.equal(restored[0].repeatEvery, 2);
  assert.equal(restored[1].monthlyDay, 29);
  await second.page.goto(origin + '/');
  await second.label('查看 ' + title).click();
  await second.wait('完成 1 · 跳过 0');
  await second.wait('每2天 · 后续提醒');
});

test('a custom snooze only moves this occasion, previews the following alert and supports undo', async t => {
  const { page, label, click, wait, items } = await openApp(t, '/new', 320);
  const title = '每天上午十点喝水';
  await label('提醒内容').fill(title);
  await click('添加');
  await label('延后或更多操作 ' + title).click();
  await click('自选时间');
  await label('选择日期 2026-12-26').click();
  await label('2026-12-25').click();
  await wait('请选择晚于原提醒');
  assert.ok(await page.getByRole('button', { name: '确认延后' }).isDisabled());
  await label('选择日期 2026-12-25').click();
  await label('2026-12-26').click();
  await label('小时').fill('18');
  await label('分钟').fill('40');
  await wait('下一次预计在后天 10:00');
  await click('确认延后');
  await wait('已延后至 明天 18:40');
  assert.equal((await items())[0].recurrenceAnchor, '2026-12-25T02:00:00.000Z');
  await label('完成本次 ' + title).click();
  await wait('下次提醒在后天 10:00');
  assert.equal((await items())[0].remindAt, '2026-12-27T02:00:00.000Z');
  await click('撤销');
  await wait('18:40');
  assert.equal((await items())[0].remindAt, '2026-12-26T10:40:00.000Z');
});

test('deleting a series warns about its history, can be cancelled and is reversible', async t => {
  const { label, click, wait, items } = await openApp(t, '/new');
  const title = '每周末早上八点去公园';
  await label('提醒内容').fill(title);
  await click('添加');
  await label('完成本次 ' + title).click();
  await wait('已完成 1');
  const [before] = await items();
  await label('延后或更多操作 ' + title).click();
  await click('删除整条');
  await wait('同时删除 1 条周期记录');
  await click('取消');
  assert.deepEqual(await items(), [before]);
  await click('删除整条');
  await click('确认删除');
  await wait('已删除该条记录');
  assert.deepEqual(await items(), []);
  await click('撤销');
  await wait('已完成 1');
  assert.deepEqual(await items(), [before]);
});

test('changing an invalid interval keeps the typed clock and resetting recognition restores the rule', async t => {
  const { page, label, click, wait, items } = await openApp(t, '/new');
  await label('提醒内容').fill('每366天晚上八点跑步');
  await wait('重复间隔应在');
  assert.equal(await label('间隔数值').inputValue(), '366');
  assert.ok(await page.getByRole('button', { name: '添加', exact: true }).isDisabled());
  await label('间隔数值').fill('2');
  await wait('每2天 · 后续提醒');
  await click('恢复自动识别');
  await wait('重复间隔应在');
  await label('间隔数值').fill('3');
  await wait('每3天 · 后续提醒');
  await click('添加');
  await wait('我的提醒');
  const [result] = await items();
  assert.equal(result.remindAt, '2026-12-25T12:00:00.000Z');
  assert.equal(result.repeatEvery, 3);
});

test('on a spring clock change the editor, persisted schedule and next occurrence agree', async t => {
  const { page, label, click, wait, items } = await openApp(t, '/new', 390, {
    timezoneId: 'America/Los_Angeles', now: '2027-03-14T00:30:00-08:00', offset: 480,
  });
  const title = '每天凌晨两点半跑步';
  await label('提醒内容').fill(title);
  await wait('夏令时切换日顺延，之后恢复 02:30');
  assert.equal(await label('小时').inputValue(), '03');
  await click('添加');
  await label('查看 ' + title).waitFor();
  assert.equal((await items())[0].remindAt, '2027-03-14T10:30:00.000Z');
  assert.equal((await items())[0].recurrenceClock, '02:30');
  await page.reload();
  await label('完成本次 ' + title).click();
  await wait('已完成 1');
  assert.equal((await items())[0].remindAt, '2027-03-15T09:30:00.000Z');
  assert.equal((await items())[0].recurrenceClock, undefined);
});
