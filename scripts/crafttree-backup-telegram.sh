#!/usr/bin/env bash
#
# Crafttree prod bazasining backup'ini Telegram'ga yuboradi.
#
# Coolify har kuni 03:30 da bazaning pg_dump nusxasini oladi (scheduled backup, serverda
# 14 nusxa saqlanadi). Bu skript cron orqali 03:45 da ishga tushadi:
#   1. eng yangi nusxani topadi va u bugungi ekanini tekshiradi (MAX_AGE_HOURS);
#   2. pg_restore -l bilan fayl butunligini tekshiradi;
#   3. GPG (AES-256, parol bilan) shifrlaydi — bazada foydalanuvchilar jadvali bor;
#   4. bot orqali shaxsiy chatga yuboradi (Bot API chegarasidan katta bo'lsa — qismlarga bo'lib).
# Biror qadam o'xshamasa, fayl o'rniga ogohlantirish xabari yuboriladi.
#
# Foydalanish:
#   crafttree-backup-telegram           eng yangi backup'ni yuborish (cron)
#   crafttree-backup-telegram --setup   bot, chat va parolni sozlash (interaktiv: ssh -t bilan)
#   crafttree-backup-telegram --test    sinov xabari
#
# O'rnatish va tiklash: docs/backups.md

set -Eeuo pipefail
umask 077

BACKUP_DIR="${BACKUP_DIR:-/data/coolify/backups/databases/root-team-0/crafting-recipe-db-q363ti5ycm6lw4nl2t3y2s86}"
DB_CONTAINER="${DB_CONTAINER:-q363ti5ycm6lw4nl2t3y2s86}"
CONFIG="${CONFIG:-/root/.config/crafttree-backup/telegram.env}"
MAX_AGE_HOURS="${MAX_AGE_HOURS:-6}"
# Bot API bitta faylni 50 MB gacha qabul qiladi; kattasi shu o'lchamdagi qismlarga bo'linadi
PART_BYTES="${PART_BYTES:-$((45 * 1024 * 1024))}"
TG_API="${TG_API:-https://api.telegram.org}"
# Dump butunligini tekshirish buyrug'i (lokal sinovda — oddiy pg_restore)
PG_RESTORE="${PG_RESTORE:-docker exec -i $DB_CONTAINER pg_restore}"

TG_BOT_TOKEN=""
TG_CHAT_ID=""
BACKUP_PASSPHRASE=""
WORK=""
# --setup webhook'ni vaqtincha olib tashlasa — qaytarilishi kerak bo'lgan manzil
WEBHOOK_URL=""

log() { printf '%s %s\n' "$(date '+%F %T')" "$*"; }

cleanup() {
  restore_webhook
  if [[ -n $WORK ]]; then rm -rf -- "$WORK"; fi
}
trap cleanup EXIT
# Ctrl+C, ssh uzilishi yoki kill bilan tugasa ham EXIT trap ishlasin (webhook qaytsin, vaqtinchalik
# fayllar o'chsin) — bash signal bilan o'lganda uni har doim ham chaqirmaydi
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

# Telegram so'rovi. Token URL ichida bo'ladi: uni buyruq satriga (ps) chiqarmaslik uchun
# manzilni curl'ga konfiguratsiya sifatida stdin orqali beramiz.
tg() {
  local method=$1
  shift
  printf 'url = "%s/bot%s/%s"\n' "$TG_API" "$TG_BOT_TOKEN" "$method" |
    curl -sS --config - --retry 3 --retry-delay 10 --connect-timeout 20 --max-time 900 "$@"
}

OK_RE='"ok"[[:space:]]*:[[:space:]]*true'

# So'rov muvaffaqiyatli bo'lsa 0; aks holda javobni (tokensiz) logga yozib 1
tg_ok() {
  local resp
  resp=$(tg "$@") || return 1
  if [[ ! $resp =~ $OK_RE ]]; then
    log "Telegram javobi: ${resp:0:300}"
    return 1
  fi
}

# Bot sayt bilan umumiy: backend ishga tushganda unga webhook o'rnatadi (narx bildirishnomalari),
# webhook bor paytda esa Telegram getUpdates'ni rad etadi (409). --setup chatni aniqlash uchun
# webhook'ni bir necha soniyaga olib tashlaydi va keyin backend kutgan kalit bilan qaytaradi.
# Kalit backend'dagi TelegramBotClient.webhookSecret() bilan bir xil: HMAC-SHA256(kalit=token).
webhook_secret() {
  # Token buyruq satriga (ps) chiqmasin — python'ga muhit o'zgaruvchisi orqali beriladi
  TG_BOT_TOKEN=$TG_BOT_TOKEN python3 -c 'import hashlib, hmac, os
print(hmac.new(os.environ["TG_BOT_TOKEN"].encode(), b"crafttree-telegram-webhook", hashlib.sha256).hexdigest())'
}

