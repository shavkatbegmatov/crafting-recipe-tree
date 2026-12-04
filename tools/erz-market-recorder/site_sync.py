"""Yig'ilgan market snapshotlarini saytga (erz-online.uz) yuborish.

Sozlama `data/site.json` da (git'ga kirmaydi):
    {"url": "https://api.erz-online.uz", "token": "erzm_..."}

Token saytda admin tomonidan yaratiladi (Market sahifasi -> "Recorder ulanishi").
Har snapshot bir marta yuboriladi; sayt bir xil snapshotni ikkinchi marta yozmaydi,
shuning uchun uzilishdan keyin qayta yuborish xavfsiz.
"""
from __future__ import annotations

import json
import os
import threading
import urllib.error
import urllib.request
from datetime import datetime, timezone

import market_db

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
    }


# --- HTTP ------------------------------------------------------------------

def push(cfg: dict, payload: dict) -> dict:
    req = urllib.request.Request(
        cfg['url'].rstrip('/') + '/api/market/snapshots',
        data=json.dumps(payload, ensure_ascii=False).encode('utf-8'),
        headers={'Content-Type': 'application/json', TOKEN_HEADER: cfg['token'], 'User-Agent': USER_AGENT},
        method='POST')
    try:
        with urllib.request.urlopen(req, timeout=_TIMEOUT) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        detail = e.read()[:300].decode('utf-8', 'replace')
        if e.code in (401, 403):
            raise AuthError(f'HTTP {e.code}: {detail}') from None
        if 400 <= e.code < 500 and e.code != 429:
            raise Rejected(f'HTTP {e.code}: {detail}') from None
        raise RetryLater(f'HTTP {e.code}') from None
    except (urllib.error.URLError, TimeoutError, OSError) as e:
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


class Pusher(threading.Thread):
    """`run` paytida fonda ishlaydi: yangi snapshot saqlanganda (yoki vaqti-vaqti bilan) yuboradi."""

    def __init__(self, db_path: str, cfg: dict):
        super().__init__(daemon=True, name='site-pusher')
        self.db_path = db_path
        self.cfg = cfg
        self.wake = threading.Event()
        self.stopped = False

    def notify(self):
        self.wake.set()

    def run(self):
        db = market_db.connect(self.db_path)
        delay = 60.0
        self.wake.set()  # ishga tushganda yig'ilib qolganlarini yuborish
        while not self.stopped:
            self.wake.wait(timeout=delay)
            self.wake.clear()
            try:
                sent, _ = sync_pending(db, self.cfg)
                if sent:
                    print(f'    saytga yuborildi: {sent}')
                delay = 60.0
            except AuthError as e:
                print(f'    [sayt] token qabul qilinmadi ({e}). Yuborish to\'xtatildi — '
                      f'tokenni yangilang: python recorder.py site-config')
                return
            except RetryLater as e:
                delay = min(delay * 2, 600.0)
                print(f'    [sayt] hozircha yuborib bo\'lmadi ({e}), {int(delay)} s dan keyin qayta uriniladi')
