import test from 'node:test'
import assert from 'node:assert/strict'
import { exampleNetwork } from '../game/engine/network.ts'
import { deletePreset, listPresets, savePreset } from '../game/network-presets.ts'

function browserStorage(t) {
  const values = new Map()
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      get length() { return values.size },
      key: i => [...values.keys()][i] ?? null,
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key),
    },
  })
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete globalThis.localStorage
  })
  return values
}

test('map presets save detached scenario data, support copies, and require explicit replacement', t => {
  browserStorage(t)
  const map = exampleNetwork()
  map.name = '  Lake District '
  map.rounds = 23
  map.sites[4].demand = [1, 0, 3]
  map.history = ['unused']
  map.sites[4].profit = 100
  assert.ok(savePreset(map))
  map.name = 'Alpha'
  map.sites[4].demand[0] = 33
  assert.ok(savePreset(map))
  const maps = listPresets()
  assert.deepEqual(maps.map(m => m.name), ['Alpha', 'Lake District'])
  assert.deepEqual(maps[1].sites[4].demand, [1, 0, 3])
  assert.equal(maps[1].rounds, 23)
  assert.equal(maps[1].history, undefined)
  assert.equal(maps[1].sites[4].profit, undefined)
  map.name = 'lake district'
  assert.equal(savePreset(map), false)
  assert.equal(listPresets()[1].sites[4].demand[0], 1)
  assert.ok(savePreset(map, true))
  assert.equal(listPresets()[1].sites[4].demand[0], 33)
  deletePreset('Lake District')
  assert.deepEqual(listPresets().map(m => m.name), ['Alpha'])
})

test('corrupt entries and incomplete drafts cannot mask or replace a playable preset', t => {
  const values = browserStorage(t)
  values.set('beergame-network-draft-v1', JSON.stringify(exampleNetwork()))
  const map = exampleNetwork()
  savePreset(map)
  map.name = 'Broken'
  savePreset(map)
  const key = [...values.keys()].at(-1)
  values.set(key, '{')
  assert.deepEqual(listPresets(), [exampleNetwork()])
  map.links = []
  values.set(key, JSON.stringify(map))
  map.name = 'Twin Rivers'
  assert.throws(() => savePreset(map, true))
  assert.deepEqual(listPresets(), [exampleNetwork()])
})
