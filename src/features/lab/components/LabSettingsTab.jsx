// features/lab/components/LabSettingsTab.jsx
// Lab configuration: (1) analyzer cable / port integration, (2) Available Test List (saved in Supabase lab_tests).
import { useMemo, useState, useSyncExternalStore } from 'react';
import { Search, Cpu } from 'lucide-react';
import { useAuth } from '../../../providers';
import { showToast } from '../../../shared/ui';
import {
  ANALYZER_MODELS, BAUD_RATES, CONNECTION_TYPES, clearBuffer, connectSerial, disconnectSerial, getSnapshot, isSerialSupported,
  loadAnalyzerConfig, parseAnalyzerText, readOnce, saveAnalyzerConfig, subscribe,
} from '../analyzer';

const inputCls = 'w-full border rounded-lg px-3 py-2 text-sm bg-white';

function AnalyzerSection({ hospitalId }) {
  const analyzer = useSyncExternalStore(subscribe, getSnapshot);
  const [cfg, setCfg] = useState(() => loadAnalyzerConfig(hospitalId));
  const [busy, setBusy] = useState(false);
  const [sample, setSample] = useState(null); // { raw, count }

  const update = (patch) => {
    const next = { ...cfg, ...patch };
    setCfg(next);
    saveAnalyzerConfig(hospitalId, next);
  };

  const connected = analyzer.status === 'Connected';
  const serialBlocked = cfg.connection === 'serial' && !isSerialSupported();

  const connect = async () => {
    setBusy(true);
    try {
      if (cfg.connection === 'serial') {
        await connectSerial(cfg);
        showToast('Analyzer port connected.');
      } else {
        const raw = await readOnce(cfg);
        setSample({ raw, count: Object.keys(parseAnalyzerText(raw)).length });
      }
    } catch (e) {
      if (e?.name !== 'NotFoundError') showToast(e?.message || 'Could not connect.'); // NotFoundError = picker closed
    } finally {
      setBusy(false);
    }
  };

  const testRead = async () => {
    setBusy(true);
    setSample(null);
    try {
      const raw = await readOnce(cfg);
      const count = Object.keys(parseAnalyzerText(raw)).length;
      setSample({ raw, count });
      if (!raw) showToast('Port is open but nothing was received. Run a sample on the analyzer, then try again.');
    } catch (e) {
      showToast(e?.message || 'Read failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white p-4 rounded-xl border shadow-sm space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wider flex items-center gap-2">
          <Cpu size={16} /> Machine Cable / Port Integration
        </h3>
        <span
          className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${
            connected ? 'bg-green-50 border-green-300 text-green-700' : 'bg-red-50 border-red-300 text-red-700'
          }`}
        >
          {connected ? '● Connected' : '○ Disconnected'}
        </span>
      </div>
      <p className="text-xs text-gray-500">
        Direct Analyzer Result Entry: values sent by the machine can be copied into the result fields with “Fill from analyzer”.
      </p>

      <div className="grid sm:grid-cols-2 gap-3">
        <label className="text-xs font-semibold text-gray-500 space-y-1">
          Connection
          <select className={inputCls} value={cfg.connection} onChange={(e) => update({ connection: e.target.value })}>
            {CONNECTION_TYPES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-gray-500 space-y-1">
          Analyzer model mapping
          <select className={inputCls} value={cfg.model} onChange={(e) => update({ model: e.target.value })}>
            {ANALYZER_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        {cfg.connection === 'serial' ? (
          <>
            <label className="text-xs font-semibold text-gray-500 space-y-1">
              Baud rate
              <select className={inputCls} value={cfg.baudRate} onChange={(e) => update({ baudRate: Number(e.target.value) })}>
                {BAUD_RATES.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-xs font-semibold text-gray-500 space-y-1">
                Data bits
                <select className={inputCls} value={cfg.dataBits} onChange={(e) => update({ dataBits: Number(e.target.value) })}>
                  <option value={7}>7</option>
                  <option value={8}>8</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-gray-500 space-y-1">
                Parity
                <select className={inputCls} value={cfg.parity} onChange={(e) => update({ parity: e.target.value })}>
                  <option value="none">None</option>
                  <option value="even">Even</option>
                  <option value="odd">Odd</option>
                </select>
              </label>
              <label className="text-xs font-semibold text-gray-500 space-y-1">
                Stop bits
                <select className={inputCls} value={cfg.stopBits} onChange={(e) => update({ stopBits: Number(e.target.value) })}>
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                </select>
              </label>
            </div>
          </>
        ) : (
          <label className="sm:col-span-2 text-xs font-semibold text-gray-500 space-y-1">
            Bridge URL (returns the analyzer's latest message as text or JSON)
            <input className={inputCls} placeholder="http://192.168.1.50:8081/latest" value={cfg.bridgeUrl} onChange={(e) => update({ bridgeUrl: e.target.value })} />
          </label>
        )}
      </div>

      {serialBlocked && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          This browser does not support the Web Serial API. Open MedFlow in Chrome or Edge (https) to connect a USB / serial analyzer.
        </p>
      )}
      {analyzer.error && !connected && <p className="text-xs text-red-600">{analyzer.error}</p>}

      <div className="flex flex-wrap gap-2">
        {connected && cfg.connection === 'serial' ? (
          <button onClick={() => disconnectSerial()} className="px-4 py-2 rounded-lg text-sm font-semibold border border-red-300 text-red-600 bg-white">
            Disconnect
          </button>
        ) : (
          <button disabled={busy || serialBlocked} onClick={connect} className="px-4 py-2 rounded-lg text-sm font-bold bg-indigo-600 text-white disabled:opacity-40">
            {cfg.connection === 'serial' ? 'Select port & Connect' : 'Connect to bridge'}
          </button>
        )}
        <button
          disabled={busy || (cfg.connection === 'serial' && !connected)}
          onClick={testRead}
          className="px-4 py-2 rounded-lg text-sm font-bold border border-indigo-300 text-indigo-700 bg-white disabled:opacity-40"
        >
          {busy ? 'Reading…' : 'Test / Read Port'}
        </button>
        {sample && (
          <button
            onClick={() => {
              setSample(null);
              clearBuffer();
            }}
            className="px-3 py-2 rounded-lg text-xs font-semibold border bg-white text-gray-500"
          >
            Clear
          </button>
        )}
      </div>

      {sample && (
        <div className="border rounded-lg bg-gray-50 p-3 space-y-1.5">
          <p className="text-xs font-bold text-gray-600">
            {sample.raw ? `Received ${sample.raw.length} characters • ${sample.count} result code(s) recognised` : 'Nothing received'}
          </p>
          {sample.raw && <pre className="text-[11px] text-gray-600 whitespace-pre-wrap break-all max-h-40 overflow-y-auto">{sample.raw.slice(-1200)}</pre>}
          <p className="text-[11px] text-gray-400">Values are copied exactly as the machine sends them — check the units before saving a report.</p>
        </div>
      )}
    </div>
  );
}

function TestListSection({ labTests }) {
  const { catalog, loading, loadError, refresh, setAvailable, addTest } = labTests;
  const [q, setQ] = useState('');
  const [newName, setNewName] = useState('');
  const [view, setView] = useState('all'); // all | unavailable

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return catalog.filter(
      (c) => (view === 'all' || !c.available) && (!t || c.name.toLowerCase().includes(t) || c.category.toLowerCase().includes(t))
    );
  }, [catalog, q, view]);
  const offCount = catalog.filter((c) => !c.available).length;

  return (
    <div className="bg-white p-4 rounded-xl border shadow-sm space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h3 className="text-sm font-bold text-gray-700 uppercase tracking-wider">Available Test List</h3>
        <div className="flex gap-1.5">
          {[
            ['all', `All (${catalog.length})`],
            ['unavailable', `Unavailable (${offCount})`],
          ].map(([id, label]) => (
            <button
              key={id}
              onClick={() => setView(id)}
              className={`px-3 py-1 rounded-full text-xs font-semibold border ${view === id ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-600 border-gray-300'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-gray-500">Tests switched off are flagged during order triage and cannot be picked in Add Pt.</p>

      {loadError && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          Could not load the saved test list ({loadError}).{' '}
          <button onClick={refresh} className="font-bold underline">
            Retry
          </button>
        </p>
      )}

      <div className="flex items-center gap-2 border rounded-lg px-3 py-2">
        <Search size={16} className="text-gray-400 shrink-0" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tests..." className="w-full outline-none text-sm" />
      </div>

      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await addTest(newName)) setNewName('');
        }}
      >
        <input className={inputCls} placeholder="Add a new test to the list..." value={newName} onChange={(e) => setNewName(e.target.value)} />
        <button disabled={!newName.trim()} className="px-4 rounded-lg text-sm font-bold bg-indigo-600 text-white disabled:opacity-40 shrink-0">
          Add
        </button>
      </form>

      {loading && <p className="text-xs text-gray-400">Loading…</p>}
      <ul className="divide-y border rounded-lg max-h-[28rem] overflow-y-auto">
        {shown.length === 0 && <li className="p-4 text-sm text-center text-gray-400">No tests match.</li>}
        {shown.map((c) => (
          <li key={c.name} className="flex items-center justify-between gap-3 px-3 py-2">
            <div className="min-w-0">
              <p className={`text-sm font-semibold ${c.available ? 'text-gray-800' : 'text-gray-400 line-through'}`}>{c.name}</p>
              <p className="text-[10px] text-gray-400">{c.category}</p>
            </div>
            <button
              role="switch"
              aria-checked={c.available}
              aria-label={`${c.name} ${c.available ? 'available' : 'unavailable'}`}
              onClick={() => setAvailable(c.name, !c.available)}
              className="flex items-center gap-2 shrink-0"
            >
              <span className={`text-[11px] font-bold ${c.available ? 'text-green-700' : 'text-red-600'}`}>{c.available ? 'Available' : 'Unavailable'}</span>
              <span className={`w-10 h-5 rounded-full p-0.5 transition-colors ${c.available ? 'bg-green-500' : 'bg-gray-300'}`}>
                <span className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${c.available ? 'translate-x-5' : ''}`} />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LabSettingsTab({ labTests }) {
  const { currentRole } = useAuth();
  return (
    <div className="space-y-4">
      <AnalyzerSection hospitalId={currentRole?.hospitalId} />
      <TestListSection labTests={labTests} />
    </div>
  );
}
