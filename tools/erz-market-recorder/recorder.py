"""ERZ market narxlari yozuvchisi.

O'yinda market oynasi ochilganda server yuboradigan order kitobini (har item
bo'yicha eng yaxshi sotish/xarid order'lari) passiv o'qib, vaqt bilan SQLite'ga
saqlaydi.

    python recorder.py run                      # jonli yozish (administrator)
    python recorder.py pcap capture.pcapng      # pktmon yozuvidan import
    python recorder.py latest [--base Dia]      # oxirgi narxlar
    python recorder.py history Zircon           # item narx tarixi
    python recorder.py export-csv prices.csv    # Excel uchun eksport
    python recorder.py import-screenshot s.json # skrinshotdan o'qilgan narxlar
    python recorder.py name-base <base_id> "Хаб «Диа»"
    python recorder.py site-config --url https://api.erz-online.uz   # saytga ulash (token so'raladi)
    python recorder.py sync                     # yuborilmaganlarini saytga yuborish
    python recorder.py storage                  # baza omborlari (o'yin trafigidan)
"""
from __future__ import annotations

import argparse
import csv
import getpass
import glob
import json
import os
import re
import sqlite3
import struct
import sys
import time
from datetime import datetime

import bot_mining
import bot_tracks
import contracts
import erz_capture
import market_db
import mining_stats
import site_sync
from erz_protocol import (BOT_NAME_FRAME_TYPES, ITEM_ID, TYPE_INIT_GAMEPLAY, TYPE_USER_BASE_INVENTORY,
                          find_base_inventories, find_bot_extractions, find_bot_inventories, find_bot_moves,
                          find_bot_names, find_bot_positions, find_bot_states, find_init_bot_states,
                          find_map_chunks, find_market_deals_events,
                          find_market_messages, find_user_info, has_message_type, is_piece, message_starts,
                          own_bot_ids, parse_user_inventory)

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_DB = os.path.join(HERE, 'data', 'market.sqlite3')
BASES_FILE = os.path.join(HERE, 'bases.json')
SITE_FILE = os.path.join(HERE, 'data', 'site.json')
RAW_DIR = os.path.join(HERE, 'data', 'raw')
# Tuzilishi hali to'liq o'rganilmagan xabarlar — keyin tahlil qilish uchun xom holda saqlanadi
RAW_TYPES = {TYPE_USER_BASE_INVENTORY, TYPE_INIT_GAMEPLAY, contracts.TYPE_CONTRACTS_STATE}
RAW_MAX_BYTES = 50 * 1024 * 1024
CONTRACTS_REFRESH = 60.0     # kontraktlar o'zgarmagan bo'lsa ham shuncha soniyada bir tasdiqlanadi
RAW_LOOKBACK = 10     # saqlangan kirish freymi shuncha oxirgi fayldan qidiriladi


def load_bases() -> dict:
    try:
        with open(BASES_FILE, encoding='utf-8') as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


def save_bases(bases: dict):
    with open(BASES_FILE, 'w', encoding='utf-8') as f:
        json.dump(bases, f, ensure_ascii=False, indent=2)
        f.write('\n')


def open_db(path: str):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    return market_db.connect(path)


def _stamp(ts: float) -> str:
    return datetime.fromtimestamp(ts).strftime('%Y-%m-%d %H:%M:%S')


def _num(v: float, digits: int = 2) -> str:
    return f'{v:,.{digits}f}'.replace(',', ' ')


def storage_total(items: dict[str, float]) -> str:
    """Ombor jami: kg itemlar va dona itemlar alohida (ularni qo'shib bo'lmaydi)."""
    kg = sum(v for c, v in items.items() if not is_piece(c))
    pcs = sum(v for c, v in items.items() if is_piece(c))
    return f'{_num(kg)} kg' + (f' + {_num(pcs, 0)} dona' if pcs else '')


class MarketDealsTracker:
    """NotificationMarketDeals holatini saqlab, yangi/qo'shilgan bitimlar farqini chiqaradi."""

    def __init__(self, state: dict | None = None):
        self.state = state

    def apply(
        self,
        event: dict,
        base_names: dict[str, str] | None = None,
        recent_fed_delta: float | None = None,
    ) -> tuple[list[dict], float, bool]:
        kind = event.get('kind')
        if kind == 'init_empty':
            if self.state is None:
                self.state = {'id': None, 'deals': {}, 'cashback': 0.0}
                return [], 0.0, True
            return [], 0.0, False
        if kind == 'full_empty':
            if self.state is None or self.state.get('id') is not None or self.state.get('deals'):
                self.state = {'id': None, 'deals': {}, 'cashback': 0.0}
                return [], 0.0, True
            return [], 0.0, False
        if kind == 'remove':
            if self.state is not None and self.state.get('id') == event.get('id'):
                self.state = {'id': None, 'deals': {}, 'cashback': 0.0}
                return [], 0.0, True
            return [], 0.0, False
        if kind not in ('full', 'upsert'):
            return [], 0.0, False

        flat: list[dict] = []
        for b in event.get('bases') or ():
            bid = b.get('base_id')
            bname = b.get('name_ru') or b.get('name_en') or ((base_names or {}).get(bid) if bid else None)
            for d in b.get('deals') or ():
                flat.append({
                    'orderId': d['order_id'],
                    'baseId': bid,
                    'baseName': bname,
                    'code': d['code'],
                    'side': d['side'],
                    'qty': round(float(d['qty']), 2),
                    'price': round(float(d['price']), 2),
                    'total': round(float(d['fed']), 2),
                })

        cur_id = event['id']
        cur_cb = round(float(event.get('cashback') or 0.0), 2)
        cur_map = {d['orderId']: {'qty': d['qty'], 'fed': d['total']} for d in flat}
        new_state = {'id': cur_id, 'deals': cur_map, 'cashback': cur_cb}

        if self.state is None:
            self.state = new_state
            if (kind == 'upsert' and len(flat) == 1 and recent_fed_delta is not None
                    and flat[0]['side'] == 'ask'
                    and abs(recent_fed_delta - flat[0]['total']) <= max(5.0, flat[0]['total'] * 0.05 + cur_cb)):
                return [flat[0]], cur_cb, True
            return [], 0.0, True

        if self.state.get('id') == cur_id:
            prev_deals = self.state.get('deals') or {}
            prev_cb = float(self.state.get('cashback') or 0.0)
            out: list[dict] = []
            for d in flat:
                prev = prev_deals.get(d['orderId'])
                if prev is None:
                    out.append(d)
                    continue
                dq = round(d['qty'] - float(prev.get('qty') or 0.0), 2)
                df = round(d['total'] - float(prev.get('fed') or 0.0), 2)
                if dq >= 0.005 or df >= 0.01:
                    out.append({**d, 'qty': max(0.0, dq), 'total': max(0.0, df)})
            cb_delta = round(max(0.0, cur_cb - prev_cb), 2) if out else 0.0
            self.state = new_state
            return out, cb_delta, (self.state != {'id': cur_id, 'deals': prev_deals, 'cashback': round(prev_cb, 2)})

        self.state = new_state
        return flat, cur_cb, True


