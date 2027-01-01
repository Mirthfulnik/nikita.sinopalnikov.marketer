// Страницы чартов: /charts/ — общая (все чарты, карточки регионов с ТОП-3), а также отдельная страница каждого чарта:
// /charts/megachart-russia/, /charts/megachart-world/, /charts/vk-music-russia/ и т. д.
// У каждой страницы свой title, H1, описание, canonical и разметка schema.org, а строки чарта уже в HTML:
// в МЕГА ЧАРТе все (после 10-й скрыты до кнопки «Показать все»), у сервисов первые 10 — остальные страница
// подгружает через капчу по кнопке.
//
// buildPages(chartsDir, template, data, mega)
//   data — charts/pages.json: { updated, stats_from, top_days_from, sources: [{ platform, country, chart_date, count, first, rows, stats_from, top_days_from }] }
//          (stats_from / top_days_from у источника — своё начало истории, если оно раньше общего: архив с ноября у Яндекса, VK и Звука)
//          (rows — только первые 10 строк каждого чарта сервиса)
//   mega — charts/mega.json

const fs = require('fs');
const path = require('path');

const SITE = 'https://nikita-sinopalnikov-marketer.ru';
const PLAT = { mega: 'МЕГА ЧАРТ', vk_music: 'VK Музыка', yandex_music: 'Яндекс Музыка', zvuk: 'Звук', kion_music: 'КИОН Музыка', apple_music: 'Apple Music', spotify: 'Spotify', shazam: 'Shazam', youtube_music: 'YouTube Music' };
const PLAT_GEN = { vk_music: 'VK Музыки', yandex_music: 'Яндекс Музыки', zvuk: 'Звука', kion_music: 'КИОН Музыки', apple_music: 'Apple Music', spotify: 'Spotify', shazam: 'Shazam', youtube_music: 'YouTube Music' };
const PLAT_SLUG = { mega: 'megachart', vk_music: 'vk-music', yandex_music: 'yandex-music', zvuk: 'zvuk', kion_music: 'kion-music', apple_music: 'apple-music', spotify: 'spotify', shazam: 'shazam', youtube_music: 'youtube-music' };
// Порядок кнопок и перечислений: МЕГА ЧАРТ, затем сервисы с латинским названием по алфавиту, потом кириллические.
const PLAT_ORDER = ['mega', 'apple_music', 'shazam', 'spotify', 'vk_music', 'youtube_music', 'zvuk', 'kion_music', 'yandex_music'];
const FREQ = { vk_music: 'примерно раз в 4 часа' };
// Сервисы, подключённые позже общего старта статистики.
const PLAT_FROM = { zvuk: '2026-12-11', kion_music: '2026-12-11', youtube_music: '2026-12-10' };
// Недельные чарты: «недель в чарте» вместо «дней», в описании — «чарт за неделю».
const WEEKLY = { youtube_music: true };
const CTRY = { global: 'Мир', cis: 'СНГ', az: 'Азербайджан', am: 'Армения', by: 'Беларусь', ge: 'Грузия', kz: 'Казахстан', kg: 'Киргизия', md: 'Молдова', ru: 'Россия', tj: 'Таджикистан', tm: 'Туркменистан', uz: 'Узбекистан', ua: 'Украина' };
const CTRY_GEN = { global: 'мира', cis: 'СНГ', az: 'Азербайджана', am: 'Армении', by: 'Беларуси', ge: 'Грузии', kz: 'Казахстана', kg: 'Киргизии', md: 'Молдовы', ru: 'России', tj: 'Таджикистана', tm: 'Туркменистана', uz: 'Узбекистана', ua: 'Украины' };
const CTRY_PREP = { global: 'в мире', cis: 'в СНГ', az: 'в Азербайджане', am: 'в Армении', by: 'в Беларуси', ge: 'в Грузии', kz: 'в Казахстане', kg: 'в Киргизии', md: 'в Молдове', ru: 'в России', tj: 'в Таджикистане', tm: 'в Туркменистане', uz: 'в Узбекистане', ua: 'в Украине' };
const CTRY_SLUG = { global: 'world', cis: 'cis', az: 'azerbaijan', am: 'armenia', by: 'belarus', ge: 'georgia', kz: 'kazakhstan', kg: 'kyrgyzstan', md: 'moldova', ru: 'russia', tj: 'tajikistan', tm: 'turkmenistan', uz: 'uzbekistan', ua: 'ukraine' };
const CTRY_ORDER = ['global', 'cis', ...Object.keys(CTRY).filter(c => c !== 'global' && c !== 'cis').sort((a, b) => CTRY[a].localeCompare(CTRY[b], 'ru'))];
// География сводного рейтинга сайта.
const CIS = ['ru', 'kz', 'by', 'uz', 'kg', 'tj', 'tm', 'am', 'az', 'md', 'ua'];
const inMegaRegion = (region, country) => region === 'cis' ? CIS.includes(country) : country === region;
const SHOW = 10;              // сколько строк видно до кнопки «Показать все»

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ymd = s => { const m = String(s || '').match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? `${m[3]}.${m[2]}.${m[1]}` : ''; };
// Время обновления по Москве: «12.12.2026 11:06».
const msk = iso => { const t = Date.parse(iso); if (!t) return ymd(iso); const d = new Date(t + 3 * 3600e3).toISOString(); return `${ymd(d)} ${d.slice(11, 16)}`; };
const ymdIso = iso => { const t = Date.parse(iso); return t ? new Date(t + 3 * 3600e3).toISOString().slice(0, 10) : String(iso || '').slice(0, 10); };
const byOrder = ord => (a, b) => (ord.indexOf(a) + 1 || 99) - (ord.indexOf(b) + 1 || 99);
const json = o => JSON.stringify(o).replace(/</g, '\\u003c');

