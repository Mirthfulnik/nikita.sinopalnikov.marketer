// Сводный ТОП-5 треков по всем площадкам — статичный блок в charts/index.html,
// чтобы его видели поисковики и ИИ-боты (они не проходят капчу и часто не выполняют JS).
//
// Запуск:
//   APPS_URL=… APPS_KEY=… node top5.js charts/index.html      — данные из Apps Script
//   node top5.js charts/index.html --input data.json           — данные из файла (для проверки)
// Блок вписывается между <!--TOP5--> и <!--/TOP5-->. Если данных мало, страница не меняется.

const fs = require('fs');

const PLAT = { vk_music: 'VK Музыка', yandex_music: 'Яндекс Музыка', zvuk: 'Звук', kion_music: 'КИОН Музыка', apple_music: 'Apple Music', spotify: 'Spotify', shazam: 'Shazam' };
const ORDER = Object.keys(PLAT);
// Сводный топ считаем по СНГ: Россия, общий чарт СНГ и чарты стран Содружества.
const COUNTRIES = ['ru', 'cis', 'kz', 'by', 'uz', 'kg', 'tj', 'tm', 'am', 'az', 'md'];
const MIN_PLATFORMS = 3;       // меньше сервисов — не обновляем, оставляем прежний блок
const FIELDS = ['position', 'prev_position', 'peak_position', 'track', 'artist', 'label', 'streams', 'top_days', 'cover', 'status'];
// Чьё написание названия и артиста показывать, если площадки пишут по-разному.
const NAME_PREF = ["apple_music", "yandex_music", "zvuk", "vk_music", "kion_music", "shazam", "spotify"];
const SITE = 'https://nikita-sinopalnikov-marketer.ru/charts/';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = s => { const m = String(s || '').match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? `${m[3]}.${m[2]}.${m[1]}` : ''; };

