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

/* 出走馬1行のスマート解析（netkeiba/JRA/Yahoo等のコピペ文字列対応）
 * 抽出: 枠番・馬番・馬名・騎手・脚質・上がり3F・性齢/斤量・単勝オッズ/人気・血統
 * 数値の誤認防止: タイム・上がり・日付・枠番・馬番・人気・斤量・馬体重をオッズ候補から除外
 */
function parseHorseLine(line) {
  line = String(line || '').trim();
  if (!line) return null;
  // 明らかな非出走馬行を除外（見出し・条件行・血統/調教メモ行）
  if (/競馬場|開催要綱|コースレコード|発走時刻|天候|馬場状態[：:]|距離[：:]|トラックバイアス|脚質傾向|血統表|父馬|母馬|調教師[：:]|厩舎[：:]/.test(line) && !/(\d{1,2})\s*番?\s*\S{2,}/.test(line)) return null;

  const h = {
    umaban: 0, odds: 0, name: '', waku: 0, style: '', last3f: 0,
    jockey: '', sire: '', sexAge: '', weight: '', popularity: 0,
  };

  // --- 枠番: 「N枠」または行頭「N 」パターン。なければ馬番を枠番とみなす ---
  const wakuM = line.match(/(\d{1,2})\s*枠/);
  // --- 馬番: 「N枠」の直後の数値、なければ先頭の1-18の数値（枠番数値は除外） ---
  let umaban = 0;
  if (wakuM) {
    h.waku = parseInt(wakuM[1], 10);
    const after = line.slice(wakuM.index + wakuM[0].length);
    const nm = after.match(/(\d{1,2})/);
    if (nm) umaban = parseInt(nm[1], 10);
  }
  if (!(umaban >= 1 && umaban <= 18)) {
    // 「N番」明示 or 先頭数値（「N枠」の数値自体はスキップ）
    const banM = line.match(/(\d{1,2})\s*番(?![\d枠])/);
    const headM = line.match(/^\s*(\d{1,2})(?!\d)/);
    const cand = banM ? parseInt(banM[1], 10) : (headM ? parseInt(headM[1], 10) : 0);
    // 先頭が枠番表記なら次の数値を馬番に
    if (wakuM && headM && parseInt(headM[1], 10) === h.waku) {
      const rest = line.slice(headM[0].length);
      const nm2 = rest.match(/(\d{1,2})/);
      umaban = nm2 ? parseInt(nm2[1], 10) : 0;
    } else {
      umaban = cand;
    }
  }
  if (!(umaban >= 1 && umaban <= 18)) return null;
  h.umaban = umaban;
  if (!h.waku) h.waku = umaban;

  // --- 数値トークン収集（オッズ候補判定用。位置つき） ---
  const work = line
    .replace(/\d{1,2}:\d{2}\.\d/g, ' ')          // タイム 1:35.0
    .replace(/上がり[：:\s]*\d{1,2}\.\d/g, ' ')   // 上がり3F
    .replace(/\d{4}年\d{1,2}月\d{1,2}日/g, ' ')   // 日付
    .replace(/\d{1,2}月\d{1,2}日/g, ' ')
    .replace(/\d{1,2}R/g, ' ');                   // レース番号
  // 人気・斤量・馬体重・枠/馬番の数値を除去
  const cleaned = work
    .replace(/\d{1,2}\s*人気/g, ' ')
    .replace(/斤量[：:\s]*\d{2}\.?\d*/g, ' ')
    .replace(/馬体重[：:\s]*\d{3}/g, ' ')
    .replace(/\d{2,3}\.\d(?=\s|$)/g, (m, off, s) => s.slice(0, off) && /斤量|馬体重/.test(s.slice(Math.max(0, off - 6), off)) ? ' ' : m)
    .replace(/(\d{1,2})\s*枠/g, ' ')
    .replace(new RegExp('(^|\\s)' + umaban + '(\\s|$)'), '$1 ');
  const tokens = [];
  const numRe = /(\d+(?:\.\d+)?)/g;
  let nm;
  while ((nm = numRe.exec(cleaned))) {
    tokens.push({v: parseFloat(nm[1]), i: nm.index, raw: nm[1]});
  }
  // --- オッズ決定: ラベル優先 → 小数 or >18の数値の末尾 → 整数>1の末尾 ---
  const labeled = line.match(/(?:単勝|オッズ|odds)[：:\s]*(\d+\.?\d*)/i) || line.match(/(\d+\.\d)\s*倍/);
  let odds = 0;
  if (labeled) odds = parseFloat(labeled[1]);
  if (!(odds > 0)) {
    const cands = tokens.filter(t => t.v >= 1.5 && t.v <= 300 && !(t.v >= 50 && t.v <= 62 && Number.isInteger(t.v) === false && t.v === Math.floor(t.v)));
    // 斤量(50-62の小数1桁)っぽいものを除外
    const realCands = cands.filter(t => !(t.v >= 49 && t.v <= 63 && /^\d{2}\.\d$/.test(t.raw)));
    const pool = realCands.length ? realCands : cands;
    if (pool.length) odds = pool[pool.length - 1].v;
  }
  if (!(odds > 0)) odds = 10; // オッズ不明時は中穴扱い（推定値）
  h.odds = odds;

  // --- 人気 ---
  const popM = line.match(/(\d{1,2})\s*人気/);
  if (popM) h.popularity = parseInt(popM[1], 10);

  // --- 枠番（未取得なら馬番） ---
  if (!h.waku) h.waku = umaban;

  // --- 脚質 ---
  const st = STYLE_WORDS.find(w => line.indexOf(w) !== -1);
  if (st) h.style = st === '追い込み' ? '追込' : st;

  // --- 上がり3F ---
  const l3 = line.match(/上がり[：:\s]*(\d{1,2}\.\d)/) || line.match(/(3[0-9]\.\d|4[0-5]\.\d)(?!\d)/g);
  if (l3) {
    const v = parseFloat(Array.isArray(l3) ? l3[l3.length - 1] : l3[1]);
    if (v >= 28 && v <= 50) h.last3f = v;
  }

  // --- 騎手 ---
  const jm = line.match(/[（(]([^）)]{2,12})[）)]/);
  if (jm) h.jockey = jm[1];
  const kw = line.match(/騎手[：:\s]*([^\s　、。()（）]{2,8})/);
  if (kw && !h.jockey) h.jockey = kw[1];
  const jw = JOCKEY_WORDS.find(w => line.indexOf(w) !== -1);
  if (jw && h.jockey.indexOf(jw) === -1) h.jockey = (h.jockey ? h.jockey + ' ' : '') + jw;

  // --- 性齢・斤量 ---
  const sm = line.match(/([牡牝セ騸])\s*(\d{1,2})/);
  if (sm) h.sexAge = sm[1] + sm[2];
  const wt = line.match(/斤量[：:\s]*(\d{2}\.?\d*)/) || line.match(/([5-6]\d\.\d)(?=\s|$)/);
  if (wt) h.weight = wt[1];

  // --- 血統（種牡馬キーワード） ---
  const sw = SIRE_WORDS.find(w => line.indexOf(w) !== -1);
  if (sw) h.sire = sw;

  // --- 馬名: 行頭の枠/馬番/性齢/斤量/括弧/脚質/数値・タグ・券種語・騎手名を除去 ---
  let name = line
    .replace(/【[^】]*】/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)|（[^）]*）/g, ' ')
    .replace(/^\s*\d{1,2}\s*枠/, ' ')
    .replace(new RegExp('^\\s*' + umaban + '\\s*番?'), ' ')
    .replace(/^\s*\d{1,2}\s+/, ' ')
    .replace(/\d{1,2}\s*番(?![\d人])/g, ' ')
    .replace(/単勝|馬連|馬単|ワイド|3連複|三連複|3連単|三連単|複勝/g, ' ')
    .replace(/斤量[：:\s]*\d{2}\.?\d*/g, ' ')
    .replace(/馬体重[：:\s]*\d{3}/g, ' ')
    .replace(/\d{1,2}\s*人気/g, ' ')
    .replace(/上がり[：:\s]*\d{1,2}\.\d/g, ' ')
    .replace(/騎手[：:\s]*\S{2,8}/g, ' ')
    .replace(/牡\d{1,2}|牝\d{1,2}|セ\d{1,2}|騸\d{1,2}/g, ' ')
    .replace(new RegExp(STYLE_WORDS.join('|'), 'g'), ' ')
    .replace(/\d{1,2}:\d{2}\.\d/g, ' ')
    .replace(/\d+(?:\.\d+)?/g, ' ')   // 残りの数値（オッズ等）は馬名から除去
    .replace(/[\s　]+/g, ' ')
    .trim();
  // 騎手名・血統名が馬名に残った場合は除去
  if (h.jockey) name = name.split(h.jockey.trim()).join(' ').replace(/[\s　]+/g, ' ').trim();
  if (h.sire && name === h.sire) name = '';
  h.name = name || ('馬番' + umaban);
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
/* 予想アルゴリズムの重み係数（デフォルト）。答え合わせ学習でlocalStorage側が更新し opts.weights で注入される */
const DEFAULT_WEIGHTS = { market: 30, bias: 15, last3f: 15, jockey: 5, blood: 8, learn: 25, include: 5, oddsEdge: 2 };

