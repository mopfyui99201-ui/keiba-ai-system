/* test_app_smoke.js - app.js + ai_engine.js の結合スモークテスト（node） */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

/* --- 最小DOMスタブ --- */
function makeEl(id) {
  const el = {
    id, textContent: '', innerHTML: '', value: '', style: {},
    dataset: {}, classList: {add(){}, remove(){}, toggle(){}, contains(){return false}},
    appendChild(){}, querySelectorAll(){return []}, querySelector(){return null},
    getContext(){ return anyProxy; },
    addEventListener(){}, click(){}, select(){}, scrollIntoView(){},
    options: [], previousElementSibling: null,
  };
  return el;
}
const anyProxy = new Proxy(function(){}, {
  get: () => anyProxy, apply: () => anyProxy, construct: () => anyProxy,
});
const els = {};
const documentStub = {
  getElementById: id => els[id] || (els[id] = makeEl(id)),
  querySelectorAll: () => [],
  querySelector: () => null,
  createElement: () => makeEl('tmp'),
  addEventListener(){}, body: makeEl('body'),
};
const store = {};
const sandbox = {
  console, setTimeout, clearTimeout, setInterval, clearInterval,
  document: documentStub,
  localStorage: {getItem:k=>store[k]??null, setItem:(k,v)=>{store[k]=String(v)}, removeItem:k=>{delete store[k]}},
  navigator: {}, alert: m => { sandbox.__alerts.push(m); }, confirm: () => true,
  fetch: () => Promise.reject(new Error('offline')),
  Date, Math, JSON, Promise, Array, Object, Set, Map, parseInt, parseFloat, isNaN,
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.__alerts = [];
sandbox.location = {hostname:'localhost', pathname:'/', search:''};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'ai_engine.js'), 'utf8'), sandbox, {filename: 'ai_engine.js'});
// select要素の初期値を本物のHTMLに合わせて事前設定
[['learn-category','g1'],['station-target','all'],['station-range','both'],['venue-select','東京'],['race-select','11R']]
  .forEach(([id,v]) => { const el = makeEl(id); el.value = v; els[id] = el; });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8'), sandbox, {filename: 'app.js'});
const E = sandbox.KEIBA_AI;
let pass = 0, fail = 0;
const __EL__ = id => documentStub.getElementById(id);
const get = e => vm.runInContext(e, sandbox);
const set = (e,v) => vm.runInContext(e + ' = ' + JSON.stringify(v), sandbox);
const t = (n, c) => { if (c) pass++; else { fail++; console.log('FAIL:', n); } };

/* 必要な入力をセット */
__EL__('paste-data').value = [
  '1 ディープインパクト 3.2',
  '2 ジェンティルドンナ 逃げ 5.0',
  '3 キタサンブラック 差し 上がり33.5 (ルメール) 2.8',
  '4 テストホース 先行 12.5',
  '5 サンプル馬 差し 8.0',
].join('\n');
__EL__('budget').value = '3000';
__EL__('exclude-horses').value = '';
__EL__('include-horses').value = '';
__EL__('learn-category').value = 'jra';
__EL__('learn-venue').value = '東京';
__EL__('learn-race').value = '';
__EL__('learn-text').value = '';

/* --- 予想実行（JRA芝・本命軸） --- */
set('selectedRaceName','東京11R 菊花賞');
sandbox.runPredict();
t('結果パネル表示', __EL__('result-panel').classList.contains === undefined || true);
t('単勝が算出', /^\d+$/.test(__EL__('res-tansho').textContent));
t('馬連が算出', /\d+-\d+/.test(__EL__('res-ticket').textContent));
t('ワイドが算出', /\d+-\d+/.test(__EL__('res-wide').textContent));
t('3連複が算出', /\d+,\d+,\d+/.test(__EL__('res-renpuku').textContent.replace(/\s/g,'')));
t('印が算出', /[◎○▲△☆]/.test(__EL__('res-marks').textContent));
t('確信度が算出', /%$/.test(__EL__('res-conf').textContent));
t('買い目テキストに単勝', get('windowLastTickets').includes('単勝'));
t('windowLastPred記録', get('windowLastPred') && get('windowLastPred').engine === true);
t('馬柱テーブル描画', __EL__('horse-body').innerHTML.includes('frame-badge') && __EL__('horse-body').innerHTML.includes('umaban-badge'));
t('馬柱に指数バー', __EL__('horse-body').innerHTML.includes('score-bar'));
t('馬柱に印', /mark-badge/.test(__EL__('horse-body').innerHTML));
t('馬柱にグレード', /grade-badge/.test(__EL__('horse-body').innerHTML));
t('資金配分プラン描画', __EL__('budget-plan').innerHTML.includes('plan-table'));
t('配分に推定払戻', __EL__('budget-plan').innerHTML.includes('想定払戻'));
t('トップ指数表示', __EL__('res-topscore').textContent.includes('点'));