// Один и тот же трек на разных площадках пишется по-разному: «feat.», скобки, регистр, ё.
function keyOf(track, artist) {
  const clean = s => String(s || '').toLowerCase().replace(/ё/g, 'е')
    .replace(/\((?:feat|ft|prod|при уч)[^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\s(?:feat|ft)\.?\s.*$/, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const first = String(artist || '').split(/,|&|\sи\s|\sx\s|\sfeat\.?\s|\sft\.?\s/i)[0];
  return clean(track) + '|' + clean(first);
}

function norm(rows, fields) {
  if (!Array.isArray(fields) || FIELDS.every((n, i) => fields[i] === n)) return rows;
  const ix = FIELDS.map(n => fields.indexOf(n));
  return rows.map(r => ix.map(i => (i < 0 ? null : r[i])));
}

// Очки как в сводных хит-парадах: 1-е место — 100, 100-е — 1.
// У одного сервиса может быть много чартов по странам — берём среднее по ним,
// чтобы каждый сервис весил одинаково, а потом складываем сервисы.
function build(charts) {
  const map = new Map(), per = {};
  for (const c of charts) per[c.platform] = (per[c.platform] || 0) + 1;
  for (const c of charts) for (const r of c.rows) {
    const pos = Number(r[0]); if (!(pos >= 1 && pos <= 100) || !r[3]) continue;
    const k = keyOf(r[3], r[4]);
    let t = map.get(k);
    if (!t) map.set(k, t = { track: r[3], artist: r[4], cover: '', score: 0, best: 999, on: [], np: 99, seen: new Set() });
    const ck = c.platform + '|' + c.country; if (t.seen.has(ck)) continue; t.seen.add(ck);
    t.score += (101 - pos) / per[c.platform];
    const o = t.on.find(o => o.p === c.platform);
    if (!o) t.on.push({ p: c.platform, pos }); else if (pos < o.pos) o.pos = pos;
    if (pos < t.best) t.best = pos;
    const np = NAME_PREF.indexOf(c.platform); if (np >= 0 && np < t.np) { t.np = np; t.track = r[3]; t.artist = r[4]; }
    if (!t.cover && /^https:\/\//.test(r[8] || '')) t.cover = r[8];
  }
  return [...map.values()]
    .sort((a, b) => b.score - a.score || b.on.length - a.on.length || a.best - b.best)
    .slice(0, 5)
    .map(t => ({ ...t, on: t.on.sort((a, b) => a.pos - b.pos || ORDER.indexOf(a.p) - ORDER.indexOf(b.p)) }));
}

function render(top, charts, date) {
  const plats = [...new Set(charts.map(c => c.platform))];
  const names = plats.map(p => PLAT[p]).join(', ');
  const items = top.map((t, i) => {
    const img = t.cover ? `<img src="${esc(t.cover)}" alt="Обложка: ${esc(t.track)} — ${esc(t.artist)}" width="56" height="56" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
    return `<li class="t5"><span class="t5n">${i + 1}</span><span class="t5c">${img}</span><span class="t5t"><b title="${esc(t.track)}">${esc(t.track)}</b><span title="${esc(t.artist)}">${esc(t.artist)}</span></span></li>`;
  }).join('\n    ');
  const ld = {
    '@context': 'https://schema.org', '@type': 'ItemList', '@id': SITE + '#top5',
    name: `ТОП-5 треков по всем площадкам, СНГ, ${fmtDate(date)}`,
    description: `Сводный рейтинг по чартам России и стран СНГ: ${names}.`, numberOfItems: top.length,
    itemListElement: top.map((t, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'MusicRecording', name: t.track, byArtist: { '@type': 'MusicGroup', name: t.artist }, ...(t.cover ? { image: t.cover } : {}) } }))
  };
  return `<!--TOP5-->
<section class="t5s" aria-labelledby="t5h"><div class="wrap">
  <div class="t5head"><h2 id="t5h">ТОП-5 треков по всем площадкам</h2><span>СНГ · <time datetime="${esc(date)}">${fmtDate(date)}</time></span></div>
  <ol class="t5l">
    ${items}
  </ol>
</div></section>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<!--/TOP5-->`;
}

async function fromApps() {
  const { APPS_URL, APPS_KEY } = process.env;
  if (!APPS_URL || !APPS_KEY) throw new Error('нужны APPS_URL и APPS_KEY');
  const get = async params => {
    const q = new URLSearchParams({ key: APPS_KEY, ...params });
    const r = await fetch(APPS_URL + (APPS_URL.includes('?') ? '&' : '?') + q, { redirect: 'follow', signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json(); if (d.error) throw new Error(d.error); return d;
  };
  const index = await get({});
  const srcs = (index.sources || []).filter(s => COUNTRIES.includes(s.country) && PLAT[s.platform]);
  const charts = [];
  for (const s of srcs) {
    try {
      const d = await get({ platform: s.platform, country: s.country });
      charts.push({ platform: s.platform, country: s.country, chart_date: s.chart_date, rows: norm((d.source && d.source.rows) || [], d.fields) });
    } catch (e) { console.warn(`${s.platform}: ${e.message}`); }
  }
  return charts;
}

(async () => {
  const [file, flag, input] = process.argv.slice(2);
  if (!file) throw new Error('укажите путь к charts/index.html');
  const charts = (flag === '--input' ? JSON.parse(fs.readFileSync(input, 'utf8')) : await fromApps())
    .filter(c => c.rows && c.rows.length).sort((a, b) => ORDER.indexOf(a.platform) - ORDER.indexOf(b.platform));
  const np = new Set(charts.map(c => c.platform)).size;
  if (np < MIN_PLATFORMS) { console.log(`сервисов только ${np}, блок не меняю`); return; }
  const date = charts.map(c => c.chart_date || '').sort().pop() || new Date().toISOString().slice(0, 10);
  const top = build(charts);
  const html = fs.readFileSync(file, 'utf8');
  const re = /<!--TOP5-->[\s\S]*?<!--\/TOP5-->/;
  if (!re.test(html)) throw new Error('в странице нет меток <!--TOP5--> … <!--/TOP5-->');
  const next = html.replace(re, () => render(top, charts, date));
  if (next === html) { console.log('без изменений'); return; }
  fs.writeFileSync(file, next);
  console.log(`ТОП-5 на ${date} по ${charts.length} чартам:\n` + top.map((t, i) => `${i + 1}. ${t.artist} — ${t.track} (${t.score})`).join('\n'));
})().catch(e => { console.error(e.message); process.exit(1); });