const slug = (p, c) => `${PLAT_SLUG[p]}-${CTRY_SLUG[c]}/`;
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

const headHtml = (title, desc, h1Text, pageUrl) => `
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

function buildPages(dir, template, data, mega) {
  const makeRow = rowMaker(template);
  const srcs = (data.sources || []).filter(s => PLAT[s.platform] && CTRY[s.country] && s.rows && s.rows.length);
  const pages = [];
  if (mega && mega.regions) for (const c of CTRY_ORDER) if (mega.regions[c] && mega.regions[c].length)
    pages.push({ p: 'mega', c, rows: mega.regions[c], count: mega.regions[c].length, date: mega.date, updated: mega.updated, from: mega.from, first: !mega.prev_date });
  for (const s of srcs) {
    const from = s.stats_from || [data.stats_from || '', PLAT_FROM[s.platform] || ''].sort().pop();
    const topFrom = s.top_days_from || data.top_days_from || '';
    pages.push({ p: s.platform, c: s.country, rows: s.rows, count: s.count || s.rows.length, date: s.chart_date, collected: s.collected_at, updated: data.updated, from, topFrom, first: !!s.first });
  }
  if (!pages.length) return [];
  const has = (p, c) => pages.some(x => x.p === p && x.c === c);
  const plats = [...new Set(pages.map(x => x.p))].sort(byOrder(PLAT_ORDER));
  const regionsOf = p => pages.filter(x => x.p === p).map(x => x.c).sort(byOrder(CTRY_ORDER));
  // какие сервисы входят в МЕГА ЧАРТ региона
  const megaSources = c => srcs.filter(s => inMegaRegion(c, s.country));
  const megaPlats = sources => [...new Set(sources.map(s => s.platform))].sort(byOrder(PLAT_ORDER));
  const megaList = regionsOf('mega').map(c => {
    const sources = megaSources(c);
    const entries = megaPlats(sources).map(p => {
      const countries = [...new Set(sources.filter(s => s.platform === p).map(s => s.country))].sort(byOrder(CTRY_ORDER));
      const links = countries.map(country => `<a href="${url(p, country)}">${esc(CTRY[country])}</a>`).join(', ');
      return `<li><b>${esc(PLAT[p])}</b> — ${links}</li>`;
    }).join('');
    return `<tr><th scope="row"><a href="${url('mega', c)}">${esc(CTRY[c])}</a></th><td><ul>${entries}</ul></td></tr>`;
  }).join('\n');
  const real = srcs.length, regs = new Set(srcs.map(s => s.country).filter(c => c !== 'global' && c !== 'cis')).size;
  const svcCount = new Set(srcs.map(s => s.platform)).size;
  const list = plats.map(p => {
    const links = regionsOf(p).map(c => `<a href="${url(p, c)}">${esc(CTRY[c])}</a>`).join(', ');
    return `<tr><th scope="row">${esc(PLAT[p])}</th><td>${links}</td></tr>`;
  }).join('\n');
  const written = [];
  const save = (sub, html) => {
    const file = path.join(dir, sub, 'index.html');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== html) fs.writeFileSync(file, html);
  };
  // блок «О данных» и подвал — одинаковые на всех страницах
  const common = (html, updated) => {
    html = put(html, 'UPD', esc(msk(updated)));
    html = put(html, 'CNT', String(real));
    html = put(html, 'REGS', String(regs));
    html = put(html, 'SVC', String(svcCount));
    html = put(html, 'LIST', list);
    html = put(html, 'MEGASOURCES', megaList ? `
      <table class="data-table mega-sources" aria-label="Источники расчёта МЕГА ЧАРТа">
        <thead><tr><th scope="col">Регион МЕГА ЧАРТа</th><th scope="col">Площадки и регионы их чартов</th></tr></thead>
        <tbody>${megaList}</tbody>
      </table>` : '');
    return put(html, 'FUPD', updated ? 'Обновлено ' + esc(msk(updated)) : '');
  };

  // ---------- общая страница /charts/ ----------
  {
    const pageUrl = SITE + '/charts/', updated = [data.updated, mega && mega.updated].filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b)).pop();
    const h1Text = 'Музыкальные чарты: ТОП лучших песен';
    const names = plats.filter(x => x !== 'mega').map(x => PLAT[x]);
    const title = 'Музыкальные чарты: ТОП лучших песен мира, СНГ и России';
    const desc = `Все музыкальные чарты на одной странице: ${names.join(', ')} и сводный МЕГА ЧАРТ. Первые места по странам, ТОП-100 и ТОП-200 песен.`;
    const card = pg => {
      const top = pg.rows.slice().sort((a, b) => a[0] - b[0]).slice(0, 3);
      return `<article class="hcard"><h3><a href="${url(pg.p, pg.c)}" aria-label="${esc(PLAT[pg.p])}: ${esc(CTRY[pg.c])}, ТОП-${pg.count}, весь чарт"><span>${esc(CTRY[pg.c])}<small>ТОП-${pg.count}</small></span></a></h3><ol>${top.map(r => {
        const img = /^https:\/\//.test(r[8] || '') ? `<img src="${esc(r[8])}" alt="" width="44" height="44" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
        return `<li><span class="n">${r[0]}</span><span class="cov">${img || '♪'}</span><span class="t"><b>${esc(r[3])}</b><span>${esc(r[4])}</span></span></li>`;
      }).join('')}</ol></article>`;
    };
    const sections = plats.map(p => {
      const cs = regionsOf(p), isMega = p === 'mega';
      return `<section class="hs${isMega ? ' inv' : ''}" id="${PLAT_SLUG[p]}"><div class="wrap">
  <div class="hhead"><h2><a href="${url(p, cs[0])}">${esc(PLAT[p])}: <span>ТОП-${Math.max(...cs.map(c => pages.find(x => x.p === p && x.c === c).count))} лучших песен</span></a></h2>${cs.length > 1 ? `<div class="hnav" hidden><button type="button" data-dir="-1" aria-label="${esc(PLAT[p])}: предыдущие регионы" disabled>←</button><button type="button" data-dir="1" aria-label="${esc(PLAT[p])}: следующие регионы">→</button></div>` : ''}</div>
  ${isMega ? `<p class="ilead"><b>Сводный рейтинг</b> чартов всех музыкальных сервисов. <a href="#mega-how">Как считается</a></p>\n  ` : ''}<div class="hgrid${cs.length === 1 ? ' one' : ''}">
