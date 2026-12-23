"""Market narxlari tarixi — SQLite (har market snapshot vaqt bilan saqlanadi)."""
from __future__ import annotations

import hashlib
import json
import sqlite3
from datetime import datetime, timezone

from erz_protocol import UNITS_VERSION, is_piece

SCHEMA = """
CREATE TABLE IF NOT EXISTS snapshots (
    id            INTEGER PRIMARY KEY,
    captured_at   TEXT    NOT NULL,   -- mahalliy vaqt, ISO-8601 (+05:00)
    captured_unix REAL    NOT NULL,
    base_id       TEXT    NOT NULL,
    base_name     TEXT,
    source        TEXT    NOT NULL CHECK (source IN ('capture', 'screenshot')),
    content_hash  TEXT,
    note          TEXT
);
CREATE INDEX IF NOT EXISTS ix_snapshots_base_time ON snapshots (base_id, captured_unix);

CREATE TABLE IF NOT EXISTS orders (
    snapshot_id INTEGER NOT NULL REFERENCES snapshots (id) ON DELETE CASCADE,
    item_id     INTEGER NOT NULL,
    item_code   TEXT    NOT NULL,
    side        TEXT    NOT NULL CHECK (side IN ('ask', 'bid')),
    rank        INTEGER NOT NULL,     -- 0 = eng yaxshi narx
    price       REAL    NOT NULL,     -- ₣ / kg (dona itemlarda ₣ / dona)
    amount_kg   REAL,                 -- kg yoki dona (erz_protocol.is_piece); skrinshotda NULL
    owner       TEXT,
    user_id     TEXT,
    order_id    TEXT,
    npc_company INTEGER
);
CREATE INDEX IF NOT EXISTS ix_orders_item ON orders (item_code, snapshot_id);

-- Har snapshot va item uchun eng yaxshi narxlar (gridda qizil = ask, yashil = bid)
CREATE VIEW IF NOT EXISTS best_prices AS
SELECT s.id            AS snapshot_id,
       s.captured_at,
       s.captured_unix,
       s.base_id,
       s.base_name,
       s.source,
       o.item_id,
       o.item_code,
       MIN(CASE WHEN o.side = 'ask' THEN o.price END)     AS best_ask,
       MAX(CASE WHEN o.side = 'bid' THEN o.price END)     AS best_bid,
       SUM(CASE WHEN o.side = 'ask' THEN o.amount_kg END) AS ask_volume_kg,
       SUM(CASE WHEN o.side = 'bid' THEN o.amount_kg END) AS bid_volume_kg
FROM snapshots s
JOIN orders o ON o.snapshot_id = s.id
GROUP BY s.id, o.item_code;

-- Baza omborlarining oxirgi holati (har baza bitta qator; tarix saqlanmaydi)
CREATE TABLE IF NOT EXISTS base_storage (
    base_id       TEXT PRIMARY KEY,
    base_name     TEXT,
    captured_unix REAL    NOT NULL,
    items_json    TEXT    NOT NULL,     -- {"ItemCode": kg yoki dona}
    complete      INTEGER NOT NULL,     -- 1 = to'liq holat ko'rilgan, 0 = faqat o'zgarishlar (patch) yig'ilgan
    pushed_unix   REAL,                 -- saytga yuborilgan holatning captured_unix'i
    push_error    TEXT
);

-- Xarita chunk'lari: har chunk'ning oxirgi holati (erz_protocol.find_map_chunks)
CREATE TABLE IF NOT EXISTS map_chunks (
    cx            INTEGER NOT NULL,
    cy            INTEGER NOT NULL,
    terrain       BLOB    NOT NULL,     -- 1024 bayt, Cell kodlari
    visible       BLOB    NOT NULL,     -- 1024 bayt: hozir turgan narsa (1 = bo'sh, 7 = qorong'i)
    captured_unix REAL    NOT NULL,
    content_hash  TEXT    NOT NULL,
    pushed_unix   REAL,                 -- saytga yuborilgan holatning captured_unix'i
    push_error    TEXT,
    PRIMARY KEY (cx, cy)
);

-- O'yinchining botlari (own = 1 — SCBotInventory/SCBotExtractionInfo kelgan, ya'ni o'zining boti)
CREATE TABLE IF NOT EXISTS bots (
    id           TEXT    PRIMARY KEY,   -- uuid
    name         TEXT,
    own          INTEGER NOT NULL DEFAULT 0,
    updated_unix REAL
);

-- Botlar yo'li: burilish nuqtalari (bot_tracks.TrackBuilder); seg = 1 — yangi bo'lak boshi
CREATE TABLE IF NOT EXISTS bot_track (
    bot_id TEXT    NOT NULL,
    unix   REAL    NOT NULL,
    x      INTEGER NOT NULL,
    y      INTEGER NOT NULL,
    seg    INTEGER NOT NULL DEFAULT 0,
    pushed INTEGER NOT NULL DEFAULT 0,  -- 1 = saytga yuborilgan, 2 = sayt rad etgan
    PRIMARY KEY (bot_id, unix)
);
CREATE INDEX IF NOT EXISTS bot_track_pending ON bot_track (pushed, unix);

-- Kichik kalit-qiymat holat (masalan uy bazasi ID'si)
CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value TEXT
);
"""