/* 買い目モード別の予想アルゴリズム・プロファイル。
 * モードごとにスコアリング重み付けと軸馬/相手馬の選定基準を明確に分離する。
 *  weights: DEFAULT_WEIGHTS(または学習済み重み)に乗じる係数（モードで予想の質感を変える）
 *  value:   オッズ妙味（高オッズ加点）の強さ。anaで最大、honmeiでは加点なし
 *  axis:    軸(◎)選定の性格（popular=人気裏付け重視 / balanced=指数と妙味の中間 / value=妙味・穴重視）
 *  pick:    wide=相手の厚み、anaRange=☆穴馬として確保するオッズ帯
 */
const MODE_PROFILES = {
  honmei: {
    label: '本命軸', desc: '総合指数・勝率・人気裏付け（オッズ上位）を最重視した堅実な本命軸',
    weights: { market: 1.7, bias: 0.7, last3f: 1.15, jockey: 1.1, blood: 0.85, learn: 0.85, include: 1.0, oddsEdge: 0.15 },
    value: 0, axis: 'popular', pick: { wide: 2, anaRange: [8, 30] },
  },
  hybrid: {
    label: 'ハイブリッド', desc: '総合指数と期待値（オッズ妙味）のバランスを取り、上位人気＋中穴を組む',
    weights: { market: 1.05, bias: 1.15, last3f: 1.0, jockey: 1.0, blood: 1.0, learn: 1.1, include: 1.0, oddsEdge: 0.6 },
    value: 4, axis: 'balanced', pick: { wide: 3, anaRange: [6, 40] },
  },
  ana: {
    label: '穴狙い（大穴）', desc: '人気薄（高オッズ）×展開・コース・脚質バイアス×学習済み5要素一致を最重視した高配当狙い',
    weights: { market: 0.35, bias: 1.9, last3f: 0.85, jockey: 1.25, blood: 1.3, learn: 1.5, include: 1.0, oddsEdge: 1.3 },
    value: 7, axis: 'value', pick: { wide: 4, anaRange: [10, 99] },
  },
};
function modeProfile(mode) { return MODE_PROFILES[mode] || MODE_PROFILES.honmei; }