def _load_json(raw: str | None) -> dict | None:
    try:
        data = json.loads(raw) if raw else None
    except ValueError:
        return None
    return data if isinstance(data, dict) else None


def _load_deals_state(db) -> dict | None:
    raw = market_db.get_meta(db, 'market_deals_state')
    if not raw:
        return None
    try:
        st = json.loads(raw)
        if isinstance(st, dict) and isinstance(st.get('deals'), dict):
            return st
    except (ValueError, TypeError):
        pass
    return None


class Recorder:
    def __init__(self, db, verbose=True, pusher=None, raw_dir: str | None = RAW_DIR, live=None):
        self.db = db
        self.bases = load_bases()
        self.verbose = verbose
        self.saved = 0
        self.storage_updates = 0
        self.map_chunks = 0          # yozilgan (yangi yoki o'zgargan) chunk'lar
        self._map_reported = (0.0, 0)
        self.tracks = bot_tracks.TrackBuilder()
        self.own_bots = market_db.own_bots(db)    # id -> nom
        self.bot_moves = 0
        self._moves_since: dict[str, int] = {}
        self._tracks_reported = 0.0
        self._tracks_flushed = 0.0
        self._unsaved_points: list = []
        self._lock_warned = 0.0
        self._name_frame: bytes | None = None   # kirish freymi — yangi bot aniqlanganda nomini shundan olish
        self._bot_inv: dict[str, dict[str, float]] = {}
        # Yuki boshidan ma'lum botlar. O'yin to'liq ro'yxatni faqat kirishda yuboradi, keyin — o'zgarganini;
        # recorder o'yin davomida ishga tushsa, qayta kirguncha yoki trum bo'shaguncha ro'yxat to'liq emas.
        self._bot_inv_full: set[str] = set()
        self._bot_status: dict[str, dict] = {}
        self.mining = bot_mining.ExtractionTracker()   # botlar hozir nimani qazayotgani (55)
        self._mining_last: dict[str, dict] = {}         # bot -> oxirgi qazish holati (konsol xulosasi uchun)
        # Qazish ko'paytmalari (ko'nikmalar, bur, korpus) — xaritadagi hujayra oynasi uchun
        self.stats = mining_stats.MiningStats(_load_json(market_db.get_meta(db, site_sync.MINING_META)))
        self._contracts = _load_json(market_db.get_meta(db, site_sync.CONTRACTS_META))
        self._contracts_unread = False
        self.pusher = pusher
        self.live = live           # site_sync.LivePusher: botlar joyi saytga real vaqtda
        self.raw_dir = raw_dir
        self.name_hints = set()  # o'yindagi nomi bases.json'dagidan farq qilgan hablar (bir marta aytiladi)
        self.home_base_id = market_db.get_meta(db, 'home_base_id')
        self.warned_no_home = False
        self._last_fed: float | None = None
        self._last_fed_change: tuple[float, float] | None = None
        self.deals = MarketDealsTracker(_load_deals_state(db))
        if raw_dir and self.stats.captured is None:
            self._stats_from_raw(raw_dir)

    def on_binary(self, frame: bytes, ts: float):
        if self.raw_dir and has_message_type(frame, RAW_TYPES):
            self.save_raw(frame, ts)
        wallet = parse_user_inventory(frame)
        if wallet:
            fed = wallet['fed']
            if self.live:
                self.live.update_wallet(ts, fed)
            if self._last_fed is not None:
                delta = round(fed - self._last_fed, 2)
                if abs(delta) >= 0.01:
                    self._last_fed_change = (ts, delta)
                if self.verbose and abs(delta) >= 1.0:
                    sign = '+' if delta > 0 else ''
                    print(f'[{_stamp(ts)}] Balans: {_num(fed)} ₣ ({sign}{_num(delta)} ₣)')
            self._last_fed = fed
        info = find_user_info(frame)
        if info:
            if info['bases']:
                self.on_known_bases(info['bases'], ts)
            if info['home_base_id']:
                self.on_home_base(info['home_base_id'], ts)
        self.on_market_deals(frame, ts)
        known = set(self.bases)
        if self.home_base_id:
            known.add(self.home_base_id)
        for inv in find_base_inventories(frame, known):
            self.on_base_inventory(inv, ts)
        for bases in find_market_messages(frame):
            for bs in bases:
                self.on_market(bs, ts)
        chunks = find_map_chunks(frame)
        if chunks:
            self.on_map_chunks(chunks, ts)
        self.on_bot_frame(frame, ts)
        self.on_mining_stats(frame, ts)
        self.on_contracts(frame, ts)

    def on_mining_stats(self, frame: bytes, ts: float):
        """Ko'nikma darajasi yoki bot jihozi o'zgarsa — saqlab, saytga yuborishga qo'yadi."""
        if not self.stats.observe(frame, ts, self.own_bots.keys()):
            return
        try:
            market_db.set_meta(self.db, site_sync.MINING_META, json.dumps(self.stats.state, ensure_ascii=False))
        except sqlite3.OperationalError:
            self.db.rollback()
            return
        if self.verbose:
            skills = ', '.join(f'{k} ×{v["mult"]:.2f}' for k, v in self.stats.skills.items())
            print(f'[{_stamp(ts)}] Qazish ko\'paytmalari: {skills or "—"}; botlar: {len(self.stats.bots)}')
        if self.pusher:
            self.pusher.notify()

    def on_contracts(self, frame: bytes, ts: float):
        """Kontraktlar (takliflar, olingani, mavsum) — oxirgi holat saqlanadi, saytga Pusher yuboradi."""
        state = contracts.find_contracts(frame)
        if state is None:
            if frame[:1] == bytes([contracts.TYPE_CONTRACTS_STATE]) and not self._contracts_unread:
                # O'yin yangilanib tuzilishi o'zgargan bo'lishi mumkin — xom freym `data/raw` da qoladi
                self._contracts_unread = True
                print(f'[{_stamp(ts)}] Kontraktlar xabari o\'qilmadi ({len(frame)} bayt) — format o\'zgargan bo\'lishi mumkin')
            return
        prev = self._contracts or {}
        changed = {k: v for k, v in prev.items() if k != 'captured'} != state
        if not changed and ts - prev.get('captured', 0.0) < CONTRACTS_REFRESH:
            return
        self._contracts = {'captured': ts, **state}
        try:
            market_db.set_meta(self.db, site_sync.CONTRACTS_META, json.dumps(self._contracts, ensure_ascii=False))
        except sqlite3.OperationalError:
            self.db.rollback()
            return
        if changed and self.verbose:
            taken = ', '.join(f'{c["company"]} {c["template"]}' for c in state['active'])
            print(f'[{_stamp(ts)}] Kontraktlar: {len(state["offers"])} taklif; olingani: {taken or "—"}')
        if self.pusher:
            self.pusher.notify()

    def _stats_from_raw(self, raw_dir: str):
        """Birinchi ishga tushish: ko'paytmalar kirishda keladi — saqlangan oxirgi kirish freymidan olinadi,
        o'yinga qayta kirish shart emas."""
        for path in sorted(glob.glob(os.path.join(raw_dir, 'frames-*.bin')), reverse=True)[:RAW_LOOKBACK]:
            try:
                logins = [(ts, f) for ts, f in read_frames(path) if f and f[0] == TYPE_INIT_GAMEPLAY]
            except (OSError, struct.error):
                continue
            if logins:
                self.on_mining_stats(logins[-1][1], logins[-1][0])
                return

    def on_market_deals(self, frame: bytes, ts: float):
        events = find_market_deals_events(frame)
        if not events:
            return
        recent_delta = None
        if self._last_fed_change and abs(ts - self._last_fed_change[0]) <= 5.0:
            recent_delta = self._last_fed_change[1]
        for ev in events:
            new_deals, cb_delta, changed = self.deals.apply(ev, self.bases, recent_delta)
            if changed:
                try:
                    market_db.set_meta(self.db, 'market_deals_state', json.dumps(self.deals.state, ensure_ascii=False))
                except sqlite3.OperationalError:
                    self.db.rollback()
            if new_deals:
                if self.verbose:
                    for d in new_deals:
                        hub = d.get('baseName') or (d.get('baseId') or '')[:8] or '—'
                        verb = 'Sotildi' if d['side'] == 'ask' else 'Sotib olindi'
                        unit = 'dona' if is_piece(d['code']) else 'kg'
                        qty_str = _num(d['qty'], 0) if is_piece(d['code']) and abs(d['qty'] - round(d['qty'])) < 1e-6 else _num(d['qty'])
                        sign = '+' if d['side'] == 'ask' else '-'
                        print(f'[{_stamp(ts)}] Bitim ({hub}): {verb} {d["code"]} {qty_str} {unit} × {_num(d["price"])} ₣ = {sign}{_num(d["total"])} ₣')
                if self.live:
                    self.live.add_deals(ts, new_deals, cb_delta)

    def on_bot_frame(self, frame: bytes, ts: float):
        """Botlar: o'zinikilarini aniqlash, nomlari va yo'li (qadamlardan burilish nuqtalari)."""
        if not frame:
            return
        for bot in own_bot_ids(frame, self.own_bots.keys()) - self.own_bots.keys():
            market_db.mark_own_bot(self.db, bot, ts)
            self.own_bots[bot] = None
            if self._name_frame:
                self.on_bot_names(find_bot_names(self._name_frame, [bot]), ts, quiet=True)
            self.db.commit()
            print(f'[{_stamp(ts)}] Bot aniqlandi: {self.own_bots[bot] or bot[:8]}')
        if frame[0] in BOT_NAME_FRAME_TYPES:
            if frame[0] == TYPE_INIT_GAMEPLAY:
                self._name_frame = frame
            if self.own_bots:
                self.on_bot_names(find_bot_names(frame, list(self.own_bots)), ts)
        moves = find_bot_moves(frame)
        states = find_bot_states(frame, self.own_bots.keys())
        if frame[0] == TYPE_INIT_GAMEPLAY:
            # Kirishda barcha botlar joyi bilan keladi: turgan yoki energiyasi tugagan botlar haqida
            # keyin soatlab hech narsa kelmasligi mumkin — saytda ular shu ro'yxatdan ko'rinadi.
            init_states = find_init_bot_states(frame, self.own_bots.keys())
            if init_states:
                init_ids = {s['bot_id'] for s in init_states}
                states = [s for s in states if s['bot_id'] not in init_ids] + init_states
                names = ', '.join(self.own_bots.get(s['bot_id']) or s['bot_id'][:8] for s in init_states)
                print(f'[{_stamp(ts)}] Kirishda botlar ro\'yxati: {names}')
        by_bot: dict[str, list[tuple[int, int, int, int]]] = {}
        for bot_id, x0, y0, x1, y1 in moves:
            by_bot.setdefault(bot_id, []).append((x0, y0, x1, y1))
        points = []
        touched_own: list[str] = []
        seen_touched: set[str] = set()
        status_touched: set[str] = set()
        for bot_id, steps in by_bot.items():
            cur = self.tracks.current(bot_id)
            ordered = bot_tracks.order_moves(steps, (cur[1], cur[2]) if cur else None)
            for x0, y0, x1, y1 in ordered:
                points += self.tracks.add(bot_id, ts, x0, y0, x1, y1)
            self._moves_since[bot_id] = self._moves_since.get(bot_id, 0) + len(ordered)
            if bot_id in self.own_bots and bot_id not in seen_touched:
                seen_touched.add(bot_id)
                touched_own.append(bot_id)
        positions_count = 0
        for s in states:
            bot_id = s['bot_id']
            if s['pos'] is not None:
                x, y = s['pos']
                points += self.tracks.observe(bot_id, ts, x, y)
                self._moves_since[bot_id] = self._moves_since.get(bot_id, 0) + 1
                positions_count += 1
                if bot_id in self.own_bots and bot_id not in seen_touched:
                    seen_touched.add(bot_id)
                    touched_own.append(bot_id)
            if bot_id in self.own_bots and s['cargo_kg'] is not None:
                if s['cargo_kg'] <= 0.0:
                    self._bot_inv[bot_id] = {}
                    self._bot_inv_full.add(bot_id)
                self._bot_status[bot_id] = {
                    'base_id': s['base_id'],
                    'base_name': s['base_name'],
                    'hull': s['hull'],
                    'energy': s['energy'],
                    'cargo_kg': s['cargo_kg'],
                    'has_program': s['has_program'],
                    'queue_len': s['queue_len'],
                }
                status_touched.add(bot_id)
        for inv in find_bot_inventories(frame, self.own_bots.keys()):
            bot_id = inv['bot_id']
            if bot_id not in self.own_bots:
                continue
            if inv['patch']:
                cur_inv = self._bot_inv.setdefault(bot_id, {})
                for code, amt in inv['items'].items():
                    if amt > 0:
                        cur_inv[code] = amt
                    else:
                        cur_inv.pop(code, None)
            else:
                self._bot_inv[bot_id] = {k: v for k, v in inv['items'].items() if v > 0}
                self._bot_inv_full.add(bot_id)
            status_touched.add(bot_id)
        for ext in find_bot_extractions(frame, self.own_bots.keys()):
            bot_id = ext['bot_id']
            if bot_id in self.own_bots:
                self.mining.add(ext, ts)
                status_touched.add(bot_id)
        for bot_id in status_touched:
            self._report_mining(bot_id, ts)
        if self.live:
            # real vaqt: faqat o'z botlari (burilish nuqtalari, hozirgi joy va telemetriya)
            own_pts = [p for p in points if p[0] in self.own_bots]
            if own_pts:
                self.live.add_points(own_pts)
            for bot_id in dict.fromkeys([*touched_own, *status_touched]):
                cur = self.tracks.current(bot_id)
                if cur:
                    self.live.update(bot_id, cur[0], cur[1], cur[2], self.own_bots.get(bot_id),
                                     status=self._build_bot_status(bot_id, ts))
        self.bot_moves += len(moves) + positions_count
        if ts - self._tracks_flushed >= 15:
            points += self.tracks.flush()
            self._tracks_flushed = ts
        self._save_points(points, ts)
        if self._moves_since and ts - self._tracks_reported >= 60:
            own = [f'{self.own_bots.get(b) or b[:8]} {n}' for b, n in self._moves_since.items() if b in self.own_bots]
            if own:
                print(f'[{_stamp(ts)}] Botlar yo\'li: ' + ', '.join(own) + ' kuzatuv')
            self._moves_since.clear()
            self._tracks_reported = ts

    def _report_mining(self, bot_id: str, ts: float) -> None:
        """Konsolga: qazish boshlanganda — minerallar, tugaganda — seans xulosasi (bir martadan)."""
        snap = self.mining.snapshot(bot_id, ts)
        prev = self._mining_last.get(bot_id)
        if snap is not None:
            self._mining_last[bot_id] = snap
            if prev is None and self.verbose:
                codes = sorted(bot_mining.active_codes(snap)) or [i['code'] for i in snap['items'][:3]]
                print(f'[{_stamp(ts)}] Qazish ({self.own_bots.get(bot_id) or bot_id[:8]}): ' + ', '.join(codes))
            return
        if prev is None:
            return
        del self._mining_last[bot_id]
        if self.verbose:
            mins, secs = divmod(int(prev['elapsed']), 60)
            got = ', '.join(f"{i['code']} {_num(i['amount'])}" for i in prev['items'][:5] if i['amount'] > 0)
            print(f'[{_stamp(ts)}] Qazish tugadi ({self.own_bots.get(bot_id) or bot_id[:8]}, '
                  f'{mins}:{secs:02d}): {got or "—"}')

    def _build_bot_status(self, bot_id: str, ts: float) -> dict | None:
        st = self._bot_status.get(bot_id)
        inv = self._bot_inv.get(bot_id)
        extraction = self.mining.snapshot(bot_id, ts)
        if not st and inv is None and extraction is None:
            return None
        out: dict = {}
        if st:
            if st.get('cargo_kg') is not None:
                out['cargoKg'] = st['cargo_kg']
            if st.get('energy') is not None:
                out['energy'] = st['energy']
            if st.get('hull') is not None:
                out['hull'] = st['hull']
            out['baseId'] = st.get('base_id')
            out['baseName'] = st.get('base_name')
            if st.get('has_program') is not None:
                out['hasProgram'] = st['has_program']
            if st.get('queue_len') is not None:
                out['queueLen'] = st['queue_len']
        if inv is not None:
            items = sorted(((c, round(v, 2)) for c, v in inv.items() if v > 0), key=lambda x: -x[1])[:32]
            out['cargo'] = [{'code': c, 'amount': v} for c, v in items]
            out['cargoFull'] = bot_id in self._bot_inv_full
        if extraction is not None:
            out['extraction'] = extraction
        return out or None

    def _save_points(self, points: list, ts: float) -> None:
        """Yo'l nuqtalarini yozish. Baza band bo'lsa (Pusher yozayapti) — xotirada qoladi, keyin qayta."""
        self._unsaved_points += points
        if not self._unsaved_points:
            return
        try:
            market_db.save_track_points(self.db, self._unsaved_points)
            self.db.commit()
            self._unsaved_points = []
        except sqlite3.OperationalError as e:
            self.db.rollback()
            if ts - self._lock_warned >= 60:
                print(f"[{_stamp(ts)}] Botlar yo'li: baza band ({e}), {len(self._unsaved_points)} nuqta keyin yoziladi")
                self._lock_warned = ts

    def on_bot_names(self, names: dict[str, str], ts: float, quiet: bool = False):
        for bot_id, name in names.items():
            if market_db.set_bot_name(self.db, bot_id, name, ts):
                self.own_bots[bot_id] = name
                if not quiet:
                    print(f'[{_stamp(ts)}] Bot nomi: {name} ({bot_id[:8]})')
        if names:
            self.db.commit()

    def finish(self):
        """To'xtatishda: botlarning oxirgi joyini saqlash."""
        self._save_points(self.tracks.flush(final=True), time.time())

    def on_map_chunks(self, chunks: list[dict], ts: float):
        """Xarita chunk'lari: faqat o'zgarganlari yoziladi; saytga Pusher vaqti-vaqti bilan yuboradi."""
        changed = sum(market_db.save_map_chunk(self.db, x=c['x'], y=c['y'], terrain=c['terrain'],
                                               visible=c['visible'], unix=ts) for c in chunks)
        if not changed:
            return
        self.db.commit()
        self.map_chunks += changed
        last_ts, last_count = self._map_reported
        if ts - last_ts >= 60:
            print(f'[{_stamp(ts)}] Xarita: +{self.map_chunks - last_count} chunk (shu sessiyada {self.map_chunks})')
            self._map_reported = (ts, self.map_chunks)

    def save_raw(self, frame: bytes, ts: float):
        """Freymni `data/raw/frames-YYYYMMDD.bin` ga yozadi: f64 vaqt + u32 uzunlik + baytlar (LE)."""
        os.makedirs(self.raw_dir, exist_ok=True)
        path = os.path.join(self.raw_dir, datetime.fromtimestamp(ts).strftime('frames-%Y%m%d.bin'))
        try:
            if os.path.getsize(path) > RAW_MAX_BYTES:
                return
        except OSError:
            pass
        with open(path, 'ab') as f:
            f.write(struct.pack('<dI', ts, len(frame)) + bytes(frame))
        types = ', '.join(str(frame[p]) for p in message_starts(frame) if frame[p] in RAW_TYPES)
        print(f'[{_stamp(ts)}] xom xabar (tur {types}, freym {len(frame)} bayt) saqlandi: {path}')

    def on_home_base(self, base_id: str, ts: float):
        if base_id == self.home_base_id:
            return
        self.home_base_id = base_id
        market_db.set_meta(self.db, 'home_base_id', base_id)
        # Saytdagi "uy bazasi" belgisi yangilansin — omborlar qayta yuboriladi
        self.db.execute('UPDATE base_storage SET pushed_unix = NULL')
        self.db.commit()
        print(f'[{_stamp(ts)}] Uy bazasi: {self.bases.get(base_id) or base_id}')
        if self.pusher:
            self.pusher.notify()

    def on_base_inventory(self, inv: dict, ts: float):
        """Baza ombori: to'liq holat almashtiriladi, patch avvalgi holat ustiga yoziladi."""
        base_id = inv['base_id'] or self.home_base_id
        if not base_id:
            if not self.warned_no_home:
                self.warned_no_home = True
                print(f'[{_stamp(ts)}] Ombor xabari keldi, lekin qaysi baza ekani noma\'lum '
                      f'(uy bazasi o\'yin kirishida aniqlanadi) — o\'tkazib yuborildi')
            return
        prev = market_db.load_storage(self.db, base_id)
        if inv['patch']:
            items, complete = (dict(prev[0]), prev[1]) if prev else ({}, False)
            items.update(inv['items'])
        else:
            items, complete = dict(inv['items']), True
        if complete:
            items = {k: v for k, v in items.items() if v > 0}
        name = self.bases.get(base_id)
        market_db.save_storage(self.db, base_id=base_id, base_name=name, unix=ts, items=items, complete=complete)
        self.storage_updates += 1
        kind = 'o\'zgarish' if inv['patch'] else 'to\'liq holat'
        kinds = sum(1 for v in items.values() if v > 0)
        print(f'[{_stamp(ts)}] Ombor ({name or base_id}): {kind}, {kinds} xil, {storage_total(items)}')
        if self.pusher:
            self.pusher.notify()

    def on_known_bases(self, known: list[dict], ts: float):
        """Hab nomlarini o'yin o'zi yuboradigan ro'yxatdan oladi (ruscha, bo'lmasa inglizcha).

        Faqat nomsiz hablar nomlanadi — `name-base` bilan qo'lda berilgan nom ustidan yozilmaydi,
        farq qilsa bir marta eslatiladi.
        """
        stamp = datetime.fromtimestamp(ts).strftime('%Y-%m-%d %H:%M:%S')
        added = []
        for kb in known:
            base_id, game_name = kb['base_id'], kb['name_ru'] or kb['name_en']
            current = self.bases.get(base_id)
            if current is None:
                self.bases[base_id] = game_name
                added.append((base_id, game_name))
            elif current != game_name and base_id not in self.name_hints:
                self.name_hints.add(base_id)
                print(f'[{stamp}] {current}: o\'yindagi nomi boshqa — "{game_name}". '
                      f'Almashtirish: python recorder.py name-base {base_id} "{game_name}"')
        if not added:
            return
        save_bases(self.bases)
        for base_id, name in added:
            # Hali yuborilmagan snapshotlar ham saytga shu nom bilan ketadi
            self.db.execute('UPDATE snapshots SET base_name = ? WHERE base_id = ? AND base_name IS NULL',
                            (name, base_id))
            print(f'[{stamp}] Hab nomi o\'yindan olindi: {name} ({base_id})')
        self.db.commit()
        # Shu habning snapshotlari nomsiz yuborilgan bo'lishi mumkin — saytga nomni alohida yuborish
        if self.pusher:
            self.pusher.notify()

    def on_market(self, bs: dict, ts: float):
        base_id, items = bs['base_id'], bs['items']
        name = self.bases.get(base_id)
        last = market_db.last_snapshot(self.db, base_id)
        h = market_db.content_hash(items)
        stamp = datetime.fromtimestamp(ts).strftime('%Y-%m-%d %H:%M:%S')
        label = name or base_id
        if last and last[2] == h:
            if self.verbose:
                print(f'[{stamp}] {label}: o\'zgarish yo\'q')
            # Narx o'zgarmagan bo'lsa ham saytga "hali shu narx" tasdig'i boradi — sayt habni
            # jonli deb ko'rsatadi va yangilik vaqti eski snapshotda qotib qolmaydi
            market_db.mark_seen(self.db, last[0], ts)
            if self.pusher:
                self.pusher.notify()
            return
        market_db.save_snapshot(self.db, unix=ts, base_id=base_id, base_name=name, items=items,
                                source='capture')
        self.saved += 1
        n_orders = sum(len(i['asks']) + len(i['bids']) for i in items)
        print(f'[{stamp}] {label}: {len(items)} item, {n_orders} order saqlandi')
        if self.pusher:
            self.pusher.notify()
        if not name:
            print(f'    Nomi hali noma\'lum (o\'yin hablar ro\'yxatini yuborganda o\'zi qo\'yiladi). '
                  f'Qo\'lda: python recorder.py name-base {base_id} "Хаб ..."')


