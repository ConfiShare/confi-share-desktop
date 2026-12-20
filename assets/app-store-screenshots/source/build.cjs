// Generates six 1440x900 (rendered at 2x = 2880x1800) App Store screenshot pages.
const fs = require('fs');
const path = require('path');
const OUT = __dirname;

// ---------- icons (lucide paths) ----------
const ic = (d, s = 16, c = 'currentColor', w = 2) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  key: '<path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/>',
  dots: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
  history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  wifiOff: '<path d="M12 20h.01"/><path d="M8.5 16.43a5 5 0 0 1 7 0"/><path d="M5 12.86a10 10 0 0 1 5.17-2.69"/><path d="M19 12.86a10 10 0 0 0-2-1.39"/><path d="M2 8.82a15 15 0 0 1 4.17-2.65"/><path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76"/><path d="m2 2 20 20"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  eye: '<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>',
};

// ---------- app building blocks (mirror the real components) ----------
const badge = (s) => {
  const m = {
    active: ['#059669', '#fff', 'Active'],
    verify: ['#fefce8', '#ca8a04', 'Verify Again'],
    revoked: ['#ef4444', '#fff', 'Revoked'],
  }[s];
  return `<span class="badge" style="background:${m[0]};color:${m[1]}">${m[2]}</span>`;
};

const docItem = (name, status, expiry, { selected = false, locked = true } = {}) => `
  <div class="doc ${selected ? 'sel' : ''}">
    <div class="doc-ic">${ic(I.file, 22, '#6b7280', 1.8)}${locked ? `<span class="lock">${ic(I.lock, 9, '#fff', 2.8)}</span>` : ''}</div>
    <div class="doc-tx">
      <p class="doc-nm">${name}</p>
      <div class="doc-mt">${badge(status)}${expiry ? `<span class="exp">${expiry}</span>` : ''}</div>
    </div>
    <div class="doc-more">${ic(I.more, 20, '#6b7280')}</div>
  </div>`;

const DOCS = {
  board: ['Board_Report_Q4.cdc', 'active', 'Offline until Jan 14'],
  nda: ['Supplier_NDA.cdc', 'active', 'Offline until Jan 9'],
  deck: ['Investor_Deck.cdc', 'verify', ''],
  hr: ['Salary_Bands.cdc', 'active', 'Offline until Dec 30'],
  merger: ['Atlas_Terms.cdc', 'revoked', ''],
};

const sidebar = (items, selectedKey) => `
  <aside class="side">
    <div class="logo"><img src="logo-dark.svg"/></div>
    <div class="search">${ic(I.search, 20, '#9ca3af')}<span>Search documents</span></div>
    <div class="list">${items
      .map((k) => docItem(DOCS[k][0], DOCS[k][1], DOCS[k][2], { selected: k === selectedKey, locked: k !== selectedKey }))
      .join('')}</div>
    <div class="side-ft">
      <div class="btn-imp">${ic(I.plus, 20, '#fff')} Import document</div>
      <div class="about">${ic(I.dots, 20, '#6b7280')} About ConfiShare</div>
      <div class="me"><span class="av">AO</span><div><p class="me-n">Ada Okafor</p><p class="me-e">ada@northwind.co</p></div></div>
    </div>
  </aside>`;

const emptyPanel = `
  <main class="empty">
    <svg width="80" height="80" viewBox="0 0 80 80" fill="none"><rect x="10" y="8" width="48" height="58" rx="5" fill="#e5e7eb"/><path d="M42 8 L58 24 L42 24 Z" fill="#d1d5db"/><rect x="18" y="34" width="28" height="3" rx="1.5" fill="#9ca3af"/><rect x="18" y="42" width="20" height="3" rx="1.5" fill="#9ca3af"/><circle cx="54" cy="54" r="14" fill="#16a34a"/><path d="M54 48 L54 60 M48 54 L60 54" stroke="white" stroke-width="2.5" stroke-linecap="round"/></svg>
    <h2>Select a document</h2>
    <p>Choose a document from the sidebar to view its contents, or click the icon above to import one.</p>
  </main>`;

