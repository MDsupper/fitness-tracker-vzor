import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const PORT = Number(process.env.PORT || 4173);
const HOST = '127.0.0.1';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.ico': 'image/x-icon'
};

function loadReportEngine() {
  const code = fs.readFileSync(path.join(repoRoot, 'apps-script', 'Report.gs'), 'utf8');
  const ctx = vm.createContext({
    console,
    Math,
    Date,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    JSON,
    Error,
    parseInt,
    parseFloat,
    isFinite,
    isNaN
  });
  vm.runInContext(code, ctx, { filename: 'apps-script/Report.gs' });
  return ctx;
}

const reportEngine = loadReportEngine();

function shiftDateKey(dateKey, delta) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

function getTodayKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bratislava',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

const DAYS_SK = ['', 'Pondelok', 'Utorok', 'Streda', 'Štvrtok', 'Piatok', 'Sobota', 'Nedeľa'];
const DAYS_SHORT_SK = ['', 'Po', 'Ut', 'St', 'Št', 'Pi', 'So', 'Ne'];

function makeDayMeta(dateKey, todayKey, overrides = {}) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay() || 7;
  const sleepMin = overrides.sleepDurationMin !== undefined ? overrides.sleepDurationMin : null;
  const sleepStr = sleepMin !== null
    ? `${Math.floor(sleepMin / 60)}:${String(sleepMin % 60).padStart(2, '0')}`
    : null;
  return {
    key: dateKey,
    label: `${DAYS_SK[wd]}, ${d}. ${m}. ${y}`,
    shortDate: `${d}. ${m}.`,
    dayNum: d,
    dayShort: DAYS_SHORT_SK[wd],
    isToday: dateKey === todayKey,
    isYesterday: dateKey === shiftDateKey(todayKey, -1),
    row: 2,
    exists: true,
    steps: 0,
    weight: null,
    sleepDuration: sleepStr,
    sleepDurationMin: sleepMin,
    sleepQuality: null,
    restingHr: null,
    training: false,
    activity: null,
    workoutLabel: null,
    kcal: null,
    proteinG: null,
    navelCm: null,
    highSaltCarbs: false,
    alcohol: false,
    menstruation: false,
    ...overrides
  };
}

function buildSeedDays(todayKey, count = 30) {
  const days = {};
  for (let i = count - 1; i >= 0; i--) {
    const k = shiftDateKey(todayKey, -i);
    const idx = count - 1 - i;
    const isStrength = idx % 3 === 0;
    const isJump = idx === count - 10 || idx === count - 4;
    days[k] = makeDayMeta(k, todayKey, {
      steps: i === 0 ? 6420 : 8200 + (idx % 5) * 950,
      weight: Number((81.2 - idx * 0.05 + (isJump ? 0.7 : 0)).toFixed(1)),
      sleepDurationMin: i === 0 ? 450 : (isJump ? 360 : 445 + (idx % 4) * 15),
      sleepQuality: i === 0 ? 4 : (isJump ? 2 : 4),
      restingHr: 56 + (idx % 4),
      training: isStrength,
      activity: isStrength ? 'Silový trening' : (idx % 5 === 0 ? 'Kardio' : 'Relax'),
      workoutLabel: isStrength ? `Full Body ${['A', 'B', 'C'][idx % 3]}` : null,
      kcal: 2050 + (idx % 5) * 90,
      proteinG: 145 + (idx % 4) * 8,
      navelCm: i === 2 || i === 9 || i === 16 || i === 23 ? Number((86.8 - (23 - i) * 0.05).toFixed(1)) : null,
      highSaltCarbs: idx === count - 10,
      alcohol: idx === count - 4,
      menstruation: false
    });
  }
  return days;
}

