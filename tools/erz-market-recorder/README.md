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

Narx o'zgarmasa ham recorder saytga "market ochiq, narx hali shu" tasdig'ini yuboradi
(`POST /api/market/bases/seen`). Sayt habni **«Онлайн»** deb ko'rsatadi va ochiq sahifalar yangi
narxni WebSocket orqali ~1 soniyada oladi. Saytda shu habning boshqa o'yinchi yuborgan boshqa
narxi turgan bo'lsa, recorder o'zi ko'rgan narxni yangi snapshot sifatida qayta yuboradi.

```
[2026-12-05 01:09:05] Хаб «Диа»: 43 item, 331 order saqlandi
```

### Avtomatik ishga tushirish (Task Scheduler)

Recorder Windows'ga kirganda o'zi, oynasiz va administrator huquqi bilan ishga tushishi uchun
administrator PowerShell'da bir marta:

```
powershell -ExecutionPolicy Bypass -File install-autostart.ps1
```

"ERZ Market Recorder" vazifasi `recorder-service.pyw` ni ishga tushiradi. U recorder'ni kuzatib
turadi: recorder yiqilsa (masalan, tizimga kirganda tarmoq hali tayyor emas) qayta yoqadi, chiqishini
`data/logs/recorder.log` ga yozadi (5 MB dan keyin `recorder.1.log`). Vazifa to'xtatilsa
(`Stop-ScheduledTask -TaskName 'ERZ Market Recorder'`), recorder ham birga to'xtaydi. Olib tashlash:
`install-autostart.ps1 -Uninstall`.

Bir vaqtda faqat bitta `run` ishlaydi: xizmat yoqiq turganda `start-recorder.bat` ochilsa, u
"Recorder allaqachon ishlayapti" deb chiqib ketadi.