_RUN_MUTEX = None


def single_instance():
    """Bir vaqtda faqat bitta jonli yozish: ikkinchisi bir xil paketlarni ikki marta yozardi
    (masalan, Task Scheduler xizmati ishlab turganda start-recorder.bat ham ochilsa)."""
    global _RUN_MUTEX
    if os.name != 'nt':
        return
    import ctypes
    k = ctypes.WinDLL('kernel32', use_last_error=True)
    k.CreateMutexW.restype = ctypes.c_void_p
    _RUN_MUTEX = k.CreateMutexW(None, False, 'Global\\ERZMarketRecorderRun')
    if ctypes.get_last_error() == 183:  # ERROR_ALREADY_EXISTS
        sys.exit('Recorder allaqachon ishlayapti (boshqa oynada yoki Task Scheduler xizmati orqali).')


def log_rebind(old_ip: str | None, new_ip: str) -> None:
    """Qaysi tarmoq kartasi tinglanayotgani: kompyuter tarmog'i o'zgarganini logdan ko'rish uchun."""
    stamp = _stamp(time.time())
    if old_ip is None:
        print(f'[{stamp}] Tarmoq kartasi: {new_ip}')
    elif old_ip == new_ip:
        print(f'[{stamp}] Tarmoq kartasi {new_ip} qayta ochildi (ulanish uzilib qolgan edi)')
    else:
        print(f'[{stamp}] Tarmoq o\'zgardi: {old_ip} → {new_ip}, tinglash yangi kartada davom etadi')


