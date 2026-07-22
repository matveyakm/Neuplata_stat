const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 8989;
const DATA_FILE = path.join(__dirname, 'data.json');

function ensureDataFile() {
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ votes: [] }, null, 2));
  }
}

function readData() {
  ensureDataFile();
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

function writeData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

const DOWNLOAD_PASSWORD = 'XcUb41Fjb31f';

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'POST' && req.url === '/api/ingest') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        const incoming = JSON.parse(body);
        const votes = Array.isArray(incoming) ? incoming : [incoming];
        const data = readData();

        for (const vote of votes) {
          data.votes.push({
            ip: vote.ip || null,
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
            timestamp: vote.timestamp || new Date().toISOString()
          });
        }

        writeData(data);
        console.log('[ingest] received ' + votes.length + ' votes, total: ' + data.votes.length);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, stored: votes.length }));
      } catch (e) {
        console.error('[ingest] error:', e.message);
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
      }
    });
    return;
  }

  if (req.method === 'GET' && req.url.startsWith('/download/')) {
    const token = req.url.split('/download/')[1];
    if (token !== DOWNLOAD_PASSWORD) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    const data = readData();
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename="data.json"'
    });
    res.end(JSON.stringify(data, null, 2));
    console.log('[download] data.json downloaded, ' + data.votes.length + ' votes');
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

ensureDataFile();
server.listen(PORT, () => {
  console.log('datagetter запущен: http://localhost:' + PORT);
});
