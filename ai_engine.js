/* ai_engine.js - 競馬AI予想エンジン「Elizabeth Core」
 * 1) ノイズフィルタ＋5大予想ファクター抽出（学習DBの品質管理）
 * 2) JRA全10場・NAR主要場・ばんえいのコース/枠順/脚質バイアス定数
 * 3) 出走馬スコアリング（総合予想指数0-100）・印・買い目自動生成
 * ブラウザ(window.KEIBA_AI)とNode(module.exports)の両対応。
 */
(function (global) {
'use strict';

/* ================= 1. ノイズフィルタ＆ファクター抽出 ================= */

// 競馬予想と無関係な広報・芸能・販売系キーワード
const NOISE_WORDS = [
  'ビール', 'キャンペーン', 'グッズ', 'プレゼント', '求人', '採用', 'コラボ',
  '入場券', '指定席', 'レーシングプログラム', 'トークショー', 'テレビ', 'ラジオ',
  '芸能', 'ゴシップ', '熱愛', '結婚', '離婚', '出演', 'ドラマ', '映画', 'CM',
  'ＣＭ', 'タイアップ', 'イベント開催', 'ファン感謝', 'ファンクラブ', 'くじ',
  '宝くじ', '販売開始', '発売のお知らせ', 'グッズ販売', 'オークション',
  'チケット販売', '前売り', '当日券', 'システムメンテナンス', '営業時間',
  '株価', '決算', '売上', '利益', '人事', '異動', '訃報', '逮捕', '不祥事',
];

// 競馬予想に強く関連するシグナル（NG語があってもこれがあれば採用）
const STRONG_WORDS = [
  '競馬', 'レース', '競走', '重賞', 'G1', 'G2', 'G3', 'Jpn', 'ステークス',
  'JRA', 'NAR', '中央競馬', '地方競馬', 'ばんえい', '大賞典', '記念', '賞',
  '杯', '出走', '枠順', '調教', '馬体', '騎手', '乗り替わり', '払戻', 'オッズ',
  '馬場状態', '馬場傾向', '馬場が', '馬場は', '取消', '除外', '予想', '血統',
  '種牡馬', '脚質', '上がり', 'ラップ', 'トラックバイアス', '厩舎', '東京', '中山', '京都',
  '阪神', '中京', '新潟', '福島', '小倉', '函館', '札幌', '大井', '川崎',
  '船橋', '浦和', '門別', '園田', '姫路', '高知', '佐賀', '名古屋', '金沢',
  '笠松', '帯広',
];

// 5大予想ファクター定義（キーワード → 構造化タグ）
const FACTORS = {
  track: {
    label: 'トラックバイアス・馬場傾向',
    // 「馬場」単体は「競馬場」と衝突するため複合語のみ（競馬場を誤検出しない）
    keys: ['馬場状態', '馬場傾向', '馬場が', '馬場は', '馬場差', '馬場適性',
           '良馬場', '重馬場', '不良馬場', '稍重馬場', 'バイアス', '内伸び',
           '外差し', '内差し', '外伸び', '高速馬場', '道悪', '時計', 'タイム差',
           'コース適性', '稍重', '不良'],
  },
  frame: {
    label: '枠順・脚質有利不利',
    keys: ['枠順', '枠', '内枠', '外枠', '脚質', '逃げ', '先行', '差し', '追込',
           '追い込み', '番手', '勝率', '先行力', '差し馬', '追い込み馬'],
  },
  blood: {
    label: '血統・種牡馬適性',
    keys: ['血統', '種牡馬', '父系', '母系', '繁殖', '配合', 'サンデー', 'ノーザン',
           'ディープ', 'キタサン', 'ロードカナロア', 'キングカメハメハ', '父', '母',
           '産駒', 'ステイヤー', 'スプリンター', 'マイラー'],
  },
  jockey: {
    label: '騎手・厩舎データ',
    keys: ['騎手', '厩舎', '調教師', '乗り替わり', '手綱', '勝負仕上げ', '仕上げ',
           '調教', '併せ', '追い切り', '馬体重', '増減', '斤量'],
  },
  lap: {
    label: 'ラップ・展開傾向',
    keys: ['ラップ', '上がり', '3F', 'ペース', 'スロー', 'ハイペース', '瞬発力',
           '消耗戦', '展開', '流れ', '位置取り', 'ロングスパート', '差し届く'],
  },
};
const FACTOR_ORDER = ['track', 'frame', 'blood', 'jockey', 'lap'];

// 「競馬」「レース」等の汎用語だけではノイズを救済しない（販売/芸能記事の偽装防止）
const GENERIC_STRONG = new Set(['競馬', 'レース', '競走', '開催', '予想', '結果', 'ニュース']);
const SPECIFIC_STRONG = STRONG_WORDS.filter(w => !GENERIC_STRONG.has(w));

function hitAny(t, words) { return words.some(w => t.indexOf(w) !== -1); }

/** タイトル/本文がノイズか判定 */
function isNoise(text) {
  const t = String(text || '');
  if (t.length < 4) return true;
  const ng = hitAny(t, NOISE_WORDS);
  // NG語一致時は「具体的な競馬予想シグナル」がある場合のみ採用
  const strong = hitAny(t, SPECIFIC_STRONG) || extractFactors(t).length > 0;
  if (ng && !strong) return true;
  return false;
}

/** 「N着 馬名」行が3行以上あり傾向語が皆無 → 傾向分析なし結果羅列ノイズ */
function isResultListing(text) {
  const t = String(text || '');
  const lines = t.split('\n').map(l => l.trim()).filter(Boolean);
  // 行頭または行中の「N着」表記を着順行としてカウント（レース名prefix混在でも検出）
  const isRankLine = l => /(^|\s)\d{1,2}\s*着/.test(l) || /^\d{1,2}\s+[^\d\s]/.test(l);
  const rankLines = lines.filter(isRankLine);
  if (rankLines.length >= 3 && rankLines.length >= lines.length - 1) {
    return !FACTOR_ORDER.some(k => hitAny(t, FACTORS[k].keys));
  }
  return false;
}

/** テキストから5大ファクターを抽出し構造化配列で返す */
function extractFactors(text) {
  const t = String(text || '');
  if (!t) return [];
  const out = [];
  FACTOR_ORDER.forEach(k => {
    const f = FACTORS[k];
    const hits = f.keys.filter(w => t.indexOf(w) !== -1);
    if (!hits.length) return;
    // 該当キーワード周辺の文を要約として抽出
    const sents = t.split(/[。\n]/).map(s => s.trim()).filter(s =>
      s && hits.some(w => s.indexOf(w) !== -1));
    out.push({
      key: k, label: f.label,
      tags: hits.slice(0, 8),
      summary: (sents[0] || hits.join('・')).slice(0, 120),
    });
  });
  return out;
}

/** 学習登録可否の総合判定 {ok, reason, factors} */
function filterLearning(text) {
  const t = String(text || '');
  const factors = extractFactors(t);
  if (isNoise(t)) return {ok: false, reason: 'ノイズ（販売/芸能/イベント等）を検出', factors};
  if (isResultListing(t)) return {ok: false, reason: '傾向分析のない結果羅列を検出', factors};
  return {ok: true, reason: factors.length ? '重要ファクター' + factors.length + '件抽出' : '関連情報', factors};
}

/* ================= 2. 出馬表パーサー（拡張） ================= */

const STYLE_WORDS = ['逃げ', '先行', '差し', '追込', '追い込み', '番手', '自在', '追い上げ'];
const SIRE_WORDS = [
  'キタサンブラック', 'ディープインパクト', 'ルーラーシップ', 'ハーツクライ',
  'ドゥラメンテ', 'サトノダイヤモンド', 'キズナ', 'ダイワメジャー', 'エピファネイア',
  'エスポワールシチー', 'クロフネ', 'ロードカナロア', 'キングカメハメハ',
  'ロージズインメイ', 'サウスヴィグラス', 'ゴールドアリュール', 'サクラバクシンオー',
];
const JOCKEY_WORDS = [
  'ルメール', '川田', '武豊', '戸崎', '森泰斗', '横山武史', '横山和生', '津村',
  '石橋', '岩田望来', '松若', '服部', '大野', '池添', '岩田康誠', '中井',
  '今野', '笹川', '矢野', '山田', '吉村', '藤岡', '丹内', '鮫島', '丸山',
  '小林美', '本田', '原', '田辺', '松山', '坂井', '和田', '柴田',
];

/** 1行分の出走馬データを解析。馬番・馬名・オッズ＋枠/脚質/上がり3F/騎手/血統を抽出 */
function parseHorseLine(line) {
  line = String(line || '').trim();
  if (!line) return null;
  // タイム・上がり3F・日付等の数値を除いた「馬番/馬名/オッズ」解析用テキスト
  const work = line
    .replace(/\d{1,2}:\d{2}\.\d/g, ' ')      // タイム 1:35.0
    .replace(/上がり[：:\s]*\d{1,2}\.\d/g, ' ') // 上がり3F
    .replace(/\d{4}年\d{1,2}月\d{1,2}日/g, ' ');
  const nums = work.match(/\d+(?:\.\d+)?/g);
  if (!nums || nums.length < 2) return null;
  const umaban = parseInt(nums[0], 10);
  if (!(umaban >= 1 && umaban <= 18)) return null;
  const odds = parseFloat(nums[nums.length - 1]);
  if (!(odds > 0)) return null;
  const h = {
    umaban, odds,
    name: work.replace(/^\d+\s*/, '').replace(/[\d.,]+\s*$/, '').replace(/[（(][^）)]*[）)]/g, '').trim() || ('馬番' + umaban),
    waku: umaban, style: '', last3f: 0, jockey: '', sire: '',
  };
  // 枠番
  const wm = line.match(/(\d{1,2})\s*枠/);
  if (wm) h.waku = parseInt(wm[1], 10);
  // 脚質
  const st = STYLE_WORDS.find(w => line.indexOf(w) !== -1);
  if (st) h.style = st === '追い込み' ? '追込' : st;
  // 上がり3F（「上がり34.5」または末尾の30.x〜45.x）
  const l3 = line.match(/上がり[：:\s]*(\d{1,2}\.\d)/) || line.match(/(3[0-9]\.\d|4[0-5]\.\d)(?!\d)/g);
  if (l3) {
    const v = parseFloat(Array.isArray(l3) ? l3[l3.length - 1] : l3[1]);
    if (v >= 28 && v <= 50) h.last3f = v;
  }
  // 騎手（括弧内 or 騎手名キーワード）
  const jm = line.match(/[（(]([^）)]{2,12})[）)]/);
  if (jm) h.jockey = jm[1];
  const jw = JOCKEY_WORDS.find(w => line.indexOf(w) !== -1);
  if (jw && h.jockey.indexOf(jw) === -1) h.jockey = (h.jockey ? h.jockey + ' ' : '') + jw;
  // 血統（種牡馬キーワード）
  const sw = SIRE_WORDS.find(w => line.indexOf(w) !== -1);
  if (sw) h.sire = sw;
  return h;
}

