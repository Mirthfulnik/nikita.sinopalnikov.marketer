// Сводный ТОП-5 треков по всем площадкам для каждого региона — статичный блок в charts/index.html,
// чтобы его видели поисковики и ИИ-боты (они не проходят капчу и часто не выполняют JS).
// Переключение регионов делает скрипт самой страницы: он показывает нужную вкладку.
//
// Запуск:
//   APPS_URL=… APPS_KEY=… node top5.js charts/index.html      — данные из Apps Script
//   node top5.js charts/index.html --input charts.json         — чарты из файла (для проверки)
//   node top5.js charts/index.html --result top.json           — готовый расчёт из файла
// Блок вписывается между <!--TOP5--> и <!--/TOP5-->. Если данных мало, страница не меняется.

const fs = require('fs');

const PLAT = { vk_music: 'VK Музыка', yandex_music: 'Яндекс Музыка', zvuk: 'Звук', kion_music: 'КИОН Музыка', apple_music: 'Apple Music', spotify: 'Spotify', shazam: 'Shazam' };
const ORDER = Object.keys(PLAT);
const CTRY = { global: 'Мир', cis: 'СНГ', az: 'Азербайджан', am: 'Армения', by: 'Беларусь', ge: 'Грузия', kz: 'Казахстан', kg: 'Киргизия', md: 'Молдова', ru: 'Россия', tj: 'Таджикистан', tm: 'Туркменистан', uz: 'Узбекистан', ua: 'Украина' };
// Сначала Мир и СНГ, потом страны по алфавиту.
const REGIONS = ['global', 'cis', ...Object.keys(CTRY).filter(c => c !== 'global' && c !== 'cis').sort((a, b) => CTRY[a].localeCompare(CTRY[b], 'ru'))];
// В СНГ входят общий чарт СНГ, Россия и страны Содружества.
const CIS = ['cis', 'ru', 'kz', 'by', 'uz', 'kg', 'tj', 'tm', 'am', 'az', 'md'];
const DEFAULT_REGION = 'ru';   // какая вкладка открыта без JS (и для поисковиков)
const MIN_PLATFORMS = 3;       // меньше сервисов во всех чартах — не обновляем, оставляем прежний блок
const FIELDS = ['position', 'prev_position', 'peak_position', 'track', 'artist', 'label', 'streams', 'top_days', 'cover', 'status'];
// Чьё написание названия и артиста показывать, если площадки пишут по-разному.
const NAME_PREF = ['apple_music', 'yandex_music', 'zvuk', 'vk_music', 'kion_music', 'shazam', 'spotify'];
const SITE = 'https://nikita-sinopalnikov-marketer.ru/charts/';

