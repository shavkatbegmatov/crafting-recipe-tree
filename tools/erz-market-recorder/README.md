# ERZ market recorder

O'yinda market oynasi ochilganda server yuboradigan order kitobini **passiv** o'qib,
narxlarni vaqt bilan SQLite'ga saqlaydi. Skrinshot olish shart emas — market'ni ochish kifoya.

- Hech narsa serverga yuborilmaydi, o'yin fayllari o'zgartirilmaydi: kompyuterga kelayotgan
  paketlarning nusxasi o'qiladi xolos.
- Faqat Python 3.10+ standart kutubxonasi (qo'shimcha o'rnatish yo'q).
- Raw socket (`SIO_RCVALL`) uchun **administrator** huquqi kerak.

## Ishga tushirish

`start-recorder.bat` ni ikki marta bosing (o'zi administrator huquqini so'raydi), keyin o'yinda
istalgan hab'da market'ni oching. Market ochiq turganda server ~30 soniyada yangilanish yuboradi —
har o'zgarish alohida snapshot bo'lib saqlanadi, o'zgarmaganlari tashlab yuboriladi.

```
[2026-12-05 01:09:05] Хаб «Диа»: 43 item, 331 order saqlandi
```

Hab nomlari o'yindan **o'zi olinadi**: server kirishda (va keyin ham vaqti-vaqti bilan) o'yinchiga
ma'lum hablar ro'yxatini nomlari bilan yuboradi — recorder ruscha nomni (bo'lmasa inglizchasini)
`bases.json` ga yozadi:

```
[2026-12-06 03:26:58] Hab nomi o'yindan olindi: Южный транзит Корды (70a05000-0000-4000-8000-000000000011)
```

Faqat nomsiz hablar nomlanadi. Nomni qo'lda almashtirish (o'yindagi nom ustidan yozilmaydi,
farq qilsa recorder bir marta eslatadi):

```
python recorder.py name-base <base_id> "Хаб «Марекс», Карпо"
```

## Saytga ulash (erz-online.uz)

Narxlar saytdagi **Market** sahifasida (`/market`, kirgan foydalanuvchilar uchun) ko'rinadi.

1. Saytda admin akkaunt bilan Market sahifasini oching → **Recorder ulanishi** → token yarating
   (token faqat bir marta ko'rsatiladi).
2. Shu papkada:

   ```
   python recorder.py site-config --url https://api.erz-online.uz
   ```

   Token so'raladi (ekranda ko'rinmaydi) va `data/site.json` ga yoziladi (git'ga kirmaydi).
3. Oldin yig'ilganlarini yuborish: `python recorder.py sync`.
4. Bundan keyin `start-recorder.bat` har yangi snapshotni o'zi saytga yuboradi. Internet uzilsa
   yuborilmaganlari navbatda qoladi va keyinroq yuboriladi; sayt bir snapshotni ikki marta yozmaydi.

Yuborishni vaqtincha o'chirish: `python recorder.py run --no-push`.

## Buyruqlar

| Buyruq | Vazifasi |
|---|---|
| `python recorder.py run` | jonli yozish (administrator); sayt sozlangan bo'lsa — yuboradi ham |
| `python recorder.py site-config --url <manzil>` | saytga ulash (token so'raladi); argumentsiz — joriy sozlama |
| `python recorder.py sync` | yuborilmagan snapshotlar va omborlarni saytga yuborish |
| `python recorder.py storage` | baza omborlari (o'yin trafigidan), uy bazasi |
| `python recorder.py latest [--base Диа]` | har hab bo'yicha oxirgi narxlar |
| `python recorder.py history Zircon [--base Диа]` | item narx tarixi |
| `python recorder.py export-csv prices.csv` | Excel uchun eksport (best ask/bid + hajm) |
| `python recorder.py import-screenshot data/screenshots/*.json` | skrinshotdan o'qilgan narxlar |
| `python recorder.py pcap file.pcapng` | `pktmon` yozuvidan import (sinov uchun) |

## Ma'lumotlar

`data/market.sqlite3` (git'ga kirmaydi):

- `snapshots` — vaqt (`captured_at`, mahalliy), hab (`base_id`, `base_name`), manba (`capture` / `screenshot`).
- `orders` — har snapshotdagi order'lar: `item_code`, `side` (`ask` = gridda qizil, `bid` = yashil),
  `rank` (0 = eng yaxshi), `price` (₣/kg), `amount_kg`, `owner`, `npc_company`.
- `best_prices` (view) — snapshot × item bo'yicha eng yaxshi ask/bid va umumiy hajm.
- `snapshots.pushed_at` / `push_error` — saytga yuborilgan vaqt yoki sayt rad etgan sababi.
- `base_storage` — har bazaning oxirgi ombori (`items_json`: kod → kg), `complete` (to'liq holat
  ko'rilganmi), `pushed_unix` / `push_error`.
- `meta` — kalit-qiymat holat (`home_base_id` — uy bazasi).
- `data/raw/frames-YYYYMMDD.bin` — hali to'liq o'rganilmagan xabarlar (22 `SCUserBaseInventory`,
  8 `SCInitGameplay`) xom holda: har yozuv `f64 vaqt + u32 uzunlik + baytlar` (LE), kuniga 50 MB gacha.

Skrinshotda faqat eng yaxshi narxlar ko'rinadi, shuning uchun `amount_kg` va `owner` bo'sh.

## Protokol (o'yin 5.23.0)

O'yin (Unity IL2CPP) serverga Socket.IO orqali **shifrlanmagan** WebSocket'da (port 80) ulanadi.
Har hodisa `451-["m",...]` matn freymi + binary freymdan iborat; binary ichida xabarlar ketma-ket
turadi, birinchi bayt — tur raqami. Tur raqamlari `global-metadata.dat` dagi `SC*` klasslar
tartibiga mos (2=`SCPing`, 13=`SCUserInfo`, 33=`SCClanList`, 55=`SCBotExtractionInfo`,
71=`SCMarketBestOrders`). Item ID — metadata'dagi `ItemType` enum indeksi
(`Fed=0, Cred=1, Erzc=2, WasteRock=3, …`). Hab nomlari `SCUserInfo` ichidagi `knownBases`
ro'yxatidan olinadi (uuid + inglizcha nom + ixtiyoriy ruscha nom). Batafsil format: `erz_protocol.py`.

O'yin yangilanganda enum yoki paket tartibi o'zgarishi mumkin — parser noto'g'ri xabarni qabul
qilmaydi (qat'iy tekshiruv), shunchaki hech narsa saqlanmay qoladi. Bunday holda `ITEMS` ro'yxatini
va 71 raqamini metadata'dan qayta olish kerak.

## Baza ombori → saytdagi inventar

Recorder o'yin yuboradigan ombor xabarlarini ham o'qiydi va saytga yuboradi (`/api/market/storage`,
o'sha recorder tokeni bilan). Saytda **Inventar** sahifasida "O'yindagi omborlarim" paneli chiqadi;
**uy bazasi**ning ombori token egasining inventariga avtomatik yoziladi — faqat o'yin kodi bor
itemlar (kodsizlar, ya'ni qo'lda kiritilganlar o'zgarmaydi), miqdor butun kg'gacha pastga yaxlitlanadi.
Inventar kalkulyatori shu ma'lumot bilan "nima yasash mumkin"ni hisoblaydi.

- **Uy bazasi** `SCUserInfo` ichidagi `homeBaseId` dan olinadi (o'yinga kirishda va keyin ham vaqti-vaqti
  bilan keladi) va `data/market.sqlite3` dagi `meta` jadvalida saqlanadi.
- **Ombor xabari** (`SCUserBaseInventory`, tur 22) tuzilishi hali namuna bilan tasdiqlanmagan — parser
  bot yuki xabari (54) ga o'xshatib yozilgan va qat'iy tekshiradi: mos kelmasa hech narsa saqlanmaydi,
  lekin freym `data/raw/` ga yoziladi, keyin tahlil qilib parserni to'g'rilash mumkin.
- Xabar to'liq holat yoki faqat o'zgarishlar (patch) bo'lishi mumkin. Patch'lar oldingi holat ustiga
  yig'iladi; to'liq holat hali ko'rilmagan bo'lsa saytga `partial: true` bilan ketadi va sayt ham
  o'zidagi holat ustiga yozadi (0 kg item olib tashlanadi).
- Ombor xabarini olish uchun recorder ishlab turganda o'yinda ombor oynasini oching yoki bot yukini
  bazaga tushirsin. Ko'rish: `python recorder.py storage`.

## Eslatmalar

- Windows'ning `pktmon` vositasi Wi-Fi'da paketlarning katta qismini tashlab yuboradi — sinov uchun
  ham raw socket rejimi ishonchliroq.
- Server IP'si o'zgarsa: `python recorder.py --server <ip> run`.
- O'yin protokolini tahlil qilish o'yin foydalanish shartlariga zid bo'lishi mumkin; vosita faqat
  shaxsiy foydalanish uchun, serverga hech narsa yubormaydi.

## O'yin katalogi (saytdagi itemlar)

Saytdagi itemlar o'yindagi itemlar bilan **o'yin kodi** (`ItemType` nomi, masalan `MeteoricIron`)
orqali bog'lanadi: market narxlari va keyinchalik ombor ma'lumotlari shu kod bo'yicha itemga tushadi.
O'yindagi barcha itemlarni saytga birdaniga qo'shish uchun:

```
python game_catalog.py --out data/game_catalog.txt
```

Skript `global-metadata.dat` ni Steam kutubxonalaridan o'zi topadi (topolmasa `--metadata <yo'l>`),
`ItemType` enumidan 113 ta itemni oladi (pullar — Fed, Cred, Erzc — tashlab ketiladi) va har birini
ommaviy qo'shish paneli formatida chiqaradi:

```
Meteoric Iron ; RAW ; ; Meteoric Iron ; ; ; MeteoricIron
```

- **Nom** — o'yindagidek: o'yin item nomlarini tarjima qilmaydi, enum nomini so'zlarga ajratadi.
  Ruscha/o'zbekcha nomlarni keyin item sahifasida qo'shish mumkin.
- **Kategoriya** — enumdagi bo'lim bo'yicha: xomashyo `RAW`, materiallar va qurilish bloklari
  `MATERIAL`, butlovchilar va o'q-dorilar `ITEM`, korpus va modullar `MODULE`. Bu kategoriyalar
  maqsad versiyada bo'lishi kerak — bo'lmasa tekshiruvda "noma'lum kategoriya" deb chiqadi.
- O'yin enumi recorder'dagi `erz_protocol.ITEMS` dan farq qilsa, skript ogohlantiradi — bu
  o'yin yangilangani va market item id'larini qayta tekshirish kerakligini bildiradi.

Fayl mazmunini saytdagi item qo'shish sahifasining **Ro'yxatdan** yorlig'iga joylang (itemlar
sayt tepasida tanlangan o'yin versiyasiga qo'shiladi) va avval **Ko'rib chiqish** bilan tekshiring: allaqachon bor nomlar va band kodlar alohida belgilanadi, faqat yangilari qo'shiladi.
Retseptlarni keyin qo'lda kiritasiz.