/** 出馬表テキスト全体を解析（app.js.parseHorses互換＋拡張フィールド） */
function parseHorses(raw) {
  const horses = [];
  String(raw || '').split('\n').forEach(line => {
    const h = parseHorseLine(line);
    if (h && !horses.some(x => x.umaban === h.umaban)) horses.push(h);
  });
  return horses;
}

/* ================= 3. コース/枠順/脚質バイアス定数 ================= */

// 距離帯: s=短(〜1400) m=マイル(1600-1700) l=中長(1800-)
// 値はスコア加点（概ね -5〜+5）。枠は {in:内枠有利, out:外枠有利}、paceは脚質別。
function V(turfArr, dirtArr, pace) {
  // turfArr/dirtArr = [s_in,s_out, m_in,m_out, l_in,l_out]
  const mk = a => ({s: {in: a[0], out: a[1]}, m: {in: a[2], out: a[3]}, l: {in: a[4], out: a[5]}});
  return {turf: mk(turfArr), dirt: mk(dirtArr), pace: pace};
}
// pace表の型: {s:{逃げ,先行,差し,追込}, m:{...}, l:{...}}
const P = (sE, sS, sD, sT, mE, mS, mD, mT, lE, lS, lD, lT) => ({
  s: {逃げ: sE, 先行: sS, 差し: sD, 追込: sT},
  m: {逃げ: mE, 先行: mS, 差し: mD, 追込: mT},
  l: {逃げ: lE, 先行: lS, 差し: lD, 追込: lT},
});

