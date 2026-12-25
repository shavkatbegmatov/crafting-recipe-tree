# AI agentlar uchun qo'llanma (Claude Code, Gemini CLI va boshqalar)

Bu fayl loyihani boshqa kompyuterdan (masalan, ishxonadan) yoki boshqa agent bilan davom ettirish
uchun yozilgan. Avval shuni o'qing, keyin [README.md](README.md) va `docs/` ni.
Oxirgi yangilanish: **2026-12-25**.

## Muloqot va uslub

- Foydalanuvchiga **o'zbek tilida** (lotin), to'g'ri imlo bilan javob bering. Kod identifikatorlari
  va texnik atamalar asl holicha qoladi. Koddagi izohlar ham o'zbekcha — mavjud uslubga moslang.
- Saytning asosiy auditoriyasi rus tilida; foydalanuvchining sayt tili — `ru`.
- Ish oqimi standart: foydalanuvchi vazifa beradi → siz o'zingiz oxirigacha yetkazasiz (quyida).
  Foydalanuvchi "avtopilot" desa — qaror so'ramang, oqilona standartni tanlang va natijani ayting.

## Loyiha

ERZ Online o'yini uchun yordamchi sayt: retseptlar daraxti, kalkulyator, bozor narxlari (hablar
bo'yicha), narx bildirishnomalari, xarita, chat va boshqalar.

| Qism | Texnologiya | Joyi |
|---|---|---|
| Backend | Spring Boot 3.4, Java 17, Maven (`mvnw`), Flyway, PostgreSQL | `backend/` |
| Frontend | React 18, Vite 5, TypeScript, TanStack Query, i18next (ru, uz, uz-cyr, en) | `frontend/` |
| Recorder | Python: o'yin trafigini **passiv** o'qib, bozor narxlarini saytga yuboradi | `tools/erz-market-recorder/` |
| Ops | Kunlik backup'ni Telegram'ga yuborish skripti | `scripts/`, `docs/backups.md` |

- **Production:** sayt https://erz-online.uz, API https://api.erz-online.uz/api.
- **Coolify paneli:** https://coolify.noesis.uz (domeni `noesis.uz`, `erz-online.uz` emas). Let's Encrypt
  sertifikatini Coolify proksisi (Traefik) o'zi yangilaydi. Ishxonadan ham HTTPS orqali ochiladi,
  eski `IP:8000` esa ishxona tarmog'idan javob bermaydi. Login'ni foydalanuvchi o'zi kiritadi.
  - Ishxona kompyuterida ESET SSL filtri TLS sertifikatini o'zinikiga almashtiradi. Haqiqiy
    sertifikatni tekshirish uchun Certificate Transparency jurnalidan (crt.sh, certspotter) foydalaning.
- Prod'ni tekshirishda Windows'da Git Bash `curl` emas, PowerShell `Invoke-WebRequest` ishlating:
  curl bu yerda yolg'on xato beradi.

## Ish oqimi (har bir vazifa)

1. `main` dan branch oching (`feat/...`, `fix/...`, `docs/...`).
2. O'zgartiring va testlarni lokal ishga tushiring:
   - backend: `cd backend && ./mvnw -q test` (Windows: `mvnw.cmd`);
   - frontend: `cd frontend && npx vitest run && npm run build` (`build` ichida `tsc -b` ham bor).
3. Commit (xabar o'zbekcha, conventional: `feat(scope): ...`). Claude Code bilan ishlanganda commit
   oxirida `Co-Authored-By: Claude ... <noreply@anthropic.com>` qatori, PR tavsifi oxirida
   `🤖 Generated with [Claude Code](https://claude.com/claude-code)` turadi.
4. `gh pr create`, so'ng CI'ni kuting: `gh pr checks <N> --watch`.
   - Backend CI'dagi **"429 Too Many Requests"** (Maven Central) kod xatosi emas — failed job'ni
     qayta ishga tushiring.
5. Squash-merge: `gh pr merge <N> --squash --delete-branch`. Merge va deploy foydalanuvchi
   tomonidan oldindan ruxsat etilgan.
6. `main` CI rasmlarni GHCR'ga yig'adi va Coolify'ga deploy qiladi (~5 daqiqa). Keyin prod'da
   tekshiring: sayt, API va o'zgargan funksiya.

## Qat'iy qoidalar

- **Sirlarni commit qilmang.** `temp/`, `.claude/`, `application-dev.yml`, `.env` gitignore'da.
  Repo **ochiq** (public) — hujjatga ham sir, parol, token yoki shaxsiy ma'lumot yozmang.
- **Parol va tokenlarni o'zingiz kiritmang.** Ularni foydalanuvchi o'zi kiritadi: Coolify env,
  BotFather tokeni, backup paroli va hokazo.
- Lokal test akkauntlarini tasodifiy parol bilan yarating va ishdan keyin o'chiring.
- **Prod bazasiga tegadigan migratsiyadan oldin** serverda `pg_dump` backup oling. Usul
  `docs/backups.md` da. Faqat frontend yoki migratsiyasiz o'zgarishlarga backup shart emas.
- Server umumiy: unda ~10 ta boshqa loyiha bor, xotira tor (7,8 GB).
  - Boshqa loyihalarga tegmang.
  - Server vaqt mintaqasini o'zgartirmang (Coolify jadvallari UTC bo'yicha).
  - Deploylarni ustma-ust qo'ymang.
- Recorder faqat passiv o'qiydi. O'yin serveriga faol so'rov yuboradigan narsa yozmang.
- O'yin versiyasi **5.9.0** bazada ataylab saqlangan (5.23.0 bilan bir xil) — o'chirmang.
- Fayl oxirlari: ko'p fayllar CRLF. `.sh` va `.cron` doim LF (`.gitattributes`).
  Tahrirda mavjud oxirni saqlang.
