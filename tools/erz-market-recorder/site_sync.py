"""Yig'ilgan market snapshotlarini saytga (erz-online.uz) yuborish.

Sozlama `data/site.json` da (git'ga kirmaydi):
    {"url": "https://api.erz-online.uz", "token": "erzm_..."}

Token saytda admin tomonidan yaratiladi (Market sahifasi -> "Recorder ulanishi").
Har snapshot bir marta yuboriladi; sayt bir xil snapshotni ikkinchi marta yozmaydi,
shuning uchun uzilishdan keyin qayta yuborish xavfsiz.

Baza omborlari (`/api/market/storage`) ham shu token bilan yuboriladi: har baza uchun oxirgi
holat; sayt eski holatni (vaqti oldinroq) qabul qilmaydi. Uy bazasining ombori saytda
token egasining inventariga yoziladi.
"""
from __future__ import annotations

import base64
import http.client
import json
import os
import sqlite3
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

import market_db
from erz_protocol import UNITS_VERSION

USER_AGENT = 'erz-market-recorder/1.0'
TOKEN_HEADER = 'X-Market-Token'
_TIMEOUT = 20


class AuthError(Exception):
    """Token noto'g'ri yoki bekor qilingan — qayta urinish foydasiz."""


class Rejected(Exception):
    """Sayt snapshotni qabul qilmadi (400) — bu snapshotni qayta yuborish foydasiz."""


class RetryLater(Exception):
    """Tarmoq yoki server vaqtincha ishlamayapti."""


# --- sozlama ---------------------------------------------------------------

def load_config(path: str) -> dict | None:
    try:
        with open(path, encoding='utf-8') as f:
            cfg = json.load(f)
    except FileNotFoundError:
        return None
    if not cfg.get('url') or not cfg.get('token'):
        return None
    return cfg


def save_config(path: str, url: str, token: str):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump({'url': url.rstrip('/'), 'token': token}, f, indent=2)
        f.write('\n')


def mask(token: str) -> str:
    return token[:11] + '…' if len(token) > 11 else '…'


# --- snapshot -> JSON ------------------------------------------------------

def _iso_utc(unix: float) -> str:
    return datetime.fromtimestamp(unix, timezone.utc).isoformat(timespec='milliseconds').replace('+00:00', 'Z')


def build_payload(db, snapshot_id: int) -> dict:
    unix, base_id, base_name, source, note = db.execute(
        'SELECT captured_unix, base_id, base_name, source, note FROM snapshots WHERE id = ?',
        (snapshot_id,)).fetchone()
    items: dict[str, dict] = {}
    for item_id, code, side, price, amount, owner, company in db.execute(
            'SELECT item_id, item_code, side, price, amount_kg, owner, npc_company FROM orders '
            'WHERE snapshot_id = ? ORDER BY item_id, side, rank', (snapshot_id,)):
        it = items.setdefault(code, {'code': code, 'index': item_id, 'asks': [], 'bids': []})
        it['asks' if side == 'ask' else 'bids'].append({
            'price': price,
            'amountKg': amount,
            'owner': owner[:64] if owner else None,
            'npc': company is not None,
        })
    return {
        'baseId': base_id,
        'baseName': base_name,
        'capturedAt': _iso_utc(unix),
        'source': source,
        'note': note[:255] if note else None,
        'items': list(items.values()),
        'units': UNITS_VERSION,
    }


def build_storage_payload(st: dict, home_base_id: str | None) -> dict:
    """Baza ombori -> /api/market/storage so'rovi.

    home: uy bazasi noma'lum bo'lsa None (sayt avvalgi belgini saqlaydi).
    partial: recorder to'liq holatni ko'rmagan (faqat patch'lar) — sayt avvalgi holat ustiga yozadi.
    """
    return {
        'baseId': st['base_id'],
        'baseName': (st['base_name'] or '')[:128] or None,
        'home': (st['base_id'] == home_base_id) if home_base_id else None,
        'partial': not st['complete'],
        'capturedAt': _iso_utc(st['captured_unix']),
        'items': [{'code': code, 'amountKg': kg} for code, kg in sorted(st['items'].items())],
        'units': UNITS_VERSION,
    }


MAP_BATCH = 100        # ~280 KB JSON
_MAP_MAX_BATCHES = 50  # bitta sync chaqiruvida ko'pi bilan


def build_map_payload(rows: list[dict]) -> dict:
    """Xarita chunk'lari -> /api/market/map/chunks so'rovi (hujayralar base64).

    Har chunk o'z vaqti bilan ketadi: sayt o'zidagi yangiroq chunk'ni almashtirmaydi. Paketning vaqti —
    undagi eng kech holat.
    """
    return {
        'capturedAt': _iso_utc(max(r['captured_unix'] for r in rows)),
        'chunks': [{'x': r['x'], 'y': r['y'],
                    'terrain': base64.b64encode(r['terrain']).decode('ascii'),
                    'visible': base64.b64encode(r['visible']).decode('ascii'),
                    'capturedAt': _iso_utc(r['captured_unix'])} for r in rows],
    }


# --- HTTP ------------------------------------------------------------------