def cmd_run(a):
    single_instance()
    db = open_db(a.db)
    cfg = None if a.no_push else site_sync.load_config(SITE_FILE)
    pusher = site_sync.Pusher(a.db, cfg, base_names=load_bases) if cfg else None
    live = site_sync.LivePusher(cfg) if cfg else None
    rec = Recorder(db, pusher=pusher, live=live)
    demux = erz_capture.Demux(a.server, rec.on_binary)
    print(f'Yozish boshlandi (server {", ".join(a.server)}). O\'yinda market oynasini oching. To\'xtatish: Ctrl+C')
    if pusher:
        print(f'Saytga yuborish yoqilgan: {cfg["url"]}')
        pusher.start()
        live.start()
        # Recorder holati: o'yin ochiq, lekin trafik kelmasa sayt egasini ogohlantiradi
        site_sync.HeartbeatPusher(
            cfg,
            last_packet=lambda: demux.last_packet,
            game_connected=lambda: erz_capture.game_connected(a.server),
        ).start()
    try:
        for pkt, ts in erz_capture.sniff(a.server, on_rebind=log_rebind):
            demux.ip_packet(pkt, ts)
    except PermissionError:
        sys.exit('Administrator huquqi kerak (start-recorder.bat orqali ishga tushiring).')
    except OSError as e:
        if getattr(e, 'winerror', None) == 10013:
            sys.exit('Administrator huquqi kerak (start-recorder.bat orqali ishga tushiring).')
        raise
    except KeyboardInterrupt:
        pass
    rec.finish()
    print(f'To\'xtatildi. Saqlangan snapshotlar: {rec.saved}, ombor yangilanishlari: {rec.storage_updates}, '
          f'xarita chunk\'lari: {rec.map_chunks}, bot qadamlari: {rec.bot_moves}')


