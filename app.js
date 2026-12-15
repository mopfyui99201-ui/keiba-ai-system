/* app.js - 競馬AI予想（閲覧用）ロジック */
'use strict';

const JRA_VENUES = ["東京","中山","京都","阪神","中京","新潟","福島","小倉","函館","札幌"];
const NAR_VENUES = ["大井","川崎","船橋","浦和","門別","盛岡","水沢","金沢","笠松","名古屋","園田","姫路","高知","佐賀"];
const BANEI_VENUES = ["帯広(ばんえい)"];
const VENUE_EVENTS = {
  "東京":["日本ダービー","天皇賞(秋)","ジャパンC","有馬記念"],"中山":["皐月賞","有馬記念","ホープフルS"],"京都":["菊花賞","天皇賞(春)","エリザベス女王杯"],"阪神":["桜花賞","宝塚記念","大阪杯"],
  "中京":["チャンピオンズC","名古屋大賞典"],"新潟":["新潟2歳S","新潟記念"],"福島":["福島記念","ラジオNIKKEI賞"],"小倉":["小倉記念","北九州記念"],"函館":["函館記念","函館2歳S"],"札幌":["札幌記念","札幌2歳S"],
  "大井":["東京大賞典","大井記念"],"川崎":["川崎記念","戸塚記念"],"船橋":["船橋記念"],"浦和":["浦和記念"],"門別":["門別記念"],"帯広(ばんえい)":["ばんえい記念"],"盛岡":["盛岡記念"],"水沢":["水沢記念"],
  "金沢":["金沢記念"],"笠松":["笠松記念"],"名古屋":["名古屋記念"],"園田":["園田記念"],"姫路":["姫路記念"],"高知":["高知記念"],"佐賀":["佐賀記念"]
};

const BIG_RACES = [
  {name:"皐月賞", meta:"JRA・3歳クラシック第1戦（4月・中山）", url:"https://www.jra.go.jp/keiba/"},
  {name:"東京優駿（日本ダービー）", meta:"JRA・3歳クラシック第2戦（5月・東京）", url:"https://www.jra.go.jp/keiba/"},
  {name:"宝塚記念", meta:"JRA・G1（6月・阪神）", url:"https://www.jra.go.jp/keiba/"},
  {name:"菊花賞", meta:"JRA・3歳クラシック第3戦（10月・京都）", url:"https://www.jra.go.jp/keiba/"},
  {name:"天皇賞（秋）", meta:"JRA・G1（10月・東京）", url:"https://www.jra.go.jp/keiba/"},
  {name:"エリザベス女王杯", meta:"JRA・G1牝馬限定（11月・京都）", url:"https://www.jra.go.jp/keiba/"},
  {name:"ジャパンカップ", meta:"JRA・G1・国際（11月・東京）", url:"https://www.jra.go.jp/keiba/"},
  {name:"マイルチャンピオンシップ", meta:"JRA・G1・国際（10月・京都）", url:"https://www.jra.go.jp/keiba/"},
  {name:"有馬記念", meta:"JRA・G1・年末の大一番（12月・中山）", url:"https://www.jra.go.jp/keiba/"},
  {name:"東京大賞典", meta:"NAR南関東・G1（12月・大井）", url:"https://www.keiba.go.jp/"},
  {name:"ばんえい記念", meta:"ばんえいG1・年間最大（12月頃・帯広）", url:"https://www.keiba.go.jp/"},
];

const RACE_PRESETS = [
  "（レースを選択してください）",
  "東京11R エリザベス女王杯",
  "中山11R 有馬記念",
  "東京11R ジャパンカップ",
  "京都11R 菊花賞",
  "阪神11R 宝塚記念",
  "東京11R 日本ダービー",
  "大井11R 東京大賞典",
  "帯広 メイン ばんえい記念",
];

const LEARN_CATEGORIES = {
  g1:    {label:"大型イベント", venues:["（指定なし）","東京","京都","阪神","中山"]},
  jra:   {label:"中央競馬",     venues:JRA_VENUES},
  nar:   {label:"地方競馬",     venues:NAR_VENUES},
  banei: {label:"特殊競馬",     venues:["帯広（ばんえい）"]},
};

let venueData = {};
let venueToggles = {};
let predictionsHistory = [];
let learnings = [];
let latestData = null;
let windowLastTickets = '';
let windowLastTicketsBase = '';
let windowLastPred = null;
let windowLastHorses = [];
let windowLastTicketsObj = null;
let windowLastRecommendations = [];
let windowLastBudget = 0;
let selectedRaceName = '';
let editingLearnIndex = -1;
let reflections = [];
let stationItems = [];
let pendingPreds = [];
let autoFetchOn = true;
let condTrack = '良';
let condDist = '';
let condSurf = '';
let condMode = 'honmei';
const BET_TYPE_LABELS = {all:'すべて（総合）', tansho:'単勝', fukusho:'複勝', umaren:'馬連', wide:'ワイド', umatan:'馬単', sanrenpuku:'3連複', sanrentan:'3連単'};
const BET_MODE_LABELS = {honmei:'本命軸', hybrid:'ハイブリッド', ana:'穴狙い'};
let condBetType = BET_TYPE_LABELS[loadJSON('keiba_bet_type', 'all')] ? loadJSON('keiba_bet_type', 'all') : 'all';
/* AI重み係数（強化学習）：答え合わせ毎に自動進化。デフォルトはエンジン側と同値 */
const AI_WEIGHT_DEFAULTS = { market: 30, bias: 15, last3f: 15, jockey: 5, blood: 8, learn: 25, include: 5, oddsEdge: 2 };
let aiWeights = Object.assign({}, AI_WEIGHT_DEFAULTS, loadJSON('keiba_ai_weights', {}));
let weightLog = loadJSON('keiba_weight_log', []);
const pct = v => Math.min(100, Math.max(0, Math.round(v)));

/* ---------- 状態保存 ---------- */
function loadJSON(key, fb) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null || raw === undefined || raw === '') return fb;
    const parsed = JSON.parse(raw);
    if (parsed === null || parsed === undefined) return fb;
    if (Array.isArray(fb) && !Array.isArray(parsed)) return fb;
    if (fb && typeof fb === 'object' && !Array.isArray(fb) && (typeof parsed !== 'object' || Array.isArray(parsed))) return fb;
    return parsed;
  } catch (e) { return fb; }
}
function saveJSON(key, val) { localStorage.setItem(key, JSON.stringify(val)); }