${cs.map(c => '    ' + card(pages.find(x => x.p === p && x.c === c))).join('\n')}
  </div>
</div></section>`;
    }).join('\n');
    const ld = {
      '@context': 'https://schema.org', '@graph': [
        { '@type': 'CollectionPage', '@id': pageUrl + '#page', url: pageUrl, name: h1Text, description: desc, inLanguage: 'ru', dateModified: updated || undefined,
          isPartOf: { '@type': 'WebSite', url: SITE + '/', name: 'Nikita Sinopalnikov' },
          author: { '@type': 'Person', name: 'Nikita Sinopalnikov', alternateName: 'Никита Синопальников', url: SITE + '/' },
          breadcrumb: { '@id': pageUrl + '#crumbs' }, mainEntity: { '@id': pageUrl + '#list' } },
        { '@type': 'BreadcrumbList', '@id': pageUrl + '#crumbs', itemListElement: [['Nikita Sinopalnikov', SITE + '/'], ['Музыкальные чарты', pageUrl]].map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) },
        { '@type': 'ItemList', '@id': pageUrl + '#list', name: h1Text, numberOfItems: pages.length,
          itemListElement: plats.flatMap(p => regionsOf(p).map(c => [p, c])).map(([p, c], i) => ({ '@type': 'ListItem', position: i + 1, name: `${PLAT[p]}: ${CTRY[c]}`, url: SITE + url(p, c) })) }
      ]
    };
    const links = Object.fromEntries(regionsOf('mega').map(x => [x, url('mega', x)]));
    let html = template;
    html = put(html, 'CHART', sections);
    html = put(html, 'APP', `<script>
