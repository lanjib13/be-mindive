# Engine Test Fixtures (Owner: B)

Folder ini menyimpan dataset deterministik untuk unit test Wellbeing Engine (`tests/engine.test.ts`, `tests/personalization.test.ts`) sesuai `PRD-Mindive.md` §14.1:

- `insufficient-data.json` — `< 7` check-in (verifikasi AC-5.2, AC-6.1, AC-7.2)
- `provisional-baseline.json` — `7..13` check-in (verifikasi AC-6.4)
- `active-alert-demo.json` — 26–28 hari dengan median energi 3, MAD 0.5, 4/5 hari terakhir deviasi (`alert`, verifikasi PRD §9.3 & §9.5)
- `high-variability.json` — `MAD > 1.5` (verifikasi penurunan severity satu tingkat, R-08)
- `cooldown-and-escalation.json` — verifikasi cooldown 7 hari & eskalasi `watch` -> `alert` (AC-7.4)
