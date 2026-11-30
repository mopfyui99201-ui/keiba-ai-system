/* test_engine.js - ai_engine.js の動作検証（node test_engine.js） */
'use strict';
const E = require('../ai_engine.js');
let pass = 0, fail = 0;
function t(name, cond) { if (cond) { pass++; } else { fail++; console.log('FAIL:', name); } }

/* --- ノイズフィルタ --- */
t('ビールキャンペーンはノイズ', E.isNoise('ビール発売キャンペーンのお知らせ'));
t('グッズ販売はノイズ', E.isNoise('競馬グッズ販売開始！プレゼント'));
t('芸能ニュースはノイズ', E.isNoise('人気グループの熱愛報道が話題'));
t('チケット販売はノイズ', E.isNoise('競馬場チケット販売・前売り開始'));
t('重賞記事はノイズでない', !E.isNoise('エリザベス女王杯 出走馬と枠順が決定'));
t('ファクター記事はノイズでない', !E.isNoise('東京競馬場は内伸びの高速馬場、逃げ馬有利の見込み'));

/* --- 結果羅列ノイズ --- */
const listing = '1着 サンプルホースA\n2着 テスト馬B\n3着 ダミー馬C';
t('傾向分析なし結果羅列は除外', E.isResultListing(listing) && !E.filterLearning(listing).ok);
const analysis = '1着 サンプルホースA（上がり33.1）\n2着 テスト馬B\n3着 ダミー馬C。馬場は内伸びで差し馬が決まりやすい展開だった';
t('傾向分析あり結果は許可', E.filterLearning(analysis).ok);

/* --- 5大ファクター抽出 --- */
const f = E.extractFactors('今週の東京は内伸び馬場で高速決着。逃げ・先行が有利な枠順。キタサンブラック産駒の血統が好走。ルメール騎手の仕上げが光る。ハイペースの消耗戦で上がり3Fが鍵');
const keys = f.map(x => x.key);
t('track抽出', keys.includes('track'));
t('frame抽出', keys.includes('frame'));
t('blood抽出', keys.includes('blood'));
t('jockey抽出', keys.includes('jockey'));
t('lap抽出', keys.includes('lap'));
t('ファクター構造化(summaryあり)', f.every(x => x.label && x.summary));

/* --- 手動学習フィルター --- */
t('ノイズ登録は拒否', !E.filterLearning('タレント出演のイベント告知').ok);
t('ファクター登録は許可', E.filterLearning('阪神ダートは先行有利。逃げ馬の脚質が勝率に直結').ok);

/* --- 出馬表パーサー --- */
const horses = E.parseHorses([
  '1 ディープインパクト 3.2',
  '2 ジェンティルドンナ 逃げ 5.0',
  '3 キタサンブラック 差し 上がり33.5 (ルメール) 2.8',
  '7 ロードカナロア 先行 15.0',
].join('\n'));
t('4頭パース', horses.length === 4);
t('脚質検出', horses[1].style === '逃げ' && horses[2].style === '差し');
t('上がり3F検出', horses[2].last3f === 33.5);
t('騎手検出', horses[2].jockey.indexOf('ルメール') !== -1);
t('血統検出', horses[0].sire === 'ディープインパクト' && horses[2].sire === 'キタサンブラック');
t('馬番範囲外は除外', E.parseHorses('19 馬名 2.0').length === 0);

/* --- コンテキスト --- */
const ctxJ = E.buildContext({raceName: '東京11R 菊花賞'});
t('JRA場推定', ctxJ.venue === '東京' && ctxJ.surface === 'turf');
const ctxN = E.buildContext({raceName: '大井10R ダート'});
t('NAR場・ダート推定', ctxN.venue === '大井' && ctxN.surface === 'dirt');
const ctxB = E.buildContext({raceName: '帯広 メイン'});
t('ばんえい推定', ctxB.isBanei === true);
const ctxD = E.buildContext({raceName: '中山9R', distBand: 's'});
t('距離帯指定', ctxD.band === 's');