function scoreHorses(horses, ctx, opts) {
  opts = opts || {};
  const W = Object.assign({}, DEFAULT_WEIGHTS, opts.weights || {});
  const mode = opts.mode || 'honmei';
  const MP = modeProfile(mode);
  const mw = MP.weights;
  const biasCap = W.bias * mw.bias;
  const boost = opts.boost || {};
  const topicBoost = opts.topicBoost || {};
  const include = opts.include || new Set();
  const n = horses.length || 1;

  // --- ペース予想: 先行勢の数から流れを推定 ---
  const frontish = h => !h.style || ['逃げ','先行','番手','自在'].includes(h.style);
  const frontRatio = horses.filter(frontish).length / n;
  const paceBias = frontRatio <= 0.25 ? 'slow' : frontRatio >= 0.5 ? 'high' : 'mid';

  // オッズ → 市場支持度（0-1に正規化）
  const imps = horses.map(h => 1 / Math.max(Number(h.odds) > 0 ? Number(h.odds) : 10, 1.01));
  const maxImp = Math.max(1e-9, Math.max.apply(null, imps.length ? imps : [1]));

  // 上がり3Fの相対評価
  const with3f = horses.filter(h => h.last3f > 0);
  const min3f = with3f.length ? Math.min.apply(null, with3f.map(h => h.last3f)) : 0;
  const max3f = with3f.length ? Math.max.apply(null, with3f.map(h => h.last3f)) : 0;

  const biasSurf = ctx.isBanei ? 'dirt' : ctx.surface; // ばんえいはダート系テーブル
  const frameTbl = (ctx.bias[biasSurf] || DEFAULT_BIAS[biasSurf] || DEFAULT_BIAS.dirt)[ctx.band] || {in:0,out:0};
  const paceTbl = (ctx.bias.pace && ctx.bias.pace[ctx.band]) || DEFAULT_BIAS.pace[ctx.band];

  const ranked = horses.map(h => {
    const bd = {};
    // 1) 市場支持度（重み W.market×モード係数。honmeiで人気裏付けを最重視）
    const market = W.market * mw.market * ((1 / Math.max(Number(h.odds) > 0 ? Number(h.odds) : 10, 1.01)) / maxImp);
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
    // バイアス点をモード別上限に正規化（anaは展開・コース・脚質バイアスを最重視）
    const biasRaw = (framePts + stylePts + condPts);
    const bias = Math.max(-biasCap, Math.min(biasCap, biasRaw * 2.2));
    bd.bias = Math.round(bias * 10) / 10;
    // 3) 上がり3F指数
    let f3 = 0;
    if (h.last3f > 0) {
      f3 = max3f > min3f
        ? W.last3f * mw.last3f * (1 - (h.last3f - min3f) / (max3f - min3f))
        : W.last3f * mw.last3f * Math.max(0, Math.min(1, (46 - h.last3f) / 12));
      // NARダートは上がりの重みを半減
      if (ctx.surface === 'dirt' && !ctx.isBanei) f3 *= 0.6;
    }
    bd.last3f = Math.round(f3 * 10) / 10;
    // 4) 騎手ボーナス
    let jk = 0;
    if (h.jockey && hitAny(h.jockey, JOCKEY_WORDS)) jk = 3;
    else if (h.jockey) jk = 1;
    bd.jockey = Math.round(jk * (W.jockey / 5) * mw.jockey * 10) / 10;
    // 5) 血統適性
    let blood = 0;
    if (h.sire) {
      const keys = ctx.isBanei ? ['banei']
        : ctx.surface === 'dirt' ? ['dirt']
        : [ctx.band === 's' ? 'turf_short' : ctx.band === 'm' ? 'turf_mile' : 'turf_long'];
      if (keys.some(k => SIRE_TABLE[k] && SIRE_TABLE[k].indexOf(h.sire) !== -1)) blood = 8;
      else if (SIRE_WORDS.indexOf(h.sire) !== -1) blood = 2;
    }
    bd.blood = Math.round(blood * (W.blood / 8) * mw.blood * 10) / 10;
    // 6) 学習ブースト（学習済み5要素ファクター。anaは一致を最重視）
    const lb = Math.min(boost[h.umaban] || 0, 5) * 3;
    const tb = Math.min(topicBoost[h.umaban] || 0, 4) * 2.5;
    bd.learn = Math.round((lb + tb) * (W.learn / 25) * mw.learn * 10) / 10;
    // 7) オッズ妙味（期待値）: モード別。anaは高オッズを強く加点、honmeiは加点なし
    const oddsVal = Math.min(45, Math.max(1.01, Number(h.odds) > 0 ? Number(h.odds) : 10));
    const valuePts = MP.value * Math.max(0, Math.log(oddsVal) / Math.LN2 - 1);
    bd.value = Math.round(valuePts * 10) / 10;
    // 生スコア合計
    h._raw = market + Math.max(-biasCap, Math.min(biasCap, bias)) + f3 + bd.jockey + bd.blood + bd.learn + valuePts +
      (include.has(h.umaban) ? W.include * mw.include : 0);
    h._bd = bd;
    h._pace = paceBias;
    return h;
  });

  // 0-100に正規化
  const rawMax = Math.max.apply(null, ranked.map(h => h._raw));
  ranked.forEach(h => {
    h.score = Math.max(5, Math.min(100, Math.round(h._raw / Math.max(rawMax, 1) * 100)));
    h.breakdown = h._bd; // 根拠表示用に内訳を保持
    delete h._bd; delete h._raw;
  });
  ranked.sort((a, b) => b.score - a.score || a.odds - b.odds);
  // 印付け（モード別スコアで並ぶため、モードごとに印が劇的に変化する）
  const markOf = idx => idx === 0 ? '◎' : idx === 1 ? '○' : idx === 2 ? '▲' : idx <= 4 ? '△' : '';
  ranked.forEach((h, i) => { h.mark = markOf(i); });
  // ☆特注穴馬: モード別オッズ帯から指数上位を穴馬として確保（anaは軸格上げ候補）
  const anaLo = MP.pick.anaRange[0], anaHi = MP.pick.anaRange[1];
  let ana = ranked.filter(h => !h.mark && (h.odds || 0) >= anaLo && (h.odds || 0) <= anaHi)
    .sort((a, b) => b.score - a.score)[0] || null;
  if (!ana && mode === 'ana') {
    ana = ranked.filter(h => !h.mark && (h.odds || 0) >= 5).sort((a, b) => b.score - a.score)[0] || null;
  }
  if (ana) ana.mark = '☆';
  return {ranked, pace: paceBias, ana, mode, profile: MP};
}