// A realistic-looking (fictional) report page.
const reportPage = `
  <div class="page">
    <div class="pg-hd"><span class="pg-co">NORTHWIND PARTNERS</span><span class="pg-cf">CONFIDENTIAL</span></div>
    <h1 class="pg-t">Q4 2026 Board Report</h1>
    <p class="pg-s">Prepared for the Board of Directors · December 2026</p>
    <div class="kpis">
      <div class="kpi"><p class="kl">Revenue</p><p class="kv">$48.2M</p><p class="kd up">+18% YoY</p></div>
      <div class="kpi"><p class="kl">Gross margin</p><p class="kv">62.4%</p><p class="kd up">+3.1 pts</p></div>
      <div class="kpi"><p class="kl">Net retention</p><p class="kv">121%</p><p class="kd up">+6 pts</p></div>
    </div>
    <h3 class="pg-h">Quarterly revenue</h3>
    <svg class="chart" viewBox="0 0 520 150">
      <line x1="0" y1="140" x2="520" y2="140" stroke="#e5e7eb"/>
      <line x1="0" y1="95" x2="520" y2="95" stroke="#f1f5f9"/>
      <line x1="0" y1="50" x2="520" y2="50" stroke="#f1f5f9"/>
      ${[[30, 70], [100, 82], [170, 90], [240, 98], [310, 104], [380, 112], [450, 128]]
        .map(([x, h], i) => `<rect x="${x}" y="${140 - h}" width="40" height="${h}" rx="4" fill="${i === 6 ? '#059669' : '#a7f3d0'}"/>`)
        .join('')}
    </svg>
    <h3 class="pg-h">Highlights</h3>
    <ul class="pg-l">
      <li>Enterprise segment closed 14 new accounts, led by the EMEA region.</li>
      <li>Operating expenses held flat while headcount grew 6%.</li>
      <li>Board approval requested for the 2027 expansion budget (Appendix B).</li>
    </ul>
  </div>`;

const ndaPage = `
  <div class="page">
    <div class="pg-hd"><span class="pg-co">NORTHWIND PARTNERS</span><span class="pg-cf">CONFIDENTIAL</span></div>
    <h1 class="pg-t">Mutual Non-Disclosure Agreement</h1>
    <p class="pg-s">Northwind Partners Ltd. and Halden Supply Co. · Effective January 2026</p>
    ${[
      ['1. Confidential Information', 'Each party may disclose business, technical and financial information to the other. All such information is confidential unless it is already public.'],
      ['2. Use and protection', 'The receiving party will use Confidential Information only to evaluate the proposed supply partnership, and will protect it with at least reasonable care.'],
      ['3. Term', 'This Agreement remains in effect for three (3) years from the Effective Date. Confidentiality obligations survive for a further two (2) years.'],
      ['4. Return of materials', 'On request, each party will promptly return or destroy all Confidential Information in its possession.'],
    ].map(([h, t]) => `<h3 class="pg-h">${h}</h3><p class="pg-p">${t}</p>`).join('')}
  </div>`;

const viewer = (docName, status, { panel = '', page = reportPage } = {}) => `
  <div class="viewer">
    <div class="v-hd">
      <div class="v-l">${ic(I.back, 20, '#6b7280')}<span class="v-n">${docName}</span>${badge(status)}</div>
      <div class="v-r">
        <span class="v-act ${panel ? 'on' : ''}">${ic(I.history, 14, panel ? '#059669' : '#64748b')} Activity</span>
        <span class="v-mode">Secure Reader Mode</span>
      </div>
    </div>
    <div class="v-body">
      <div class="v-doc">${page}</div>
      ${panel}
    </div>
  </div>`;

const modal = (inner, w = 440) => `<div class="scrim"><div class="modal" style="width:${w}px"><span class="m-x">${ic(I.x, 16, '#6b7280')}</span>${inner}</div></div>`;

const win = (content, overlay = '') => `
  <div class="win">
    <div class="tb"><span style="background:#ff5f57"></span><span style="background:#febc2e"></span><span style="background:#28c840"></span><p>ConfiShare</p></div>
    <div class="app">${content}${overlay}</div>
  </div>`;

