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
const path = require("path");
const { buildPages, pagesData } = require("./pages.js");

const PLAT = { vk_music: 'VK Музыка', yandex_music: 'Яндекс Музыка', zvuk: 'Звук', kion_music: 'КИОН Музыка', apple_music: 'Apple Music', spotify: 'Spotify', shazam: 'Shazam', youtube_music: 'YouTube Music' };
const ORDER = Object.keys(PLAT);
const CTRY = { global: 'Мир', cis: 'СНГ', az: 'Азербайджан', am: 'Армения', by: 'Беларусь', ge: 'Грузия', kz: 'Казахстан', kg: 'Киргизия', md: 'Молдова', ru: 'Россия', tj: 'Таджикистан', tm: 'Туркменистан', uz: 'Узбекистан', ua: 'Украина' };
// Сначала Мир и СНГ, потом страны по алфавиту.
const REGIONS = ['global', 'cis', ...Object.keys(CTRY).filter(c => c !== 'global' && c !== 'cis').sort((a, b) => CTRY[a].localeCompare(CTRY[b], 'ru'))];
// В СНГ входят общий чарт СНГ, Россия и страны Содружества.
const CIS = ['cis', 'ru', 'kz', 'by', 'uz', 'kg', 'tj', 'tm', 'am', 'az', 'md'];
const DEFAULT_REGION = 'ru';   // какая вкладка открыта без JS (и для поисковиков)
const MIN_PLATFORMS = 3;       // меньше сервисов во всех чартах — не обновляем, оставляем прежний блок
const FIELDS = ['position', 'prev_position', 'peak_position', 'track', 'artist', 'label', 'streams', 'top_days', 'cover', 'status', 'debut_date', 'debut_position', 'chart_days', 'no1_days'];
// Чьё написание названия и артиста показывать, если площадки пишут по-разному.
const NAME_PREF = ['apple_music', 'yandex_music', 'zvuk', 'vk_music', 'kion_music', 'shazam', 'spotify', 'youtube_music'];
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
  return rank(charts).slice(0, 5).map(t => ({ track: t.track, artist: t.artist, cover: t.cover }));
}
function rank(charts) {
  const map = new Map(), per = {};
  for (const c of charts) per[c.platform] = (per[c.platform] || 0) + 1;
  for (const c of charts) for (const r of c.rows) {
    const pos = Number(r[0]); if (!(pos >= 1 && pos <= 100) || !r[3]) continue;
    const k = keyOf(r[3], r[4]);
    let t = map.get(k);
    if (!t) map.set(k, t = { key: k, track: r[3], artist: r[4], cover: '', label: '', score: 0, best: 999, plats: new Map(), np: 99, seen: new Set() });
    const ck = c.platform + '|' + c.country; if (t.seen.has(ck)) continue; t.seen.add(ck);
    t.score += (101 - pos) / per[c.platform];
    if (!t.plats.has(c.platform) || pos < t.plats.get(c.platform)) t.plats.set(c.platform, pos);
    if (pos < t.best) t.best = pos;
    const np = NAME_PREF.indexOf(c.platform); if (np >= 0 && np < t.np) { t.np = np; t.track = r[3]; t.artist = r[4]; }
    if (!t.cover && /^https:\/\//.test(r[8] || '')) t.cover = r[8];
    if (!t.label && r[5]) t.label = String(r[5]);
  }
  return [...map.values()]
    .sort((a, b) => b.score - a.score || b.plats.size - a.plats.size || a.best - b.best);
}

// МЕГА ЧАРТ: те же очки, что у ТОП-5, но 100 позиций для каждого региона, где есть хотя бы 2 сервиса.
// История (прошлое место, пик, дебют, дни в чарте и на №1) хранится в самом charts/mega.json.
const MEGA_SIZE = 100, MEGA_MIN_PLATFORMS = 2, MEGA_KEEP_DAYS = 60;
const mskDate = d => new Date(d.getTime() + 3 * 3600e3).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
function computeMega(charts, old, now) {
  now = now || new Date();
  const D = mskDate(now);
  old = old && old.date ? old : null;
  // предыдущий день, по которому считается «прошлое место»
  const prevDay = !old ? null : old.date < D ? old.date : (old.prev_date || null);
  const out = { updated: now.toISOString(), date: D, prev_date: prevDay, from: (old && old.from) || D, regions: {}, hist: {} };
  for (const r of REGIONS) {
    const cs = charts.filter(c => (r === 'cis' ? CIS.includes(c.country) : c.country === r));
    if (new Set(cs.map(c => c.platform)).size < MEGA_MIN_PLATFORMS) continue;
    const list = rank(cs).slice(0, MEGA_SIZE);
    const H = (old && old.hist && old.hist[r]) || {}, NH = {};
    const hadRegion = !!(old && old.regions && old.regions[r]);
    out.regions[r] = list.map((t, i) => {
      const pos = i + 1, h = H[t.key];
      let e;
      if (!h) e = { pk0: null, peak: pos, deb: D, dpos: pos, days: 1, last: D, pos, prev: null, st: hadRegion ? 'new' : null, n1: pos === 1 ? 1 : 0, n1d: pos === 1 ? D : '' };
      else if (h.last === D) e = { ...h, pos, peak: h.pk0 == null ? pos : Math.min(h.pk0, pos), dpos: h.deb === D ? pos : h.dpos };   // повторный расчёт в тот же день: дневные значения заменяются
      else e = { ...h, days: h.days + 1, last: D, pos, pk0: h.peak, peak: Math.min(h.peak, pos), prev: h.last === prevDay ? h.pos : null, st: h.last === prevDay ? null : 're' };
      if (pos === 1 && e.n1d !== D) { e.n1 = (e.n1 || 0) + 1; e.n1d = D; }
      NH[t.key] = e;
      const plats = [...t.plats].sort((a, b) => a[1] - b[1] || ORDER.indexOf(a[0]) - ORDER.indexOf(b[0])).map(([p, n]) => p + ':' + n).join('|');
      // поля как у обычных чартов на странице + список площадок с местами
      return [pos, e.prev, e.peak, t.track, t.artist, t.label || '', null, null, t.cover || '', e.st, e.deb, e.dpos, e.days, e.n1 || null, plats];
    });
    // треки, выпавшие из чарта, помним ещё MEGA_KEEP_DAYS дней — для пометки «Возврат» и пика
    for (const [k, h] of Object.entries(H)) if (!NH[k] && daysBetween(h.last, D) <= MEGA_KEEP_DAYS) NH[k] = h;
    out.hist[r] = NH;
  }
  return out;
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

// Блок «ТОП-5 треков СНГ» на странице «Артистам» (главная /, /en/, /ka/) — между <!--T5HOME--> и <!--/T5HOME-->.
const HOME = {
  ru: { h: "ТОП-5 треков <span class=\"t5r\">СНГ</span>", go: "Смотреть чарты", cover: "Обложка" },
  en: { h: "Top 5 tracks in the <span class=\"t5r\">CIS</span>", go: "View charts", cover: "Cover" },
  ka: { h: "ტოპ-5 ტრეკი <span class=\"t5r\">დსთ</span>-ში", go: "ჩარტების ნახვა", cover: "ყდა" }
};
function renderHome(res, lang) {
  // на английской и грузинской версиях блока нет: страницы чартов только на русском
  if (lang && lang !== "ru") return "<!--T5HOME-->\n<!--/T5HOME-->";
  const L = HOME[lang] || HOME.ru, list = res.cis || res.ru || [];
  const card = (t, i) => {
    const img = t.cover ? `<img src="${esc(t.cover)}" alt="${L.cover}: ${esc(t.track)} — ${esc(t.artist)}" width="56" height="56" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : "";
    return `<li class="t5"><span class="t5n">${i + 1}</span><span class="t5c">${img}</span><span class="t5t"><b title="${esc(t.track)}">${esc(t.track)}</b><span title="${esc(t.artist)}">${esc(t.artist)}</span></span></li>`;
  };
  return `<!--T5HOME-->
<section class="t5h" id="top5" aria-labelledby="h-t5"><div class="wrap">
 <h2 class="t5hd" id="h-t5">${L.h}</h2>
 <ol class="t5l">
  ${list.map(card).join("\n  ")}
 </ol>
 <a class="t5go" href="/charts/">${L.go} <span aria-hidden="true">→</span></a>
</div></section>
<!--/T5HOME-->`;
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
      const snapshot = d.source;
      if (!snapshot || snapshot.platform !== s.platform || snapshot.country !== s.country || !snapshot.chart_date || !snapshot.rows?.length) {
        throw new Error('Ответ не содержит снимка запрошенного чарта');
      }
      charts.push({ platform: snapshot.platform, country: snapshot.country, chart_date: snapshot.chart_date,
        collected_at: snapshot.collected_at || '', rows: norm(snapshot.rows, d.fields),
        stats_from: snapshot.stats_from || '', top_days_from: snapshot.top_days_from || '' });
    } catch (e) { console.warn(`${s.platform}/${s.country}: ${e.message}`); }
  }
  charts.meta = { updated: index.updated, stats_from: index.stats_from, top_days_from: index.top_days_from };
  return charts;
}

async function main() {
  const args = process.argv.slice(2), fi = args.findIndex(a => a.startsWith("--"));
  const files = fi < 0 ? args : args.slice(0, fi), flag = fi < 0 ? null : args[fi], input = fi < 0 ? null : args[fi + 1];
  const [file, ...homes] = files;
  if (!file) throw new Error("укажите путь к charts/index.html (и, по желанию, к страницам с блоком «Артистам»)");
  let res, got = "";
  if (flag === "--result") res = JSON.parse(fs.readFileSync(input, "utf8"));
  else {
    const got0 = flag === "--input" ? JSON.parse(fs.readFileSync(input, "utf8")) : await fromApps();
    const meta = got0.meta || {};
    const charts = (Array.isArray(got0) ? got0 : got0.charts || []).filter(c => c.rows && c.rows.length);
    charts.meta = meta;
    const np = new Set(charts.map(c => c.platform)).size;
    if (np < MIN_PLATFORMS) { note(`Пришли данные только по ${np} сервисам (${charts.length} чартов) — ТОП-5 не меняю`, "warning"); return; }
    res = compute(charts);
    got = `${charts.length} чартов, ${np} сервисов`;
    // МЕГА ЧАРТ — рядом со страницей чартов, история берётся из прошлой версии файла
    const mf = path.join(path.dirname(file), "mega.json");
    const hf = path.join(path.dirname(file), "mega-hist.json");   // история отдельно, чтобы страница её не скачивала
    let old = null; try { old = JSON.parse(fs.readFileSync(mf, "utf8")); old.hist = JSON.parse(fs.readFileSync(hf, "utf8")); } catch (e) {}
    const { hist, ...mega } = computeMega(charts, old);
    fs.writeFileSync(mf, JSON.stringify(mega) + "\n");
    fs.writeFileSync(hf, JSON.stringify(hist) + "\n");
    // данные для отдельных страниц чартов: первые 10 строк каждого чарта сервиса
    const pf = path.join(path.dirname(file), "pages.json");
    let oldPd = null; try { oldPd = JSON.parse(fs.readFileSync(pf, "utf8")); } catch (e) {}
    fs.writeFileSync(pf, JSON.stringify(pagesData(charts, charts.meta, oldPd)) + "\n");
    got += `, МЕГА ЧАРТ: ${Object.keys(mega.regions).length} регионов`;
  }
  let changed = false;
  const put = (f, re, fn, label) => {
    const html = fs.readFileSync(f, "utf8");
    if (!re.test(html)) throw new Error(`в ${f} нет меток ${label}`);
    const next = html.replace(re, fn(html));
    if (next !== html) { fs.writeFileSync(f, next); changed = true; }
  };
  // отдельные страницы чартов из шаблона (его кладёт рядом deploy) — /charts/, /charts/megachart-world/, /charts/vk-music-russia/ …
  const tpl = path.join(__dirname, "charts-template.html"), dir = path.dirname(file);
  if (fs.existsSync(tpl) && fs.existsSync(path.join(dir, "pages.json")) && fs.existsSync(path.join(dir, "mega.json"))) {
    const n = buildPages(dir, fs.readFileSync(tpl, "utf8"), JSON.parse(fs.readFileSync(path.join(dir, "pages.json"), "utf8")), JSON.parse(fs.readFileSync(path.join(dir, "mega.json"), "utf8"))).length;
    got += (got ? ", " : "") + "страниц чартов: " + n;
  }
  // старый блок ТОП-5 на странице чартов — только если в ней ещё есть метки
  if (/<!--TOP5-->/.test(fs.readFileSync(file, "utf8"))) put(file, /<!--TOP5-->[\s\S]*?<!--\/TOP5-->/, () => () => render(res), "<!--TOP5-->");
  for (const h of homes) put(h, /<!--T5HOME-->[\s\S]*?<!--\/T5HOME-->/, html => () => renderHome(res, ((html.match(/<html[^>]*data-pl="(\w+)"/) || [])[1]) || "ru"), "<!--T5HOME-->");
  const json = path.join(path.dirname(file), "top5.json"), js = JSON.stringify(res, null, 1) + "\n";
  if (!fs.existsSync(json) || fs.readFileSync(json, "utf8") !== js) { fs.writeFileSync(json, js); changed = true; }
  const summary = REGIONS.filter(r => res[r]).map(r => `${CTRY[r]}: ${res[r].map(t => t.track).join(" · ")}`).join("\n");
  note(`ТОП-5 ${changed ? "обновлён" : "не изменился"}${got ? " (" + got + ")" : ""}\n` + summary);
}

if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
module.exports = { compute, computeMega, render, renderHome, keyOf };
