// features/lab/analyzer.js
// Direct analyzer result entry: reads text from a lab machine (USB / RS-232 serial via the browser's Web Serial API,
// or a local bridge URL) and maps analyzer codes (HGB, WBC, PLT ...) to the result-entry fields.
// Framework-free; React reads it through subscribe() / getSnapshot() (useSyncExternalStore).
//
// Notes
//  - Web Serial needs Chrome / Edge on https (or localhost) and a click to pick the port the first time.
//  - Analyzers differ (ASTM, HL7, plain "CODE value" lines, JSON from a bridge). parseAnalyzerText handles those four
//    generically; values are copied as the machine sends them, so the technician must still check units.

export const ANALYZER_MODELS = [
  { id: 'hematology', label: 'Hematology / CBC analyzer' },
  { id: 'biochemistry', label: 'Biochemistry analyzer' },
];
export const BAUD_RATES = [2400, 4800, 9600, 19200, 38400, 57600, 115200];
export const CONNECTION_TYPES = [
  { id: 'serial', label: 'USB / Serial cable (Web Serial)' },
  { id: 'bridge', label: 'LAN / local bridge (HTTP URL)' },
];

export const DEFAULT_ANALYZER_CONFIG = {
  connection: 'serial',
  model: 'hematology',
  baudRate: 9600,
  dataBits: 8,
  parity: 'none',
  stopBits: 1,
  bridgeUrl: '',
};

const cfgKey = (hospitalId) => `medflow.labAnalyzer.${hospitalId || 'local'}`;

export const loadAnalyzerConfig = (hospitalId) => {
  try {
    return { ...DEFAULT_ANALYZER_CONFIG, ...(JSON.parse(localStorage.getItem(cfgKey(hospitalId))) || {}) };
  } catch {
    return { ...DEFAULT_ANALYZER_CONFIG };
  }
};

export const saveAnalyzerConfig = (hospitalId, cfg) => {
  try {
    localStorage.setItem(cfgKey(hospitalId), JSON.stringify(cfg));
  } catch {
    /* storage full / blocked: config just won't persist */
  }
};

// ---------- connection state (module singleton: a serial port belongs to the browser tab, not to a component) ----------
let snap = { status: 'Disconnected', mode: '', error: '', buffer: '', lastDataAt: 0 };
let port = null;
let reader = null;
let keepReading = false;
const listeners = new Set();

const emit = (patch) => {
  snap = { ...snap, ...patch };
  listeners.forEach((l) => l());
};

export const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const getSnapshot = () => snap;

export const isSerialSupported = () => typeof navigator !== 'undefined' && 'serial' in navigator;

if (isSerialSupported()) {
  navigator.serial.addEventListener('disconnect', () => {
    keepReading = false;
    port = null;
    if (snap.mode === 'serial') emit({ status: 'Disconnected', error: 'Cable unplugged' });
  });
}

const readLoop = async () => {
  const decoder = new TextDecoder();
  while (port && port.readable && keepReading) {
    reader = port.readable.getReader();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) emit({ buffer: (snap.buffer + decoder.decode(value, { stream: true })).slice(-20000), lastDataAt: Date.now() });
      }
    } catch (e) {
      emit({ error: e?.message || 'Read error' });
      break;
    } finally {
      try {
        reader.releaseLock();
      } catch {
        /* already released */
      }
    }
  }
  if (keepReading) emit({ status: 'Disconnected' });
};

const openPort = async (p, cfg) => {
  await p.open({
    baudRate: Number(cfg.baudRate) || 9600,
    dataBits: Number(cfg.dataBits) || 8,
    parity: cfg.parity || 'none',
    stopBits: Number(cfg.stopBits) || 1,
  });
  port = p;
  keepReading = true;
  emit({ status: 'Connected', mode: 'serial', error: '', buffer: '' });
  readLoop();
};

// Must be called from a click: the browser shows its port picker.
export const connectSerial = async (cfg) => {
  if (!isSerialSupported()) throw new Error('Web Serial is not supported in this browser. Use Chrome or Edge.');
  await disconnectSerial();
  const p = await navigator.serial.requestPort();
  await openPort(p, cfg);
};

// After a page refresh: reopen a port the technician already allowed (no picker needed).
export const autoReconnect = async (cfg) => {
  if (!isSerialSupported() || snap.status === 'Connected' || cfg.connection !== 'serial') return;
  try {
    const [p] = await navigator.serial.getPorts();
    if (p) await openPort(p, cfg);
  } catch {
    /* port busy or gone - the technician can reconnect from Settings */
  }
};

export const disconnectSerial = async () => {
  keepReading = false;
  try {
    await reader?.cancel();
  } catch {
    /* ignore */
  }
  try {
    await port?.close();
  } catch {
    /* ignore */
  }
  port = null;
  reader = null;
  if (snap.mode === 'serial') emit({ status: 'Disconnected' });
};

export const clearBuffer = () => emit({ buffer: '' });