/* ================= 5. 買い目生成 ================= */

/**
 * 買い目自動生成
 * ranked: scoreHorsesのranked, mode: 'honmei'|'hybrid'|'ana'
 * 戻り値 {marks, tansho, umaren, wide, umatan, sanrenpuku, sanrentan, detail}
 */
function joinPair(a, b) { return [a, b].sort((x, y) => x - y).join('-'); }

function buildTickets(ranked, mode) {
  mode = mode || 'honmei';
  const MP = modeProfile(mode);
  const byMark = m => ranked.find(h => h.mark === m);
  const hon = byMark('◎'), ren = byMark('○'), tan = byMark('▲'), ana = byMark('☆');
  const take = m => ranked.filter(h => h.mark === m).map(h => h.umaban);
  const marks = ranked.filter(h => h.mark).map(h => h.mark + h.umaban + '番').join(' ');
  const d = take('△');
  const n = ranked.length;
  const core = [hon, ren, tan].filter(Boolean).map(h => h.umaban);

  // モード別に相手の厚み・穴の絡め方を変える
  const wideSize = MP.pick.wide;
  const poolSize = Math.min(n, mode === 'ana' ? 7 : mode === 'hybrid' ? 6 : 4);
  const widePool = ranked.slice(0, poolSize).map(h => h.umaban);

  const tansho = hon ? [hon.umaban] : [];
  const umaren = [];
  if (hon && ren) umaren.push(joinPair(hon.umaban, ren.umaban));
  if (hon && tan) umaren.push(joinPair(hon.umaban, tan.umaban));
  if (mode !== 'honmei' && ana && ren) umaren.push(joinPair(ren.umaban, ana.umaban));
  if (mode === 'ana' && hon && ana) umaren.push(joinPair(hon.umaban, ana.umaban));
  if (mode === 'hybrid' && hon && d.length) umaren.push(joinPair(hon.umaban, d[0]));
  const wide = [];
  if (hon) widePool.filter(u => u !== hon.umaban).slice(0, wideSize)
    .forEach(u => wide.push(joinPair(hon.umaban, u)));
  if (mode !== 'honmei' && ana && ren) wide.push(joinPair(ren.umaban, ana.umaban));
  if (mode === 'ana' && ana) {
    ranked.slice(0, 5).filter(h => h.umaban !== ana.umaban).slice(0, 2)
      .forEach(h => wide.push(joinPair(ana.umaban, h.umaban)));
  }
  const umatan = core.length >= 2 ? core[0] + '→' + core.slice(1).join('→') : '';
  const sanrenpuku = [];
  if (core.length >= 3) sanrenpuku.push(core.slice(0, 3).slice().sort((a, b) => a - b).join(','));
  if (mode !== 'honmei' && ana && core.length >= 2) {
    sanrenpuku.push([core[0], core[1], ana.umaban].sort((a, b) => a - b).join(','));
  }
  if (mode === 'ana' && ana && core.length >= 1 && d.length) {
    sanrenpuku.push([core[0], ana.umaban, d[0]].sort((a, b) => a - b).join(','));
  }
  if (mode === 'hybrid' && d.length) sanrenpuku.push([core[0], d[0], ana ? ana.umaban : core[2] || d[0]].sort((a, b) => a - b).join(','));
  const sanrentan = core.length >= 3 ? core.join('→') : '';
  return {
    marks, tansho, umaren, wide, umatan, sanrenpuku, sanrentan,
    ana: ana ? ana.umaban : 0,
    detail: {hon: hon && hon.umaban, ren: ren && ren.umaban, tan: tan && tan.umaban, axis: hon && hon.umaban, mode},
  };
}

