'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const { list, get } = require('../app/shows.js')

const first = ['命令行', 'K/DA', '心之钢', '真实伤害', '五杀乐队', '太空律动', '咖啡甜心', '小蜜蜂']
const second = [...first, '超级粉丝']
const expanded = [...second, '音乐大师', '执事乐队', '比特狂飙', '彼岸灵花']
const expected = { '16.21': first, '16.22': second, '16.23': expanded, '16.24': expanded }

test('四个已查证版本按演出名单开放，未上线的嘉宾和未知版本不继承规则', () => {
  for (const [patch, names] of Object.entries(expected)) {
    const shows = list(patch)
    assert.deepEqual(shows.map(s => s.name).sort(), [...names].sort())
    assert.equal(new Set(shows.map(s => s.id)).size, names.length)
    for (const show of shows) {
      assert.match(show.id, /^[a-z-]+$/)
      assert.match(show.tip, /^([^。]+)。$/)
      assert.deepEqual(get(patch, show.id), show)
    }
  }
  for (const patch of ['16.20', '16.25', '26.24', '16.24-event', '16.240', '', 16.24, null, undefined, ['16.24']]) {
    assert.deepEqual(list(patch), [])
    assert.equal(get(patch, 'kda'), null)
  }
  for (const id of [4, '4', 'K/DA', '音乐大师', 'unknown', '__proto__', null, undefined])
    assert.equal(get('16.24', id), null)
})

test('候选列数和额外选卡分开，只有音乐大师固定四列，额外强化需满足对应条件', () => {
  for (const patch of Object.keys(expected)) {
    const shows = list(patch)
    const four = shows.filter(s => Object.hasOwn(s, 'columns'))
    assert.deepEqual(four.map(s => [s.id, s.columns]),
      expected[patch] === expanded ? [['maestro', 4]] : [])
    const extra = shows.filter(s => Object.hasOwn(s, 'limit'))
    assert.deepEqual(extra.map(s => [s.id, s.limit]),
      patch === '16.21' ? [['kda', 5]] : [['kda', 5], ['superfans', 5]])
    assert.match(get(patch, 'kda').tip, /集齐 4 张明星卡/)
    assert.match(get(patch, 'command-line').tip, /每轮首次刷新.*升阶/)
    assert.match(get(patch, 'heartsteel').tip, /带贴纸/)
  }
  assert.equal(get('16.22', 'maestro'), null)
  assert.equal(get('16.21', 'superfans'), null)
})

test('16.23 的经验和锻造器调整不回填到旧版本，不展示未经证实的抽取概率', () => {
  assert.match(get('16.22', 'superfans').tip, /30%.*21 级/)
  for (const patch of ['16.21', '16.22']) assert.doesNotMatch(get(patch, 'true-damage').tip, /限 1 次/)
  for (const patch of ['16.23', '16.24']) {
    assert.match(get(patch, 'superfans').tip, /60%.*21 级/)
    assert.match(get(patch, 'true-damage').tip, /棱彩阶每队每局限 1 次/)
    assert.match(get(patch, 'debonair').tip, /额外金币/)
    for (const show of list(patch)) assert.doesNotMatch(show.tip, /升阶概率|必出|抽取率/)
  }
})

test('一局的选择不能改变共享规则，两种加载方式返回相同内容', () => {
  const snapshot = list('16.24')
  const edited = list('16.24')
  edited[0].tip = '临时改写'
  edited.pop()
  assert.deepEqual(list('16.24'), snapshot)
  const browser = {}
  vm.runInNewContext(fs.readFileSync(require.resolve('../app/shows.js'), 'utf8'), browser)
  for (const patch of Object.keys(expected)) {
    assert.deepEqual(structuredClone(browser.HexShows.list(patch)), list(patch))
    assert.deepEqual(structuredClone(browser.HexShows.get(patch, 'maestro')), get(patch, 'maestro'))
  }
})
