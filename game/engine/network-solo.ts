import { advanceNetwork, networkBoard, networkBot, networkView, startNetwork } from './network.ts'
import type { Decision, Network } from './network-types.ts'

export interface NetworkSave {
  version: 2
  network: Network
  role: string
  decisions: Decision[]
}

export function networkSession(save: NetworkSave) {
  const { version, network, role, decisions } = save
  if (version !== 2 || !Array.isArray(decisions) || decisions.length >= network.rounds) throw new Error('Invalid network save.')
  let match = startNetwork(network)
  if (!network.sites.some(s => s.id === role)) throw new Error('Select your site.')
  const log: Decision[] = []
  function submit(round: number, decision: Decision) {
    const choices = Object.fromEntries(match.network.sites.map(({ id }) =>
      [id, id === role ? decision : networkBot(networkView(match, id), match.network.rules?.policy)]))
    match = advanceNetwork(match, round, choices)
    log.push(structuredClone(decision))
  }
  decisions.forEach((decision, i) => submit(i + 1, decision))
  return {
    role, submit,
    view: () => networkView(match, role),
    board: networkBoard(match.network),
    save: (): NetworkSave => structuredClone({ version, network: match.network, role, decisions: log }),
    results() {
      if (!match.finished) throw new Error('Finish the game before viewing other sites.')
      return structuredClone(match.history)
    },
  }
}