/* ================= 5.5 券種別・推奨買い目候補 ================= */

const BET_TYPE_DEFS = {
  tansho:     {type:'tansho',     label:'単勝',   size:1, ordered:false},
  fukusho:    {type:'fukusho',    label:'複勝',   size:1, ordered:false},
  umaren:     {type:'umaren',     label:'馬連',   size:2, ordered:false},
  wide:       {type:'wide',       label:'ワイド', size:2, ordered:false},
  umatan:     {type:'umatan',     label:'馬単',   size:2, ordered:true},
  sanrenpuku: {type:'sanrenpuku', label:'3連複',  size:3, ordered:false},
  sanrentan:  {type:'sanrentan',  label:'3連単',  size:3, ordered:true},
};
const BET_TYPE_ORDER = ['tansho','fukusho','umaren','wide','umatan','sanrenpuku','sanrentan'];

function clampScore(v) { return Math.max(5, Math.min(99, Math.round(v))); }
function gradeOfScore(s) { return s >= 85 ? 'S' : s >= 70 ? 'A' : s >= 55 ? 'B' : 'C'; }
function horseScoreOf(h) { return h && h.score != null ? h.score : 50; }
function inferredMark(h, idx) {
  return (h && h.mark) || (idx === 0 ? '◎' : idx === 1 ? '○' : idx === 2 ? '▲' : idx <= 4 ? '△' : '');
}
function memberInfos(nums, ranked) {
  return (nums || []).map(u => {
    const idx = ranked.findIndex(h => h.umaban === u);
    const h = ranked[idx];
    return {h, idx, mark: inferredMark(h, idx)};
  }).filter(x => x.h);
}
function singleScore(info, mode) {
  const h = info.h;
  const MP = modeProfile(mode);
  let s = horseScoreOf(h);
  const odds = h.odds || 0;
  if (mode === 'ana') {
    // 穴狙い: 高オッズ妙味を最重視
    s += Math.min(30, Math.max(0, odds - 5) * 2.2);
    if (odds >= 30) s += 4; else if (odds >= 15) s += 2;
  } else if (mode === 'hybrid') {
    // ハイブリッド: 中穴（やや妙味）を評価
    if (odds >= 10) s += 5; else if (odds >= 6) s += 2;
  } else {
    // 本命軸: 人気上位（低オッズ）を強く評価、高オッズは抑制
    if (odds > 0 && odds <= 3) s += 5;
    else if (odds > 0 && odds <= 6) s += 2;
    else if (odds >= 25) s -= 8;
    else if (odds >= 15) s -= 4;
  }
  if (info.mark === '☆') s += mode === 'ana' ? 8 : mode === 'hybrid' ? 3 : -5;
  const bd = h.breakdown || {};
  if ((bd.bias || 0) > 3) s += MP.value > 3 ? 1.4 : 0.8;
  if ((bd.learn || 0) > 3) s += MP.value > 3 ? 1.2 : 0.6;
  if ((bd.value || 0) > 5) s += 1.2;
  return clampScore(s);
}
function comboScore(nums, def, ranked, mode) {
  const infos = memberInfos(nums, ranked);
  if (!infos.length) return 50;
  if (def.size === 1) return singleScore(infos[0], mode);
  const MP = modeProfile(mode);
  const posW = def.ordered
    ? (def.size === 2 ? [0.62, 0.38] : [0.45, 0.32, 0.23])
    : null;
  let sum = 0, wsum = 0;
  infos.forEach((x, i) => {
    const w = posW ? (posW[i] || 0.2) : 1;
    sum += horseScoreOf(x.h) * w;
    wsum += w;
  });
  let s = sum / Math.max(wsum, 0.001);
  const marks = infos.map(x => x.mark);
  if (marks.includes('◎')) s += 4;
  if (marks.includes('○')) s += 2;
  if (marks.includes('☆')) s += mode === 'ana' ? 7 : mode === 'hybrid' ? 2 : -4;
  const oddsList = infos.map(x => x.h.odds || 0);
  const mo = Math.max.apply(null, oddsList);
  const mn = Math.min.apply(null, oddsList.filter(o => o > 0).length ? oddsList.filter(o => o > 0) : [99]);
  if (mode === 'ana') {
    // 穴狙い: 高オッズ（高配当）を積極評価
    if (mo >= 30) s += 7; else if (mo >= 15) s += 5; else if (mo >= 8) s += 2;
  } else if (mode === 'hybrid') {
    if (mo >= 12) s += 4; else if (mo >= 8) s += 2;
  } else {
    // 本命軸: 人気裏付け（低オッズ）を評価し、中穴以上は妙味薄として抑制
    if (mn <= 3) s += 3; else if (mn <= 6) s += 1;
    if (mo >= 20) s -= 5; else if (mo >= 12) s -= 2;
  }
  infos.forEach(x => {
    const bd = x.h.breakdown || {};
    if ((bd.bias || 0) > 3) s += MP.value > 3 ? 1.4 : 0.8;
    if ((bd.learn || 0) > 3) s += MP.value > 3 ? 1.2 : 0.6;
  });
  return clampScore(s);
}
function recReason(def, members, mode, box) {
  if (box) return '点数を確保するボックス買い（全組合せをカバー）';
  const marks = members.map(m => m.mark || '').filter(Boolean);
  const hasHon = marks.includes('◎'), hasRen = marks.includes('○'), hasAna = marks.includes('☆');
  const styles = [...new Set(members.map(m => m.style).filter(Boolean))];
  const reasons = [];
  if (def.size === 1) {
    if (hasAna) reasons.push(mode === 'ana' ? '穴狙い：高オッズ妙味を重視' : '穴馬☆を押さえに採用');
    else if (hasHon) reasons.push('◎本命軸：指数トップの安定候補');
    else if (hasRen) reasons.push('○対抗：本命のカバーとして堅実');
    else reasons.push('指数上位：分散買いの一角');
    if ((members[0] && (members[0].odds || 0)) >= 10) reasons.push('高オッズ妙味あり');
  } else {
    if (hasHon && hasRen) reasons.push('◎○上位2頭の堅実フォーメーション');
    else if (hasHon) reasons.push('◎本命軸＋相手は指数順');
    else if (hasAna) reasons.push('穴馬☆を絡めた妙味重視');
    else reasons.push('指数上位の組み合わせ');
    if (def.ordered) reasons.push('予想着順どおりの順序買い');
    if (styles.length > 1 && (styles.includes('逃げ') || styles.includes('先行')) && (styles.includes('差し') || styles.includes('追込'))) {
      reasons.push('先行×差しの脚質バランス');
    }
    if (members.some(m => ((m.breakdown || {}).bias || 0) > 3)) reasons.push('コース・枠順バイアス適合');
  }
  return (reasons.slice(0, 2).join('＋') || '指数上位の買い目');
}
function makeCandidate(def, nums, box, ranked, mode) {
  const members = memberInfos(nums, ranked).map(x => x.h);
  const score = comboScore(nums, def, ranked, mode);
  return {
    type: def.type, label: def.label, nums: nums.slice(), box: !!box,
    ordered: !!def.ordered, score, grade: gradeOfScore(score),
    reason: recReason(def, members, mode, !!box), members,
  };
}
function cmpNums(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d;
  }
  return 0;
}
function cmpCandidate(a, b) {
  return (b.score - a.score) || cmpNums(a.nums, b.nums) || a.label.localeCompare(b.label, 'ja');
}
function combinations(pool, k) {
  const out = [];
  (function rec(start, acc) {
    if (acc.length === k) { out.push(acc.map(h => h.umaban)); return; }
    for (let i = start; i < pool.length; i++) { acc.push(pool[i]); rec(i + 1, acc); acc.pop(); }
  })(0, []);
  return out;
}
function permutations(pool, k) {
  const out = [];
  const used = new Array(pool.length).fill(false);
  (function rec(acc) {
    if (acc.length === k) { out.push(acc.map(h => h.umaban)); return; }
    for (let i = 0; i < pool.length; i++) {
      if (used[i]) continue;
      used[i] = true; acc.push(pool[i]); rec(acc); acc.pop(); used[i] = false;
    }
  })([]);
  return out;
}
function comboPool(ranked, mode, k) {
  const n = ranked.length;
  if (n <= k) return ranked.slice();
  if (mode === 'ana') {
    const anchors = ranked.slice(0, Math.max(2, k - 3));
    const chosen = new Set(anchors.map(h => h.umaban));
    const values = ranked.slice(k - 3).filter(h => !chosen.has(h.umaban) && ((h.odds || 0) >= 8 || h.mark === '☆')).slice(0, 3);
    values.forEach(h => chosen.add(h.umaban));
    const rest = ranked.filter(h => !chosen.has(h.umaban));
    return anchors.concat(values, rest).slice(0, k);
  }
  if (mode === 'hybrid') {
    const anchors = ranked.slice(0, Math.max(3, k - 1));
    const chosen = new Set(anchors.map(h => h.umaban));
    const value = ranked.find(h => !chosen.has(h.umaban) && ((h.odds || 0) >= 10 || h.mark === '☆'));
    const pool = anchors.slice();
    if (value) pool.push(value);
    ranked.forEach(h => { if (pool.length < k && !pool.some(x => x.umaban === h.umaban)) pool.push(h); });
    return pool.slice(0, k);
  }
  return ranked.slice(0, k);
}
function candidatesForType(ranked, mode, def) {
  const n = ranked.length;
  if (def.size === 1) {
    return ranked.map(h => makeCandidate(def, [h.umaban], false, ranked, mode))
      .sort(cmpCandidate).slice(0, Math.min(8, n));
  }
  const poolSize = Math.min(n, mode === 'ana' ? 7 : 6);
  const pool = comboPool(ranked, mode, poolSize);
  if (pool.length < def.size) return [];
  const combos = def.ordered ? permutations(pool, def.size) : combinations(pool, def.size);
  let cands = combos.map(nums => makeCandidate(def, nums, false, ranked, mode)).sort(cmpCandidate).slice(0, 8);
  if (!def.ordered && cands.length < 5 && pool.length > def.size) {
    cands.push(makeCandidate(def, pool.map(h => h.umaban), true, ranked, mode));
    cands.sort(cmpCandidate);
    cands = cands.slice(0, 8);
  }
  return cands;
}
/**
 * 指定券種（または all=総合）の推奨買い目候補を最大8件生成
 * 戻り値: [{type,label,nums,box,ordered,score,grade,reason,members}]
 */
