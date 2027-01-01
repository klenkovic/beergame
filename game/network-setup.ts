import { displayMap, errorText, hr, mapTitle, strategyName, t, unit } from './i18n.ts'
import { activeNetwork, cleanNetwork, defaultRules, routeProblem, singleChain, strategies } from './engine/network.ts'
import { builtInMaps } from './engine/maps.ts'
import type { Network, Strategy } from './engine/network-types.ts'
import { createNetworkMap } from './network-map.ts'
import { listPresets } from './network-presets.ts'

// Imported files may use the same site IDs as the two viewing roles.
export const siteOption = (id: string) => id === 'director' || id === 'observer' ? 'site:' + id : id

// Both skirmish forms work on a copy. The preset never changes during setup.
export function networkSetup(map: HTMLSelectElement, role: HTMLSelectElement, host: HTMLFieldSetElement, solo = false) {
  const designs = builtInMaps()
  map.replaceChildren()
  function group(title: string, maps: Map<string, Network>) {
    if (!maps.size) return
    const list = document.createElement('optgroup')
    list.label = title
    for (const [key, network] of maps) {
      designs.set(key, network)
      list.append(new Option(mapTitle(network.name) + ' · ' + network.sites.length + ' ' + unit(network.sites.length, 'site'), key))
    }
    map.append(list)
  }
  group(t('Built-in maps'), designs)
  group(t('Saved maps'), new Map(listPresets().map((n, i) => ['network-' + (i + 1), n])))
  let network: Network | undefined
  const closed = new Set<string>()
  const seat = () => role.value === 'director' ? '' : role.value.replace(/^site:/, '')
  function playable(source: Network) {
    return activeNetwork(source, source.sites.map(s => s.id).filter(id => !closed.has(id)))
  }
  function preview() {
    if (!network || host.disabled) return
    const selected = seat()
    closed.delete(selected)
    const board = playable(network)
    if (solo) {
      for (const [index, site] of network.sites.entries()) {
        const active = board.sites.find(s => s.id === site.id)
        const job = !active ? (hr ? 'zatvoreno' : 'closed') : board.sites.length === 1 ? t('brewery and shop') : t(active.kind)
        role.options[index].text = site.name + ' · ' + job
      }
      for (const box of host.querySelectorAll<HTMLInputElement>('[type=checkbox]')) {
        box.checked = !closed.has(box.value)
        box.disabled = box.value === selected
      }
      for (const input of host.querySelectorAll<HTMLInputElement>('[data-shop]')) {
        const shop = singleChain(network) ? board.sites.find(s => s.kind === 'shop') : board.sites.find(s => s.id === input.dataset.shop)
        input.parentElement!.hidden = input.disabled = !shop
        if (shop) input.parentElement!.firstChild!.textContent = shop.name + (hr ? ` · ${shop.price} $ po gajbi` : ` · at $${shop.price} per case`)
      }
      const problem = errorText(routeProblem(board))
      role.setCustomValidity(problem)
      host.querySelector('.preset-slots summary')!.textContent = (hr ? 'Aktivne lokacije · ' : 'Active sites · ') + board.sites.length + (hr ? ' od ' : ' of ') + network.sites.length
      host.querySelector('[role=status]')!.textContent = problem
    }
    createNetworkMap(host.querySelector<HTMLElement>('.preset-preview')!, board, {
      selected,
      onSelect(id) {
        role.value = siteOption(id)
        role.dispatchEvent(new Event('change'))
      },
    })
  }
  function load() {
    closed.clear()
    role.setCustomValidity('')
    const design = designs.get(map.value)
    network = design && displayMap(design)
    host.hidden = host.disabled = !network
    host.replaceChildren()
    if (!network) return false
    const rounds = network.rounds
    const initial = singleChain(network)?.[0].id ?? network.sites.find(s => s.kind === 'depot')?.id ?? network.sites[0].id
    role.replaceChildren(...network.sites.map(s => new Option(s.name + ' · ' + t(s.kind), siteOption(s.id), false, initial === s.id)))
    host.innerHTML = `
      <div class="preset-map">
        <div class="preset-preview"></div>
        <p>${t('Click a site to play it. Arrows show shipping time in rounds. Orders take one extra round.')}</p>
        <details class="skirmish-rules"><summary>${t('Stock, costs and AI')}</summary>
          <label>${t('Computer players')}<select class="bot-strategy"></select></label>
          <p class="strategy-info"></p>
          <div class="rates">
            <label>${t('Initial stock')}<input data-rate="inventory" type="number" min="0" max="9999" required></label>
            <label>${t('Stock cost ($)')}<input data-rate="holding" type="number" min="0" max="9999" required></label>
            <label>${t('Backorder ($)')}<input data-rate="penalty" type="number" min="0" max="9999" required></label>
          </div>
          <p>${t('Costs apply per case at the end of each round.')}</p>
        </details>
      </div>
      <div class="preset-rules">
      <label>${t('Game length (2–100 rounds)')}<input class="preset-rounds" type="number" min="2" max="100" required></label>
      <div class="preset-header"><b>${t('Shop demand')}</b><button type="button" class="preset-reset">${t('Reset defaults')}</button></div>
      <p>${t('Enter 1–100 values per shop, separated by commas. Patterns repeat. Higher retail prices reduce demand. Changes apply only to this game.')}</p></div>`
    if (solo) {
      const section = document.createElement('details')
      section.className = 'preset-slots'
      section.innerHTML = '<summary></summary><p></p><div></div>'
      section.querySelector('p')!.textContent = singleChain(network)
        ? t('Neighbors trade directly across closed sites. The endpoints handle brewing and retail.')
        : t('Closing a site removes its routes. Keep a complete path for every site.')
      for (const site of network.sites) {
        const label = document.createElement('label')
        const box = document.createElement('input')
        box.type = 'checkbox'
        box.value = site.id
        box.onchange = () => {
          if (box.checked) closed.delete(site.id)
          else closed.add(site.id)
          preview()
        }
        label.append(box, site.name)
        section.querySelector('div')!.append(label)
      }
      const issue = document.createElement('p')
      issue.setAttribute('role', 'status')
      host.querySelector('.preset-map')!.append(section, issue)
    }
    const defaults = network.rules ?? defaultRules
    const strategy = host.querySelector<HTMLSelectElement>('.bot-strategy')!
    const descriptions = {
      Market: t('Replace demand and skip deliveries due after the last round.'),
      Echo: t('Order the same quantity customers requested this round.'),
      Overreact: t('Add the full backlog to this round’s demand.'),
      Planner: t('Estimate demand during resupply, accounting for stock, pending orders and backlog.'),
    }
    strategy.replaceChildren(...strategies.map(s => new Option(strategyName(s), s)))
    function explain() {
      host.querySelector('.strategy-info')!.textContent = descriptions[strategy.value as Strategy]
    }
    strategy.onchange = explain
    const rates = host.querySelectorAll<HTMLInputElement>('[data-rate]')
    for (const field of rates) field.oninvalid = () => { host.querySelector<HTMLDetailsElement>('.skirmish-rules')!.open = true }
    const length = host.querySelector<HTMLInputElement>('.preset-rounds')!
    const rules = host.querySelector('.preset-rules')!
    const fields = network.sites.filter(s => s.kind === 'shop').map(shop => {
      const label = document.createElement('label')
      label.textContent = shop.name + (hr ? ` · ${shop.price} $ po gajbi` : ` · at $${shop.price} per case`)
      const input = document.createElement('input')
      input.required = true
      input.maxLength = 600
      input.dataset.shop = shop.id
      input.oninput = () => {
        const parts = input.value.split(',').map(p => p.trim())
        const valid = parts.length <= 100 && parts.every(p => /^\d{1,3}$/.test(p))
        input.setCustomValidity(valid ? '' : t('Enter 1–100 whole numbers from 0 to 999, separated by commas.'))
      }
      label.append(input)
      rules.append(label)
      return { input, shop }
    })
    function reset() {
      length.value = String(rounds)
      strategy.value = defaults.policy
      explain()
      for (const field of rates) field.value = String(defaults[field.dataset.rate as keyof typeof defaults])
      for (const { input, shop } of fields) {
        input.value = shop.demand.join(', ')
        input.setCustomValidity('')
      }
    }
    const restore = host.querySelector<HTMLButtonElement>('.preset-reset')!
    // Keep the permanent step on copies of River Town with its original schedule.
    const original = designs.get('river')!.sites[0].demand
    if (network.terrain === 'river' && fields.length === 1 && fields[0].shop.demand.join() === original.join()) {
      let automatic = true
      const input = fields[0].input
      input.addEventListener('input', () => { automatic = false })
      length.oninput = () => {
        if (automatic && length.validity.valid) {
          input.value = Array.from({ length: length.valueAsNumber }, (_, i) => original[Math.min(i, original.length - 1)]).join(', ')
        }
      }
      restore.addEventListener('click', () => { automatic = true })
    }
    restore.onclick = reset
    reset()
    preview()
    return true
  }
  role.addEventListener('change', preview)
  function read() {
    if (!network) throw new Error(t('Choose a map.'))
    const game = cleanNetwork(designs.get(map.value)!)
    const rate = (name: string) => host.querySelector<HTMLInputElement>(`[data-rate="${name}"]`)!.valueAsNumber
    game.rules = {
      inventory: rate('inventory'), holding: rate('holding'), penalty: rate('penalty'),
      policy: host.querySelector<HTMLSelectElement>('.bot-strategy')!.value as Strategy,
    }
    game.rounds = host.querySelector<HTMLInputElement>('.preset-rounds')!.valueAsNumber
    for (const input of host.querySelectorAll<HTMLInputElement>('[data-shop]')) {
      game.sites.find(s => s.id === input.dataset.shop)!.demand = input.value.split(',').map(Number)
    }
    return playable(game)
  }
  return { load, read, seat }
}
