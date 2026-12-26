import type { Account } from './network-types.ts'
import { chainMap } from './maps.ts'
import { defaultRules } from './network.ts'
import { createSolo, type SoloGame, type SoloOptions } from './solo.ts'

interface Mission {
  title: string
  brief: string
  options: SoloOptions
  service: number
  budget: number
}

export const missions: Mission[] = [
  {
    title: 'The corner shop',
    brief: 'Regulars are bringing friends. Replace what sells, and watch for cases you already ordered.',
    options: { map: 'river', role: 'shop', rounds: 16, policy: 'Echo' },
    service: 60, budget: 550,
  },
  {
    title: 'A steady hand',
    brief: 'The shop needs a reliable wholesaler. Keep orders steady as your partners adjust to rising demand.',
    options: { map: 'river', role: 'wholesale', rounds: 16, policy: 'Planner' },
    service: 45, budget: 950,
  },
  {
    title: 'The long crossing',
    brief: 'A festival is coming to the harbor. Supply the market district from the distributor. Allow three rounds for resupply across the water.',
    options: { map: 'harbor', role: 'depot', rounds: 16, policy: 'Echo' },
    service: 50, budget: 1250,
  },
]

export function performanceFor(rows: ReturnType<SoloGame['results']>, role: SoloOptions['role']) {
  const requested = rows.reduce((sum, row) => sum + row.seats[role].incomingOrder, 0)
  const filled = rows.reduce((sum, row) => sum + row.seats[role].onTime, 0)
  const teamCost = Object.values(rows.at(-1)!.seats).reduce((sum, seat) => sum + seat.totalCost, 0)
  return { teamCost, service: requested ? Math.floor(100 * filled / requested) : null }
}

export function meetsGoal(mission: Mission, rows: ReturnType<SoloGame['results']>) {
  const { teamCost, service } = performanceFor(rows, mission.options.role)
  return service !== null && service >= mission.service && teamCost <= mission.budget
}

export interface Save {
  version: 2
  options: SoloOptions
  mission: number | null
  orders: number[]
}

// Rebuild from player decisions so a save cannot inject balances or bot state.
export function restore(save: Save) {
  if (save.version !== 2 || !Array.isArray(save.orders) || save.orders.length > 39) throw new Error('Invalid save')
  if (save.mission !== null && (!Number.isInteger(save.mission) || !missions[save.mission])) {
    throw new Error('Unknown mission')
  }
  const options = save.mission === null ? save.options : missions[save.mission].options
  const game = createSolo(options)
  save.orders.forEach((value, i) => game.submit(i + 1, value))
  return { game, options }
}

export function missionMap(index: number) {
  const { options } = missions[index]
  const network = chainMap(options.map)
  network.rules = { ...defaultRules, policy: options.policy }
  return network
}

export function missionScore(index: number, rows: Record<string, Account>[]) {
  const mission = missions[index]
  const role = mission.options.role
  const requested = rows.reduce((total, row) => total + row[role].demand, 0)
  const filled = rows.reduce((total, row) => total + row[role].onTime, 0)
  const service = requested ? Math.floor(100 * filled / requested) : null
  const teamCost = rows.reduce((total, row) =>
    total + Object.values(row).reduce((cost, site) => cost + site.operating, 0), 0)
  const passed = service !== null && service >= mission.service && teamCost <= mission.budget
  return { service, teamCost, passed }
}
