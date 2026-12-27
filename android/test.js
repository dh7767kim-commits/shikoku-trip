/* 에뮬레이터에서 배포용 APK를 시험한다. 여행 내용과 비밀번호는 쓰지 않는다 */
const { execSync } = require('child_process'), fs = require('fs'), api = +process.argv[2], P = 'io.github.dh7767kim.shikokutrip', L = []; fs.mkdirSync('out', { recursive: true });
const say = (...a) => { const s = a.join(' '); console.log(s); L.push(s); fs.writeFileSync('out/log.txt', L.join('\n') + '\n'); }, sh = (c, q) => { try { return execSync('adb ' + c, { encoding: 'utf8', timeout: 90000 }).trim(); } catch (e) { if (q) return ''; throw e; } }, wait = s => new Promise(r => setTimeout(r, s * 1000));
let bad = 0, gone = false, done = false; process.on('exit', c => { if (!done && !c) { say('ERROR ended early'); process.exitCode = 1; } }); const ok = (n, v, x = '') => { if (!v) bad++; say(v ? 'ok  ' : 'FAIL', n, x); }, shot = n => execSync(`adb exec-out screencap -p > out/${n}.png`), start = () => sh(`shell am start -W -n ${P}/trip.Main`);
const clear = () => { sh('shell uiautomator dump /sdcard/d.xml', 1); const m = sh('shell cat /sdcard/d.xml', 1).match(/text="Wait"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/); if (m) { say('closed a system dialog'); sh(`shell input tap ${(+m[1] + +m[3]) >> 1} ${(+m[2] + +m[4]) >> 1}`); } };
const until = async (f, n = 30) => { for (let i = 0; i < n; i++) { if (gone) throw Error('page lost'); const v = await Promise.resolve().then(f).catch(() => 0); if (v) return v; await wait(1); } return null; };
const page = async () => {
  const pid = await until(() => sh(`shell pidof ${P}`, 1)); await until(() => { sh(`forward tcp:9222 localabstract:webview_devtools_remote_${pid}`); return 1; });
  const t = await until(async () => (await (await fetch('http://127.0.0.1:9222/json')).json()).find(x => x.type === 'page')); if (!t) throw Error('no page');
  const w = new WebSocket(t.webSocketDebuggerUrl), W = new Map(); let id = 0; await new Promise((r, j) => { w.onopen = r; w.onerror = j; }); w.onmessage = m => { const o = JSON.parse(m.data); W.get(o.id)?.(o); }; let mine = false; w.onclose = () => { if (!mine) { gone = true; say('LOST page closed by itself'); say(sh(`logcat -d -v time | grep -E "Force stop|Killing .*(webview|${P})|am_kill|lowmemory|has died|installPackage|PACKAGE_REPLACED" | tail -12`, 1).slice(0, 2500)); } for (const f of W.values()) f({}); W.clear(); }; 
  const send = (method, params = {}) => new Promise((r, no) => { if (w.readyState > 1) return no(Error('page lost')); W.set(++id, r); w.send(JSON.stringify({ id, method, params })); }); return { send, js: async e => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true, userGesture: true })).result?.result?.value, close: () => { mine = true; w.close(); } };
};
const notes = () => sh('shell dumpsys notification --noredact', 1);
const main = async () => {
  await until(() => +sh('shell dumpsys connectivity | grep -c VALIDATED', 1) > 0, 40); sh('shell settings put global hide_error_dialogs 1', 1); await wait(api === 34 ? 25 : 15); sh('install -r shikoku-trip.apk'); ok('install', sh(`shell pm list packages ${P}`)); if (api >= 33) sh(`shell pm grant ${P} android.permission.POST_NOTIFICATIONS`);
  sh('logcat -c', 1); start(); let p = await page(); const ready = await until(() => p.js("!!document.getElementById('pw') && !!window.Droid"), 60); ok('site opens', ready); await wait(5); shot('gate');
  ok('bridge refuses without key', await p.js("TripApp.state('x')") === '{}' && await p.js("TripApp.schedule('x','[]')") === false);
  await p.send('Page.enable'); await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "addEventListener('DOMContentLoaded',()=>{const h=Droid.hello;Droid.hello=t=>{window.__t=t;h(t)}})" }); await p.send('Page.reload'); await wait(6);
  const tok = await until(() => p.js('window.__t')); ok('key handed to page', tok); say('state', await p.js('TripApp.state(__t)'));
  const st = JSON.parse(await p.js('TripApp.state(__t)') || '{}'); ok('notifications on', st.on); ok('exact alarms', st.exact);
  await p.js('TripApp.test(__t)'); await wait(2); ok('test notification', /알림이 잘 옵니다/.test(notes()));
  clear(); await wait(2); ok('clipboard', await until(() => p.js("(async()=>{await navigator.clipboard.writeText('가나다');return await navigator.clipboard.readText()})()").then(v => v === '가나다'), 6));
  const t0 = Date.now() + (Date.parse(sh('shell date -u +%Y-%m-%dT%H:%M:%SZ')) - Date.now()), mk = (s, title, go) => ({ at: t0 + s * 1000, kind: 'meal', title, text: '첫 줄\n다른 후보: 둘째 줄', go });
  ok('schedule', await p.js(`TripApp.schedule(__t, ${JSON.stringify(JSON.stringify([mk(45, 'ALARM-ONE', '#day-3'), mk(75, 'ALARM-TWO', '#book'), mk(9e5, 'ALARM-FAR', '#plan')]))})`)); ok('alarm is set', sh('shell dumpsys alarm').includes('trip.FIRE'));
  p.close(); sh('shell input keyevent HOME'); await wait(1); sh('root', 1); await wait(2); sh('wait-for-device', 1); sh(`shell kill -9 $(adb shell pidof ${P})`, 1); await wait(2); say('process after kill:', sh(`shell pidof ${P}`, 1) || 'none'); sh('shell dumpsys deviceidle force-idle', 1);
  const seen = await until(() => /ALARM-ONE/.test(notes()), 70); ok('first alarm while closed and dozing', seen); ok('second not early', !/ALARM-TWO/.test(notes())); const two = await until(() => /ALARM-TWO/.test(notes()), 60); ok('second alarm', two); ok('far alarm waits', !/title=.*ALARM-FAR/.test(notes())); sh('shell dumpsys deviceidle unforce', 1);
  sh('shell input keyevent WAKEUP'); sh('shell wm dismiss-keyguard', 1); sh('shell cmd statusbar expand-notifications'); await wait(3); shot('shade'); let hit = '';
  /* 묶여 있으면 첫 번은 펼쳐지기만 한다 */
  for (let i = 0; i < 3 && hit !== '#book'; i++) {
    sh('shell uiautomator dump /sdcard/u.xml', 1); const m = sh('shell cat /sdcard/u.xml', 1).match(/text="ALARM-TWO[^"]*"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/); if (!m) { say('not in shade', i); break; }
    sh(`shell input tap ${(+m[1] + +m[3]) >> 1} ${(+m[2] + +m[4]) >> 1}`); await wait(7); if (!sh('shell dumpsys activity activities | grep -i ResumedActivity', 1).includes(P)) continue; p = await page(); hit = await until(async () => (await p.js('location.hash')) === '#book' && '#book', 15) || 'wrong ' + await p.js('location.href'); p.close();
  }
  shot('tapped'); ok('tap opens that page', hit === '#book', hit);
  sh('shell cmd statusbar collapse', 1); sh(`shell am force-stop ${P}`); sh('shell svc wifi disable'); sh('shell svc data disable'); await wait(4); start(); p = await page(); ok('opens offline', await until(() => p.js("!!document.getElementById('pw') && !!window.Droid && !!window.L"), 60)); await wait(3); shot('offline'); p.close(); sh('shell svc wifi enable'); sh('shell svc data enable');
  const crash = sh('logcat -d -b crash', 1); ok('no crash', !crash.includes(P), crash.slice(0, 1500)); say(bad ? bad + ' failed' : 'all passed'); done = true; process.exit(bad ? 1 : 0);
};
main().catch(e => { if (!gone) throw e; say('--- again from the start'); gone = false; bad = 0; return main(); }).catch(e => { say('ERROR', e.stack); try { shot('error'); say(sh('logcat -d -b crash', 1).slice(0, 2000)); } catch { } process.exit(1); });