def cmd_pcap(a):
    db = open_db(a.db)
    rec = Recorder(db)
    demux = erz_capture.Demux(a.server, rec.on_binary)
    for f in a.files:
        for pkt, ts in erz_capture.read_pcapng(f):
            demux.ip_packet(pkt, ts)
    print(f'Saqlangan snapshotlar: {rec.saved}')


def _resolve_base(db, text: str | None):
    if not text:
        return None
    rows = db.execute('SELECT DISTINCT base_id, base_name FROM snapshots').fetchall()
    for bid, bname in rows:
        if text.lower() in bid.lower() or (bname and text.lower() in bname.lower()):
            return bid
    sys.exit(f'Baza topilmadi: {text}')


def cmd_latest(a):
    db = open_db(a.db)
    base = _resolve_base(db, a.base)
    q = ('SELECT id, captured_at, base_id, base_name, source FROM snapshots s '
         'WHERE captured_unix = (SELECT MAX(captured_unix) FROM snapshots WHERE base_id = s.base_id)')
    params = ()
    if base:
        q += ' AND base_id = ?'
        params = (base,)
    for sid, at, bid, bname, src in db.execute(q, params).fetchall():
        print(f'\n== {bname or bid}  ({at}, {src})')
        print(f'{"item":<16}{"sotish (ask)":>14}{"xarid (bid)":>14}{"ask kg":>12}{"bid kg":>12}')
        for code, ask, bid_p, av, bv in db.execute(
                'SELECT item_code, best_ask, best_bid, ask_volume_kg, bid_volume_kg FROM best_prices '
                'WHERE snapshot_id = ? ORDER BY item_id', (sid,)):
            f = lambda v, d=2: '-' if v is None else f'{v:,.{d}f}'.replace(',', ' ')
            print(f'{code:<16}{f(ask):>14}{f(bid_p):>14}{f(av, 0):>12}{f(bv, 0):>12}')