// ---------- the six screens ----------
const screens = [
  {
    file: '01_open_securely',
    eyebrow: 'Secure document reader',
    title: 'Confidential files,<br/>opened safely.',
    sub: 'Read protected documents in a locked-down viewer made for sensitive work.',
    app: win(sidebar(['board', 'nda', 'deck', 'hr'], 'board') + viewer('Board_Report_Q4.pdf', 'active')),
  },
  {
    file: '02_import',
    eyebrow: 'Import',
    title: 'Import a secure file<br/>in seconds.',
    sub: 'Add the .cdc file you were sent, or a .zip of several, and it’s ready to open.',
    app: win(
      sidebar(['nda', 'deck', 'hr'], null) + emptyPanel,
      modal(`
        <div class="m-c">
          <div class="m-ic">${ic(I.upload, 24, '#374151')}</div>
          <h3 class="m-t">Import secure document(s)</h3>
          <div class="drop"><p class="dr-f">${ic(I.file, 18, '#059669')} Board_Report_Q4.cdc</p><p class="dr-f">${ic(I.file, 18, '#059669')} Q4_board_pack.zip</p><p class="dr-n">.cdc and .zip files only</p></div>
          <div class="btn">Choose file(s)</div>
        </div>`)
    ),
  },
  {
    file: '03_passkey',
    eyebrow: 'Passkey protected',
    title: 'Only the right passkey<br/>opens it.',
    sub: 'Every document is encrypted. Unlock it with the passkey from the sender.',
    app: win(
      sidebar(['board', 'nda', 'deck', 'hr'], null) + emptyPanel,
      modal(`
        <div class="m-p">
          <h3 class="m-h">Enter Access Code</h3><hr/>
          <p class="m-lb">Document</p><p class="m-dn">Board_Report_Q4</p>
          <div class="inp focus"><span class="dots">••••••••••••••••</span><span class="caret"></span></div>
          <div class="info">${ic(I.shield, 30, '#9ca3af', 1.6)}<p>Enter the access code to view this document.<br/>The code was shared with you by the document owner.</p></div>
          <div class="btn">Verify &amp; View Document</div>
        </div>`)
    ),
  },
  {
    file: '04_offline',
    eyebrow: 'Works offline',
    title: 'Keep reading,<br/>even offline.',
    sub: 'Verify once while online, then open your documents anywhere until offline access ends.',
    app: win(sidebar(['nda', 'board', 'deck', 'hr'], 'nda') + viewer('Supplier_NDA.pdf', 'active', { page: ndaPage }),
      `<div class="toast">${ic(I.wifiOff, 20, '#059669')}<div><p class="t-t">You’re offline</p><p class="t-s">You can keep reading this document offline until Jan 9, 2027.</p></div></div>`),
  },
  {
    file: '05_status',
    eyebrow: 'Always up to date',
    title: 'Know where every<br/>document stands.',
    sub: 'See at a glance which files are ready, need verifying again, or were revoked.',
    app: win(
      sidebar(['board', 'nda', 'deck', 'merger', 'hr'], 'board') +
        viewer('Board_Report_Q4.pdf', 'active', {
          panel: `
          <aside class="panel">
            <div class="p-hd"><p>Tracking &amp; activity</p><span class="p-x">${ic(I.x, 14, '#6b7280')}</span></div>
            <div class="p-b">
              <div class="note">${ic(I.eye, 16, '#059669')}<p>The sender of this document can see that you opened it, when, and from which device.</p></div>
              <p class="p-sec">Document</p>
              <dl class="grid">
                <div class="w"><dt>Document name</dt><dd>Board_Report_Q4.cdc</dd></div>
                <div><dt>Status</dt><dd>${badge('active')}</dd></div>
                <div><dt>Size</dt><dd>1,284 KB</dd></div>
              </dl>
              <p class="p-sec">Tracking</p>
              <dl class="grid">
                <div class="w"><dt>Latest viewer</dt><dd>ada@northwind.co</dd></div>
                <div><dt>Last opened</dt><dd>Today, 09:41</dd></div>
                <div><dt>Last activated</dt><dd>Dec 1, 2026</dd></div>
              </dl>
            </div>
          </aside>`,
        })
    ),
  },
  {
    file: '06_control',
    eyebrow: 'Owner in control',
    title: 'Access ends when<br/>the owner says so.',
    sub: 'If the sender revokes a document, it locks the next time you try to open it.',
    app: win(
      sidebar(['merger', 'board', 'nda', 'hr'], 'merger') + emptyPanel,
      modal(`
        <div class="m-c">
          <div class="m-ic red">${ic(I.alert, 28, '#ef4444')}</div>
          <h3 class="m-t">Access revoked</h3>
          <p class="m-s">This document is no longer available. The owner has withdrawn access</p>
          <div class="btn red">Remove Document</div>
        </div>`)
    ),
  },
];

// ---------- page shell ----------
const css = fs.readFileSync(path.join(OUT, 'style.css'), 'utf8');
for (const s of screens) {
  const html = `<!doctype html><html><head><meta charset="utf-8"/>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>${css}</style></head><body>
<div class="stage">
  <div class="glow g1"></div><div class="glow g2"></div>
  <header class="hero">
    <div class="brand"><img src="logo-dark.svg"/></div>
    <p class="eyebrow">${s.eyebrow}</p>
    <h1>${s.title}</h1>
    <p class="sub">${s.sub}</p>
  </header>
  <div class="shot">${s.app}</div>
</div></body></html>`;
  fs.writeFileSync(path.join(OUT, `${s.file}.html`), html);
}
console.log(screens.map((s) => s.file).join('\n'));
