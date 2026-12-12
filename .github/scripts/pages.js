// Отдельные страницы чартов: /charts/ (МЕГА ЧАРТ России), /charts/megachart-world/, /charts/vk-music-russia/ и т. д.
// У каждой страницы свой title, H1, описание, canonical и разметка schema.org, а строки чарта уже в HTML:
// в МЕГА ЧАРТе все (после 10-й скрыты до кнопки «Показать все»), у сервисов первые 10 — остальные страница
// подгружает через капчу по кнопке.
//
// buildPages(chartsDir, template, data, mega)
//   data — charts/pages.json: { updated, stats_from, top_days_from, sources: [{ platform, country, chart_date, count, first, rows }] }
//          (rows — только первые 10 строк каждого чарта сервиса)
//   mega — charts/mega.json

const fs = require('fs');
const path = require('path');

const SITE = 'https://nikita-sinopalnikov-marketer.ru';
const PLAT = { mega: 'МЕГА ЧАРТ', vk_music: 'VK Музыка', yandex_music: 'Яндекс Музыка', zvuk: 'Звук', kion_music: 'КИОН Музыка', apple_music: 'Apple Music', spotify: 'Spotify', shazam: 'Shazam' };
const PLAT_GEN = { vk_music: 'VK Музыки', yandex_music: 'Яндекс Музыки', zvuk: 'Звука', kion_music: 'КИОН Музыки', apple_music: 'Apple Music', spotify: 'Spotify', shazam: 'Shazam' };
const PLAT_SLUG = { mega: 'megachart', vk_music: 'vk-music', yandex_music: 'yandex-music', zvuk: 'zvuk', kion_music: 'kion-music', apple_music: 'apple-music', spotify: 'spotify', shazam: 'shazam' };
const PLAT_ORDER = Object.keys(PLAT);
const FREQ = { vk_music: 'примерно раз в 4 часа' };
// Сервисы, подключённые позже общего старта статистики.
const PLAT_FROM = { zvuk: '2026-12-11', kion_music: '2026-12-11' };
const CTRY = { global: 'Мир', cis: 'СНГ', az: 'Азербайджан', am: 'Армения', by: 'Беларусь', ge: 'Грузия', kz: 'Казахстан', kg: 'Киргизия', md: 'Молдова', ru: 'Россия', tj: 'Таджикистан', tm: 'Туркменистан', uz: 'Узбекистан', ua: 'Украина' };
const CTRY_GEN = { global: 'мира', cis: 'СНГ', az: 'Азербайджана', am: 'Армении', by: 'Беларуси', ge: 'Грузии', kz: 'Казахстана', kg: 'Киргизии', md: 'Молдовы', ru: 'России', tj: 'Таджикистана', tm: 'Туркменистана', uz: 'Узбекистана', ua: 'Украины' };
const CTRY_PREP = { global: 'в мире', cis: 'в СНГ', az: 'в Азербайджане', am: 'в Армении', by: 'в Беларуси', ge: 'в Грузии', kz: 'в Казахстане', kg: 'в Киргизии', md: 'в Молдове', ru: 'в России', tj: 'в Таджикистане', tm: 'в Туркменистане', uz: 'в Узбекистане', ua: 'в Украине' };
const CTRY_SLUG = { global: 'world', cis: 'cis', az: 'azerbaijan', am: 'armenia', by: 'belarus', ge: 'georgia', kz: 'kazakhstan', kg: 'kyrgyzstan', md: 'moldova', ru: 'russia', tj: 'tajikistan', tm: 'turkmenistan', uz: 'uzbekistan', ua: 'ukraine' };
const CTRY_ORDER = ['global', 'cis', ...Object.keys(CTRY).filter(c => c !== 'global' && c !== 'cis').sort((a, b) => CTRY[a].localeCompare(CTRY[b], 'ru'))];
const CIS = ['cis', 'ru', 'kz', 'by', 'uz', 'kg', 'tj', 'tm', 'am', 'az', 'md'];
const HUB = ['mega', 'ru'];   // эта пара живёт на /charts/
const SHOW = 10;              // сколько строк видно до кнопки «Показать все»

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ymd = s => { const m = String(s || '').match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? `${m[3]}.${m[2]}.${m[1]}` : ''; };
// Время обновления по Москве: «12.12.2026 11:06».
const msk = iso => { const t = Date.parse(iso); if (!t) return ymd(iso); const d = new Date(t + 3 * 3600e3).toISOString(); return `${ymd(d)} ${d.slice(11, 16)}`; };
const byOrder = ord => (a, b) => (ord.indexOf(a) + 1 || 99) - (ord.indexOf(b) + 1 || 99);
const json = o => JSON.stringify(o).replace(/</g, '\\u003c');