function buildBetCandidates(ranked, mode, betType) {
  const list = (ranked || []).filter(h => h && h.umaban > 0);
  if (list.length < 3) return [];
  const sorted = list.slice().sort((a, b) => (b.score || 0) - (a.score || 0) || ((a.odds || 99) - (b.odds || 99)));
  const defs = betType === 'all'
    ? BET_TYPE_ORDER.map(k => BET_TYPE_DEFS[k])
    : (BET_TYPE_DEFS[betType] ? [BET_TYPE_DEFS[betType]] : []);
  if (!defs.length) return [];
  if (betType !== 'all') return candidatesForType(sorted, mode, defs[0]).slice(0, 8);
  const chosen = [], used = new Set(), pools = {};
  const keyOf = c => c.type + ':' + (c.box ? 'box:' : '') + c.nums.join('-');
  defs.forEach(def => {
    const cands = candidatesForType(sorted, mode, def);
    pools[def.type] = cands;
    if (cands.length) { chosen.push(cands[0]); used.add(keyOf(cands[0])); }
  });
  const rest = defs.flatMap(def => (pools[def.type] || []).slice(1)).sort(cmpCandidate);
  for (const c of rest) {
    if (chosen.length >= 8) break;
    const key = keyOf(c);
    if (used.has(key)) continue;
    if (chosen.filter(x => x.type === c.type).length >= 2) continue;
    chosen.push(c); used.add(key);
  }
  return chosen.sort(cmpCandidate).slice(0, 8);
}

/* ================= 公開API ================= */
const KEIBA_AI = {
  NOISE_WORDS, STRONG_WORDS, FACTORS, FACTOR_ORDER,
  VENUE_BIAS, DEFAULT_BIAS, DEFAULT_WEIGHTS, MODE_PROFILES, modeProfile, SIRE_TABLE, SIRE_WORDS, JOCKEY_WORDS, STYLE_WORDS,
  isNoise, isResultListing, extractFactors, filterLearning,
  parseHorseLine, parseHorses,
  distBand, bandLabel, venueOf, distOf, buildContext,
  scoreHorses, buildTickets, buildBetCandidates, BET_TYPE_DEFS, BET_TYPE_ORDER,
};

if (typeof module !== 'undefined' && module.exports) module.exports = KEIBA_AI;
global.KEIBA_AI = KEIBA_AI;
})(typeof window !== 'undefined' ? window : globalThis);