// В GitHub Actions итог виден как заметка у запуска, без входа в аккаунт.
const note = (msg, level) => { console.log(msg); if (process.env.GITHUB_ACTIONS) console.log(`::${level || 'notice'} title=ТОП-5::${String(msg).replace(/\r?\n/g, '%0A')}`); };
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
// У одного сервиса может быть несколько чартов в регионе (например, в СНГ) — берём среднее по ним,
// чтобы каждый сервис весил одинаково, а потом складываем сервисы.
function build(charts) {
  const map = new Map(), per = {};
  for (const c of charts) per[c.platform] = (per[c.platform] || 0) + 1;
  for (const c of charts) for (const r of c.rows) {
    const pos = Number(r[0]); if (!(pos >= 1 && pos <= 100) || !r[3]) continue;
    const k = keyOf(r[3], r[4]);
    let t = map.get(k);
    if (!t) map.set(k, t = { track: r[3], artist: r[4], cover: '', score: 0, best: 999, plats: new Set(), np: 99, seen: new Set() });
    const ck = c.platform + '|' + c.country; if (t.seen.has(ck)) continue; t.seen.add(ck);
    t.score += (101 - pos) / per[c.platform];
    t.plats.add(c.platform);
    if (pos < t.best) t.best = pos;
    const np = NAME_PREF.indexOf(c.platform); if (np >= 0 && np < t.np) { t.np = np; t.track = r[3]; t.artist = r[4]; }
    if (!t.cover && /^https:\/\//.test(r[8] || '')) t.cover = r[8];
  }
  return [...map.values()]
    .sort((a, b) => b.score - a.score || b.plats.size - a.plats.size || a.best - b.best)
    .slice(0, 5)
    .map(t => ({ track: t.track, artist: t.artist, cover: t.cover }));
}

// ТОП-5 для каждого региона, где есть хотя бы один чарт.
function compute(charts) {
  const out = {};
  for (const r of REGIONS) {
    const cs = charts.filter(c => (r === 'cis' ? CIS.includes(c.country) : c.country === r));
    if (cs.length) out[r] = build(cs);
  }
  return out;
}

function render(res) {
  const regs = REGIONS.filter(r => res[r] && res[r].length);
  const def = regs.includes(DEFAULT_REGION) ? DEFAULT_REGION : regs[0];
  const card = (t, i) => {
    const img = t.cover ? `<img src="${esc(t.cover)}" alt="Обложка: ${esc(t.track)} — ${esc(t.artist)}" width="56" height="56" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
    return `<li class="t5"><span class="t5n">${i + 1}</span><span class="t5c">${img}</span><span class="t5t"><b title="${esc(t.track)}">${esc(t.track)}</b><span title="${esc(t.artist)}">${esc(t.artist)}</span></span></li>`;
  };
  const panels = regs.map(r => `  <ol class="t5l" data-r="${r}" data-n="${esc(CTRY[r])}" aria-label="ТОП-5: ${esc(CTRY[r])}"${r === def ? '' : ' hidden'}>
    ${res[r].map(card).join('\n    ')}
  </ol>`).join('\n');
  const ld = {
    '@context': 'https://schema.org', '@graph': regs.map(r => ({
      '@type': 'ItemList', '@id': SITE + '#top5-' + r, name: `ТОП-5 треков по всем площадкам: ${CTRY[r]}`, numberOfItems: res[r].length,
      itemListElement: res[r].map((t, i) => ({ '@type': 'ListItem', position: i + 1, item: { '@type': 'MusicRecording', name: t.track, byArtist: { '@type': 'MusicGroup', name: t.artist }, ...(t.cover ? { image: t.cover } : {}) } }))
    }))
  };
  return `<!--TOP5-->
<section class="t5s" aria-labelledby="t5h"><div class="wrap">
  <div class="t5hd"><h2 id="t5h"><span class="t5nw">ТОП-5 треков по всем<a class="t5x" href="#about" title="О данных" aria-label="О данных">*</a></span> площадкам</h2><span class="t5w"><span id="t5word">${esc(CTRY[def])}</span></span></div>
${panels}
</div></section>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<!--/TOP5-->`;
}

async function fromApps() {
  const APPS_URL = (process.env.APPS_URL || '').trim(), APPS_KEY = (process.env.APPS_KEY || '').trim();
  const miss = [['APPS_URL', APPS_URL], ['APPS_KEY', APPS_KEY]].filter(([, v]) => !v).map(([n]) => n);
  if (miss.length) throw new Error('не задано: ' + miss.join(', ') + '. Добавьте в Settings → Secrets and variables → Actions → вкладка Secrets → New repository secret');
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(APPS_URL.trim())) throw new Error('APPS_URL должен начинаться с https://script.google.com/');
  const get = async params => {
    const q = new URLSearchParams({ key: APPS_KEY, ...params });
    const r = await fetch(APPS_URL + (APPS_URL.includes('?') ? '&' : '?') + q, { redirect: 'follow', signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json(); if (d.error) throw new Error(d.error); return d;
  };
  const index = await get({});
  const srcs = (index.sources || []).filter(s => CTRY[s.country] && PLAT[s.platform]);
  const charts = [];
  for (const s of srcs) {
    try {
      const d = await get({ platform: s.platform, country: s.country });
      charts.push({ platform: s.platform, country: s.country, chart_date: s.chart_date, rows: norm((d.source && d.source.rows) || [], d.fields) });
    } catch (e) { console.warn(`${s.platform}/${s.country}: ${e.message}`); }
  }
  return charts;
}

async function main() {
  const [file, flag, input] = process.argv.slice(2);
  if (!file) throw new Error('укажите путь к charts/index.html');
  let res, got = '';
  if (flag === '--result') res = JSON.parse(fs.readFileSync(input, 'utf8'));
  else {
    const charts = (flag === '--input' ? JSON.parse(fs.readFileSync(input, 'utf8')) : await fromApps()).filter(c => c.rows && c.rows.length);
    const np = new Set(charts.map(c => c.platform)).size;
    if (np < MIN_PLATFORMS) { note(`Пришли данные только по ${np} сервисам (${charts.length} чартов) — ТОП-5 не меняю`, 'warning'); return; }
    res = compute(charts);
    got = `${charts.length} чартов, ${np} сервисов`;
  }
  const html = fs.readFileSync(file, 'utf8');
  const re = /<!--TOP5-->[\s\S]*?<!--\/TOP5-->/;
  if (!re.test(html)) throw new Error('в странице нет меток <!--TOP5--> … <!--/TOP5-->');
  const next = html.replace(re, () => render(res));
  const summary = REGIONS.filter(r => res[r]).map(r => `${CTRY[r]}: ${res[r].map(t => t.track).join(' · ')}`).join('\n');
  if (next === html) { note(`ТОП-5 не изменился${got ? ' (' + got + ')' : ''}\n` + summary); return; }
  fs.writeFileSync(file, next);
  note(`ТОП-5 обновлён${got ? ' (' + got + ')' : ''}\n` + summary);
}

if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
module.exports = { compute, render, keyOf };
