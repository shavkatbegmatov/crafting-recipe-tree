"""O'yin trafigini passiv o'qish: raw socket / pcapng -> TCP -> WebSocket freymlar.

Hech narsa yuborilmaydi va o'yinga aralashilmaydi — faqat kompyuterga
kelayotgan paketlar nusxasi o'qiladi. Raw socket (SIO_RCVALL) uchun
administrator huquqi kerak; qo'shimcha kutubxona talab qilinmaydi.
"""
from __future__ import annotations

import socket
import struct
import time
from typing import Callable, Iterator

DEFAULT_SERVERS = ('136.81.205.62',)

_RESYNC_MARK = b'451-["m"'
_SNAP_IPV4 = b'\xaa\xaa\x03\x00\x00\x00\x08\x00'
_MAX_PENDING_BYTES = 1024 * 1024
_GAP_TIMEOUT = 1.5  # soniya: TCP qayta yuborishi shundan tezroq keladi
_MAX_FRAME = 64 * 1024 * 1024


class WsStream:
    """Bitta TCP oqimi (server -> mijoz) uchun qayta yig'ish va WS freymlarni ajratish."""

    def __init__(self, on_binary: Callable[[bytes, float], None]):
        self.on_binary = on_binary
        self.next_seq: int | None = None
        self.pending: dict[int, bytes] = {}
        self.pending_bytes = 0
        self.buf = bytearray()
        self.need_resync = True
        self.frag: bytearray | None = None
        self.gaps = 0
        self.gap_since: float | None = None

    # --- TCP ---------------------------------------------------------------
    def feed(self, seq: int, payload: bytes, syn: bool, ts: float):
        if syn:
            self.__init__(self.on_binary)
            self.next_seq = (seq + 1) & 0xFFFFFFFF
            self.need_resync = False
            if not payload:
                return
        if not payload:
            return
        if self.next_seq is None:
            self.next_seq = seq
        rel = (seq - self.next_seq) & 0xFFFFFFFF
        if rel >= 0x80000000:  # eski (qayta yuborilgan) ma'lumot
            back = (self.next_seq - seq) & 0xFFFFFFFF
            if back >= len(payload):
                return
            payload = payload[back:]
            seq = self.next_seq
        prev = self.pending.get(seq)
        if prev is None or len(payload) > len(prev):
            self.pending_bytes += len(payload) - (len(prev) if prev else 0)
            self.pending[seq] = payload
        self._drain()
        if not self.pending:
            self.gap_since = None
        elif self.gap_since is None:
            self.gap_since = ts
        elif ts - self.gap_since > _GAP_TIMEOUT or self.pending_bytes > _MAX_PENDING_BYTES:
            # Segment sniffer'dan tushib qolgan (o'yin uni olgan, biz ko'rmadik) —
            # qaytib kelmaydi. Keyingi mavjud joydan davom etib, WS freymga qayta ulanamiz.
            self.gaps += 1
            self.next_seq = min(self.pending, key=lambda s: (s - self.next_seq) & 0xFFFFFFFF)
            self.buf.clear()
            self.frag = None
            self.need_resync = True
            self.gap_since = None
            self._drain()
        self._parse(ts)

    def _drain(self):
        while True:
            data = self.pending.pop(self.next_seq, None)
            if data is not None:
                self.pending_bytes -= len(data)
            else:
                # next_seq'dan oldin boshlanib, undan o'tib ketadigan segment
                for s in list(self.pending):
                    back = (self.next_seq - s) & 0xFFFFFFFF
                    if back >= 0x80000000:
                        continue  # segment kelajakda
                    seg = self.pending.pop(s)
                    self.pending_bytes -= len(seg)
                    if back < len(seg):
                        data = seg[back:]
                        break
                if data is None:
                    return
            self.buf += data
            self.next_seq = (self.next_seq + len(data)) & 0xFFFFFFFF

    # --- WebSocket ---------------------------------------------------------
    def _parse(self, ts: float):
        buf = self.buf
        off = 0
        while True:
            if self.need_resync:
                # Har binary hodisa oldidan keladigan `451-["m"...` matn freymini qidiramiz
                i = buf.find(_RESYNC_MARK, off + 2)
                if i == -1:
                    off = max(off, len(buf) - len(_RESYNC_MARK) - 2)
                    break
                off = i - 2
                self.need_resync = False
                self.frag = None
            if buf[off:off + 5] == b'HTTP/':
                j = buf.find(b'\r\n\r\n', off)
                if j == -1:
                    break
                off = j + 4
                continue
            if len(buf) - off < 2:
                break
            b0, b1 = buf[off], buf[off + 1]
            op = b0 & 15
            ln = b1 & 127
            o = off + 2
            if ln == 126:
                if len(buf) - o < 2:
                    break
                ln = struct.unpack_from('>H', buf, o)[0]
                o += 2
            elif ln == 127:
                if len(buf) - o < 8:
                    break
                ln = struct.unpack_from('>Q', buf, o)[0]
                o += 8
            if (b0 & 0x70) or (b1 & 0x80) or op not in (0, 1, 2, 8, 9, 10) or ln > _MAX_FRAME:
                self.need_resync = True
                self.gaps += 1
                off += 1
                continue
            if len(buf) - o < ln:
                break
            payload = bytes(buf[o:o + ln])
            off = o + ln
            fin = b0 >> 7
            if op == 1 and payload[:1] and not payload[:1].isdigit():
                self.need_resync = True
                self.gaps += 1
                continue
            if op == 2:
                if fin:
                    self.on_binary(payload, ts)
                else:
                    self.frag = bytearray(payload)
            elif op == 0 and self.frag is not None:
                self.frag += payload
                if fin:
                    self.on_binary(bytes(self.frag), ts)
                    self.frag = None
        del buf[:off]