const slug = (p, c) => (p === HUB[0] && c === HUB[1] ? '' : `${PLAT_SLUG[p]}-${CTRY_SLUG[c]}/`);
const url = (p, c) => `/charts/${slug(p, c)}`;

// Разметка строки берётся из самой страницы (блок /*ROW*/ … /*/ROW*/), чтобы HTML и скрипт совпадали.
function rowMaker(template) {
  const m = template.match(/\/\*ROW\*\/([\s\S]*?)\/\*\/ROW\*\//);
  if (!m) throw new Error('в шаблоне чартов нет блока /*ROW*/');
  return new Function(m[1] + '\nreturn makeRow;')();
}

function put(html, key, value) {
  const re = new RegExp(`<!--${key}-->[\\s\\S]*?<!--/${key}-->`);
  if (!re.test(html)) throw new Error(`в шаблоне чартов нет метки <!--${key}-->`);
  return html.replace(re, () => `<!--${key}-->${value}<!--/${key}-->`);
}

function buildPages(dir, template, data, mega) {
  const makeRow = rowMaker(template);
  const srcs = (data.sources || []).filter(s => PLAT[s.platform] && CTRY[s.country] && s.rows && s.rows.length);
  const pages = [];
  if (mega && mega.regions) for (const c of CTRY_ORDER) if (mega.regions[c] && mega.regions[c].length)
    pages.push({ p: 'mega', c, rows: mega.regions[c], count: mega.regions[c].length, date: mega.date, updated: mega.updated, from: mega.from, first: !mega.prev_date });
  for (const s of srcs) {
    const from = [data.stats_from || '', PLAT_FROM[s.platform] || ''].sort().pop();
    pages.push({ p: s.platform, c: s.country, rows: s.rows, count: s.count || s.rows.length, date: s.chart_date, updated: data.updated, from, first: !!s.first });
  }
  if (!pages.length) return [];
  const has = (p, c) => pages.some(x => x.p === p && x.c === c);
  const plats = [...new Set(pages.map(x => x.p))].sort(byOrder(PLAT_ORDER));
  const regionsOf = p => pages.filter(x => x.p === p).map(x => x.c).sort(byOrder(CTRY_ORDER));
  // какие сервисы входят в МЕГА ЧАРТ региона
  const megaPlats = c => [...new Set(srcs.filter(s => (c === 'cis' ? CIS.includes(s.country) : s.country === c)).map(s => s.platform))].sort(byOrder(PLAT_ORDER));
  const real = srcs.length, regs = new Set(srcs.map(s => s.country).filter(c => c !== 'global' && c !== 'cis')).size;
  const svcCount = new Set(srcs.map(s => s.platform)).size;
  const list = plats.map(p => `${esc(PLAT[p])}: ${regionsOf(p).map(c => `<a href="${url(p, c)}">${esc(CTRY[c])}</a>`).join(', ')}`).join('. ') + '.';
  const written = [];

  for (const pg of pages) {
    const { p, c } = pg, isMega = p === 'mega', isHub = !slug(p, c);
    const rows = pg.rows.slice().sort((a, b) => a[0] - b[0]);
    const top = rows[0], pageUrl = SITE + url(p, c);
    const no1 = top ? `«${top[3]}» (${top[4]})` : '';
    const h1 = isMega
      ? `МЕГА ЧАРТ: ТОП-${pg.count} песен <span>${esc(CTRY_GEN[c])}</span>`
      : `Чарт ${esc(PLAT_GEN[p])}: ТОП-${pg.count} песен <span>${esc(CTRY_GEN[c])}</span>`;
    const h1Text = h1.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
    const mp = megaPlats(c).map(x => PLAT[x]);
    const title = isHub ? `Музыкальные чарты: ТОП-100 лучших песен России — МЕГА ЧАРТ`
      : isMega ? `${h1Text} по всем сервисам | Музыкальные чарты` : `${h1Text} | Музыкальные чарты`;
    const desc = isMega
      ? `МЕГА ЧАРТ ${CTRY_GEN[c]}: ТОП-${pg.count} песен по всем сервисам сразу — ${mp.join(', ')}. №1 — ${no1}. Обновлено ${ymd(pg.date)}.`
      : `Чарт ${PLAT_GEN[p]} ${CTRY_PREP[c]}: ТОП-${pg.count} песен. №1 — ${no1}. Места, движение, пик трека и дни в чарте. Чарт от ${ymd(pg.date)}.`;
    const lead = isMega
      ? `<p class="ilead"><b>МЕГА ЧАРТ</b> — сводный рейтинг по всем сервисам сразу: ${esc(mp.join(', '))}. Чем выше трек на большем числе площадок, тем выше он здесь. <a href="#mega-how">Как считается</a></p>`
      : `<p class="ilead">${pg.count} самых популярных треков ${esc(PLAT_GEN[p])} ${esc(CTRY_PREP[c])}: место, изменение позиции, пик и дни в чарте. Чарт обновляется ${FREQ[p] || 'раз в сутки'}.${has('mega', c) ? ` Сводный рейтинг по всем сервисам — <a href="${url('mega', c)}">МЕГА ЧАРТ ${esc(CTRY_GEN[c])}</a>.` : ''}</p>`;
    const now = top ? `<p class="ilead">Сейчас на №1 — <b>«${esc(top[3])}»</b> (${esc(top[4])}). ${isMega ? 'Обновлено' : 'Чарт от'} ${ymd(pg.date)}.</p>` : '';

    const head = `
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="author" content="Nikita Sinopalnikov">
<meta name="theme-color" content="#0B0B0C">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1">
<link rel="canonical" href="${pageUrl}">
<link rel="icon" href="/charts/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/charts/favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="/charts/apple-touch-icon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Nikita Sinopalnikov">
<meta property="og:locale" content="ru_RU">
<meta property="og:title" content="${esc(h1Text)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${pageUrl}">
<meta property="og:image" content="${SITE}/charts/og.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Музыкальные чарты. By Nikita Sinopalnikov">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(h1Text)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${SITE}/charts/og.png">
`;
    const shown = isMega ? rows : rows.slice(0, SHOW);
    const crumbs = [{ n: 'Nikita Sinopalnikov', u: SITE + '/' }, { n: 'Музыкальные чарты', u: SITE + '/charts/' }];
    if (!isHub) crumbs.push({ n: h1Text, u: pageUrl });
    const ld = {
      '@context': 'https://schema.org', '@graph': [
        { '@type': 'WebPage', '@id': pageUrl + '#page', url: pageUrl, name: h1Text, description: desc, inLanguage: 'ru', dateModified: pg.updated || undefined,
          isPartOf: { '@type': 'WebSite', url: SITE + '/', name: 'Nikita Sinopalnikov' },
          author: { '@type': 'Person', name: 'Nikita Sinopalnikov', alternateName: 'Никита Синопальников', url: SITE + '/' },
          breadcrumb: { '@id': pageUrl + '#crumbs' }, mainEntity: { '@id': pageUrl + '#list' } },
        { '@type': 'BreadcrumbList', '@id': pageUrl + '#crumbs', itemListElement: crumbs.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x.n, item: x.u })) },
        { '@type': 'ItemList', '@id': pageUrl + '#list', name: h1Text, numberOfItems: shown.length, itemListOrder: 'https://schema.org/ItemListOrderAscending',
          itemListElement: shown.map(r => ({ '@type': 'ListItem', position: r[0], item: { '@type': 'MusicRecording', name: r[3], byArtist: { '@type': 'MusicGroup', name: r[4] }, ...(/^https:\/\//.test(r[8] || '') ? { image: r[8] } : {}) } })) }
      ]
    };

    const chips = plats.map(x => {
      const cs = regionsOf(x), to = cs.includes(c) ? c : cs.includes('ru') ? 'ru' : cs[0];
      return `<a class="chip${x === 'mega' ? ' mega' : ''}" href="${url(x, to)}"${x === p ? ' aria-current="page"' : ''}>${esc(PLAT[x])}</a>`;
    }).join('');
    const opts = regionsOf(p).map(x => `<option value="${url(p, x)}"${x === c ? ' selected' : ''}>${esc(CTRY[x])}</option>`).join('');
    const nav = `    <nav class="chips" id="chips" aria-label="Стриминговый сервис">${chips}</nav>
    <label id="regWrap">Регион <select id="fCountry">${opts}</select></label>`;

    const ctx = { from: pg.from, topFrom: data.top_days_from || '', date: pg.date, first: pg.first };
    const rowsHtml = '\n' + shown.map((r, i) => makeRow(r, i, ctx, isMega && i >= SHOW)).join('') + '\n  ';
    const more = (isMega ? rows.length > SHOW : pg.count > SHOW) ? '<button id="more" type="button">Показать все</button>' : '';
    const seed = { platform: p, country: c, all: isMega, stats_from: pg.from, top_days_from: data.top_days_from || '', chart_date: pg.date, first: pg.first };
    if (isHub) seed.links = Object.fromEntries(regionsOf('mega').map(x => [x, url('mega', x)]));

    let html = template;
    html = put(html, 'HEAD', head);
    html = put(html, 'LD', `<script type="application/ld+json">${json(ld)}</script>`);
    html = put(html, 'INTRO', `\n  <h1>${h1}</h1>\n  ${lead}\n  ${now}\n`);
    html = put(html, 'NAV', '\n' + nav + '\n');
    html = put(html, 'CAP', esc(`${PLAT[p]} · ${CTRY[c]} · ${ymd(pg.date)}`));
    html = put(html, 'ROWS', rowsHtml);
    html = put(html, 'MORE', more);
    html = put(html, 'UPD', esc(msk(pg.updated)));
    html = put(html, 'CNT', String(real));
    html = put(html, 'REGS', String(regs));
    html = put(html, 'SVC', String(svcCount));
    html = put(html, 'LIST', list);
    html = put(html, 'FUPD', pg.updated ? 'Обновлено ' + esc(msk(pg.updated)) : '');
    html = put(html, 'SEED', `<script type="application/json" id="seed">${json(seed)}</script>`);

    const file = path.join(dir, slug(p, c), 'index.html');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== html) fs.writeFileSync(file, html);
    written.push({ url: SITE + url(p, c), date: pg.date, hub: isHub, mega: isMega });
  }

  // sitemap.xml рядом с папкой charts: блок между <!--CHARTS--> и <!--/CHARTS-->
  const sm = path.join(dir, '..', 'sitemap.xml');
  if (fs.existsSync(sm)) {
    let x = fs.readFileSync(sm, 'utf8');
    const block = '<!--CHARTS-->\n' + written.map(w => `  <url><loc>${w.url}</loc><lastmod>${String(w.date).slice(0, 10)}</lastmod><changefreq>daily</changefreq><priority>${w.hub ? '0.8' : w.mega ? '0.7' : '0.6'}</priority></url>`).join('\n') + '\n  <!--/CHARTS-->';
    if (/<!--CHARTS-->[\s\S]*?<!--\/CHARTS-->/.test(x)) x = x.replace(/<!--CHARTS-->[\s\S]*?<!--\/CHARTS-->/, () => block);
    else x = x.replace(/  <url><loc>[^<]*\/charts\/<\/loc>[^\n]*<\/url>/, () => '  ' + block);
    fs.writeFileSync(sm, x);
  }
  return written;
}

// Данные для страниц из полных чартов: первые 10 строк каждого. Чарты, которые не загрузились, берём из прошлого файла.
function pagesData(charts, meta, old) {
  const sources = charts.map(ch => {
    const rows = ch.rows.slice().sort((a, b) => a[0] - b[0]);
    return { platform: ch.platform, country: ch.country, chart_date: ch.chart_date, count: rows.length, first: rows.length > 1 && rows.every(r => r[1] == null), rows: rows.slice(0, SHOW) };
  });
  for (const o of (old && old.sources) || []) if (!sources.some(s => s.platform === o.platform && s.country === o.country)) sources.push(o);
  return { updated: meta.updated || new Date().toISOString(), stats_from: meta.stats_from || '', top_days_from: meta.top_days_from || '', sources };
}

module.exports = { buildPages, pagesData, url, slug };
