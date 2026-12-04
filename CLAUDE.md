# pdf-proc

Новый проект по мотивам PDF Stamping (`~/Devel/External/pdf-stamping`, автор идеи Nadiia Semenova).
Анализ исходника — `docs/pdf-stamping-analysis.md`; устройство — `docs/architecture.md`;
ветки и правила — `CONTRIBUTING.md`; релизы — `RELEASING.md`; изменения — `CHANGES.md`.

## Решения владельца

- Цели: десктоп на Electron и тот же продукт как веб-приложение (фронт + бэк, self-host) (2026-12-04).
- Без Python. Bun везде, где возможно; Node — только рантайм Electron (2026-12-04).
- Лицензия MIT (2026-12-04). Nadiia — будущий мейнтейнер; по запросу репозиторий передаётся ей
  (чек-лист передачи — `RELEASING.md`). Поэтому код не привязан к владельцу: ссылка на репозиторий —
  только `repository.url` в корневом `package.json`, воркфлоу берут `github.repository`, appId нейтральный.
- Зависимости только с лицензиями, совместимыми с MIT (MIT/BSD/Apache/ISC/OFL для шрифтов). AGPL/GPL —
  нельзя (поэтому движок — PDFium, а не MuPDF).
- GitHub: `sergio-fatalist/pdf-proc`, публичный. `dev` — разработка (по умолчанию), `main` — только PR из `dev`
  merge-коммитом. Релиз — только тег `vX.Y.Z` на коммите из `main`; заметки релиза — секция `CHANGES.md`.
- **Команда владельца «выпусти релиз»** = разрешение агенту выполнить весь `RELEASING.md` самому
  (2026-12-04): в `dev` перенести `[Unreleased]` в `[X.Y.Z] - дата` (версию предложить по SemVer из
  содержимого, если не названа), PR `dev → main`, дождаться проверок, смёржить merge-коммитом, поставить
  аннотированный тег на `origin/main`, дождаться воркфлоу Release и проверить релиз. Без этой команды
  в `main` не мёржить и теги не ставить.
- Пользовательские изменения — строкой в `CHANGES.md` в `[Unreleased]` в том же PR.

## Договорённости по коду

- Алгоритм размещения (`packages/core/src/placement.ts`) повторяет `stamper/core.py`; эталон исходника —
  `packages/core/test/fixtures/reference.json`, известные отличия — `KNOWN_DIFFERENCES` в
  `packages/core/test/stamp.test.ts` (сглаживание PDFium). Менять размещение — только осознанно, с правкой
  ожиданий и записью в `CHANGES.md`.
- Отличия от исходника намеренные: текст и графика — в координатах повёрнутой страницы; шрифт штампа —
  Arimo Bold (метрики Helvetica-Bold, кириллица, греческий), подмножество генерирует
  `packages/core/scripts/build-font.ts`.
- `initEngine(wasm)` вызывается один раз в каждом процессе/воркере; wasm передаёт хост
  (Bun: импорт `with { type: "file" }`, Electron: `?asset&asarUnpack`, тесты: `Bun.resolveSync`).
- Код — только ASCII; тексты интерфейса — `packages/ui/src/i18n/*.json`, ошибки ядра — коды (`ErrorCode`).