class Demux:
    """IP paketlarni server -> mijoz TCP oqimlariga taqsimlaydi."""

    def __init__(self, servers, on_binary: Callable[[bytes, float], None]):
        self.servers = {socket.inet_aton(s) for s in servers}
        self.on_binary = on_binary
        self.streams: dict[tuple, WsStream] = {}

    def ip_packet(self, ip: bytes, ts: float):
        if len(ip) < 20 or ip[0] >> 4 != 4 or ip[9] != 6:
            return
        src = ip[12:16]
        if src not in self.servers:
            return
        ihl = (ip[0] & 15) * 4
        tot = struct.unpack_from('>H', ip, 2)[0]
        if tot == 0 or tot > len(ip):  # coalesced (RSC/LSO) paketda 0 bo'lishi mumkin
            tot = len(ip)
        tcp = ip[ihl:tot]
        if len(tcp) < 20:
            return
        sp, dp, seq = struct.unpack_from('>HHI', tcp, 0)
        flags = tcp[13]
        doff = (tcp[12] >> 4) * 4
        key = (src, sp, ip[16:20], dp)
        if flags & 0x05:  # FIN/RST
            self.streams.pop(key, None)
            return
        st = self.streams.get(key)
        if st is None:
            st = self.streams[key] = WsStream(self.on_binary)
        st.feed(seq, tcp[doff:], bool(flags & 0x02), ts)


def local_ip_for(server: str) -> str:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect((server, 80))
        return s.getsockname()[0]
    finally:
        s.close()


def sniff(servers=DEFAULT_SERVERS) -> Iterator[tuple[bytes, float]]:
    """Raw socket orqali IP paketlarni beradi (Windows, administrator)."""
    s = socket.socket(socket.AF_INET, socket.SOCK_RAW, socket.IPPROTO_IP)
    s.bind((local_ip_for(servers[0]), 0))
    s.setsockopt(socket.IPPROTO_IP, socket.IP_HDRINCL, 1)
    try:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 32 * 1024 * 1024)
    except OSError:
        pass
    s.ioctl(socket.SIO_RCVALL, socket.RCVALL_ON)
    s.settimeout(1.0)
    try:
        while True:
            try:
                pkt = s.recv(65535)
            except socket.timeout:
                continue
            yield pkt, time.time()
    finally:
        try:
            s.ioctl(socket.SIO_RCVALL, socket.RCVALL_OFF)
        finally:
            s.close()


def read_pcapng(path: str) -> Iterator[tuple[bytes, float]]:
    """pcapng (masalan `pktmon etl2pcap` natijasi) dan IP paketlarni beradi.

    pktmon har paketni bir necha komponentda yozadi — takrorlar o'chiriladi.
    """
    data = open(path, 'rb').read()
    off = 0
    linktypes: list[int] = []
    seen = set()
    while off + 12 <= len(data):
        btype, blen = struct.unpack_from('<II', data, off)
        if blen < 12:
            break
        body = data[off + 8: off + blen - 4]
        if btype == 1:
            linktypes.append(struct.unpack_from('<H', body, 0)[0])
        elif btype == 6:
            iface, tsh, tsl, cap, _ = struct.unpack_from('<IIIII', body, 0)
            pkt = body[20:20 + cap]
            lt = linktypes[iface] if iface < len(linktypes) else 1
            ip = None
            if lt == 1 and len(pkt) > 14:
                et = struct.unpack_from('>H', pkt, 12)[0]
                if et == 0x0800:
                    ip = pkt[14:]
                elif et == 0x8100 and struct.unpack_from('>H', pkt, 16)[0] == 0x0800:
                    ip = pkt[18:]
                else:
                    # Wi-Fi: pktmon ba'zi paketlarni 802.11 freym sifatida yozadi (LLC/SNAP + IPv4)
                    j = pkt.find(_SNAP_IPV4, 0, 48)
                    if j != -1:
                        ip = pkt[j + len(_SNAP_IPV4):]
            elif lt in (101, 228):
                ip = pkt
            if ip and len(ip) >= 40:
                ihl = (ip[0] & 15) * 4
                key = (ip[12:20], ip[ihl:ihl + 8], len(ip))
                if key not in seen:
                    seen.add(key)
                    yield ip, ((tsh << 32) | tsl) / 1e6
        off += blen
