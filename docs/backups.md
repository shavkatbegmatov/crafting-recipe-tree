# Bazaning backup'lari

Prod bazasi — Coolify'dagi `crafting-recipe-db` (konteyner `q363ti5ycm6lw4nl2t3y2s86`, baza `crafttree`).

| Qatlam | Qachon | Qayerda | Saqlanadi |
|---|---|---|---|
| Coolify scheduled backup | har kuni 03:30 (Toshkent) — Coolify'da `30 22 * * *` (UTC) | serverda: `/data/coolify/backups/databases/root-team-0/crafting-recipe-db-q363ti5ycm6lw4nl2t3y2s86/` | oxirgi 14 ta |
| Telegram'ga nusxa | har kuni 03:45 | bot orqali shaxsiy chatda, GPG (AES-256) bilan shifrlangan | chatda cheksiz |
| Migratsiyadan oldin | Flyway migratsiyali har deploy'dan oldin, qo'lda | `/root/crafttree-backups/pre-*.dump` | o'chirilmaydi |

Server nusxalari xato migratsiya yoki buzilgan ma'lumotdan himoya qiladi; Telegram'dagi nusxa — server yoki diskning o'zi yo'qolganda.

> **Vaqt mintaqasi.** Coolify backup jadvalini instance sozlamasidagi mintaqa (Asia/Tashkent) bo'yicha emas, **server** sozlamasidagi mintaqa bo'yicha hisoblaydi — bu serverda u UTC. Shuning uchun Toshkent 03:30 Coolify'da `30 22 * * *` deb yoziladi. Server mintaqasini o'zgartirmang: u shu serverdagi boshqa loyihalarning jadvallariga ham ta'sir qiladi. `/etc/cron.d` dagi Telegram cron'i esa tizim vaqti (Asia/Tashkent) bo'yicha ishlaydi. Jadvalni o'zgartirsangiz, Telegram skripti eng yangi nusxa 6 soatdan eski bo'lmasligini kutishini unutmang.

## Telegram'ga yuborish

Skript: [`scripts/crafttree-backup-telegram.sh`](../scripts/crafttree-backup-telegram.sh) → serverda `/usr/local/bin/crafttree-backup-telegram`; cron: [`scripts/crafttree-backup-telegram.cron`](../scripts/crafttree-backup-telegram.cron) → `/etc/cron.d/crafttree-backup-telegram`.

Har kuni eng yangi Coolify nusxasini oladi, uning bugungi ekanini va `pg_restore -l` bilan butunligini tekshiradi, shifrlaydi va yuboradi. Fayl 45 MB dan katta bo'lsa (Bot API chegarasi — 50 MB), qismlarga bo'linadi. Biror qadam o'xshamasa, fayl o'rniga ogohlantirish keladi — ya'ni ertalab chatda na fayl, na ogohlantirish bo'lmasa, cron ishlamagan: logni tekshiring.

### Bot ulash (bir marta)