// Старые ссылки вида /charts/?region=cis ведут на страницу МЕГА ЧАРТа региона.
{const l=${json(links)},u=new URLSearchParams(location.search).get('region');if(u&&l[u])location.replace(l[u])}
// Ссылка «Как считается» раскрывает пояснение в блоке «О данных».
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a[href="#mega-how"]');if(a)document.getElementById('mega-how').open=true});
// Стрелки прокрутки карточек.
for(const s of document.querySelectorAll('.hs')){
  const g=s.querySelector('.hgrid'),n=s.querySelector('.hnav');if(!n)continue;
  const[p,x]=n.children,upd=()=>{n.hidden=g.scrollWidth<=g.clientWidth+2;p.disabled=g.scrollLeft<4;x.disabled=g.scrollLeft+g.clientWidth>=g.scrollWidth-4};
  let run=0,goal=null;
  n.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    const from=g.scrollLeft,max=g.scrollWidth-g.clientWidth,step=284*Math.max(1,Math.floor(g.clientWidth/284));
    goal=Math.max(0,Math.min(max,(goal??from)+b.dataset.dir*step));
    const to=goal,id=++run,t0=performance.now(),ms=matchMedia('(prefers-reduced-motion: reduce)').matches?0:420;
    const tick=()=>{if(id!==run)return;const k=ms?Math.min(1,(performance.now()-t0)/ms):1;g.scrollLeft=from+(to-from)*(1-Math.pow(1-k,3));if(k<1)requestAnimationFrame(tick);else{goal=null;upd()}};
    tick();
  });
  g.addEventListener('scroll',upd,{passive:true});addEventListener('resize',upd);upd();
}
</script>`);
    html = put(html, 'HEAD', headHtml(title, desc, h1Text, pageUrl));
    html = put(html, 'LD', `<script type="application/ld+json">${json(ld)}</script>`);
    html = put(html, 'INTRO', `\n  <h1>Музыкальные чарты: <span>ТОП</span> лучших песен</h1>\n  <p class="ilead">Актуальные чарты музыкальных сервисов в одном месте.<br>Обновлено: <time datetime="${esc(updated)}">${esc(msk(updated))}</time> МСК</p>\n`);
    html = put(html, 'NAV', `\n    <nav class="chips" id="chips" aria-label="Чарты на странице">${plats.map(x => `<a class="chip${x === 'mega' ? ' mega' : ''}" href="#${PLAT_SLUG[x]}">${esc(PLAT[x])}</a>`).join('')}</nav>\n`);
    html = common(html, updated);
    save('', html);
    written.push({ url: pageUrl, date: ymdIso(updated), hub: true });
  }

  for (const pg of pages) {
    const { p, c } = pg, isMega = p === 'mega';
    const rows = pg.rows.slice().sort((a, b) => a[0] - b[0]);
    const top = rows[0], pageUrl = SITE + url(p, c);
    const no1 = top ? `«${top[3]}» (${top[4]})` : '';
    const h1 = isMega
      ? `МЕГА ЧАРТ: ТОП-${pg.count} песен <span>${esc(CTRY_GEN[c])}</span>`
      : `Чарт ${esc(PLAT_GEN[p])}: ТОП-${pg.count} песен <span>${esc(CTRY_GEN[c])}</span>`;
    const h1Text = h1.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
    const mp = megaPlats(megaSources(c)).map(x => PLAT[x]);
    const title = isMega ? `${h1Text} по всем сервисам | Музыкальные чарты` : `${h1Text} | Музыкальные чарты`;
    const desc = isMega
      ? `МЕГА ЧАРТ ${CTRY_GEN[c]}: ТОП-${pg.count} песен по всем сервисам сразу — ${mp.join(', ')}. №1 — ${no1}. Обновлено ${ymd(pg.date)}.`
      : WEEKLY[p]
        ? `Недельный чарт ${PLAT_GEN[p]} ${CTRY_PREP[c]}: ТОП-${pg.count} песен по просмотрам. №1 — ${no1}. Места, движение, пик трека и недели в чарте. Неделя по ${ymd(pg.date)}.`
        : `Чарт ${PLAT_GEN[p]} ${CTRY_PREP[c]}: ТОП-${pg.count} песен. №1 — ${no1}. Места, движение, пик трека и дни в чарте. Чарт от ${ymd(pg.date)}.`;
    const lead = isMega
      ? `<p class="ilead"><b>МЕГА ЧАРТ</b> — сводный рейтинг чартов музыкальных сервисов: ${esc(mp.join(', '))}. <a href="#mega-how">Как считается</a></p>`
      : `<p class="ilead">${pg.count} самых популярных треков ${esc(PLAT_GEN[p])} ${esc(CTRY_PREP[c])}${WEEKLY[p] ? ' за неделю, по просмотрам' : ''}.</p>`;

    const head = headHtml(title, desc, h1Text, pageUrl);
    const shown = isMega ? rows : rows.slice(0, SHOW);
    const crumbs = [{ n: 'Nikita Sinopalnikov', u: SITE + '/' }, { n: 'Музыкальные чарты', u: SITE + '/charts/' }];
    crumbs.push({ n: h1Text, u: pageUrl });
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
    <label id="regWrap">Регион <span class="rsel"><span class="rnow">${esc(CTRY[c])}</span><select id="fCountry" aria-label="Регион">${opts}</select></span></label>`;

    const ctx = { from: pg.from, topFrom: pg.topFrom || data.top_days_from || '', date: pg.date, first: pg.first, weekly: !!WEEKLY[p] };
    const rowsHtml = '\n' + shown.map((r, i) => makeRow(r, i, ctx, isMega && i >= SHOW)).join('') + '\n  ';
    const more = (isMega ? rows.length > SHOW : pg.count > SHOW) ? '<button id="more" type="button">Показать все</button>' : '';
    const seed = { platform: p, country: c, all: isMega, stats_from: pg.from, top_days_from: pg.topFrom || data.top_days_from || '', chart_date: pg.date, first: pg.first };

    let html = template;
    html = put(html, 'HEAD', head);
    html = put(html, 'LD', `<script type="application/ld+json">${json(ld)}</script>`);
    html = put(html, 'INTRO', `\n  <a class="allch" href="/charts/">← Все чарты</a>\n  <h1>${h1}</h1>\n  ${lead}\n`);
    html = put(html, 'NAV', '\n' + nav + '\n');
    html = put(html, 'CAP', esc(`${PLAT[p]} · ${CTRY[c]} · ${WEEKLY[p] ? 'неделя по ' : ''}${ymd(pg.date)}`));
    const collected = !isMega && /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(pg.collected || '') ? `Снимок от ${ymd(pg.collected)} ${pg.collected.slice(11)} МСК` : '';
    html = put(html, 'COLLECTED', esc(collected));
    html = put(html, 'ROWS', rowsHtml);
    html = put(html, 'MORE', more);
    html = common(html, pg.updated);
    html = put(html, 'SEED', `<script type="application/json" id="seed">${json(seed)}</script>`);

    save(slug(p, c), html);
    written.push({ url: SITE + url(p, c), date: pg.date, mega: isMega });
  }

  // sitemap.xml рядом с папкой charts: блок между <!--CHARTS--> и <!--/CHARTS-->
  const sm = path.join(dir, '..', 'sitemap.xml');
  if (fs.existsSync(sm)) {
    let x = fs.readFileSync(sm, 'utf8');
    const block = '<!--CHARTS-->\n' + written.map(w => `  <url><loc>${w.url}</loc><lastmod>${String(w.date).slice(0, 10)}</lastmod><changefreq>daily</changefreq><priority>${w.hub ? '0.9' : w.mega ? '0.7' : '0.6'}</priority></url>`).join('\n') + '\n  <!--/CHARTS-->';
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
    return { platform: ch.platform, country: ch.country, chart_date: ch.chart_date, collected_at: ch.collected_at || '', count: rows.length, first: rows.length > 1 && rows.every(r => r[1] == null), rows: rows.slice(0, SHOW),
             ...(ch.stats_from ? { stats_from: ch.stats_from } : {}), ...(ch.top_days_from ? { top_days_from: ch.top_days_from } : {}) };
  });
  for (const o of (old && old.sources) || []) if (!sources.some(s => s.platform === o.platform && s.country === o.country)) sources.push(o);
  return { updated: meta.updated || new Date().toISOString(), stats_from: meta.stats_from || '', top_days_from: meta.top_days_from || '', sources };
}

module.exports = { buildPages, pagesData, url, slug, inMegaRegion };