restore_webhook() {
  [[ -n $WEBHOOK_URL ]] || return 0
  local url=$WEBHOOK_URL secret
  WEBHOOK_URL=""
  if secret=$(webhook_secret) && tg_ok setWebhook --form-string "url=$url" \
    --form-string "secret_token=$secret" --form-string 'allowed_updates=["message"]'; then
    echo "Sayt webhook'i qaytarildi: $url"
  else
    echo "DIQQAT: sayt webhook'ini qaytarib bo'lmadi ($url). Backend'ni Coolify'da qayta ishga" >&2
    echo "tushiring — u webhook'ni o'zi o'rnatadi. Ungacha saytda Telegram'ni ulash ishlamaydi." >&2
  fi
}

send_text() {
  tg_ok sendMessage --form-string "chat_id=$TG_CHAT_ID" --form-string "text=$1" \
    --form-string "disable_web_page_preview=true"
}

send_file() {
  tg_ok sendDocument --form-string "chat_id=$TG_CHAT_ID" -F "document=@$1" --form-string "caption=$2"
}

alert() {
  log "XATO: $*"
  if [[ -n $TG_BOT_TOKEN && -n $TG_CHAT_ID ]]; then
    send_text "❌ Crafttree backup: $*" || log "ogohlantirishni ham yuborib bo'lmadi"
  fi
}

die() {
  alert "$*"
  exit 1
}

on_error() {
  local code=$? line=$1
  trap - ERR
  set +e
  die "kutilmagan xato (skript qatori $line, kod $code). Log: /var/log/crafttree-backup-telegram.log"
}
trap 'on_error $LINENO' ERR

load_config() {
  if [[ ! -r $CONFIG ]]; then
    log "sozlanmagan: $CONFIG yo'q — avval '$0 --setup' ni ishga tushiring"
    exit 1
  fi
  # shellcheck source=/dev/null
  . "$CONFIG"
  if [[ -z $TG_BOT_TOKEN || -z $TG_CHAT_ID || -z $BACKUP_PASSPHRASE ]]; then
    log "$CONFIG to'liq emas — '$0 --setup' ni qayta ishga tushiring"
    exit 1
  fi
}

run() {
  load_config

  local latest
  latest=$(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'pg-dump-*.dmp' -printf '%T@ %p\n' 2>/dev/null |
    sort -rn | awk 'NR == 1 { sub(/^[^ ]+ /, ""); print }' || true)
  [[ -n $latest ]] || die "backup fayli topilmadi ($BACKUP_DIR). Coolify'dagi backup jadvalini tekshiring."

  local mtime age_h
  mtime=$(stat -c %Y "$latest")
  age_h=$((($(date +%s) - mtime) / 3600))
  ((age_h < MAX_AGE_HOURS)) ||
    die "eng yangi backup $age_h soat oldin olingan — bugungisi bajarilmagan. Coolify'dagi backup jadvalini tekshiring."

  local tables
  tables=$($PG_RESTORE -l <"$latest" 2>/dev/null | grep -c 'TABLE DATA' || true)
  ((tables > 0)) || die "$(basename "$latest") buzilgan: pg_restore uni o'qiy olmadi."

  WORK=$(mktemp -d)
  local stamp out
  stamp=$(date -d "@$mtime" '+%Y-%m-%d_%H%M')
  out="$WORK/crafttree-$stamp.dmp.gpg"
  # pg_dump custom formati allaqachon siqilgan — qayta siqmaymiz
  gpg --batch --yes --quiet --no-symkey-cache --pinentry-mode loopback --passphrase-fd 3 \
    --symmetric --cipher-algo AES256 --compress-algo none --output "$out" "$latest" 3<<<"$BACKUP_PASSPHRASE"

  local size human when caption name
  size=$(stat -c %s "$out")
  human=$(numfmt --to=iec --suffix=B --format='%.1f' "$size")
  when=$(date -d "@$mtime" '+%d.%m.%Y %H:%M')
  caption="🗄 Crafttree backup · $when · $human · $tables ta jadval"
  name=$(basename "$out")

  if ((size <= PART_BYTES)); then
    send_file "$out" "$caption" || die "$name ni Telegram'ga yuborib bo'lmadi."
    log "yuborildi: $name ($human, $tables jadval)"
    return
  fi

  split -b "$PART_BYTES" -d -a 2 "$out" "$out.part"
  local parts=("$out".part*) i=0 p
  for p in "${parts[@]}"; do
    i=$((i + 1))
    send_file "$p" "$caption · qism $i/${#parts[@]}" || die "$name: $i/${#parts[@]}-qismni yuborib bo'lmadi."
  done
  send_text "ℹ️ $name ${#parts[@]} qismga bo'lib yuborildi. Birlashtirish: cat $name.part* > $name" || true
  log "yuborildi: $name ($human, ${#parts[@]} qism, $tables jadval)"
}

test_message() {
  load_config
  send_text "🔔 Crafttree backup: sinov xabari ($(hostname), $(date '+%d.%m.%Y %H:%M'))" ||
    die "sinov xabarini yuborib bo'lmadi"
  log "sinov xabari yuborildi"
}

