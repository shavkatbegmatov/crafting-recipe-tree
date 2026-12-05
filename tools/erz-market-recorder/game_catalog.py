"""O'yindagi itemlar ro'yxatini saytning "Ommaviy qo'shish" paneli formatida chiqarish.

Itemlar ro'yxati o'yin klientining IL2CPP metadata'sidan (global-metadata.dat)
olinadi: u yerda `ItemType` enum qiymatlari nomlari ketma-ket NUL bilan ajratilgan
satrlar bo'lib turadi (Fed, Cred, Erzc, WasteRock, ... Jet). O'yin item nomlarini
tarjima qilmaydi — enum nomini so'zlarga ajratib ko'rsatadi ("MeteoricIron" ->
"Meteoric Iron"), shu sababli nom ham shu usulda hosil qilinadi.

Har qator:
    Nomi ; Kategoriya ; Nomi UZ ; Nomi EN ; Nomi UZ-CYR ; Kraft vaqti ; O'yin kodi
Pullar (Fed, Cred, Erzc) item emas — tashlab ketiladi.

Ishlatish:
    python game_catalog.py                      # metadata'ni Steam'dan o'zi topadi
    python game_catalog.py --metadata PATH      # yo'lni qo'lda berish
    python game_catalog.py --out catalog.txt    # faylga yozish

Natijani saytda Admin -> Itemlar -> "Ommaviy" yorlig'iga qo'yib, avval
"Tekshirish" bilan ko'ring: kategoriyasi maqsad versiyada yo'q qatorlar va
allaqachon bor itemlar alohida ko'rsatiladi.
"""
from __future__ import annotations

import argparse
import os
import re
import sys
from pathlib import Path

from erz_protocol import ITEMS

_GAME_DIR = 'ERZ Online Playtest'
_METADATA_REL = Path('Erz_Data', 'il2cpp_data', 'Metadata', 'global-metadata.dat')
_STEAM_ROOTS = [
    Path(os.environ.get('ProgramFiles(x86)', r'C:\Program Files (x86)'), 'Steam'),
    Path(os.environ.get('ProgramFiles', r'C:\Program Files'), 'Steam'),
]

# Enum boshlanishini aniqlovchi langar va undan keyingi enum turi nomi (chegara).
_ANCHOR = b'\x00Fed\x00Cred\x00Erzc\x00WasteRock\x00'
_NEXT_TYPE = 'EquipmentError'
_MAX_VALUES = 400

# Pullar — omborda va marketda item sifatida yurmaydi.
CURRENCIES = {'Fed', 'Cred', 'Erzc'}

# Kategoriya — enumdagi bo'lim boshlanadigan item bo'yicha: o'yin enumni guruhlab
# tartiblagan (xomashyo, materiallar, qurilish bloklari, butlovchilar, o'q-dorilar,
# modullar). Yangi versiyada qo'shilgan item o'zi turgan bo'limga tushadi.
SECTIONS = [
    ('WasteRock', 'RAW'),
    ('Plastic', 'MATERIAL'),
    ('Filter', 'ITEM'),
    ('Cargo', 'MODULE'),
]

_NAME_RE = re.compile(r'[A-Za-z][A-Za-z0-9_]{0,31}')


def steam_metadata_candidates() -> list[Path]:
    """Steam kutubxonalaridagi o'yin metadata yo'llari (mavjudlari)."""
    libraries: list[Path] = []
    for root in _STEAM_ROOTS:
        vdf = root / 'steamapps' / 'libraryfolders.vdf'
        if vdf.is_file():
            text = vdf.read_text(encoding='utf-8', errors='replace')
            for raw in re.findall(r'"path"\s+"([^"]+)"', text):
                libraries.append(Path(raw.replace('\\\\', '\\')))
        libraries.append(root)
    seen: set[str] = set()
    found: list[Path] = []
    for lib in libraries:
        p = lib / 'steamapps' / 'common' / _GAME_DIR / _METADATA_REL
        key = str(p).lower()
        if key not in seen and p.is_file():
            seen.add(key)
            found.append(p)
    return found


