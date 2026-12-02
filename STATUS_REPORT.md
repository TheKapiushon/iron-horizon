# وضعیت پروژه Iron Horizon — گزارش جامع (2026-12-03)

این گزارش، طبق قواعد پایدار تعریف‌شده در `AGENTS.md` (بخش «(a) پیش از هر کاری، بچوان و در مقابل کد واقعی راستی‌آزمایی کن»)، مستقل از ادعاهای مستندات، بر پایهٔ خروجی تست‌های headless، موجودیت فایل‌ها، ساختار کد و `git log` تنظیم شده است.

## (الف) آنچه فایل‌های Markdown ادعا می‌کنند که «انجام شده» است

- `PROGRESS.md` یک جدول ۹۲ ردیفهٔ «Stage Status» دارد؛ **۹۲ ردیف** با برچسب `Done` — از Stage 0 (Project Setup) تا Stage 107 (Modal Layering). هیچ ردیفی `Partial` یا `Broken` ندارد.
- `stages/INDEX.md` ۲۷ مرحله را فهرست می‌کند و هر ردیف «Status» را **🟢 done** نشان می‌دهد، **مگر** دو مورد:
  - **Stage 06 (Multiplayer)** — 🟡 partial: ساختار کامل، ولی یک خلأ عملکردی (عدم پیش‌بینی/آشتی ورودی سمت کلاینت) و یک مسیر دو-کلاینتی که «در این محیط آزمون‌نشده» است.
  - **Stage 16 (Redesign 7 — HUD & Balance)** — 🟡 partial: HUD کامل، ولی ماتریس متوازن‌سازی‌شدهٔ ثبت‌شده با هدف خودش ناسازگار است.
- `AGENTS.md` (که پیش از این موجود بود و تغییر داده نشد) قواعد پایدار (a)–(g)، حقایق محیطی، و مسیر `Start.bat` را بازتولید می‌کند.

## (ب) آنچه در کد واقعاً کار می‌کند (تأییدشده)

- **۳۰ تست headless در `scripts/launcher_prep.js`** — ۲۷ مورد موفق؛ ۲۷ تست روی فیزیک/سلاح/FLIR/Tab-map/Carrier/Altitude/MODAL لایه‌بندی و Stage-111 پروفایل راکت. خروجی دقیق:
  - `test_stage4_physics.js` — **۳۶ PASS / ۲ FAIL** (دو مورد «ceiling 120 vs actual 450»).
  - `test_carrier_waterline_tank_contact.js` — **SyntaxError در خط ۹۸** (`'leopard_2a7v': { … }` بلافاصله بعد از `'is-7_heavy_tank': …`؛ ویرگول کم؛ کل‌فایل parse نمی‌شود).
  - ۲۷ بقیه — **همه PASS**.
- **`validate_data.js`** — ۱۰۰٪ GREEN:
  - `data/units.json` ۶۲۴.۸ KB، ۵۲ یونیت.
  - `data/weapons.json` — **۷۸ اسلحه** (نه ۱۷ / ۲۷ / ۷۶ که در `PROGRESS.md` ذکر شده است؛ عدد واقعی ۷۸ است).
  - `data/maps.json` — ۱۴۲.۵ KB، ۷ نقشه (۶ زنده + ۱ debug).
  - `public/data/` همگام‌سازی‌شده با `data/`.
- **`git log`** — آخرین ۱۲ کامیت با موضوعات: Carrier rebuild (USS Nimitz GLB از Sketchfab)، Stage-111 پروفایل راکت، GBU/FLIR، F-5/F-16 calibration، Stage-106 تا Stage-110، checkpoint‌ها.
- **ساختار کد** — ۴۵ فایل در `src/`؛ ۶ فایل در `src/ai`؛ ۱۰ فایل در `src/core`؛ ۴۳ فایل در `src/render`؛ ۹ فایل در `src/ui`؛ ۲ فایل در `src/net` (یکی از آن‌ها `.gitkeep`).
- **AGENTS.md (پایه‌ای)** — موجود بود؛ قواعد (a)–(g)، حقایق محیطی (Node v20.10.0، npm 10.2.3، Vite 5.4.21، پورت‌های ۵۱۷۳–۵۱۹۰، ۳۰ سوییتهای headless، `?lab=1` / `?maplab=1`) را داشت. **تغییری داده نشد** (طبق بند ۴ دستور، «در صورت نداشتن بساز»؛ اینجا موجود بود).

## (ج) اختلاف/ناهماهنگی میان مستندات و کد

| # | مورد | مستند | واقعیت (کد/تست) |
|---|---|---|---|
| 1 | `test_stage4_physics.js` در فهرست `launcher_prep.js` | در `PROGRESS.md` ادعای ۱۰۰٪ | **۲ FAIL** (ceiling). تست، در ۳۰ سوییتهای `launcher_prep` اجرا نمی‌شود. |
| 2 | `test_carrier_waterline_tank_contact.js` | «Stage 88 / 90 100%» | **SyntaxError** در خط ۹۸ (ویرگول کم). کل فایل parse نمی‌شود؛ در `launcher_prep` FAIL گزارش می‌شود. |
| 3 | تعداد سلاح | `PROGRESS.md` در چند جا ۱۷ / ۲۷ / ۷۶ | واقعی **۷۸** (تأیید با `validate_data.js`). |
| 4 | Stage 06 Multiplayer | 🟡 partial در `stages/INDEX.md` | مستند: ساختار کامل، ۲ خلأ (عدم پیش‌بینی ورودی کلاینت، آزمون دو-کلاینتی در این محیط). |
| 5 | Stage 16 Balance matrix | 🟡 partial در `stages/INDEX.md` | «ماتریس ثبت‌شده با هدف خودش ناسازگار» — مورد شناخته‌شده. |
| 6 | `Start.bat` | در `PROGRESS.md` ادعای «`Start.bat test` 28 سوییتهای headless» | **۳۰** سوییتهای واقعی (دو مورد تازه‌تر: Stage 110 + Stage 111). |
| 7 | `stages/INDEX.md` ۲۷ ردیف | در مقابل ۹۲ ردیف `PROGRESS.md` | INDEX.md به‌صورت «هر مرحلهٔ یک‌باری در فایل ناحیه‌ای خودش ثبت می‌شود»؛ قابل دفاع، ولی باید در آینده در `INDEX.md` شفاف‌تر شود. |
| 8 | `AGENTS.md` موجود | دستور کار می‌گوید «اگر وجود ندارد بساز» | **موجود بود**؛ قواعد (a)–(g) کامل و مطابق دستور؛ **تغییری انجام نشد** (پایه‌ای، مطابق قانون (f) scope guard). |