# Keyin qo'shilgan ustunlar (eski bazalar uchun ALTER bilan qo'shiladi)
_LATER_COLUMNS = {
    'pushed_at': 'TEXT',    # saytga yuborilgan vaqt (NULL = hali yuborilmagan)
    'push_error': 'TEXT',   # sayt rad etgan bo'lsa — sababi (qayta yuborilmaydi)
    # Market shu narxlar bilan oxirgi marta qachon ko'rilgani (narx o'zgarmasa yangi snapshot
    # yozilmaydi, faqat shu vaqt suriladi) va bu tasdiq saytga qaysi vaqtgacha yuborilgani
    'seen_unix': 'REAL',
    'seen_pushed_unix': 'REAL',
}


def connect(path: str) -> sqlite3.Connection:
    db = sqlite3.connect(path, timeout=15)
    db.execute('PRAGMA foreign_keys = ON')
    db.execute('PRAGMA journal_mode = WAL')
    db.executescript(SCHEMA)
    have = {r[1] for r in db.execute('PRAGMA table_info(snapshots)')}
    for col, typ in _LATER_COLUMNS.items():
        if col not in have:
            db.execute(f'ALTER TABLE snapshots ADD COLUMN {col} {typ}')
    db.commit()
    _upgrade_units(db)
    _resend_map(db)
    return db


# Oshirilsa, har recorder o'zidagi butun xaritani saytga bir marta qayta yuboradi.
# 2: sayt qazib olingan (bo'sh) hujayrani "ko'rilmagan" deb, o'rniga eski jinsni qaytarib qo'yardi.
MAP_SEND_VERSION = 2


def _resend_map(db: sqlite3.Connection):
    if int(get_meta(db, 'map_send') or 1) >= MAP_SEND_VERSION:
        return
    db.execute('UPDATE map_chunks SET pushed_unix = NULL')
    set_meta(db, 'map_send', str(MAP_SEND_VERSION))


def _upgrade_units(db: sqlite3.Connection):
    """Eski yozuvlardagi dona itemlar miqdorini dona soniga o'tkazadi (bir marta).

    Avvalgi recorder hamma miqdorni 1/100 qilib yozgan; dona itemlarda (Block, Filter, ...)
    bu 1 dona -> 0.01 bo'lib qolgan. Saytdagi tarix V33 migratsiyasi bilan tuzatiladi.
    """
    row = db.execute("SELECT value FROM meta WHERE key = 'units'").fetchone()
    if row and int(row[0]) >= UNITS_VERSION:
        return
    codes = {r[0] for r in db.execute('SELECT DISTINCT item_code FROM orders')}
    for code in filter(is_piece, codes):
        db.execute('UPDATE orders SET amount_kg = ROUND(amount_kg * 100) '
                   'WHERE item_code = ? AND amount_kg IS NOT NULL', (code,))
    for base_id, items_json in db.execute('SELECT base_id, items_json FROM base_storage').fetchall():
        items = json.loads(items_json)
        fixed = {c: (round(v * 100) if is_piece(c) else v) for c, v in items.items()}
        if fixed != items:
            db.execute('UPDATE base_storage SET items_json = ?, pushed_unix = NULL WHERE base_id = ?',
                       (json.dumps(fixed, ensure_ascii=False, sort_keys=True), base_id))
    db.execute("INSERT INTO meta (key, value) VALUES ('units', ?) "
               'ON CONFLICT (key) DO UPDATE SET value = excluded.value', (str(UNITS_VERSION),))
    db.commit()


