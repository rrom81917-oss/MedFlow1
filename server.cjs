require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { router, abdmCallbackRouter } = require('./routes/stateBridgeRoutes.cjs');
const { startSdcSyncWorker } = require('./workers/sdcSyncWorker.cjs');
const { bridgeAuth } = require('./middleware/bridgeAuth.cjs');
const { safeFetchText } = require('./lib/safeFetch.cjs');

const app = express();
app.set('trust proxy', 1); // Vercel / reverse proxy pachhi real client IP mate
app.disable('x-powered-by');
app.use(helmet());

const isProd = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;
const origins = (process.env.CORS_ORIGINS || '')
  .split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);

if (isProd && !origins.length) console.warn('[security] CORS_ORIGINS empty: browser cross-origin requests blocked');
if (process.env.ABDM_WEBHOOK_INSECURE === 'true') console.warn('[security] ABDM_WEBHOOK_INSECURE=true: disable before audit/production');

app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true);               // server-to-server (ABDM gateway, curl)
    if (origins.includes(origin)) return cb(null, true);
    if (!isProd && !origins.length) return cb(null, true); // local dev only
    return cb(null, false);
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-facility-id', 'x-bridge-key'],
  maxAge: 600,
}));

const limiter = (limit) => rateLimit({
  windowMs: 60_000, limit, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Too many requests', code: 'RATE_LIMITED' },
});

app.use(express.json({ limit: '2mb' }));

app.get('/healthz', (_req, res) => res.json({ ok: true }));
app.use('/v1.0', limiter(120));
app.use('/', abdmCallbackRouter);

// --- Pharmacy CDSCO URL QR Parser (router ni UPAR j rakhvu) ---
const parseDrugUrlHandler = async (req, res) => {
  try {
    const { url } = req.body || {};
    if (!url || !/^https?:\/\//i.test(url)) {
      return res.status(400).json({ error: 'Valid HTTP/HTTPS URL required' });
    }

    const parsedUrl = new URL(url.trim());
    const response = await safeFetchText(parsedUrl.href, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Referer': parsedUrl.origin + '/',
      },
    });

    if (!response.ok) {
      return res.status(502).json({ error: `Website error: ${response.status}` });
    }

    const html = response.text;

    // 1) ટેબલના <td> અને <th> સેલ્સ કાઢવા (qrdetail.php માટે)
    const cells = [];
    const tdRegex = /<(?:td|th)[^>]*>([\s\S]*?)<\/(?:td|th)>/gi;
    let m;
    while ((m = tdRegex.exec(html)) !== null) {
      const txt = m[1]
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/\s+/g, ' ')
        .trim();
      if (txt) cells.push(txt);
    }

    // 2) સાદી લાઇન્સ fallback માટે
    const lines = html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, '\n')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const pool = cells.length >= 4 ? cells : lines;

    const extractAfterLabel = (labels) => {
      for (let i = 0; i < pool.length; i++) {
        const lineLower = pool[i].toLowerCase().replace(/[:\-]+$/, '').trim();
        if (labels.includes(lineLower)) {
          return pool[i + 1] || '';
        }
        for (const lbl of labels) {
          if (lineLower.startsWith(lbl + ':')) {
            const inlineVal = pool[i].slice(lbl.length + 1).trim();
            return inlineVal || pool[i + 1] || '';
          }
        }
      }
      return '';
    };

    const brandName = extractAfterLabel(['brand name', 'product name', 'medicine name']);
    const genericName = extractAfterLabel(['generic name', 'composition', 'salt composition']);
    const batchNo = extractAfterLabel(['batch no', 'batch no.', 'batch number', 'batch']);
    const rawExpiry = extractAfterLabel(['date of expiry', 'expiry date', 'exp. date', 'exp date', 'expiry']);
    const rawPrice = extractAfterLabel(['mrp', 'max retail price', 'price', 'maximum retail price']);

    // "Apr.2028" -> "2028-04-30" (HTML <input type="date"> mate YYYY-MM-DD)
    let formattedExpiry = '';
    if (rawExpiry) {
      const months = {
        jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
        jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
      };
      const match = rawExpiry.match(/([a-zA-Z]{3})[.\-\s/]*(\d{4})/i);
      if (match) {
        const mon = months[match[1].toLowerCase()];
        const yr = Number(match[2]);
        if (mon && yr) {
          const lastDay = new Date(yr, Number(mon), 0).getDate();
          formattedExpiry = `${yr}-${mon}-${String(lastDay).padStart(2, '0')}`;
        }
      }
    }

    const cleanPrice = rawPrice ? rawPrice.replace(/[^0-9.]/g, '') : '';

    const combinedName =
      brandName && genericName && brandName.toLowerCase() !== genericName.toLowerCase()
        ? `${brandName} (${genericName})`
        : brandName || genericName || '';

    return res.json({
      drugName: combinedName,
      brandName,
      genericName,
      batchNo: batchNo.replace(/\$$/, '').trim(),
      expiryDate: formattedExpiry || rawExpiry,
      price: cleanPrice,
    });
  } catch (err) {
    console.error('[pharmacy-qr]', err);
    if (err && err.code === 'BLOCKED') return res.status(400).json({ error: 'This URL is not allowed' });
    return res.status(500).json({ error: 'Failed to parse URL' });
  }
};

app.post('/api/state-bridge/parse-drug-url', limiter(60), bridgeAuth, parseDrugUrlHandler);
app.post('/api/pharmacy/parse-drug-url', limiter(60), bridgeAuth, parseDrugUrlHandler);

app.use('/api/state-bridge', limiter(600), router);

app.use((_req, res) => res.status(404).json({ error: 'Not found', code: 'NOT_FOUND' }));
app.use((err, _req, res, _next) => { // eslint-disable-line no-unused-vars
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error('[server]', err);
  res.status(status).json(status >= 500
    ? { error: 'Internal server error', code: 'INTERNAL' }
    : { error: 'Bad request', code: 'BAD_REQUEST' });
});

if (require.main === module) {
  app.listen(process.env.PORT || 4000, () => {
    console.log('MedFlow state bridge listening');
    startSdcSyncWorker();
  });
}

module.exports = app;