const VENUE_BIAS = {
  // ---- JRA ----
  '東京': V([4,-2, 3,-3, 2,-2], [4,-2, 3,-3, 2,-2],
    P(1,1,0,-1, -2,0,2,1, -2,-1,1,2)),
  '中山': V([-3,3, -2,3, -2,4], [3,-2, 3,-3, 2,-2],
    P(0,1,1,0, -1,0,2,1, -2,0,2,2)),
  '京都': V([-1,2, 0,3, -3,5], [2,-2, 3,-3, 2,-2],
    P(-1,0,2,1, -2,-1,2,2, -3,-1,2,3)),
  '阪神': V([3,-1, 2,-1, 1,0], [3,-2, 3,-3, 2,-2],
    P(2,2,0,-1, 1,1,1,0, 0,1,1,1)),
  '中京': V([-1,2, -2,3, -2,3], [2,-2, 3,-3, 2,-2],
    P(0,1,1,0, -1,0,2,1, -2,0,2,2)),
  '新潟': V([0,1, 0,1, 0,1], [3,-2, 3,-3, 2,-2],
    P(-2,0,2,2, -2,-1,2,3, -2,-1,2,3)),
  '福島': V([-2,3, -2,3, -3,4], [3,-2, 3,-3, 2,-2],
    P(-1,0,1,1, -2,-1,2,2, -2,-1,2,2)),
  '小倉': V([4,-2, 3,-2, 2,-1], [3,-2, 3,-3, 2,-2],
    P(2,2,0,-1, 1,1,1,0, 1,1,1,0)),
  '函館': V([4,-2, 3,-2, 2,-1], [3,-2, 3,-3, 2,-2],
    P(2,2,0,-1, 1,1,1,0, 1,1,1,0)),
  '札幌': V([3,-1, 2,-1, 1,0], [3,-2, 3,-3, 2,-2],
    P(2,1,0,-1, 0,1,1,1, -1,0,1,2)), // 稍重以上は差し有利（下で条件補正）
  // ---- NAR（ほぼダート・先行力バイアス） ----
  '大井':   V([0,0, 0,0, 0,0], [0,0, 0,0, 0,0], P(3,2,-1,-2, 3,2,-1,-2, 3,2,-1,-2)),
  '川崎':   V([0,0, 0,0, 0,0], [1,-1, 1,-1, 1,-1], P(2,2,0,-1, 2,2,0,-1, 2,2,0,-1)),
  '船橋':   V([0,0, 0,0, 0,0], [1,-1, 1,-1, 1,-1], P(2,2,0,-1, 2,2,0,-1, 2,2,0,-1)),
  '浦和':   V([0,0, 0,0, 0,0], [1,-1, 1,-1, 1,-1], P(2,2,0,-1, 2,2,0,-1, 2,2,0,-1)),
  '門別':   V([0,0, 0,0, 0,0], [1,-1, 1,-1, 1,-1], P(2,2,0,-1, 2,2,0,-1, 2,2,0,-1)),
  '盛岡':   V([0,0, 0,0, 0,0], [1,-1, 1,-1, 1,-1], P(2,2,0,-1, 2,2,0,-1, 2,2,0,-1)),
  '水沢':   V([0,0, 0,0, 0,0], [1,-1, 1,-1, 1,-1], P(2,2,0,-1, 2,2,0,-1, 2,2,0,-1)),
  '金沢':   V([0,0, 0,0, 0,0], [1,-1, 1,-1, 1,-1], P(2,2,0,-1, 2,2,0,-1, 2,2,0,-1)),
  '笠松':   V([0,0, 0,0, 0,0], [1,-1, 1,-1, 1,-1], P(2,2,0,-1, 2,2,0,-1, 2,2,0,-1)),
  '名古屋': V([0,0, 0,0, 0,0], [1,-1, 1,-1, 1,-1], P(2,2,0,-1, 2,2,0,-1, 2,2,0,-1)),
  '園田':   V([0,0, 0,0, 0,0], [0,0, 0,0, 0,0], P(2,1,0,-1, 2,1,0,-1, 1,1,0,-1)),
  '姫路':   V([0,0, 0,0, 0,0], [1,-1, 1,-1, 1,-1], P(2,2,0,-1, 2,2,0,-1, 2,2,0,-1)),
  '高知':   V([0,0, 0,0, 0,0], [0,0, 0,0, 0,0], P(2,1,0,-1, 2,1,0,-1, 1,1,0,-1)),
  '佐賀':   V([0,0, 0,0, 0,0], [1,-1, 1,-1, 1,-1], P(2,2,0,-1, 2,2,0,-1, 2,2,0,-1)),
  // ---- ばんえい ----
  '帯広(ばんえい)': {banei: true, pace: P(2,2,-1,-2, 2,2,-1,-2, 2,2,-1,-2),
    turf: {s:{in:0,out:0},m:{in:0,out:0},l:{in:0,out:0}},
    dirt: {s:{in:0,out:0},m:{in:0,out:0},l:{in:0,out:0}}},
};