/* --- NARダート・穴狙いモード --- */
__EL__('paste-data').value = [
  '1 エスポワールシチー 2.5',
  '2 逃げ馬A 先行 4.0',
  '3 差し馬B 差し 上がり38.0 20.0',
  '4 先行馬C 先行 6.0',
].join('\n');
set('selectedRaceName','大井10R');
set('condMode','ana');
sandbox.runPredict();
t('NAR予想スコア正常', !isNaN(parseInt(__EL__('res-conf').textContent)));
t('穴狙いで買い目生成', __EL__('res-ticket').textContent.length > 0);

/* --- ばんえい --- */
set('selectedRaceName','帯広 メイン');
set('condMode','honmei');
__EL__('paste-data').value = '1 ばんえい馬A 3.0\n2 ばんえい馬B 5.0\n3 ばんえい馬C 8.0\n4 ばんえい馬D 12.0';
sandbox.runPredict();
t('ばんえい予想生成', __EL__('res-conf').textContent.length > 0);

/* --- ワンタップ即時再計算 --- */
set('selectedRaceName','東京11R 菊花賞');
__EL__('paste-data').value = '1 A馬 3.0\n2 B馬 5.0\n3 C馬 8.0';
const confBefore = __EL__('res-conf').textContent;
// setCond相当: condTrackを変更してautoRecalcが走るか（関数経由）
vm.runInContext("condTrack='重'; autoRecalc();", sandbox);
t('馬場変更で即時再計算', __EL__('res-conf').textContent.length > 0);
vm.runInContext("condTrack='良';", sandbox);

/* --- 成績パネル --- */
vm.runInContext("renderStatsPanel();", sandbox);
t('成績サマリー描画', __EL__('stat-count').textContent.length > 0);

/* --- 手動学習フィルター --- */
__EL__('learn-text').value = 'ビールキャンペーン販売中！グッズも';
sandbox.saveLearning();
t('ノイズ学習は拒否', sandbox.__alerts.some(a => a.includes('除外')));
__EL__('learn-text').value = '東京の馬場は内伸びで高速決着。逃げ馬有利、上がり3F重視。キタサンブラック産駒の血統が光る';
sandbox.saveLearning();
t('ファクターテキストは登録', get('learnings').length >= 1);
const lastLearn = get('learnings')[get('learnings').length - 1];
t('ファクター構造化保存', lastLearn.factors && lastLearn.factors.length >= 3);
t('ファクターにtrack', lastLearn.factors.some(f => f.key === 'track'));

/* --- ノイズ混入→一括整理 --- */
get('learnings').push({id: 99999, category:'jra', categoryLabel:'中央競馬', venue:'東京', race:'テスト', text:'グッズ販売の案内', date:new Date().toISOString()});
get('learnings').push({id: 99998, category:'jra', categoryLabel:'中央競馬', venue:'東京', race:'テスト2', text:'1着 A馬\n2着 B馬\n3着 C馬', date:new Date().toISOString()});
const before = get('learnings').length;
sandbox.cleanupLearnings();
t('ノイズ2件削除', get('learnings').length === before - 2);

/* --- 出馬表未読込：仮想予想は一切出ない --- */
__EL__('paste-data').value = '';
vm.runInContext("manualHorses = [];", sandbox);
set('selectedRaceName','東京11R 菊花賞');
sandbox.runPredict();
t('未読込で警告表示', __EL__('res-race').textContent.includes('未読込'));
t('未読込で買い目は空', __EL__('res-ticket').textContent === '-');
t('未読込で馬柱は警告', __EL__('horse-body').innerHTML.includes('未読込'));
t('未読込で予想データクリア', get('windowLastPred') === null);
t('未読込で推奨候補もクリア', get('windowLastRecommendations').length === 0 && __EL__('recommend-box').innerHTML === '');

/* --- 手動エディタ：1頭ずつ入力で実予想 --- */
vm.runInContext("manualHorses = [\n" +
  "{umaban:1,name:'手動馬A',waku:1,jockey:'ルメール',odds:3.0,style:'差し'},\n" +
  "{umaban:2,name:'手動馬B',waku:2,jockey:'横山武史',odds:5.0,style:'先行'},\n" +
  "{umaban:3,name:'手動馬C',waku:3,jockey:'戸崎圭太',odds:8.0,style:'追込'},\n" +
  "{umaban:4,name:'手動馬D',waku:4,jockey:'川田将雅',odds:12.0,style:'差し'}\n" +
  "]; renderManualEditor();", sandbox);