1. Telegram'da [@BotFather](https://t.me/BotFather) ga `/newbot` yuboring, bot nomini kiriting va u bergan **tokenni** nusxalang.
2. Yangi botni oching va **Start** bosing.
3. Kompyuterdan (PowerShell) serverga kirib sozlashni ishga tushiring:

   ```powershell
   ssh -t root@170.168.6.82 /usr/local/bin/crafttree-backup-telegram --setup
   ```

   Skript tokenni (ekranda ko'rinmaydi) so'raydi, chatingizni o'zi topadi va backup parolini ikki marta so'raydi. Sozlamalar `/root/.config/crafttree-backup/telegram.env` ga (faqat root o'qiy oladi) yoziladi, chatga sinov xabari keladi va xohlasangiz eng yangi backup darhol yuboriladi.

**Parolni parollar menejeriga saqlang.** U yo'qolsa, Telegram'dagi nusxalarni ochib bo'lmaydi. Token yoki parolni almashtirish — `--setup` ni qayta ishga tushirish.

**Bot sayt bilan umumiy.** @erz_online_uz_bot saytdagi narx bildirishnomalarini ham yuboradi: backend ishga tushganda botga webhook o'rnatadi (`TELEGRAM_BOT_TOKEN`, README'dagi env jadvali). Webhook bor paytda Telegram chatni aniqlash uchun kerak bo'lgan `getUpdates`'ni rad etadi (409). Shuning uchun `--setup` webhook'ni bir necha soniyaga olib tashlaydi, chatni aniqlagach esa o'sha manzil va backend kutgan kalit bilan qaytaradi. Kalit HMAC-SHA256 bo'lib, unda token kalit vazifasini bajaradi. Skript xato bilan tugasa yoki Ctrl+C bosilsa ham webhook qaytariladi. Shu oraliqda botga yozilgan xabarlarni Telegram keyin saytga yetkazadi, shuning uchun sayt boti ham Start'ga javob berishi mumkin — bu normal. Kunlik yuborishga (`sendDocument`) webhook ta'sir qilmaydi.

Tokenni **almashtirsangiz** (`/revoke`), uni ikki joyda yangilang: `--setup` va Coolify'dagi backend env'i (`TELEGRAM_BOT_TOKEN`). Keyin backend'ni redeploy qiling — webhook kaliti tokendan hosil qilinadi.

### Kundalik ish

```bash
tail -n 20 /var/log/crafttree-backup-telegram.log   # natijalar
crafttree-backup-telegram                           # hozir yuborish
crafttree-backup-telegram --test                    # faqat sinov xabari
```

Coolify nusxalari holati: `scheduled_database_backup_executions` (Coolify bazasi) yoki panelda bazaning **Backups** bo'limi.

### Skriptni yangilash

```bash
scp scripts/crafttree-backup-telegram.sh root@170.168.6.82:/usr/local/bin/crafttree-backup-telegram
scp scripts/crafttree-backup-telegram.cron root@170.168.6.82:/etc/cron.d/crafttree-backup-telegram
ssh root@170.168.6.82 'chmod 700 /usr/local/bin/crafttree-backup-telegram; chmod 644 /etc/cron.d/crafttree-backup-telegram'
```

## Tiklash

### 1. Faylni ochish

Telegram'dan `crafttree-YYYY-MM-DD_HHMM.dmp.gpg` ni yuklab oling. Qismlarga bo'lingan bo'lsa (`.part00`, `.part01`, ...), avval birlashtiring:

```bash
cat crafttree-2026-12-09_0330.dmp.gpg.part* > crafttree-2026-12-09_0330.dmp.gpg
```

Shifrni oching (Windows'da — Git Bash, unda `gpg` bor; parol so'raladi):

```bash
gpg -o crafttree.dmp -d crafttree-2026-12-09_0330.dmp.gpg
pg_restore -l crafttree.dmp | grep -c "TABLE DATA"   # jadvallar soni — fayl butun
```

Server nusxasi (`pg-dump-crafttree-*.dmp`) shifrlanmagan — to'g'ridan-to'g'ri 2- yoki 3-qadamga o'ting.

### 2. Lokal bazaga (ko'rib chiqish uchun, xavfsiz)

```bash
psql -h localhost -U crafting_recipe_user -d crafting_recipe_db -c "CREATE DATABASE crafttree_restore"
pg_restore -h localhost -U crafting_recipe_user -d crafttree_restore --no-owner --no-acl crafttree.dmp
```

### 3. Prod bazaga (mavjud ma'lumotni almashtiradi)

1. **Avval hozirgi holatning nusxasini oling** (pastdagi buyruq, `pre-restore`).
2. Coolify'da backend'ni **Stop** qiling — tiklash paytida yozuv bo'lmasin.
3. Tiklang:

   ```bash
   scp crafttree.dmp root@170.168.6.82:/root/crafttree-restore.dmp
   ssh root@170.168.6.82 'docker exec -i q363ti5ycm6lw4nl2t3y2s86 pg_restore -U postgres -d crafttree --clean --if-exists --no-owner --no-acl < /root/crafttree-restore.dmp'
   ```

4. Backend'ni **Start** qiling va saytni tekshiring; `/root/crafttree-restore.dmp` ni o'chiring.

Qo'lda nusxa (migratsiyadan yoki tiklashdan oldin):

```bash
ssh root@170.168.6.82 'F=/root/crafttree-backups/pre-XXX-$(date +%Y%m%d-%H%M%S).dump; docker exec q363ti5ycm6lw4nl2t3y2s86 pg_dump -U postgres -d crafttree -Fc > "$F" && ls -l "$F"'
```
