// Exercise the repository's original engine without loading Meteor, Mongo or the UI.
// Only the synchronous operations used by BeerGame.js are emulated here.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const read = path => readFileSync(new URL('../../src/' + path, import.meta.url), 'utf8')
const source = read('server/BeerGame.js')
const preset = runInNewContext(read('dbData/GameSetupDefault.js') + '\ngameSetupDefaultData.setup')
export const roles = ['Retailer', 'Wholesaler', 'Distributor', 'Factory']

export function startGame(overrides = {}) {
  const { initDemand, ...gameSetup } = { ...structuredClone(preset), ...overrides }
  const game = {
    _id: 'example', gameAdmin: 'host', status: 'inProgress', currentRound: 0,
    players: roles.map(position => ({ position, playerId: position })),
    gameSetup, __initDemand: initDemand, numRounds: initDemand.length
  }
  const rounds = []
  let user = game.gameAdmin

  function findRound({ gameId, gameRound }) {
    assert.equal(gameId, game._id)
    return rounds[gameRound - 1]
  }

  const context = {
    Meteor: { userId: () => user },
    _: { find: (items, predicate) => items.find(predicate) },
    Game: {
      findOne({ _id }) {
        assert.equal(_id, game._id)
        return structuredClone(game)
      },
      update({ _id }, { $set, $inc }) {
        assert.equal(_id, game._id)
        if ($set) Object.assign(game, $set)
        if ($inc) game.currentRound += $inc.currentRound
        return 1
      }
    },
    GameRound: {
      insert(round) {
        assert.equal(round.gameRound, rounds.length + 1)
        // Mongo stores distinct subdocuments even when two seats share a JS object.
        rounds.push(JSON.parse(JSON.stringify(round)))
        return round.gameRound
      },
      findOne: query => structuredClone(findRound(query)),
      update(query, { $set }) {
        const round = findRound(query)
        for (const [path, value] of Object.entries($set)) {
          const [seat, field] = path.split('.')
          round[seat][field] = value
        }
        return 1
      }
    }
  }
  runInNewContext(source, context, { filename: 'BeerGame.js' })
  context.BeerGame.startGame(game._id)
  return {
    game, rounds,
    order(role, quantity) {
      user = role
      context.BeerGame.setOrder(game._id, quantity)
    }
  }
}

// Apply one scripted rule to all four seats, using only each seat's own information.
export function replay(policy) {
  const { game, rounds, order } = startGame()
  for (let i = 0; i < game.numRounds; i++) {
    for (const role of roles) order(role, policy(rounds[i]['data' + role]))
  }
  assert.equal(game.status, 'finished')
  assert.equal(rounds.length, game.numRounds)
  return rounds
}