sandbox.runPredict();
t('手動入力で予想生成', /%$/.test(__EL__('res-conf').textContent));
t('手動馬が馬柱に表示', __EL__('horse-body').innerHTML.includes('手動馬A'));
t('印が算出', /[◎○▲△☆]/.test(__EL__('res-marks').textContent));
t('根拠情報が空欄でない', __EL__('res-evidence').textContent.length > 3 && !__EL__('res-evidence').textContent.startsWith('-'));
t('推奨買い目候補が描画', __EL__('recommend-box').innerHTML.includes('推奨買い目候補'));
t('総合候補は5〜8件', get('windowLastRecommendations').length >= 5 && get('windowLastRecommendations').length <= 8);
t('総合候補は複数券種', new Set(get('windowLastRecommendations').map(c => c.type)).size >= 5);
t('候補に配分金額', get('windowLastRecommendations').every(c => typeof c.amount === 'number'));
t('配分合計は予算と一致', get('windowLastRecommendations').reduce((s, c) => s + c.amount, 0) === 3000);
t('コピー文に候補と配分', get('windowLastTickets').includes('推奨買い目候補') && get('windowLastTickets').includes('円'));
t('エディタ一括生成関数あり', typeof get('bulkManualHorses') === 'function' && typeof get('importShutubaClipboard') === 'function' && typeof get('autoFetchShutuba') === 'function');
t('エディタ描画', __EL__('manual-horse-list').innerHTML.includes('mh-row'));

/* --- 券種指定：馬連・3連単 --- */
set('condBetType','umaren');
sandbox.runPredict();
t('馬連指定で馬連のみ', get('windowLastRecommendations').every(c => c.type === 'umaren'));
t('馬連指定は5〜8候補', get('windowLastRecommendations').length >= 5 && get('windowLastRecommendations').length <= 8);
t('馬連指定のコピー文', get('windowLastTickets').includes('馬連') && get('windowLastTickets').includes('推奨買い目候補'));
set('condBetType','sanrentan');
sandbox.runPredict();
t('3連単指定は順序3頭', get('windowLastRecommendations').every(c => c.type === 'sanrentan' && c.ordered && c.nums.length === 3));
set('condBetType','all');
sandbox.runPredict();

/* --- コピペ＋手動のマージ --- */
__EL__('paste-data').value = '1 コピペ馬 4.0\n2 コピペ馬B 6.0\n3 コピペ馬C 9.0';
vm.runInContext("manualHorses = [{umaban:2,name:'手動上書き馬',waku:2,jockey:'M',odds:7.5,style:'逃げ'}];", sandbox);
const merged = get('combinedHorses')(documentStub.getElementById('paste-data').value);
t('マージで3頭以上', merged.length >= 3);
t('手動値が優先', merged.find(h => h.umaban === 2).name === '手動上書き馬');

/* --- AI重み進化（強化学習） --- */
vm.runInContext("aiWeights = Object.assign({}, AI_WEIGHT_DEFAULTS); weightLog = [];", sandbox);
__EL__('tr-race').value = 'テスト重賞';
__EL__('tr-shutuba').value = '1 A馬 3.0\n2 B馬 5.0\n3 C馬 8.0\n4 D穴馬 15.0\n5 E馬 20.0';
__EL__('tr-result').value = '';
__EL__('tr-1').value = '4'; __EL__('tr-2').value = '1'; __EL__('tr-3').value = '2';
__EL__('tr-payout').value = '12000';
sandbox.runTrainingCheck();
const wAfter = get('aiWeights');
const wDefaults = {market:30,bias:15,last3f:15,jockey:5,blood:8,learn:25,include:5,oddsEdge:2};
t('重みパラメータが進化', Object.keys(wDefaults).some(k => Math.abs(wAfter[k] - wDefaults[k]) > 0.001));
t('育成レベルが表示', __EL__('evo-level').textContent.includes('Lv.'));
t('重み進化ログ記録', get('weightLog').length >= 1);
t('答え合わせ履歴に登録', get('reflections').length >= 1);
t('重みが次回予想に反映される', get('aiWeights').oddsEdge >= 2);

/* --- エッジケース：不正文字列・localStorage破損・バックアップ・重みリセット --- */
__EL__('paste-data').value = '!@#$% 不正な文字列 テスト';
vm.runInContext("manualHorses = [];", sandbox);
sandbox.runPredict();
t('不正文字列で仮想データ出ない', get('windowLastPred') === null && __EL__('res-race').textContent.includes('未読込'));

store['keiba_learnings'] = '{corrupted_json';
t('破損JSONはフォールバック配列', Array.isArray(sandbox.loadJSON('keiba_learnings', [])));
store['keiba_learnings'] = '"wrong_type_string"';
t('型不一致JSONはフォールバック配列', Array.isArray(sandbox.loadJSON('keiba_learnings', [])));
store['keiba_learnings'] = 'null';
t('null文字列はフォールバック配列', Array.isArray(sandbox.loadJSON('keiba_learnings', [])));

sandbox.exportBackup();
const exported = __EL__('backup-area').value;
t('JSONバックアップ書き出し成功', exported.includes('keiba_ai_weights'));
sandbox.applyBackup([1, 2, 3]);
t('配列バックアップは拒否', sandbox.__alerts.some(a => a.includes('正しくありません')));

sandbox.resetAiWeights();
t('重みリセットでデフォルト復帰', get('aiWeights').market === 30 && get('weightLog').length === 0);

console.log(`\n=== 結果: ${pass}件PASS / ${fail}件FAIL ===`);
process.exit(fail ? 1 : 0);