/* ---------- 画面遷移（ホーム＋各専用画面） ---------- */
const SCREEN_TITLES = {
  predict: '予想・買い目', learn: '学習ファクター', stats: '成績・グラフ',
};
function setTab(tab) {
  tab = tab || 'predict';
  if (tab === 'home' || tab === 'events' || tab === 'jra' || tab === 'nar' || tab === 'banei') tab = 'predict';
  document.querySelectorAll('.tab-panel').forEach(p => {
    p.classList.toggle('active', p.id === 'panel-' + tab);
  });
  document.querySelectorAll('.tab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  const back = document.getElementById('back-btn');
  if (back) back.style.display = 'none';
  const sub = document.getElementById('app-sub');
  if (sub) sub.textContent = SCREEN_TITLES[tab] || '';
  if (tab === 'stats') { renderStatsPanel(); renderLearningGraph(); }
  window.scrollTo({top: 0});
}
function goHome() { setTab('predict'); }
function toggleManual() {
  const el = document.getElementById('manual-overlay');
  if (el) el.style.display = el.style.display === 'none' ? 'block' : 'none';
}
function toggleAccordion(header, sectionId) {
  const content = document.getElementById(sectionId);
  const toggle = header.querySelector('.accordion-toggle');
  const isOpen = content.classList.contains('open');
  document.querySelectorAll('.accordion-content.open').forEach(c => {
    c.classList.remove('open'); c.style.maxHeight = '0';
    const h = c.previousElementSibling;
    if (h) { h.classList.remove('active'); const t = h.querySelector('.accordion-toggle'); if (t) t.textContent = '▼'; }
  });
  if (!isOpen) {
    content.classList.add('open'); content.style.maxHeight = '640px';
    header.classList.add('active'); toggle.textContent = '▲';
  }
}
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

/* ---------- 競馬場リスト ---------- */
function buildVenues() {
  const jraGrid = document.getElementById('jra-venues');
  const narGrid = document.getElementById('nar-venues');
  const baneiGrid = document.getElementById('banei-venues');
  if (!jraGrid || !narGrid) return;
  jraGrid.innerHTML = ''; narGrid.innerHTML = '';
  if (baneiGrid) baneiGrid.innerHTML = '';
  [...JRA_VENUES, ...NAR_VENUES, ...BANEI_VENUES].forEach(v => {
    const isJRA = JRA_VENUES.includes(v);
    const isBanei = BANEI_VENUES.includes(v);
    const d = venueData[v] || {};
    const events = VENUE_EVENTS[v] || [];
    const mainEvent = events[0] || '通常開催';
    const allEvents = events.join(' / ') || 'なし';
    const favOn = venueToggles[v] === true;
    const grid = isJRA ? jraGrid : (isBanei ? baneiGrid : narGrid);
    const row = document.createElement('div');
    row.className = 'venue-row';
    row.innerHTML =
      '<span class="venue-name" data-v="' + esc(v) + '">' + esc(v) + '</span>' +
      '<span class="venue-event"><span class="ev-star' + (d.favorite ? ' on' : '') + '">★</span>' + esc(mainEvent) + '</span>' +
      '<span class="fav-star' + (d.favorite ? ' on' : '') + '" data-v="' + esc(v) + '">★</span>' +
      '<div class="toggle' + (favOn ? ' active' : '') + '" data-v="' + esc(v) + '"></div>';
    grid.appendChild(row);
    const detail = document.createElement('div');
    detail.className = 'venue-detail';
    detail.id = 'detail-' + v;
    detail.innerHTML =
      '<div class="ev-title">主要ビッグイベント</div>' +
      '<div class="ev-list">' + esc(allEvents) + '</div>' +
      '<div class="memo-box">' +
        '<div class="memo-view" id="memo-view-' + esc(v) + '">' + esc(d.memo || '（メモなし）') + '</div>' +
        '<div class="memo-inputs">' +
          '<input type="text" id="memo-input-' + esc(v) + '" placeholder="攻略メモを入力...">' +
          '<button class="save" data-v="' + esc(v) + '">保存</button>' +
          '<button class="del" data-v="' + esc(v) + '">削除</button>' +
        '</div></div>';
    grid.appendChild(detail);
  });
}
function venueAction(v, action) {
  if (action === 'fav') {
    if (!venueData[v]) venueData[v] = {};
    venueData[v].favorite = !venueData[v].favorite;
    saveJSON('keiba_venue_data', venueData); buildVenues();
  } else if (action === 'toggle') {
    venueToggles[v] = venueToggles[v] === true ? false : true;
    saveJSON('keiba_venue_toggles', venueToggles);
    const el = document.querySelector('.toggle[data-v="' + v + '"]');
    if (el) el.classList.toggle('active', venueToggles[v] === true);
    renderFavorites();
  } else if (action === 'save') {
    const input = document.getElementById('memo-input-' + v);
    if (!venueData[v]) venueData[v] = {};
    venueData[v].memo = input ? input.value.trim() : '';
    saveJSON('keiba_venue_data', venueData);
    const view = document.getElementById('memo-view-' + v);
    if (view) view.textContent = venueData[v].memo || '（メモなし）';
    if (input) input.value = '';
  } else if (action === 'del') {
    if (venueData[v]) venueData[v].memo = '';
    saveJSON('keiba_venue_data', venueData);
    const view = document.getElementById('memo-view-' + v);
    if (view) view.textContent = '（メモなし）';
    const input = document.getElementById('memo-input-' + v);
    if (input) input.value = '';
  }
}
function toggleVenueDetail(v) {
  const detail = document.getElementById('detail-' + v);
  if (!detail) return;
  const wasOpen = detail.classList.contains('open');
  document.querySelectorAll('.venue-detail.open').forEach(d => d.classList.remove('open'));
  if (!wasOpen) detail.classList.add('open');
}

/* ---------- お気に入り一覧 ---------- */
function renderFavorites() {
  const groups = [
    ['fav-jra', JRA_VENUES],
    ['fav-nar', NAR_VENUES],
    ['fav-banei', BANEI_VENUES],
  ];
  const allFavs = [...JRA_VENUES, ...NAR_VENUES, ...BANEI_VENUES].filter(v => venueToggles[v] === true);
  const homeBox = document.getElementById('fav-home');
  if (homeBox) {
    if (!allFavs.length) {
      homeBox.innerHTML = '<div class="fav-empty">お気に入りはまだありません（各競馬場のトグルをONにすると登録されます）</div>';
    } else {
      homeBox.innerHTML = allFavs.map(v => {
        const mainEvent = (VENUE_EVENTS[v] || [])[0] || 'メイン競走';
        const genre = JRA_VENUES.includes(v) ? '🏇' : (BANEI_VENUES.includes(v) ? '🛷' : '🐎');
        return '<div class="fav-item">' +
          '<span style="font-size:13px;">' + genre + '</span>' +
          '<span class="fav-name">' + esc(v) + '</span>' +
          '<span class="fav-event">' + esc(mainEvent) + '</span>' +
          '<button class="go" onclick="goPredict(\'' + esc(v).replace(/'/g, "\\'") + '\')">🎯 予想する</button>' +
          '<button class="unfav" onclick="venueAction(\'' + esc(v).replace(/'/g, "\\'") + '\', \'toggle\')">解除</button>' +
          '</div>';
      }).join('');
    }
  }
  groups.forEach(([id, venues]) => {
    const box = document.getElementById(id);
    if (!box) return;
    const favs = venues.filter(v => venueToggles[v] === true);
    if (!favs.length) { box.innerHTML = '<div class="fav-empty">お気に入りはまだありません（各競馬場のトグルをONにすると登録されます）</div>'; return; }
    box.innerHTML = favs.map(v => {
      const mainEvent = (VENUE_EVENTS[v] || [])[0] || 'メイン競走';
      return '<div class="fav-item">' +
        '<span class="fav-name">' + esc(v) + '</span>' +
        '<span class="fav-event">' + esc(mainEvent) + '</span>' +
        '<button class="go" onclick="goPredict(\'' + esc(v).replace(/'/g, "\\'") + '\')">🎯 予想する</button>' +
        '<button class="unfav" onclick="venueAction(\'' + esc(v).replace(/'/g, "\\'") + '\', \'toggle\')">解除</button>' +
        '</div>';
    }).join('');
  });
}
function goPredict(venue) {
  initVenueRaceSelects();
  const vs = document.getElementById('venue-select');
  const rs = document.getElementById('race-select');
  if (vs && rs) {
    vs.value = venue;
    rs.value = '11';
    onVenueRaceChange();
  }
  setTab('predict');
}

/* ---------- G1カード ---------- */
function renderG1() {
  const grid = document.getElementById('g1-grid');
  if (!grid) return;
  grid.innerHTML = BIG_RACES.map(r =>
    '<div class="g1-card"><div class="g1-name">' + esc(r.name) + '</div>' +
    '<div class="g1-meta">' + esc(r.meta) + '</div>' +
    '<a href="' + esc(r.url) + '" target="_blank" rel="noopener">公式サイト →</a></div>'
  ).join('');
}

/* ---------- 最新情報（同期JSON） ---------- */
function loadLatest() {
  const card = document.getElementById('latest-card');
  const body = document.getElementById('latest-body');
  const timeEl = document.getElementById('latest-time');
  if (!card) return;
  fetch('data/latest_keiba.json?t=' + Date.now()).then(r => {
    if (!r.ok) throw new Error('no data');
    return r.json();
  }).then(data => {
    latestData = data;
    if (!data || (!data.upcoming && !data.results && !data.news)) return;
    populateRaceSelect();
    autoCheckPending();
    const synced = (data.synced_at || data.fetched_at || '').replace('T', ' ').slice(0, 16);
    // ジャンル別に各タブの最新情報カードへ振り分け
    const CARDS = {
      large_event: ['latest-card', 'latest-body', 'latest-time'],
      jra: ['latest-jra', 'latest-body-jra', 'latest-time-jra'],
      local: ['latest-nar', 'latest-body-nar', 'latest-time-nar'],
      banei: ['latest-banei', 'latest-body-banei', 'latest-time-banei'],
    };
    const allItems = [];
    [['直近レース予定・注目', data.upcoming], ['過去1週間の主な結果', data.results], ['その他ニュース', data.news]]
      .forEach(([label, items]) => (items || []).forEach(it => allItems.push({sec: label, it})));
    Object.keys(CARDS).forEach(genre => {
      const [cid, bid, tid] = CARDS[genre];
      const c = document.getElementById(cid);
      if (!c) return;
      const mine = allItems.filter(x => (x.it.genre || 'jra') === genre);
      const hasAi = (genre === 'large_event' && !!data.ai_text);
      if (!mine.length && !hasAi) { c.style.display = 'none'; return; }
      const te = document.getElementById(tid);
      if (te) te.textContent = '更新: ' + synced;
      const be = document.getElementById(bid);
      let html = '';
      [['直近レース予定・注目', 'upcoming'], ['過去1週間の主な結果', 'result'], ['その他ニュース', 'news']].forEach(([label]) => {
        const items = mine.filter(x => x.sec === label);
        if (!items.length) return;
        html += '<div class="latest-group"><div class="g-title">' + esc(label) + '</div>';
        items.slice(0, 8).forEach(x => {
          const it = x.it;
          html += '<div class="latest-item"><span class="li-title">' + esc(it.title || '') + '</span>' +
            '<a class="li-src" href="' + esc(it.url || '#') + '" target="_blank" rel="noopener">' + esc(it.source || '') + '</a>';
          if (it.detail && it.detail.entries && it.detail.entries.length) {
            html += '<div style="font-size:10px;color:#8e8e93;margin-top:2px;">' +
              it.detail.entries.slice(0, 3).map(e =>
                (e.rank === 1 ? '🥇' : e.rank === 2 ? '🥈' : e.rank === 3 ? '🥉' : e.rank + '着') + ' ' + esc(e.name || '') +
                (e.last3f ? ' 上り' + esc(e.last3f) : '')).join(' ／ ') + '</div>';
          }
          html += '</div>';
        });
        html += '</div>';
      });
      be.innerHTML = html;
      c.style.display = 'block';
    });
    // 大型イベントカードにAI学習テキストを添付
    if (data.ai_text) {
      body.innerHTML += '<div class="latest-ai"><div class="g-title" style="color:#0a84ff;">🤖 AI学習用データ（タップで全選択）</div>' +
        '<textarea readonly onclick="this.select()">' + esc(data.ai_text) + '</textarea></div>';
    }
    if (timeEl) timeEl.textContent = '更新: ' + synced;
  }).catch(() => {});
}

/* ---------- レース選択（競馬場 → レース番号 → クイック選択） ---------- */
let extNews = loadJSON('keiba_ext_news', []);

const VENUE_GROUPS = [
  {label:'🏇 中央競馬（JRA）', venues:JRA_VENUES},
  {label:'🐎 地方競馬（NAR）', venues:NAR_VENUES},
  {label:'🛷 特殊競馬',        venues:BANEI_VENUES},
];

function initVenueRaceSelects() {
  const vs = document.getElementById('venue-select');
  const rs = document.getElementById('race-select');
  if (vs && !vs.options.length) {
    vs.innerHTML = '<option value="">（競馬場を選択）</option>' +
      VENUE_GROUPS.map(g =>
        '<optgroup label="' + esc(g.label) + '">' +
        g.venues.map(v => '<option value="' + esc(v) + '">' + esc(v) + '</option>').join('') +
        '</optgroup>').join('');
  }
  if (rs && !rs.options.length) {
    rs.innerHTML = '<option value="">（レース番号を選択）</option>' +
      Array.from({length:12}, (_,i) => {
        const n = i + 1;
        const label = n === 11 ? '11R（メイン）' : n === 12 ? '12R（最終）' : n + 'R';
        return '<option value="' + n + '">' + label + '</option>';
      }).join('');
  }
}

function onVenueRaceChange() {
  const vs = document.getElementById('venue-select');
  const rs = document.getElementById('race-select');
  if (!vs || !rs) return;
  const venue = vs.value;
  const num = rs.value;
  if (!venue || !num) { selectedRaceName = ''; return; }
  let label = venue + num + 'R';
  if (num === '11') label += ' メイン';
  else if (num === '12') label += ' 最終';
  selectedRaceName = label;
}

function populateRaceSelect() { populateQuickSelect(); }

function populateQuickSelect() {
  const sel = document.getElementById('quick-select');
  if (!sel) return;
  const cur = sel.value;
  const opts = ['（注目・最新レースを選択）'];
  RACE_PRESETS.slice(1).forEach(t => { if (!opts.includes(t)) opts.push(t); });
  if (latestData && latestData.upcoming) {
    latestData.upcoming.slice(0, 10).forEach(it => {
      if (it.title && !opts.includes('【最新】' + it.title)) opts.push('【最新】' + it.title);
    });
  }
  (extNews || []).slice(0, 10).forEach(it => {
    if (it.title && !opts.includes('【外部】' + it.title)) opts.push('【外部】' + it.title);
  });
  sel.innerHTML = opts.map(o => '<option value="' + esc(o) + '">' + esc(o) + '</option>').join('');
  if (cur && [...sel.options].some(o => o.value === cur)) sel.value = cur;
}

function onQuickSelect() {
  const sel = document.getElementById('quick-select');
  const v = sel ? sel.value : '';
  if (!v || v.startsWith('（')) return;
  selectedRaceName = v.replace(/^【(?:最新|外部)】/, '');
  // 可能なら競馬場・レース番号セレクトも同期（表示のみ、選択名は保持）
  const m = selectedRaceName.match(/^(東京|中山|京都|阪神|中京|新潟|福島|小倉|函館|札幌|大井|川崎|船橋|浦和|門別|盛岡|水沢|金沢|笠松|名古屋|園田|姫路|高知|佐賀|帯広(?:\(ばんえい\)|（ばんえい）)?)\s*(\d{1,2})R?/);
  if (m) {
    const vs = document.getElementById('venue-select');
    const rs = document.getElementById('race-select');
    if (vs && rs) {
      const venue = m[1].includes('帯広') ? '帯広(ばんえい)' : m[1];
      const num = String(parseInt(m[2], 10));
      if ([...vs.options].some(o => o.value === venue) && [...rs.options].some(o => o.value === num)) {
        vs.value = venue;
        rs.value = num;
      }
    }
  }
}

/* ---------- 外部情報取得（公開RSS＋CORSプロキシ、失敗時は同期データ） ---------- */
function setExtStatus(msg) {
  const a = document.getElementById('ext-status');
  const b = document.getElementById('ext-status-home');
  if (a) a.textContent = msg;
  if (b) b.textContent = msg;
}
function parseRssXmlItems(xml) {
  try {
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    const nodes = doc.getElementsByTagName('item');
    const out = [];
    for (let i = 0; i < Math.min(nodes.length, 20); i++) {
      const it = nodes[i];
      out.push({
        title: (it.getElementsByTagName('title')[0] || {}).textContent || '',
        link: (it.getElementsByTagName('link')[0] || {}).textContent || '',
        date: ((it.getElementsByTagName('pubDate')[0] || {}).textContent || '').slice(0, 16),
      });
    }
    return out;
  } catch (e) { return []; }
}
async function fetchExternalNews() {
  setExtStatus('取得中…');
  const feedUrl = 'https://rss.netkeiba.com/?pid=rss_netkeiba&site=netkeiba';
  const DEDICATED_PROXY = 'https://sparkling-firefly-4550.mopfyui99201.workers.dev?url=';
  const sources = [
    {type:'worker', url:DEDICATED_PROXY + encodeURIComponent(feedUrl)},
    {type:'json', url:'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(feedUrl)},
    {type:'xml',  url:'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(feedUrl)},
  ];
  let items = [];
  for (const s of sources) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      const res = await fetch(s.url, {signal: ctrl.signal});
      clearTimeout(timer);
      if (!res.ok) continue;
      if (s.type === 'json') {
        const j = await res.json();
        if (j && j.status === 'ok' && Array.isArray(j.items)) {
          items = j.items.slice(0, 20).map(it => ({
            title: it.title || '', link: it.link || '',
            date: (it.pubDate || '').slice(0, 16),
          }));
        }
      } else {
        // worker / codetabs はRSS XMLをそのまま返す
        items = parseRssXmlItems(await res.text());
      }
      if (items.length) break;
    } catch (e) { /* 次のソースへフォールバック */ }
  }
  const NG = ['ビール','キャンペーン','グッズ','プレゼント','求人','採用','コラボ','入場券','トークショー','テレビ','ラジオ'];
  const filtered = items.filter(it => it.title && it.title.length > 5 && !NG.some(w => it.title.includes(w)));
  if (!filtered.length) {
    setExtStatus('⚠️ 外部取得に失敗（同期データを表示中）');
    populateQuickSelect();
    return;
  }
  extNews = filtered.map(it => ({
    title: it.title, url: it.link || '', date: it.date || '',
    source: 'netkeiba(外部)', kind: 'news', genre: 'jra',
  }));
  saveJSON('keiba_ext_news', extNews);
  setExtStatus('✅ ' + extNews.length + '件取得（' + new Date().toLocaleTimeString('ja-JP', {hour:'2-digit',minute:'2-digit'}) + '）');
  populateQuickSelect();
}

/* 予想の根拠となる外部/同期ニュースを抽出 */
function evidenceFor(raceName) {
  if (!raceName) return [];
  const key = raceName.replace(/（メイン）|\(メイン\)|最終/g, '').trim();
  const pool = [];
  (extNews || []).forEach(it => pool.push(it.title));
  if (latestData) {
    ['upcoming','results','news'].forEach(k => (latestData[k] || []).forEach(it => { if (it.title) pool.push(it.title); }));
  }
  const words = key.split(/\s+/).filter(w => w.length >= 2);
  return pool.filter(t => words.some(w => t.includes(w))).slice(0, 2);
}
function setBudget(v) {
  document.getElementById('budget').value = v;
  document.querySelectorAll('.quick-btn').forEach(b => b.classList.toggle('active', b.textContent.replace(/,/g,'') === String(v)));
}
const COND_GROUPS = {track: 'cond-track', dist: 'cond-dist', surf: 'cond-surf'};
function setCond(group, btn) {
  const box = document.getElementById(COND_GROUPS[group] || 'cond-track');
  if (!box) return;
  const v = btn.dataset.v;
  // 距離のみトグル式（同じボタン再タップで解除）
  if (group === 'dist' && condDist === v) {
    btn.classList.remove('active');
    condDist = '';
    return;
  }
  box.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  if (group === 'track') condTrack = v;
  else if (group === 'surf') condSurf = v; // '' = 自動判定
  else condDist = v;
  autoRecalc(); // ワンタップ即時再計算
}
function setBetMode(btn) {
  document.querySelectorAll('#cond-mode .pill').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  condMode = btn.dataset.v || 'honmei';
  autoRecalc();
}
function setBetType(btn) {
  const box = document.getElementById('cond-bet');
  if (!box) return;
  const v = btn && btn.dataset ? (btn.dataset.v || 'all') : 'all';
  condBetType = BET_TYPE_LABELS[v] ? v : 'all';
  box.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
  if (btn && btn.classList) btn.classList.add('active');
  saveJSON('keiba_bet_type', condBetType);
  autoRecalc();
}
function syncBetTypePills() {
  const box = document.getElementById('cond-bet');
  if (!box) return;
  box.querySelectorAll('.pill').forEach(p => p.classList.toggle('active', p.dataset.v === condBetType));
}

/* ---------- 予想ロジック ---------- */
function parseNumList(str) {
  return (str || '').split(/[,、\s]+/).map(s => parseInt(s, 10)).filter(n => n > 0 && n <= 18);
}
function parseHorses(raw) {
  // 本格エンジン(ai_engine.js)があれば拡張パーサー（枠/脚質/上がり3F/騎手/血統対応）を使用
  if (window.KEIBA_AI && KEIBA_AI.parseHorses) return KEIBA_AI.parseHorses(raw);
  const horses = [];
  raw.split('\n').forEach(line => {
    line = line.trim();
    if (!line) return;
    const nums = line.match(/\d+(?:\.\d+)?/g);
    if (!nums || nums.length < 2) return;
    const umaban = parseInt(nums[0], 10);
    if (!(umaban >= 1 && umaban <= 18)) return;
    const odds = parseFloat(nums[nums.length - 1]);
    if (!(odds > 0)) return;
    const name = line.replace(/^\d+\s*/, '').replace(/[\d.,]+\s*$/, '').trim() || ('馬番' + umaban);
    horses.push({umaban, name, odds});
  });
  return horses;
}
function detectRaceName(raw) {
  const m = raw.match(/([^\d\n]{0,15}\d+R[^\d\n]{0,15})/);
  if (m) return m[1].trim();
  const first = raw.split('\n').find(l => l.trim() && !/^\d/.test(l.trim()));
  return first ? first.trim().slice(0, 30) : '';
}
function starStr(conf) {
  return conf >= 90 ? '★★★★★' : conf >= 75 ? '★★★★☆' : conf >= 60 ? '★★★☆☆' : '★★☆☆☆';
}

/* 学習データから馬番の出現回数をカウントしてブースト */
function learningBoostMap(raceName) {
  const boost = {};
  const matched = learnings.filter(l => {
    if (!l.race && !l.text) return false;
    if (!raceName) return true;
    const r = l.race || '';
    return (r && (raceName.includes(r) || r.includes(raceName))) || (l.text || '').includes(raceName);
  });
  // 鮮度重み付け：直近30日以内の学習データは重み2倍
  const now = Date.now();
  matched.forEach(l => {
    const ageDays = (now - new Date(l.date || 0).getTime()) / 86400000;
    const w = ageDays <= 30 ? 2 : 1;
    const text = (l.race ? l.race + ' ' : '') + (l.text || '');
    const nums = text.match(/(?<!\d)(\d{1,2})(?!\d)/g) || [];
    nums.forEach(n => { const v = parseInt(n, 10); if (v >= 1 && v <= 18) boost[v] = (boost[v] || 0) + w; });
  });
  // 答え合わせ結果（同じ競馬場・関連レースの実際の3着内馬）もブースト
  const venue = venueOfRace(raceName);
  reflections.forEach(r => {
    if (venue && r.venue !== venue) return;
    if (raceName && r.race && !(raceName.includes(r.race) || r.race.includes(raceName))) return;
    (r.top3 || []).forEach(n => { if (n >= 1 && n <= 18) boost[n] = (boost[n] || 0) + 2; });
  });
  return boost;
}
function venueOfRace(raceName) {
  if (!raceName) return '';
  const all = [...JRA_VENUES, ...NAR_VENUES, ...BANEI_VENUES];
  return all.find(v => raceName.includes(v)) || '';
}
function categoryOfVenue(venue) {
  if (JRA_VENUES.includes(venue)) return 'jra';
  if (NAR_VENUES.includes(venue)) return 'nar';
  if (BANEI_VENUES.includes(venue)) return 'banei';
  return 'g1';
}
/* 馬場状態・距離条件に合致する学習データから馬番ブーストを生成 */
const COND_KEYWORDS = {
  track: { '良': ['良馬場', '馬場良'], '稍重': ['稍重'], '重': ['重馬場', '馬場が重', '馬場重'], '不良': ['不良馬場', '馬場不良', '不良'] },
  dist:  { '短距離': ['短距離', '1400m', '1200m', '1000m'], 'マイル': ['マイル', '1600m'], '中距離': ['中距離', '1800m', '2000m', '2200m'], '長距離': ['長距離', '2400m', '2500m', '3000m'] },
};
function conditionBoostMap() {
  const boost = {};
  const kws = [];
  if (condTrack && condTrack !== '良') kws.push(...(COND_KEYWORDS.track[condTrack] || []));
  if (condTrack === '良') kws.push('良馬場', '馬場良');
  if (condDist) kws.push(...(COND_KEYWORDS.dist[condDist] || []));
  if (!kws.length) return boost;
  const now = Date.now();
  learnings.forEach(l => {
    const text = ((l.race || '') + ' ' + (l.text || ''));
    if (!kws.some(k => text.includes(k))) return;
    const ageDays = (now - new Date(l.date || 0).getTime()) / 86400000;
    const w = (ageDays <= 30 ? 2 : 1) + 1; // 条件一致はさらに+1
    const nums = text.match(/(?<!\d)(\d{1,2})(?!\d)/g) || [];
    nums.forEach(n => { const v = parseInt(n, 10); if (v >= 1 && v <= 18) boost[v] = (boost[v] || 0) + w; });
  });
  return boost;
}
function conditionEvidence() {
  const kws = [];
  if (condTrack === '良') kws.push('良馬場', '馬場良');
  else if (condTrack) kws.push(...(COND_KEYWORDS.track[condTrack] || []));
  if (condDist) kws.push(...(COND_KEYWORDS.dist[condDist] || []));
  if (!kws.length) return '';
  const hit = learnings.find(l => kws.some(k => ((l.race || '') + ' ' + (l.text || '')).includes(k)));
  return hit ? ('条件一致: ' + (hit.race || hit.text || '').slice(0, 30)) : '';
}
/* 5大ファクター抽出済みの学習データから、条件に合致する馬番ブーストを生成 */
function factorBoostMap(ctx) {
  const boost = {};
  if (!window.KEIBA_AI || !learnings.length) return boost;
  const venue = ctx.venue || '';
  const cat = categoryOfVenue(venue);
  const now = Date.now();
  learnings.forEach(l => {
    if (!l.factors || !l.factors.length) return;
    // 場一致 or カテゴリ一致が必要（無関係ジャンルのファクターは適用しない）
    const lv = l.venue || '';
    const lcat = l.category || '';
    const venueMatch = venue && (lv === venue || lv === '（指定なし）' || !lv);
    const catMatch = cat && (lcat === cat || lcat === 'g1');
    if (!venueMatch && !catMatch) return;
    // 馬場状態が悪い日は track/lap ファクターを優先、良馬場は frame/blood も有効
    const wet = ctx.trackCond === '重' || ctx.trackCond === '不良' || ctx.trackCond === '稍重';
    const weight = (now - new Date(l.date || 0).getTime()) / 86400000 <= 30 ? 2 : 1;
    l.factors.forEach(f => {
      const key = f.key || f;
      let w = weight;
      if (wet && (key === 'track' || key === 'lap')) w += 1;
      if (!wet && (key === 'frame' || key === 'blood')) w += 0.5;
      const text = (l.race || '') + ' ' + (l.text || '');
      const nums = text.match(/(?<!\d)(\d{1,2})(?!\d)/g) || [];
      nums.forEach(nn => { const v = parseInt(nn, 10); if (v >= 1 && v <= 18) boost[v] = (boost[v] || 0) + w; });
    });
  });
  return boost;
}
function hashSeed(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

function runPredict() {
  const raw = document.getElementById('paste-data').value.trim();
  const raceName = selectedRaceName || detectRaceName(raw) || '選択レース';
  const budget = Math.max(100, Math.round((parseInt(document.getElementById('budget').value) || 3000) / 100) * 100);
  const exclude = new Set(parseNumList(document.getElementById('exclude-horses').value));
  const include = new Set(parseNumList(document.getElementById('include-horses').value));
  const boost = learningBoostMap(raceName);
  const cboost = conditionBoostMap();
  Object.keys(cboost).forEach(k => { boost[k] = (boost[k] || 0) + cboost[k]; });

  let horses = combinedHorses(raw).filter(h => !exclude.has(h.umaban));
  let engineRes = null, tickets = null, paceNote = '', ctx = null;

  /* 出馬表が未読込なら仮想データは一切生成せず、明確な未読込警告を表示して終了 */
  if (horses.length < 3) { showShutubaMissing(); return; }

  if (window.KEIBA_AI && KEIBA_AI.scoreHorses) {
    /* 本格エンジン：コース/枠/脚質バイアス＋上がり3F＋騎手＋血統＋学習ファクターで採点 */
    const venue = venueOfRace(raceName) || '';
    const distMap = {'短距離':'s','マイル':'m','中距離':'l','長距離':'l'};
    ctx = KEIBA_AI.buildContext({
      raceName, venue: venue || undefined,
      distBand: distMap[condDist] || '',
      surface: condSurf || '', trackCond: condTrack,
    });
    const fboost = factorBoostMap(ctx);
    Object.keys(fboost).forEach(k => { boost[k] = (boost[k] || 0) + fboost[k]; });
    engineRes = KEIBA_AI.scoreHorses(horses, ctx, {
      boost, topicBoost: {}, include, mode: condMode, weights: aiWeights,
    });
    horses = engineRes.ranked;
    tickets = KEIBA_AI.buildTickets(horses, condMode);
    paceNote = engineRes.pace === 'high' ? 'ハイペース想定' : engineRes.pace === 'slow' ? 'スロー想定' : '平均ペース想定';
  } else {
    horses.forEach(h => {
      let s = (1 / h.odds) * (include.has(h.umaban) ? 1.8 : 1);
      if (boost[h.umaban]) s *= 1 + Math.min(boost[h.umaban], 5) * 0.15;
      h.score = s;
    });
    horses.sort((a, b) => b.score - a.score);
  }
  if (horses.length < 3) { alert('予想に必要なデータが不足しています'); return; }

  windowLastBudget = budget;
  windowLastHorses = horses;
  windowLastRecommendations = buildRecommendations(horses, budget);

  const top = horses.slice(0, 3);
  const next3 = horses.slice(3, 6);
  const favOdds = top[0].odds;
  const legacyT1 = top[0].umaban + '-' + top[1].umaban;
  const legacyT2 = top[0].umaban + ',' + top[1].umaban + '-' + top[2].umaban;
  const legacyT3 = top[0].umaban + ',' + top[1].umaban + ',' + top[2].umaban + (next3.length ? '-' + next3.map(h=>h.umaban).join(',') : '');
  const legacyTan = top[0].umaban + '→' + top[1].umaban + '→' + top[2].umaban;

  let conf, t1, t2, t3, tan, marksTxt = '-', tanshoTxt = '-', wideTxt = '-';
  if (tickets && engineRes) {
    /* エンジンスコアリング結果：指数差から確信度を算出 */
    const gap = horses.length > 1 ? Math.max(0, horses[0].score - horses[1].score) : 10;
    conf = pct(Math.max(50, Math.min(97, Math.round(52 + gap * 2.2))));
    marksTxt = tickets.marks || '-';
    tanshoTxt = tickets.tansho.length ? tickets.tansho.join(' ') : '-';
    t1 = tickets.umaren.length ? tickets.umaren.join(' / ') : legacyT1;
    wideTxt = tickets.wide.length ? tickets.wide.join(' / ') : '-';
    t2 = tickets.umatan || legacyT2;
    t3 = tickets.sanrenpuku.length ? tickets.sanrenpuku.join(' / ') : legacyT3;
    tan = tickets.sanrentan || legacyTan;
  } else {
    conf = pct(Math.max(50, Math.min(98, Math.round(98 - favOdds * 9))));
    t1 = legacyT1; t2 = legacyT2; t3 = legacyT3; tan = legacyTan;
  }

  const w1 = Math.round(budget * 0.4 / 100) * 100;
  const w2 = Math.round(budget * 0.2 / 100) * 100;
  const w3 = Math.round(budget * 0.2 / 100) * 100;
  const w4 = Math.max(0, budget - w1 - w2 - w3);
  const budgetText = '馬連 ' + w1 + '円 / 馬単 ' + w2 + '円 / 3連複 ' + w3 + '円 / 3連単 ' + w4 + '円（計 ' + (w1+w2+w3+w4) + '円）';

  document.getElementById('res-race').textContent = raceName + '（' + horses.length + '頭解析・実データ）';
  document.getElementById('res-conf').textContent = conf + '%';
  document.getElementById('res-stars').textContent = starStr(conf);
  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('res-topscore', horses.length ? (horses[0].score != null ? horses[0].score + '点（' + horses[0].umaban + '番 ' + (horses[0].name || '') + '）' : '-') : '-');
  setTxt('res-marks', marksTxt);
  setTxt('res-tansho', tanshoTxt);
  setTxt('res-ticket', t1);
  setTxt('res-wide', wideTxt);
  setTxt('res-waku', t2);
  setTxt('res-renpuku', t3);
  setTxt('res-sanrentan', tan);
  document.getElementById('res-budget').textContent = budgetText;
  const ev = evidenceFor(raceName);
  const cev = conditionEvidence();
  if (cev && !ev.includes(cev)) ev.push(cev);
  if (paceNote) ev.push('📐 ' + paceNote + '（AIコース分析）');
  /* 実在出馬表×学習ファクターの根拠を馬ごとに明記（空欄にならないよう必ず生成） */
  const factorEvidence = horseFactorEvidence(horses.slice(0, 5), ctx);
  factorEvidence.forEach(s => { if (!ev.includes(s)) ev.push(s); });
  /* 学習ファクター0件の正直なステータス表示 */
  const factorCount = learnings.filter(l => l.factors && l.factors.length).length;
  if (!factorCount) ev.unshift('⚠️ 学習ファクター未登録（基礎アルゴリズムのみで計算）');
  const evEl = document.getElementById('res-evidence');
  if (evEl) evEl.textContent = ev.length ? ev.join(' ／ ') : '-';
  document.getElementById('result-panel').classList.add('show');

  document.getElementById('target-content').textContent = raceName + '：' + t1 + ' / ' + t2;
  document.getElementById('target-exp').textContent = '期待度 ' + conf + '%';
  document.getElementById('target-stars').textContent = starStr(conf);

  windowLastTicketsBase = 'レース: ' + raceName +
    (tanshoTxt !== '-' ? '\n単勝 ' + tanshoTxt : '') +
    '\n馬連 ' + t1 + ' (' + w1 + '円)' +
    (wideTxt !== '-' ? '\nワイド ' + wideTxt : '') +
    '\n馬単 ' + t2.replace(/,/g, '→') + ' (' + w2 + '円)\n3連複 ' + t3 + ' (' + w3 + '円)\n3連単 ' + tan + ' (' + w4 + '円)';
  refreshWindowTickets();
  windowLastPred = {
    raceName, venue: venueOfRace(raceName), budget,
    mode: condMode, marks: marksTxt, engine: !!engineRes,
    top: [top[0].umaban, top[1].umaban, top[2].umaban],
    next3: next3.map(h => h.umaban),
    umaren: [top[0].umaban, top[1].umaban],
    umatan: [top[0].umaban, top[1].umaban, top[2].umaban],
    sanrenpuku: [top[0].umaban, top[1].umaban, top[2].umaban],
    sanrentan: [top[0].umaban, top[1].umaban, top[2].umaban],
    /* 強化学習用：全頭のスコア内訳スナップショット（答え合わせ時の重み進化に使用） */
    horseData: horses.map(h => ({u: h.umaban, s: h.score, o: h.odds, b: h.breakdown || {}})),
  };
  // 答え合わせ待ちとして保留登録（自動照合用）
  pendingPreds = pendingPreds.filter(pp => pp.raceName !== raceName);
  pendingPreds.push({raceName, venue: windowLastPred.venue, top: windowLastPred.top, budget, date: new Date().toISOString(), tickets: windowLastTickets, horseData: windowLastPred.horseData});
  if (pendingPreds.length > 30) pendingPreds = pendingPreds.slice(-30);
  saveJSON('keiba_pending_preds', pendingPreds);

  /* 馬柱・資金配分プラン・推奨買い目候補の描画 */
  windowLastTicketsObj = tickets;
  renderHorseTable(horses);
  renderBudgetPlan(budget);
  renderRecommendations();
}

/* 出馬表未読込時：仮想予想は一切出さず、未読込であることを大きく明示 */
function showShutubaMissing() {
  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('res-race', '⚠️ 出馬表データ未読込');
  setTxt('res-conf', '-'); setTxt('res-stars', '-'); setTxt('res-topscore', '-');
  setTxt('res-marks', '-'); setTxt('res-tansho', '-'); setTxt('res-ticket', '-');
  setTxt('res-wide', '-'); setTxt('res-waku', '-'); setTxt('res-renpuku', '-');
  setTxt('res-sanrentan', '-'); setTxt('res-budget', '-');
  setTxt('res-evidence', '自動取得または下の『出馬表コピペ貼付／手動入力』から出走馬を登録してください');
  document.getElementById('result-panel').classList.add('show');
  const body = document.getElementById('horse-body');
  if (body) body.innerHTML = '<tr><td colspan="8" style="color:var(--mut);padding:16px;text-align:center;">⚠️ 出馬表データ未読込<br><span style="font-size:11px;">自動取得ボタン／クリップボード取込／テキスト貼付／下の手動入力エディタから出走馬を登録してください</span></td></tr>';
  const bp = document.getElementById('budget-plan');
  if (bp) bp.innerHTML = '<p style="font-size:11px;color:var(--mut);">出馬表取込後に資金配分を計算します</p>';
  windowLastHorses = []; windowLastTicketsObj = null; windowLastTickets = ''; windowLastTicketsBase = ''; windowLastPred = null;
  windowLastRecommendations = []; windowLastBudget = 0; renderRecommendations();
}
/* ---------- 3WAYハイブリッド：手動出馬表エディタ ---------- */
let manualHorses = loadJSON('keiba_manual_horses', []);
function saveManualHorses() { saveJSON('keiba_manual_horses', manualHorses); }
/* JRA公式 枠番割り当て（1〜18頭・8枠制）
 * ・1〜8頭：1枠1頭（枠番＝馬番）
 * ・9〜15頭：1枠〜(16-n)枠が1頭、(17-n)枠〜8枠が2頭
 * ・16頭：全枠2頭
 * ・17頭：1〜7枠2頭・8枠3頭
 * ・18頭：1〜6枠2頭・7〜8枠3頭 */
function defaultWaku(umaban, total) {
  const n = Math.max(1, Math.min(18, total || 18));
  const u = Math.max(1, Math.min(18, umaban || 1));
  let w;
  if (n <= 8) {
    w = u;
  } else if (n <= 15) {
    const single = 16 - n; // 1頭枠の数（枠1〜single）
    w = u <= single ? u : single + Math.ceil((u - single) / 2);
  } else if (n === 16) {
    w = Math.ceil(u / 2);
  } else if (n === 17) {
    w = u <= 14 ? Math.ceil(u / 2) : 8;
  } else { // 18頭
    w = u <= 12 ? Math.ceil(u / 2) : (u <= 15 ? 7 : 8);
  }
  return Math.max(1, Math.min(8, w));
}
function blankManualHorse(n, total) {
  return {umaban: n, name: '', waku: total ? defaultWaku(n, total) : (n <= 8 ? n : defaultWaku(n, 18)), jockey: '', odds: 0, style: '', last3f: 0, sire: ''};
}
function addManualHorse() {
  const used = new Set(manualHorses.map(h => h.umaban));
  let n = 1; while (used.has(n) && n <= 18) n++;
  if (n > 18) { alert('馬番は18頭までです'); return; }
  manualHorses.push(blankManualHorse(n));
  saveManualHorses(); renderManualEditor();
}
function bulkManualHorses(n) {
  manualHorses = [];
  for (let i = 1; i <= n; i++) manualHorses.push(blankManualHorse(i, n));
  saveManualHorses(); renderManualEditor();
  document.getElementById('manual-horse-list')?.scrollIntoView({behavior:'smooth', block:'center'});
}
function deleteManualHorse(i) {
  manualHorses.splice(i, 1);
  saveManualHorses(); renderManualEditor();
}
function clearManualHorses() {
  if (!manualHorses.length || confirm('手動入力した出馬表をすべて削除しますか？')) {
    manualHorses = []; saveManualHorses(); renderManualEditor();
  }
}
function updateManualField(i, field, val) {
  if (!manualHorses[i]) return;
  if (field === 'umaban' || field === 'waku') {
    const v = parseInt(val, 10);
    manualHorses[i][field] = (v >= 1 && v <= 18) ? v : manualHorses[i][field];
  } else if (field === 'odds') {
    const v = parseFloat(val);
    manualHorses[i][field] = (v > 0) ? v : 0;
  } else if (field === 'last3f') {
    const v = parseFloat(val);
    manualHorses[i][field] = (v >= 28 && v <= 50) ? v : 0;
  } else {
    manualHorses[i][field] = val;
  }
  saveManualHorses();
}
const STYLE_OPTIONS = [['', '—'], ['逃げ', '逃'], ['先行', '先'], ['差し', '差'], ['追込', '追']];
function renderManualEditor() {
  const box = document.getElementById('manual-horse-list');
  if (!box) return;
  const cnt = document.getElementById('manual-count');
  if (cnt) cnt.textContent = manualHorses.length ? '（' + manualHorses.length + '頭登録済み）' : '';
  if (!manualHorses.length) {
    box.innerHTML = '<div style="font-size:11px;color:var(--mut);padding:6px 0;">まだ手動登録はありません。「＋1頭追加」または下の一括生成ボタンで枠を作ってください。</div>';
    return;
  }
  box.innerHTML = manualHorses.map((h, i) =>
    '<div class="mh-row">' +
    '<input class="mh-num" type="number" min="1" max="18" value="' + h.umaban + '" title="馬番" onchange="updateManualField(' + i + ',\'umaban\',this.value)">' +
    '<input class="mh-waku" type="number" min="1" max="8" value="' + (h.waku || h.umaban) + '" title="枠番" onchange="updateManualField(' + i + ',\'waku\',this.value)">' +
    '<input class="mh-name" type="text" placeholder="馬名" value="' + esc(h.name || '') + '" oninput="updateManualField(' + i + ',\'name\',this.value)">' +
    '<input class="mh-jockey" type="text" placeholder="騎手" value="' + esc(h.jockey || '') + '" oninput="updateManualField(' + i + ',\'jockey\',this.value)">' +
    '<input class="mh-odds" type="number" min="0" step="0.1" placeholder="オッズ" value="' + (h.odds || '') + '" oninput="updateManualField(' + i + ',\'odds\',this.value)">' +
    '<select class="mh-style" onchange="updateManualField(' + i + ',\'style\',this.value)">' +
      STYLE_OPTIONS.map(o => '<option value="' + o[0] + '"' + (h.style === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') +
    '</select>' +
    '<button class="mh-del" onclick="deleteManualHorse(' + i + ')">✕</button>' +
    '</div>'
  ).join('');
}
/* 貼付テキスト＋手動入力を馬番でマージ（手動側の入力値を優先） */
function combinedHorses(raw) {
  const map = new Map();
  parseHorses(raw).forEach(h => map.set(h.umaban, h));
  manualHorses.forEach(m => {
    const um = parseInt(m.umaban, 10);
    if (!(um >= 1 && um <= 18)) return;
    if (!m.name && !(m.odds > 0) && !m.jockey) return; // 空行は無視
    const ex = map.get(um) || {};
    map.set(um, {
      umaban: um,
      name: m.name || ex.name || ('馬番' + um),
      waku: (m.waku >= 1 && m.waku <= 8) ? m.waku : (ex.waku || um),
      jockey: m.jockey || ex.jockey || '',
      odds: m.odds > 0 ? m.odds : (ex.odds || 10),
      style: m.style || ex.style || '',
      last3f: m.last3f > 0 ? m.last3f : (ex.last3f || 0),
      sire: m.sire || ex.sire || '',
    });
  });
  return [...map.values()];
}
/* ---------- 自動取得トライ（公開プロキシ経由。失敗時は案内＋手動入力へ誘導） ---------- */
let autoFetchBusy = false;
function setShutubaAutoStatus(msg, warn) {
  const el = document.getElementById('shutuba-auto-status');
  if (el) { el.textContent = msg; el.style.color = warn ? '#ff9f0a' : 'var(--mut)'; }
}
function openShutubaInputs() {
  const d = document.querySelector('#panel-predict details.free-input');
  if (d) d.open = true;
  renderManualEditor();
  document.getElementById('manual-editor')?.scrollIntoView({behavior:'smooth', block:'center'});
}
function stripTags(s) { return String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim(); }
/* shutubaページHTMLから出走馬行を抽出（netkeiba/JRA/Yahooのtr/td構造に対応） */
function parseShutubaHtml(html) {
  const horses = [];
  const seen = new Set();
  const push = line => {
    if (!window.KEIBA_AI) return;
    const h = KEIBA_AI.parseHorseLine(line);
    if (h && !seen.has(h.umaban)) { seen.add(h.umaban); horses.push(h); }
  };
  // tr単位でセルを空白連結 → 馬柱行として解析
  const rows = String(html).split(/<tr[\s>]/i);
  rows.forEach(r => {
    const cells = [];
    const cre = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let cm;
    while ((cm = cre.exec(r))) cells.push(stripTags(cm[1]));
    if (cells.length >= 3) push(cells.join(' '));
  });
  // フォールバック：タグ除去テキストを行分割
  if (horses.length < 3) {
    stripTags(html).split(/[\n\r]+|(?<=。)/).forEach(push);
  }
  return horses;
}
async function fetchViaProxies(url) {
  const DEDICATED = 'https://sparkling-firefly-4550.mopfyui99201.workers.dev?url=';
  const proxies = [
    u => DEDICATED + encodeURIComponent(u),
    u => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u),
    u => u, // 直接（同一/許可ドメイン用）
  ];
  let lastErr = null;
  for (const wrap of proxies) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 15000);
      const res = await fetch(wrap(url), {signal: ctrl.signal});
      clearTimeout(timer);
      if (res.ok) return await res.text();
      lastErr = new Error('HTTP ' + res.status);
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('fetch failed');
}
function todayStr() { const d = new Date(); return d.getFullYear() + ('0'+(d.getMonth()+1)).slice(-2) + ('0'+d.getDate()).slice(-2); }
async function autoFetchShutuba() {
  if (autoFetchBusy) return;
  autoFetchBusy = true;
  setShutubaAutoStatus('自動取得を試行中…');
  try {
    const venue = venueOfRace(selectedRaceName) || document.getElementById('venue-select')?.value || '';
    const raceNum = (selectedRaceName.match(/(\d{1,2})R/) || [])[1] || document.getElementById('race-select')?.value || '';
    /* 1) 本日のnetkeibaレース一覧から出馬表ページIDを収集 */
    const listUrl = 'https://race.netkeiba.com/top/race_list.html?kaisai_date=' + todayStr();
    const listHtml = await fetchViaProxies(listUrl);
    const ids = [...new Set([...listHtml.matchAll(/shutuba\.html\?race_id=(\d{6,})/g)].map(m => m[1]))].slice(0, 30);
    if (!ids.length) throw new Error('race list empty');
    /* 2) 各出馬表ページを順に取得し、対象場・頭数条件で出走馬を抽出 */
    for (const id of ids) {
      try {
        const html = await fetchViaProxies('https://race.netkeiba.com/keiba/shutuba.html?race_id=' + id);
        const title = (html.match(/<title>([^<]+)<\/title>/) || [])[1] || '';
        // 場指定がある場合はその場のみ対象
        if (venue && !html.includes(venue) && !title.includes(venue)) continue;
        const horses = parseShutubaHtml(html);
        if (horses.length < 3) continue;
        // 馬番で正規化行を作り貼付欄へ書き戻し→通常の予想フローへ
        const lines = horses.map(h => [h.umaban, h.name, h.style, h.jockey, h.last3f ? '上がり' + h.last3f : '', h.odds].filter(x => x !== '' && x != null).join(' ')).join('\n');
        const ta = document.getElementById('paste-data');
        if (ta) ta.value = lines;
        const rn = title.replace(/\s*｜.*$/, '').replace(/^出馬表\s*/, '').trim();
        if (rn) selectedRaceName = rn;
        setShutubaAutoStatus('✅ ' + horses.length + '頭を自動取得しました（' + (title || id) + '）');
        openShutubaInputs();
        runPredict();
        return;
      } catch (e) { /* 次のIDへ */ }
    }
    throw new Error('no shutuba matched');
  } catch (e) {
    setShutubaAutoStatus('⚠️ サイト側のアクセス制限のため自動取得不可 → 下のリンクからコピーして貼り付けるか、手動入力してください', true);
    openShutubaInputs();
  } finally {
    autoFetchBusy = false;
  }
}
/* 馬ごとのスコア内訳を日本語の根拠文に変換（上位5頭分） */
function horseFactorEvidence(horses, ctx) {
  const out = [];
  if (!window.KEIBA_AI || !horses || !horses.length) return out;
  const venueLabel = ctx && ctx.venue ? ctx.venue : '';
  const condLabel = (ctx && ctx.surface ? ctx.surface : '') + (ctx && ctx.distBand === 's' ? '短距離' : ctx && ctx.distBand === 'm' ? 'マイル' : ctx && ctx.distBand === 'l' ? '中長距離' : '');
  horses.forEach((h, i) => {
    const bd = h.breakdown || {};
    const parts = [];
    if (bd.bias != null && Math.abs(bd.bias) >= 1) {
      parts.push((bd.bias > 0 ? 'コース・枠順・脚質バイアス適合(+' : 'コース・枠順・脚質バイアス不利(') + bd.bias + ')');
    }
    if (bd.last3f >= 10) parts.push('上がり3Fが上位評価');
    else if (bd.last3f >= 5) parts.push('上がり3Fまずまず');
    if (bd.jockey > 0) parts.push('騎手データ評価(+' + bd.jockey + ')');
    if (bd.blood >= 8) parts.push('コース適性のある好走血統(+' + bd.blood + ')');
    else if (bd.blood > 0) parts.push('血統キーワード一致(+' + bd.blood + ')');
    if (bd.learn > 0) parts.push('学習済み5要素ファクター一致(+' + bd.learn + ')');
    if (bd.market != null && bd.market >= 15) parts.push('市場人気の裏付け(支持度' + bd.market + ')');
    if (!parts.length) parts.push('基礎能力スコア中心');
    const cond = [venueLabel, condLabel].filter(Boolean).join('・') || 'コース条件';
    out.push((h.mark || '') + h.umaban + '番' + (h.name ? ' ' + h.name : '') + '：指数' + Math.round(h.score || 0) + '（' + cond + '：' + parts.join('、') + '）');
  });
  return out;
}
/* クリップボードから出馬表を一発取込（権限が無ければ貼付欄へ誘導） */
async function importShutubaClipboard() {
  const ta = document.getElementById('paste-data');
  if (!ta) return;
  try {
    const text = await navigator.clipboard.readText();
    if (!text || !text.trim()) { alert('クリップボードが空です。先に出馬表をコピーしてください'); return; }
    ta.value = text;
    ta.dispatchEvent(new Event('input'));
    alert('📋 クリップボードから出馬表を取り込みました（' + text.trim().split('\n').length + '行）\n内容を確認して「🤖 AI予想を実行」を押してください');
  } catch (e) {
    ta.focus();
    alert('⚠️ クリップボード読み取りが許可されませんでした。\n出馬表をコピー後、下のテキスト欄に貼り付けてください（Ctrl/⌘+V）');
  }
}

/* ---------- 馬柱（出走馬一覧）＆資金配分プラン ---------- */
// JRA公式枠色（1白・2黒・3赤・4青・5黄・6緑・7橙・8桃）
// [背景色, 文字色, 枠線色]
const FRAME_COLORS = {
  1: ['#FFFFFF', '#111111', '#111111'],
  2: ['#222222', '#FFFFFF', '#222222'],
  3: ['#E60012', '#FFFFFF', '#E60012'],
  4: ['#0068B7', '#FFFFFF', '#0068B7'],
  5: ['#FFF100', '#111111', '#D9CC00'],
  6: ['#009944', '#FFFFFF', '#009944'],
  7: ['#F39800', '#111111', '#F39800'],
  8: ['#F19EC2', '#111111', '#F19EC2'],
};
function frameColor(waku) {
  const w = (waku >= 1 && waku <= 8) ? waku : (((waku - 1) % 8) + 1);
  return FRAME_COLORS[w] || ['#5a6a62', '#fff', '#5a6a62'];
}
/* 枠番バッジのインラインstyle（背景・文字・枠線をJRA公式色で適用） */
function frameBadgeStyle(waku) {
  const fc = frameColor(waku);
  return 'background:' + fc[0] + ';color:' + fc[1] + ';border-color:' + (fc[2] || fc[0]) + ';';
}
function gradeOf(score) {
  if (score == null) return '-';
  if (score >= 85) return 'S';
  if (score >= 70) return 'A';
  if (score >= 55) return 'B';
  return 'C';
}
function styleChip(style) {
  const map = {'逃げ':'逃','先行':'先','差し':'差','追込':'追','追い込み':'追','番手':'先','自在':'自'};
  const v = map[style] || (style ? style.slice(0,1) : '—');
  const cls = style === '逃げ' || style === '先行' ? 'style-逃げ' : style === '差し' ? 'style-差し' : style === '追込' || style === '追い込み' ? 'style-追込' : '';
  return '<span class="style-chip ' + cls + '">' + esc(v) + '</span>';
}
function markBadge(mark) {
  if (!mark) return '<span style="color:#4b6b57;">-</span>';
  return '<span class="mark-badge mark-' + esc(mark) + '">' + esc(mark) + '</span>';
}
/* 出走馬を指数降順の馬柱テーブルで描画 */
function renderHorseTable(horses) {
  const body = document.getElementById('horse-body');
  if (!body) return;
  if (!horses || !horses.length) {
    body.innerHTML = '<tr><td colspan="8" style="color:var(--mut);padding:14px;">予想を実行すると出走馬が表示されます</td></tr>';
    return;
  }
  const hasEngine = horses.some(h => h.score != null && h.score > 1.5);
  const byOdds = horses.slice().sort((a, b) => (a.odds || 999) - (b.odds || 999));
  const popMap = new Map();
  byOdds.forEach((h, idx) => popMap.set(h.umaban, h.popularity || (idx + 1)));
  const sorted = horses.slice().sort((a, b) => (b.score || 0) - (a.score || 0));
  body.innerHTML = sorted.map((h, i) => {
    const rawWaku = h.waku || h.umaban;
    const waku = (rawWaku >= 1 && rawWaku <= 8) ? rawWaku : defaultWaku(h.umaban, horses.length);
    const score = h.score != null ? (hasEngine ? Math.round(h.score) : Math.round(h.score * 100)) : null;
    const pctW = score != null ? Math.max(4, Math.min(100, score)) : 0;
    const mark = h.mark || (i === 0 ? '◎' : i === 1 ? '○' : i === 2 ? '▲' : i <= 4 ? '△' : '');
    const grade = hasEngine ? gradeOf(h.score) : '-';
    const gradeCls = 'grade-' + grade;
    const pop = popMap.get(h.umaban);
    const bd = h.breakdown || {};
    const fpills = [];
    if (bd.bias > 1) fpills.push('<span class="fpill em">バイアス+' + Math.round(bd.bias) + '</span>');
    if (bd.last3f >= 8) fpills.push('<span class="fpill">上3F</span>');
    if (bd.jockey > 0) fpills.push('<span class="fpill">騎手</span>');
    if (bd.blood >= 4) fpills.push('<span class="fpill">血統</span>');
    if (bd.learn > 0) fpills.push('<span class="fpill em">学習+' + Math.round(bd.learn) + '</span>');
    return '<tr' + (i === 0 ? ' class="top1"' : '') + '>' +
      '<td><span class="frame-badge" style="' + frameBadgeStyle(waku) + '">' + waku + '</span></td>' +
      '<td><span class="umaban-badge">' + h.umaban + '</span></td>' +
      '<td style="text-align:left;"><div class="horse-name">' + esc(h.name || ('馬番' + h.umaban)) + '</div>' +
      '<div class="horse-sub">' + esc(h.jockey || '騎手不明') + (h.sire ? ' ・父:' + esc(h.sire) : '') + (h.last3f ? ' ・上3F:' + h.last3f : '') + '</div>' +
      (fpills.length ? '<div class="factor-pills">' + fpills.join('') + '</div>' : '') + '</td>' +
      '<td>' + styleChip(h.style || '') + '</td>' +
      '<td><div class="score-bar"><i style="width:' + pctW + '%"></i></div><div class="score-num" style="text-align:center;margin-top:3px;">' + (score != null ? score : '—') + '</div></td>' +
      '<td>' + markBadge(mark) + '</td>' +
      '<td><span class="grade-badge ' + gradeCls + '">' + grade + '</span></td>' +
      '<td style="font-weight:800;color:var(--gold-l);font-variant-numeric:tabular-nums;">' + (h.odds ? h.odds.toFixed(1) : '—') + (pop ? '<span class="pop-tag">' + pop + '人気</span>' : '') + '</td>' +
      '</tr>';
  }).join('');
}
/* 券種ごとの推定オッズ（馬オッズの積×券種係数） */
function comboOdds(nums, type) {
  const factor = {tansho: 1.0, umaren: 0.72, wide: 0.5, umatan: 0.85, sanren: 0.38}[type] || 0.6;
  let p = factor;
  nums.forEach(u => {
    const h = (windowLastHorses || []).find(x => x.umaban === u);
    p *= h && h.odds ? h.odds : 8;
  });
  return Math.max(1.1, Math.round(p * 10) / 10);
}
/* 資金配分プラン：券種ウェイト→点数按分→100円単位→推定払戻 */
function renderBudgetPlan(budget) {
  const box = document.getElementById('budget-plan');
  if (!box) return;
  const tk = windowLastTicketsObj;
  const B = Math.max(100, budget || 3000);
  if (windowLastRecommendations && windowLastRecommendations.length) {
    const amounts = allocateRecommendationAmounts(windowLastRecommendations, B);
    windowLastRecommendations.forEach((c, i) => { c.amount = amounts[i] || 0; });
    windowLastBudget = B;
    renderRecommendations();
    refreshWindowTickets();
  }
  if (!tk) { box.innerHTML = '<p style="font-size:11px;color:var(--mut);">' + (windowLastHorses.length ? 'この予想では詳細買い目プランを生成できません（出馬表データを貼り付けると利用できます）' : '予想実行後に券種別の最適配分と想定払戻を表示します') + '</p>'; return; }
  const isAna = condMode === 'ana', isHyb = condMode === 'hybrid';
  const weights = isAna ? {tansho:.10, umaren:.28, wide:.34, sanren:.28}
    : isHyb ? {tansho:.15, umaren:.25, wide:.28, sanren:.32}
    : {tansho:.15, umaren:.25, wide:.25, sanren:.35};
  const types = [
    {key:'tansho', label:'単勝', combos: (tk.tansho || []).map(u => [u])},
    {key:'umaren', label:'馬連', combos: (tk.umaren || []).map(s => s.split('-').map(Number))},
    {key:'wide',   label:'ワイド', combos: (tk.wide || []).map(s => s.split('-').map(Number))},
    {key:'sanren', label:'3連複', combos: (tk.sanrenpuku || []).map(s => s.split(',').map(Number))},
  ].filter(t => t.combos.length);
  const totalPts = types.reduce((s, t) => s + t.combos.length, 0);
  let allocated = 0;
  const rows = types.map((t, i) => {
    const typeBudget = Math.round(B * weights[t.key] / 100) * 100;
    const perPoint = t.combos.length ? Math.max(100, Math.floor(typeBudget / t.combos.length / 100) * 100) : 0;
    const actual = perPoint * t.combos.length;
    allocated += actual;
    const repOdds = comboOdds(t.combos[0], t.key);
    return {label: t.label, points: t.combos.length, amount: actual, per: perPoint, odds: repOdds, payout: perPoint * repOdds, last: i === types.length - 1};
  });
  // 端数は単勝へ
  const diff = B - allocated;
  if (rows.length && diff > 0) { rows[0].amount += diff; rows[0].payout = rows[0].per * rows[0].odds; }
  const html = '<table class="plan-table"><thead><tr><th>券種</th><th>点数</th><th>配分</th><th>1点</th><th>推定オッズ</th><th>想定払戻/点</th></tr></thead><tbody>' +
    rows.map(r => '<tr><td><b>' + r.label + '</b></td><td>' + r.points + '点</td><td>' + r.amount.toLocaleString() + '円</td><td>' + r.per.toLocaleString() + '円</td><td>' + r.odds.toFixed(1) + '倍</td><td style="color:var(--turf);font-weight:700;">' + Math.round(r.payout).toLocaleString() + '円</td></tr>').join('') +
    '<tr class="total"><td>合計</td><td>' + totalPts + '点</td><td>' + B.toLocaleString() + '円</td><td colspan="3" style="font-size:10px;color:var(--mut);">※推定オッズは馬オッズ積×券種係数の目安</td></tr>' +
    '</tbody></table>';
  box.innerHTML = html;
}

/* ---------- 券種指定・推奨買い目候補 ---------- */
function allocateRecommendationAmounts(cands, budget) {
  const amounts = new Array(cands.length).fill(0);
  if (!cands.length) return amounts;
  const B = Math.max(100, Math.round((budget || 3000) / 100) * 100);
  const units = Math.floor(B / 100);
  const n = cands.length;
  if (units < n) {
    const order = cands.map((c, i) => ({c, i})).sort((a, b) => (b.c.score || 0) - (a.c.score || 0));
    order.slice(0, Math.max(0, units)).forEach(o => { amounts[o.i] = 100; });
    return amounts;
  }
  const weights = cands.map(c => Math.pow(Math.max(1, c.score || 50), 2));
  const sum = weights.reduce((s, w) => s + w, 0) || 1;
  const pool = units - n; // 各候補に最低100円を先に確保
  const ideals = weights.map(w => pool * w / sum);
  const extra = ideals.map(Math.floor);
  let left = pool - extra.reduce((s, x) => s + x, 0);
  const fracs = ideals.map((v, i) => ({i, f: v - extra[i]})).sort((a, b) => b.f - a.f);
  for (let k = 0; k < fracs.length && left > 0; k++, left--) extra[fracs[k].i] += 1;
  cands.forEach((c, i) => { amounts[i] = (1 + extra[i]) * 100; });
  return amounts;
}
function buildRecommendations(horses, budget) {
  if (!window.KEIBA_AI || !KEIBA_AI.buildBetCandidates || !horses || horses.length < 3) return [];
  const cands = KEIBA_AI.buildBetCandidates(horses, condMode, condBetType).slice(0, 8);
  const amounts = allocateRecommendationAmounts(cands, budget);
  cands.forEach((c, i) => { c.amount = amounts[i] || 0; });
  return cands;
}
function refreshWindowTickets() {
  if (!windowLastTicketsBase) { windowLastTickets = ''; return; }
  let t = windowLastTicketsBase;
  if (windowLastRecommendations.length) {
    t += '\n\n🎯 推奨買い目候補（' + (BET_TYPE_LABELS[condBetType] || 'すべて（総合）') + '・' + (BET_MODE_LABELS[condMode] || condMode) + '）';
    windowLastRecommendations.forEach((c, i) => {
      t += '\n' + (i + 1) + '. ' + recPlainText(c) +
        ' ' + (c.amount ? c.amount + '円' : '—') +
        '｜期待度' + (c.score != null ? c.score + '%' : '—') + ' ' + (c.grade || '') +
        '｜' + (c.reason || '');
    });
  }
  windowLastTickets = t;
}
function recHorseFor(u) {
  return (windowLastHorses || []).find(h => h.umaban === u) || {};
}
function recHorseHtml(u) {
  const h = recHorseFor(u);
  const rawWaku = h.waku || u;
  const waku = (rawWaku >= 1 && rawWaku <= 8) ? rawWaku : defaultWaku(u, (windowLastHorses || []).length);
  return '<span class="rec-horse"><span class="frame-badge" style="' + frameBadgeStyle(waku) + '">' + waku + '</span>' +
    '<span class="umaban-badge">' + u + '</span><span class="rec-hname">' + esc(h.name || ('馬番' + u)) + '</span></span>';
}
function recBetHtml(c) {
  const nums = (c.nums || []).map(recHorseHtml).join(c.ordered ? '→' : '-');
  return '<div class="rec-bet-line"><b>' + esc(c.label || '') + (c.box ? ' ボックス' : '') + '</b> ' + nums + '</div>';
}
function recPlainText(c) {
  const label = (c.label || '') + (c.box ? ' ボックス' : '');
  const nums = (c.nums || []).map(u => {
    const h = recHorseFor(u);
    const rawWaku = h.waku || u;
    const waku = (rawWaku >= 1 && rawWaku <= 8) ? rawWaku : defaultWaku(u, (windowLastHorses || []).length);
    return u + '番' + (h.name ? ' ' + h.name : '') + '(枠' + waku + ')';
  }).join(c.ordered ? '→' : '-');
  return label + ' ' + nums;
}
const REC_RANK_LABELS = ['第1推奨・本命本線','第2候補・堅実対抗','第3候補・妙味本命','第4候補・相手厚め','第5候補・穴差し','第6候補・穴抑え','第7候補・長穴警戒','第8候補・穴押さえ'];
function renderRecommendations() {
  const box = document.getElementById('recommend-box');
  if (!box) return;
  const cands = windowLastRecommendations || [];
  if (!cands.length) { box.innerHTML = ''; return; }
  const typeLabel = BET_TYPE_LABELS[condBetType] || 'すべて（総合）';
  const modeLabel = BET_MODE_LABELS[condMode] || condMode;
  let html = '<div class="rec-head"><div class="rec-title">🎯 推奨買い目候補（第1候補〜第' + cands.length + '候補）</div>' +
    '<div class="rec-sub">券種：' + esc(typeLabel) + ' ／ 買い目モード：' + esc(modeLabel) + ' ／ 予算：' + (windowLastBudget || 3000).toLocaleString() + '円</div></div>';
  html += '<div class="rec-wrap"><table class="rec-table"><thead><tr><th>順位</th><th>買い目</th><th>期待度</th><th>妙味</th><th>配分</th></tr></thead><tbody>';
  cands.forEach((c, i) => {
    const rank = REC_RANK_LABELS[i] || ('第' + (i + 1) + '候補');
    html += '<tr class="' + (i === 0 ? 'rec-top' : '') + '"><td class="rec-rank-cell"><span class="rec-rank">' + esc(rank) + '</span></td>' +
      '<td class="rec-bet-cell">' + recBetHtml(c) + '<div class="rec-reason">💡 ' + esc(c.reason || '') + '</div></td>' +
      '<td class="rec-num">' + (c.score != null ? c.score + '%' : '—') + '</td>' +
      '<td><span class="grade-badge grade-' + esc(c.grade || 'C') + '">' + esc(c.grade || 'C') + '</span></td>' +
      '<td class="rec-num">' + (c.amount ? c.amount.toLocaleString() + '円' : '—') + '</td></tr>';
  });
  const total = cands.reduce((s, c) => s + (c.amount || 0), 0);
  html += '<tr class="rec-total"><td colspan="4">配分合計</td><td class="rec-num">' + total.toLocaleString() + '円</td></tr>';
  html += '</tbody></table></div>';
  box.innerHTML = html;
}
/* 条件変更時の即時再計算（レース選択済み or 出馬表入力済みのときだけ） */
function autoRecalc() {
  try {
    const raw = document.getElementById('paste-data');
    const hasData = (raw && raw.value && raw.value.trim().length > 3) || manualHorses.some(h => h.name || h.odds > 0);
    if (selectedRaceName || hasData) runPredict();
  } catch (e) { /* 再計算失敗は無視 */ }
}

/* ---------- 買い目コピー・結果記録 ---------- */
function copyTickets() {
  if (!windowLastTickets) { alert('買い目がありません。先に予想を実行してください。'); return; }
  const done = () => alert('コピーしました:\n' + windowLastTickets);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(windowLastTickets).then(done).catch(() => fallbackCopy());
  } else { fallbackCopy(); }
  function fallbackCopy() {
    const ta = document.createElement('textarea');
    ta.value = windowLastTickets; document.body.appendChild(ta);
    ta.select(); document.execCommand('copy'); document.body.removeChild(ta); done();
  }
}
function shareResult() {
  if (!windowLastTickets && !reflections.length) { alert('シェアするデータがありません'); return; }
  const stats = learnStats();
  const pnl = pnlSummary();
  const last = reflections[reflections.length - 1];
  const lines = ['🎯 競馬AI予想 的中・成長実績レポート', ''];
  if (last) {
    lines.push('📍 レース: ' + (last.race || '-'));
    lines.push('🥇 実際の着順: ' + last.actualTop3.join(' → ') + '着');
    const hitTxt = [last.hits.umaren && '馬連', last.hits.umatan && '馬単', last.hits.sanrenpuku && '3連複', last.hits.sanrentan && '3連単'].filter(Boolean).join('・') || '不的中';
    lines.push('🎯 的中券種: ' + hitTxt);
    lines.push('💰 収支: ' + (last.profit >= 0 ? '+' : '') + last.profit.toLocaleString() + '円（投資' + (last.invested || 0).toLocaleString() + '円 → 払戻' + (last.payout || 0).toLocaleString() + '円）');
    lines.push('💡 AIの学び: ' + (last.lesson || '-'));
    lines.push('');
  }
  if (windowLastTickets) lines.push(windowLastTickets, '');
  lines.push('🤖 AIレベル: Lv.' + stats.lv + '（学習スコア ' + Math.round(stats.score) + '）');
  if (pnl.count) lines.push('📊 通算: 的中率 ' + pct(pnl.hitRate) + '% / 回収率 ' + pct(pnl.recovery) + '% / 収支 ' + (pnl.profit >= 0 ? '+' : '') + pnl.profit.toLocaleString() + '円（' + pnl.count + 'レース）');
  lines.push('', '― 競馬AI予想 Elizabeth ―');
  const text = lines.join('\n');
  const done = () => alert('📤 シェア用テキストをコピーしました:\n\n' + text.slice(0, 200) + (text.length > 200 ? '…' : ''));
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy());
  } else { fallbackCopy(); }
  function fallbackCopy() {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta);
    ta.select(); document.execCommand('copy'); document.body.removeChild(ta); done();
  }
}
function showResultInput() {
  const el = document.getElementById('result-input-area');
  el.style.display = el.style.display === 'none' ? 'block' : 'none';
}
function saveResult() {
  const r1 = document.getElementById('in-1st').value.trim();
  const r2 = document.getElementById('in-2nd').value.trim();
  const r3 = document.getElementById('in-3rd').value.trim();
  if (!r1 || !r2 || !r3) { alert('1〜3着を入力してください'); return; }
  predictionsHistory.push({date: new Date().toISOString(), '1st': r1, '2nd': r2, '3rd': r3, tickets: windowLastTickets});
  saveJSON('keiba_predictions', predictionsHistory);
  renderHistory();
  alert('学習記録を保存しました');
  document.getElementById('in-1st').value = '';
  document.getElementById('in-2nd').value = '';
  document.getElementById('in-3rd').value = '';
}
function renderHistory() {
  const box = document.getElementById('history-box');
  if (!box) return;
  if (!predictionsHistory.length) { box.innerHTML = '<div>学習記録はまだありません</div>'; return; }
  box.innerHTML = predictionsHistory.slice(-10).reverse().map(r => {
    const ord = r.order ? r.order.split(',').join('→') + '着' : [r['1st'], r['2nd'], r['3rd']].join(' → ');
    return '<div>' + esc(new Date(r.date).toLocaleString('ja-JP')) + ' ： ' + esc(ord) + '</div>';
  }).join('');
}

/* ---------- 学習の記録 ---------- */
function onLearnCategoryChange() {
  const cat = document.getElementById('learn-category').value;
  const venues = LEARN_CATEGORIES[cat].venues;
  const sel = document.getElementById('learn-venue');
  sel.innerHTML = venues.map(v => '<option value="' + esc(v) + '">' + esc(v) + '</option>').join('');
}
function saveLearning() {
  const cat = document.getElementById('learn-category').value;
  const venue = document.getElementById('learn-venue').value;
  const race = document.getElementById('learn-race').value.trim();
  const text = document.getElementById('learn-text').value.trim();
  if (!text && !race) { alert('レース名かテキストを入力してください'); return; }
  // 競馬予想ファクターフィルター：ノイズ遮断＋5大ファクター抽出
  const filterText = (race ? race + ' ' : '') + text;
  let factors = [];
  if (window.KEIBA_AI && KEIBA_AI.filterLearning) {
    const f = KEIBA_AI.filterLearning(filterText);
    if (!f.ok) { alert('⛔ 学習から除外しました：' + f.reason + '\n\n競馬予想に関係ない情報（販売/芸能/イベント告知）や、傾向分析のない結果羅列は登録できません。馬場・枠順・血統・騎手・ラップ等の予想ファクターを含むテキストを入力してください。'); return; }
    factors = f.factors || [];
  }
  const rec = {id: Date.now(), category: cat, categoryLabel: LEARN_CATEGORIES[cat].label, venue, race, text, factors, date: new Date().toISOString()};
  if (editingLearnIndex >= 0 && learnings[editingLearnIndex]) {
    learnings[editingLearnIndex] = rec;
    editingLearnIndex = -1;
  } else {
    // 重複登録防止：同じカテゴリ・場・レース名が既にあればスキップ
    const dup = learnings.some(l => l.category === rec.category && l.venue === rec.venue && (l.race || '') === rec.race && rec.race);
    if (dup) { alert('同じレースの学習データが既に登録されています（重複スキップ）'); return; }
    learnings.push(rec);
  }
  saveJSON('keiba_learnings', learnings);
  document.getElementById('learn-race').value = '';
  document.getElementById('learn-text').value = '';
  renderLearnList();
  alert('AIに覚えさせました（この端末に保存）');
}
function editLearning(id) {
  const i = learnings.findIndex(l => l.id === id);
  if (i < 0) return;
  const l = learnings[i];
  document.getElementById('learn-category').value = l.category;
  onLearnCategoryChange();
  document.getElementById('learn-venue').value = l.venue;
  document.getElementById('learn-race').value = l.race || '';
  document.getElementById('learn-text').value = l.text || '';
  editingLearnIndex = i;
  document.getElementById('panel-learn').scrollIntoView({behavior:'smooth'});
  alert('編集中です。修正後「💾 AIに覚えさせる」で上書き保存されます');
}
function deleteLearning(id) {
  if (!confirm('この学習データを削除しますか？')) return;
  learnings = learnings.filter(l => l.id !== id);
  saveJSON('keiba_learnings', learnings);
  renderLearnList();
}
/* 不要データ一括整理：ノイズ・結果羅列を学習DBから除去し、残存データのファクターを再抽出 */
function cleanupLearnings() {
  if (!window.KEIBA_AI) { alert('AIエンジンが読み込まれていません'); return; }
  const before = learnings.length;
  const kept = [];
  let removedNoise = 0, reTagged = 0;
  learnings.forEach(l => {
    const text = ((l.race || '') + ' ' + (l.text || '')).trim();
    // 答え合わせ由来（【答え合わせ】）は実績データなので残す
    const isAnswer = (l.text || '').indexOf('【答え合わせ') === 0 || l.source === 'answer';
    if (!isAnswer && (KEIBA_AI.isNoise(text) || KEIBA_AI.isResultListing(text))) { removedNoise++; return; }
    // 残存データのファクタータグを最新ロジックで再抽出
    const factors = KEIBA_AI.extractFactors(text);
    if (JSON.stringify(factors) !== JSON.stringify(l.factors || [])) { l.factors = factors; reTagged++; }
    kept.push(l);
  });
  learnings = kept;
  saveJSON('keiba_learnings', learnings);
  renderLearnList(); renderLearningGraph();
  alert('🧹 一括整理完了\n・削除（ノイズ/結果羅列）: ' + removedNoise + '件\n・ファクター再抽出: ' + reTagged + '件\n・残り学習データ: ' + learnings.length + '件（整理前 ' + before + '件）');
}
function renderLearnList() {
  const box = document.getElementById('learn-list');
  if (!box) return;
  if (!learnings.length) { box.innerHTML = '<div>学習データはまだありません</div>'; return; }
  box.innerHTML = learnings.slice().reverse().map(l =>
    '<div class="learn-item">' +
    '<div class="li-head"><span>' + esc(l.categoryLabel) + ' / ' + esc(l.venue) + (l.race ? ' / ' + esc(l.race) : '') + '</span>' +
    '<span class="li-btns"><button class="edit" onclick="editLearning(' + l.id + ')">編集</button>' +
    '<button class="del" onclick="deleteLearning(' + l.id + ')">削除</button></span></div>' +
    '<div class="li-meta">' + esc(new Date(l.date).toLocaleString('ja-JP')) +
    (l.factors && l.factors.length ? '　🏷 ' + l.factors.map(f => esc(f.label)).join(' / ') : '') +
    (l.url ? '　<a class="li-src" href="' + esc(l.url) + '" target="_blank" rel="noopener">🔗 ソース元を開く</a>' : '') + '</div>' +
    (l.text ? '<div class="li-text">' + esc(l.text.slice(0, 200)) + (l.text.length > 200 ? '…' : '') + '</div>' : '') +
    '</div>'
  ).join('');
}

/* ---------- 答え合わせ（予想 vs 実結果） ---------- */
function answerCheck() {
  if (!windowLastPred) { alert('先にAI予想を実行してください'); return; }
  const area = document.getElementById('result-input-area');
  area.style.display = 'block';
  renderFullOrderInputs();
  // 同期データから該当レースの結果を自動取得を試みる
  const key = (windowLastPred.raceName || '').replace(/（メイン）|\(メイン\)|最終/g, '').trim();
  const words = key.split(/\s+/).filter(w => w.length >= 2);
  let found = null;
  if (latestData && latestData.results) {
    found = latestData.results.find(it => {
      const t = it.title || '';
      return words.length && words.some(w => t.includes(w)) && it.detail && it.detail.entries && it.detail.entries.length >= 3;
    });
  }
  if (found) {
    const e = found.detail.entries;
    const ordered = e.filter(x => x && x.rank).sort((a, b) => a.rank - b.rank)
      .map(x => x.umaban).filter(u => u >= 1 && u <= 18);
    if (ordered.length >= 3) applyOrderToInputs(ordered);
    else {
      const byRank = r => (e.find(x => x.rank === r) || {});
      document.getElementById('in-1st').value = byRank(1).umaban || '';
      document.getElementById('in-2nd').value = byRank(2).umaban || '';
      document.getElementById('in-3rd').value = byRank(3).umaban || '';
    }
    alert('📥 同期データから結果を自動入力しました。内容を確認して「💾 結果を保存」を押してください');
  } else {
    alert('自動取得できませんでした。実際の全着順（1着〜最下位）の馬番と払戻金額を入力してください');
  }
}
/* ---------- 全着順入力（カンマ／スペース区切り一括 ＆ 順位順入力） ---------- */
function currentRunnerCount() {
  return Math.max(3, Math.min(18, (windowLastHorses && windowLastHorses.length) || 18));
}
/* テキスト → 馬番配列（着順どおり・1〜18・重複除去） */
function parseFinishOrder(text, maxN) {
  if (!text) return [];
  const lim = Math.max(1, Math.min(18, maxN || 18));
  const out = [], seen = new Set();
  String(text).split(/[^0-9]+/).forEach(tok => {
    if (!tok) return;
    const u = parseInt(tok, 10);
    if (u >= 1 && u <= lim && !seen.has(u)) { seen.add(u); out.push(u); }
  });
  return out;
}
/* 順位順の入力欄を出走頭数に応じて生成 */
function renderFullOrderInputs() {
  const box = document.getElementById('full-order-editor');
  if (!box) return;
  const n = currentRunnerCount();
  let html = '<div style="font-size:11px;color:var(--mut);font-weight:700;margin-top:6px;">順位順入力（1着〜' + n + '着／任意）</div><div class="full-order-grid">';
  for (let r = 1; r <= n; r++) {
    html += '<label class="fo-cell">' + r + '着<input type="text" id="in-rank-' + r + '" inputmode="numeric" maxlength="2" placeholder="-" oninput="syncOrderFromRanks()"></label>';
  }
  html += '</div>';
  box.innerHTML = html;
}
/* 一括入力欄 → 順位別入力欄・1〜3着欄へ反映 */
function applyOrderInput() {
  const el = document.getElementById('in-order');
  if (!el) return;
  applyOrderToInputs(parseFinishOrder(el.value, currentRunnerCount()));
}
function applyOrderToInputs(order) {
  const arr = order || [];
  const setV = (id, v) => { const e = document.getElementById(id); if (e) e.value = (v != null ? v : ''); };
  setV('in-1st', arr[0]); setV('in-2nd', arr[1]); setV('in-3rd', arr[2]);
  const n = currentRunnerCount();
  for (let r = 1; r <= n; r++) setV('in-rank-' + r, arr[r - 1]);
  const ord = document.getElementById('in-order');
  if (ord && arr.length) ord.value = arr.join(', ');
}
/* 順位別入力欄 → 一括入力欄・1〜3着欄へ反映 */
function syncOrderFromRanks() {
  const n = currentRunnerCount();
  const order = [];
  for (let r = 1; r <= n; r++) {
    const e = document.getElementById('in-rank-' + r);
    const u = e ? parseInt(e.value, 10) : NaN;
    if (u >= 1 && u <= 18) order.push(u);
  }
  const setV = (id, v) => { const e = document.getElementById(id); if (e) e.value = (v != null ? v : ''); };
  setV('in-1st', order[0]); setV('in-2nd', order[1]); setV('in-3rd', order[2]);
  const ord = document.getElementById('in-order');
  if (ord) ord.value = order.join(', ');
}
/* 入力欄から全着順を取得（順位別優先 → 一括 → 1〜3着） */
function readFinishOrder() {
  const n = currentRunnerCount();
  const fromRanks = [];
  for (let r = 1; r <= n; r++) {
    const e = document.getElementById('in-rank-' + r);
    const u = e ? parseInt(e.value, 10) : NaN;
    if (u >= 1 && u <= 18) fromRanks.push(u);
  }
  if (fromRanks.length >= 3) return fromRanks;
  const ord = document.getElementById('in-order');
  const fromBulk = parseFinishOrder(ord ? ord.value : '', 18);
  if (fromBulk.length >= 3) return fromBulk;
  const g = id => parseInt((document.getElementById(id) || {}).value, 10);
  return [g('in-1st'), g('in-2nd'), g('in-3rd')].filter(u => u >= 1 && u <= 18);
}
/* 予想と実着順を照合して反省学習レコードを保存（手動/自動共通） */
/* ---------- AI重み進化エンジン（強化学習） ---------- */
const WEIGHT_LABELS = {
  market: '市場支持(オッズ)', bias: '枠順・脚質・馬場バイアス', last3f: '上がり3F',
  jockey: '騎手', blood: '血統', learn: '学習ファクター', oddsEdge: '穴馬妙味',
};
const FIELD_KEYS = ['market', 'bias', 'last3f', 'jockey', 'blood', 'learn'];
function clampWeight(k, v) {
  const d = AI_WEIGHT_DEFAULTS[k] || 1;
  return Math.max(d * 0.4, Math.min(d * 2.5, Math.round(v * 100) / 100));
}
/* 実際の着順（全着順対応・1着=1.0〜下位ほど小さい係数）を分析し、予想を外した/的中した要因に応じて重みを更新 */
function updateWeights(horseData, actualOrder, raceName) {
  if (!horseData || !horseData.length || !actualOrder || !actualOrder.length) return null;
  const avg = {};
  FIELD_KEYS.forEach(k => { avg[k] = horseData.reduce((s, h) => s + ((h.b && h.b[k]) || 0), 0) / horseData.length; });
  const before = Object.assign({}, aiWeights);
  const alpha = 0.05;
  /* 着順による学習重み（全着順を反映）：1着=1.0 / 2着=0.8 / 3着=0.6 / 4着=0.4 / 5着=0.25 / 6着以降=0.1 */
  const posWeight = i => i === 0 ? 1.0 : i === 1 ? 0.8 : i === 2 ? 0.6 : i === 3 ? 0.4 : i === 4 ? 0.25 : 0.1;
  const finishers = actualOrder.slice(0, 8);
  const wsum = finishers.reduce((s, _, i) => s + posWeight(i), 0);
  FIELD_KEYS.forEach(k => {
    if (!wsum) return;
    let diff = 0;
    finishers.forEach((u, i) => {
      const h = horseData.find(x => x.u === u);
      if (h && h.b) diff += ((h.b[k] || 0) - avg[k]) * posWeight(i);
    });
    const d = diff / wsum;
    if (Math.abs(d) < 0.8) return; // 場平均並みなら変化なし
    const old = aiWeights[k] || AI_WEIGHT_DEFAULTS[k];
    aiWeights[k] = clampWeight(k, old * (1 + (d > 0 ? 1 : -1) * alpha * Math.min(1.5, Math.abs(d) / 8)));
  });
  /* オッズ妙味ルール: 上位3着以内に高オッズ馬の好走があれば穴妙味を強化・市場支持を微減 */
  const longshotHit = actualOrder.slice(0, 3).some(u => { const h = horseData.find(x => x.u === u); return h && h.o >= 10; });
  if (longshotHit) {
    aiWeights.oddsEdge = clampWeight('oddsEdge', (aiWeights.oddsEdge || AI_WEIGHT_DEFAULTS.oddsEdge) * 1.04);
    aiWeights.market = clampWeight('market', (aiWeights.market || AI_WEIGHT_DEFAULTS.market) * 0.985);
  }
  const changes = [];
  Object.keys(AI_WEIGHT_DEFAULTS).forEach(k => {
    const o = before[k] || AI_WEIGHT_DEFAULTS[k], n = aiWeights[k];
    const pctCh = (n - o) / o;
    if (Math.abs(pctCh) >= 0.005) changes.push({k, pct: Math.round(pctCh * 1000) / 10});
  });
  if (!changes.length) return null;
  weightLog.push({date: new Date().toISOString(), race: raceName || '', changes});
  if (weightLog.length > 30) weightLog = weightLog.slice(-30);
  saveJSON('keiba_ai_weights', aiWeights);
  saveJSON('keiba_weight_log', weightLog);
  return changes.map(c => WEIGHT_LABELS[c.k] + ' ' + (c.pct > 0 ? '+' : '') + c.pct + '% ' + (c.pct > 0 ? 'UP' : 'DOWN')).join('／');
}
/* AI育成レベル：答え合わせ回数と的中率で決定 */
function evolutionLevel() {
  const checked = reflections.filter(r => !r.resultOnly);
  const n = checked.length;
  const hits = checked.filter(r => r.anyHit).length;
  const bands = [
    [40, 'Lv.MAX 熟練AI'], [20, 'Lv.5 円熟AI'], [10, 'Lv.4 達人AI'],
    [5, 'Lv.3 実戦AI'], [1, 'Lv.2 見習いAI'], [0, 'Lv.1 初期AI'],
  ];
  const band = bands.find(b => n >= b[0]);
  const idx = bands.indexOf(band);
  const nextMin = idx > 0 ? bands[idx - 1][0] : band[0] + 40;
  const prog = n >= 40 ? 100 : Math.min(100, Math.round((n - band[0]) / Math.max(1, nextMin - band[0]) * 100));
  return {lv: band[1], prog, count: n, hits, hitRate: n ? Math.round(hits / n * 100) : 0};
}
function resetAiWeights() {
  if (!confirm('AIの学習重み係数を初期値にリセットしますか？（進化ログもクリアされます）')) return;
  aiWeights = Object.assign({}, AI_WEIGHT_DEFAULTS);
  weightLog = [];
  saveJSON('keiba_ai_weights', aiWeights);
  saveJSON('keiba_weight_log', weightLog);
  renderEvolutionPanel();
  alert('🔄 AI重み係数を初期値に戻しました');
}
function renderEvolutionPanel() {
  const evo = evolutionLevel();
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('evo-level', '🧬 ' + evo.lv);
  set('evo-count', evo.count + 'レース検証済み ／ 的中率 ' + evo.hitRate + '%（' + evo.hits + '/' + evo.count + '）');
  const bar = document.getElementById('evo-xpbar');
  if (bar) bar.style.width = evo.prog + '%';
  set('evo-xptext', '次の進化まで ' + evo.prog + '%');
  /* 重みバランス：デフォルト比のバー表示 */
  const wbox = document.getElementById('evo-weights');
  if (wbox) {
    wbox.innerHTML = Object.keys(AI_WEIGHT_DEFAULTS).map(k => {
      const v = aiWeights[k] || AI_WEIGHT_DEFAULTS[k];
      const d = AI_WEIGHT_DEFAULTS[k];
      const ratio = Math.round(v / d * 100);
      const w = Math.min(100, Math.round(ratio * 0.9));
      const cls = ratio > 105 ? 'up' : ratio < 95 ? 'down' : '';
      return '<div class="evo-w-row"><span class="evo-w-label">' + esc(WEIGHT_LABELS[k] || k) + '</span>' +
        '<div class="evo-w-bar"><i class="' + cls + '" style="width:' + w + '%"></i></div>' +
        '<span class="evo-w-val">' + ratio + '%</span></div>';
    }).join('');
  }
  /* 直近の重み変動ログ */
  const lbox = document.getElementById('evo-log');
  if (lbox) {
    if (!weightLog.length) { lbox.innerHTML = '<p style="font-size:11px;color:var(--mut);">まだ重みの進化記録がありません。答え合わせを実行すると更新されます。</p>'; }
    else {
      lbox.innerHTML = weightLog.slice(-5).reverse().map(w =>
        '<div class="evo-log-item"><span>' + esc(new Date(w.date).toLocaleDateString('ja-JP')) + ' ' + esc(w.race || '') + '</span><br>' +
        esc(w.changes.map(c => (WEIGHT_LABELS[c.k] || c.k) + ' ' + (c.pct > 0 ? '+' : '') + c.pct + '%').join(' ／ ')) + '</div>'
      ).join('');
    }
  }
}
function recordReflection(pred, a1, a2, a3, payout, auto, fullOrder) {
  const invested = pred.budget || 3000;
  const p = pred.top || pred.predTop3 || [];
  const order = (fullOrder && fullOrder.length >= 3) ? fullOrder.slice(0, 18) : [a1, a2, a3];
  const hits = {
    umaren:    (a1 === p[0] && a2 === p[1]) || (a1 === p[1] && a2 === p[0]),
    umatan:    a1 === p[0] && a2 === p[1],
    sanrenpuku: [a1,a2,a3].sort((x,y)=>x-y).join(',') === [...p].sort((x,y)=>x-y).join(','),
    sanrentan:  a1 === p[0] && a2 === p[1] && a3 === p[2],
  };
  const anyHit = Object.values(hits).some(Boolean);
  const profit = payout - invested;
  const lessons = [];
  if (a1 !== p[0]) lessons.push('本命馬(' + p[0] + '番)が1着にならず→人気馬過剰評価の補正が必要');
  if (![a1,a2,a3].some(n => p.includes(n))) lessons.push('3着内に予想馬なし→穴馬・差し馬の重み付けを強化');
  else if (a3 === p[2] && a1 !== p[0]) lessons.push('3着は的中圏内→上位評価は概ね正しく着順の入れ替わりに注意');
  /* 全着順の順位変動・着差を反映（予想指数順位 vs 実着順の乖離を分析） */
  if (order.length > 3 && Array.isArray(pred.horseData) && pred.horseData.length) {
    const scored = pred.horseData.slice().sort((x, y) => (y.s || 0) - (x.s || 0));
    const prMap = new Map(); scored.forEach((h, i) => prMap.set(h.u, i + 1));
    let surge = null;
    order.slice(0, 6).forEach((u, idx) => {
      const pr = prMap.get(u);
      const gain = pr != null ? pr - (idx + 1) : 0;
      if (gain >= 4 && (!surge || gain > surge.gain)) surge = {u, pr, actual: idx + 1, gain};
    });
    if (surge) lessons.push('全着順分析：' + surge.u + '番が予想' + surge.pr + '位→実' + surge.actual + '着と激走（展開・コース・脚質バイアスの再評価）');
    const anchorPos = p[0] ? order.indexOf(p[0]) : -1;
    if (p[0] && anchorPos >= 5) lessons.push('全着順分析：本命' + p[0] + '番が' + (anchorPos + 1) + '着に沈没→本命評価と相手関係を再点検');
  }
  if (anyHit) lessons.push('的中あり→この予想パターンを継続学習');
  if (!lessons.length) lessons.push('僅差の結果→微調整レベル');
  const lesson = lessons.join('／');
  const raceName = pred.raceName || pred.race || '';
  const orderTxt = order.length > 3 ? '実着順 ' + order.join('→') + ' / ' : '実際 ' + a1 + '→' + a2 + '→' + a3 + '着 / ';
  const rec = {
    id: Date.now(), date: new Date().toISOString(), auto: !!auto,
    race: raceName, venue: pred.venue || venueOfRace(raceName),
    predTop3: p, actualTop3: [a1,a2,a3], actualOrder: order, invested, payout, profit,
    hits, anyHit, lesson,
    resultOnly: !!pred.resultOnly,
  };
  reflections.push(rec);
  saveJSON('keiba_reflections', reflections);
  const cat = categoryOfVenue(rec.venue) || 'jra';
  learnings.push({
    id: Date.now() + 1, category: cat, categoryLabel: LEARN_CATEGORIES[cat] ? LEARN_CATEGORIES[cat].label : cat,
    venue: rec.venue || '（指定なし）', race: rec.race,
    text: '【答え合わせ ' + (auto ? '自動' : '') + new Date().toLocaleDateString('ja-JP') + '】' + orderTxt + lesson + (payout ? ' / 払戻' + payout + '円' : ''),
    date: new Date().toISOString(),
  });
  saveJSON('keiba_learnings', learnings);
  predictionsHistory.push({date: new Date().toISOString(), '1st': String(a1), '2nd': String(a2), '3rd': String(a3), order: order.join(','), tickets: pred.tickets || windowLastTickets, payout, auto: !!auto});
  saveJSON('keiba_predictions', predictionsHistory);
  renderLearnList(); renderHistory(); renderLearningGraph(); renderEvolutionPanel();
  const weightFeedback = updateWeights(pred.horseData, order, raceName);
  const hitTxt = [hits.umaren && '馬連', hits.umatan && '馬単', hits.sanrenpuku && '3連複', hits.sanrentan && '3連単'].filter(Boolean).join('・') || '不的中';
  return {rec, hitTxt, profit, lesson, weightFeedback};
}
function saveAnswerCheck() {
  const payout = parseInt((document.getElementById('in-payout').value || '0').replace(/[^\d]/g, ''), 10) || 0;
  const order = readFinishOrder();
  const a1 = order[0], a2 = order[1], a3 = order[2];
  if (!(a1 > 0 && a2 > 0 && a3 > 0)) { alert('1着〜3着（可能なら全着順）の馬番を入力してください'); return; }
  const pred = windowLastPred;
  if (!pred) { alert('先にAI予想を実行してください'); return; }
  const r = recordReflection(pred, a1, a2, a3, payout, false, order);
  pendingPreds = pendingPreds.filter(pp => pp.raceName !== r.rec.race);
  saveJSON('keiba_pending_preds', pendingPreds);
  const wfb = r.weightFeedback ? '\n🧬 AI重み進化: ' + r.weightFeedback : '';
  alert((r.rec.anyHit ? '🎉 的中！（' + r.hitTxt + '）' : '😢 不的中') + '\n収支: ' + (r.profit >= 0 ? '+' : '') + r.profit + '円\n💡 ' + r.lesson + wfb +
    (r.rec.resultOnly ? '\n（結果のみ登録：出馬表なしのため重みは未更新）' : ''));
  ['in-1st','in-2nd','in-3rd','in-payout','in-order'].forEach(id => { const e = document.getElementById(id); if (e) e.value = ''; });
  const n = currentRunnerCount();
  for (let rk = 1; rk <= n; rk++) { const e = document.getElementById('in-rank-' + rk); if (e) e.value = ''; }
}
/* ---------- 過去レース答え合わせ・AI育成トレーニング ---------- */
/* 結果テキストから1-3着の馬番を抽出（「1着 5」「① 5番」等） */
function parseResultTop3(text) {
  if (!text) return null;
  const out = [];
  const seen = new Set();
  // 「N着」パターンを出現順に収集
  const re = /(\d{1,2})\s*着/g;
  let m;
  while ((m = re.exec(text)) && out.length < 3) {
    const u = parseInt(m[1], 10);
    if (u >= 1 && u <= 18 && !seen.has(u)) { seen.add(u); out.push(u); }
  }
  if (out.length >= 3) return out;
  // 「1-2-3」「1→2→3」「1,2,3」形式
  const seq = text.match(/(?<!\d)(\d{1,2})\s*[-→,、]\s*(\d{1,2})\s*[-→,、]\s*(\d{1,2})(?!\d)/);
  if (seq) return [parseInt(seq[1],10), parseInt(seq[2],10), parseInt(seq[3],10)].filter(u => u>=1&&u<=18);
  return out.length === 3 ? out : null;
}
/* トレーニング登録：出馬表（任意・現在の馬柱も可）＋実着順で重みを進化 */
function runTrainingCheck() {
  const race = (document.getElementById('tr-race')?.value || '').trim();
  const shutuba = (document.getElementById('tr-shutuba')?.value || '').trim();
  const resultText = (document.getElementById('tr-result')?.value || '').trim();
  const orderText = (document.getElementById('tr-order')?.value || '').trim();
  let a1 = parseInt(document.getElementById('tr-1')?.value, 10);
  let a2 = parseInt(document.getElementById('tr-2')?.value, 10);
  let a3 = parseInt(document.getElementById('tr-3')?.value, 10);
  const payout = parseInt((document.getElementById('tr-payout')?.value || '0').replace(/[^\d]/g, ''), 10) || 0;
  // 全着順（一括入力）／結果テキストから馬番を自動補完
  let fullOrder = orderText ? parseFinishOrder(orderText, 18) : [];
  if (fullOrder.length >= 3) {
    if (!a1) a1 = fullOrder[0]; if (!a2) a2 = fullOrder[1]; if (!a3) a3 = fullOrder[2];
  } else if (resultText) {
    const parsed = parseResultTop3(resultText);
    if (parsed) { if (!a1) a1 = parsed[0]; if (!a2) a2 = parsed[1]; if (!a3) a3 = parsed[2]; }
  }
  if (!(a1 > 0 && a2 > 0 && a3 > 0)) { alert('1着〜3着の馬番を入力してください（全着順の一括入力・結果テキストの貼付でも可）'); return; }
  if (fullOrder.length < 3) fullOrder = [a1, a2, a3];
  const status = document.getElementById('tr-status');
  const say = m => { if (status) status.textContent = m; };

  /* 出馬表の取得：専用欄 → 現在読み込み中の馬柱 → なし（結果のみ） */
  let horses = [], horseData = null, predTop = [];
  if (shutuba) {
    horses = parseHorses(shutuba);
    if (horses.length >= 3 && window.KEIBA_AI && KEIBA_AI.scoreHorses) {
      const venue = venueOfRace(race) || '';
      const distMap = {'短距離':'s','マイル':'m','中距離':'l','長距離':'l'};
      const ctx = KEIBA_AI.buildContext({raceName: race, venue: venue || undefined, distBand: distMap[condDist] || '', surface: condSurf || '', trackCond: condTrack});
      const res = KEIBA_AI.scoreHorses(horses, ctx, {boost: {}, topicBoost: {}, include: new Set(), mode: condMode, weights: aiWeights});
      horseData = res.ranked.map(h => ({u: h.umaban, s: h.score, o: h.odds, b: h.breakdown || {}}));
      predTop = res.ranked.slice(0, 3).map(h => h.umaban);
    }
  } else if (windowLastPred && windowLastPred.horseData && windowLastHorses.length >= 3) {
    horseData = windowLastPred.horseData;
    predTop = windowLastPred.top || [];
    say('現在読み込み中の出馬表を使用します');
  }
  const hasShutuba = horseData && horseData.length >= 3;
  const pred = {
    raceName: race || '(過去レース)', venue: venueOfRace(race) || '',
    top: predTop, budget: 3000, tickets: '',
    horseData: hasShutuba ? horseData : undefined,
    resultOnly: !hasShutuba,
  };
  const r = recordReflection(pred, a1, a2, a3, payout, false, fullOrder);
  const msg = (r.rec.anyHit ? '🎉 的中！（' + r.hitTxt + '）' : (r.rec.resultOnly ? '📝 結果を登録' : '😢 不的中')) +
    '\n収支: ' + (r.profit >= 0 ? '+' : '') + r.profit + '円' +
    (r.weightFeedback ? '\n🧬 AI重み進化: ' + r.weightFeedback : '') +
    (r.rec.resultOnly ? '\n（出馬表なし：成績のみ記録・重みは未更新。育成には出馬表の貼付が必要です）' : '');
  say(msg.replace(/\n/g, ' '));
  alert(msg);
  renderEvolutionPanel();
}
function pnlSummary() {
  const checked = reflections.filter(r => !r.resultOnly);
  const invested = checked.reduce((s,r) => s + (r.invested || 0), 0);
  const payout = checked.reduce((s,r) => s + (r.payout || 0), 0);
  const hits = checked.filter(r => r.anyHit).length;
  const n = checked.length;
  return {
    invested, payout, profit: payout - invested,
    hitRate: pct(n ? hits / n * 100 : 0),
    recovery: pct(invested ? payout / invested * 100 : 0),
    count: n,
  };
}

/* ---------- 外部データ取得・AI学習ステーション ---------- */
const STATION_VENUES = [...JRA_VENUES, ...NAR_VENUES, ...BANEI_VENUES];
function initStationSelects() {
  const vs = document.getElementById('station-venue');
  if (vs && !vs.options.length) {
    vs.innerHTML = '<option value="">（全場対象）</option>' +
      ['🏇 中央競馬','🐎 地方競馬','🛷 特殊競馬'].map(g => {
        const list = g.includes('中央') ? JRA_VENUES : g.includes('地方') ? NAR_VENUES : BANEI_VENUES;
        return '<optgroup label="' + g + '">' + list.map(v => '<option value="' + esc(v) + '">' + esc(v) + '</option>').join('') + '</optgroup>';
      }).join('');
  }
}
function onStationTargetChange() {
  // 対象ジャンルに応じて競馬場セレクトの有効/無効を簡易表示
  const t = document.getElementById('station-target').value;
  const vs = document.getElementById('station-venue');
  if (vs) vs.disabled = (t === 'all');
}
function classifyStationKind(title) {
  if (/結果|着順|払戻|確定|人気|タイム/.test(title)) return 'results';
  if (/予定|枠順|出走|開催|競走|レース/.test(title)) return 'upcoming';
  return 'news';
}
function stationQueries(target, range) {
  const suf = range === 'results' ? ' 結果' : range === 'upcoming' ? ' 開催' : '';
  const base = {
    all:   ['競馬 重賞' + suf, '地方競馬' + suf, 'ばんえい競馬' + suf, 'JRA 競馬' + suf],
    g1:    ['競馬 重賞' + suf, 'G1 競馬' + suf],
    jra:   ['JRA 競馬' + suf, '中央競馬' + suf],
    nar:   ['地方競馬' + suf, 'NAR 競馬' + suf],
    banei: ['ばんえい競馬' + suf, '帯広 競馬' + suf],
  };
  return base[target] || base.all;
}
async function fetchGoogleNewsItems(q) {
  const gUrl = 'https://news.google.com/rss/search?q=' + encodeURIComponent(q) + '&hl=ja&gl=JP&ceid=JP:ja';
  const DEDICATED_PROXY = 'https://sparkling-firefly-4550.mopfyui99201.workers.dev?url=';
  const proxies = [
    {worker: true,  url: DEDICATED_PROXY + encodeURIComponent(gUrl)},
    {worker: false, url: 'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(gUrl)},
    {worker: false, url: 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(gUrl)},
  ];
  for (const px of proxies) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      const res = await fetch(px.url, {signal: ctrl.signal});
      clearTimeout(timer);
      if (!res.ok) continue;
      if (px.worker || px.url.includes('codetabs')) {
        const items = parseRssXmlItems(await res.text());
        if (items.length) return items.slice(0, 10);
      } else {
        const j = await res.json();
        if (j && j.status === 'ok' && Array.isArray(j.items)) {
          return j.items.slice(0, 10).map(it => ({title: it.title || '', link: it.link || '', date: (it.pubDate || '').slice(0, 16)}));
        }
      }
    } catch (e) { /* 次のプロキシへ */ }
  }
  return [];
}
/* 内蔵DB（ビッグレース・場別メインレース・コース傾向）からのフォールバック項目 */
function builtinStationItems(target, venue, range) {
  const items = [];
  const kind = range === 'results' ? 'results' : 'upcoming';
  const want = target === 'all' ? ['g1', 'jra', 'nar', 'banei'] : [target];
  if (want.includes('g1')) {
    BIG_RACES.forEach(r => items.push({
      title: '【内蔵DB】' + r.name + '（' + r.meta + '・年間ビッグレース）',
      link: r.url || '', date: '', kind, builtin: true,
    }));
  }
  const venueList = venue ? [venue] : [...JRA_VENUES, ...NAR_VENUES, ...BANEI_VENUES];
  venueList.forEach(v => {
    const cat = categoryOfVenue(v);
    if (!want.includes(cat)) return;
    const ev = (VENUE_EVENTS[v] || [])[0];
    items.push({
      title: '【内蔵DB】' + v + (ev ? ' ' + ev : '') + '（年間メインレース・開催時期と馬場傾向は要確認）',
      link: 'https://www.jra.go.jp/keiba/', date: '', kind, builtin: true,
    });
    if ((VENUE_EVENTS[v] || []).length > 1) {
      items.push({
        title: '【内蔵DB】' + v + ' ' + VENUE_EVENTS[v][1] + '（サブ重賞・過去傾向データ）',
        link: 'https://www.jra.go.jp/keiba/', date: '', kind, builtin: true,
      });
    }
  });
  return items;
}
async function fetchStationData() {
  const st = document.getElementById('station-status');
  const setSt = m => { if (st) st.textContent = m; };
  const target = document.getElementById('station-target').value;
  const venue = document.getElementById('station-venue').value;
  const range = document.getElementById('station-range').value;
  setSt('取得中…');
  const feedUrl = 'https://rss.netkeiba.com/?pid=rss_netkeiba&site=netkeiba';
  const DEDICATED_PROXY = 'https://sparkling-firefly-4550.mopfyui99201.workers.dev?url=';
  const sources = [
    {type:'worker', url:DEDICATED_PROXY + encodeURIComponent(feedUrl)},
    {type:'json', url:'https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(feedUrl)},
    {type:'xml',  url:'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(feedUrl)},
  ];
  let raw = [];
  for (const s of sources) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      const res = await fetch(s.url, {signal: ctrl.signal});
      clearTimeout(timer);
      if (!res.ok) continue;
      if (s.type === 'json') {
        const j = await res.json();
        if (j && j.status === 'ok' && Array.isArray(j.items)) {
          raw = j.items.slice(0, 40).map(it => ({title: it.title || '', link: it.link || '', date: (it.pubDate || '').slice(0, 16)}));
        }
      } else {
        raw = parseRssXmlItems(await res.text()).slice(0, 40);
      }
      if (raw.length) break;
    } catch (e) { /* 次へ */ }
  }
  // Googleニュース検索RSSでジャンル別に補完取得（地方・ばんえい・結果を確実にカバー）
  for (const q of stationQueries(target, range)) {
    const got = await fetchGoogleNewsItems(q);
    raw.push(...got);
    if (raw.length >= 25) break;
  }
  // 同期データも範囲に応じて候補に追加
  if (latestData) {
    const keys = range === 'results' ? ['results'] : range === 'upcoming' ? ['upcoming'] : ['upcoming','results','news'];
    keys.forEach(k => (latestData[k] || []).forEach(it => {
      if (it.title) raw.push({title: it.title, link: it.url || '', date: (it.date || '').slice(0, 16), synced: true});
    }));
  }
  // フィルタ：対象ジャンル/競馬場/範囲
  const NG = ['ビール','キャンペーン','グッズ','プレゼント','求人','採用','コラボ','入場券','トークショー','テレビ','ラジオ'];
  const wantKinds = range === 'results' ? ['results'] : range === 'upcoming' ? ['upcoming'] : ['upcoming','results'];
  const filterRaw = (list) => {
    const picked = [];
    list.forEach(it => {
      const t = it.title || '';
      if (t.length < 5 || NG.some(w => t.includes(w))) return;
      // 競馬予想ファクターフィルター：ノイズ（販売/芸能/イベント/結果羅列）は除外
      if (window.KEIBA_AI && KEIBA_AI.isNoise && (KEIBA_AI.isNoise(t) || KEIBA_AI.isResultListing(t))) return;
      const kind = it.kind || classifyStationKind(t);
      if (!wantKinds.includes(kind)) return;
      const rv = venueOfRace(t);
      if (venue && rv !== venue && !t.includes(venue)) return;
      if (target !== 'all') {
        if (target === 'g1') { if (!/G1|重賞|ステークス|大賞典|記念|賞|杯/.test(t)) return; }
        else if (target === 'jra' && !(JRA_VENUES.some(v => t.includes(v)) || /JRA|中央/.test(t))) return;
        else if (target === 'nar' && !(NAR_VENUES.some(v => t.includes(v)) || /地方|NAR|南関東|大井|川崎|門別|園田|名古屋|高知|佐賀|金沢|笠松|盛岡|水沢|船橋|浦和|姫路/.test(t))) return;
        else if (target === 'banei' && !/ばんえい|帯広/.test(t)) return;
      }
      picked.push(it);
    });
    // 重複除去（タイトル基準。内蔵DB項目は同一URLを共有するため）
    const seen = new Set();
    return picked.filter(it => {
      const k = it.title;
      if (seen.has(k)) return false;
      seen.add(k); return true;
    }).slice(0, 30);
  };
  let uniq = filterRaw(raw);
  // 外部・同期データが0件なら内蔵DB（ビッグレース/場別メイン/コース傾向）で補完
  if (!uniq.length) {
    uniq = filterRaw(builtinStationItems(target, venue, range));
    if (uniq.length) setSt('外部取得0件のため内蔵データから補完します…');
  }
  if (!uniq.length) { setSt('⚠️ 条件に合うデータが見つかりませんでした'); renderLearningGraph(); return; }
  let added = 0, skipped = 0;
  uniq.forEach(it => {
    const kind = it.kind || classifyStationKind(it.title);
    const cat = target !== 'all' ? target : (categoryOfVenue(venueOfRace(it.title)) || 'jra');
    const ven = venueOfRace(it.title) || (venue || '（指定なし）');
    const factors = (window.KEIBA_AI && KEIBA_AI.extractFactors) ? KEIBA_AI.extractFactors(it.title) : [];
    const factorText = factors.length
      ? '\n【重要ファクター】' + factors.map(f => f.label + '：' + f.summary).join(' ／ ')
      : '';
    const rec = {
      id: Date.now() + Math.floor(Math.random() * 100000), category: cat,
      categoryLabel: LEARN_CATEGORIES[cat] ? LEARN_CATEGORIES[cat].label : cat,
      venue: ven, race: it.title.slice(0, 60),
      text: '【外部取得 ' + (kind === 'results' ? '結果' : '予定') + '】' + it.title + (it.builtin ? '（内蔵DB）' : it.synced ? '（管理画面同期）' : '（外部RSS）') + factorText,
      factors,
      date: new Date().toISOString(), source: 'station',
      url: it.link || '',
    };
    if (!learnings.some(l => l.race === rec.race && l.category === cat)) { learnings.push(rec); added++; }
    else skipped++;
    stationItems.push({id: rec.id, title: it.title, url: it.link, date: it.date, kind, genre: cat, venue: ven});
  });
  saveJSON('keiba_learnings', learnings);
  saveJSON('keiba_station_items', stationItems.slice(-200));
  setSt('✅ ' + added + '件をAIに保存しました（全' + learnings.length + '件）' + (skipped ? '（重複スキップ：' + skipped + '件）' : ''));
  renderLearnList(); populateQuickSelect(); renderLearningGraph();
}

/* ---------- AI学習度グラフ（Canvas描画） ---------- */
function learnStats() {
  const byCat = {g1:0, jra:0, nar:0, banei:0};
  learnings.forEach(l => { if (byCat[l.category] !== undefined) byCat[l.category]++; });
  const resultCount = predictionsHistory.length + reflections.length;
  const score = learnings.length + stationItems.length * 0.5 + predictionsHistory.length * 2 + reflections.length * 3;
  const lv = Math.min(10, 1 + Math.floor(score / 8));
  const prog = pct(((score % 8) / 8) * 100);
  return {byCat, resultCount, score, lv, prog};
}
function setupCanvas(cv) {
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth || 300, h = cv.clientHeight || 100;
  if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
  const ctx = cv.getContext && cv.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return {ctx, w, h};
}
function drawGauge(cv, lv, prog) {
  const c = setupCanvas(cv); if (!c) return; const {ctx, w, h} = c;
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h - 8, r = Math.min(w / 2 - 20, h - 14);
  ctx.lineWidth = 12; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.16)';
  ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, 0); ctx.stroke();
  const frac = Math.min(1, Math.max(0.02, (lv - 1 + prog / 100) / 10));
  const grad = ctx.createLinearGradient(cx - r, cy, cx + r, cy);
  grad.addColorStop(0, '#176b41'); grad.addColorStop(0.55, '#34c77b'); grad.addColorStop(1, '#f3dc9b');
  ctx.strokeStyle = grad;
  ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI, Math.PI + Math.PI * frac); ctx.stroke();
  ctx.fillStyle = '#f3dc9b'; ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('Lv.' + lv, cx, cy - r * 0.45);
  ctx.fillStyle = '#95b39e'; ctx.font = '11px sans-serif';
  ctx.fillText('学習進捗 ' + prog + '%', cx, cy - r * 0.45 + 18);
}
function drawBars(cv, stats) {
  const c = setupCanvas(cv); if (!c) return; const {ctx, w, h} = c;
  ctx.clearRect(0, 0, w, h);
  const fCount = { track: 0, frame: 0, blood: 0, jockey: 0, lap: 0 };
  (learnings || []).forEach(l => (l.factors || []).forEach(f => { if (fCount[f.key] !== undefined) fCount[f.key]++; }));
  const hasFactors = Object.values(fCount).some(v => v > 0);
  const axes = hasFactors ? [
    ['馬場・バイアス', fCount.track], ['枠順・脚質', fCount.frame],
    ['血統・種牡馬', fCount.blood], ['騎手・厩舎', fCount.jockey],
    ['ラップ・展開', fCount.lap],
  ] : [
    ['大型イベント', stats.byCat.g1], ['中央競馬', stats.byCat.jra],
    ['地方競馬', stats.byCat.nar], ['ばんえい', stats.byCat.banei],
    ['結果データ分析', stats.resultCount],
  ];
  const max = Math.max(1, ...axes.map(a => a[1]));
  const bh = 20, gap = 9, x0 = 96, bw = Math.max(40, w - x0 - 34);
  axes.forEach((a, i) => {
    const y = i * (bh + gap) + 4;
    ctx.fillStyle = '#c8d8cc'; ctx.font = '11px sans-serif'; ctx.textAlign = 'right';
    ctx.fillText(a[0], x0 - 8, y + bh - 6);
    ctx.fillStyle = 'rgba(212, 175, 55, 0.1)'; ctx.fillRect(x0, y, bw, bh);
    const fw = a[1] > 0 ? Math.max(6, bw * a[1] / max) : 3;
    const grad = ctx.createLinearGradient(x0, 0, x0 + bw, 0);
    grad.addColorStop(0, '#176b41'); grad.addColorStop(0.65, '#34c77b'); grad.addColorStop(1, '#f3dc9b');
    ctx.fillStyle = grad; ctx.fillRect(x0, y, fw, bh);
    ctx.fillStyle = '#f3dc9b'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(String(a[1]), x0 + fw + 6, y + bh - 6);
  });
}
function drawTrend(cv) {
  const c = setupCanvas(cv); if (!c) return; const {ctx, w, h} = c;
  ctx.clearRect(0, 0, w, h);
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    days.push({key, label: (d.getMonth() + 1) + '/' + d.getDate(), count: 0});
  }
  const all = [
    ...learnings.map(l => ({d: l.date, w: 1})),
    ...predictionsHistory.map(p => ({d: p.date, w: 1})),
    ...reflections.map(r => ({d: r.date, w: 2})),
    ...stationItems.map(s => ({d: s.date || new Date().toISOString(), w: 1})),
  ];
  all.forEach(e => {
    const k = (e.d || '').slice(0, 10);
    const day = days.find(x => x.key === k);
    if (day) day.count += e.w;
  });
  let cum = 0;
  const pts = days.map(d => { cum += d.count; return {x: d.label, y: cum}; });
  const maxY = Math.max(1, cum);
  const pad = 10, pw = w - pad * 2, ph = h - pad * 2 - 14;
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.25)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(pad, h - pad - 14); ctx.lineTo(w - pad, h - pad - 14); ctx.stroke();
  if (pts.length < 2 || maxY === 1 && cum === 0) {
    ctx.fillStyle = '#95b39e'; ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('まだデータがありません', w / 2, h / 2); return;
  }
  const step = pw / (pts.length - 1);
  ctx.beginPath();
  pts.forEach((p, i) => {
    const x = pad + i * step, y = h - pad - 14 - (p.y / maxY) * ph;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#34c77b'; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.lineTo(pad + (pts.length - 1) * step, h - pad - 14); ctx.lineTo(pad, h - pad - 14); ctx.closePath();
  const fillGrad = ctx.createLinearGradient(0, pad, 0, h - pad - 14);
  fillGrad.addColorStop(0, 'rgba(52, 199, 123, 0.28)'); fillGrad.addColorStop(1, 'rgba(212, 175, 55, 0.02)');
  ctx.fillStyle = fillGrad; ctx.fill();
  ctx.fillStyle = '#95b39e'; ctx.font = '9px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(pts[0].x, pad + 10, h - 4);
  ctx.fillText(pts[pts.length - 1].x, w - pad - 10, h - 4);
  ctx.fillStyle = '#f3dc9b'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'right';
  ctx.fillText('累計 ' + cum + '件', w - pad, pad + 8);
}
/* ---------- 成績ダッシュボード ---------- */
function renderStatsPanel() {
  const pnl = pnlSummary();
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('stat-hitrate', pnl.count ? pnl.hitRate + '%' : '-');
  set('stat-recovery', pnl.count ? pnl.recovery + '%' : '-');
  set('stat-profit', pnl.count ? (pnl.profit >= 0 ? '+' : '') + pnl.profit.toLocaleString() + '円' : '-');
  const sp = document.getElementById('stat-profit');
  if (sp) sp.className = 's-num ' + (pnl.profit >= 0 ? 'plus' : 'minus');
  set('stat-count', pnl.count ? pnl.count + '件' : '-');
  renderEvolutionPanel();
  const box = document.getElementById('reflect-list');
  if (!box) return;
  if (!reflections.length) {
    box.innerHTML = '<p style="font-size:11px;color:var(--mut);">まだ答え合わせデータがありません</p>';
    return;
  }
  box.innerHTML = reflections.slice(-10).reverse().map(r => {
    const hitTxt = [r.hits && r.hits.umaren && '馬連', r.hits && r.hits.umatan && '馬単', r.hits && r.hits.sanrenpuku && '3連複', r.hits && r.hits.sanrentan && '3連単'].filter(Boolean).join('・');
    return '<div class="reflect-item">' +
      '<div class="r-head"><span>' + esc(r.race || '-') + '</span>' +
      '<span class="hit-badge ' + (r.anyHit ? 'yes' : 'no') + '">' + (r.anyHit ? '的中 ' + hitTxt : '不的中') + '</span></div>' +
      '<div class="r-meta">実着順 ' + (r.actualTop3 || []).join('→') + '着 ／ 予想 ' + (r.predTop3 || []).join('→') +
      ' ／ ' + (r.profit >= 0 ? '+' : '') + (r.profit || 0).toLocaleString() + '円' +
      (r.venue ? ' ／ ' + esc(r.venue) : '') + ' ／ ' + esc(new Date(r.date).toLocaleDateString('ja-JP')) + '</div>' +
      (r.lesson ? '<div class="r-meta" style="color:var(--gold-l);">💡 ' + esc(r.lesson) + '</div>' : '') +
      '</div>';
  }).join('');
}
function renderLearningGraph() {
  const stats = learnStats();
  const lvEl = document.getElementById('learn-level');
  if (lvEl) lvEl.textContent = '🤖 総合AI学習レベル：Lv.' + stats.lv + '（学習スコア ' + Math.round(stats.score) + '）';
  const pnl = pnlSummary();
  const pnlEl = document.getElementById('pnl-summary');
  if (pnlEl) pnlEl.innerHTML = pnl.count
    ? '💰 収支サマリー：投資 ' + pnl.invested.toLocaleString() + '円 ／ 払戻 ' + pnl.payout.toLocaleString() + '円 ／ ' +
      '<b style="color:' + (pnl.profit >= 0 ? '#30d158' : '#ff453a') + '">' + (pnl.profit >= 0 ? '+' : '') + pnl.profit.toLocaleString() + '円</b>' +
      ' ／ 的中率 ' + pnl.hitRate + '% ／ 回収率 ' + pnl.recovery + '%（答え合わせ ' + pnl.count + '件）'
    : '💰 収支サマリー：まだ答え合わせデータがありません';
  const g = document.getElementById('cv-gauge');
  if (g) drawGauge(g, stats.lv, stats.prog);
  const b = document.getElementById('cv-bars');
  if (b) drawBars(b, stats);
  const t = document.getElementById('cv-trend');
  if (t) drawTrend(t);
}

/* ---------- バックアップ（書き出し／復元） ---------- */
const BACKUP_KEYS = ['keiba_learnings','keiba_predictions','keiba_reflections','keiba_ext_news','keiba_station_items','keiba_venue_data','keiba_venue_toggles','keiba_ai_weights','keiba_weight_log'];
function exportBackup() {
  const data = {};
  BACKUP_KEYS.forEach(k => { data[k] = loadJSON(k, k.includes('venue_toggles') || k === 'keiba_ai_weights' ? {} : []); });
  data._exported_at = new Date().toISOString();
  const json = JSON.stringify(data);
  const area = document.getElementById('backup-area');
  if (area) { area.value = json; area.scrollIntoView({behavior:'smooth'}); }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(json).then(() => alert('📤 ' + BACKUP_KEYS.length + '項目を書き出し、クリップボードにコピーしました')).catch(() => alert('書き出しました（テキスト欄をコピーしてください）'));
  } else { alert('書き出しました（テキスト欄をコピーしてください）'); }
}
function applyBackup(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) { alert('JSON形式が正しくありません'); return; }
  BACKUP_KEYS.forEach(k => {
    if (data[k] === undefined) return;
    const expectObj = k.includes('venue_toggles') || k === 'keiba_ai_weights' || k === 'keiba_venue_data';
    if (expectObj && (typeof data[k] !== 'object' || Array.isArray(data[k]) || data[k] === null)) return;
    if (!expectObj && !Array.isArray(data[k])) return;
    saveJSON(k, data[k]);
  });
  venueData = loadJSON('keiba_venue_data', {});
  venueToggles = loadJSON('keiba_venue_toggles', {});
  predictionsHistory = loadJSON('keiba_predictions', []);
  learnings = loadJSON('keiba_learnings', []);
  reflections = loadJSON('keiba_reflections', []);
  stationItems = loadJSON('keiba_station_items', []);
  extNews = loadJSON('keiba_ext_news', []);
  aiWeights = Object.assign({}, AI_WEIGHT_DEFAULTS, loadJSON('keiba_ai_weights', {}));
  weightLog = loadJSON('keiba_weight_log', []);
  buildVenues(); renderFavorites(); renderHistory(); renderLearnList();
  populateQuickSelect(); renderLearningGraph(); renderEvolutionPanel(); onLearnCategoryChange();
  alert('✅ 復元しました（' + (data._exported_at || '日時不明') + ' のデータ）');
}
function importBackup() {
  const area = document.getElementById('backup-area');
  try { applyBackup(JSON.parse(area ? area.value : '')); }
  catch (e) { alert('JSONの解析に失敗しました: ' + e.message); }
}
function importBackupFile(input) {
  const f = input.files && input.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => { try { applyBackup(JSON.parse(reader.result)); } catch (e) { alert('JSONの解析に失敗しました'); } };
  reader.readAsText(f);
  input.value = '';
}