def cmd_history(a):
    db = open_db(a.db)
    code = a.item
    if code not in ITEM_ID:
        matches = [k for k in ITEM_ID if k.lower().startswith(code.lower())]
        if len(matches) != 1:
            sys.exit(f'Item noaniq: {code}. Variantlar: {", ".join(matches) or "yo`q"}')
        code = matches[0]
    base = _resolve_base(db, a.base)
    q = ('SELECT captured_at, COALESCE(base_name, base_id), source, best_ask, best_bid FROM best_prices '
         'WHERE item_code = ?')
    params = [code]
    if base:
        q += ' AND base_id = ?'
        params.append(base)
    print(f'{code} narx tarixi')
    for at, bname, src, ask, bid in db.execute(q + ' ORDER BY captured_unix', params):
        print(f'{at}  {bname:<22} {src:<10} ask {ask if ask is not None else "-":>10}  bid {bid if bid is not None else "-":>10}')


def cmd_export(a):
    db = open_db(a.db)
    cols = ['captured_at', 'base_id', 'base_name', 'source', 'item_code', 'best_ask', 'best_bid',
            'ask_volume_kg', 'bid_volume_kg']
    with open(a.out, 'w', newline='', encoding='utf-8-sig') as f:
        w = csv.writer(f)
        w.writerow(cols)
        n = 0
        for row in db.execute(f'SELECT {", ".join(cols)} FROM best_prices ORDER BY captured_unix, item_id'):
            w.writerow(row)
            n += 1
    print(f'{n} qator yozildi: {a.out}')


def cmd_import_screenshot(a):
    """JSON: {captured_at, base_id, base_name?, note?, prices: {ItemCode: [ask|null, bid|null]}}"""
    db = open_db(a.db)
    bases = load_bases()
    for path in a.files:
        with open(path, encoding='utf-8') as f:
            d = json.load(f)
        unix = datetime.fromisoformat(d['captured_at']).timestamp()
        items = []
        for code, (ask, bid) in d['prices'].items():
            items.append({'item_id': ITEM_ID[code], 'item': code,
                          'asks': [] if ask is None else [{'price': ask, 'amount_kg': None}],
                          'bids': [] if bid is None else [{'price': bid, 'amount_kg': None}]})
        dup = db.execute('SELECT 1 FROM snapshots WHERE base_id = ? AND captured_unix = ? AND source = ?',
                         (d['base_id'], unix, 'screenshot')).fetchone()
        if dup:
            print(f'{path}: allaqachon bor, o\'tkazib yuborildi')
            continue
        market_db.save_snapshot(db, unix=unix, base_id=d['base_id'],
                                base_name=d.get('base_name') or bases.get(d['base_id']),
                                items=items, source='screenshot', note=d.get('note'))
        print(f'{path}: {len(items)} item saqlandi ({d["captured_at"]})')


def cmd_name_base(a):
    bases = load_bases()
    bases[a.base_id] = a.name
    save_bases(bases)
    db = open_db(a.db)
    db.execute('UPDATE snapshots SET base_name = ? WHERE base_id = ?', (a.name, a.base_id))
    db.commit()
    print(f'{a.base_id} -> {a.name}')


