import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cash, controllerName, displayMap, errorText, message, preferredLanguage, setLanguage, strategyName, t, unit } from '../game/i18n.ts'
import { builtInMaps } from '../game/engine/maps.ts'
import { missions } from '../game/engine/campaign.ts'
import { networkBoard } from '../game/engine/network.ts'
import { roomAction } from '../server/rooms.ts'

afterEach(() => setLanguage('en'))

test('saved language takes precedence over the first supported browser language', () => {
  assert.equal(preferredLanguage('en', ['hr-HR']), 'en')
  assert.equal(preferredLanguage('hr', ['en-GB']), 'hr')
  assert.equal(preferredLanguage(null, ['de-DE', 'hr-BA', 'en']), 'hr')
  assert.equal(preferredLanguage('invalid', ['en-US', 'hr']), 'en')
  assert.equal(preferredLanguage(null, []), 'en')
  assert.equal(preferredLanguage(null, ['de']), 'en')
})

test('Croatian plurals distinguish the teens, and switching back restores English', () => {
  setLanguage('hr')
  assert.deepEqual([1, 2, 4, 5, 11, 12, 21, 22].map(n => unit(n, 'case')),
    ['gajba', 'gajbe', 'gajbe', 'gajbi', 'gajbi', 'gajbi', 'gajba', 'gajbe'])
  assert.equal(unit(24, 'round'), 'kruga')
  assert.equal(cash(-12345), '−12.345\u00a0$')
  assert.equal(strategyName('Market'), 'Tržište')
  assert.equal(t('Market'), 'Tržnica')
  assert.equal(errorText('Room not found or expired.'), 'Soba nije pronađena ili je istekla.')
  assert.equal(errorText('Market needs a supplier.'), 'Lokaciji „Market” nedostaje dobavljač.')
  setLanguage('en')
  assert.equal(t('New game'), 'New game')
  assert.equal(unit(2, 'case'), 'cases')
  assert.equal(cash(-12345), '−$12,345')
})

test('built-in labels and missions translate without changing map data or revealing demand', () => {
  setLanguage('hr')
  for (const map of builtInMaps().values()) {
    const original = structuredClone(map)
    const board = networkBoard(map)
    const localized = displayMap(board)
    assert.notEqual(localized.name, map.name)
    localized.sites.forEach((s, i) => {
      assert.notEqual(s.name, map.sites[i].name)
      assert.equal(s.id, map.sites[i].id)
      assert.deepEqual(s.demand, [])
    })
    assert.deepEqual(map, original)
    assert.deepEqual(board, networkBoard(original))
    board.name = 'New game'
    board.sites[0].name = 'History'
    assert.equal(displayMap(board).name, 'New game')
    assert.equal(displayMap(board).sites[0].name, 'History')
  }
  for (const { title, brief } of missions) {
    assert.notEqual(message(title), title)
    assert.notEqual(message(brief), brief)
  }
})

test('static menu and editor copy and room errors have Croatian translations', () => {
  setLanguage('hr')
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
  const editor = read('game/network-editor.ts').split('host.innerHTML = `')[1].split('`\n  const refreshText')[0]
  for (const markup of [read('game/index.html'), editor]) {
    const content = markup.replace(/<script[^>]*>[\s\S]*?<\/script>/g, '')
    for (const [, value, attribute] of content.matchAll(/>([^<>$`]+)<|(?:aria-label|title)="([^"]+)"/g)) {
      const key = (value ?? attribute).trim()
      if (key && /[a-z]/i.test(key) && !['Beergame', 'HR', 'EN', 'English', 'Hrvatski'].includes(key)) assert.notEqual(message(key), key)
    }
  }
  for (const file of ['server/rooms.ts', 'server/api.ts', 'server/live.ts', 'game/engine/network.ts']) {
    for (const [, key] of read(file).matchAll(/(?:RoomError\(\d+, |new Error\()'([^']+)'/g)) {
      assert.notEqual(errorText(key), key)
    }
  }
})

test('only approved viewers can localize bot history, even when a player uses a bot name', () => {
  const host = roomAction({ action: 'create', name: 'Lead', role: 'shop', settings: { map: 'river', rounds: 16, policy: 'Echo' } })
  const { code } = host
  const player = roomAction({ action: 'join', name: 'Echo AI', role: 'depot', code })
  const viewer = roomAction({ action: 'join', name: 'Guest', role: 'observer', code })
  const act = (who, action, extra = {}) => roomAction({ code, token: who.token, action, ...extra })
  assert.equal(act(host, 'start').botFrom, undefined)
  assert.equal(act(viewer, 'state').botFrom, undefined)
  act(host, 'access', { id: viewer.watchId, allow: true })
  act(player, 'order', { round: 1, quantity: 0 })
  act(player, 'leave')
  act(host, 'order', { round: 1, quantity: 0 })
  const state = act(viewer, 'state')
  setLanguage('hr')
  assert.equal(controllerName(state, 1, 'depot'), 'Echo AI')
  assert.equal(controllerName(state, 2, 'depot'), 'Računalo · Odjek')
  assert.equal(controllerName(state, 1, 'brewery'), 'Računalo · Odjek')
  assert.equal(act(host, 'state').botFrom, undefined)
  setLanguage('en')
  assert.equal(controllerName(state, 2, 'depot'), 'Echo AI')
})