def _iso_local(unix: float) -> str:
    return datetime.fromtimestamp(unix, timezone.utc).astimezone().isoformat(timespec='seconds')


def content_hash(items: list[dict]) -> str:
    key = [(it['item_id'],
            [(o['price'], o['amount_kg'], o.get('owner')) for o in it['asks']],
            [(o['price'], o['amount_kg'], o.get('owner')) for o in it['bids']])
           for it in sorted(items, key=lambda x: x['item_id'])]
    return hashlib.sha1(json.dumps(key).encode()).hexdigest()


def last_snapshot(db: sqlite3.Connection, base_id: str):
    return db.execute(
        'SELECT id, captured_unix, content_hash FROM snapshots WHERE base_id = ? '
        'ORDER BY captured_unix DESC LIMIT 1', (base_id,)).fetchone()


def save_snapshot(db: sqlite3.Connection, *, unix: float, base_id: str, base_name: str | None,
                  items: list[dict], source: str, note: str | None = None) -> int:
    """items: [{'item_id', 'item', 'asks': [order...], 'bids': [order...]}]"""
    h = content_hash(items)
    cur = db.execute(
        'INSERT INTO snapshots (captured_at, captured_unix, base_id, base_name, source, content_hash, note) '
        'VALUES (?, ?, ?, ?, ?, ?, ?)',
        (_iso_local(unix), unix, base_id, base_name, source, h, note))
    sid = cur.lastrowid
    rows = []
    for it in items:
        for side in ('asks', 'bids'):
            for rank, o in enumerate(it[side]):
                rows.append((sid, it['item_id'], it['item'], side[:-1], rank, o['price'], o.get('amount_kg'),
                             o.get('owner'), o.get('user_id'), o.get('order_id'), o.get('npc_company')))
    db.executemany('INSERT INTO orders VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', rows)
    db.commit()
    return sid


def mark_seen(db: sqlite3.Connection, snapshot_id: int, unix: float):
    """Market shu snapshotdagi narxlar bilan yana ko'rildi (narx o'zgarmagan)."""
    db.execute('UPDATE snapshots SET seen_unix = ? WHERE id = ? AND (seen_unix IS NULL OR seen_unix < ?)',
               (unix, snapshot_id, unix))
    db.commit()


def copy_snapshot(db: sqlite3.Connection, snapshot_id: int, unix: float) -> int:
    """Snapshotni yangi vaqt bilan nusxalaydi (yangi, hali yuborilmagan snapshot).

    Saytda shu habning boshqa (yangiroq) snapshoti turgan bo'lsa, recorder ko'rgan narxlar
    hozirgi narx sifatida qayta yuborilishi uchun kerak.
    """
    cur = db.execute(
        'INSERT INTO snapshots (captured_at, captured_unix, base_id, base_name, source, content_hash, note) '
        'SELECT ?, ?, base_id, base_name, source, content_hash, note FROM snapshots WHERE id = ?',
        (_iso_local(unix), unix, snapshot_id))
    sid = cur.lastrowid
    db.execute('INSERT INTO orders SELECT ?, item_id, item_code, side, rank, price, amount_kg, owner, user_id, '
               'order_id, npc_company FROM orders WHERE snapshot_id = ?', (sid, snapshot_id))
    db.commit()
    return sid


# --- kalit-qiymat ------------------------------------------------------------

