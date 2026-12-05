const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('內建題庫避免正解明顯偏長', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8');
  const match = source.match(/const questions\s*=\s*(\[[\s\S]*?\n\]);/);
  assert.ok(match, '找不到內建題庫');
  const questions = vm.runInNewContext(match[1]);
  assert.ok(questions.length > 0, '內建題庫不得為空');

  let uniquelyLongest = 0;
  let uniquelyLongestDistractor = 0;
  let uniquelyShortest = 0;
  let uniquelyShortestDistractor = 0;
  const excessiveGaps = [];
  for (const [index, question] of questions.entries()) {
    assert.equal(question.a.length, 4, `第 ${index + 1} 題應有四個選項`);
    assert.ok(Number.isInteger(question.correct) && question.correct >= 0 && question.correct < 4,
      `第 ${index + 1} 題的正解索引無效`);
    const correctLength = question.a[question.correct].length;
    const longestDistractor = Math.max(...question.a.filter((_, i) => i !== question.correct).map(option => option.length));
    if (correctLength > longestDistractor) uniquelyLongest++;
    const longest = Math.max(...question.a.map(option => option.length));
    if (correctLength < longest && question.a.filter(option => option.length === longest).length === 1) {
      uniquelyLongestDistractor++;
    }
    const shortest = Math.min(...question.a.map(option => option.length));
    if (question.a.filter(option => option.length === shortest).length === 1) {
      if (correctLength === shortest) uniquelyShortest++;
      else uniquelyShortestDistractor++;
    }
    if (correctLength - longestDistractor >= 7) excessiveGaps.push(index + 1);
  }
  assert.deepEqual(excessiveGaps, [], '正解不應比所有其他選項多出七個字元以上');
  assert.ok(uniquelyLongest / questions.length <= 0.19,
    `正解為唯一最長選項的比例過高：${uniquelyLongest}/${questions.length}`);
  assert.ok(uniquelyLongestDistractor / questions.length <= 0.22,
    `錯誤選項為唯一最長選項的比例過高：${uniquelyLongestDistractor}/${questions.length}`);
  assert.ok(uniquelyShortest / questions.length <= 0.13,
    `正解為唯一最短選項的比例過高：${uniquelyShortest}/${questions.length}`);
  assert.ok(uniquelyShortestDistractor / questions.length <= 0.34,
    `錯誤選項為唯一最短選項的比例過高：${uniquelyShortestDistractor}/${questions.length}`);
});