// 場が不明な場合の汎用バイアス（中央芝ダート混在の中庸値）
const DEFAULT_BIAS = {
  turf: {s:{in:1,out:0}, m:{in:0,out:0}, l:{in:-1,out:1}},
  dirt: {s:{in:2,out:-1}, m:{in:1,out:-1}, l:{in:0,out:0}},
  pace: P(1,1,0,-1, 1,1,0,-1, 0,0,1,1),
};

// 血統適性（場・条件別の好走種牡馬）
const SIRE_TABLE = {
  turf_mile: ['キタサンブラック', 'ディープインパクト', 'ルーラーシップ', 'ダイワメジャー', 'キズナ'],
  turf_long: ['キタサンブラック', 'ディープインパクト', 'ハーツクライ', 'ドゥラメンテ', 'サトノダイヤモンド'],
  turf_short: ['キズナ', 'ダイワメジャー', 'エピファネイア', 'ロードカナロア'],
  dirt: ['エスポワールシチー', 'クロフネ', 'ロードカナロア', 'キングカメハメハ', 'ゴールドアリュール'],
  banei: ['ベストペア', 'マツカゼ'],
};

function distBand(m) {
  if (!m) return 'm';
  if (m <= 1400) return 's';
  if (m <= 1700) return 'm';
  return 'l';
}
function bandLabel(b) { return b === 's' ? '短距離' : b === 'm' ? 'マイル' : '中長距離'; }

