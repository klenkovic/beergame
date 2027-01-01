import type { RoomState } from './protocol.ts'
import { croatian } from './hr.ts'
import type { Network, Site, Strategy } from './engine/network-types.ts'
import { exampleNetwork } from './engine/network.ts'
import { roleNames } from './engine/maps.ts'
import { mapNames } from './engine/scenario.ts'

export type Language = 'en' | 'hr'
export function preferredLanguage(saved: string | null, languages: readonly string[]): Language {
  if (saved === 'en' || saved === 'hr') return saved
  for (const tag of languages) {
    const language = tag.split('-')[0].toLowerCase()
    if (language === 'en' || language === 'hr') return language
  }
  return 'en'
}

export let hr = false
export function setLanguage(language: Language) {
  hr = language === 'hr'
}

export function t(english: keyof typeof croatian): string {
  return hr ? croatian[english] : english
}

// Only use with authored messages, never arbitrary player names or imported text.
export function message(text: string) {
  return Object.hasOwn(croatian, text) ? t(text as keyof typeof croatian) : text
}

const plural = new Intl.PluralRules('hr')
const nouns = {
  round: ['krug', 'kruga', 'krugova'],
  case: ['gajba', 'gajbe', 'gajbi'],
  site: ['lokacija', 'lokacije', 'lokacija'],
  route: ['ruta', 'rute', 'ruta'],
  observer: ['promatrač', 'promatrača', 'promatrača'],
  player: ['igrač', 'igrača', 'igrača'],
}
export function unit(n: number, noun: keyof typeof nouns) {
  if (!hr) return noun + (n === 1 ? '' : 's')
  const form = plural.select(n)
  return nouns[noun][form === 'one' ? 0 : form === 'few' ? 1 : 2]
}

export function cash(n: number) {
  const value = Math.abs(n).toLocaleString(hr ? 'hr-HR' : 'en-US')
  return (n < 0 ? '−' : '') + (hr ? value + ' $' : '$' + value)
}

export function strategyName(strategy: Strategy) {
  return hr ? { Market: 'Tržište', Echo: 'Odjek', Overreact: 'Pretjerana reakcija', Planner: 'Planer' }[strategy] : strategy
}

export function controllerName(room: RoomState, round: number, id: string) {
  const name = room.controllers?.[round - 1]?.[id] ?? ''
  const first = room.botFrom?.[id]
  if (!hr || !first || round < first) return name
  const mode = room.slots.find(s => s.role === id)?.mode
  if (!mode || mode === 'closed' || mode === 'human' || mode === 'open') return name
  return 'Računalo · ' + strategyName(mode)
}

// Keep canonical names in the simulation, saves and room payloads.
const twinSites = Object.fromEntries(exampleNetwork().sites.map(site => [site.id, site.name]))
export function mapTitle(name: string) {
  return name === mapNames.river || name === mapNames.harbor || name === 'Twin Rivers' ? t(name) : name
}
export function siteName(board: Network, site: Site) {
  const defaults: Record<string, string> = board.terrain ? roleNames : twinSites
  if (!hr || defaults[site.id] !== site.name) return site.name
  const translated = message(site.name)
  // A custom site can already have the Croatian name of a built-in site.
  return board.sites.some(s => s.id !== site.id && s.name.trim().toLowerCase() === translated.toLowerCase())
    ? site.name : translated
}

export function displayMap(board: Network): Network {
  if (!hr) return board
  return {
    ...board, name: mapTitle(board.name),
    sites: board.sites.map(site => ({ ...site, name: siteName(board, site) })),
  }
}

// Register only the original static template, before inserting any dynamic content.
export function bindTemplate(root: HTMLElement) {
  const bindings: (() => void)[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    const original = node.data
    const key = original.trim()
    if (Object.hasOwn(croatian, key)) bindings.push(() => { node.data = original.replace(key, message(key)) })
  }
  for (const node of root.querySelectorAll('[title], [aria-label]')) {
    for (const attr of ['title', 'aria-label']) {
      const key = node.getAttribute(attr)
      if (key && Object.hasOwn(croatian, key)) bindings.push(() => node.setAttribute(attr, message(key)))
    }
  }
  const refresh = () => bindings.forEach(update => update())
  refresh()
  return refresh
}

export function setupLanguage(redraw: () => void) {
  const key = 'beergame-language'
  let saved = null
  try { saved = localStorage.getItem(key) } catch { /* Storage is optional. */ }
  const initial = preferredLanguage(saved, navigator.languages ?? [navigator.language])
  setLanguage(initial)
  document.documentElement.lang = initial
  const refresh = bindTemplate(document.body)
  for (const radio of document.querySelectorAll<HTMLInputElement>('input[name=language]')) {
    radio.checked = radio.value === initial
    radio.onchange = () => {
      const language = radio.value === 'hr' ? 'hr' : 'en'
      setLanguage(language)
      document.documentElement.lang = language
      try { localStorage.setItem(key, language) } catch { /* Keep the in-memory choice. */ }
      refresh()
      redraw()
    }
  }
}

export function errorText(error: string, board?: Network) {
  if (!hr) return error
  const needs = error.match(/^(.+) needs a (supplier|customer|complete route .+)\.$/)
  if (!needs) return message(error)
  const [, original, missing] = needs
  const site = board?.sites.find(site => site.name === original)
  const name = board && site ? siteName(board, site) : original
  if (missing === 'supplier') return `Lokaciji „${name}” nedostaje dobavljač.`
  if (missing === 'customer') return `Lokaciji „${name}” nedostaje kupac.`
  return `Lokacija „${name}” mora biti na putu od pivovare do trgovine. Ponovno otvori susjednu lokaciju ili zatvori ovu.`
}

// A language change redraws the same round. Preserve unsent choices and the
// round/site being inspected without submitting a decision or saving the game.
export function redrawRound(host: HTMLElement, render: () => void) {
  const inputs = () => [...host.querySelectorAll<HTMLInputElement>('input')]
  const values = inputs().map(input => input.value)
  const selections = [...host.querySelectorAll<HTMLSelectElement>('select[id]')].map(select => [select.id, select.value])
  const history = host.querySelector<HTMLElement>('#nw-log')?.hidden
  const advice = host.querySelector<HTMLElement>('#nw-advice:not([hidden])')?.dataset.source
  const scroll = window.scrollY
  render()
  for (const [id, value] of selections) {
    const select = document.getElementById(id) as HTMLSelectElement | null
    if (select && select.value !== value) {
      select.value = value
      select.dispatchEvent(new Event('change'))
    }
  }
  inputs().forEach((input, i) => {
    if (values[i] === undefined || input.value === values[i]) return
    input.value = values[i]
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const log = host.querySelector<HTMLElement>('#nw-log')
  if (log && history !== undefined) log.hidden = history
  if (advice) document.getElementById(advice)?.click()
  window.scrollTo(0, scroll)
}