def push(cfg: dict, payload: dict, path: str = '/api/market/snapshots', timeout: float = _TIMEOUT) -> dict:
    req = urllib.request.Request(
        cfg['url'].rstrip('/') + path,
        data=json.dumps(payload, ensure_ascii=False).encode('utf-8'),
        headers={'Content-Type': 'application/json', TOKEN_HEADER: cfg['token'], 'User-Agent': USER_AGENT},
        method='POST')
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            data = json.load(r)
        if not isinstance(data, dict):
            raise RetryLater('invalid JSON response')
        return data
    except urllib.error.HTTPError as e:
        try:
            detail = e.read()[:300].decode('utf-8', 'replace')
        except Exception:
            detail = ''
        if e.code in (401, 403):
            raise AuthError(f'HTTP {e.code}: {detail}') from None
        # 404 — saytning eski versiyasida endpoint hali yo'q: keyin qayta urinamiz
        if 400 <= e.code < 500 and e.code not in (404, 429):
            raise Rejected(f'HTTP {e.code}: {detail}') from None
        raise RetryLater(f'HTTP {e.code}') from None
    except (urllib.error.URLError, http.client.HTTPException, ValueError, UnicodeDecodeError, TimeoutError, OSError) as e:
        raise RetryLater(str(getattr(e, 'reason', e))) from None


def pending_ids(db) -> list[int]:
    return [r[0] for r in db.execute(
        'SELECT id FROM snapshots WHERE pushed_at IS NULL AND push_error IS NULL ORDER BY captured_unix')]


def sync_pending(db, cfg: dict, log=print) -> tuple[int, int]:
    """Yuborilmagan snapshotlarni eskisidan boshlab yuboradi.

    Qaytaradi: (yuborilgan, rad etilgan). AuthError / RetryLater yuqoriga chiqadi —
    shu paytgacha yuborilganlari belgilangan bo'ladi.
    """
    sent = rejected = 0
    for sid in pending_ids(db):
        try:
            res = push(cfg, build_payload(db, sid))
        except Rejected as e:
            db.execute('UPDATE snapshots SET push_error = ? WHERE id = ?', (str(e)[:300], sid))
            db.commit()
            rejected += 1
            log(f'    snapshot #{sid} saytda rad etildi: {e}')
            continue
        db.execute('UPDATE snapshots SET pushed_at = ? WHERE id = ?',
                   (datetime.now().astimezone().isoformat(timespec='seconds'), sid))
        db.commit()
        if res.get('status') == 'created':
            sent += 1
    return sent, rejected


def pending_seen(db) -> list[tuple]:
    """Har habning eng oxirgi (saytga yuborilgan) snapshoti — agar u yangidan ko'rilgan bo'lsa.

    Qaytaradi: [(snapshot_id, base_id, captured_unix, seen_unix)].
    """
    return db.execute('''
        SELECT s.id, s.base_id, s.captured_unix, s.seen_unix
          FROM snapshots s
         WHERE s.seen_unix IS NOT NULL
           AND (s.seen_pushed_unix IS NULL OR s.seen_pushed_unix < s.seen_unix)
           AND s.pushed_at IS NOT NULL AND s.push_error IS NULL
           AND s.id = (SELECT t.id FROM snapshots t WHERE t.base_id = s.base_id
                        ORDER BY t.captured_unix DESC, t.id DESC LIMIT 1)
    ''').fetchall()


def sync_seen(db, cfg: dict, log=print) -> int:
    """"Market ochiq, narx o'zgarmagan" tasdiqlarini yuboradi; qaytaradi: tasdiqlangan hablar soni.

    Saytda shu habning boshqa o'yinchi yuborgan yangiroq snapshoti bo'lsa (stale), biz ko'rgan
    narxlar yangi snapshot sifatida qayta yoziladi va keyingi `sync_pending` bilan yuboriladi.
    """
    rows = pending_seen(db)
    if not rows:
        return 0
    payload = {'bases': [{'baseId': base_id, 'snapshotAt': _iso_utc(captured), 'seenAt': _iso_utc(seen)}
                         for _, base_id, captured, seen in rows]}
    try:
        res = push(cfg, payload, '/api/market/bases/seen')
    except Rejected as e:
        # Qayta yuborish foydasiz (masalan soat juda noto'g'ri) — shu tasdiqlarni o'tkazib yuboramiz
        log(f'    [sayt] narx tasdig\'i rad etildi: {e}')
        res = {}
    stale = set(res.get('stale') or [])
    for sid, base_id, _, seen in rows:
        db.execute('UPDATE snapshots SET seen_pushed_unix = ? WHERE id = ?', (seen, sid))
        if base_id in stale:
            new_id = market_db.copy_snapshot(db, sid, seen)
            log(f'    saytda {base_id} uchun boshqa narx turibdi — ko\'rilgan narx #{new_id} sifatida qayta yuboriladi')
    db.commit()
    if stale:
        sync_pending(db, cfg, log)
    return int(res.get('confirmed') or 0)


def pending_storages(db) -> list[dict]:
    return [st for st in market_db.storages(db)
            if st['push_error'] is None and (st['pushed_unix'] is None or st['pushed_unix'] < st['captured_unix'])]