def get_meta(db: sqlite3.Connection, key: str) -> str | None:
    row = db.execute('SELECT value FROM meta WHERE key = ?', (key,)).fetchone()
    return row[0] if row else None


def set_meta(db: sqlite3.Connection, key: str, value: str | None):
    db.execute('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
               (key, value))
    db.commit()


# --- baza omborlari ----------------------------------------------------------

def load_storage(db: sqlite3.Connection, base_id: str) -> tuple[dict[str, float], bool] | None:
    """(itemlar, to'liq_mi) yoki None."""
    row = db.execute('SELECT items_json, complete FROM base_storage WHERE base_id = ?', (base_id,)).fetchone()
    return (json.loads(row[0]), bool(row[1])) if row else None


def save_storage(db: sqlite3.Connection, *, base_id: str, base_name: str | None, unix: float,
                 items: dict[str, float], complete: bool):
    """Bazaning oxirgi holatini yozadi; yangi holat qayta yuborilishi uchun push belgilari tozalanadi."""
    db.execute(
        'INSERT INTO base_storage (base_id, base_name, captured_unix, items_json, complete) VALUES (?, ?, ?, ?, ?) '
        'ON CONFLICT (base_id) DO UPDATE SET base_name = COALESCE(excluded.base_name, base_storage.base_name), '
        'captured_unix = excluded.captured_unix, items_json = excluded.items_json, '
        'complete = excluded.complete, push_error = NULL',
        (base_id, base_name, unix, json.dumps(items, ensure_ascii=False, sort_keys=True), int(complete)))
    db.commit()


def storages(db: sqlite3.Connection) -> list[dict]:
    rows = db.execute('SELECT base_id, base_name, captured_unix, items_json, complete, pushed_unix, push_error '
                      'FROM base_storage ORDER BY captured_unix DESC').fetchall()
    return [{'base_id': r[0], 'base_name': r[1], 'captured_unix': r[2], 'items': json.loads(r[3]),
             'complete': bool(r[4]), 'pushed_unix': r[5], 'push_error': r[6]} for r in rows]


# --- xarita --------------------------------------------------------------------

def save_map_chunk(db: sqlite3.Connection, *, x: int, y: int, terrain: bytes, visible: bytes, unix: float) -> bool:
    """Chunk o'zgargan bo'lsa yozadi (saytga qayta yuborish uchun). Commit chaqiruvchida.

    Qaytaradi: yozildimi. Eski yozuv (import paytida) yangisini bosib ketmaydi.
    """
    h = hashlib.sha1(terrain + visible).hexdigest()
    row = db.execute('SELECT content_hash, captured_unix FROM map_chunks WHERE cx = ? AND cy = ?', (x, y)).fetchone()
    if row and (row[0] == h or row[1] > unix):
        return False
    db.execute(
        'INSERT INTO map_chunks (cx, cy, terrain, visible, captured_unix, content_hash) VALUES (?, ?, ?, ?, ?, ?) '
        'ON CONFLICT (cx, cy) DO UPDATE SET terrain = excluded.terrain, visible = excluded.visible, '
        'captured_unix = excluded.captured_unix, content_hash = excluded.content_hash, push_error = NULL',
        (x, y, terrain, visible, unix, h))
    return True


def pending_map_chunks(db: sqlite3.Connection, limit: int) -> list[dict]:
    rows = db.execute(
        'SELECT cx, cy, terrain, visible, captured_unix FROM map_chunks '
        'WHERE push_error IS NULL AND (pushed_unix IS NULL OR pushed_unix < captured_unix) '
        'ORDER BY captured_unix LIMIT ?', (limit,)).fetchall()
    return [{'x': r[0], 'y': r[1], 'terrain': r[2], 'visible': r[3], 'captured_unix': r[4]} for r in rows]


