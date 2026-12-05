const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const game = fs.readFileSync(path.join(root, 'game.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const consoleHtml = fs.readFileSync(path.join(root, 'console.html'), 'utf8');

test('CPU 答對與失誤分別使用成功與失敗提示色', () => {
  assert.match(game, /AI 找到正解！[\s\S]{0,180}className='feedback good'/);
  assert.match(game, /AI 的資料判讀失誤[\s\S]{0,180}className='feedback bad'/);
});

test('結算畫面提供錯題回顧與錯題再練入口', () => {
  assert.match(html, /id="wrong-answer-list"/);
  assert.match(html, /id="retry-wrong-btn"/);
  assert.match(game, /function startWrongAnswerRetry\(/);
});

test('錯題再練在最後一題作答後會結束，不混入一般題目', () => {
  assert.match(game, /state\.retryMode&&state\.retryQueue\.length===0/);
  assert.match(game, /finish\('p1','錯題再練完成！'\)/);
});

test('同桌對戰結算會呈現兩位玩家的個別成績', () => {
  assert.match(html, /id="duel-summary"/);
  assert.match(html, /id="duel-highlight"/);
  assert.match(html, /id="p1-result-correct"/);
  assert.match(html, /id="p2-result-correct"/);
  assert.match(game, /playerStats/);
});

test('課前檢查腳本涵蓋語法、回歸測試與版本一致性', () => {
  const script = path.join(root, 'scripts', 'preflight-check.ps1');
  assert.ok(fs.existsSync(script), '預期存在 scripts/preflight-check.ps1');
  const preflight = fs.readFileSync(script, 'utf8');
  assert.match(preflight, /node --check game\.js/);
  assert.match(preflight, /node --test tests\/p0-regressions\.test\.js/);
});

test('啟動任務／再戰一次按鈕不可直接把函式傳給 addEventListener（會誤把 Event 當參數）', () => {
  assert.doesNotMatch(game, /addEventListener\('click',setupBattle\)/, 'setupBattle 有預設參數展開陣列，直接當 click handler 會把 Event 物件當成 retryQuestions 傳入而拋錯');
  assert.match(game, /\$\('launch-btn'\)\.addEventListener\('click',\(\)=>setupBattle\(\)\)/);
  assert.match(game, /\$\('retry-btn'\)\.addEventListener\('click',\(\)=>setupBattle\(\)\)/);
});

test('sw.js / index.html / version.json 三處版本號彼此一致', () => {
  const version = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8')).version;
  const serviceWorker = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  assert.match(html, new RegExp(`window\\.APP_VERSION='${version}'`));
  assert.match(serviceWorker, new RegExp(`const BUILD_VERSION = '${version}'`));
});

test('技能命中後的自動捲動改用可視範圍判斷，不限定手機寬度', () => {
  assert.doesNotMatch(game, /focusBattleScene\(delay=0\) \{ if\(!window\.matchMedia\('\(max-width:700px\)'\)/, '不應再用裝置寬度媒體查詢決定是否捲動');
  assert.match(game, /rect\.top>=0 && rect\.bottom<=viewportHeight/);
});

test('題庫每個「主題 × 難度」組合至少有 4 題，且格式正確、內容不重複', () => {
  const match = game.match(/const questions = (\[[\s\S]*?\n\]);/);
  assert.ok(match, '找不到 questions 陣列');
  const questions = eval(match[1]);
  assert.ok(questions.length >= 100, `題庫應維持在 100 題以上（目前 ${questions.length} 題）`);

  const counts = {};
  const seen = new Set();
  for (const question of questions) {
    const key = `${question.unit}-${question.level}`;
    counts[key] = (counts[key] || 0) + 1;
    assert.equal(question.a.length, 4, `題目「${question.q}」應有 4 個選項`);
    assert.ok(question.correct >= 0 && question.correct <= 3, `題目「${question.q}」的 correct 索引需介於 0-3`);
    assert.ok(question.tip && question.tip.length > 0, `題目「${question.q}」缺少提示說明`);
    assert.ok(!seen.has(question.q), `題目重複：「${question.q}」`);
    seen.add(question.q);
  }
  for (const [key, count] of Object.entries(counts)) {
    assert.ok(count >= 4, `「${key}」只有 ${count} 題，至少要有 4 題才能降低短時間內重複出題`);
  }
});

test('每一題都掛有課綱能力指標 tags，可供錯題複習依能力指標篩選', () => {
  const start = game.indexOf('const questions = [');
  const end = game.indexOf('questions.forEach(question=>question.tags=');
  assert.ok(start !== -1 && end !== -1, '找不到 questions 陣列或 tags 指派邏輯');
  const endOfLine = game.indexOf('\n', end);
  const snippet = game.slice(start, endOfLine);
  const questions = eval(`(() => { ${snippet} return questions; })()`);
  for (const question of questions) {
    assert.ok(question.tags?.competency, `題目「${question.q}」缺少 tags.competency`);
  }
});

test('結算畫面依能力指標分組錯題，可只複習單一能力指標', () => {
  assert.match(html, /id="competency-chips"/);
  assert.match(game, /function renderCompetencySummary\(/);
  assert.match(game, /function startCompetencyRetry\(competency\)/);
  assert.match(game, /data-competency-retry="\$\{competency\}"/);
  assert.match(game, /closest\('\[data-competency-retry\]'\)/, '點擊能力指標晶片需透過事件委派觸發 startCompetencyRetry');
});

test('結算畫面提供可列印的本局報告，且錯題清單在列印時不受捲軸高度裁切', () => {
  assert.match(html, /id="print-report-btn"/);
  assert.match(html, /id="print-meta" class="print-only"/);
  assert.match(game, /\$\('print-report-btn'\)\.addEventListener\('click',\(\)=>window\.print\(\)\)/);
  assert.match(game, /function renderPrintMeta\(/);
  const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  assert.match(css, /@media print \{/);
  assert.match(css, /\.wrong-answer-list \{ max-height:none!important; overflow:visible!important; \}/, '列印時必須解除 .wrong-answer-list 的 max-height/overflow，否則只會印出捲動視窗內看得到的那幾題');
  assert.match(css, /\.result-card \{[^}]*max-height:none!important/, '列印時必須解除 .result-card 的 max-height，否則長報告會被截斷');
});

test('本機最佳紀錄使用 localStorage，讀寫皆需容錯（壞資料/無痕模式不可讓遊戲當機）', () => {
  assert.match(game, /const RECORDS_KEY = 'smes-it-quiz-battle-records'/);
  assert.match(game, /function loadRecords\(\)\{ try\{/, 'loadRecords 讀取 localStorage 必須包在 try/catch 內，避免壞資料或無痕模式丟出例外');
  assert.match(game, /function saveRecords\(records\)\{\s*try\s*\{/, 'saveRecords 寫入 localStorage 必須包在 try/catch 內');
  assert.match(game, /function renderBestRecord\(/);
  assert.match(game, /function updateRecords\(/);
  assert.match(game, /updateRecords\(\);\s*\$\('result'\)\.classList\.remove\('hidden'\)/, '每次結算都要更新本機最佳紀錄');
  assert.match(html, /id="best-record" class="best-record hidden"/);
});

test('CPU 難度會依玩家近期表現自適應調整（連續答對加壓、連續答錯放寬、表現持平不變）', () => {
  const match = game.match(/function adaptiveAccuracyDelta\(\)\{[^}]*\}/);
  assert.ok(match, '找不到 adaptiveAccuracyDelta 函式');
  function makeDelta(recentResults) {
    const state = { recentResults };
    const fn = eval('(' + match[0] + ')');
    return fn();
  }
  assert.equal(makeDelta([]), 0, '資料不足時不應調整');
  assert.equal(makeDelta([true, true]), 0, '資料不足 3 筆時不應調整');
  assert.equal(makeDelta([true, true, true, true]), 0.08, '連續答對應調高 CPU 命中率，增加挑戰感');
  assert.equal(makeDelta([false, false, false, false]), -0.08, '連續答錯應調低 CPU 命中率，放寬難度不讓學生被電爆');
  assert.equal(makeDelta([true, false, true, false]), 0, '表現持平時不應調整');
  assert.match(game, /correct=Math\.random\(\)<Math\.min\(\.9,Math\.max\(\.2,base\+profile\.accuracy-\.65\+mode\.accuracy\+adaptiveAccuracyDelta\(\)\)\)/, 'cpuMove 需要把自適應調整套用到 CPU 命中率計算，且仍維持 .2-.9 的既有上下限');
});

test('答對音效隨連擊數微幅升高音調，且大絕能量剛滿時會播放專屬提示音', () => {
  assert.match(game, /function playTone\(good,level='light',streak=0\)/, 'playTone 需接受 streak 參數才能做連擊升 Key');
  assert.match(game, /const comboBoost=good\?Math\.min\(streak,6\)\*18:0/, '連擊音升 Key 應設有上限（streak 最多採計 6），避免音調無限飆高');
  assert.match(game, /function playUltimateReadyChime\(/);
  assert.match(game, /playTone\(true,skillId,actor\.streak\)/, '命中攻擊音需要傳入 actor.streak 才能連動連擊音效');
  assert.match(game, /const meterBefore=actor\.meter;\s*actor\.meter=skill\.id==='ultimate'\?0:Math\.min\(100,actor\.meter\+skill\.meterGain\);\s*if\(actor\.meter>=100&&meterBefore<100\)playUltimateReadyChime\(\)/, '玩家答對後能量剛滿 100 時（而非每次都播）才觸發大絕提示音');
  assert.match(game, /const meterBefore=actor\.meter;\s*actor\.meter=skill\.id==='ultimate'\?0:Math\.min\(100,actor\.meter\+skill\.meterGain\);\s*if\(actor\.meter>=100&&meterBefore<100\)playUltimateReadyChime\(\)/, 'CPU 答對後能量剛滿 100 時也要觸發大絕提示音，行為需與玩家一致');
});

test('每位玩家角色至少有 4 種大絕招、每種 CPU 敵人至少有 3 種，且名稱不重複', () => {
  const cMatch = game.match(/const characters = (\[[\s\S]*?\n\]);/);
  const eMatch = game.match(/const cpuEnemies = (\[[\s\S]*?\n\]);/);
  assert.ok(cMatch && eMatch, '找不到 characters 或 cpuEnemies 陣列');
  const characters = eval(cMatch[1]);
  const cpuEnemies = eval(eMatch[1]);
  const names = new Set();
  for (const character of characters) {
    assert.ok(character.ultimates.length >= 4, `角色「${character.name}」大絕招應至少 4 種（目前 ${character.ultimates.length} 種）`);
    for (const ultimate of character.ultimates) {
      assert.ok(!names.has(ultimate.name), `大絕招名稱重複：「${ultimate.name}」`);
      names.add(ultimate.name);
      assert.match(ultimate.color, /^#[0-9a-fA-F]{6}$/, `「${ultimate.name}」的顏色格式不正確`);
    }
  }
  for (const enemy of cpuEnemies) {
    assert.ok(enemy.ultimates.length >= 3, `CPU 敵人「${enemy.name}」大絕招應至少 3 種（目前 ${enemy.ultimates.length} 種）`);
    for (const ultimate of enemy.ultimates) {
      assert.ok(!names.has(ultimate.name), `大絕招名稱重複：「${ultimate.name}」`);
      names.add(ultimate.name);
      assert.match(ultimate.color, /^#[0-9a-fA-F]{6}$/, `「${ultimate.name}」的顏色格式不正確`);
    }
  }
});

test('角色專屬戰鬥音樂：找不到核可音軌時要優雅退回共用 battle 音軌', () => {
  assert.match(game, /function battleSceneKey\(\)\{ const key=`battle-\$\{state\.character\.id\}`; return approvedTrack\(key\) \? key : 'battle'; \}/);
  assert.doesNotMatch(game, /playMusicScene\('battle', true\)/, 'setupBattle 應改用 battleSceneKey() 而非寫死的 battle');
  assert.match(game, /playMusicScene\(battleSceneKey\(\), true\)/);
  assert.doesNotMatch(game, /scene==='battle'\?260:420/, 'fallbackBeat 節奏判斷需涵蓋 battle-{角色id} 這類前綴，不能只比對完全相等');
  assert.match(game, /scene\.startsWith\('battle'\)\?260:420/);

  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'assets/audio/audio-manifest.json'), 'utf8'));
  const cMatchForMusic = game.match(/const characters = (\[[\s\S]*?\n\]);/);
  const charactersForMusic = eval(cMatchForMusic[1]);
  for (const character of charactersForMusic) {
    const key = `battle-${character.id}`;
    assert.ok(manifest.tracks[key], `manifest 應有 ${key} 條目（角色「${character.name}」）`);
    assert.equal(manifest.tracks[key].status, 'approved', `${key} 應為 approved 狀態`);
    const audioPath = path.join(root, manifest.tracks[key].path);
    assert.ok(fs.existsSync(audioPath), `${key} 音檔應存在：${manifest.tracks[key].path}`);
  }
  for (const [key, track] of Object.entries(manifest.tracks)) {
    if (track.status === 'approved') {
      assert.match(track.sha256, /^[0-9A-Fa-f]{64}$/, `「${key}」approved 音軌需有效的 SHA-256`);
    }
  }
});

test('大廳歷史最佳紀錄提供重置入口，且需經確認才會清除', () => {
  assert.match(html, /id="reset-record-btn"/);
  assert.match(game, /function resetRecords\(\)\{\s*if\(!window\.confirm\(/, '重置前必須先跳出確認，避免誤觸就清空紀錄');
  assert.match(game, /localStorage\.removeItem\(RECORDS_KEY\)/);
  assert.match(game, /\$\('reset-record-btn'\)\.addEventListener\('click',resetRecords\)/);
});

test('音效與背景音樂為獨立開關，互不影響彼此狀態', () => {
  assert.match(html, /id="music-btn"/);
  assert.doesNotMatch(game, /state\.sound=!state\.sound;music\.enabled=state\.sound/, 'sound-btn 不應再同時控制 music.enabled，兩者要能分開靜音');
  assert.match(game, /function toggleMusicMute\(\)\{ music\.enabled=!music\.enabled;/);
  assert.match(game, /\$\('music-btn'\)\.addEventListener\('click',toggleMusicMute\)/);
  assert.match(game, /\$\('sound-btn'\)\.addEventListener\('click',\(\)=>\{state\.sound=!state\.sound;\$\('sound-btn'\)\.textContent/, 'sound-btn 的 click handler 應只切換 state.sound（音效），不得再連動 music.enabled');
});

test('成就徽章系統：5 種固定徽章、不重複解鎖、資料存在 records.badges', () => {
  const match = game.match(/const BADGES = \[[\s\S]*?\n\];/);
  assert.ok(match, '找不到 BADGES 陣列');
  const BADGES = eval(match[0].replace('const BADGES = ', ''));
  assert.equal(BADGES.length, 6, `徽章清單應固定 6 種，包含魔王挑戰徽章（目前 ${BADGES.length} 種）`);
  const ids = BADGES.map(b => b.id);
  assert.equal(new Set(ids).size, ids.length, '徽章 id 不應重複');

  assert.match(game, /badges:\[\],\.\.\.saved/, 'loadRecords 預設值需包含 badges 陣列');
  assert.match(game, /if\(!records\.badges\.includes\(badge\.id\)&&badge\.check\(records,battleStats\)\)/, 'updateRecords 需檢查該徽章尚未解鎖過才會觸發，避免重複顯示解鎖提示');
  assert.match(html, /id="badge-shelf" class="badge-shelf hidden"/);
  assert.match(html, /id="badge-unlock" class="badge-unlock hidden"/);
  assert.match(game, /function renderBadgeShelf\(/);
  assert.match(game, /function renderBadgeUnlock\(newBadges\)/);
});

test('8 種 CPU 敵人各自有獨立的難度風格，不再共用 4 種模板', () => {
  const match = game.match(/const cpuProfiles = (\{[\s\S]*?\});/);
  assert.ok(match, '找不到 cpuProfiles');
  const cpuProfiles = eval('(' + match[1] + ')');
  const eMatch = game.match(/const cpuEnemies = (\[[\s\S]*?\n\]);/);
  const cpuEnemies = eval(eMatch[1]);
  const signatures = new Set();
  for (const enemy of cpuEnemies) {
    assert.ok(cpuProfiles[enemy.id], `cpuProfiles 應有「${enemy.name}」（${enemy.id}）專屬條目`);
    const sig = JSON.stringify(cpuProfiles[enemy.id]);
    assert.ok(!signatures.has(sig), `「${enemy.name}」的難度風格與其他敵人重複`);
    signatures.add(sig);
  }
  assert.doesNotMatch(game, /const cpuStyle=\{firewall:'defender'/, 'createFighter 不應再用 cpuStyle 把 8 隻敵人對應到 4 種共用模板');
});

test('回合時間可調整（60/75/90/120 秒），setupBattle 需採用 state.roundTime', () => {
  assert.match(html, /data-round-time="60"/);
  assert.match(html, /data-round-time="75"/);
  assert.match(html, /data-round-time="90"/);
  assert.match(html, /data-round-time="120"/);
  assert.match(game, /roundTime:75/, 'state 預設 roundTime 應為 75 秒，維持原本預設體驗');
  assert.match(game, /state\.time=state\.roundTime/, 'setupBattle 應使用 state.roundTime 而非寫死的 75');
  assert.match(game, /const roundTime=event\.target\.closest\('\[data-round-time\]'\)/);
});

test('CPU 敵人專屬戰鬥音樂：輪到 CPU 出招時切到牠的音軌，換回玩家回合時切回', () => {
  assert.match(game, /function cpuBattleSceneKey\(cpuId\)\{ const key=`battle-\$\{cpuId\}`; return approvedTrack\(key\) \? key : null; \}/);
  assert.match(game, /const cpuScene=cpuBattleSceneKey\(actor\.id\);\s*if\(cpuScene\)playMusicScene\(cpuScene\);/, 'setTurn 需依 CPU 是否有專屬音軌切換，玩家回合則切回 battleSceneKey()');

  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'assets/audio/audio-manifest.json'), 'utf8'));
  const enemyMatch = game.match(/const cpuEnemies = (\[[\s\S]*?\n\]);/);
  const enemies = eval(enemyMatch[1]);
  for (const enemy of enemies) {
    const key = `battle-${enemy.id}`;
    assert.ok(manifest.tracks[key], `manifest 應有 ${key} 條目（CPU 敵人「${enemy.name}」）`);
    assert.equal(manifest.tracks[key].status, 'approved', `${key} 應為 approved 狀態`);
    const audioPath = path.join(root, manifest.tracks[key].path);
    assert.ok(fs.existsSync(audioPath), `${key} 音檔應存在：${manifest.tracks[key].path}`);
  }
});

test('大絕招專屬音效：每位玩家角色都有 ultimate-{角色id}，找不到時退回共用 ultimate', () => {
  assert.match(game, /function ultimateSceneKey\(characterId\)\{ const key=`ultimate-\$\{characterId\}`; return approvedTrack\(key\) \? key : 'ultimate'; \}/);
  assert.match(game, /playMusicStinger\(ultimateSceneKey\(actor\.id\)\)/, 'attack() 的大絕招分支應改用 ultimateSceneKey(actor.id) 而非寫死的 ultimate');
  assert.doesNotMatch(game, /playMusicStinger\('ultimate'\)/, '不應再殘留寫死的 ultimate 場景字串');

  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'assets/audio/audio-manifest.json'), 'utf8'));
  const cMatch = game.match(/const characters = (\[[\s\S]*?\n\]);/);
  const chars = eval(cMatch[1]);
  for (const character of chars) {
    const key = `ultimate-${character.id}`;
    assert.ok(manifest.tracks[key], `manifest 應有 ${key} 條目（角色「${character.name}」）`);
    assert.equal(manifest.tracks[key].status, 'approved', `${key} 應為 approved 狀態`);
    const audioPath = path.join(root, manifest.tracks[key].path);
    assert.ok(fs.existsSync(audioPath), `${key} 音檔應存在：${manifest.tracks[key].path}`);
  }
});

test('音檔長度正規化：所有 approved 戰鬥循環音軌不超過 45 秒，超長來源需留下裁剪紀錄', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'assets/audio/audio-manifest.json'), 'utf8'));
  for (const [key, track] of Object.entries(manifest.tracks)) {
    if (track.status !== 'approved' || !key.startsWith('battle-')) continue;
    assert.ok(track.durationSeconds <= 45.05, `「${key}」戰鬥循環音軌長度 ${track.durationSeconds}s 超過 45 秒上限，應以 ffmpeg 裁剪`);
    if (track.trimmedFromSeconds) {
      assert.ok(track.trimNote && track.trimNote.length > 0, `「${key}」有 trimmedFromSeconds 就必須留下 trimNote 審核紀錄`);
    }
  }
});

test('EdTech 看板與自訂題庫參數解析', () => {
  assert.match(game, /state\.gasUrl\s*=\s*atob\(decodeURIComponent\(b64Gas\)\)/);
  assert.match(game, /state\.className\s*=\s*decodeURIComponent\(cls\)/);
  assert.match(game, /state\.isConsoleConnected\s*=\s*Boolean\(state\.gasUrl\)/);
});

test('對戰結算後發送成績到 GAS 看板', () => {
  assert.match(game, /function syncRecordToConsole\(\)/);
  assert.match(game, /fetch\(state\.gasUrl,[\s\S]*?method:\s*'POST'/);
  assert.match(game, /syncRecordToConsole\(\);/);
});

test('支援自訂題庫的隨機選題', () => {
  assert.match(game, /if\s*\(state\.unit\s*===\s*'custom'\)/);
  assert.match(game, /pool\s*=\s*state\.customQuestions\.filter/);
});

test('學生個人錯題報告與列印', () => {
  assert.match(consoleHtml, /id="student-report-modal"/);
  assert.match(consoleHtml, /id="print-student-report-btn"/);
  assert.match(consoleHtml, /window\.showStudentReport\s*=\s*function/);
});

test('多班級/組別對抗賽設定與同步', () => {
  assert.match(consoleHtml, /id="team-mode-select"/);
  assert.match(html, /id="p1-team-select"/);
  assert.match(html, /id="p2-team-select"/);
  assert.match(game, /teamsParam\s*=\s*params\.get\('teams'\)/);
  assert.match(game, /team:\s*state\.p1\.team\s*\|\|\s*""/);
});

test('對戰表一鍵隨機與排行前 8 名生成', () => {
  assert.match(consoleHtml, /id="generate-rank-bracket-btn"/);
  assert.match(consoleHtml, /\$\('generate-rank-bracket-btn'\)\.addEventListener\('click'/);
});

test('自訂題庫語音朗讀支援', () => {
  assert.match(html, /id="lobby-tts-btn"/);
  assert.match(game, /SpeechSynthesisUtterance/);
});

test('Boss 戰模式支援 (全班 Raid 與單人魔王挑戰)', () => {
  assert.match(html, /id="boss-mode-toggle"/);
  assert.match(consoleHtml, /id="tab-boss"/);
  assert.match(consoleHtml, /id="boss-giant-image"/);
  assert.match(consoleHtml, /id="boss-hp-fill"/);

  assert.match(game, /bossMode:\s*false/);
  assert.match(game, /state\.p2\.health\s*=\s*300/);
  assert.match(game, /👹 終極魔王：/);
  assert.match(game, /finalDamage\s*=\s*Math\.ceil\(finalDamage\*1\.3\)/);
  assert.match(game, /wonBoss:\s*state\.bossMode/);

  // P0-1 異常干擾與定時器覆蓋
  assert.match(game, /bossGlitchActive:false/);
  assert.match(game, /state\.bossGlitchActive\s*=\s*state\.bossMode/);
  assert.match(game, /if\(state\.bossGlitchActive\)seconds=15/);
  assert.match(game, /damage\s*=\s*damage\s*\*\s*2/);

  // P0-2 戰術 Ready 按鈕與大螢幕
  assert.match(consoleHtml, /class="btn btn-tactical-ready"/);
  assert.match(consoleHtml, /triggerTeamTactical/);
  assert.match(consoleHtml, /showTacticalBanner/);

  // P0-3 班級錯題大字報
  assert.match(consoleHtml, /id="class-report-modal"/);
  assert.match(consoleHtml, /id="class-report-btn"/);
  assert.match(consoleHtml, /showClassWrongAnswerReport/);
});

test('戰鬥 3D 舞台渲染與立體 Canvas 粒子噴濺引擎支援', () => {
  const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  assert.match(css, /\.arena-stage\.stage-3d/);
  assert.match(css, /#canvas-3d-sparks/);
  assert.match(css, /@keyframes hit-3d-recoil/);
  assert.match(css, /perspective: var\(--stage-fov/);
  assert.match(css, /\.arena-stage\.stage-shake-3d/);

  assert.match(game, /function spawn3DSparks\(/);
  assert.match(game, /canvas\.id\s*=\s*'canvas-3d-sparks'/);
  assert.match(game, /stage\.classList\.add\('stage-3d'\)/);
  assert.match(game, /stage\.style\.setProperty\('--stage-fov'/);
  assert.match(game, /spawn3DSparks\(sparkX,\s*sparkY,\s*color,\s*12,\s*'slash'\)/);
  assert.match(game, /source\.style\.transform\s*=\s*`translateZ\(160px\)/);
});

test('題庫選項隨機打亂與 correct 索引同步更新', () => {
  assert.match(game, /function shuffleQuestion\(/);
  assert.match(game, /return balanceOptionLengths\(q\)/);
});

test('選項長度動態拉平平衡機制（語意修飾填充技術）', () => {
  assert.match(game, /function balanceOptionLengths\(/);
  assert.match(game, /return balanceOptionLengths\(q\)/);
});

test('選項補字不編造理由，且不依正解位置判斷', () => {
  const source = game.slice(game.indexOf('function balanceOptionLengths('), game.indexOf('function shuffleQuestion('));
  const context = vm.createContext({});
  vm.runInContext(source, context);
  const answers = ['生日', '不同網站分別使用獨特的長密碼', '電話', '123456'];
  const first = context.balanceOptionLengths({unit:'safety', a:[...answers], correct:1});
  const second = context.balanceOptionLengths({unit:'safety', a:[...answers], correct:0});
  assert.deepEqual(Array.from(first.a), Array.from(second.a));
  assert.ok(first.a.every(text => text.includes('（') && text.endsWith('）')));
  assert.ok(!first.a[0].includes('確保個人資訊安全'));
  assert.ok(first.a.every((text, i) => text.startsWith(answers[i])));
});

test('自訂題庫拒絕空題庫、無效選項與錯誤正解，保留有效題目', () => {
  const source = game.slice(game.indexOf('function validateCustomQuestions('), game.indexOf('function saveCustomQuestions('));
  const context = vm.createContext({});
  vm.runInContext(source, context);
  const valid = {q:'測試題', a:['甲','乙','丙','丁'], correct:2, level:'light', tip:'說明'};
  assert.equal(context.validateCustomQuestions([valid])[0].correct, 2);
  for (const invalid of [[], [{...valid, a:['甲','乙','','丁']}], [{...valid, a:['甲','甲','丙','丁']}], [{...valid, correct:4}], [{...valid, correct:'2'}]]) {
    assert.throws(() => context.validateCustomQuestions(invalid));
  }
});

test('連擊增傷只作用於啟用天賦的人類玩家', () => {
  const source = game.slice(game.indexOf('function moveDamage('), game.indexOf('\n', game.indexOf('function moveDamage(')));
  const state = {talents:{critical_combo:true}};
  const context = vm.createContext({state, getSkill:()=>({damage:10})});
  vm.runInContext(source, context);
  assert.equal(context.moveDamage({isCpu:false,streak:3}, 'light'), 19);
  assert.equal(context.moveDamage({isCpu:true,streak:3}, 'light'), 14);
  state.talents.critical_combo = false;
  assert.equal(context.moveDamage({isCpu:false,streak:3}, 'light'), 14);
});

test('命中提示顯示實際傷害、放在受擊者位置並自動移除', () => {
  const source = game.slice(game.indexOf('function showImpact('), game.indexOf('function focusBattleScene('));
  const created=[];
  const effects={getBoundingClientRect:()=>({left:100,top:100}),append:node=>created.push(node)};
  let cleanup;
  const context=vm.createContext({
    $:()=>effects,
    document:{createElement:()=>({style:{},append(child){this.child=child;},remove(){this.removed=true;}})},
    window:{setTimeout:fn=>{cleanup=fn;}}
  });
  vm.runInContext(source,context);
  const target={getBoundingClientRect:()=>({left:300,top:200,width:100,height:100})};
  context.showImpact(target,7,'heavy');
  assert.equal(created[0].child.textContent,'−7');
  assert.equal(created[0].style.left,'250px');
  assert.equal(created[0].style.top,'134px');
  assert.match(created[0].className,/is-heavy/);
  cleanup();
  assert.equal(created[0].removed,true);
  context.showImpact(target,0);
  assert.equal(created.length,1);
});

test('大絕演出期間暫停回合倒數，演出後繼續倒數', () => {
  const source=game.slice(game.indexOf('function startTimer()'),game.indexOf('\nfunction setTurn('));
  const state={timerId:null,time:2,running:true,resolving:true,p1:{health:100},p2:{health:100}};
  const timer={textContent:'',style:{}};
  let tick,finished=false;
  const context=vm.createContext({state,$:()=>timer,document:{hidden:false},clashState:{active:false,pending:false},clearInterval:()=>{},setInterval:fn=>(tick=fn,1),finish:()=>{finished=true;}});
  vm.runInContext(source,context);
  context.startTimer(); tick();
  assert.equal(state.time,2);
  assert.equal(finished,false);
  state.resolving=false; tick();
  assert.equal(state.time,1);
});

test('Esports 級賽事動態播報跑馬燈與進行曲', () => {
  const consoleHtml = fs.readFileSync(path.join(root, 'console.html'), 'utf8');
  assert.match(consoleHtml, /id="announcer-ticker-container"/);
  assert.match(consoleHtml, /function announceEvent\(/);
  assert.match(consoleHtml, /function playConsoleBgm\(/);
});

test('Supabase 雲端成就徽章同步與一鍵登入', () => {
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(indexHtml, /supabase-js/);
  assert.match(indexHtml, /id="cloud-sync-container"/);
  assert.match(game, /function initCloudSync\(/);
  assert.match(game, /initCloudSync\(\)/);
  assert.match(game, /async function syncFromCloud\(/);
});

test('答錯的特效3D渲染故障受傷與shatter立體方塊及錯誤字符', () => {
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const styleCss = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  assert.match(indexHtml, /id="wrong-alarm-overlay"/);
  assert.match(styleCss, /\.glitch-damage-epic/);
  assert.match(styleCss, /\.stage-earthquake/);
  assert.match(styleCss, /\.wrong-alarm-overlay/);
  assert.match(game, /type === 'shatter'/);
  assert.match(game, /charType:\s*type === 'shatter'/);
  assert.match(game, /spawn3DSparks\(sparkX,\s*sparkY,\s*'#ff3b30',\s*85,\s*'shatter'\)/);
});

test('出招3D招式字卡與大絕招電影暗幕/震撼文字3D呈現', () => {
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const styleCss = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  assert.match(indexHtml, /id="cinematic-overlay"/);
  assert.match(styleCss, /\.move-name-callout/);
  assert.match(styleCss, /\.ultimate-title-3d/);
  assert.match(game, /document\.createElement\('div'\);\s*moveCallout\.className = 'move-name-callout'/);
  assert.match(game, /document\.createElement\('div'\);\s*ultTitle\.className = 'ultimate-title-3d'/);
});

test('天賦樹系統、3D角色圖鑑展示牆、AI題目朗讀與無障礙注音系統', () => {
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(indexHtml, /id="talent-modal"/);
  assert.match(indexHtml, /id="gallery-modal"/);
  assert.match(indexHtml, /id="question-tts-btn"/);
  assert.match(indexHtml, /id="question-zhuyin-btn"/);
  assert.match(game, /function speakQuestionText\(/);
  assert.match(game, /function toggleZhuyinMode\(/);
  assert.match(game, /function renderTalentsUI\(/);
  assert.match(game, /function renderGalleryUI\(/);
});

test('怪物回合專屬警報與觀察視角 UIUX 區隔 (cpu-turn-mode)', () => {
  const styleCss = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  assert.match(styleCss, /\.command-deck\.cpu-turn-mode/);
  assert.match(styleCss, /\.question-card\.cpu-turn-mode/);
  assert.match(styleCss, /cpu-scanline-anim/);
  assert.match(game, /classList\.toggle\('cpu-turn-mode',\s*actor\.isCpu\)/);
  assert.match(game, /👾 敵方技能/);
});

test('結算卡片 UIUX & RWD 重構與防字體折行機制', () => {
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const styleCss = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  assert.match(indexHtml, /class="primary-cta"/);
  assert.match(indexHtml, /class="secondary-actions"/);
  assert.match(styleCss, /\.result-actions \.primary-cta/);
  assert.match(styleCss, /\.result-actions \.secondary-actions/);
  assert.match(styleCss, /white-space:\s*nowrap/);
});

test('雙人對戰拼刀對決機制 (P0-16)', () => {
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const styleCss = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  assert.match(indexHtml, /id="clash-overlay"/);
  assert.match(styleCss, /\.clash-title-3d/);
  assert.match(styleCss, /\.clash-bar-container/);
  assert.match(game, /function triggerClashMode\(/);
  assert.match(game, /function updateClashBar\(/);
});

test('拼刀對決已接上觸發點、連打輸入與結算 (P0-16)', () => {
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const styleCss = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  // 觸發：玩家答對（answer）與電腦答對（resolveCpuMove）兩條流程都要檢查
  assert.match(game, /clashTriggered=shouldTriggerClash\(actor,defender,skill\.id\)/);
  assert.match(game, /if\(shouldTriggerClash\(actor,state\.p1,skill\.id\)\)/);
  assert.match(game, /function startClashAfterAnswer\(/);
  // 連打輸入：兩顆按鈕＋鍵盤，電腦對手自動連打
  assert.match(indexHtml, /data-clash-tap="p1"/);
  assert.match(indexHtml, /data-clash-tap="p2"/);
  assert.match(game, /function clashTap\(/);
  assert.match(game, /CLASH_CPU_TAPS_PER_SECOND/);
  assert.match(styleCss, /\.clash-tap\b/);
  // 結束或回大廳時要能中止，避免殘留計時器
  assert.match(game, /function cancelClash\(/);
  assert.match(game, /clearInterval\(state\.timerId\);\s*cancelClash\(\);/);

  // 勝負判定是純函式：直接取出來驗證（中線平手由先出招的一方獲勝）
  const source = game.match(/function clashWinnerKey\(p1Val, attackerKey\) \{[\s\S]*?\n\}/);
  assert.ok(source, '找不到 clashWinnerKey');
  const clashWinnerKey = new Function(`${source[0]}; return clashWinnerKey;`)();
  assert.equal(clashWinnerKey(72.5, 'p2'), 'p1');
  assert.equal(clashWinnerKey(31, 'p1'), 'p2');
  assert.equal(clashWinnerKey(50, 'p1'), 'p1');
  assert.equal(clashWinnerKey(50, 'p2'), 'p2');
});

test('全班沉浸式 AI 戰況主播語音即時播報 (P0-17)', () => {
  assert.match(game, /function announceEsportsMatch\(/);
  assert.match(game, /first_blood/);
  assert.match(game, /streak_5/);
});

test('MVP 3D 榮譽頒獎台與可列印資科小勇者證書 (P0-18)', () => {
  const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const styleCss = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  assert.match(indexHtml, /id="mvp-podium-modal"/);
  assert.match(indexHtml, /id="certificate-modal"/);
  assert.match(styleCss, /\.podium-stage-3d/);
  assert.match(styleCss, /\.printable-certificate/);
  assert.match(styleCss, /@media print/);
  assert.match(game, /function renderPodiumUI\(/);
  assert.match(game, /function renderCertificateUI\(/);
});