/* ---------- 自動収集（オートフェッチ）＆自動答え合わせ ---------- */
const AUTOFETCH_INTERVAL = 30 * 60 * 1000; // 30分
const DEDICATED_PROXY_URL = 'https://sparkling-firefly-4550.mopfyui99201.workers.dev?url=';
function setAutoStatus(msg) {
  const el = document.getElementById('autofetch-status');
  if (el) el.textContent = msg;
}
function renderAutoBadge() {
  const st = document.getElementById('autofetch-state');
  if (st) { st.textContent = autoFetchOn ? 'ON' : 'OFF'; st.style.color = autoFetchOn ? '#30d158' : '#8e8e93'; }
  const last = loadJSON('keiba_last_autofetch', 0);
  setAutoStatus(last ? '最終更新: ' + new Date(last).toLocaleTimeString('ja-JP', {hour:'2-digit',minute:'2-digit'}) : '未取得');
}
function toggleAutoFetch() {
  autoFetchOn = !autoFetchOn;
  saveJSON('keiba_autofetch', autoFetchOn);
  renderAutoBadge();
  if (autoFetchOn) autoFetch(true);
}
async function fetchRssItemsViaWorker(url) {
  // 第1候補: 専用Worker → 第2候補: rss2json
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    const res = await fetch(DEDICATED_PROXY_URL + encodeURIComponent(url), {signal: ctrl.signal});
    clearTimeout(timer);
    if (res.ok) {
      const items = parseRssXmlItems(await res.text());
      if (items.length) return items.slice(0, 15);
    }
  } catch (e) { /* フォールバックへ */ }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    const res = await fetch('https://api.rss2json.com/v1/api.json?rss_url=' + encodeURIComponent(url), {signal: ctrl.signal});
    clearTimeout(timer);
    if (res.ok) {
      const j = await res.json();
      if (j && j.status === 'ok' && Array.isArray(j.items)) {
        return j.items.slice(0, 15).map(it => ({title: it.title || '', link: it.link || '', date: (it.pubDate || '').slice(0, 16)}));
      }
    }
  } catch (e) { /* 失敗は許容 */ }
  return [];
}
async function autoFetch(force) {
  if (!autoFetchOn && !force) return;
  const last = loadJSON('keiba_last_autofetch', 0);
  if (!force && Date.now() - last < AUTOFETCH_INTERVAL) { renderAutoBadge(); return; }
  setAutoStatus('🤖 自動収集中…');
  const NG = ['ビール','キャンペーン','グッズ','プレゼント','求人','採用','コラボ','入場券','トークショー','テレビ','ラジオ'];
  let items = [];
  // netkeiba RSS ＋ Googleニュース検索（全ジャンル）
  items.push(...await fetchRssItemsViaWorker('https://rss.netkeiba.com/?pid=rss_netkeiba&site=netkeiba'));
  for (const q of ['競馬 重賞 結果', '地方競馬 結果', 'ばんえい競馬 結果', '競馬 レース 結果']) {
    items.push(...await fetchRssItemsViaWorker('https://news.google.com/rss/search?q=' + encodeURIComponent(q) + '&hl=ja&gl=JP&ceid=JP:ja'));
  }
  const seen = new Set();
  const picked = [];
  let noiseBlocked = 0;
  items.forEach(it => {
    const t = it.title || '';
    if (t.length < 5 || NG.some(w => t.includes(w)) || seen.has(t)) return;
    // 競馬予想ファクターフィルター：ノイズ記事は学習DBへ保存しない
    if (window.KEIBA_AI && KEIBA_AI.isNoise && KEIBA_AI.isNoise(t)) { noiseBlocked++; return; }
    if (window.KEIBA_AI && KEIBA_AI.isResultListing && KEIBA_AI.isResultListing(t)) { noiseBlocked++; return; }
    seen.add(t); picked.push(it);
  });
  // 学習メモリへ自動登録（重複スキップ）
  let added = 0, skipped = 0;
  picked.slice(0, 20).forEach(it => {
    const kind = classifyStationKind(it.title);
    const cat = categoryOfVenue(venueOfRace(it.title)) || 'jra';
    const ven = venueOfRace(it.title) || '（指定なし）';
    const title = it.title.slice(0, 60);
    if (learnings.some(l => l.race === title && l.category === cat)) { skipped++; return; }
    // 5大ファクターを抽出して構造化保存（ノイズは上で遮断済み）
    const factors = (window.KEIBA_AI && KEIBA_AI.extractFactors) ? KEIBA_AI.extractFactors(it.title) : [];
    const factorText = factors.length
      ? '\n【重要ファクター】' + factors.map(f => f.label + '：' + f.summary).join(' ／ ')
      : '';
    learnings.push({
      id: Date.now() + Math.floor(Math.random() * 100000), category: cat,
      categoryLabel: LEARN_CATEGORIES[cat] ? LEARN_CATEGORIES[cat].label : cat,
      venue: ven, race: title,
      text: '【自動収集 ' + (kind === 'results' ? '結果' : 'ニュース') + '】' + it.title + factorText,
      factors,
      date: new Date().toISOString(), source: 'autofetch',
      url: it.link || '',
    });
    stationItems.push({id: Date.now(), title: it.title, url: it.link, date: it.date, kind, genre: cat, venue: ven});
    added++;
  });
  saveJSON('keiba_learnings', learnings);
  saveJSON('keiba_station_items', stationItems.slice(-200));
  saveJSON('keiba_last_autofetch', Date.now());
  renderAutoBadge();
  setAutoStatus((added || skipped ? '✅ +' + added + '件学習（重複' + skipped + '件）' : '✅ 収集完了（新規なし）') + (noiseBlocked ? '／🚫ノイズ除外' + noiseBlocked + '件' : ''));
  renderLearnList(); populateQuickSelect(); renderLearningGraph();
  autoCheckPending();
}
/* 未確定の保留予想を同期結果データと自動照合 */
function autoCheckPending() {
  if (!pendingPreds.length || !latestData || !latestData.results) return;
  const now = Date.now();
  let resolved = 0;
  const remain = [];
  pendingPreds.forEach(pp => {
    // 7日以上前の予想は対象外
    if (now - new Date(pp.date || 0).getTime() > 7 * 86400000) { remain.push(pp); return; }
    const words = (pp.raceName || '').split(/\s+/).filter(w => w.length >= 2);
    const hit = (latestData.results || []).find(it => {
      const t = it.title || '';
      return it.detail && it.detail.entries && it.detail.entries.length >= 3 &&
        words.some(w => t.includes(w));
    });
    if (!hit) { remain.push(pp); return; }
    const e = hit.detail.entries;
    const byRank = r => (e.find(x => x.rank === r) || {}).umaban;
    const a1 = byRank(1), a2 = byRank(2), a3 = byRank(3);
    if (!(a1 > 0 && a2 > 0 && a3 > 0)) { remain.push(pp); return; }
    recordReflection({raceName: pp.raceName, venue: pp.venue, top: pp.top, budget: pp.budget, tickets: pp.tickets, horseData: pp.horseData}, a1, a2, a3, 0, true);
    resolved++;
  });
  pendingPreds = remain;
  saveJSON('keiba_pending_preds', pendingPreds);
  if (resolved) setAutoStatus('🏁 自動答え合わせ ' + resolved + '件完了');
}