# Saytdagi recorder tokeni: "erzm_" + base64url (MarketTokenService)
TOKEN_RE = re.compile(r'erzm_[A-Za-z0-9_-]{20,}')
TOKEN_ATTEMPTS = 3
TOKEN_FORMAT_ERROR = 'Token "erzm_" bilan boshlanishi kerak (saytda Market sahifasida yaratiladi).'


def find_token(text: str | None) -> str | None:
    """Kiritilgan matndan recorder tokenini ajratib oladi.

    Atrofidagi bo'sh joy, qo'shtirnoq va ko'rinmas belgilar e'tiborsiz qoladi: masalan, eski Windows
    konsolida yashirin maydonda Ctrl+V matn o'rniga "\\x16" belgisini yozib yuborishi mumkin."""
    if not text:
        return None
    m = TOKEN_RE.search(text)
    return m.group(0) if m else None


def read_clipboard() -> str | None:
    """Windows clipboard'idagi matn; boshqa tizimda, bo'sh yoki xato bo'lsa — None."""
    if sys.platform != 'win32':
        return None
    try:
        import ctypes
        from ctypes import wintypes
        user32 = ctypes.WinDLL('user32')
        kernel32 = ctypes.WinDLL('kernel32')
        user32.OpenClipboard.argtypes = [wintypes.HWND]
        user32.GetClipboardData.argtypes = [wintypes.UINT]
        user32.GetClipboardData.restype = ctypes.c_void_p
        kernel32.GlobalLock.argtypes = [ctypes.c_void_p]
        kernel32.GlobalLock.restype = ctypes.c_void_p
        kernel32.GlobalUnlock.argtypes = [ctypes.c_void_p]
        if not user32.OpenClipboard(None):
            return None
        try:
            handle = user32.GetClipboardData(13)  # CF_UNICODETEXT
            if not handle:
                return None
            ptr = kernel32.GlobalLock(handle)
            if not ptr:
                return None
            try:
                return ctypes.wstring_at(ptr)
            finally:
                kernel32.GlobalUnlock(handle)
        finally:
            user32.CloseClipboard()
    except Exception:
        return None


def prompt_token(ask=getpass.getpass, clipboard=read_clipboard) -> str:
    """Tokenni yashirin so'raydi. Kiritilgan matnda token bo'lmasa — bo'sh Enter yoki eski konsolda
    Ctrl+V o'rniga kelgan ko'rinmas "\\x16" — token clipboard'dan olinadi. Topilmasa yana so'raydi."""
    for _ in range(TOKEN_ATTEMPTS):
        text = ask('Saytdagi recorder tokeni (erzm_...): ')
        token = find_token(text)
        if token:
            return token
        token = find_token(clipboard())
        if token:
            print(f"Token clipboard'dan olindi / taken from clipboard: {site_sync.mask(token)}")
            return token
        if any(c.isprintable() and not c.isspace() for c in text):
            print(f"Kiritilgan matnda ham, clipboard'da ham token yo'q ({len(text)} belgi)."
                  " / No token in the input or clipboard.")
        else:
            print("Clipboard'da token yo'q. / No token in the clipboard.")
        print("  Saytda tokenni nusxalang va shu yerda Enter bosing (joylash shart emas).\n"
              "  Copy the token on the site and press Enter here (no need to paste).")
    sys.exit(TOKEN_FORMAT_ERROR)


def cmd_site_config(a):
    cfg = site_sync.load_config(SITE_FILE)
    if not a.url and not a.token:
        if cfg:
            print(f'url:   {cfg["url"]}\ntoken: {site_sync.mask(cfg["token"])}')
        else:
            print('Sayt sozlanmagan. Misol: python recorder.py site-config --url https://api.erz-online.uz')
        return
    url = a.url or (cfg or {}).get('url')
    if not url:
        sys.exit('--url kerak')
    token = find_token(a.token) if a.token else prompt_token()
    if not token:
        sys.exit(TOKEN_FORMAT_ERROR)
    site_sync.save_config(SITE_FILE, url, token)
    print(f'Saqlandi: {SITE_FILE}\nYuborilmagan snapshotlarni yuborish: python recorder.py sync')


def cmd_sync(a):
    cfg = site_sync.load_config(SITE_FILE)
    if not cfg:
        sys.exit('Avval saytni sozlang: python recorder.py site-config --url <manzil>')
    db = open_db(a.db)
    pending = len(site_sync.pending_ids(db))
    storages = len(site_sync.pending_storages(db))
    print(f'{cfg["url"]} ga yuborilmagan snapshotlar: {pending}, omborlar: {storages}')
    try:
        sent, rejected = site_sync.sync_pending(db, cfg)
        renamed = site_sync.sync_base_names(db, cfg, load_bases())
        sent_storages = site_sync.sync_storages(db, cfg)
        chunks = site_sync.sync_map(db, cfg)
        points = site_sync.sync_tracks(db, cfg)
        confirmed = site_sync.sync_seen(db, cfg)
    except site_sync.AuthError as e:
        sys.exit(f'Token qabul qilinmadi: {e}')
    except site_sync.RetryLater as e:
        sys.exit(f'Sayt bilan aloqa yo\'q: {e}. Keyinroq qayta urinib ko\'ring.')
    print(f'Yuborildi: {sent}, rad etildi: {rejected}, avval bor edi: {pending - sent - rejected}; '
          f'hab nomlari: {renamed}; omborlar: {sent_storages}; xarita: {chunks} chunk; botlar yo\'li: {points} nuqta; '
          f'narx tasdiqlari: {confirmed}')


def read_frames(path: str):
    """Xom freym fayli (`data/raw/frames-*.bin` formati): f64 vaqt + u32 uzunlik + baytlar (LE)."""
    with open(path, 'rb') as f:
        data = f.read()
    p = 0
    while p + 12 <= len(data):
        ts, n = struct.unpack_from('<dI', data, p)
        p += 12
        yield ts, data[p:p + n]
        p += n


def _first_frame_ts(path: str) -> float:
    with open(path, 'rb') as f:
        head = f.read(8)
    return struct.unpack('<d', head)[0] if len(head) == 8 else 0.0