/** 競馬場名をレース名から推定 */
function venueOf(raceName) {
  const rn = String(raceName || '');
  if (/帯広|ばんえい/.test(rn)) return '帯広(ばんえい)';
  const all = ['東京','中山','京都','阪神','中京','新潟','福島','小倉','函館','札幌',
    '大井','川崎','船橋','浦和','門別','盛岡','水沢','金沢','笠松','名古屋','園田','姫路','高知','佐賀'];
  return all.find(v => rn.indexOf(v) !== -1) || '';
}

/** レース名から距離(m)を検出 */
function distOf(raceName) {
  const m = String(raceName || '').match(/(\d{3,4})\s*m/i);
  return m ? parseInt(m[1], 10) : 0;
}

/**
 * 予想コンテキスト構築
 * opts: {raceName, venue, distBand, distM, surface('turf'|'dirt'|'banei'|''), trackCond('良'|'稍重'|'重'|'不良')}
 */
function buildContext(opts) {
  opts = opts || {};
  const raceName = opts.raceName || '';
  const venue = opts.venue || venueOf(raceName);
  const distM = opts.distM || distOf(raceName) || 0;
  const band = opts.distBand || (distM ? distBand(distM) : 'm');
  let surface = opts.surface || '';
  if (!surface) {
    if (venue === '帯広(ばんえい)' || /ばんえい|帯広/.test(raceName)) surface = 'banei';
    else if (/ダート/.test(raceName)) surface = 'dirt';
    else if (/芝/.test(raceName)) surface = 'turf';
    else if (['大井','川崎','船橋','浦和','門別','盛岡','水沢','金沢','笠松','名古屋','園田','姫路','高知','佐賀'].includes(venue)) surface = 'dirt';
    else surface = 'turf'; // JRA既定
  }
  const trackCond = opts.trackCond || '良';
  const bias = VENUE_BIAS[venue] || (venue ? DEFAULT_BIAS : DEFAULT_BIAS);
  return {raceName, venue, distM, band, surface, trackCond, bias,
    isBanei: surface === 'banei'};
}

