// Injected at build time from the root package.json "repository" field.
declare const __REPO_URL__: string;
export const REPO_URL = __REPO_URL__;

export const template = `
<header class="topbar">
  <a class="brand" href="#">PDF <span>Proc</span></a>
  <nav class="languages" aria-label="Language">
    <button data-lang="en">ENG</button><i>|</i><button data-lang="it">ITA</button><i>|</i><button data-lang="ru">RUS</button>
  </nav>
</header>
<main class="shell">
  <section class="intro">
    <div class="eyebrow" data-i18n="eyebrow"></div>
    <h1 data-i18n="title"></h1>
    <p data-i18n="subtitle"></p>
  </section>
  <section class="workspace">
    <div class="panel controls">
      <div class="section-head">
        <h2 data-i18n="document"></h2>
        <span id="fileMeta" class="muted"></span>
      </div>
      <label class="dropzone" id="dropzone" for="fileInput">
        <input id="fileInput" type="file" accept="application/pdf,.pdf" />
        <span class="upload-icon">\u2191</span>
        <strong data-i18n="dropTitle"></strong>
        <span data-i18n="dropSub"></span>
      </label>
      <div id="fileInfo" class="file-info hidden"></div>
      <div class="section-head stamp-head">
        <h2 data-i18n="stampDetails"></h2>
        <span class="muted" data-i18n="fourLines"></span>
      </div>
      <label class="field-label" for="line1" data-i18n="line1"></label>
      <input id="line1" class="text-input" maxlength="100" autocomplete="off" />
      <label class="field-label" for="line2" data-i18n="line2"></label>
      <input id="line2" class="text-input" maxlength="100" autocomplete="off" />
      <label class="field-label" for="line3" data-i18n="line3"></label>
      <input id="line3" class="text-input" maxlength="100" autocomplete="off" />
      <label class="field-label" for="line4" data-i18n="date"></label>
      <div class="date-row">
        <input id="line4" class="text-input" maxlength="40" autocomplete="off" />
        <select id="dateFormat" class="select">
          <option value="DD/MM/YYYY">DD/MM/YYYY</option>
          <option value="DD.MM.YYYY">DD.MM.YYYY</option>
          <option value="YYYY-MM-DD">YYYY-MM-DD</option>
          <option value="MM/DD/YYYY">MM/DD/YYYY</option>
        </select>
      </div>
      <label class="field-label" for="pages" data-i18n="pages"></label>
      <input id="pages" class="text-input" data-i18n-placeholder="pagesPlaceholder" autocomplete="off" />
      <p class="hint" data-i18n="pagesHint"></p>
      <div class="actions">
        <button id="processBtn" class="primary" disabled data-i18n="process"></button>
        <button id="clearBtn" class="secondary" data-i18n="clear"></button>
      </div>
      <div id="status" class="status" role="status" aria-live="polite"></div>
    </div>
    <div class="panel preview-panel">
      <div class="section-head">
        <h2 data-i18n="preview"></h2>
        <span id="pageCounter" class="muted">\u2014</span>
      </div>
      <div class="preview-grid">
        <div class="preview-card">
          <div class="preview-title" data-i18n="original"></div>
          <div class="canvas-wrap">
            <canvas id="originalCanvas"></canvas>
            <div id="originalEmpty" class="empty-preview" data-i18n="originalEmpty"></div>
          </div>
          <div class="pager">
            <button id="prevPage" disabled data-i18n-aria="prevPage">\u2039</button>
            <span id="currentPage">\u2014</span>
            <button id="nextPage" disabled data-i18n-aria="nextPage">\u203a</button>
          </div>
        </div>
        <div class="preview-card">
          <div class="preview-title" data-i18n="stamped"></div>
          <div class="canvas-wrap">
            <canvas id="resultCanvas"></canvas>
            <div id="resultEmpty" class="empty-preview" data-i18n="resultEmpty"></div>
          </div>
          <div class="result-actions">
            <button id="downloadBtn" class="secondary" disabled data-i18n="download"></button>
          </div>
        </div>
      </div>
      <div id="report" class="report hidden"></div>
    </div>
  </section>
  <footer>
    <div class="footer-main">
      <span>PDF Proc</span>
      <div class="footer-links">
        <a href="${REPO_URL}" target="_blank" rel="noopener" data-i18n="sourceCode"></a>
        <a href="${REPO_URL}/blob/main/LICENSE" target="_blank" rel="noopener">License</a>
        <span data-i18n="credits"></span>
      </div>
    </div>
    <div class="legal-notice">
      <span data-i18n="legalNotice"></span>
      <a href="${REPO_URL}/blob/main/LICENSE" target="_blank" rel="noopener" data-i18n="viewLicense"></a>
    </div>
    <p id="privacyNote"></p>
  </footer>
</main>
`;
