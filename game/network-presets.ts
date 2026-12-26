import { cleanNetwork } from './engine/network.ts'
import type { Network } from './engine/network-types.ts'

// Keep each design independent of draft autosaves, active games and other maps.
const prefix = 'beergame-network-preset-v1:'
const key = (name: string) => prefix + name.trim().toLowerCase()

export function listPresets(): Network[] {
  const maps: Network[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const id = localStorage.key(i)
      if (!id?.startsWith(prefix)) continue
      try {
        const network = cleanNetwork(JSON.parse(localStorage.getItem(id)!))
        if (key(network.name) === id) maps.push(network)
      } catch {
        // A damaged entry must not hide valid maps or prevent skirmish setup.
      }
    }
  } catch {
    // The browser may block storage. Built-in maps remain playable.
  }
  return maps.sort((a, b) => a.name.localeCompare(b.name))
}

export function savePreset(network: Network, replace = false) {
  const map = cleanNetwork(network)
  map.name = map.name.trim()
  const id = key(map.name)
  if (!replace && localStorage.getItem(id) !== null) return false
  localStorage.setItem(id, JSON.stringify(map))
  return true
}

export function deletePreset(name: string) {
  localStorage.removeItem(key(name))
}