/* ================= 4. スコアリング ================= */

/**
 * 出走馬をスコアリング
 * horses: parseHorsesの結果, ctx: buildContextの結果
 * opts: {boost:{馬番:加点}, include:Set, exclude:Set, topicBoost:{馬番:加点}}
 * 戻り値: スコア降順の配列（score 0-100, breakdown付き, mark付き）
 */
function scoreHorses(horses, ctx, opts) {
  opts = opts || {};
  const boost = opts.boost || {};
  const topicBoost = opts.topicBoost || {};
  const include = opts.include || new Set();
  const n = horses.length || 1;

  // --- ペース予想: 先行勢の数から流れを推定 ---
  const frontish = h => !h.style || ['逃げ','先行','番手','自在'].includes(h.style);
  const frontRatio = horses.filter(frontish).length / n;
  const paceBias = frontRatio <= 0.25 ? 'slow' : frontRatio >= 0.5 ? 'high' : 'mid';

  // オッズ → 市場支持度（0-1に正規化）
  const imps = horses.map(h => 1 / Math.max(h.odds || 10, 1.01));
  const maxImp = Math.max.apply(null, imps);

  // 上がり3Fの相対評価
  const with3f = horses.filter(h => h.last3f > 0);
  const min3f = with3f.length ? Math.min.apply(null, with3f.map(h => h.last3f)) : 0;
  const max3f = with3f.length ? Math.max.apply(null, with3f.map(h => h.last3f)) : 0;

  const biasSurf = ctx.isBanei ? 'dirt' : ctx.surface; // ばんえいはダート系テーブル
  const frameTbl = (ctx.bias[biasSurf] || DEFAULT_BIAS[biasSurf] || DEFAULT_BIAS.dirt)[ctx.band] || {in:0,out:0};
  const paceTbl = (ctx.bias.pace && ctx.bias.pace[ctx.band]) || DEFAULT_BIAS.pace[ctx.band];

  const ranked = horses.map(h => {
    const bd = {};
    // 1) 市場支持度 30点
    const market = 30 * ((1 / Math.max(h.odds || 10, 1.01)) / maxImp);
    bd.market = Math.round(market * 10) / 10;
    // 2) コース/枠/脚質バイアス 最大30点（中央±5→±30、NARは±15程度に抑制）
    const waku = h.waku || h.umaban;
    // 枠番を内(-1)〜外(+1)に正規化（18頭想定）
    const framePos = Math.max(-1, Math.min(1, (waku - 9.5) / 9.5));
    let framePts = frameTbl.in * (framePos < 0 ? -framePos : 0) + frameTbl.out * (framePos > 0 ? framePos : 0);
    // ばんえい・NARは枠影響小
    if (ctx.isBanei || ['大井','川崎','船橋','浦和','門別'].includes(ctx.venue)) framePts *= 0.3;
    // 脚質バイアス
    let stylePts = 0;
    if (h.style && paceTbl[h.style] !== undefined) {
      stylePts = paceTbl[h.style];
      // ペース推定との整合: スローなら先行勢、ハイペースなら差し・追込に補正
      if (paceBias === 'slow' && frontish(h)) stylePts += 1.5;
      if (paceBias === 'high' && !frontish(h)) stylePts += 1.5;
    } else {
      stylePts = paceBias === 'slow' ? 0.5 : paceBias === 'high' ? -0.5 : 0;
    }
    // 馬場状態補正: 重/不良は差し・追込、稍重以上の札幌は差し有利
    let condPts = 0;
    if (ctx.trackCond === '重' || ctx.trackCond === '不良') {
      if (h.style === '差し' || h.style === '追込') condPts += 1.5;
      if (h.style === '逃げ') condPts -= 1.5;
    }
    if (ctx.venue === '札幌' && (ctx.trackCond === '稍重' || ctx.trackCond === '重' || ctx.trackCond === '不良')) {
      if (h.style === '差し' || h.style === '追込') condPts += 1;
    }
    // バイアス点を30点満点に正規化（おおよそ±6を±30に）
    const biasRaw = (framePts + stylePts + condPts);
    const bias = Math.max(-15, Math.min(15, biasRaw * 2.2));
    bd.bias = Math.round(bias * 10) / 10;
    // 3) 上がり3F指数 最大15点
    let f3 = 0;
    if (h.last3f > 0) {
      f3 = max3f > min3f
        ? 15 * (1 - (h.last3f - min3f) / (max3f - min3f))
        : 15 * Math.max(0, Math.min(1, (46 - h.last3f) / 12));
      // NARダートは上がりの重みを半減
      if (ctx.surface === 'dirt' && !ctx.isBanei) f3 *= 0.6;
    }
    bd.last3f = Math.round(f3 * 10) / 10;
    // 4) 騎手ボーナス 最大5点
    let jk = 0;
    if (h.jockey && hitAny(h.jockey, JOCKEY_WORDS)) jk = 3;
    else if (h.jockey) jk = 1;
    bd.jockey = jk;
    // 5) 血統適性 最大8点
    let blood = 0;
    if (h.sire) {
      const keys = ctx.isBanei ? ['banei']
        : ctx.surface === 'dirt' ? ['dirt']
        : [ctx.band === 's' ? 'turf_short' : ctx.band === 'm' ? 'turf_mile' : 'turf_long'];
      if (keys.some(k => SIRE_TABLE[k] && SIRE_TABLE[k].indexOf(h.sire) !== -1)) blood = 8;
      else if (SIRE_WORDS.indexOf(h.sire) !== -1) blood = 2;
    }
    bd.blood = blood;
    // 6) 学習ブースト（最大15点）＋ファクタートピックブースト（最大10点）
    const lb = Math.min(boost[h.umaban] || 0, 5) * 3;
    const tb = Math.min(topicBoost[h.umaban] || 0, 4) * 2.5;
    bd.learn = Math.round((lb + tb) * 10) / 10;
    // 生スコア合計（市場30 + バイアス±15 + 上がり15 + 騎手5 + 血統8 + 学習25）
    h._raw = market + Math.max(-15, Math.min(15, bias)) + f3 + jk + blood + lb + tb +
      (include.has(h.umaban) ? 5 : 0) + (h.odds >= 15 ? 2 : 0);
    h._bd = bd;
    h._pace = paceBias;
    return h;
  });

  // 0-100に正規化
  const rawMax = Math.max.apply(null, ranked.map(h => h._raw));
  ranked.forEach(h => {
    h.score = Math.max(5, Math.min(100, Math.round(h._raw / Math.max(rawMax, 1) * 100)));
    delete h._bd; delete h._raw;
  });
  ranked.sort((a, b) => b.score - a.score || a.odds - b.odds);
  // 印付け
  const markOf = idx => idx === 0 ? '◎' : idx === 1 ? '○' : idx === 2 ? '▲' : idx <= 4 ? '△' : '';
  ranked.forEach((h, i) => { h.mark = markOf(i); });
  // ☆特注穴馬: 6位以下でオッズ8倍以上のうち指数最高、または穴狙いモード時は上位穴馬
  const mode = opts.mode || 'honmei';
  let ana = null;
  const candidates = ranked.filter(h => !h.mark && h.odds >= 8);
  if (candidates.length) ana = candidates[0];
  if (mode === 'ana' && !ana) {
    const mid = ranked.filter(h => h.odds >= 5 && h.odds < 30).sort((a, b) => b.score - a.score);
    if (mid.length) ana = mid[0];
  }
  if (ana) ana.mark = '☆';
  return {ranked, pace: paceBias, ana};
}

