const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 5001;
const CASES_FILE = path.join(__dirname, 'cases.json');
const EXPORT_PERIOD = 10;
const REMOTE_URL = 'http://91.197.0.41/api/ingest';
const FLUSH_INTERVAL_MS = 30 * 60 * 1000;

let voteBuffer = [];
let flushing = false;

function flushBuffer() {
  if (flushing || voteBuffer.length === 0) return;
  flushing = true;
  const batch = voteBuffer;
  voteBuffer = [];
  console.log('[flush] sending ' + batch.length + ' votes to ' + REMOTE_URL);

  const url = new URL(REMOTE_URL);
  const payload = JSON.stringify(batch);
  const options = {
    hostname: url.hostname,
    port: url.port || 80,
    path: url.pathname,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
  };

  const req = http.request(options, (res) => {
    let body = '';
    res.on('data', chunk => { body += chunk; });
    res.on('end', () => {
      if (res.statusCode === 200) {
        console.log('[flush] success, ' + batch.length + ' votes delivered');
      } else {
        console.error('[flush] remote returned ' + res.statusCode + ', requeuing ' + batch.length + ' votes');
        voteBuffer = batch.concat(voteBuffer);
      }
      flushing = false;
    });
  });

  req.on('error', (e) => {
    console.error('[flush] network error: ' + e.message + ', requeuing ' + batch.length + ' votes');
    voteBuffer = batch.concat(voteBuffer);
    flushing = false;
  });

  req.setTimeout(15000, () => {
    req.destroy();
  });

  req.write(payload);
  req.end();
}

function loadCases() {
  return JSON.parse(fs.readFileSync(CASES_FILE, 'utf8'));
}

function getClientIP(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.socket.remoteAddress;
}