- Frontend bundle bo'laklarga bo'lingan — asosiy chunk'ni qayta og'irlashtirmang:
  - sahifalar `App.tsx` da `lazy()`; yangi sahifa ham shunday qo'shiladi;
  - brauzer faqat tanlangan tilni yuklaydi, zaxira til yo'q — yangi tarjima kaliti **4 ta tilda
    ham** bo'lishi shart (`src/i18n/locales.test.ts` tekshiradi);
  - animatsiyada `motion.div` emas, `m.div` (`LazyMotion`, `utils/motionFeatures.ts`);
  - `vite.config.ts` dagi `manualChunks` ga faqat ilova ochilishida baribir kerak kutubxonalar.

## Lokal ishga tushirish

- Backend `dev` profili lokal PostgreSQL'ni kutadi. `backend/src/main/resources/application-dev.yml`
  repoda **yo'q** — yangi kompyuterda uni o'zingiz yarating:

  ```yaml
  server:
    port: 8089
  spring:
    datasource:
      url: jdbc:postgresql://localhost:5432/crafting_recipe_db
      username: crafting_recipe_user
      password: <lokal-parol>
    jpa:
      hibernate:
        ddl-auto: validate
    flyway:
      enabled: true
      locations: classpath:db/migration
  ```

  Ishga tushirish: `./mvnw -Dspring-boot.run.profiles=dev spring-boot:run`. Flyway barcha
  migratsiyalarni o'zi qo'llaydi.
- Frontend: `frontend/.env` ichida `VITE_API_URL=http://localhost:8089` qatori bo'lsin, keyin
  `npm run dev`. Vite `/api`, `/uploads` va `/ws` ni backend'ga proksi qiladi.
  - Frontend 5173 dan boshqa portda bo'lsa, backend'ni
    `APP_CORS_ALLOWED_ORIGINS=http://localhost:5173,http://localhost:<port>` bilan ishga tushiring.
    Aks holda "Invalid CORS request" chiqadi.
- Bo'sh bazada bozor hablari bo'lmaydi, bozor sahifasining katta qismi esa chiqmaydi. Test
  ma'lumotini recorder kodi orqali yuboring (`tools/erz-market-recorder/market_db.py` va
  `site_sync.py`): admin test foydalanuvchi → market token → snapshot. Ishdan keyin o'chiring.
- Ko'p tilli UI o'zgarishini eng uzun yorliqlar (RU/UZ) bilan tekshiring — EN qisqa.
- Windows'da backend testlari yoki Tomcat "Unable to establish loopback connection" bilan yiqilsa,
  sabab Java'ning AF_UNIX soketi foydalanuvchi profilidagi Temp'da ishlamasligi (ishxona
  kompyuterida shunday). Yechim — foydalanuvchi env:
  `JDK_JAVA_OPTIONS=-Djdk.net.unixdomain.tmpdir=C:\Windows\Temp`.
- Backend testlari JDK 17 da ishlasin (CI ham shunday). `JAVA_HOME` JDK 25 ga qarasa, kompilyatsiya Lombok
  sabab "cannot find symbol" bilan yiqiladi — shu terminalda `JAVA_HOME` ni JDK 17 ga o'zgartiring.
- Docker bo'lmasa `SmokeIntegrationTest` (Testcontainers) o'tkazib yuboriladi — u CI'da ishlaydi.

## Telegram (2026-12-10 holati)

Bot: **@erz_online_uz_bot**. U ikki vazifani bajaradi:

1. **Sayt bildirishnomalari** (PR #113, #116) — prod'da ishlaydi:
   - token Coolify'dagi backend env'ida (`TELEGRAM_BOT_TOKEN`);
   - egasining akkaunti ulangan, sinov xabari kelgan.

   Kod:
   - backend: `backend/src/main/java/com/crafttree/service/telegram/`, `TelegramController`;
   - migratsiya: `V41__telegram_links.sql`;
   - frontend: `frontend/src/components/market/TelegramConnect.tsx` — narx shartlari yonida
     (bozor, item sahifasi) va profil menyusida (`components/layout/TelegramSection.tsx`).

   Qanday ishlaydi:
   - **Ulash:** sayt bir martalik `t.me/<bot>?start=<token>` havolasini beradi (15 daqiqa amal
     qiladi, bazada faqat SHA-256 xeshi saqlanadi). Foydalanuvchi botda Start bosgach, webhook
     `POST /api/telegram/webhook` chatni akkauntga ulaydi.
   - **Webhook kaliti:** HMAC-SHA256, kalit sifatida token ishlatiladi; alohida env kerak emas.
   - **Yuborish:** `NotificationService.notifyUser` → `TelegramService.onNotification`,
     tranzaksiya commit bo'lgach alohida oqimda. Barcha turlar ketadi (`TelegramTexts.supports`):
     `PRICE_ALERT`, `ROUTE_ALERT` (foydali yo'llar), `ORDER_UNDERCUT` (orderlar raqobati), `CHAT_MENTION` (xabar matni iqtibos sifatida — `params.text`),
     `ACCESS_REQUEST_SUBMITTED/APPROVED/REJECTED`. Yangi tur qo'shilsa — `TelegramTexts` ga
     4 tildagi matnini ham qo'shing, aks holda u Telegram'ga ketmaydi. Profil menyusidagi
     tanlovga (`frontend/src/utils/telegramTypes.ts`) ham guruhini qo'shing.
   - **Turlarni tanlash:** foydalanuvchi profil menyusida («Что присылать») Telegram'ga keraksiz
     turlarni o'chiradi (`PUT /api/telegram/muted`, jadval `telegram_muted_types`). Saytdagi
     bildirishnoma o'zgarmaydi. "O'chirilganlar" saqlanadi — yangi tur sukut bo'yicha yoqilgan.

   Lokal sinov haqiqiy botsiz bajariladi:
   - backend'ni `TELEGRAM_BOT_TOKEN=<soxta>`, `TELEGRAM_API_URL=http://127.0.0.1:<port>` va
     `TELEGRAM_WEBHOOK_URL=...` bilan ishga tushiring, Bot API o'rniga kichik soxta HTTP serverdan
     foydalaning;
   - webhook'ga to'g'ri kalit sarlavhasi bilan update yuboring.
   - Windows'da Git Bash jarayonlari juda sekinlashsa (`mvnw` qotib qoladi), backend'ni PowerShell'dan
     `mvnw.cmd` bilan ishga tushiring. Postgres ulanishi `Read timed out` bersa —
     `SPRING_DATASOURCE_URL=...?sslmode=disable` (pgjdbc SSL javobini atigi 5 s kutadi).
2. **Kunlik backup** (`scripts/crafttree-backup-telegram.sh`, cron 03:45 Toshkent):
   - eng yangi Coolify backup'ini shifrlab, egasining chatiga yuboradi;
   - `--setup` webhook bilan to'qnashmaydi (PR #114): u webhook'ni vaqtincha olib tashlaydi,
     keyin o'zi qaytaradi.

## Faqat uydagi kompyuterda qilinadigan ishlar

Quyidagilar ishxonada mavjud bo'lmasligi mumkin — kerak bo'lsa foydalanuvchiga ayting:

- prod serverga SSH kaliti (migratsiyadan oldingi backup, server loglari, cron/skriptni yangilash);
- lokal baza va undagi haqiqiy dev ma'lumotlari.

Oddiy kod o'zgarishlari (PR → CI → merge → avtomatik deploy) SSH'siz ham to'liq ishlaydi.

## Recorder (uyda ham, ishxonada ham)

- Recorder ikkala kompyuterda o'rnatilgan. U Windows Task Scheduler vazifasi
  («ERZ Market Recorder») sifatida ishlaydi va o'yin trafigini o'qiydi.
- Har kompyuterning o'z tokeni bor. Ikkalasi bir vaqtda ishlasa ham ziddiyat yo'q: har biri
  faqat o'z kompyuteridagi o'yinni ko'radi.
- Ishlab turgan recorder yangi kodni faqat qayta ishga tushganda oladi. `tools/erz-market-recorder/`
  ga tegadigan PR merge bo'lgach, recorder ishlayotgan kompyuterda uni yangilang:
  `git pull`, keyin vazifani qayta ishga tushiring. To'liq yo'riqnoma (git klon yoki ZIP, log
  bilan tekshirish) — [tools/erz-market-recorder/README.md](tools/erz-market-recorder/README.md)
  dagi «Yangilash» bo'limida.
- Vazifa repo papkasidan ishlasa, papka doim `main` da tursin. Branch'da ishlab, `main` ga
  qayting, aks holda recorder qayta ishga tushganda branch kodini oladi.
- Recorder'ni Bash'dan ishga tushirmang. Faqat vazifa orqali, administrator PowerShell'da:
  `Stop-ScheduledTask` / `Start-ScheduledTask -TaskName 'ERZ Market Recorder'`. Log —
  `tools/erz-market-recorder/data/logs/recorder.log`.

## Oxirgi ishlar va ochiq g'oyalar

| PR | Nima |
|---|---|
| #109 | Bazaning kunlik backup'i shifrlangan holda Telegram'ga |
| #110–#112 | CI: Node 24 actionlari, Maven 429 ga chidamlilik, Coolify jadvali UTC bo'yicha |
| #113 | Narx bildirishnomalari Telegram'ga ham |
| #114 | Backup `--setup` sayt webhook'i bilan ishlaydi |
| #116 | Barcha bildirishnoma turlari Telegram'ga ham (chat eslatish, admin arizalari) |
| #117 | Profil menyusida Telegram bo'limi (ulash, sinov xabari, uzish) |
| #118, #119 | Recorder `setup.bat`: token kiritish chidamli — matnda token bo'lmasa (bo'sh Enter, Ctrl+V o'rniga `\x16`) clipboard'dan olinadi, 3 marta qayta so'raladi |
| feat/map-live-bots | Xaritada botlar real vaqtda: recorder `LivePusher` (~2 s) → `POST /api/market/map/bots/live` → `GameBotLiveService` (xotirada, egasiga `/user/queue/map-bots`) → `useLiveBots`. Xarita: relyef, silliq harakat, kuzatish, mini-xarita, masshtab, to'liq ekran |
| #121 | Savdo sahifasida hablarni solishtirish (`/trade?mode=compare`: xulosa + item × hab narx matritsasi) va foydali savdolar (`?mode=deals`: odatdagidan arzon/qimmat, order bilan qayta sotish). Odatiy narx — `GET /api/market/stats` (vaqt bo'yicha og'irlikli mediana, `MarketStatsCalculator`) |
| #122 | Qayta sotish: xarid narxi odatiy bid'dan past olinmaydi ("pastki" 1,00 lik bid'lar), odatiy ask odatiy bid'dan 3 baravardan ko'p bo'lgan "o'lik" kitoblar chiqmaydi (`MAX_FLIP_SPREAD`) |
| #123 | Solishtirish matritsasida "Хабов" va "Разница" item nomidan keyin — 6 ta hab bilan ham surmasdan ko'rinadi |
| #124 | Hablar orasidagi yo'llarda "Только свежие" (`?fresh=1`): yo'llar va reys faqat narxi 6 soatdan yangi hablar orasida. Ombor xulosasida bozor narxi olinmagan bazalardagi itemlar soni ("нет цен на месте") |
| #125 | Eski narxli yo'llar ishonchliligi (`utils/routeRisk.ts`): `/api/market/stats` da og'irliksiz ko'rilgan oraliq (`seenLow/HighAsk/Bid`, `seenHours`); 30 kunda >10% o'zgargan — "колеблется", ≥24 soat kuzatilib o'zgarmagan — "стабильно", aks holda "мало истории". Yo'l ochilganda — narx oralig'i va eng yomon holatdagi foyda. Prod'da tranzit NPC narxlari tashriflar orasida ±30–200% o'zgargan |
| #126 | Craft foydasida "Из разных хабов" (`/profit?cross=1`, `crossHubProfit`): har ingredient eng arzon habda olinadi, mahsulot eng qimmat habda sotiladi. ⇄ belgisi qatnashgan hablar soni, ochilganda ingredient habi va bitta habdagi foyda bilan solishtirish. Tashish hisobga olinmaydi |
| #127 | "Рейс" panelida "Туда и обратно" (`roundTrips`, tanlov `localStorage` `cargo.roundTrip`): ikki hab orasidagi borish va qaytish yuki birga, birinchi reys foydasi qaytish byudjetiga qo'shiladi. Har juft bir marta, foydaliroq tomondan; «откуда» — boshlanish habi |
| #128 | Foydali yo'llar haqida bildirishnoma (`ROUTE_ALERT`, migratsiya `V42__route_alerts.sql`): "Торговля" sahifasida minimal foyda (`/api/route-alerts`). Snapshot kelganda `RouteAlertService` shu habga tegadigan yo'llarni narxi yangi (≤6 soat) hablar orasida hisoblaydi (`RouteFinder` — frontend `tradeRoutes` bilan bir xil), chegaradan foydali yangilari bitta xabarda saytga va Telegram'ga ketadi. Har yo'l haqida bir marta (`route_alert_hits`): chegaradan tushsa yoki 6 soatdan ko'p tasdiqlanmasa — yana xabar |
| #129 | "Торговля" sahifasida «Куда слетать за ценами» (`utils/refreshPlan.ts`, `RefreshPlan`): narxi 6 soatdan eski hablar — ularga tayangan yo'llar foydasi bo'yicha (har item bo'yicha eng yaxshi yo'l), keyin omboringiz bor, lekin bozor narxi olinmagan bazalar — ombor qiymati bo'yicha. Yo'llar va ombor rejimlarida, yig'iladi (`localStorage` `trade.refreshOpen`) |
| #130 | "Рейс"da «Мой склад» (`cargo.useStorage`, sukut bo'yicha yoqilgan): jo'nash habidagi omboringiz ham yuklanadi. Ombordagi tovar pulsiz, lekin joyida sotishdan voz kechiladi (`stockSupply`: joyida olinmaydigan qismi 0, keyin joydagi bid'lar pastidan) — foydasi shundan ortig'i. Bir itemning ombordagisi va sotib olinadigani manzildagi bitta xaridorlar navbatiga tushadi (`matchSupply`); qaytish byudjetiga birinchi reysdagi pul ortig'i (tushum − xarid) qo'shiladi. Faqat bozori bor hablardagi omborlar |
| #131 | "Рейс"da soatiga foyda (`utils/flightTimes.ts`, `FlightTimesEditor`): hablar juftlari orasidagi parvoz vaqti va habda to'xtash (daqiqa) foydalanuvchi tomonidan kiritiladi — bazalarning xaritadagi joyi saytda yo'q. Brauzerda saqlanadi (`trade.flightMinutes`, `trade.stopMinutes`), ikki tomonga bir xil. Reys yonida "≈ … ₣/ч" (borib-qaytishda ikki parvoz + ikki to'xtash); «За час» (`cargo.rankPerHour`) bilan eng yaxshi reys soatiga foyda bo'yicha tanlanadi, vaqti noma'lumlari oxirida |
| #132 | «Мои ордера» (`/trade?mode=orders`, `utils/myOrders.ts`, `OrderWatch`): o'yindagi nik bo'yicha barcha hablardagi orderlaringiz — eng yaxshi narxingiz, boshqalarning eng yaxshisi (NPC ham), oldingizdagi hajm va holat (o'zib ketilgan / teng / eng yaxshi). Nik va bildirishnoma backend'da (`/api/order-watch`, migratsiya `V43__order_watch.sql`). Snapshot kelganda `OrderWatchService` shu habdagi orderlarni tekshiradi (`OrderStanding` — frontend bilan bir xil): kimdir arzonroq sotsa yoki qimmatroq olsa — `ORDER_UNDERCUT` saytga va Telegram'ga (raqib nikisiz). Har order haqida bir marta (`order_watch_hits`): narxingizni o'zgartirsangiz yoki yana eng yaxshi bo'lsa — qaytadan |
| #133 | Telegram'ga qaysi bildirishnomalar ketishini tanlash: profil menyusida «Что присылать» (`TelegramTypes`, 5 guruh — admin arizalarining uch turi bitta belgida), belgi bosilishi bilan saqlanadi. Backend: `PUT /api/telegram/muted`, `GET /api/telegram` da `mutedTypes`, migratsiya `V44__telegram_muted_types.sql`; `TelegramService.onNotification` o'chirilgan turni yubormaydi. Tanlov Telegram uzilsa ham saqlanadi. Narx, yo'l va order panellarida tur o'chirilgan bo'lsa "Telegram подключён" yonida ogohlantirish (`TelegramConnect type=...`) |
| #151 | Botlar qazayotgan minerallar (o'yindagi «Добыча»): recorder `SCBotExtractionInfo` (tur 55, ~0,4 s, `bot_mining.py` — seans jami, yig'ilmay qolgani, 60 s dagi tezlik) → jonli holatda `extraction` → `GameBotLiveService` (30 s dan eskisi tashlanadi, holat «Добыча» shundan). Xaritada `BotMiningInfo` (minerallar, seans taymeri, jadval kg / kg/soat / ≈ ₣/soat) va kursor bilan; Telegram `/bots` da ham. Migratsiyasiz |
| #152 | Minerallar xaritada katalogdagi nom bilan: sputniklar ro'yxati, kon yozuvi, «Ближайшие богатые жилы» va Ctrl+K endi `useItemLabels` (o'yin kodi → sayt tilidagi nom, rasm) orqali. Prod katalogidagi barcha 104 ta itemga o'yindagi ruscha nom (`name`) admin tahriri bilan qo'yilgan: 40 ta xom ashyo/material va 64 ta modul/blok. Manba — IL2CPP metadata'dagi skloneniya jadvallari; bir nechtasi o'yindagi oddiy matndan («Карго», «Криокарго», «Лазерное карго») yoki tavsifdan (Drill2 → «Улучшенный бур»). `nameEn` inglizcha qoladi. O'zbekcha nom ham 104 tasiga qo'yilgan (`nameUz` lotin, `nameUzCyr` kirill): element va mineral nomlari transliteratsiya (Platina, Kvars), umumiy so'zlar tarjima (Suv, Tuz, Olmos, Mis rudasi), kirillda o'zlashma so'zlar ruscha yozilishida (Кварц, Циркон). Yangi itemda `nameUz`/`nameUzCyr` bo'sh qolsa, o'zbekcha interfeys ruscha nomni ko'rsatadi |
| #156 | Code splitting: entry chunk gzip 303 → 48 KB, birinchi render uchun JS 303 → 177 KB. Faqat tanlangan til yuklanadi (i18next backend, `switchLanguage`), framer-motion `LazyMotion` + `m`, chat paneli, Ctrl+K (`LazyCommandPalette`) va STOMP kerak bo'lganda, `manualChunks`: `react` va `vendor`. Layout'da sahifa uchun `Suspense` + `ErrorBoundary inline` — chunk yiqilsa header va menyu qoladi |
| #157 | Header tor ekranlarda (1280–1920) sig'adi, sahifa gorizontal scroll bo'lmaydi. Yozuvlar uzunligi tilga bog'liq, shuning uchun breakpoint emas: `useFitLevel` (`Header.tsx`) nav'ni o'lchab, sig'maguncha yashiradi — kichik sarlavha → qidiruv yozuvi va «Ctrl K» → foydalanuvchi ismi (`UserDropdown compact`) → nav yozuvlari oxiridan bittadan (ikonka va `title` qoladi). Havolalar `NAV_LINKS` massivida — yangi sahifa havolasi shu yerga qo'shiladi. Til tugmalari bitta `LanguageSelector` ga birlashgan (`app.language`) |
| #159 | Telefonda (640 px dan tor, `sm` dan pastda) header sig'adi: logotipdan faqat ikonka qoladi, o'yin versiyasi va til tanlovi login qilinganda header'dan profil menyusiga ko'chadi (`UserDropdown` ichida `PhoneSettings`, `sm:hidden`: til — 4 ta tugma, versiya — `<select>`). Login qilinmaganda til tanlovi header'da qoladi. Bildirishnomalar paneli telefonda `fixed`, ekran kengligida. 640 px va undan kengda o'zgarish yo'q |
| #161 | Bildirishnomalar paneli yotiq telefonda (ekran balandligi 360–412 px) sig'adi: ro'yxat balandligi qat'iy 320 px (`max-h-80`) o'rniga `min(20rem, 100dvh − 9rem)`, «Все уведомления →» ekranda qoladi (header `sticky`, panel ekrandan chiqsa unga surib yetib bo'lmasdi). Profil menyusi ham `100dvh` bilan cheklangan. Tik telefon va desktop'da ro'yxat avvalgidek 320 px |
| #162 | Telefonda (375 px) sahifa tarkibi ekrandan kengaymaydi (`/trade`, `/profit`, `/market`, `/inventory`, item sahifasi 447–619 px gacha kengayardi). Asosiy sabab: `sr-only` (`position: absolute`) positioned bo'lmagan `overflow-x-auto` jadval scroll'idan qochib, sahifani kengaytirardi — `index.css` da `.sr-only { left: 0 }`. Breakpoint'siz grid'larga `grid-cols-1`: aks holda `auto` ustun eng keng kartaga cho'ziladi. Yangi grid ham `grid grid-cols-1 sm:grid-cols-N` deb yozilsin. Item sarlavhasidagi tugmalar va ombor qatorlari — `flex-wrap` |
| #164 | Kraft rejasidagi «Купить» ro'yxati qatori telefonda sig'adi (`CraftPlanPanel`). Item omborda qisman bo'lsa va bozorda narxi topilsa, narx bilan hab («≈ 8 446 ₣ · Хаб «Марекс», Карпо», `shrink-0`) qatordan chiqib sahifani 378 px gacha kengaytirardi, item nomi esa 0 px gacha qisilardi (`/items/208`). Endi qator `flex-wrap`: nom `grow basis-24 min-w-0` (kamida 6rem), narx sig'masa keyingi qatorga o'ngga o'tadi (`ml-auto max-w-full truncate`). Bunday muammo ma'lumotga bog'liq — telefonda tekshirishda item sahifalarini login holatida, hammasini aylanib chiqing |
| #166 | Recorder README'sida «Yangilash» bo'limi: vazifa papkasini aniqlash (`$dir`), git klon (`main` da, `pull --ff-only`) yoki saytdagi ZIP bilan yangilash (`data/` — token saqlanadi), vazifani qayta ishga tushirish va logdan tekshirish; administrator huquqisiz va `start-recorder.bat` bilan ishlatilganda nima qilish. Yuqoridagi «Recorder» bo'limi shunga havola qiladi |
| #168 | Recorder tarmoq o'zgarsa jim qolmaydi: raw socket ishga tushishda o'yin serveriga yo'l boradigan kartaga bog'lanardi va keyin tekshirilmasdi — kompyuter Wi-Fi ↔ kabel/VPN ga o'tsa, 29 soat xatosiz hech narsa yozmagan. Endi `erz_capture.sniff` yo'lni har 15 s (`ROUTE_CHECK_SECONDS`) tekshiradi, karta o'zgarsa yoki socket xato bersa joriy kartada qayta ochadi (darhol buzilaversa — 15 s da bir marta, log to'lmaydi). Logda `Tarmoq kartasi: …` / `Tarmoq o'zgardi: … → …`. Testlar `test_capture.py` (soxta socket va soat), haqiqiy tarmoqda ham sinalgan |
| #169 | Saytda barcha botlar ko'rinadi: bot holati patch'i (tur 17) faqat o'yin oynasi faol va bot "tirik" bo'lganda keladi — turgan yoki energiyasi tugagan botlar kirishdan keyin saytga umuman tushmasdi. Endi recorder o'yinga kirishdagi 8-freymdagi to'liq ro'yxatni ham o'qiydi (`find_init_bot_states`: `u8 n | n × 55 baytlik yozuv`, patch'dan farqi — bayroq 0 bo'lsa ham `x`, `y` bor; ro'yxat to'liq o'qilsagina, faqat ma'lum o'z botlari). Saqlangan 9 ta kirish freymida hammasi o'qildi, joylar keyingi kuzatuvlar bilan aynan mos. Bot ro'yxati faqat kirishda keladi — recorder o'yinga kirishdan oldin ishlab turishi kerak. Prod'da tasdiqlangan: qayta kirishdan keyin logda `Kirishda botlar ro'yxati: Bot 0, …, Bot 4`, xaritada «В реальном времени: 5» (avval 1). Yo'l-yo'lakay: `import-map` da `find_bot_positions` import qilinmagan edi (NameError). Testlar `test_init_bots.py` |
| #172 | Xarita ranglari o'yindagidek (`utils/mapCells.ts`): palitra o'yin skrinshotini recorder bazasidagi chunk'lar bilan ustma-ust qo'yib o'lchangan, skrinshotda uchramagan jinslar — o'yin qoidalaridagi `cellColors` dan (kirish freymi, BGR). **`Cell` kodlari tuzatildi:** enum'da `Unknown` = 0 dan keyin `Empty` = 1 bor, u tushib qolgani uchun hamma nom bitta kodga surilgan edi — to'g'risi: 15 TectonicMass, 16 MetallicCrust, 17 Regolith … 24 DenseOre, 25 SilicateRock, 27 WaterIce, 30 PressurizedIce, 31 ReactiveSulfide, 32–41 bloklar, 44 BackWorn, 45 Protofluid. `visible` da 1 — bo'sh joy (tunnel), 7 — qorong'ilik (Darkness), "ochilmagan" emas. |
| #173 | Backend ham to'g'ri `Cell` kodlarida: kon xabarlari (`TRACKED_ROCKS`), `dominant`/`rocks` faqat hozir **turgan** jinsdan (`GameMapService.standing`), maska `kod - 15` (15..45, Protofluid sig'adi; frontend `MASK_FIRST` bilan birga o'zgaradi). `explored` ustuni endi **bo'sh joy ulushi** (`hollow`: tunnel va g'orlar, %) — ustun va `?mode=explored` nomi eskicha qoldi, saytda «Пустоты» / «Остаток породы». **Birlashtirish tuzatildi:** ilgari `visible` = 1 (bo'sh) "ko'rilmagan" sanalib, qazib olingan joyga eski jins qaytarilardi (prod'da ~1,15 mln hujayra); endi faqat 7 (Darkness) ko'rilmagan. Saqlangan ustunlarni Java migratsiya `V48__Map_chunk_summaries` (Spring bean, `migration/`) qayta hisoblaydi; hujayralarni recorder tuzatadi — yangilangach xaritani bir marta to'liq qayta yuboradi (`market_db.MAP_SEND_VERSION`), har chunk o'z `capturedAt`i bilan. `MERGE_FIXED` dan oldin yozilgan chunk'ga eskiroq holatdagi bo'sh joylar ham olinadi. **Har recorder kompyuterini yangilash kerak** |
| #174 | Xarita yaqindan yorqinroq: #172 dagi ranglar o'yin teksturasining **o'rtachasi** edi, bir tekis hujayrada xira ko'rinardi. Endi har jinsning yaqin rangi ham bor (`CellGroup.near` — skrinshotda o'lchangan yorug' qismi, 70–95-protsentil; o'lchanmaganlari `nearColor`: ×1,4, 200 gacha). Masshtab 2 dan 6 gacha pog'onali o'tadi (`nearLevel`, 4 pog'ona — tile'lar faqat pog'ona almashganda qayta chiziladi). Tunnel, qorong'ilik, uzoq ko'rinish va ajratish o'zgarmagan; legenda yaqin rangda. Yorug' qirra 225 dan oshmaydi (`RIM_MAX`) — muz oqarib ketmaydi |
| #175 | Xaritada hujayra ustida o'yindagi aniq blok nomi («Кварцевый массив (2×2)»), jins nomi ostida, «Руды» — faqat shu blokniki. O'yinda bloklar joyi oldindan belgilangan: 128 × 128 lik takrorlanuvchi jadval (`utils/mapTilingData.ts`, `GameAssembly.dll` dagi `RectsAt` dan) bo'yicha 4×3 → 3×2 → 2×2 → 2×1 tekshiriladi, blok faqat hamma hujayrasi `visible` da shu jins bo'lsa butun (`utils/mapTiling.ts`, chunk chegarasidan ham o'tadi). Ilgari istalgan bir xil to'rtburchak olinardi. Rudalar — kirish freymidagi `lootByShape` dan (`utils/mapDepositInfo.ts`): sulfid 2×2 — молибденит, 3×2 — кобальтит; fosfat 2×2 — трифилит, 3×2 — ксенотим; suv muzida туз 3×2 da; 17–20 va 26 dan faqat `WasteRock`; 30, 31, 45 da yozuv yo'q. Blok nomlari `map.formation.*`, 15 — «Эгидоскала», 16 — «Импактит». O'yin yangilanib nomlar mos kelmay qolsa, jadvalni qayta olish kerak |
| #176 | Telegram'dagi kon xabarida «Реактивный сульфид» va «Сжатый лёд» yonidan rudalar va rasm olib tashlandi (`TelegramTexts.depositRockLabel`, `TelegramItemMediaService.codesForDepositRock`): o'yin qoidalaridagi `lootByShape` va `cellToMainOre` da bu ikki jins yo'q. O'yindagi tavsifda siqilgan muz «источник воды и газа» deyilgan, lekin bu faqat matn. Xabarning o'zi avvalgidek keladi, rasmsiz |
| #177 | Protofluid (45) xabari «boy kon» emas: «Протофлюид: здесь формируется новая порода» (sayt — `MAP_PROTOFLUID_*`, Telegram — `protofluidTitle`), rasmsiz, «Инертные газы»siz. O'yinda u «Проходимое, Некопаемое» (`cellProps`), lekin o'rnida keyin yangi jins paydo bo'ladi: xarita versiyalarida (`game_map_chunk_versions`) yo'qolgan protofluid'ning 82% i jinsga aylangan (shundan 39% i ruda beradigan — углистая, силикат, водяной лёд), 18% i bo'sh qolgan, mediana ~14 soat. `TRACKED_ROCKS` da oxirida turadi — ilgari birinchi bo'lib, yonidagi haqiqiy kon xabarini to'sardi |
| #178 | Xaritada blok o'yindagidek butun belgilanadi (2×2, 3×2, 4×3 — `blockRect`, hover'da oq ramka), o'ng tugmada Chrome menyusi o'rniga o'yindagidek oyna (`MapCellMenu`): blok nomi, joyi, «Проходимое» / «Копаемое» (`cellFlags` — o'yindagi `cellProps`), «Добыча» — «базовый дроп» (`blockDrops` — `lootByShape` ning o'zi: kg va ehtimol). Bot modullari («отбойник», «грануляция», …) hisobga olinmaydi, sayt ularni bilmaydi. «Поставить метку» (yoki L) — belgi faqat saytda, brauzerda saqlanadi (`map.marks`, `utils/mapMarks.ts`), o'yinga tushmaydi. O'ng tugma bilan xarita endi surilmaydi |
| #179 | Hujayra oynasida o'yindagi to'liq hisob: «базовый дроп» → экстракторы → bur (faqat ehtimolga, 100% gacha) → korpus → sputnik bonusi (`rockMining`) → ko'nikmalar → «ИТОГО» (`utils/miningBreakdown.ts`, tartibi `TooltipInstance.makeCell` dagidek). Ko'paytmalar o'yinga kirish freymida keladi: recorder `mining_stats.py` ko'nikma darajasi va `effectLaw` formulasidan ko'paytmani o'zi hisoblaydi (o'yin ham shunday), botlardan `drillMult`, `bodyExtractionMult`, `extractionByItem`; o'zgarsa `POST /api/market/map/mining`, birinchi marta — saqlangan oxirgi kirish freymidan. Saytda har foydalanuvchining o'ziniki (`game_mining_profiles`, migratsiya `V49`, eskirog'i yangisini bosmaydi). O'yin tanlangan botni hisobga oladi, sayt uni bilmaydi: oynada bot tanlanadi, sukut bo'yicha — kuzatilayotgani, bo'lmasa eng yaqini. Ko'paytma kelmagan bo'lsa — avvalgidek bazaviy drop. O'yin skrinshoti bilan aynan mos (0,35 кг 80% / 0,56 кг 100%). Daraja va jihoz o'yin davomida o'zgarganda keladigan 13 va 51-freymlar haqiqiy yozuvda sinalmagan — kirish freymi baribir hammasini yangilaydi |
| #180 | «Ближайшие богатые жилы» da aniq ruda qidiruvi: «Руда» ro'yxati (yoki blok yorlig'i) tanlansa, shu ruda chiqadigan butun bloklar (masalan Родий — faqat металлическая 4×3) botga eng yaqinidan: joyi, yo'nalishi, qachon ko'rilgani; xaritada havorang ramka. Backend `GET /api/market/map/blocks?rock=&shape=&x=&y=&x0..y1` (`MapBlockService`, indekssiz — har so'rovda shu jinsli chunk'lar o'qiladi, eng yaqin 400 tasi). O'yindagi blok jadvali endi ikki joyda: `mapTilingData.ts` va `backend/src/main/resources/map/tiling.b64`; ikkalasi bir xilligini `MapTilingTest` va `mapTiling.golden.test.ts` ushlab turadi. O'yin yangilansa — ikkalasini yangilang |
| #181 | Blokning puldagi qiymati: hujayra oynasida «В деньгах за раз» (`dropsValue`, to'liq hisobdan keyin; narx — #183 dagidek), kon qidiruvida «Выгоднее копать, за раз» — hududdagi jinslarning eng qimmat 6 bloki (`rankedBlocks`), bosilsa shu ruda qidiriladi. Jins mustahkamligi (bir urinish vaqti) noma'lum — shuning uchun «за раз», soatiga emas. Hujayralar hali yuklanayotganda oynada «Приблизьте…» emas, «Загрузка…» |
| #182 | Protofluid o'rnida nima paydo bo'lishi taxmini: hujayra oynasida «Скорее всего здесь появится: …» (`utils/protofluid.ts` — ko'lmak atrofidagi 24 hujayrada turgan jinslar, ulushi ≥15%), sayt va Telegram xabarida ham (`MapDepositAlertService.likelyRocks` — shu chunk'dagi jinslar, `params.likely`). Sabab: o'yinda bir joyda doim bir xil jinslar qayta chiqadi. Prod xarita tarixidagi 51 hodisada yangi jinsning 99% i aytilgan ro'yxatdan chiqqan, aytilgan rudalarning 90% i to'g'ri — lekin bu hodisalarning hammasi Карпо'da, boshqa sputniklarda taxmin hali sinalmagan; aynan qaysi hujayrada qaysi jins chiqishini oldindan bilib bo'lmaydi (~50%), orqa qatlam (`terrain`) ham buni aytmaydi. Recorder README'sidagi eski `Cell` kodlari ham tuzatildi |
| #183 | Blok qiymati («В деньгах за раз», «Выгоднее копать») endi eng yuqori bid bo'yicha emas: shu blokdan 1 000 kg aralash yuk yig'ilib, xaridorlarga birdan sotilgandagi tushum qazishlar soniga bo'linadi (`TRIP_KG`, `saleRevenue` — har mineral uchun eng ko'p tushadigan hab, buyurtma hajmidan ortig'i sotilmaydi). Ilgari Борат 0,15 kg lik 2 279 ₣ bid'i bilan birinchi bo'lib turardi. **Sessiya:** token faqat server rad etsa (401/403) o'chadi; javob bo'lmasa yoki 5xx bo'lsa (deploy, internet uzilishi) sahifa joyida qoladi, «Подключаемся снова…» ko'rsatib o'zi ulanadi (`AuthContext`, `utils/session.ts`). Ilgari deploy paytida ochilgan sahifa foydalanuvchini tizimdan chiqarardi |
| #184 | «Контракты» o'yindan o'zi to'ladi: recorder `contracts.py` `SCContractsState` (tur 28) ni o'qiydi → `POST /api/market/contracts` → `GameContractService` (har foydalanuvchida bitta holat, `game_contract_states`, migratsiya `V50`) → `GET /api/contracts/game`. Sahifada: olingan kontrakt (topshirilgani, muddat, ombor qoplami, zona xaritada), uch kompaniya taklifi yonma-yon — sof foyda va «Выгоднее», kompaniyalar ta'siri, mavsum, smena bonusi (faqat birinchi topshirishni ko'paytiradi). Retsept to'liq topshirilganda mukofot beriladi va kontrakt davom etadi. Muddat eslatmasi (`CONTRACT_DEADLINE`, kaliti `g:<instanceId>`), Telegram `/contracts`, bosh sahifa, Ctrl+K va kalkulyatorda (`?need=ID:MIQDOR,…&for=NOM`) ham bor. Nomlar 4 tilda — `contracts/names.json`. Qo'lda kiritilgan kontraktlar o'z joyida, alohida ro'yxatda. Tuzilishi o'yin klienti kodidan olingan |
| #185 | Baza javob bermasa `JwtAuthFilter` endi 401 emas, 503 (`DATABASE_UNAVAILABLE`) qaytaradi: ilgari bu xato "token yaroqsiz" deb yutilib, sayt foydalanuvchini tizimdan chiqarardi. 503 da sayt #183 dagidek qayta ulanishni kutadi |
| #186 | Bot trumidagi yuk va «Добыча» dagi ₣/soat ham haqiqiy sotuv bo'yicha (#183 dagi hisob, `tripValue` — `utils/miningValue.ts`): yuk — hozir xaridorlar beradigan pul (`botCargoValue`, xaridori yo'q qismi kirmaydi), ₣/soat — shu nisbatda 1 000 kg yig'ib sotilgandagi ulushi. Telegram `/bots` da ham shunday (`MiningSale`, frontend bilan bir xil sonlar ikkala tomondagi testlarda). Eng yuqori bid bo'yicha yuk qiymati 2 baravargacha oshib ketardi |
| #187 | Bot yukining faqat bir qismi ma'lum bo'lsa, xaritada qiymat «≥ … ₣» va ochilganda «Известна только часть груза…». Sabab: o'yin to'liq yuk ro'yxatini faqat kirishda yuboradi, keyin — o'zgarganini; recorder o'yin davomida qayta ishga tushsa, oldin yig'ilganini bilmaydi. Belgini recorder yuboradi (`cargoFull`: kirish yoki bo'sh trumdan keyin `true`), eski recorder'da — `cargoPartial` (`utils/botMining.ts`) trum og'irligidan. **Trum og'irligi itemlar yig'indisi emas**: saqlangan 12 ta kirishda bo'sh jins va metallar (temir, platina, iridiy, rodiy) ~0,35–0,5 vazn bilan chiqdi, shuning uchun «X из Y кг» deb yozilmaydi. Recorder yangilanishi kerak |
| #188 | Kontrakt va takliflarda materiallar qayerdan olinishi (`pickupPlan`, `GamePickup`): «Всё можно взять: …» — qolgan talablarning hammasi birdan yetarli bazalar, zaxirasi ko'pi oldin (3 tagacha, qolgani «+N»). Bunday baza bo'lmasa — «Где взять»: kamroq bazaga boriladigan qilib, qaysi bazadan nima va qancha; material bitta bazada to'liq yetsa, bo'lib olinmaydi. Ilgari baza nomlari faqat kursor ostida edi, telefonda ko'rinmasdi. Baza omborlari kelmagan bo'lsa (faqat qo'lda kiritilgan inventar) — avvalgidek «Всё есть на складе» |
| #189 | Xaritadagi bot yuki ochilganda hamma minerallar ko'rinadi (ko'pi oldin). Ilgari faqat birinchi 8 tasi chiqardi va qolgani borligi aytilmasdi, qiymat esa hammasidan hisoblanardi. Telefonda uzun nom kesilmay, ikkinchi qatorga o'tadi |
| #190 | Bot yukini qaysi habda sotish: yuk ochilganda «Где продать» (`cargoSeller` — `utils/cargoSale.ts`, `BotCargoHubs`) — har habda butun yuk uchun tushum, narxlar yoshi (6 soatdan eskisi sariq) va xaridorsiz qoladigan kg. Yuk yonidagi «≈ … ₣» endi eng foydali **bitta** habdagi tushum: ilgari har mineral o'zi eng qimmat habda sotilgandek qo'shilardi (prod'da 401 778 ₣ o'rniga bitta habda 261 168 ₣), bu summa «По частям в разных хабах: …» qatorida qoldi. «Добыча» dagi ₣/soat va blok qiymati avvalgidek. `MINERALS` ga yo'ldosh ro'yxatida yo'q, lekin bloklardan chiqadigan Rhodium va Cobaltite qo'shildi (`ALL_ORES`) — «цены минералов» jadvalida ular chiqmasdi |
| #191 | Energiyasi tugagan bot haqida xabar bot to'xtagan paytda keladi. O'yin bot holatini (tur 17) faqat o'zgarganda yuboradi: navbatdagi qadamga energiyasi yetmagan bot 1–12 birlik qoldiq bilan qotadi va undan boshqa xabar kelmaydi. Sayt aniq 0 ni kutgani uchun 11 xabardan 9 tasi egasi o'yinga qaytgandagina kelgan. Endi chegara 100 birlik (`BotTelemetryDto.outOfEnergy`, frontend'da `utils/mapBots.ts` — ikkalasi birga o'zgaradi; qazish daqiqasiga ~1000 birlik sarflaydi). Recorder o'zgarmagan: u jim bo'lgan botning oxirgi holatini 20 s ichida o'zi qayta yuboradi (`LIVE_KEEPALIVE`). Xabarda trumdagi yuk ham bor. To'xtagan botning yuki, qiymati va «Нет энергии» belgisi xaritada 24 soat ko'rinadi (`GameBotLiveService.STATE_KEEP`, xotirada — backend qayta ishga tushsa yo'qoladi); Telegram `/bots` jim botni «Добыча» demaydi. «Простой» xabari (`idle`) hamon faqat o'yin holat yuborib turgan botda ishlaydi |

Ochiq g'oyalar (foydalanuvchi hali so'ramagan):

- Hozircha yo'q.