def sync_storages(db, cfg: dict, log=print) -> int:
    """Yangilangan baza omborlarini saytga yuboradi. Qaytaradi: yuborilganlar soni.

    AuthError / RetryLater yuqoriga chiqadi.
    """
    home = market_db.get_meta(db, 'home_base_id')
    sent = 0
    for st in pending_storages(db):
        try:
            res = push(cfg, build_storage_payload(st, home), '/api/market/storage')
        except Rejected as e:
            db.execute('UPDATE base_storage SET push_error = ? WHERE base_id = ?', (str(e)[:300], st['base_id']))
            db.commit()
            log(f'    ombor ({st["base_name"] or st["base_id"]}) saytda rad etildi: {e}')
            continue
        db.execute('UPDATE base_storage SET pushed_unix = ? WHERE base_id = ? AND captured_unix = ?',
                   (st['captured_unix'], st['base_id'], st['captured_unix']))
        db.commit()
        sent += 1
        if res.get('status') == 'updated':
            inv = res.get('inventoryItems')
            unknown = res.get('unknownCodes') or []
            log(f'    ombor saytga yuborildi: {st["base_name"] or st["base_id"]}'
                + (f', inventarga {inv} item' if inv is not None else '')
                + (f', katalogda yo\'q: {", ".join(unknown)}' if unknown else ''))
    return sent


def sync_map(db, cfg: dict, log=print) -> int:
    """Yangi/o'zgargan xarita chunk'larini saytga yuboradi. Qaytaradi: yuborilgan chunk'lar soni.

    AuthError / RetryLater yuqoriga chiqadi.
    """
    sent = 0
    for _ in range(_MAP_MAX_BATCHES):
        rows = market_db.pending_map_chunks(db, MAP_BATCH)
        if not rows:
            break
        try:
            push(cfg, build_map_payload(rows), '/api/market/map/chunks')
        except Rejected as e:
            db.executemany('UPDATE map_chunks SET push_error = ? WHERE cx = ? AND cy = ?',
                           [(str(e)[:300], r['x'], r['y']) for r in rows])
            db.commit()
            log(f'    xarita ({len(rows)} chunk) saytda rad etildi: {e}')
            continue
        db.executemany('UPDATE map_chunks SET pushed_unix = ? WHERE cx = ? AND cy = ? AND captured_unix = ?',
                       [(r['captured_unix'], r['x'], r['y'], r['captured_unix']) for r in rows])
        db.commit()
        sent += len(rows)
    return sent


TRACK_BATCH = 5000        # nuqta (~150 KB JSON)
_TRACK_MAX_BATCHES = 20


def build_tracks_payload(rows: list[tuple], names: dict[str, str | None]) -> dict:
    """Botlar yo'li -> /api/market/map/bots so'rovi. Nuqta: [unix ms, x, y, seg]."""
    bots: dict[str, list] = {}
    for bot_id, unix, x, y, seg in rows:
        bots.setdefault(bot_id, []).append([int(round(unix * 1000)), x, y, seg])
    return {
        'capturedAt': _iso_utc(max(r[1] for r in rows)),
        'bots': [{'id': b, 'name': names.get(b), 'points': pts} for b, pts in bots.items()],
    }


def sync_tracks(db, cfg: dict, log=print) -> int:
    """O'z botlarining yangi yo'l nuqtalarini saytga yuboradi. Qaytaradi: yuborilgan nuqtalar soni.

    AuthError / RetryLater yuqoriga chiqadi.
    """
    names = market_db.own_bots(db)
    sent = 0
    for _ in range(_TRACK_MAX_BATCHES):
        rows = market_db.pending_track_points(db, TRACK_BATCH)
        if not rows:
            break
        try:
            push(cfg, build_tracks_payload(rows, names), '/api/market/map/bots')
        except Rejected as e:
            market_db.mark_track_points(db, rows, 2)
            db.commit()
            log(f"    botlar yo'li ({len(rows)} nuqta) saytda rad etildi: {e}")
            continue
        market_db.mark_track_points(db, rows, 1)
        db.commit()
        sent += len(rows)
    # DELETE hech narsa o'chirmasa ham tranzaksiya ochiladi — commit doim, aks holda yozish qulfi ochiq
    # qolib, recorder'ning asosiy oqimi "database is locked" bilan yiqiladi
    market_db.purge_foreign_tracks(db, time.time())
    db.commit()
    return sent


# Saytga yuborilgan hab nomlari (JSON: id -> nom) — faqat yangi yoki o'zgarganlari yuboriladi
BASE_NAMES_META = 'pushed_base_names'
_NAMES_BATCH = 200


def _pushed_base_names(db) -> dict:
    try:
        return json.loads(market_db.get_meta(db, BASE_NAMES_META) or '{}')
    except ValueError:
        return {}


def pending_base_names(db, names: dict) -> dict:
    """`bases.json` dagi nomlardan saytga hali yuborilmagan (yoki o'zgargan) lari."""
    pushed = _pushed_base_names(db)
    return {bid: name for bid, name in names.items() if name and pushed.get(bid) != name}


def sync_base_names(db, cfg: dict, names: dict, log=print) -> int:
    """Recorder bilgan hab nomlarini saytga yuboradi (`/api/market/bases/names`).

    Snapshot hab nomini o'zi olib boradi, lekin nom o'yindan snapshot yuborilgandan keyin kelishi
    mumkin — u holda sayt habi nomsiz qolardi. `name-base` bilan qo'lda berilgan nom ham shu yo'l
    bilan yetib boradi. Sayt faqat narxi yozilgan hablarni nomlaydi, qolganlari e'tiborsiz.
    Qaytaradi: saytda nomi o'zgargan hablar soni. AuthError / RetryLater yuqoriga chiqadi.
    """
    pending = list(pending_base_names(db, names).items())
    updated = 0
    for i in range(0, len(pending), _NAMES_BATCH):
        batch = pending[i:i + _NAMES_BATCH]
        try:
            res = push(cfg, {'bases': [{'id': bid, 'name': name} for bid, name in batch]},
                       '/api/market/bases/names')
            updated += int(res.get('updated') or 0)
        except Rejected as e:
            # Qayta yuborish foydasiz — yuborilgan deb belgilaymiz (nom o'zgarsa yana yuboriladi)
            log(f'    hab nomlari saytda rad etildi: {e}')
        pushed = _pushed_base_names(db)
        pushed.update(batch)
        market_db.set_meta(db, BASE_NAMES_META, json.dumps(pushed, ensure_ascii=False))
    return updated