Hab nomlari o'yindan **o'zi olinadi**: server kirishda (va keyin ham vaqti-vaqti bilan) o'yinchiga
ma'lum hablar ro'yxatini nomlari bilan yuboradi — recorder ruscha nomni (bo'lmasa inglizchasini)
`bases.json` ga yozadi:

```
[2026-12-06 03:26:58] Hab nomi o'yindan olindi: Южный транзит Корды (70a05000-0000-4000-8000-000000000011)
```

Recorder bilgan nomlar saytga ham alohida yuboriladi — hab snapshotlari nom o'yindan kelishidan
oldin yuborilgan bo'lsa ham, saytda hab nomlanadi. Faqat nomsiz hablar nomlanadi. Nomni qo'lda almashtirish (o'yindagi nom ustidan yozilmaydi,
farq qilsa recorder bir marta eslatadi):

```
python recorder.py name-base <base_id> "Хаб «Марекс», Карпо"
```

## Saytga ulash (erz-online.uz)

Narxlar saytdagi **Market** sahifasida (`/market`, kirgan foydalanuvchilar uchun) ko'rinadi.

1. Saytda Market sahifasini oching → **Recorder ulanishi** → token yarating (token faqat bir marta
   ko'rsatiladi). Token yaratish huquqi adminlarda doim bor, boshqa foydalanuvchiga uni admin beradi
   (pastda — "Boshqa o'yinchilar").
2. Shu papkada:

   ```
   python recorder.py site-config --url https://api.erz-online.uz
   ```

   Token so'raladi (ekranda ko'rinmaydi) va `data/site.json` ga yoziladi (git'ga kirmaydi).
   Eng osoni: tokenni nusxalang va shunchaki Enter bosing — u clipboard'dan olinadi. Joylasangiz
   ham bo'ladi: eski Windows konsolida yashirin maydonga Ctrl+V matn o'rniga ko'rinmas belgi
   yozadi, bunda ham token clipboard'dan olinadi. Token topilmasa, oyna yopilmaydi: token yana
   so'raladi (3 marta).
3. Oldin yig'ilganlarini yuborish: `python recorder.py sync`.
4. Bundan keyin `start-recorder.bat` har yangi snapshotni o'zi saytga yuboradi. Internet uzilsa
   yuborilmaganlari navbatda qoladi va keyinroq yuboriladi; sayt bir snapshotni ikki marta yozmaydi.

Yuborishni vaqtincha o'chirish: `python recorder.py run --no-push`.

## Boshqa o'yinchilar (narxlarni birga yig'ish)

O'yin server market narxini faqat shu habda market oynasini ochgan o'yinchiga yuboradi, oyna esa
botlar habda turgandagina ochiladi. Shuning uchun bitta o'yinchi faqat o'z botlari turgan hablarni
yangilab turadi. Recorder'ni bir nechta o'yinchi ishlatsa, har biri o'z botlari turgan hablarni
qo'shadi — saytda ko'proq hab yangi bo'ladi.

- **Narxlar, hab nomlari va xarita** umumiy: hamma ko'radi. Xarita katakma-katak birlashtiriladi —
  birovning tumani boshqasi ochgan joyni yopib qo'ymaydi.
- **Ombor, botlar yo'li va qazish ko'paytmalari** token egasiniki: boshqalar ko'rmaydi, uy bazasi o'z inventariga tushadi.
- Har snapshotda kim yuborgani yoziladi; admin Market sahifasidagi "Recorder ulanishi" bo'limida
  kim, qachon va qaysi hablarni yuborganini ko'radi. Huquq olinsa, tokenlar darhol ishlamay qoladi.

**Admin:** Пользователи (`/admin/users`) sahifasida foydalanuvchi qatoridagi vilka tugmasi bilan
"Recorder" huquqini bering.

**O'yinchi (Windows, o'yin o'sha kompyuterda):**

1. Python 3.10+ ni o'rnating (python.org, "Add python.exe to PATH" ni belgilang).
2. Saytda Market → **Recorder ulanishi** → **Скачать рекордер** (ZIP) va papkaga oching.
3. O'sha yerda token yarating va nusxalang.
4. Papkadagi `setup.bat` ni ikki marta bosing: administrator huquqi so'raladi, token kiritiladi va
   recorder Windows'ga kirganda o'zi ishga tushadigan qilib o'rnatiladi.
5. O'yinda biror habda marketni oching — narxlar saytda bir daqiqa ichida ko'rinadi.

ZIP'ni CI yig'adi (`git ls-files tools/erz-market-recorder`, `data/` kirmaydi) va frontend bilan
birga `https://erz-online.uz/downloads/erz-market-recorder.zip` da beradi.

## Yangilash

Ishlab turgan recorder yangi kodni faqat qayta ishga tushganda oladi. Yangilashda `data/` ga
tegilmaydi: token (`data/site.json`), yig'ilgan narxlar va loglar saqlanib qoladi.

Buyruqlarni **administrator** PowerShell'da, bitta oynada ketma-ket bajaring (`$dir` keyingi
qadamlarda ishlatiladi):

1. Recorder qaysi papkadan ishlashini aniqlang:

   ```
   $dir = (Get-ScheduledTask -TaskName 'ERZ Market Recorder').Actions[0].WorkingDirectory; $dir
   ```

2. Kodni yangilang:

   - **Git klon** (yo'l `...\crafting-recipe-tree\tools\erz-market-recorder` bilan tugaydi).
     Vazifa shu papkadagi kodni ishlatadi, shuning uchun repo `main` da turishi kerak:
     `git -C $dir status -sb` ning birinchi qatori `## main...origin/main`. Boshqa branch'da
     bo'lsangiz, ishingizni commit qilib, `git switch main` bilan o'ting. Keyin:

     ```
     git -C $dir pull --ff-only origin main
     ```

   - **Saytdan yuklangan ZIP.** Recorder'ni to'xtating, yangi ZIP'ni yuklab, eski fayllar
     ustidan oching (ZIP ichida `data/` yo'q):

     ```
     Stop-ScheduledTask -TaskName 'ERZ Market Recorder'
     Invoke-WebRequest https://erz-online.uz/downloads/erz-market-recorder.zip -OutFile "$env:TEMP\erz-rec.zip" -UseBasicParsing
     Expand-Archive "$env:TEMP\erz-rec.zip" "$env:TEMP\erz-rec" -Force
     Copy-Item "$env:TEMP\erz-rec\erz-market-recorder\*" $dir -Recurse -Force
     ```

3. Qayta ishga tushiring:

   ```
   Stop-ScheduledTask -TaskName 'ERZ Market Recorder'; Start-ScheduledTask -TaskName 'ERZ Market Recorder'
   ```

4. Logni tekshiring:

   ```
   Get-Content "$dir\data\logs\recorder.log" -Tail 15 -Encoding UTF8
   ```

   Hozirgi vaqt bilan `[service] recorder ishga tushirilmoqda` va
   `Saytga yuborish yoqilgan: https://api.erz-online.uz` qatorlari chiqishi kerak.

Administrator huquqi bo'lmasa, `git` buyruqlarini oddiy PowerShell'da bajaring, 3-qadam o'rniga
Windows'dan chiqib qayta kiring — vazifa kirishda yangi kod bilan o'zi ishga tushadi. Recorder
vazifasiz, `start-recorder.bat` bilan ishlatilsa: kodni yangilang, recorder oynasini yoping va
`start-recorder.bat` ni qayta oching (papkasi — `start-recorder.bat` turgan joy).

## Buyruqlar

| Buyruq | Vazifasi |
|---|---|
| `python recorder.py run` | jonli yozish (administrator); sayt sozlangan bo'lsa — yuboradi ham |
| `python recorder.py site-config --url <manzil>` | saytga ulash (token so'raladi); argumentsiz — joriy sozlama |
| `python recorder.py sync` | yuborilmagan snapshotlar, hab nomlari, omborlar, xarita chunklari va botlar yo'lini saytga yuborish |
| `python recorder.py storage` | baza omborlari (o'yin trafigidan), uy bazasi |
| `python recorder.py map` | xarita: chunklar soni, yuborilmaganlari, chegaralar; botlar yo'li nuqtalari |
| `python recorder.py import-map FILE...` | xom freym faylidan (`f64 vaqt + u32 uzunlik + baytlar`) xarita chunklari va botlar yo'lini olish |
| `python recorder.py latest [--base Диа]` | har hab bo'yicha oxirgi narxlar |
| `python recorder.py history Zircon [--base Диа]` | item narx tarixi |
| `python recorder.py export-csv prices.csv` | Excel uchun eksport (best ask/bid + hajm) |
| `python recorder.py import-screenshot data/screenshots/*.json` | skrinshotdan o'qilgan narxlar |
| `python recorder.py pcap file.pcapng` | `pktmon` yozuvidan import (sinov uchun) |

## Ma'lumotlar

`data/market.sqlite3` (git'ga kirmaydi):

- `snapshots` — vaqt (`captured_at`, mahalliy), hab (`base_id`, `base_name`), manba (`capture` / `screenshot`).
- `orders` — har snapshotdagi order'lar: `item_code`, `side` (`ask` = gridda qizil, `bid` = yashil),
  `rank` (0 = eng yaxshi), `price` (₣/kg, dona itemda ₣/dona), `amount_kg` (kg yoki dona — pastga qarang),
  `owner`, `npc_company`.
- `best_prices` (view) — snapshot × item bo'yicha eng yaxshi ask/bid va umumiy hajm.
- `snapshots.pushed_at` / `push_error` — saytga yuborilgan vaqt yoki sayt rad etgan sababi.
- `base_storage` — har bazaning oxirgi ombori (`items_json`: kod → kg yoki dona), `complete` (to'liq holat
  ko'rilganmi), `pushed_unix` / `push_error`.
- `map_chunks` — xaritaning har chunki (`cx`, `cy`, `terrain` / `visible` — 1024 baytdan), `captured_unix`,
  `content_hash` (o'zgarmagan chunk qayta yozilmaydi), `pushed_unix` / `push_error`.
- `bots` — ko'rilgan botlar (`own = 1` — o'yinchining o'zi), `name`.
- `bot_track` — botlar yo'lining nuqtalari (`unix`, `x`, `y` — dunyo hujayrasi, `seg = 1` — yangi bo'lak),
  `pushed` (0 — yuborilmagan, 1 — yuborilgan, 2 — sayt rad etgan). Begona botlarniki 24 soatdan keyin o'chadi.
- `meta` — kalit-qiymat holat (`home_base_id` — uy bazasi, `units` — miqdor birligi versiyasi).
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

**Miqdor birligi.** O'yin har itemni butun son bilan saqlaydi va `ItemProps.pointPos` bo'yicha ko'rsatadi:
xomashyo va materiallar (`WasteRock` … `Fuel`) — kg (son / 100), bloklar, itemlar va modullar
(`Block` … `Jet`) — **dona** (son o'zi). Recorder saytga `units: 2` bilan yuboradi; sayt `units`siz
(eski recorder) kelgan dona itemlarni ×100 qilib tuzatadi. Narx har doim ko'rsatiladigan birlik uchun
(₣/kg yoki ₣/dona). Eski mahalliy yozuvlar `market_db.connect` da bir marta dona soniga o'tkaziladi.

O'yin yangilanganda enum yoki paket tartibi o'zgarishi mumkin — parser noto'g'ri xabarni qabul
qilmaydi (qat'iy tekshiruv), shunchaki hech narsa saqlanmay qoladi. Bunday holda `ITEMS` ro'yxatini
va 71 raqamini metadata'dan qayta olish kerak.

## Baza ombori → saytdagi inventar

Recorder o'yin yuboradigan ombor xabarlarini ham o'qiydi va saytga yuboradi (`/api/market/storage`,
o'sha recorder tokeni bilan). Saytda **Inventar** sahifasida "O'yindagi omborlarim" paneli chiqadi;
**uy bazasi**ning ombori token egasining inventariga avtomatik yoziladi — faqat o'yin kodi bor
itemlar (kodsizlar, ya'ni qo'lda kiritilganlar o'zgarmaydi), miqdor butun kg'gacha (dona itemda — dona) pastga yaxlitlanadi.
Inventar kalkulyatori shu ma'lumot bilan "nima yasash mumkin"ni hisoblaydi.

- **Uy bazasi** `SCUserInfo` ichidagi `homeBaseId` dan olinadi (o'yinga kirishda va keyin ham vaqti-vaqti
  bilan keladi) va `data/market.sqlite3` dagi `meta` jadvalida saqlanadi.
- **Ombor xabari** (`SCUserBaseInventory`, tur 22; o'yin 5.23.0 da namuna bilan tasdiqlangan):
  `22 | uuid4 baza | u8 tur | qiymatlar`. Tur 0 — to'liq holat (`u8 n` + `n × f64`, item indeksi
  bo'yicha zich, n = item soni); tur 1 — o'zgarishlar (`u8 n` + `n × (u8 item, f64)`).
- Barcha bazalarning to'liq omborlari **o'yinga kirishda** `SCInitGameplay` (8) freymi ichida keladi;
  ombor oynasini ochganda yangi xabar kelmaydi. Ya'ni omborni yangilash uchun recorder ishlab turganda
  o'yindan chiqib, qayta kiring. Ko'rish: `python recorder.py storage`.
- Patch'lar oldingi holat ustiga yig'iladi; to'liq holat hali ko'rilmagan bo'lsa saytga `partial: true`
  bilan ketadi va sayt ham o'zidagi holat ustiga yozadi (0 kg item olib tashlanadi). Patch faqat
  recorder biladigan baza uchun qabul qilinadi (bot yuki xabarlaridagi tasodifiy moslik o'tmasin).

## Xarita → saytdagi "Xarita" sahifasi

Botlar yurganda o'yin atrofdagi xarita bo'laklarini yuboradi; recorder ularni saqlaydi va saytga yuboradi
(`/api/market/map/chunks`, o'sha recorder tokeni bilan). Saytda **Xarita** sahifasi chunklarni tog'
jinslari bo'yicha ko'rsatadi: uzoqdan — har chunk asosiy jins rangida, yaqinlashganda — har hujayra.

- **Botlar real vaqtda:** o'z botlaringizning hozirgi joyi va burilish nuqtalari alohida oqimda har ~1 soniyada
  `/api/market/map/bots/live` ga ketadi (turgan bot — har 20 s). Sayt uni bot egasiga WebSocket orqali
  darhol uzatadi: xaritada bot o'yin bilan birga yuradi, «Следить» bilan kamera uning ortidan boradi.
  Yo'lning o'zi (`bot_track`) ~30 soniyada bir yuboriladi. Sayt ishlamasa — kutish 60 s gacha
  uzayadi, o'yin trafigini o'qish to'xtamaydi.
- **Qazish (o'yindagi «Добыча» paneli):** bot qazayotganda o'yin har ~0,4 soniyada `SCBotExtractionInfo`
  (tur 55) yuboradi — tanlanmagan botlar uchun ham: `37 | uuid bot | gathered | missed | lastGather |
  f64 elapsedSec`. Har qiymatlar bloki `u8 n` (0 bo'lishi mumkin) + `n × (u8 item, f64)`; miqdor
  ombordagidek (kg itemda son / 100). `gathered` — seansda yig'ilgani, `missed` — yig'ilmay qolgani,
  `elapsedSec` — seans vaqti. `bot_mining.py` oxirgi 60 soniyadagi o'sishdan har mineralning hozirgi
  tezligini (kg/soat) hisoblaydi, jonli holat bilan `extraction` maydonida ketadi. Saytda bot
  ro'yxatida va xaritada (kursor bilan) hozir qazilayotgan minerallar, Telegram `/bots` da ham.
  Seans tugasa (12 s xabar kelmasa) maydon yuborilmaydi; sayt uni 30 s dan keyin eskirgan deb hisoblaydi.
- **Qazish ko'paytmalari** (`mining_stats.py`): o'yinga kirishda (tur 8) ko'nikmalar darajasi va formulalari,
  har botning bur, korpus va ekstraktorlar ta'siri keladi. O'zgarsa `/api/market/map/mining` ga ketadi va
  xaritadagi hujayra oynasida (o'ng tugma) o'yindagidek «ИТОГО» hisoblanadi. Birinchi ishga tushishda
  saqlangan oxirgi kirish freymidan olinadi — o'yinga qayta kirish shart emas.

- **Chunk xabari** (`SCFieldChunkFullData`, tur 46; odatda 44-tur `SCCameraMove` freymi ichida keladi):
  `2e | u16 cx | u16 cy | 80 08 + 1024 bayt (visible) | 80 08 + 1024 bayt (terrain)`. Chunk 32 × 32
  hujayra; dunyo hujayrasi = `(cx * 32 + i % 32, cy * 32 + i // 32)`.
- Qiymatlar — o'yindagi `Cell` enum kodlari (`Regolith = 17` … `ReactiveSulfide = 31`, `DenseOre = 24`,
  `WaterIce = 27`, `Back = 11` — jinssiz fon, `Protofluid = 45`). `terrain` — geologiya, o'yin uni hali
  ochilmagan joylar uchun ham yuboradi; `visible` — o'yinchi ko'rgan qatlam (`1` = bo'sh joy: tunnel yoki g'or,
  `7` = qorong'ilik, ya'ni hali ko'rilmagan). To'liq ro'yxat — `frontend/src/utils/mapCells.ts`.
  Ochilgan hujayrada `visible` qiymati aniqroq.
- Recorder har chunkning faqat oxirgi holatini saqlaydi; o'zgarmagan chunk qayta yuborilmaydi.
  Sayt ham eskiroq holatni yangisining ustiga yozmaydi.

## Kontraktlar → saytdagi "Контракты" sahifasi

O'yin kontraktlar holatini bitta xabarda yuboradi — `SCContractsState` (tur 28): uchta kompaniya takliflari,
olingan kontrakt (retsept, topshirilgani, muddat, olingan pul), kompaniyalarga kiritilgan kapital, mavsum
vaqtlari va smena bonusi. `contracts.py` uni o'qiydi (to'liq tuzilishi fayl boshida), o'zgarsa
`POST /api/market/contracts` ga ketadi va faqat token egasiga ko'rinadi. Logda:

```
[2026-12-25 02:59:36] Kontraktlar: 3 taklif; olingani: Marex InstallExitCalibration
```

- Tuzilishi o'yin klientidagi `deserialize` dan olingan. O'yin yangilanib o'zgarsa, logda bir marta
  «Kontraktlar xabari o'qilmadi» chiqadi, xom freym esa `data/raw/` da qoladi — shundan tuzatiladi.
- Yangi loyiha, bosqich yoki topshiriq kodi `#40` ko'rinishida ketadi. Nomlari `contracts.py` dagi ro'yxatlar
  oxiriga va 4 tilda `backend/src/main/resources/contracts/names.json` ga qo'shiladi.

## Botlar yo'li → xaritada

Recorder o'z botlaringiz qayerda yurganini yig'adi va saytga yuboradi (`/api/market/map/bots`, o'sha
recorder tokeni bilan, Pusher har daqiqada). Saytdagi **Xarita** sahifasida har bot o'z rangidagi chiziq
(eskiroq qismi xiraroq) va oxirgi joyidagi doira bilan chiqadi; davr — 1 soat … 7 kun. Har kim faqat
o'z tokeni bilan yuborilgan botlarni ko'radi; saytda nuqtalar 30 kun saqlanadi.

- **Joy** — bot ro'yxati patch'i (`SCBotListDynamicPatch`, tur 17; ko'pincha 75-turdagi to'plam freym
  ichida): `11 | u8 n | n × (uuid | 01 | i32 x | i32 y | u8 | f64 × 3 | u8 | u32)` — 55 baytlik yozuv.
  Har bir o'z boti uchun ~1 soniyada keladi, bot kamera ko'rmaydigan joyda bo'lsa ham. Shu xabarda
  bor botlar — o'yinchining o'z botlari. Lekin o'yin oynasi faol bo'lmasa yoki bot turib qolgan bo'lsa
  (masalan, energiyasi tugagan), u haqida soatlab hech narsa kelmasligi mumkin.
- **Kirishdagi ro'yxat** — o'yinga kirishda (8-freym, `SCInitGameplay`) server barcha botlarni bir marta
  yuboradi: `u8 n | n × yozuv`, yozuv patch'dagi bilan bir xil, faqat bayroq 0 bo'lsa ham `x`, `y` bor.
  Recorder shundan har bir ma'lum o'z botining joyi, energiyasi va yukini oladi — saytda kirishdan keyin
  barcha botlar ko'rinadi. Logda: `Kirishda botlar ro'yxati: Bot 0, Bot 1, …`. Recorder o'yinga
  kirishdan oldin ishlab turishi kerak.
- **Yuk ro'yxati** (`SCBotInventory`, tur 54) to'liq holda ham faqat kirishda keladi, keyin — o'zgargan
  itemlar. Recorder o'yin davomida qayta ishga tushsa, oldin yig'ilgan yukni bilmaydi: saytga
  `cargoFull: false` yuboradi va xaritada qiymat «≥» bilan chiqadi. O'yinga qayta kirilsa yoki trum
  bo'shasa — to'g'rilanadi. Trum og'irligi (`cargoKg`) itemlar yig'indisiga teng emas: bo'sh jins va
  metallar (temir, platina, iridiy, rodiy) trumda ~0,35–0,5 vazn bilan sanaladi.
- **Qadam** (`SCChunkingTickUpdateChunkUpdateInfo` ichidagi hodisa, tur 49): `31 00 n 04 u8 | uuid |
  i32 x0 | i32 y0 | 3 | 3 | i32 x1 | i32 y1 | 3 | 3 | f32 qadam vaqti`. Faqat kamera ko'rayotgan
  chunk'lar uchun keladi, lekin har hujayra.
- **Nomlar** — `uuid | u8 uzunlik | UTF-8 nom` (kirishdagi 8-freym, 43 va 51-xabarlar).
- Ikkala manba bitta kuzatuvlar oqimiga qo'shiladi (`bot_tracks.py`): faqat bir to'g'ri chiziqda ketgan
  oraliq nuqtalar tashlanadi (`TOLERANCE = 0.0` — barcha burilishlar saqlanadi), kesma 30 s dan uzun
  bo'lmaydi, bot turib qolsa — kelgan va ketgan vaqti saqlanadi. Bot yetib bora olmaydigan joyda paydo
  bo'lsa yoki uzoq tanaffusdan keyin boshqa joyda ko'rinsa — yangi bo'lak (xaritada tutashtirilmaydi).

## Eslatmalar

- Windows'ning `pktmon` vositasi Wi-Fi'da paketlarning katta qismini tashlab yuboradi — sinov uchun
  ham raw socket rejimi ishonchliroq.
- Server IP'si o'zgarsa: `python recorder.py --server <ip> run`.
- Recorder o'yin serveriga yo'l boradigan tarmoq kartasini tinglaydi va bu yo'lni har 15 soniyada
  qayta tekshiradi. Kompyuter boshqa tarmoqqa o'tsa (Wi-Fi ↔ kabel, VPN) yoki karta uzilib qolsa,
  tinglash o'zi joriy kartaga o'tadi — qayta ishga tushirish shart emas. Logda:
  `Tarmoq kartasi: 192.168.1.10` (boshida), `Tarmoq o'zgardi: … → …` (o'tganda).
- Recorder har daqiqada saytga o'z holatini yuboradi (`/api/market/recorder/heartbeat`): o'yin
  serverga ulanganmi va o'yin trafigi oxirgi marta qachon ko'rilgan. Ulanish Windows'ning lokal TCP
  jadvalidan o'qiladi (`GetTcpTable`) — o'yin serveriga hech narsa yuborilmaydi. O'yin ochiq, lekin
  trafik 10 daqiqadan ko'p ko'rinmasa, sayt token egasiga bildirishnoma yuboradi (Telegram ulangan
  bo'lsa — u yerga ham), trafik qaytganda — "yana ishlayapti". Market sahifasidagi tokenlar
  ro'yxatida har recorder holati ko'rinadi: ishlayapti / o'yinni kutyapti / o'yinni ko'rmayapti /
  aloqa yo'q. Logda 5 daqiqadan keyin: `Diqqat: o'yin serverga ulangan, lekin … o'yin trafigi
  ko'rinmayapti`.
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