def map_stats(db: sqlite3.Connection) -> dict:
    total, pending, x0, x1, y0, y1 = db.execute(
        'SELECT count(cx), sum(CASE WHEN push_error IS NULL AND (pushed_unix IS NULL OR pushed_unix < captured_unix) '
        'THEN 1 ELSE 0 END), min(cx), max(cx), min(cy), max(cy) FROM map_chunks').fetchone()
    return {'chunks': total, 'pending': pending or 0, 'bounds': (x0, y0, x1, y1) if total else None}


# --- botlar yo'li --------------------------------------------------------------

# O'zimizniki ekani aniqlanmagan botlar (boshqa o'yinchilarniki) yo'li shuncha vaqtdan keyin o'chiriladi
FOREIGN_TRACK_TTL = 86400


def mark_own_bot(db: sqlite3.Connection, bot_id: str, unix: float) -> bool:
    """Botni o'yinchiniki deb belgilaydi. Qaytaradi: yangi aniqlandimi. Commit chaqiruvchida."""
    row = db.execute('SELECT own FROM bots WHERE id = ?', (bot_id,)).fetchone()
    if row and row[0]:
        return False
    db.execute('INSERT INTO bots (id, own, updated_unix) VALUES (?, 1, ?) '
               'ON CONFLICT (id) DO UPDATE SET own = 1, updated_unix = excluded.updated_unix', (bot_id, unix))
    return True


def set_bot_name(db: sqlite3.Connection, bot_id: str, name: str, unix: float) -> bool:
    """Qaytaradi: nom o'zgardimi. Commit chaqiruvchida."""
    row = db.execute('SELECT name FROM bots WHERE id = ?', (bot_id,)).fetchone()
    if row and row[0] == name:
        return False
    db.execute('INSERT INTO bots (id, name, updated_unix) VALUES (?, ?, ?) '
               'ON CONFLICT (id) DO UPDATE SET name = excluded.name, updated_unix = excluded.updated_unix',
               (bot_id, name, unix))
    return True


def own_bots(db: sqlite3.Connection) -> dict[str, str | None]:
    return dict(db.execute('SELECT id, name FROM bots WHERE own = 1 ORDER BY name, id').fetchall())


def save_track_points(db: sqlite3.Connection, points) -> int:
    """(bot_id, unix, x, y, seg) nuqtalari. Commit chaqiruvchida."""
    cur = db.executemany('INSERT OR IGNORE INTO bot_track (bot_id, unix, x, y, seg) VALUES (?, ?, ?, ?, ?)',
                         list(points))
    return cur.rowcount


def pending_track_points(db: sqlite3.Connection, limit: int) -> list[tuple]:
    """O'z botlarining yuborilmagan nuqtalari: (bot_id, unix, x, y, seg), vaqt bo'yicha."""
    return db.execute(
        'SELECT t.bot_id, t.unix, t.x, t.y, t.seg FROM bot_track t JOIN bots b ON b.id = t.bot_id AND b.own = 1 '
        'WHERE t.pushed = 0 ORDER BY t.unix LIMIT ?', (limit,)).fetchall()


def mark_track_points(db: sqlite3.Connection, rows, state: int):
    db.executemany('UPDATE bot_track SET pushed = ? WHERE bot_id = ? AND unix = ?',
                   [(state, r[0], r[1]) for r in rows])


def purge_foreign_tracks(db: sqlite3.Connection, now: float) -> int:
    cur = db.execute('DELETE FROM bot_track WHERE unix < ? AND bot_id NOT IN (SELECT id FROM bots WHERE own = 1)',
                     (now - FOREIGN_TRACK_TTL,))
    return cur.rowcount


def track_stats(db: sqlite3.Connection) -> list[dict]:
    rows = db.execute(
        'SELECT b.id, b.name, count(t.unix), sum(CASE WHEN t.pushed = 0 THEN 1 ELSE 0 END), max(t.unix) '
        'FROM bots b LEFT JOIN bot_track t ON t.bot_id = b.id WHERE b.own = 1 GROUP BY b.id, b.name '
        'ORDER BY b.name, b.id').fetchall()
    return [{'id': r[0], 'name': r[1], 'points': r[2], 'pending': r[3] or 0, 'last_unix': r[4]} for r in rows]