# --- qazish ko'paytmalari (mining_stats) ------------------------------------

MINING_META = 'mining_stats'
MINING_SENT_META = 'mining_stats_sent'
MINING_PATH = '/api/market/map/mining'
_STATE_RETRY = 600.0


def build_mining_payload(state: dict) -> dict:
    """`MiningStats.state` -> /api/market/map/mining so'rovi."""
    return {
        'capturedAt': _iso_utc(state['captured']),
        'skills': [{'code': code, 'level': s['level'], 'mult': s['mult']} for code, s in state['skills'].items()],
        'bots': [{
            'id': bot_id, 'drill': b['drill'], 'body': b['body'],
            'drillCode': b.get('drillCode'), 'bodyCode': b.get('bodyCode'),
            'items': [{'code': code, 'mult': m} for code, m in sorted(b['items'].items())],
        } for bot_id, b in state['bots'].items()],
    }


def _sync_state(db, cfg: dict, meta: str, sent_meta: str, path: str, build, name: str, log) -> bool:
    """`meta` dagi oxirgi holat o'zgargan bo'lsa yuboradi. Qaytaradi: yuborildimi."""
    raw = market_db.get_meta(db, meta)
    if not raw or raw == market_db.get_meta(db, sent_meta):
        return False
    try:
        push(cfg, build(json.loads(raw)), path)
        sent = True
    except Rejected as e:
        log(f'    {name} saytda rad etildi: {e}')   # qayta yuborish foydasiz
        sent = False
    market_db.set_meta(db, sent_meta, raw)
    return sent


def sync_mining(db, cfg: dict, log=print) -> bool:
    """Qazish ko'paytmalari o'zgargan bo'lsa yuboradi. Qaytaradi: yuborildimi."""
    return _sync_state(db, cfg, MINING_META, MINING_SENT_META, MINING_PATH, build_mining_payload,
                       'qazish ko\'paytmalari', log)


# --- kontraktlar (contracts) --------------------------------------------------

CONTRACTS_META = 'contracts_state'
CONTRACTS_SENT_META = 'contracts_state_sent'
CONTRACTS_PATH = '/api/market/contracts'


def _iso_or_none(unix: float | None) -> str | None:
    return _iso_utc(unix) if unix else None


def build_contracts_payload(state: dict) -> dict:
    """`contracts.parse_contracts` holati -> /api/market/contracts so'rovi."""
    return {
        'capturedAt': _iso_utc(state['captured']),
        'offers': state['offers'],
        'active': [{**c, 'acceptedAt': _iso_or_none(c['acceptedAt']), 'expiresAt': _iso_or_none(c['expiresAt'])}
                   for c in state['active']],
        'totals': [{'company': c, 'fed': fed} for c, fed in state['totals'].items()],
        'mine': [{'company': c, 'fed': fed} for c, fed in state['mine'].items()],
        'seasonBoundary': _iso_or_none(state['seasonBoundary']),
        'seasonEnd': _iso_or_none(state['seasonEnd']),
        'bonusAvailable': state['bonusAvailable'],
        'bonusReadyAt': _iso_or_none(state['bonusReadyAt']),
        'bonusCoef': state['bonusCoef'],
    }


def sync_contracts(db, cfg: dict, log=print) -> bool:
    """Kontraktlar holati yangilangan bo'lsa yuboradi. Qaytaradi: yuborildimi."""
    return _sync_state(db, cfg, CONTRACTS_META, CONTRACTS_SENT_META, CONTRACTS_PATH, build_contracts_payload,
                       'kontraktlar', log)