/* ================= 5. 買い目生成 ================= */

/**
 * 買い目自動生成
 * ranked: scoreHorsesのranked, mode: 'honmei'|'hybrid'|'ana'
 * 戻り値 {marks, tansho, umaren, wide, umatan, sanrenpuku, sanrentan, detail}
 */
function buildTickets(ranked, mode) {
  mode = mode || 'honmei';
  const byMark = m => ranked.find(h => h.mark === m);
  const hon = byMark('◎'), ren = byMark('○'), tan = byMark('▲');
  const take = m => ranked.filter(h => h.mark === m).map(h => h.umaban);
  const marks = ranked.filter(h => h.mark).map(h => h.mark + h.umaban + '番').join(' ');
  const ana = byMark('☆');
  const d = take('△');
  const core = [hon, ren, tan].filter(Boolean).map(h => h.umaban);
  const widePool = ranked.slice(0, mode === 'ana' ? 7 : 5).map(h => h.umaban);

  const tansho = hon ? [hon.umaban] : [];
  const umaren = [];
  if (hon && ren) umaren.push([hon.umaban, ren.umaban].sort((a,b)=>a-b).join('-'));
  if (hon && tan) umaren.push([hon.umaban, tan.umaban].sort((a,b)=>a-b).join('-'));
  if (mode !== 'honmei' && ana && ren) umaren.push([ren.umaban, ana.umaban].sort((a,b)=>a-b).join('-'));
  const wide = [];
  if (hon) widePool.filter(u => u !== hon.umaban).slice(0, mode === 'ana' ? 3 : 2)
    .forEach(u => wide.push([Math.min(hon.umaban,u), Math.max(hon.umaban,u)].join('-')));
  if (mode !== 'honmei' && ana && ren) wide.push([Math.min(ren.umaban,ana.umaban), Math.max(ren.umaban,ana.umaban)].join('-'));
  const umatan = core.length >= 2 ? core[0] + '→' + core.slice(1).join('→') : '';
  const sanrenpuku = [];
  if (core.length >= 3) sanrenpuku.push(core.slice(0, 3).sort((a,b)=>a-b).join(','));
  if (mode !== 'honmei' && ana && core.length >= 2) {
    sanrenpuku.push([core[0], core[1], ana.umaban].sort((a,b)=>a-b).join(','));
  }
  if (mode === 'hybrid' && d.length) sanrenpuku.push([core[0], d[0], ana ? ana.umaban : core[2] || d[0]].sort((a,b)=>a-b).join(','));
  const sanrentan = core.length >= 3 ? core.join('→') : '';
  return {
    marks, tansho, umaren, wide, umatan, sanrenpuku, sanrentan,
    ana: ana ? ana.umaban : 0,
    detail: {hon: hon && hon.umaban, ren: ren && ren.umaban, tan: tan && tan.umaban},
  };
}

/* ================= 公開API ================= */
const KEIBA_AI = {
  NOISE_WORDS, STRONG_WORDS, FACTORS, FACTOR_ORDER,
  VENUE_BIAS, DEFAULT_BIAS, SIRE_TABLE, SIRE_WORDS, JOCKEY_WORDS, STYLE_WORDS,
  isNoise, isResultListing, extractFactors, filterLearning,
  parseHorseLine, parseHorses,
  distBand, bandLabel, venueOf, distOf, buildContext,
  scoreHorses, buildTickets,
};

if (typeof module !== 'undefined' && module.exports) module.exports = KEIBA_AI;
global.KEIBA_AI = KEIBA_AI;
})(typeof window !== 'undefined' ? window : globalThis);