def cmd_import_map(a):
    db = open_db(a.db)
    saved = 0
    tracks = bot_tracks.TrackBuilder()
    own: dict[str, float] = {}
    name_frames: list[tuple[float, bytes]] = []
    points = 0
    # yo'l vaqt bo'yicha yig'iladi — fayllar qaysi tartibda berilmasin, eskisidan boshlanadi
    for path in sorted(a.files, key=_first_frame_ts):
        n = 0
        for ts, frame in read_frames(path):
            for c in find_map_chunks(frame):
                n += market_db.save_map_chunk(db, x=c['x'], y=c['y'], terrain=c['terrain'],
                                              visible=c['visible'], unix=ts)
            if not frame:
                continue
            for bot in own_bot_ids(frame, own.keys()):
                own.setdefault(bot, ts)
            if frame[0] in BOT_NAME_FRAME_TYPES:
                name_frames.append((ts, frame))
            by_bot: dict[str, list[tuple[int, int, int, int]]] = {}
            for bot_id, x0, y0, x1, y1 in find_bot_moves(frame):
                by_bot.setdefault(bot_id, []).append((x0, y0, x1, y1))
            pts = []
            for bot_id, steps in by_bot.items():
                cur = tracks.current(bot_id)
                for x0, y0, x1, y1 in bot_tracks.order_moves(steps, (cur[1], cur[2]) if cur else None):
                    pts += tracks.add(bot_id, ts, x0, y0, x1, y1)
            pts += [p for b, x, y in find_bot_positions(frame, own.keys()) for p in tracks.observe(b, ts, x, y)]
            if frame[0] == TYPE_INIT_GAMEPLAY:
                known = set(own) | set(market_db.own_bots(db))
                pts += [p for s in find_init_bot_states(frame, known) for p in tracks.observe(s['bot_id'], ts, *s['pos'])]
            points += market_db.save_track_points(db, pts) if pts else 0
        db.commit()
        print(f'{path}: {n} chunk yozildi')
        saved += n
    points += market_db.save_track_points(db, tracks.flush(final=True))
    for bot, ts in own.items():
        market_db.mark_own_bot(db, bot, ts)
    for ts, frame in name_frames:
        for bot, name in find_bot_names(frame, list(own)).items():
            market_db.set_bot_name(db, bot, name, ts)
    db.commit()
    st = market_db.map_stats(db)
    print(f'Jami: {saved}; bazada {st["chunks"]} chunk, yuborilmagan: {st["pending"]}')
    print(f'Botlar yo\'li: {points} nuqta; o\'z botlari: '
          + (', '.join(n or b[:8] for b, n in market_db.own_bots(db).items()) or 'aniqlanmadi'))


def cmd_map(a):
    db = open_db(a.db)
    st = market_db.map_stats(db)
    if not st['chunks']:
        print('Xarita ma\'lumoti hali yo\'q. Recorder ishlab turganda o\'yinda botni yangi joylarga yuboring.')
        return
    x0, y0, x1, y1 = st['bounds']
    print(f'Chunk\'lar: {st["chunks"]} (yuborilmagan: {st["pending"]}), '
          f'hudud: x {x0 * 32}..{x1 * 32 + 31}, y {y0 * 32}..{y1 * 32 + 31} (hujayra)')
    for b in market_db.track_stats(db):
        last = _stamp(b['last_unix']) if b['last_unix'] else '—'
        print(f'  {b["name"] or b["id"][:8]}: yo\'l nuqtalari {b["points"]} (yuborilmagan {b["pending"]}), '
              f'oxirgi: {last}')


def cmd_storage(a):
    db = open_db(a.db)
    home = market_db.get_meta(db, 'home_base_id')
    bases = load_bases()
    rows = market_db.storages(db)
    print(f'Uy bazasi: {bases.get(home) or home or "noma`lum (o`yinga kirilganda aniqlanadi)"}')
    if not rows:
        print('Ombor ma\'lumoti hali yo\'q. Omborlar o\'yinga kirishda keladi: recorder ishlab turganda '
              'o\'yindan chiqib, qayta kiring.')
        return
    for st in rows:
        flag = ' [uy]' if st['base_id'] == home else ''
        state = '' if st['complete'] else ' (faqat o\'zgarishlar — to\'liq holat hali kelmagan)'
        sent = 'yuborilgan' if st['pushed_unix'] == st['captured_unix'] else (
            f'rad etilgan: {st["push_error"]}' if st['push_error'] else 'yuborilmagan')
        print(f'\n== {st["base_name"] or st["base_id"]}{flag}  ({_stamp(st["captured_unix"])}, {sent}){state}')
        for code, v in sorted(st['items'].items(), key=lambda x: (is_piece(x[0]), -x[1])):
            if v > 0:
                pcs = is_piece(code)
                print(f'   {code:<16}{_num(v, 0 if pcs else 2):>14} {"dona" if pcs else "kg"}')


def main():
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    p = argparse.ArgumentParser(description='ERZ market narxlari yozuvchisi')
    p.add_argument('--db', default=DEFAULT_DB, help='SQLite fayl yo\'li')
    p.add_argument('--server', action='append', help='o\'yin serveri IP (bir necha marta berish mumkin)')
    sub = p.add_subparsers(dest='cmd', required=True)
    sp = sub.add_parser('run', help='jonli yozish')
    sp.add_argument('--no-push', action='store_true', help='saytga yubormaslik')
    sp.set_defaults(fn=cmd_run)
    sp = sub.add_parser('pcap', help='pcapng fayldan import')
    sp.add_argument('files', nargs='+')
    sp.set_defaults(fn=cmd_pcap)
    sp = sub.add_parser('latest', help='oxirgi narxlar')
    sp.add_argument('--base')
    sp.set_defaults(fn=cmd_latest)
    sp = sub.add_parser('history', help='item narx tarixi')
    sp.add_argument('item')
    sp.add_argument('--base')
    sp.set_defaults(fn=cmd_history)
    sp = sub.add_parser('export-csv', help='CSV eksport')
    sp.add_argument('out')
    sp.set_defaults(fn=cmd_export)
    sp = sub.add_parser('import-screenshot', help='skrinshot JSON import')
    sp.add_argument('files', nargs='+')
    sp.set_defaults(fn=cmd_import_screenshot)
    sp = sub.add_parser('name-base', help='baza ID ga nom berish')
    sp.add_argument('base_id')
    sp.add_argument('name')
    sp.set_defaults(fn=cmd_name_base)
    sp = sub.add_parser('site-config', help='saytga ulash (url + token)')
    sp.add_argument('--url', help='masalan https://api.erz-online.uz')
    sp.add_argument('--token', help='berilmasa yashirin so\'raladi (bo\'sh Enter — clipboard\'dan)')
    sp.set_defaults(fn=cmd_site_config)
    sub.add_parser('sync', help='yuborilmaganlarini saytga yuborish').set_defaults(fn=cmd_sync)
    sub.add_parser('storage', help='baza omborlari (o\'yin trafigidan)').set_defaults(fn=cmd_storage)
    sub.add_parser('map', help='xarita chunk\'lari holati').set_defaults(fn=cmd_map)
    sp = sub.add_parser('import-map', help='xom freym faylidan xarita chunk\'lari va botlar yo\'lini olish')
    sp.add_argument('files', nargs='+')
    sp.set_defaults(fn=cmd_import_map)
    a = p.parse_args()
    a.server = tuple(a.server or erz_capture.DEFAULT_SERVERS)
    a.fn(a)


if __name__ == '__main__':
    main()