class Pusher(threading.Thread):
    """`run` paytida fonda ishlaydi: yangi snapshot saqlanganda (yoki vaqti-vaqti bilan) yuboradi."""

    def __init__(self, db_path: str, cfg: dict, base_names=None):
        super().__init__(daemon=True, name='site-pusher')
        self.db_path = db_path
        self.cfg = cfg
        # Hab nomlari (bases.json) — har safar yangidan o'qiladi: `name-base` boshqa jarayonda yozadi
        self.base_names = base_names
        self.wake = threading.Event()
        self.stopped = False
        self.state_after: dict = {}     # sync funksiyasi -> shundan oldin qayta urinilmaydi

    def notify(self):
        self.wake.set()

    def run(self):
        db = market_db.connect(self.db_path)
        delay = 30.0
        self.wake.set()  # ishga tushganda yig'ilib qolganlarini yuborish
        while not self.stopped:
            self.wake.wait(timeout=delay)
            self.wake.clear()
            try:
                sent, _ = sync_pending(db, self.cfg)
                if sent:
                    print(f'    saytga yuborildi: {sent}')
                # Snapshotlardan keyin: yangi hab saytda yaratilgan bo'ladi
                if self.base_names:
                    renamed = sync_base_names(db, self.cfg, self.base_names())
                    if renamed:
                        print(f'    hab nomlari saytda yangilandi: {renamed}')
                sync_storages(db, self.cfg)
                chunks = sync_map(db, self.cfg)
                if chunks:
                    print(f'    xarita saytga yuborildi: {chunks} chunk')
                points = sync_tracks(db, self.cfg)
                if points:
                    print(f"    botlar yo'li saytga yuborildi: {points} nuqta")
                # Oxirida: tasdiq har ~30 s da keladi, qolganlarini to'sib qo'ymasin
                sync_seen(db, self.cfg)
                for sync, done in ((sync_contracts, None),   # tez-tez keladi — logni to'ldirmasin
                                   (sync_mining, 'qazish ko\'paytmalari saytga yuborildi')):
                    if time.time() < self.state_after.get(sync, 0.0):
                        continue
                    try:
                        if sync(db, self.cfg) and done:
                            print(f'    {done}')
                    except (AuthError, RetryLater):
                        # Saytning eski versiyasida bu manzil yo'q (401/404) — narxlar yuborilishini to'xtatmasin
                        self.state_after[sync] = time.time() + _STATE_RETRY
                delay = 30.0
            except AuthError as e:
                print(f'    [sayt] token qabul qilinmadi ({e}). Yuborish to\'xtatildi — '
                      f'tokenni yangilang: python recorder.py site-config')
                return
            except RetryLater as e:
                delay = min(delay * 2, 600.0)
                print(f'    [sayt] hozircha yuborib bo\'lmadi ({e}), {int(delay)} s dan keyin qayta uriniladi')
            except sqlite3.Error as e:
                try:
                    db.rollback()
                except Exception:
                    pass
                delay = min(delay * 2, 600.0)
                print(f'    [sayt] baza xatosi ({type(e).__name__}: {e}), {int(delay)} s dan keyin qayta uriniladi')
            except Exception as e:
                try:
                    db.rollback()
                except Exception:
                    pass
                delay = min(delay * 2, 600.0)
                print(f'    [sayt] kutilmagan xato ({type(e).__name__}: {e}), {int(delay)} s dan keyin qayta uriniladi')


# --- botlar joyi real vaqtda ------------------------------------------------

LIVE_PATH = '/api/market/map/bots/live'
WALLET_PATH = '/api/market/wallet'
DEALS_PATH = '/api/market/deals'
DEALS_SETTLE = 1.0        # bitimlar bir nechta ketma-ket bo'lsa jamlanishi uchun kutish (s)
WALLET_SETTLE = 2.0       # bir nechta ketma-ket sotish/tushum jamlanishi uchun kutish (s)
_MAX_DEALS_BATCH = 64
_MAX_DEALS_PENDING = 200
LIVE_INTERVAL = 1.0       # joy o'zgargan bo'lsa — shuncha soniyada bir yuboriladi
LIVE_KEEPALIVE = 20.0     # turgan bot ham shuncha soniyada bir (sayt uni "jonli" deb bilsin)
LIVE_TELEMETRY_INTERVAL = 5.0
LIVE_MAX_AGE = 60.0       # bundan eski kuzatuv yuborilmaydi (o'yin yopilgan / trafik to'xtagan)
_CARGO_DELTA_KG = 5.0
_EXTRACTION_REFRESH_SEC = 10.0   # qazish davom etsa — miqdor va tezlik shuncha seans soniyasida bir
_LIVE_TIMEOUT = 5
_LIVE_MAX_DELAY = 60.0
_LIVE_MAX_PENDING = 200
_TELEMETRY_KEYS = ('cargoKg', 'cargo', 'cargoFull', 'energy', 'hull', 'baseId', 'baseName', 'hasProgram',
                   'queueLen', 'extraction')


def _active_codes(st: dict | None) -> frozenset[str]:
    ext = (st or {}).get('extraction') or {}
    return frozenset(i['code'] for i in ext.get('items') or () if (i.get('rate') or 0) > 0)


def _status_changed_urgently(prev: dict | None, cur: dict | None) -> bool:
    if cur is None:
        return False
    if prev is None:
        return True
    if prev.get('baseId') != cur.get('baseId'):
        return True
    if (prev.get('extraction') is None) != (cur.get('extraction') is None):
        return True
    if prev.get('hasProgram') != cur.get('hasProgram'):
        return True
    if (prev.get('queueLen') == 0) != (cur.get('queueLen') == 0):
        return True
    if (prev.get('energy') == 0) != (cur.get('energy') == 0):
        return True
    if (prev.get('cargoKg') == 0) != (cur.get('cargoKg') == 0):
        return True
    return False


def _status_changed_notably(prev: dict | None, cur: dict | None) -> bool:
    if cur is None:
        return False
    if prev is None:
        return True
    if abs((cur.get('cargoKg') or 0.0) - (prev.get('cargoKg') or 0.0)) >= _CARGO_DELTA_KG:
        return True
    if prev.get('cargoFull') != cur.get('cargoFull'):
        return True
    prev_codes = {i['code'] for i in prev.get('cargo') or ()}
    cur_codes = {i['code'] for i in cur.get('cargo') or ()}
    if prev_codes != cur_codes:
        return True
    cur_ext = cur.get('extraction')
    if cur_ext is not None:
        prev_ext = prev.get('extraction') or {}
        if _active_codes(prev) != _active_codes(cur):
            return True
        if cur_ext.get('elapsed', 0.0) - prev_ext.get('elapsed', 0.0) >= _EXTRACTION_REFRESH_SEC:
            return True
    return False