def read_item_types(data: bytes) -> list[str]:
    """Metadata baytlaridan ItemType enum qiymatlari nomlari (tartibi bilan)."""
    i = data.find(_ANCHOR)
    if i < 0:
        raise ValueError("ItemType enum topilmadi — metadata formati o'zgargan bo'lishi mumkin")
    names: list[str] = []
    j = i + 1
    while len(names) < _MAX_VALUES:
        k = data.index(b'\x00', j)
        s = data[j:k].decode('ascii', 'replace')
        if not s or s == _NEXT_TYPE:
            break
        if not _NAME_RE.fullmatch(s):
            raise ValueError(f'kutilmagan satr enum ichida: {s!r}')
        names.append(s)
        j = k + 1
    else:
        raise ValueError(f'enum chegarasi ({_NEXT_TYPE}) topilmadi')
    return names


def humanize(code: str) -> str:
    """'MeteoricIron' -> 'Meteoric Iron', 'Drill2' -> 'Drill 2'."""
    s = re.sub(r'(?<=[a-z0-9])(?=[A-Z])', ' ', code)
    s = re.sub(r'(?<=[A-Za-z])(?=[0-9])', ' ', s)
    return s.replace('_', ' ')


def categorize(names: list[str]) -> dict[str, str]:
    """Har item kodi -> sayt kategoriyasi kodi (SECTIONS bo'yicha)."""
    starts = {}
    for first, cat in SECTIONS:
        if first not in names:
            raise ValueError(f"bo'lim boshi topilmadi: {first}")
        starts[names.index(first)] = cat
    result: dict[str, str] = {}
    current = None
    for idx, name in enumerate(names):
        current = starts.get(idx, current)
        if name in CURRENCIES or current is None:
            continue
        result[name] = current
    return result


def catalog_lines(names: list[str]) -> list[str]:
    cats = categorize(names)
    lines = []
    for name in names:
        if name not in cats:
            continue
        title = humanize(name)
        lines.append(f'{title} ; {cats[name]} ; ; {title} ; ; ; {name}')
    return lines


def compare_with_protocol(names: list[str]) -> list[str]:
    """Recorder'dagi ITEMS bilan farqlar (item id = enum indeksi, mos kelishi shart)."""
    notes = []
    if names == ITEMS:
        return notes
    for idx in range(max(len(names), len(ITEMS))):
        a = names[idx] if idx < len(names) else None
        b = ITEMS[idx] if idx < len(ITEMS) else None
        if a != b:
            notes.append(f'  #{idx}: o\'yinda {a!r}, erz_protocol.ITEMS da {b!r}')
    return notes


def main(argv: list[str] | None = None) -> int:
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser(description="O'yin itemlarini saytning ommaviy qo'shish formatida chiqarish")
    ap.add_argument('--metadata', type=Path, help='global-metadata.dat yo\'li (berilmasa Steam\'dan qidiriladi)')
    ap.add_argument('--out', type=Path, help='natijani faylga yozish (berilmasa ekranga)')
    args = ap.parse_args(argv)

    path = args.metadata
    if path is None:
        found = steam_metadata_candidates()
        if not found:
            print(f"Metadata topilmadi. Yo'lni --metadata bilan bering "
                  f"(odatda ...\\steamapps\\common\\{_GAME_DIR}\\{_METADATA_REL}).", file=sys.stderr)
            return 2
        path = found[0]
    if not path.is_file():
        print(f'Fayl yo\'q: {path}', file=sys.stderr)
        return 2

    names = read_item_types(path.read_bytes())
    lines = catalog_lines(names)
    print(f'Metadata: {path}', file=sys.stderr)
    print(f'ItemType: {len(names)} qiymat, katalogga {len(lines)} item '
          f'(pullar {len(CURRENCIES)} ta tashlab ketildi)', file=sys.stderr)

    diff = compare_with_protocol(names)
    if diff:
        print("DIQQAT: o'yin enumi recorder'dagi ITEMS'dan farq qiladi — market item id'lari "
              "noto'g'ri o'qiladi, erz_protocol.ITEMS'ni yangilang:", file=sys.stderr)
        for line in diff[:20]:
            print(line, file=sys.stderr)

    text = '\n'.join(lines) + '\n'
    if args.out:
        args.out.write_text(text, encoding='utf-8')
        print(f'Yozildi: {args.out}', file=sys.stderr)
    else:
        sys.stdout.write(text)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
