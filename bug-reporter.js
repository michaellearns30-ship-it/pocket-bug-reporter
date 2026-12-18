/*! Pocket Bug Reporter v1.0.0
 *  One self-contained file. Add it with:
 *  <script src=".../bug-reporter.js" data-game="My Game"></script>
 */
(function () {
  'use strict';

  if (window.BugReporter && window.BugReporter.__pocketBugReporter) return;

  const script = document.currentScript;
  const config = {
    supabaseUrl: 'https://tlkvwteyhlplrnszjhqv.supabase.co',
    supabaseKey: 'sb_publishable_rqTZkbcMU_wDP2Gx3bAlGA_93DZvSr8',
    table: 'workshop_ledger',
    rowId: 'bug-reports',
    cap: 50,
    maxWidth: 640,
    quality: 0.6,
    game: script ? (script.getAttribute('data-game') || '').trim() : '',
  };

  let root = null;
  let ui = null;
  const state = {
    open: false,
    opening: false,
    sending: false,
    type: 'Bug',
    shot: '',
    closeTimer: 0,
    lastFocus: null,
  };

  /* ------------------------------------------------------------------ */
  /* Supabase storage                                                    */
  /* ------------------------------------------------------------------ */

  function apiHeaders(extra) {
    return Object.assign({
      apikey: config.supabaseKey,
      Authorization: 'Bearer ' + config.supabaseKey,
      Accept: 'application/json',
    }, extra || {});
  }

  function tableUrl() {
    return config.supabaseUrl + '/rest/v1/' + encodeURIComponent(config.table);
  }

  function rowUrl(select) {
    return tableUrl() + '?id=eq.' + encodeURIComponent(config.rowId) + (select ? '&select=' + encodeURIComponent(select) : '');
  }

  async function request(url, options) {
    try {
      return await fetch(url, options);
    } catch (_) {
      throw new Error('network error');
    }
  }

  function copyReports(data) {
    const list = data && Array.isArray(data.reports) ? data.reports : [];
    return list
      .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
      .slice(0, config.cap)
      .map((item) => Object.assign({}, item));
  }

  async function readRow() {
    const response = await request(rowUrl('data'), {
      method: 'GET',
      headers: apiHeaders(),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('could not load reports (' + response.status + ')');

    let rows;
    try {
      rows = await response.json();
    } catch (_) {
      throw new Error('server sent a bad reply');
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      return { exists: false, data: { reports: [] } };
    }
    const raw = rows[0] && rows[0].data;
    const data = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    return { exists: true, data: data };
  }

  function reasonFromReply(response, text) {
    let detail = '';
    try {
      const json = JSON.parse(text);
      detail = json.message || json.error_description || json.hint || json.details || '';
    } catch (_) {
      detail = String(text || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    }
    if (response.status === 401 || response.status === 403) {
      return 'server refused (' + response.status + ')';
    }
    if (response.status >= 500) {
      return 'server error (' + response.status + ')';
    }
    detail = String(detail || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    return detail || 'server said ' + response.status;
  }

  function reasonOf(error) {
    const text = String(error && error.message ? error.message : error || 'unknown error');
    return text.replace(/^Not sent:\s*/i, '').replace(/\s+/g, ' ').trim().slice(0, 140) || 'unknown error';
  }

  async function listReports() {
    const row = await readRow();
    return copyReports(row.data);
  }

  async function saveReport(report) {
    let lastError = null;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const row = await readRow();
      const data = Object.assign({}, row.data, {
        reports: [report].concat(copyReports(row.data)).slice(0, config.cap),
      });

      let response;
      let url;
      let method;
      if (row.exists) {
        url = rowUrl();
        method = 'PATCH';
      } else {
        url = tableUrl();
        method = 'POST';
      }

      const body = row.exists
        ? { data: data }
        : { id: config.rowId, data: data };

      response = await request(url, {
        method: method,
        headers: apiHeaders({
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        }),
        body: JSON.stringify(body),
      });

      const text = await response.text();

      if (response.ok) {
        let saved = null;
        try { saved = JSON.parse(text); } catch (_) { saved = null; }

        if (row.exists && Array.isArray(saved) && saved.length === 0) {
          lastError = new Error('report row changed during save');
          continue;
        }
        return { count: data.reports.length };
      }

      if (!row.exists && response.status === 409) {
        lastError = new Error('report row was created at the same time');
        continue;
      }

      throw new Error(reasonFromReply(response, text));
    }

    throw new Error(reasonOf(lastError) || 'could not save report');
  }

  /* ------------------------------------------------------------------ */
  /* Screenshot                                                          */
  /* ------------------------------------------------------------------ */

  const STYLE_PROPS = [
    'display', 'position', 'top', 'right', 'bottom', 'left', 'width', 'height',
    'min-width', 'min-height', 'max-width', 'max-height',
    'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'box-sizing', 'overflow-x', 'overflow-y', 'z-index', 'opacity', 'visibility',
    'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
    'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
    'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
    'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius',
    'background-color', 'background-image', 'background-size', 'background-position', 'background-repeat', 'background-clip',
    'color', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant',
    'line-height', 'letter-spacing', 'text-align', 'text-decoration-line', 'text-decoration-color',
    'text-transform', 'text-shadow', 'white-space', 'word-break', 'overflow-wrap', 'text-overflow', 'vertical-align',
    'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis',
    'align-items', 'align-content', 'align-self', 'justify-content', 'justify-items', 'justify-self',
    'gap', 'row-gap', 'column-gap', 'grid-template-columns', 'grid-template-rows', 'grid-column', 'grid-row', 'order',
    'transform', 'transform-origin', 'box-shadow', 'filter', 'backdrop-filter', 'clip-path',
    'object-fit', 'object-position', 'aspect-ratio', 'float', 'clear',
    'list-style-type', 'list-style-position', 'table-layout', 'border-collapse', 'border-spacing',
    'writing-mode', 'direction',
  ];

  function jpegFromSource(source, sourceWidth, sourceHeight, background) {
    const sw = Number(sourceWidth);
    const sh = Number(sourceHeight);
    if (!(sw > 0) || !(sh > 0)) return '';

    const scale = Math.min(1, config.maxWidth / sw);
    const cw = Math.max(1, Math.round(sw * scale));
    const ch = Math.max(1, Math.round(sh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.fillStyle = background || '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, cw, ch);

    const url = canvas.toDataURL('image/jpeg', config.quality);
    return /^data:image\/jpeg;base64,/.test(url) && url.length > 200 ? url : '';
  }

  function visibleArea(rect) {
    const w = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0));
    const h = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
    return w * h;
  }

  function readableCanvasCandidates() {
    const all = Array.from(document.querySelectorAll('canvas'));
    return all
      .filter((canvas) => {
        if (canvas.width <= 0 || canvas.height <= 0) return false;
        if (root && root.contains(canvas)) return false;
        return visibleArea(canvas.getBoundingClientRect()) > 1200;
      })
      .map((canvas) => ({ canvas: canvas, area: visibleArea(canvas.getBoundingClientRect()) }))
      .sort((a, b) => b.area - a.area)
      .map((item) => item.canvas);
  }

  function copyComputedStyle(source, target) {
    const computed = window.getComputedStyle(source);
    let css = '';
    for (let i = 0; i < STYLE_PROPS.length; i += 1) {
      const name = STYLE_PROPS[i];
      const value = computed.getPropertyValue(name);
      if (value) css += name + ':' + value + ';';
    }
    target.setAttribute('style', css);
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      const timer = window.setTimeout(() => reject(new Error('picture timed out')), 9000);
      image.onload = () => {
        window.clearTimeout(timer);
        resolve(image);
      };
      image.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('picture could not load'));
      };
      image.src = src;
    });
  }

  async function domScreenshot() {
    const width = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1);
    const height = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 1);
    const scrollX = window.scrollX || 0;
    const scrollY = window.scrollY || 0;
    if (!document.body) throw new Error('no page body');

    const docClone = document.documentElement.cloneNode(true);
    const sourceEls = Array.from(document.documentElement.querySelectorAll('*'));
    const cloneEls = Array.from(docClone.querySelectorAll('*'));
    const count = Math.min(sourceEls.length, cloneEls.length);

    for (let i = 0; i < count; i += 1) {
      const source = sourceEls[i];
      const target = cloneEls[i];
      if (!(source instanceof Element) || !(target instanceof Element)) continue;
      if (source.closest && source.closest('#bug-reporter-root')) continue;
      if (source.id === 'bug-reporter-root') continue;

      copyComputedStyle(source, target);

      const tag = source.tagName;
      if (tag === 'INPUT') {
        if (source.type === 'checkbox' || source.type === 'radio') {
          if (source.checked) target.setAttribute('checked', 'checked');
          else target.removeAttribute('checked');
        } else {
          target.setAttribute('value', source.value || '');
        }
      } else if (tag === 'TEXTAREA') {
        target.textContent = source.value || '';
      } else if (tag === 'SELECT') {
        Array.from(target.options).forEach((option, index) => {
          const original = source.options[index];
          if (original && original.selected) option.setAttribute('selected', 'selected');
          else option.removeAttribute('selected');
        });
      } else if (tag === 'CANVAS') {
        const replacement = docClone.ownerDocument.createElement('img');
        replacement.setAttribute('style', target.getAttribute('style') || '');
        replacement.setAttribute('alt', '');
        try {
          replacement.setAttribute('src', source.toDataURL('image/png'));
        } catch (_) {
          replacement.setAttribute('src', 'data:image/gif;base64,R0lGODlhAQABAAAAACw=');
        }
        if (target.parentNode) target.parentNode.replaceChild(replacement, target);
      } else if (tag === 'IMG') {
        if (source.complete && source.naturalWidth > 0) {
          try {
            const side = Math.max(source.naturalWidth, source.naturalHeight);
            const ratio = Math.min(1, 1000 / side);
            const temp = document.createElement('canvas');
            temp.width = Math.max(1, Math.round(source.naturalWidth * ratio));
            temp.height = Math.max(1, Math.round(source.naturalHeight * ratio));
            temp.getContext('2d').drawImage(source, 0, 0, temp.width, temp.height);
            target.setAttribute('src', temp.toDataURL('image/jpeg', 0.72));
          } catch (_) {
            target.removeAttribute('src');
          }
        }
      }
    }

    const bodyClone = docClone.querySelector('body');
    if (!bodyClone) throw new Error('no page body');

    bodyClone.querySelectorAll('script, noscript, iframe, object, embed, #bug-reporter-root').forEach((node) => node.remove());

    const bodyHost = docClone.ownerDocument.createElement('div');
    bodyHost.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    bodyHost.setAttribute('style', bodyClone.getAttribute('style') || '');
    while (bodyClone.firstChild) bodyHost.appendChild(bodyClone.firstChild);

    const bodyXml = new XMLSerializer().serializeToString(bodyHost);
    const pageWidth = Math.max(width, document.documentElement.scrollWidth || 0);
    const rootStyle = window.getComputedStyle(document.documentElement);
    const bodyStyle = window.getComputedStyle(document.body);
    let background = bodyStyle.backgroundColor;
    if (!background || background === 'rgba(0, 0, 0, 0)' || background === 'transparent') {
      background = rootStyle.backgroundColor;
    }
    if (!background || background === 'rgba(0, 0, 0, 0)' || background === 'transparent') {
      background = '#ffffff';
    }

    const html =
      '<div xmlns="http://www.w3.org/1999/xhtml" style="width:' + width + 'px;height:' + height +
      'px;overflow:hidden;position:relative;background:' + background + ';">' +
      '<div style="position:absolute;left:' + (-scrollX) + 'px;top:' + (-scrollY) + 'px;width:' + pageWidth + 'px;">' +
      bodyXml +
      '</div></div>';

    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
      '" viewBox="0 0 ' + width + ' ' + height + '">' +
      '<foreignObject x="0" y="0" width="' + width + '" height="' + height + '">' +
      html +
      '</foreignObject></svg>';

    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    return loadImage(url);
  }

  async function captureBest() {
    const canvases = readableCanvasCandidates();
    for (let i = 0; i < Math.min(canvases.length, 3); i += 1) {
      try {
        const picture = jpegFromSource(canvases[i], canvases[i].width, canvases[i].height, '#10182F');
        if (picture) return picture;
      } catch (_) {
        /* Tainted canvas. Try the next canvas, then the page picture. */
      }
    }

    try {
      const image = await domScreenshot();
      const picture = jpegFromSource(image, image.naturalWidth || image.width, image.naturalHeight || image.height, '#ffffff');
      if (picture) return picture;
    } catch (_) {
      /* No picture is a valid result. The message still sends. */
    }
    return '';
  }

  /* ------------------------------------------------------------------ */
  /* Interface                                                           */
  /* ------------------------------------------------------------------ */

  const ICON_BUG =
    '<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">' +
    '<path d="M9.5 13.5c0-4.5 2.9-7.5 6.5-7.5s6.5 3 6.5 7.5v7c0 3.6-2.7 6.5-6.5 6.5S9.5 24.1 9.5 20.5v-7Z" fill="#FFF7E6" stroke="#172554" stroke-width="2.2"/>' +
    '<path d="M16 7.5V13M10.5 14.5h11M16 14v12.5" stroke="#172554" stroke-width="2.1" stroke-linecap="round"/>' +
    '<path d="M10 11.5 6.8 9.4M22 11.5l3.2-2.1M8.5 17.5H4.2M23.5 17.5h4.3M9 23l-3.1 2.2M23 23l3.1 2.2" stroke="#172554" stroke-width="2.1" stroke-linecap="round"/>' +
    '<circle cx="13.3" cy="10.2" r="1.15" fill="#172554"/><circle cx="18.7" cy="10.2" r="1.15" fill="#172554"/>' +
    '</svg>';

  const ICON_CLOSE =
    '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M4 4l12 12M16 4 4 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';

  const ICON_SEND =
    '<svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><path d="M2.8 9.6 17 3.2l-4.1 13.6-3.7-4.7-6.4-2.5Zm6.4 2.5 7.8-8.9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const ICON_NOPIC =
    '<svg viewBox="0 0 48 36" width="42" height="32" fill="none" aria-hidden="true">' +
    '<rect x="4" y="8" width="40" height="24" rx="5" fill="#FFFDF7" stroke="#172554" stroke-width="2.4"/>' +
    '<circle cx="24" cy="20" r="6" fill="#D9E2FF" stroke="#172554" stroke-width="2.2"/>' +
    '<path d="M8 6l32 26" stroke="#FF5D47" stroke-width="3" stroke-linecap="round"/>' +
    '</svg>';

  const UI_STYLE = `
    :host { all: initial; }
    *, *::before, *::after { box-sizing: border-box; }
    .wrap {
      font-family: ui-rounded, "SF Pro Rounded", "Avenir Next", "Segoe UI", system-ui, -apple-system, sans-serif;
      color: #172554;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
    }
    button, textarea { font: inherit; }
    .fab {
      position: fixed;
      right: max(16px, env(safe-area-inset-right));
      bottom: max(18px, env(safe-area-inset-bottom));
      width: 60px;
      height: 60px;
      padding: 0;
      border: 2.5px solid #172554;
      border-radius: 50%;
      background: #FF5D47;
      color: #172554;
      box-shadow: 0 5px 0 #172554, 0 14px 28px rgba(23, 37, 84, .28);
      display: grid;
      place-items: center;
      cursor: pointer;
      pointer-events: auto;
      touch-action: manipulation;
      -webkit-tap-highlight-color: transparent;
      transition: transform .12s ease, box-shadow .12s ease, background .12s ease;
    }
    .fab svg { width: 33px; height: 33px; display: block; }
    .fab:hover { background: #FF705E; }
    .fab:active { transform: translateY(4px); box-shadow: 0 1px 0 #172554, 0 5px 12px rgba(23, 37, 84, .24); }
    .fab:focus-visible, .close:focus-visible, .type:focus-visible, .btn:focus-visible {
      outline: 3px solid #5B8CFF;
      outline-offset: 3px;
    }
    .fab.busy svg { animation: pbr-wiggle .55s ease-in-out infinite; }
    .fab[disabled] { cursor: wait; }
    @keyframes pbr-wiggle {
      0%, 100% { transform: rotate(-8deg) scale(.96); }
      50% { transform: rotate(8deg) scale(1.04); }
    }
    .scrim {
      position: fixed;
      inset: 0;
      z-index: 1;
      display: flex;
      align-items: flex-end;
      justify-content: center;
      padding: 12px 12px max(12px, env(safe-area-inset-bottom));
      background: rgba(12, 20, 48, .5);
      -webkit-backdrop-filter: blur(2px);
      backdrop-filter: blur(2px);
      opacity: 0;
      visibility: hidden;
      pointer-events: auto;
      transition: opacity .18s ease, visibility .18s ease;
    }
    .scrim.open { opacity: 1; visibility: visible; }
    .sheet {
      width: min(100%, 440px);
      max-height: calc(100vh - 24px);
      max-height: calc(100dvh - 24px);
      overflow-y: auto;
      overscroll-behavior: contain;
      background: #FFFDF7;
      border: 2.5px solid #172554;
      border-radius: 26px;
      box-shadow: 0 8px 0 #172554, 0 26px 60px rgba(9, 17, 44, .36);
      padding: 18px;
      transform: translateY(22px) scale(.98);
      transition: transform .2s cubic-bezier(.2, .9, .3, 1.12);
    }
    .scrim.open .sheet { transform: translateY(0) scale(1); }
    .sheet:focus { outline: none; }
    .head { display: flex; align-items: flex-start; gap: 11px; margin-bottom: 14px; }
    .badge {
      flex: none;
      width: 44px;
      height: 44px;
      display: grid;
      place-items: center;
      border: 2px solid #172554;
      border-radius: 14px;
      background: #FFD34E;
      box-shadow: 0 2px 0 #172554;
      transform: rotate(-4deg);
    }
    .badge svg { width: 29px; height: 29px; display: block; }
    .head-copy { min-width: 0; padding-top: 1px; }
    .head h2 {
      margin: 0;
      font-size: 22px;
      line-height: 1.1;
      font-weight: 850;
      letter-spacing: -.025em;
    }
    .head p {
      margin: 3px 0 0;
      font-size: 12.5px;
      line-height: 1.25;
      font-weight: 650;
      color: #52628F;
      overflow-wrap: anywhere;
    }
    .close {
      flex: none;
      margin-left: auto;
      width: 36px;
      height: 36px;
      padding: 0;
      display: grid;
      place-items: center;
      border: 2px solid #172554;
      border-radius: 50%;
      background: #FFFFFF;
      color: #172554;
      cursor: pointer;
      touch-action: manipulation;
      -webkit-tap-highlight-color: transparent;
    }
    .close:active { transform: translateY(2px); }
    .field-label {
      display: block;
      margin: 0 0 6px 2px;
      font-size: 12.5px;
      font-weight: 800;
      color: #334477;
    }
    .types {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin-bottom: 12px;
    }
    .type {
      appearance: none;
      -webkit-appearance: none;
      border: 2px solid #172554;
      border-radius: 13px;
      background: #FFFFFF;
      color: #172554;
      padding: 9px 6px;
      font-size: 14px;
      font-weight: 800;
      line-height: 1.1;
      box-shadow: 0 2px 0 #172554;
      cursor: pointer;
      touch-action: manipulation;
      -webkit-tap-highlight-color: transparent;
    }
    .type[aria-checked="true"] { transform: translateY(2px); box-shadow: none; }
    .type[data-type="Bug"][aria-checked="true"] { background: #FF5D47; }
    .type[data-type="Idea"][aria-checked="true"] { background: #FFD34E; }
    .type[data-type="Other"][aria-checked="true"] { background: #9CE8C0; }
    .type[disabled] { opacity: .6; cursor: default; }
    textarea {
      display: block;
      width: 100%;
      min-height: 100px;
      resize: vertical;
      border: 2px solid #172554;
      border-radius: 16px;
      background: #FFFFFF;
      color: #172554;
      padding: 12px 13px;
      font-size: 16px;
      line-height: 1.4;
      font-weight: 550;
      box-shadow: inset 0 2px 0 rgba(23, 37, 84, .06);
      -webkit-appearance: none;
      appearance: none;
    }
    textarea::placeholder { color: #7F8DB5; opacity: 1; }
    textarea:focus { outline: 3px solid rgba(91, 140, 255, .55); outline-offset: 1px; border-color: #172554; }
    textarea[disabled] { opacity: .7; }
    .shot {
      display: flex;
      align-items: center;
      gap: 11px;
      margin-top: 12px;
      padding: 8px;
      border: 2px dashed #B4C3EB;
      border-radius: 16px;
      background: #EEF3FF;
    }
    .shot img, .shot-empty {
      flex: none;
      width: 92px;
      height: 62px;
      border: 2px solid #172554;
      border-radius: 10px;
      background: #172554;
      display: block;
    }
    .shot img { object-fit: cover; }
    .shot-empty { display: grid; place-items: center; background: #FFFFFF; }
    .shot-copy { min-width: 0; }
    .shot-copy strong { display: block; font-size: 13px; font-weight: 800; line-height: 1.2; }
    .shot-copy span { display: block; margin-top: 2px; font-size: 12px; line-height: 1.3; font-weight: 600; color: #52628F; }
    .status {
      display: flex;
      align-items: center;
      gap: 7px;
      min-height: 22px;
      margin: 10px 2px 0;
      font-size: 13.5px;
      line-height: 1.25;
      font-weight: 800;
      overflow-wrap: anywhere;
    }
    .status:empty { display: none; }
    .status[data-state="ok"] { color: #087443; }
    .status[data-state="err"] { color: #C5281C; }
    .status[data-state="busy"] { color: #52628F; }
    .status[data-state="ok"]::before {
      content: "✓";
      flex: none;
      width: 19px;
      height: 19px;
      display: grid;
      place-items: center;
      border-radius: 50%;
      background: #14A366;
      color: #FFFFFF;
      font-size: 11px;
      line-height: 1;
    }
    .status[data-state="err"]::before {
      content: "!";
      flex: none;
      width: 19px;
      height: 19px;
      display: grid;
      place-items: center;
      border-radius: 50%;
      background: #FF5D47;
      color: #FFFFFF;
      font-size: 12px;
      line-height: 1;
    }
    .status[data-state="busy"]::before {
      content: "";
      flex: none;
      width: 15px;
      height: 15px;
      border: 2px solid #B4C3EB;
      border-top-color: #172554;
      border-radius: 50%;
      animation: pbr-spin .7s linear infinite;
    }
    @keyframes pbr-spin { to { transform: rotate(360deg); } }
    .actions { display: flex; gap: 10px; margin-top: 12px; }
    .btn {
      min-height: 48px;
      padding: 0 16px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      border: 2.5px solid #172554;
      border-radius: 15px;
      font-size: 16px;
      font-weight: 850;
      line-height: 1;
      color: #172554;
      cursor: pointer;
      touch-action: manipulation;
      -webkit-tap-highlight-color: transparent;
      transition: transform .1s ease, box-shadow .1s ease, opacity .1s ease;
    }
    .cancel { flex: 0 0 96px; background: #FFFFFF; box-shadow: 0 3px 0 #172554; }
    .send { flex: 1; background: #FFD34E; box-shadow: 0 3px 0 #172554; }
    .btn:active:not(:disabled) { transform: translateY(2px); box-shadow: 0 1px 0 #172554; }
    .btn:disabled { opacity: .55; cursor: default; }
    @media (min-width: 720px) {
      .scrim { padding-bottom: 28px; }
      .fab { right: 24px; bottom: 24px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .scrim, .sheet, .fab, .btn { transition: none; }
      .fab.busy svg, .status[data-state="busy"]::before { animation: none; }
    }
  `;

  const UI_MARKUP = `
    <div class="wrap">
      <button class="fab" type="button" aria-label="Report a bug" title="Report a bug">${ICON_BUG}</button>
      <div class="scrim" aria-hidden="true">
        <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="pbr-title" tabindex="-1">
          <div class="head">
            <div class="badge">${ICON_BUG}</div>
            <div class="head-copy">
              <h2 id="pbr-title">Report a bug</h2>
              <p class="context"></p>
            </div>
            <button class="close" type="button" aria-label="Close">${ICON_CLOSE}</button>
          </div>
          <div class="field-label" id="pbr-type-label">Type</div>
          <div class="types" role="radiogroup" aria-labelledby="pbr-type-label">
            <button class="type" type="button" role="radio" aria-checked="true" data-type="Bug">Bug</button>
            <button class="type" type="button" role="radio" aria-checked="false" data-type="Idea">Idea</button>
            <button class="type" type="button" role="radio" aria-checked="false" data-type="Other">Other</button>
          </div>
          <label class="field-label" for="pbr-message">What happened?</label>
          <textarea id="pbr-message" maxlength="2000" rows="4" placeholder="Tell me what went wrong..." autocomplete="off" spellcheck="true"></textarea>
          <div class="shot"></div>
          <div class="status" role="status" aria-live="assertive"></div>
          <div class="actions">
            <button class="btn cancel" type="button">Cancel</button>
            <button class="btn send" type="button">${ICON_SEND}<span class="send-label">Send</span></button>
          </div>
        </section>
      </div>
    </div>
  `;

  function contextLabel() {
    return config.game || window.location.href;
  }

  function setStatus(kind, text) {
    if (!ui) return;
    ui.status.setAttribute('data-state', kind || '');
    ui.status.textContent = text || '';
  }

  function setType(type) {
    state.type = type;
    if (!ui) return;
    ui.typeButtons.forEach((button) => {
      button.setAttribute('aria-checked', button.getAttribute('data-type') === type ? 'true' : 'false');
    });
  }

  function setControlsDisabled(disabled) {
    if (!ui) return;
    ui.close.disabled = disabled;
    ui.cancel.disabled = disabled;
    ui.send.disabled = disabled;
    ui.textarea.disabled = disabled;
    ui.typeButtons.forEach((button) => { button.disabled = disabled; });
  }

  function setSendingLabel(mode) {
    if (!ui) return;
    ui.sendLabel.textContent = mode === 'sending' ? 'Sending…' : mode === 'sent' ? 'Sent' : 'Send';
  }

  function renderShotPreview() {
    if (!ui) return;
    ui.shotBox.replaceChildren();
    if (state.shot) {
      const image = document.createElement('img');
      image.src = state.shot;
      image.alt = 'Screenshot ready to send';
      const copy = document.createElement('div');
      copy.className = 'shot-copy';
      const title = document.createElement('strong');
      title.textContent = 'Picture ready';
      const detail = document.createElement('span');
      const kb = Math.max(1, Math.round((state.shot.length * 0.75) / 1024));
      detail.textContent = kb + ' KB JPEG. It goes with the report.';
      copy.append(title, detail);
      ui.shotBox.append(image, copy);
    } else {
      const empty = document.createElement('div');
      empty.className = 'shot-empty';
      empty.innerHTML = ICON_NOPIC;
      const copy = document.createElement('div');
      copy.className = 'shot-copy';
      const title = document.createElement('strong');
      title.textContent = 'No picture';
      const detail = document.createElement('span');
      detail.textContent = 'The report will still send.';
      copy.append(title, detail);
      ui.shotBox.append(empty, copy);
    }
  }

  function clearCloseTimer() {
    if (state.closeTimer) {
      window.clearTimeout(state.closeTimer);
      state.closeTimer = 0;
    }
  }

  function openSheet(shot) {
    if (!ui) return;
    clearCloseTimer();
    state.shot = shot || '';
    state.sending = false;
    state.open = true;
    state.lastFocus = document.activeElement;
    setType('Bug');
    ui.context.textContent = contextLabel();
    ui.context.title = contextLabel();
    ui.textarea.value = '';
    setStatus('', '');
    setSendingLabel(false);
    setControlsDisabled(false);
    ui.sheet.removeAttribute('aria-busy');
    renderShotPreview();
    ui.scrim.inert = false;
    ui.scrim.setAttribute('aria-hidden', 'false');
    window.requestAnimationFrame(() => {
      if (!ui) return;
      ui.scrim.classList.add('open');
    });
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    window.setTimeout(() => {
      if (ui && state.open && !state.sending && !coarse) ui.textarea.focus({ preventScroll: true });
    }, 80);
  }

  function closeSheet(force) {
    if (!ui || !state.open) return;
    if (state.sending && !force) return;
    clearCloseTimer();
    state.open = false;
    state.sending = false;
    state.opening = false;
    ui.scrim.classList.remove('open');
    ui.scrim.setAttribute('aria-hidden', 'true');
    ui.scrim.inert = true;
    if (ui.fab) {
      ui.fab.classList.remove('busy');
      ui.fab.disabled = false;
      ui.fab.removeAttribute('aria-busy');
    }
    const focusTarget = state.lastFocus && typeof state.lastFocus.focus === 'function' ? state.lastFocus : ui.fab;
    try { focusTarget.focus({ preventScroll: true }); } catch (_) { /* The old focus target may be gone. */ }
  }

  async function handleFabClick() {
    if (!ui || state.opening || state.open) return;
    state.opening = true;
    ui.fab.classList.add('busy');
    ui.fab.disabled = true;
    ui.fab.setAttribute('aria-busy', 'true');

    let shot = '';
    try { shot = await captureBest(); } catch (_) { shot = ''; }

    state.opening = false;
    if (!ui) return;
    ui.fab.classList.remove('busy');
    ui.fab.disabled = false;
    ui.fab.removeAttribute('aria-busy');
    openSheet(shot);
  }

  async function handleSend() {
    if (!ui || state.sending) return;
    const message = ui.textarea.value.trim();
    if (!message) {
      setStatus('err', 'Not sent: add a message first.');
      ui.textarea.focus({ preventScroll: true });
      return;
    }

    const report = {
      at: new Date().toISOString(),
      type: state.type,
      message: message,
      game: config.game || window.location.href,
      url: window.location.href,
      shot: state.shot || '',
    };

    state.sending = true;
    clearCloseTimer();
    setStatus('busy', 'Sending');
    setSendingLabel('sending');
    setControlsDisabled(true);
    ui.sheet.setAttribute('aria-busy', 'true');

    try {
      const result = await saveReport(report);
      setStatus('ok', 'Sent');
      setSendingLabel('sent');
      ui.sheet.removeAttribute('aria-busy');
      window.dispatchEvent(new CustomEvent('bugreporter:sent', {
        detail: { report: report, count: result && result.count ? result.count : 0 },
      }));
      state.closeTimer = window.setTimeout(() => { closeSheet(true); }, 1200);
    } catch (error) {
      state.sending = false;
      setSendingLabel(false);
      setControlsDisabled(false);
      ui.sheet.removeAttribute('aria-busy');
      setStatus('err', 'Not sent: ' + reasonOf(error));
    }
  }

  function onKeyDown(event) {
    if (event.key === 'Escape' && state.open && !state.sending) {
      event.preventDefault();
      closeSheet(false);
    }
  }

  function buildUi() {
    if (root) return;
    root = document.createElement('div');
    root.id = 'bug-reporter-root';
    root.style.cssText = 'all: initial; position: fixed; inset: 0; z-index: 2147483647; pointer-events: none;';

    const shadow = root.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = UI_STYLE;
    const holder = document.createElement('div');
    holder.innerHTML = UI_MARKUP;
    shadow.append(style, holder.firstElementChild);
    document.documentElement.appendChild(root);

    ui = {
      fab: shadow.querySelector('.fab'),
      scrim: shadow.querySelector('.scrim'),
      sheet: shadow.querySelector('.sheet'),
      close: shadow.querySelector('.close'),
      cancel: shadow.querySelector('.cancel'),
      send: shadow.querySelector('.send'),
      sendLabel: shadow.querySelector('.send-label'),
      textarea: shadow.querySelector('#pbr-message'),
      context: shadow.querySelector('.context'),
      shotBox: shadow.querySelector('.shot'),
      status: shadow.querySelector('.status'),
      typeButtons: Array.from(shadow.querySelectorAll('.type')),
    };

    ui.scrim.inert = true;
    ui.context.textContent = contextLabel();

    ui.fab.addEventListener('click', handleFabClick);
    ui.close.addEventListener('click', () => closeSheet(false));
    ui.cancel.addEventListener('click', () => closeSheet(false));
    ui.send.addEventListener('click', handleSend);
    ui.scrim.addEventListener('click', (event) => {
      if (event.target === ui.scrim) closeSheet(false);
    });
    ui.typeButtons.forEach((button) => {
      button.addEventListener('click', () => {
        if (!state.sending) setType(button.getAttribute('data-type') || 'Bug');
      });
    });
    ui.textarea.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        handleSend();
      }
    });
    document.addEventListener('keydown', onKeyDown);
  }

  function boot() {
    buildUi();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }

  window.BugReporter = {
    __pocketBugReporter: true,
    version: '1.0.0',
    config: {
      game: config.game,
      maxWidth: config.maxWidth,
      quality: config.quality,
      rowId: config.rowId,
      cap: config.cap,
    },
    list: listReports,
    capture: captureBest,
    open: async function () {
      if (!root) boot();
      if (state.open || state.opening) return;
      state.opening = true;
      ui.fab.classList.add('busy');
      let shot = '';
      try { shot = await captureBest(); } catch (_) { shot = ''; }
      state.opening = false;
      ui.fab.classList.remove('busy');
      openSheet(shot);
    },
    close: function () {
      closeSheet(false);
    },
  };
})();