const HTML = `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Голосовалка</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }

  body {
    background: #f5f0e8;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 100vh;
    color: #3a3a3a;
  }

  .card {
    background: #fff;
    border-radius: 16px;
    padding: 36px 40px;
    max-width: 520px;
    width: 90%;
    box-shadow: 0 4px 24px rgba(0,0,0,0.06);
  }

  h2 {
    font-size: 22px;
    margin-bottom: 24px;
    font-weight: 600;
  }

  .role-buttons {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .role-buttons button, .submit-btn {
    padding: 14px 20px;
    border: 2px solid #d4cfc5;
    border-radius: 10px;
    background: #faf8f4;
    font-size: 16px;
    cursor: pointer;
    transition: all 0.2s;
    color: #3a3a3a;
    font-weight: 500;
  }

  .role-buttons button:hover, .submit-btn:hover {
    border-color: #b8a97a;
    background: #f0ece2;
  }

  .role-buttons button.selected {
    border-color: #b8a97a;
    background: #ebe5d5;
  }

  .data-block {
    background: #faf8f4;
    border-radius: 10px;
    padding: 20px;
    margin-bottom: 28px;
  }

  .data-row {
    display: flex;
    justify-content: space-between;
    padding: 6px 0;
    font-size: 15px;
    border-bottom: 1px solid #ece8de;
  }

  .data-row:last-child { border-bottom: none; }

  .data-label { color: #777; }
  .data-value { font-weight: 600; }

  .explanation-row {
    border-top: 1px solid #ece8de;
    padding-top: 10px;
    margin-top: 4px;
  }

  .explanation-row .data-label {
    display: block;
    margin-bottom: 8px;
  }

  .explanation-text {
    display: block;
    text-align: center;
    font-style: italic;
    color: #555;
    font-size: 15px;
    line-height: 1.5;
  }

  .slider-section {
    margin-bottom: 28px;
  }

  .slider-container {
    position: relative;
    padding: 12px 0;
  }

  input[type="range"] {
    -webkit-appearance: none;
    appearance: none;
    width: 100%;
    height: 6px;
    background: linear-gradient(to right, #c8d6b9, #f0d87a, #e8a44a, #d45d5d);
    border-radius: 3px;
    outline: none;
  }

  input[type="range"]::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: #fff;
    border: 3px solid #b8a97a;
    cursor: pointer;
    box-shadow: 0 2px 6px rgba(0,0,0,0.15);
  }

  input[type="range"]::-moz-range-thumb {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: #fff;
    border: 3px solid #b8a97a;
    cursor: pointer;
    box-shadow: 0 2px 6px rgba(0,0,0,0.15);
  }

  .slider-ticks {
    position: relative;
    height: 32px;
    margin-top: 4px;
  }

  .tick {
    position: absolute;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    font-size: 11px;
    color: #999;
    white-space: nowrap;
  }

  .tick-mark {
    width: 2px;
    height: 8px;
    background: #ccc;
    margin-bottom: 4px;
  }

  .slider-value-display {
    text-align: center;
    font-size: 28px;
    font-weight: 700;
    color: #b8a97a;
    margin: 12px 0 4px;
  }

  .submit-btn {
    width: 100%;
    background: #ebe5d5;
    font-size: 17px;
  }

  .submit-btn:active { transform: scale(0.98); }

  .hidden { display: none !important; }

  .success-msg {
    text-align: center;
    padding: 40px 0;
    font-size: 20px;
    color: #6a8a5a;
    font-weight: 600;
  }

  .fade-in {
    animation: fadeIn 0.4s ease;
  }

  #counter {
    position: fixed;
    top: 28px;
    right: 36px;
    font-size: 64px;
    font-weight: 700;
    color: #d6cdb6;
  }

  #global-counter {
    position: fixed;
    bottom: 28px;
    right: 36px;
    font-size: 64px;
    font-weight: 700;
    color: #d6cdb6;
  }

  @keyframes fadeIn {
    from { opacity: 0; transform: translateY(12px); }
    to { opacity: 1; transform: translateY(0); }
  }
</style>
</head>
<body>

<div id="counter">0</div>
<div id="global-counter">67/1000</div>
<div class="card" id="app">
  <div id="screen-role">
    <h2>Представьтесь</h2>
    <div class="role-buttons">
      <button onclick="selectRole('dk', this)">Я из ДК</button>
      <button onclick="selectRole('bss', this)">Я из БСС</button>
    </div>
  </div>

  <div id="screen-vote" class="hidden fade-in">
    <h2>Оцените ситуацию</h2>

    <div class="data-block">
      <div class="data-row">
        <span class="data-label">Сумма задолженности:</span>
        <span class="data-value" id="val-S"></span>
      </div>
      <div class="data-row">
        <span class="data-label">Срок неуплаты:</span>
        <span class="data-value" id="val-T"></span>
      </div>
      <div class="data-row">
        <span class="data-label">Задолженность погашена:</span>
        <span class="data-value" id="val-k"></span>
      </div>
      <div class="explanation-row">
        <span class="data-label">Объяснительная</span>
        <span class="explanation-text" id="val-explanation"></span>
      </div>
    </div>

    <div class="slider-section">
      <div class="slider-value-display" id="slider-display">1.50</div>
      <div class="slider-container">
        <input type="range" id="slider" min="0" max="3" step="0.01" value="1.5" oninput="updateSlider()">
      </div>
      <div class="slider-ticks">
        <div class="tick" style="left:0%"><div class="tick-mark"></div><span>Без взыскания</span></div>
        <div class="tick" style="left:33.33%"><div class="tick-mark"></div><span>Замечание</span></div>
        <div class="tick" style="left:66.67%"><div class="tick-mark"></div><span>Выговор</span></div>
        <div class="tick" style="left:100%"><div class="tick-mark"></div><span>Отчисление</span></div>
      </div>
    </div>

    <button class="submit-btn" onclick="submitVote()">Отправить</button>
  </div>

  <div id="screen-success" class="hidden fade-in">
    <div class="success-msg">Ответ сохранён</div>
  </div>
</div>

<script>
  let selectedRole = null;
  let currentData = {};
  let currentCaseId = null;
  let voteCount = 0;
  let predefinedCases = [];
  let caseStartTime = 0;
  let votePriority = 0;

  function prior() { votePriority = 1; console.log('priority set to 1'); }

  function updateGlobalCounter() {
    fetch('/api/count').then(r => r.json()).then(d => {
      document.getElementById('global-counter').textContent = (67 + d.count) + '/750';
    }).catch(() => {});
  }

  function selectRole(role, btn) {
    selectedRole = role;
    document.querySelectorAll('.role-buttons button').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
    fetch('/api/cases').then(r => r.json()).then(cases => {
      predefinedCases = cases;
    }).catch(() => {}).finally(() => {
      updateGlobalCounter();
      setTimeout(() => {
        generateVote();
        document.getElementById('screen-role').classList.add('hidden');
        const sv = document.getElementById('screen-vote');
        sv.classList.remove('hidden');
        sv.classList.remove('fade-in');
        void sv.offsetWidth;
        sv.classList.add('fade-in');
      }, 200);
    });
  }

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function boxMuller() {
    const u1 = Math.random();
    const u2 = Math.random();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  function lognormalRand(min, max, mu, sigma) {
    let val;
    do { val = Math.exp(mu + sigma * boxMuller()); } while (val < min || val > max);
    return Math.round(val);
  }

  function generateS() {
    if (Math.random() < 0.85) {
      return lognormalRand(300, 25000, 8.0, 1.1);
    }
    return randInt(100, 50000);
  }

  function weightedChoice(options) {
    const r = Math.random();
    let cum = 0;
    for (const [val, prob] of options) {
      cum += prob;
      if (r < cum) return val;
    }
    return options[options.length - 1][0];
  }

  function buildExplanation(f, abroad) {
    let text = 'Извините.';
    if (f === 1) text += ' У меня финансовые трудности.';
    else if (f === 2) text += ' Я столкнулся с потерей кормильца.';
    else if (f === 3) text += ' Я столкнулся с потерей кормильца. Сам не могу работать из-за проблем со здоровьем.';
    if (abroad === 1) text += ' Последние пару месяцев я в другой стране, перевод не проходит.';
    return text;
  }

  function generateVote() {
    if (predefinedCases.length > 0 && Math.random() < 0.4) {
      const picked = predefinedCases[Math.floor(Math.random() * predefinedCases.length)];
      currentCaseId = picked.id;
      currentData = { S: picked.S, T: picked.T, k: picked.k, f: picked.f, abroad: picked.abroad };
    } else {
      currentCaseId = null;
      currentData = {
        S: generateS(),
        T: randInt(1, 6),
        k: Math.random() < 0.5,
        f: weightedChoice([[0, 0.40], [1, 0.30], [2, 0.15], [3, 0.15]]),
        abroad: weightedChoice([[0, 0.80], [1, 0.20]])
      };
    }

    document.getElementById('val-S').textContent = currentData.S.toLocaleString('ru-RU') + ' руб.';
    document.getElementById('val-T').textContent = currentData.T + ' мес.';
    document.getElementById('val-k').textContent = currentData.k ? 'Погашена' : 'Не погашена';
    document.getElementById('val-explanation').textContent = buildExplanation(currentData.f, currentData.abroad);

    document.getElementById('slider').value = 1.5;
    updateSlider();
    caseStartTime = Date.now();
  }

  function updateSlider() {
    const val = parseFloat(document.getElementById('slider').value).toFixed(2);
    document.getElementById('slider-display').textContent = val;
  }

  async function submitVote() {
    const payload = {
      role: selectedRole,
      caseId: currentCaseId,
      priority: votePriority,
      S: currentData.S,
      T: currentData.T,
      k: currentData.k,
      f: currentData.f,
      abroad: currentData.abroad,
      sliderValue: parseFloat(document.getElementById('slider').value),
      timeSpent: Math.round((Date.now() - caseStartTime) / 1000)
    };

    try {
      await fetch('/api/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } catch (e) {
      console.error('Ошибка отправки:', e);
    }

    voteCount++;
    document.getElementById('counter').textContent = voteCount;
    updateGlobalCounter();

    document.getElementById('screen-vote').classList.add('hidden');
    const ss = document.getElementById('screen-success');
    ss.classList.remove('hidden');
    ss.classList.remove('fade-in');
    void ss.offsetWidth;
    ss.classList.add('fade-in');

    setTimeout(() => {
      ss.classList.add('hidden');
      generateVote();
      const sv = document.getElementById('screen-vote');
      sv.classList.remove('hidden');
      sv.classList.remove('fade-in');
      void sv.offsetWidth;
      sv.classList.add('fade-in');
    }, 1050);
  }
</script>
</body>
</html>`;

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    console.log('[visit] ip=' + getClientIP(req) + ' ts=' + new Date().toISOString());
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(HTML);
    return;
  }

  if (req.method === 'GET' && req.url === '/api/cases') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(loadCases()));
    return;
  }

  if (req.method === 'GET' && req.url === '/api/count') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ count: voteBuffer.length }));
    return;
  }

  if (req.method === 'POST' && req.url === '/api/vote') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const vote = JSON.parse(body);
        voteBuffer.push({
          ip: getClientIP(req),
          role: vote.role,
          caseId: vote.caseId || null,
          priority: vote.priority || 0,
          S: vote.S,
          T: vote.T,
          k: vote.k,
          f: vote.f,
          abroad: vote.abroad,
          sliderValue: vote.sliderValue,
          timeSpent: vote.timeSpent,
          timestamp: new Date().toISOString()
        });
        console.log('[vote] ip=' + getClientIP(req) + ' role=' + vote.role + ' slider=' + vote.sliderValue + ' buffer=' + voteBuffer.length);
        if (voteBuffer.length >= EXPORT_PERIOD) flushBuffer();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

setInterval(flushBuffer, FLUSH_INTERVAL_MS);
server.listen(PORT, () => {
  console.log('Сервер запущен: http://localhost:' + PORT);
});