class LivePusher(threading.Thread):
    """Botlarning hozirgi joyini va oradagi burilish nuqtalarini saytga yuboradi — xaritada bot real vaqtda yuradi.

    Asosiy oqim (`update`, `add_points`) faqat xotiraga yozadi, tarmoqni kutmaydi. Bu oqim har
    `LIVE_INTERVAL` da o'zgarganlarini bitta kichik so'rovda yuboradi. Sayt ishlamasa (yoki eski
    versiyasida endpoint yo'q — 404) kutish `_LIVE_MAX_DELAY` gacha uzayadi; log faqat holat
    o'zgarganda yoziladi.
    """

    def __init__(self, cfg: dict):
        super().__init__(daemon=True, name='site-live')
        self.cfg = cfg
        self.stopped = False
        self._lock = threading.Lock()
        self._latest: dict[str, tuple[float, int, int, str | None]] = {}   # bot -> (unix, x, y, nom)
        self._sent: dict[str, tuple[float, int, int]] = {}                 # bot -> (yuborilgan payt, x, y)
        self._status: dict[str, dict] = {}                                 # bot -> telemetriya
        self._sent_status: dict[str, tuple[float, dict]] = {}              # bot -> (yuborilgan payt, telemetriya)
        self._pending: dict[str, list[list[int]]] = {}                     # bot -> [[unix_ms, x, y, seg], ...]
        self._sending: dict[str, int] = {}                                 # bot -> yuborilayotgan _pending max t_ms
        self._failing = False
        self._wallet: tuple[float, float] | None = None                    # (unix, fed)
        self._wallet_sent: float | None = None
        self._wallet_failing = False
        self._pending_deals: list[dict] = []
        self._deals_cashback = 0.0
        self._deals_last_ts = 0.0
        self._deals_failing = False

    def add_points(self, points: list[tuple[str, float, int, int, int]]) -> None:
        if not points:
            return
        with self._lock:
            for bot_id, unix, x, y, seg in points:
                t_ms = int(round(unix * 1000))
                buf = self._pending.setdefault(bot_id, [])
                if buf:
                    last = buf[-1]
                    if t_ms <= last[0] and last[1] == x and last[2] == y and (seg == 0 or last[3] == 1):
                        continue
                    if t_ms <= last[0]:
                        t_ms = last[0] + 1
                buf.append([t_ms, x, y, seg])
                if len(buf) > _LIVE_MAX_PENDING:
                    del buf[:-_LIVE_MAX_PENDING]

    def update(self, bot_id: str, ts: float, x: int, y: int, name: str | None = None,
               status: dict | None = None) -> None:
        with self._lock:
            cur = self._latest.get(bot_id)
            if cur is None or ts >= cur[0]:
                self._latest[bot_id] = (ts, x, y, name or (cur[3] if cur else None))
            if status is not None:
                snap = dict(status)
                if 'cargo' in snap and snap['cargo'] is not None:
                    snap['cargo'] = [dict(c) for c in snap['cargo']]
                if snap.get('extraction') is not None:
                    ext = dict(snap['extraction'])
                    ext['items'] = [dict(i) for i in ext.get('items') or ()]
                    snap['extraction'] = ext
                self._status[bot_id] = snap

    def due(self, now: float) -> list[dict]:
        """Yuboriladiganlar: joyi/yo'li/telemetriyasi yangilangan yoki `LIVE_KEEPALIVE` dan beri yuborilmagan botlar."""
        with self._lock:
            latest = list(self._latest.items())
            pending = {b: list(pts) for b, pts in self._pending.items() if pts}
            sent_map = dict(self._sent)
            status_map = {b: dict(s) for b, s in self._status.items()}
            sent_status_map = dict(self._sent_status)
        out = []
        for bot, (ts, x, y, name) in latest:
            if now - ts > LIVE_MAX_AGE:
                continue
            pts = pending.get(bot) or []
            sent = sent_map.get(bot)
            cur_st = status_map.get(bot)
            prev_st_entry = sent_status_map.get(bot)
            prev_st = prev_st_entry[1] if prev_st_entry else None
            pos_unchanged = not pts and sent and (sent[1], sent[2]) == (x, y)
            if pos_unchanged and now - sent[0] < LIVE_KEEPALIVE:
                urgent = _status_changed_urgently(prev_st, cur_st)
                notable = (now - sent[0] >= LIVE_TELEMETRY_INTERVAL) and _status_changed_notably(prev_st, cur_st)
                if not urgent and not notable:
                    continue
            out_pts = list(pts)
            t_ms = int(round(ts * 1000))
            if not out_pts or (out_pts[-1][1], out_pts[-1][2]) != (x, y):
                p_ms = max(t_ms, out_pts[-1][0] + 1) if out_pts else t_ms
                out_pts.append([p_ms, x, y, 0])
            msg_t = max(t_ms, out_pts[-1][0])
            with self._lock:
                self._sending[bot] = pts[-1][0] if pts else 0
            item = {'id': bot, 'name': name, 't': msg_t, 'x': x, 'y': y, 'points': out_pts}
            if cur_st:
                for k in _TELEMETRY_KEYS:
                    if cur_st.get(k) is not None:
                        item[k] = cur_st[k]
            out.append(item)
        return out

    def mark_sent(self, bots: list[dict], now: float) -> None:
        with self._lock:
            for b in bots:
                bid = b['id']
                self._sent[bid] = (now, b['x'], b['y'])
                st = {k: b[k] for k in _TELEMETRY_KEYS if k in b}
                if st:
                    self._sent_status[bid] = (now, st)
                pts = b.get('points')
                sent_max_t = pts[-1][0] if pts else b['t']
                cutoff = self._sending.pop(bid, sent_max_t)
                buf = self._pending.get(bid)
                if buf:
                    rest = [p for p in buf if p[0] > cutoff]
                    if rest:
                        self._pending[bid] = rest
                    else:
                        del self._pending[bid]

    def update_wallet(self, ts: float, fed: float) -> None:
        with self._lock:
            if self._wallet is None or ts >= self._wallet[0]:
                self._wallet = (ts, round(fed, 2))

    def add_deals(self, ts: float, deals: list[dict], cashback: float = 0.0) -> None:
        if not deals:
            return
        with self._lock:
            for d in deals:
                key = (d.get('orderId'), d.get('baseId'), d.get('code'), d.get('side'), d.get('price'))
                merged = False
                for existing in self._pending_deals:
                    ekey = (existing.get('orderId'), existing.get('baseId'), existing.get('code'),
                            existing.get('side'), existing.get('price'))
                    if ekey == key:
                        existing['qty'] = round(float(existing['qty']) + float(d['qty']), 2)
                        existing['total'] = round(float(existing['total']) + float(d['total']), 2)
                        merged = True
                        break
                if not merged:
                    self._pending_deals.append(dict(d))
            if len(self._pending_deals) > _MAX_DEALS_PENDING:
                del self._pending_deals[:-_MAX_DEALS_PENDING]
            if cashback > 0:
                self._deals_cashback = round(self._deals_cashback + float(cashback), 2)
            self._deals_last_ts = max(self._deals_last_ts, ts)

    def due_deals(self, now: float) -> dict | None:
        with self._lock:
            if not self._pending_deals or now - self._deals_last_ts < DEALS_SETTLE:
                return None
            bal = self._wallet[1] if (self._wallet and now - self._wallet[0] <= LIVE_MAX_AGE) else None
            batch = [dict(d) for d in self._pending_deals[:_MAX_DEALS_BATCH]]
            cashback = round(self._deals_cashback, 2)
            t_ms = int(round(self._deals_last_ts * 1000))
        return {'t': t_ms, 'balance': bal, 'cashback': cashback, 'deals': batch}

    def mark_deals_sent(self, count: int, cashback: float) -> None:
        with self._lock:
            del self._pending_deals[:count]
            self._deals_cashback = round(max(0.0, self._deals_cashback - cashback), 2)

    def _flush_deals(self, now: float) -> None:
        payload = self.due_deals(now)
        if not payload:
            return
        try:
            push(self.cfg, payload, DEALS_PATH, timeout=_LIVE_TIMEOUT)
        except AuthError:
            raise
        except Rejected as e:
            if not self._deals_failing:
                print(f'    [sayt] bitimlar rad etildi: {e}')
                self._deals_failing = True
            self.mark_deals_sent(len(payload['deals']), payload['cashback'])
            return
        except (RetryLater, Exception) as e:
            if not self._deals_failing:
                print(f'    [sayt] bitimlarni yuborib bo\'lmadi ({type(e).__name__}: {e}) — keyinroq qayta uriniladi')
                self._deals_failing = True
            return
        if self._deals_failing:
            self._deals_failing = False
        self.mark_deals_sent(len(payload['deals']), payload['cashback'])

    def due_wallet(self, now: float) -> dict | None:
        with self._lock:
            wallet = self._wallet
            sent = self._wallet_sent
            has_pending_deals = bool(self._pending_deals) and (now - self._deals_last_ts < 15.0)
        if wallet is None or has_pending_deals:
            return None
        ts, fed = wallet
        if now - ts > LIVE_MAX_AGE:
            return None
        if sent is not None and abs(fed - sent) < 0.005:
            return None
        if sent is not None and now - ts < WALLET_SETTLE:
            return None
        return {'fed': fed, 't': int(round(ts * 1000))}

    def mark_wallet_sent(self, fed: float) -> None:
        with self._lock:
            self._wallet_sent = fed

    def _flush_wallet(self, now: float) -> None:
        w = self.due_wallet(now)
        if not w:
            return
        try:
            push(self.cfg, w, WALLET_PATH, timeout=_LIVE_TIMEOUT)
        except AuthError:
            raise
        except Rejected as e:
            if not self._wallet_failing:
                print(f'    [sayt] balans rad etildi: {e}')
                self._wallet_failing = True
            self.mark_wallet_sent(w['fed'])
            return
        except (RetryLater, Exception) as e:
            if not self._wallet_failing:
                print(f'    [sayt] balansni yuborib bo\'lmadi ({type(e).__name__}: {e}) — keyinroq qayta uriniladi')
                self._wallet_failing = True
            return
        if self._wallet_failing:
            self._wallet_failing = False
        self.mark_wallet_sent(w['fed'])

    def run(self):
        delay = LIVE_INTERVAL
        while not self.stopped:
            time.sleep(delay)
            now = time.time()
            try:
                self._flush_deals(now)
                self._flush_wallet(now)
                bots = self.due(now)
                if not bots:
                    continue
                push(self.cfg, {'bots': bots}, LIVE_PATH, timeout=_LIVE_TIMEOUT)
            except AuthError as e:
                print(f'    [sayt] botlar joyi: token qabul qilinmadi ({e}) — jonli yuborish to\'xtatildi')
                return
            except Rejected as e:
                # bu joylar qayta yuborilmaydi; keyingi kuzatuv yangi so'rovda ketadi
                print(f'    [sayt] botlar joyi rad etildi: {e}')
                self.mark_sent(bots, now)
                continue
            except RetryLater as e:
                if not self._failing:
                    print(f'    [sayt] botlar joyini yuborib bo\'lmadi ({e}) — keyinroq qayta uriniladi')
                    self._failing = True
                delay = min(max(delay * 2, 5.0), _LIVE_MAX_DELAY)
                continue
            except Exception as e:
                if not self._failing:
                    print(f'    [sayt] botlar joyi xatosi ({type(e).__name__}: {e}) — keyinroq qayta uriniladi')
                    self._failing = True
                delay = min(max(delay * 2, 5.0), _LIVE_MAX_DELAY)
                continue
            if self._failing:
                print('    [sayt] botlar joyi yana real vaqtda yuborilmoqda')
                self._failing = False
            self.mark_sent(bots, now)
            delay = LIVE_INTERVAL