setup() {
  if [[ ! -t 0 ]]; then
    echo "--setup interaktiv ishlaydi: ssh -t root@<server> $0 --setup" >&2
    exit 1
  fi
  command -v jq >/dev/null || { echo "jq kerak: apt install jq" >&2; exit 1; }

  local answer
  if [[ -e $CONFIG ]]; then
    read -rp "Sozlama allaqachon bor ($CONFIG). Qayta yozilsinmi? [y/N] " answer
    [[ $answer == [yY]* ]] || exit 0
  fi

  echo "1) Telegram'da @BotFather ga /newbot yuborib bot yarating va u bergan tokenni nusxalang."
  read -rsp "Bot tokeni (ekranda ko'rinmaydi): " TG_BOT_TOKEN
  echo
  local me
  if ! me=$(tg getMe) || [[ ! $me =~ $OK_RE ]]; then
    echo "Telegram bu tokenni qabul qilmadi. Tokenni tekshirib, qayta urinib ko'ring." >&2
    exit 1
  fi
  local bot
  bot=$(jq -r '.result.username' <<<"$me")
  echo "Bot: @$bot"

  local hook
  hook=$(tg getWebhookInfo | jq -r '.result.url // empty')
  if [[ -n $hook ]]; then
    command -v python3 >/dev/null || { echo "python3 kerak (webhook kalitini qaytarish uchun)" >&2; exit 1; }
    echo "Bot saytning webhook'ida ishlayapti ($hook)."
    echo "Chatni aniqlash uchun webhook bir necha soniyaga olib tashlanadi va keyin o'zi qaytariladi."
    tg_ok deleteWebhook || { echo "Webhook'ni olib tashlab bo'lmadi." >&2; exit 1; }
    WEBHOOK_URL=$hook
  fi

  echo "2) Telegram'da @$bot ni oching va Start bosing (yoki istalgan xabar yozing), keyin shu yerda Enter bosing."
  read -r answer
  local chat
  chat=$(tg getUpdates | jq -r '[.result[] | (.message // .edited_message // empty) | .chat
      | select(.type == "private")] | last // empty
      | "\(.id)\t\(.first_name // "") \(.last_name // "") (@\(.username // "-"))"')
  # Webhook darhol qaytariladi (xato bo'lsa ham — EXIT trap'da). Shu orada yozilgan xabarlarni
  # Telegram endi saytga yetkazadi, shuning uchun sayt boti ham Start'ga javob berishi mumkin.
  restore_webhook
  if [[ -z $chat ]]; then
    echo "Botga yozilgan xabar topilmadi. Start bosganingizni tekshirib, qayta urinib ko'ring." >&2
    exit 1
  fi
  TG_CHAT_ID=${chat%%$'\t'*}
  read -rp "Backup'lar shu chatga yuboriladi: ${chat#*$'\t'} — to'g'rimi? [Y/n] " answer
  [[ -z $answer || $answer == [yY]* ]] || exit 1

  echo "3) Backup'lar parol bilan shifrlanadi. Uni parollar menejeringizga saqlang:"
  echo "   parol yo'qolsa, Telegram'dagi nusxalarni ochib bo'lmaydi."
  local again
  while :; do
    read -rsp "Parol (kamida 12 belgi): " BACKUP_PASSPHRASE
    echo
    if ((${#BACKUP_PASSPHRASE} < 12)); then
      echo "Juda qisqa."
      continue
    fi
    read -rsp "Parolni takrorlang: " again
    echo
    [[ $BACKUP_PASSPHRASE == "$again" ]] && break
    echo "Mos kelmadi, qaytadan kiriting."
  done

  mkdir -p -m 700 "$(dirname "$CONFIG")"
  {
    printf 'TG_BOT_TOKEN=%q\n' "$TG_BOT_TOKEN"
    printf 'TG_CHAT_ID=%q\n' "$TG_CHAT_ID"
    printf 'BACKUP_PASSPHRASE=%q\n' "$BACKUP_PASSPHRASE"
  } >"$CONFIG.tmp"
  chmod 600 "$CONFIG.tmp"
  mv -f "$CONFIG.tmp" "$CONFIG"

  send_text "✅ Crafttree backup boti ulandi. Har kuni 03:45 da bazaning shifrlangan nusxasi shu yerga keladi; muammo bo'lsa — ogohlantirish." ||
    { echo "Sinov xabarini yuborib bo'lmadi." >&2; exit 1; }
  echo "Sozlandi: $CONFIG"

  read -rp "Eng yangi backup'ni hozir yuborib sinaymizmi? [Y/n] " answer
  if [[ -z $answer || $answer == [yY]* ]]; then
    run
  fi
}

case "${1:-}" in
  "" | --run) run ;;
  --setup) setup ;;
  --test) test_message ;;
  -h | --help) sed -n '2,18p' "$0" ;;
  *)
    echo "noma'lum parametr: $1 (yordam: --help)" >&2
    exit 2
    ;;
esac