/* ---------- カウンター ---------- */
const COUNT_BASE = 'https://countapi.mileshilliard.com/api/v1';
const COUNT_KEY_TOTAL = 'keiba_elizabeth_viewer_total';
function todayKey() {
  const d = new Date();
  return 'keiba_elizabeth_viewer_' + d.getFullYear() + String(d.getMonth()+1).padStart(2,'0') + String(d.getDate()).padStart(2,'0');
}
function countReq(path, key) {
  return fetch(COUNT_BASE + '/' + path + '/' + key, {mode: 'cors'}).then(r => r.json()).catch(() => null);
}
function initCounter() {
  const el = document.getElementById('view-count');
  if (!el) return;
  Promise.all([countReq('hit', COUNT_KEY_TOTAL), countReq('hit', todayKey())]).then(() =>
    Promise.all([countReq('get', COUNT_KEY_TOTAL), countReq('get', todayKey())])
  ).then(([t, d]) => {
    const total = t && t.value ? parseInt(t.value, 10) : 0;
    const today = d && d.value ? parseInt(d.value, 10) : 0;
    if (total > 0) el.textContent = '👀 閲覧数：累計 ' + total + '回（本日 ' + today + '回）';
  }).catch(() => {});
}

/* ---------- イベント委譲 ---------- */
document.addEventListener('click', function(e) {
  const nameEl = e.target.closest('.venue-name');
  if (nameEl) { toggleVenueDetail(nameEl.dataset.v); return; }
  const favEl = e.target.closest('.fav-star');
  if (favEl) { venueAction(favEl.dataset.v, 'fav'); return; }
  const togEl = e.target.closest('.toggle');
  if (togEl) { venueAction(togEl.dataset.v, 'toggle'); return; }
  const btnEl = e.target.closest('.memo-inputs button');
  if (btnEl) { venueAction(btnEl.dataset.v, btnEl.classList.contains('del') ? 'del' : 'save'); return; }
});

/* ---------- 初期化 ---------- */
venueData = loadJSON('keiba_venue_data', {});
venueToggles = loadJSON('keiba_venue_toggles', {});
predictionsHistory = loadJSON('keiba_predictions', []);
learnings = loadJSON('keiba_learnings', []);
reflections = loadJSON('keiba_reflections', []);
stationItems = loadJSON('keiba_station_items', []);
pendingPreds = loadJSON('keiba_pending_preds', []);
autoFetchOn = loadJSON('keiba_autofetch', true);

renderG1();
buildVenues();
renderFavorites();
renderHistory();
renderLearnList();
renderManualEditor();
syncBetTypePills();
onLearnCategoryChange();
initStationSelects();
onStationTargetChange();
populateRaceSelect();
initVenueRaceSelects();
initCounter();
loadLatest();
renderLearningGraph();
renderAutoBadge();
autoFetch(false);