# --- recorder holati (heartbeat) ------------------------------------------------

HEARTBEAT_PATH = '/api/market/recorder/heartbeat'
HEARTBEAT_INTERVAL = 60.0
LOCAL_STALL_WARN = 300.0  # o'yin ulangan, trafik shuncha soniya yo'q — logga ogohlantirish
_HEARTBEAT_TIMEOUT = 10


class HeartbeatPusher(threading.Thread):
    """Har daqiqada saytga recorder holatini yuboradi: o'yin serverga ulanganmi va o'yin trafigi
    oxirgi marta qachon ko'rilgan.

    Sayt shundan egasini ogohlantiradi (saytda va Telegram'da): o'yin ulangan, lekin recorder
    trafikni ko'rmayapti (masalan, tinglash noto'g'ri tarmoq kartasida qolgan). Heartbeat umuman
    kelmasa, tokenlar ro'yxatida "aloqa yo'q" ko'rinadi. `last_packet` — o'yin serveridan oxirgi
    paket vaqti (unix) yoki None, `game_connected` — True/False yoki None (aniqlab bo'lmadi).
    """

    def __init__(self, cfg: dict, last_packet, game_connected, clock=time.time,
                 interval: float = HEARTBEAT_INTERVAL):
        super().__init__(daemon=True, name='site-heartbeat')
        self.cfg = cfg
        self.last_packet = last_packet
        self.game_connected = game_connected
        self.clock = clock
        self.interval = interval
        self.started = clock()
        self.stopped = False
        self._failing = False
        self._stalled = False

    def payload(self, now: float) -> dict:
        last = self.last_packet()
        try:
            connected = self.game_connected()
        except Exception:  # noqa: BLE001 — holatni aniqlab bo'lmasa ham heartbeat ketsin
            connected = None
        # Paket hali bo'lmagan bo'lsa — recorder ishga tushgandan beri sanaladi
        since = last if last is not None else self.started
        return {
            'startedAt': _iso_utc(self.started),
            'gameConnected': connected,
            'lastPacketAgo': max(0, int(now - since)),
            'packetsSeen': last is not None,
        }

    def send_once(self, now: float) -> bool:
        """Bitta heartbeat. False — token qabul qilinmadi, yuborishni to'xtatish kerak."""
        p = self.payload(now)
        stalled = p['gameConnected'] is True and p['lastPacketAgo'] >= LOCAL_STALL_WARN
        if stalled != self._stalled:
            self._stalled = stalled
            if stalled:
                print(f'[{_iso_utc(now)}] Diqqat: o\'yin serverga ulangan, lekin {p["lastPacketAgo"] // 60} '
                      f'daqiqadan beri o\'yin trafigi ko\'rinmayapti')
            else:
                print(f'[{_iso_utc(now)}] O\'yin trafigi yana ko\'rinmoqda')
        try:
            push(self.cfg, p, HEARTBEAT_PATH, timeout=_HEARTBEAT_TIMEOUT)
        except AuthError as e:
            print(f'    [sayt] heartbeat: token qabul qilinmadi ({e}) — to\'xtatildi')
            return False
        except (Rejected, RetryLater) as e:
            # 404 — saytning eski versiyasi; keyingi daqiqada yana
            if not self._failing:
                print(f'    [sayt] heartbeat yuborilmadi ({e}) — keyingi daqiqada qayta uriniladi')
                self._failing = True
            return True
        if self._failing:
            print('    [sayt] heartbeat yana yuborilmoqda')
            self._failing = False
        return True

    def run(self):
        while not self.stopped:
            try:
                if not self.send_once(self.clock()):
                    return
            except Exception as e:  # noqa: BLE001 — oqim o'lmasligi kerak
                if not self._failing:
                    print(f'    [sayt] heartbeat xatosi ({type(e).__name__}: {e})')
                    self._failing = True
            time.sleep(self.interval)