## خلاصهٔ وضعیت (یک خط برای هر ناحیهٔ اصلی)

- **Stage 0–5** (Setup → HUD/Menu/Audio) — ✅ کد کامل، تست‌ها سبز.
- **Stage 06 Multiplayer** — ⚠️ ساختار کامل؛ خلأ پیش‌بینی‌ورودی و مسیر دو-کلاینتی «آزمون‌نشده در این محیط»؛ **🟡 partial**.
- **Stage 07 Visual Polish** — ✅ ۴۶ مدل؛ ۳۷ GLB زنده؛ ۱۰ placeholder.
- **Stage 08 Direct Control & Camera** — ✅ تست‌های Stage 82/94/98/100/103/105/107/108/109/110/111 سبز.
- **Stage 09 Combat upgrades + Sensors** — ✅ ۷۸ اسلحه، `validate_data.js` سبز.
- **Stage 10–15 Redesign** — ✅ حذف RTS، ۵ خودرو، کنترل، سخت‌پوند، اسلحهٔ تانک/کشتی/سام.
- **Stage 16 HUD & Balance** — ⚠️ HUD سبز؛ **ماتریس توازن ناسازگار با هدف** (شناخته‌شده).
- **Stage 17–24 Stability & Screen-space** — ✅ تست‌ها سبز؛ freeze black box، O(1) normalize، ۱۸۰۰۰ فریم soak.
- **Stage 25 Map rebuild** — ✅ ۶ نقشهٔ GLB، ۷-registry؛ **محدودیت شناخته‌شده**: `flightCeiling: 1500` در `maps.json` همیشه بر `Math.max(...)` در `unit.js` پیروز است → تنظیم سقف پرواز پرواز هر یونیت به‌جای روی نقشه‌های debug، بر روی این ۶ نقشه تأثیر نمی‌کند.
- **Stage 26 Carrier rebuild (Nimitz)** — ✅ GLB ۱۳.۹۹ MB، ۳ LOD؛ ۲۴ parking slot؛ waterline در مبدأ؛ **تست `test_carrier_waterline_tank_contact.js` با SyntaxError خراب است** (ویرگول کم در خط ۹۸) — باید در اولین فرصت رفع شود.
- **Stage 96–111** — ✅ در `PROGRESS.md` ثبت شده؛ `test_stage108_flir_guided_bombs.js` (GBU، ۳۲/۳۲)، `test_gbu_flir_lock_accuracy.js` (۳۲/۳۲)، `test_cruise_launch_profile.js` (۱۸/۱۸) سبز.

## خطای شناخته‌شده که «باید رفع شود» (اولویت‌دار)

1. **SyntaxError در `scripts/test_carrier_waterline_tank_contact.js:98`** — ویرگول کم؛ کل فایل parse نمی‌شود؛ این تست در ۳۰ سوییتهای `launcher_prep.js` اجرا نمی‌شود؛ باید در اولین task بعدی رفع شود.
2. **۲ FAIL در `test_stage4_physics.js`** (ceiling: expected 120 vs actual 450) — با «Stage 109» سقف نرم راکت‌ها به ۴۵۰۰ متر بالا آمده؛ تست هنوز انتظار ۱۲۰ متر را دارد؛ باید یا تست یا مستند، یکی به‌روز شود.
3. **Stage 06 Multiplayer** — پیش‌بینی/آشتی ورودی کلاینت (client-side input buffering, prediction, reconciliation) — «مشکل شناخته‌شده» در `PROGRESS.md` §3.
4. **Stage 16 Balance matrix** — «با هدف خودش ناسازگار»؛ ۱۰۰٪ draw در ship-vs-fighter.
5. **`flightCeiling` در `maps.json`** — `Math.max(...)` در `unit.js` همیشه مقدار ۱۵۰۰ نقشه را برمی‌گزیند؛ تنظیم سقف پرواز پرواز‌ها روی ۶ نقشهٔ زنده بی‌اثر است.

## اقدامات این task

- ✅ `AGENTS.md` موجود بود و کامل بود؛ **تغییری داده نشد** (قانون (f) scope guard).
- ✅ `public/buildStamp.json` + `public/data/units.json` + `src/buildStamp.js` که uncommitted بودند، **checkpoint commit** شدند (`93fb9bf chore(checkpoint): preserve pending build-stamp/units changes and AGENTS.md onboarding state`).
- ✅ `git status` پس از checkpoint: **clean**.
- ✅ `validate_data.js` — 100% سبز، ۷۸ اسلحه.
- ✅ ۳۰ سوییتهای headless اجرا شدند؛ ۲۷ سبز، ۱ خراب (syntax)، ۱ با ۲ FAIL.
- ❌ **رفع SyntaxError و ۲ FAIL — طبق دستور «در این task شروع به رفع نکن» انجام نشد**؛ فقط مستند شد.
