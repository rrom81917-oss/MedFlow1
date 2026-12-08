// Raspberry Pi 5 bridge script (Python). "Copy Pi 5 Python Bridge Script" button copies exactly this.
export const PI_SCRIPT = String.raw`#!/usr/bin/env python3
# MedFlow ICU bridge - Raspberry Pi 5
# Install:  pip install pyserial requests
# Run:      SUPABASE_URL=... SUPABASE_ANON_KEY=... DEVICE_KEY=... HOSPITAL_ID=... BED_ID=... python3 icu_bridge.py
# MODE=mllp   -> monitor/ventilator HL7 MLLP TCP ma Pi par moklse (Pi = server, port MLLP_PORT)
# MODE=serial -> RS-232/USB serial par MLLP-framed HL7
import os, json, socket, sqlite3, threading, time
from datetime import datetime, timezone
import requests

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SUPABASE_ANON_KEY = os.environ["SUPABASE_ANON_KEY"]   # public anon key (same as the web app)
DEVICE_KEY   = os.environ["DEVICE_KEY"]               # per-hospital device key from icu_devices. NEVER the service_role key.
HOSPITAL_ID  = os.environ["HOSPITAL_ID"]
BED_ID       = os.environ["BED_ID"]
MODE         = os.environ.get("MODE", "mllp")
MLLP_PORT    = int(os.environ.get("MLLP_PORT", "2575"))
SERIAL_PORT  = os.environ.get("SERIAL_PORT", "/dev/ttyUSB0")
BAUD         = int(os.environ.get("BAUD", "9600"))
INTERVAL     = int(os.environ.get("INTERVAL", "30"))   # seconds (5-10 pan chale, data vadhu thase)
DB_PATH      = os.environ.get("QUEUE_DB", os.path.join(os.path.dirname(os.path.abspath(__file__)), "icu_queue.db"))

VT, FS, CR = b"\x0b", b"\x1c", b"\x0d"
STATE, LOCK = {}, threading.Lock()

# OBX-3 na text ma aa words male to te field ma jay. Tamara monitor na OBX codes pramane badlo.
KEYMAP = [
    ("heart rate", "hr"), ("pulse rate", "hr"), ("hr", "hr"),
    ("oxim sat", "spo2"), ("oxygen saturation", "spo2"), ("spo2", "spo2"),
    ("resp rate", "rr"), ("respiration rate", "rr"), ("rr", "rr"),
    ("temperature", "temp"), ("temp", "temp"),
    ("systolic", "sbp"), ("sys", "sbp"), ("diastolic", "dbp"), ("dia", "dbp"),
    ("fio2", "fio2"), ("peep", "peep"),
]

def parse_hl7(msg):
    out = {}
    for seg in msg.replace("\n", "\r").split("\r"):
        f = seg.split("|")
        if f[0] != "OBX" or len(f) < 6:
            continue
        label = f[3].replace("^", " ").replace("_", " ").lower()
        label = " " + " ".join("".join(c if c.isalnum() else " " for c in label).split()) + " "
        try:
            val = float(f[5].split("^")[0])
        except ValueError:
            continue
        for key, field in KEYMAP:
            if " " + key + " " in label:
                out[field] = val
                break
    return out

def handle_message(msg):
    vals = parse_hl7(msg)
    if vals:
        with LOCK:
            STATE.update(vals)

def extract_frames(buf):
    frames = []
    while True:
        s = buf.find(VT)
        e = buf.find(FS + CR, s + 1) if s != -1 else -1
        if s == -1 or e == -1:
            if s == -1 and len(buf) > 65536:
                buf = b""
            break
        frames.append(buf[s + 1:e].decode("utf-8", "ignore"))
        buf = buf[e + 2:]
    return frames, buf

def ack_for(msg):
    ctrl = ""
    for seg in msg.replace("\n", "\r").split("\r"):
        f = seg.split("|")
        if f[0] == "MSH" and len(f) > 9:
            ctrl = f[9]
    ts = datetime.now().strftime("%Y%m%d%H%M%S")
    a = "MSH|^~\\&|MEDFLOW|BRIDGE|||" + ts + "||ACK|" + ctrl + "|P|2.3\rMSA|AA|" + ctrl + "\r"
    return VT + a.encode() + FS + CR

def mllp_client(conn):
    buf = b""
    with conn:
        while True:
            data = conn.recv(4096)
            if not data:
                return
            buf += data
            frames, buf = extract_frames(buf)
            for m in frames:
                handle_message(m)
                conn.sendall(ack_for(m))

def mllp_server():
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("0.0.0.0", MLLP_PORT))
    srv.listen(5)
    print("MLLP listening on", MLLP_PORT)
    while True:
        c, _ = srv.accept()
        threading.Thread(target=mllp_client, args=(c,), daemon=True).start()

def serial_reader():
    import serial
    ser = serial.Serial(SERIAL_PORT, BAUD, timeout=1)
    print("Serial open", SERIAL_PORT)
    buf = b""
    while True:
        buf += ser.read(ser.in_waiting or 1)
        frames, buf = extract_frames(buf)
        for m in frames:
            handle_message(m)

def db():
    c = sqlite3.connect(DB_PATH)
    c.execute("create table if not exists q (id integer primary key autoincrement, payload text)")
    return c

FIELDS = ["hr", "sbp", "dbp", "spo2", "rr", "temp", "fio2", "peep"]

def enqueue(c):
    with LOCK:
        snap = dict(STATE)
    if not snap:
        return
    row = {k: snap.get(k) for k in FIELDS}
    row.update({
        "hospital_id": HOSPITAL_ID, "bed_id": BED_ID, "source": "pi_bridge",
        "recorded_at": datetime.now(timezone.utc).isoformat(),
    })
    c.execute("insert into q (payload) values (?)", (json.dumps(row),))
    c.execute("delete from q where id not in (select id from q order by id desc limit 50000)")
    c.commit()

def flush(c):
    while True:
        rows = c.execute("select id, payload from q order by id limit 200").fetchall()
        if not rows:
            return
        try:
            r = requests.post(
                SUPABASE_URL + "/rest/v1/rpc/icu_ingest_vitals",
                headers={"apikey": SUPABASE_ANON_KEY, "Authorization": "Bearer " + SUPABASE_ANON_KEY,
                         "Content-Type": "application/json"},
                data='{"p_hospital_id":' + json.dumps(HOSPITAL_ID) + ',"p_device_key":' + json.dumps(DEVICE_KEY)
                     + ',"p_rows":[' + ",".join(p for _, p in rows) + ']}', timeout=15)
        except requests.RequestException as e:
            print("offline, queued:", e)
            return
        if r.status_code >= 300:
            print("Supabase", r.status_code, r.text[:200])
            return
        ids = ",".join(str(i) for i, _ in rows)
        c.execute("delete from q where id in (" + ids + ")")
        c.commit()

if __name__ == "__main__":
    threading.Thread(target=mllp_server if MODE == "mllp" else serial_reader, daemon=True).start()
    conn = db()
    while True:
        enqueue(conn)
        flush(conn)
        time.sleep(INTERVAL)
`;