// "Test / Read Port": wait for the machine to send something and settle, then return the raw text.
export const readOnce = async (cfg, { timeoutMs = 6000, settleMs = 800 } = {}) => {
  if (cfg.connection === 'bridge') {
    if (!cfg.bridgeUrl) throw new Error('Enter the bridge URL first.');
    try {
      const res = await fetch(cfg.bridgeUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Bridge answered ${res.status}`);
      const text = await res.text();
      emit({ status: 'Connected', mode: 'bridge', error: '', buffer: text, lastDataAt: Date.now() });
      return text;
    } catch (e) {
      emit({ status: 'Disconnected', mode: 'bridge', error: e?.message || 'Bridge not reachable' });
      throw e;
    }
  }
  if (snap.status !== 'Connected' || snap.mode !== 'serial') throw new Error('Connect the analyzer port first.');
  clearBuffer();
  const started = Date.now();
  return new Promise((resolve) => {
    const tick = setInterval(() => {
      const quiet = snap.buffer && Date.now() - snap.lastDataAt >= settleMs;
      if (quiet || Date.now() - started >= timeoutMs) {
        clearInterval(tick);
        resolve(snap.buffer);
      }
    }, 150);
  });
};

// ---------- parsing ----------
const normCode = (c) => String(c || '').toUpperCase().replace(/\s+/g, '');

// Text -> { HGB: '13.5', WBC: '7.2', 'NEUT%': '55' ... }. Understands ASTM (R|1|^^^WBC|7.2), HL7 (OBX|1|NM|WBC||7.2),
// JSON ({"WBC": 7.2}) and plain "WBC 7.2" / "WBC:7.2" / "WBC,7.2" lines.
export const parseAnalyzerText = (text) => {
  const out = {};
  const put = (code, val) => {
    const k = normCode(code);
    if (k) out[k] = String(val);
  };
  const src = String(text || '');
  const trimmed = src.trim();
  if (trimmed.startsWith('{')) {
    try {
      Object.entries(JSON.parse(trimmed)).forEach(([k, v]) => {
        if (typeof v === 'number' || typeof v === 'string') put(k, v);
      });
      return out;
    } catch {
      /* not JSON - fall through to line parsing */
    }
  }
  for (const raw of src.split(/\r\n|\r|\n|\x0b|\x1c/)) {
    const line = raw.replace(/[\x02-\x06\x15\x17]/g, '').trim(); // strip ASTM framing characters
    if (!line) continue;
    let m = line.match(/OBX\|\d*\|[A-Z]*\|([^|^]+)[^|]*\|[^|]*\|([-+]?\d+(?:\.\d+)?)/);
    if (m) {
      put(m[1], m[2]);
      continue;
    }
    m = line.match(/R\|\d+\|\^*([^|^]+)[^|]*\|([-+]?\d+(?:\.\d+)?)/);
    if (m) {
      put(m[1], m[2]);
      continue;
    }
    m = line.match(/^([A-Za-z][A-Za-z0-9#%\-/.+]{0,14})\s*[:=,;\t ]\s*([-+]?\d+(?:\.\d+)?)/);
    if (m) put(m[1], m[2]);
  }
  return out;
};

// Result-field name -> analyzer codes that can fill it (first one present in the message wins).
const PARAM_CODES = [
  [/hemoglobin|\bhb\b/i, ['HGB', 'HB', 'HBG']],
  [/wbc|total leuk|\btlc\b/i, ['WBC', 'TLC']],
  [/neutro/i, ['NEUT#', 'NEU#', 'NEUT', 'NEU', 'GRAN#', 'GRAN', 'NEUT%', 'NEU%']],
  [/lympho/i, ['LYM#', 'LYMPH#', 'LYM', 'LYMPH', 'LYM%', 'LYMPH%']],
  [/monocyte/i, ['MON#', 'MONO#', 'MON', 'MONO', 'MON%', 'MONO%']],
  [/eosino/i, ['EOS#', 'EO#', 'EOS', 'EOS%', 'EO%']],
  [/basoph/i, ['BAS#', 'BASO#', 'BAS', 'BASO', 'BAS%', 'BASO%']],
  [/platelet|\bplt\b/i, ['PLT']],
  [/\bmpv\b/i, ['MPV']],
  [/\brbc\b/i, ['RBC']],
  [/\bmcv\b/i, ['MCV']],
  [/\bmchc\b/i, ['MCHC']],
  [/\bmch\b/i, ['MCH']],
  [/\brdw\b/i, ['RDW', 'RDW-CV', 'RDWCV']],
  [/hematocrit|\bpcv\b/i, ['HCT', 'PCV']],
  [/\bsgot\b|\bast\b/i, ['AST', 'SGOT', 'GOT']],
  [/\bsgpt\b|\balt\b/i, ['ALT', 'SGPT', 'GPT']],
  [/bilirubin/i, ['TBIL', 'TBILI', 'BILT', 'BIL-T', 'BILIRUBIN']],
  [/urea/i, ['UREA', 'BUN']],
  [/creatinine/i, ['CREA', 'CRE', 'CREAT']],
  [/\brbs\b|glucose|sugar/i, ['GLU', 'GLUC', 'GLUCOSE']],
  [/\besr\b/i, ['ESR']],
  [/\binr\b/i, ['INR']],
  [/aptt/i, ['APTT']],
  [/^pt$/i, ['PT']],
];

export const valueForParam = (parsed, paramName) => {
  const hit = PARAM_CODES.find(([re]) => re.test(paramName));
  if (!hit) return undefined;
  const code = hit[1].find((c) => parsed[normCode(c)] !== undefined);
  return code ? parsed[normCode(code)] : undefined;
};
