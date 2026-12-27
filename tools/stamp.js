/* 화면 파일을 고친 뒤 실행한다. index.html의 버전을 바꿔 휴대폰에 남은 옛 파일이 열리지 않게 한다. */
const fs = require('fs'), p = require('path').join(__dirname, '..') + '/', h = require('crypto').createHash('sha256');
const F = ['style.css', 'engine.js', 'resolve.js', 'store.js', 'app.js', 'globe.js', 'look.js', 'weather.js', 'eat.js', 'map.js', 'chat.js', 'droid.js', 'pages.js', 'book.js']; F.forEach(f => h.update(fs.readFileSync(p + f)));
const v = h.digest('hex').slice(0, 10); let s = fs.readFileSync(p + 'index.html', 'utf8');
F.forEach(f => { s = s.replace(new RegExp(`"${f.replace('.', '\\.')}(\\?v=\\w+)?"`), `"${f}?v=${v}"`); }); fs.writeFileSync(p + 'index.html', s); console.log(v);