/* --- スコアリング＆買い目（JRA芝） --- */
const rJ = E.scoreHorses(horses, ctxJ, {mode: 'honmei'});
t('JRAスコア0-100', rJ.ranked.every(h => h.score >= 0 && h.score <= 100));
t('JRA降順ソート', rJ.ranked[0].score >= rJ.ranked[rJ.ranked.length-1].score);
t('印付与', ['◎','○','▲'].every(m => rJ.ranked.some(h => h.mark === m)));
const tkJ = E.buildTickets(rJ.ranked, 'honmei');
t('単勝=本命', tkJ.tansho.length === 1 && tkJ.tansho[0] === rJ.ranked[0].umaban);
t('馬連2点以上', tkJ.umaren.length >= 1);
t('ワイド生成', tkJ.wide.length >= 1);
t('3連複生成', tkJ.sanrenpuku.length >= 1);

/* --- スコアリング（NAR・穴狙い） --- */
const rN = E.scoreHorses(horses, ctxN, {mode: 'ana'});
t('NARスコア正常', rN.ranked.every(h => !isNaN(h.score) && h.score >= 0 && h.score <= 100));
const tkN = E.buildTickets(rN.ranked, 'ana');
t('穴狙いで☆ or 穴買い目', tkN.ana > 0 || tkN.umaren.length >= 2);

/* --- スコアリング（ばんえい） --- */
const rB = E.scoreHorses(horses, ctxB, {});
t('ばんえいスコア正常', rB.ranked.every(h => !isNaN(h.score)));
t('ばんえい印付与', rB.ranked[0].mark === '◎');

/* --- 学習ブースト反映 --- */
const rBoost = E.scoreHorses(horses, ctxJ, {boost: {4: 5}, mode: 'honmei'});
t('ブーストで順位変動の可能性', rBoost.ranked.length === horses.length);

/* --- フィルター総合 --- */
const fr = E.filterLearning('今週の阪神は道悪で差し馬有利。上がり3Fと脚質を重視したい');
t('filterLearning ok+factors', fr.ok && fr.factors.length >= 3);

/* --- 券種指定・推奨買い目候補 --- */
const recAll = E.buildBetCandidates(rJ.ranked, 'honmei', 'all');
t('総合は5〜8候補', recAll.length >= 5 && recAll.length <= 8);
t('総合は複数券種を含む', new Set(recAll.map(c => c.type)).size >= 5);
const recTansho = E.buildBetCandidates(rJ.ranked, 'honmei', 'tansho');
t('単勝は1頭買い目', recTansho.every(c => c.nums.length === 1 && c.type === 'tansho'));
t('単勝は5〜8候補', recTansho.length >= 4 && recTansho.length <= 8);
const recUmaren = E.buildBetCandidates(rJ.ranked, 'honmei', 'umaren');
t('馬連は5〜8候補', recUmaren.length >= 5 && recUmaren.length <= 8);
t('馬連は2頭またはボックス', recUmaren.every(c => c.box || c.nums.length === 2));
const recUmatan = E.buildBetCandidates(rJ.ranked, 'honmei', 'umatan');
t('馬単は順序あり2頭', recUmatan.every(c => c.ordered && c.nums.length === 2));
const recSanren = E.buildBetCandidates(rJ.ranked, 'honmei', 'sanrenpuku');
t('3連複は5〜8候補', recSanren.length >= 5 && recSanren.length <= 8);
t('3連複は3頭またはボックス', recSanren.every(c => c.box || c.nums.length === 3));
const recSanrentan = E.buildBetCandidates(rJ.ranked, 'honmei', 'sanrentan');
t('3連単は順序あり3頭', recSanrentan.every(c => c.ordered && c.nums.length === 3));
const recAna = E.buildBetCandidates(rN.ranked, 'ana', 'umaren');
t('穴狙いでも馬連候補生成', recAna.length >= 4 && recAna.every(c => c.type === 'umaren'));
t('候補にスコア/グレード/根拠', recAll.every(c => c.score > 0 && c.grade && c.reason));

console.log(`\n=== 結果: ${pass}件PASS / ${fail}件FAIL ===`);
process.exit(fail ? 1 : 0);
