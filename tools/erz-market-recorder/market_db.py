"""Market narxlari tarixi — SQLite (har market snapshot vaqt bilan saqlanadi)."""
from __future__ import annotations

import hashlib
import json
import sqlite3
from datetime import datetime, timezone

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
    price       REAL    NOT NULL,     -- ₣ / kg
    amount_kg   REAL,                 -- skrinshotda noma'lum (NULL)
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
"""


# Keyin qo'shilgan ustunlar (eski bazalar uchun ALTER bilan qo'shiladi)
_LATER_COLUMNS = {
    'pushed_at': 'TEXT',    # saytga yuborilgan vaqt (NULL = hali yuborilmagan)
    'push_error': 'TEXT',   # sayt rad etgan bo'lsa — sababi (qayta yuborilmaydi)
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
    return db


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
