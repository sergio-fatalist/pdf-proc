# pdf-proc

Перенос и развитие PDF Stamping (`~/Devel/External/pdf-stamping`, автор Nadiia Semenova) —
анализ исходника: `docs/pdf-stamping-analysis.md`.

## Решения владельца (2026-12-04)

- Цели: десктоп на Electron и тот же продукт как веб-приложение (фронт + бэк, self-host).
- Без Python. Bun везде, где возможно (пакеты, сервер, тесты, сборка); Node — только где Bun нельзя
  (рантайм Electron).
- Лицензия AGPL-3.0-or-later, копирайт автора исходника сохраняется (производная работа; `mupdf` тоже AGPL).
- GitHub: `sergio-fatalist/pdf-proc`, публичный.