const todayKey = getTodayKey();
const mockState = {
  clientLabel: 'Ukážka Klient',
  timezone: 'Europe/Bratislava',
  goalSteps: 10000,
  maxSteps: 100000,
  goalKcal: 2200,
  goalProteinG: 150,
  enabledModules: [
    'steps',
    'weight',
    'sleep',
    'training',
    'kcal',
    'retention_flags',
    'navel_cm'
  ],
  days: buildSeedDays(todayKey, 30),
  opIds: new Set()
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function buildMockReport(days) {
  const allRows = [];
  for (let i = days + 5; i >= 0; i--) {
    const k = shiftDateKey(todayKey, -i);
    allRows.push(mockState.days[k] || makeDayMeta(k, todayKey, { exists: false }));
  }
  const rollingAll = reportEngine.computeRollingWeightAvg(allRows, 7);
  const offset = allRows.length - days;
  const rows = allRows.slice(offset);
  const rollingAvg = rollingAll.slice(offset);
  const jumps = reportEngine.detectRetentionJumps(rows, 0.4);
  const tdee = reportEngine.estimateTdee(rows);
  const weeklyTable = reportEngine.buildWeeklyTable(rows);

  const weights = rows.map((r) => r.weight).filter((v) => typeof v === 'number');
  const steps = rows.map((r) => r.steps).filter((v) => typeof v === 'number' && v > 0);
  const navels = rows.map((r) => r.navelCm).filter((v) => typeof v === 'number');
  const summary = {
    clientLabel: mockState.clientLabel,
    avgWeightKg: weights.length ? Number((weights.reduce((a, b) => a + b, 0) / weights.length).toFixed(2)) : null,
    weightChangeKg: tdee.weightChangeKg,
    first7AvgWeightKg: tdee.first7AvgWeightKg,
    last7AvgWeightKg: tdee.last7AvgWeightKg,
    avgKcal: tdee.avgKcal,
    avgSteps: steps.length ? Math.round(steps.reduce((a, b) => a + b, 0) / steps.length) : null,
    estimatedTdeeKcal: tdee.estimatedTdeeKcal,
    tdeeConfidence: tdee.tdeeConfidence,
    loggedWeightDays: tdee.loggedWeightDays,
    loggedKcalDays: tdee.loggedKcalDays,
    retentionJumpCount: jumps.length,
    latestNavelCm: navels.length ? navels[navels.length - 1] : null,
    navelChangeCm: navels.length >= 2 ? Number((navels[navels.length - 1] - navels[0]).toFixed(1)) : 0
  };

  const fromDate = rows[0].key;
  const toDate = rows[rows.length - 1].key;
  const generatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const html = reportEngine.buildReportHtml({
    clientLabel: mockState.clientLabel,
    periodDays: days,
    fromDate,
    toDate,
    generatedAt,
    goalSteps: mockState.goalSteps,
    goalKcal: mockState.goalKcal,
    rows,
    rollingAvg,
    jumps,
    tdee,
    weeklyTable,
    summary
  });

  return {
    periodDays: days,
    fromDate,
    toDate,
    generatedAt,
    filename: `kroky-den-report-${days}d-${toDate}.html`,
    summary,
    html,
    driveFileUrl: null,
    emailSent: false
  };
}

function handleMockApi(payload, res) {
  const action = payload && typeof payload.action === 'string' ? payload.action : '';

  if (action === 'get') {
    const recentKeys = [];
    const days7 = {};
    for (let i = -6; i <= 0; i++) {
      const k = shiftDateKey(todayKey, i);
      recentKeys.push(k);
      days7[k] = mockState.days[k] || makeDayMeta(k, todayKey, { exists: false });
    }
    return sendJson(res, 200, {
      ok: true,
      data: {
        version: '9.0.0',
        clientLabel: mockState.clientLabel,
        timezone: mockState.timezone,
        goal: mockState.goalSteps,
        maxSteps: mockState.maxSteps,
        goals: {
          steps: mockState.goalSteps,
          kcal: mockState.goalKcal,
          proteinG: mockState.goalProteinG
        },
        enabledModules: mockState.enabledModules,
        todayKey,
        yesterdayKey: shiftDateKey(todayKey, -1),
        recentKeys,
        days: days7,
        defaults: {
          weight: mockState.days[todayKey]?.weight ?? 79.8,
          sleepDuration: '7:30',
          sleepDurationMin: 450,
          sleepQuality: 4,
          restingHr: 57,
          kcal: 2150,
          proteinG: 150,
          navelCm: 85.8,
          navelLastDate: shiftDateKey(todayKey, -2)
        }
      }
    });
  }

  if (action === 'add' || action === 'set' || action === 'setDay') {
    const dateKey = payload.dateKey || todayKey;
    const opId = payload.opId || null;
    if (opId && mockState.opIds.has(opId)) {
      return sendJson(res, 200, {
        ok: true,
        data: { day: mockState.days[dateKey] || makeDayMeta(dateKey, todayKey), deduplicated: true }
      });
    }
    const curr = { ...(mockState.days[dateKey] || makeDayMeta(dateKey, todayKey)) };
    if (action === 'add') {
      curr.steps = Math.max(0, Math.min(mockState.maxSteps, curr.steps + Number(payload.delta || 0)));
    } else if (action === 'set') {
      curr.steps = Math.max(0, Math.min(mockState.maxSteps, Number(payload.steps || 0)));
    } else if (action === 'setDay' && payload.day && typeof payload.day === 'object') {
      Object.assign(curr, payload.day);
      if (typeof curr.sleepDurationMin === 'number') {
        const m = Math.round(curr.sleepDurationMin);
        curr.sleepDuration = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
      }
    }
    mockState.days[dateKey] = curr;
    if (opId) mockState.opIds.add(opId);
    return sendJson(res, 200, { ok: true, data: { day: curr, deduplicated: false } });
  }

  if (action === 'report') {
    const days = payload.days;
    if (days !== 14 && days !== 30) {
      return sendJson(res, 200, {
        ok: false,
        code: 'INVALID_RANGE',
        error: 'Povolený rozsah reportu je iba 14 alebo 30 dní.'
      });
    }
    return sendJson(res, 200, {
      ok: true,
      data: buildMockReport(days)
    });
  }

  return sendJson(res, 200, { ok: false, code: 'UNKNOWN_ACTION', error: 'Neznáma akcia.' });
}

export function createMockServer() {
  return http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);

    if (req.method === 'POST' && reqUrl.pathname === '/mock-api') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
        if (body.length > 32768) req.destroy();
      });
      req.on('end', () => {
        try {
          const payload = body ? JSON.parse(body) : {};
          handleMockApi(payload, res);
        } catch (_) {
          sendJson(res, 400, { ok: false, code: 'BAD_JSON', error: 'Neplatný JSON.' });
        }
      });
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/mock-report-preview') {
      const requested = Number(reqUrl.searchParams.get('days') || '14');
      const days = requested === 30 ? 30 : 14;
      const report = buildMockReport(days);
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store'
      });
      res.end(report.html);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      res.end('Method Not Allowed');
      return;
    }

    let relPath = decodeURIComponent(reqUrl.pathname === '/' ? '/index.html' : reqUrl.pathname);
    const fullPath = path.resolve(repoRoot, '.' + relPath);
    if (!fullPath.startsWith(repoRoot + path.sep) && fullPath !== repoRoot) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.stat(fullPath, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      if (reqUrl.pathname === '/app.js' && process.env.QA_PROXY_MOCK === '1') {
        fs.readFile(fullPath, 'utf8', (readErr, src) => {
          if (readErr) {
            res.writeHead(500);
            res.end('Internal Server Error');
            return;
          }
          const patched = src
            .replace('fetch(cfg.apiUrl, {', "fetch('/mock-api', {")
            .replace("'serviceWorker' in navigator", 'false');
          res.writeHead(200, {
            'Content-Type': MIME_TYPES[ext] || 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-store'
          });
          if (req.method === 'HEAD') {
            res.end();
            return;
          }
          res.end(patched);
        });
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache'
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(fullPath).pipe(res);
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createMockServer();
  server.listen(PORT, HOST, () => {
    console.log(`Mock server listening on http://${HOST}:${PORT} (API: http://${HOST}:${PORT}/mock-api)`);
  });
}
