import { bindTemplate, displayMap, errorText, hr, mapTitle, siteName, t, unit } from './i18n.ts'
import { builtInMaps } from './engine/maps.ts'
import './network-editor.css'
import { cleanNetwork, exampleNetwork, retailDemand, validateNetwork } from './engine/network.ts'
import type { Kind, Network, Site } from './engine/network-types.ts'
import { createNetworkMap } from './network-map.ts'
import { deletePreset, listPresets, savePreset } from './network-presets.ts'

const types = { brewery: 'Brewery', depot: 'Depot', shop: 'Shop' } as const
const kinds = Object.keys(types) as Kind[]
const delayOptions = () => [1, 2, 3, 4].map(n => `<option value="${n}">${n} ${unit(n, 'round')}</option>`).join('')

function freePosition(sites: Site[], kind: Kind) {
  const preferred = { brewery: 12, depot: 50, shop: 88 }[kind]
  const positions = [12, 37, 63, 88].flatMap(x => [50, 17, 83].map(y => {
    const distance = Math.min(1, ...sites.map(site => Math.hypot((site.x - x) / 23, (site.y - y) / 30)))
    return { x, y, score: distance - Math.abs(preferred - x) / 300 }
  }))
  return positions.sort((a, b) => b.score - a.score)[0]
}

export function editNetwork(
  host: HTMLElement, initial: Network, initialRole: string,
  save: (network: Network, role: string) => void, play: (network: Network, role: string) => void,
) {
  let network = initial.sites.length ? structuredClone(initial) : exampleNetwork()
  let role = network.sites.find(s => s.id === initialRole)?.id ?? network.sites[0].id
  let selected = role
  let linking = false
  let source = ''
  let feedback = ''
  const undo: { network: Network; role: string; selected: string }[] = []
  host.innerHTML = `
    <div class="net-editor">
      <div class="ne-top">
        <h1>Map editor</h1>
        <div>
          <button id="net-undo">↶ Undo</button>
          <select id="net-restore" aria-label="Load built-in map"><option value="">Load built-in map…</option></select>
          <button id="net-import">Import</button>
          <button id="net-export">Export</button>
          <input type="file" id="net-file" hidden accept=".json,application/json">
        </div>
      </div>
      <div class="ne-library card">
        <label>Map name<input id="net-name" required maxlength="40"></label>
        <label>Rounds<input id="net-rounds" type="number" inputmode="numeric" min="2" max="100" required></label>
        <button id="net-save">Save preset</button>
        <label>Saved maps<select id="net-presets"></select></label>
        <button id="net-load">Load</button>
        <button id="net-delete">Delete</button>
        <p id="net-storage" role="status"></p>
      </div>
      <p id="net-file-error" class="ne-warning" role="alert"></p>
      <div class="ne-grid">
        <div class="ne-work">
          <div class="ne-tools">
            <div class="ne-add">${kinds.map(k => `<button id="net-add-${k}"></button>`).join('')}</div>
            <button id="net-connect" aria-pressed="false">
              <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="18" r="3"/><circle cx="19" cy="6" r="3"/><path d="M8 18h1q3 0 3-3V9q0-3 3-3h1"/></svg>
              Connect
            </button>
          </div>
          <div id="net-map"></div>
          <p id="net-tip" role="status"></p>
          <form id="net-route" class="card">
            <label>Supplier<select id="net-from" required></select></label>
            <label>Customer<select id="net-to" required></select></label>
            <label>Shipping<select id="net-delay"></select></label>
            <button id="net-add-link">Add route</button>
          </form>
          <details class="ne-guide">
            <summary>How to build a supply chain</summary>
            <p>Start with a brewery and a shop. Connect them directly or add depots between them. Each site must be on a path from a brewery to a shop. Routes can branch and merge but cannot loop.</p>
            <p>Orders travel against the arrows and take one round. Add the shipping delay to find the earliest delivery. With two rounds of shipping, a request in round 1 can arrive in round 4.</p>
            <p>Try raising one shop’s demand halfway through the game. Compare upstream orders with retail demand on the results chart. Do small changes grow as they travel toward the brewery?</p>
          </details>
        </div>
        <div class="ne-side card">
          <div class="ne-row"><h2>Site settings</h2><button id="net-remove">Remove site</button></div>
          <label>Selected site<select id="net-site"></select></label>
          <div class="ne-fields">
            <label>Name<input id="net-site-name" maxlength="24" required></label>
            <label>Price ($)<input id="net-price" type="number" inputmode="numeric" min="1" max="99" required></label>
          </div>
          <div id="net-shop">
            <label>Demand per round<textarea id="net-demand" rows="2" placeholder="4, 4, 8, 8"></textarea></label>
            <div id="net-bars" aria-hidden="true"></div>
            <p>Enter 1–100 case counts from 0 to 999, separated by commas. Each shop repeats its own pattern. One value gives steady demand at the starting price.</p>
          </div>
          <details class="ne-guide">
            <summary>How pricing and profit work</summary>
            <p>Set the starting sale price per case. Players can change it each round. The new price applies next round. Existing orders keep their price, even during shortages.</p>
            <div id="net-retail">
              <p>At a shop, raising the price by 25% cuts demand by 25%. Double the starting price and demand falls to zero. Quantities round to whole cases.</p>
              <label>Try a price ($) · preview only<input id="net-trial" type="number" min="1" max="99" inputmode="numeric" required></label>
              <p id="net-forecast" role="status"></p>
            </div>
            <p>AI buyers keep their own sale price fixed. They skip offers above that price. Market AI also skips deliveries due after the game ends. To compare suppliers they add $1 per round of lead time to the price and split ties. This comparison adds no actual charge.</p>
            <p>Sales earn revenue when shipped. Subtract purchases or brewing ($2 per case), then pay for stock and backorders every round. The default rates are $1 per case in stock and $2 per case owed. You can change them in skirmish setup.</p>
          </details>
          <div class="ne-links">
            <h2>Delivery routes</h2>
            <div id="net-links"></div>
          </div>
        </div>
      </div>
      <div class="ne-launch card">
        <p id="net-status" role="status"></p>
        <label>Play as<select id="net-role"></select></label>
        <button id="net-play" class="primary">Play skirmish →</button>
      </div>
    </div>`
  const refreshText = bindTemplate(host)
  const el = <T extends HTMLElement = HTMLElement>(key: string) => host.querySelector<T>('#net-' + key)!
  const select = (key: string) => el<HTMLSelectElement>(key)
  const input = (key: string) => el<HTMLInputElement>(key)
  const demand = el<HTMLTextAreaElement>('demand')
  const button = (key: string) => el<HTMLButtonElement>(key)
  const current = () => network.sites.find(s => s.id === selected)!
  const label = (id: string) => {
    const site = network.sites.find(s => s.id === id)
    return site && site.name.trim() ? siteName(network, site).trim() : t('Unnamed site')
  }

  function remember() {
    if (undo.length >= 50) undo.shift()
    undo.push({ network: structuredClone(network), role, selected })
  }

  function check() {
    const status = el('status')
    let valid = false
    try {
      validateNetwork(network)
      status.textContent = hr ? `${network.sites.length} ${unit(network.sites.length, 'site')} · ${network.links.length} ${unit(network.links.length, 'route')} · Ostalim lokacijama upravlja računalo.`
        : `${network.sites.length} sites · ${network.links.length} routes · AI runs the other sites.`
      valid = true
    } catch (reason) {
      status.textContent = reason instanceof Error ? errorText(reason.message, network) : t('Check your network settings.')
    }
    status.classList.toggle('ne-warning', !valid)
    button('save').disabled = button('play').disabled = button('export').disabled = !valid
    button('undo').disabled = !undo.length
    el('storage').textContent = valid
      ? t('Save a preset in this browser to use it in solo and multiplayer skirmishes. Change the name to save a copy.')
      : status.textContent
    el('storage').classList.toggle('ne-warning', !valid)
  }

  function persist() {
    save(structuredClone(network), role)
    check()
  }

  function hint() {
    const tip = el('tip')
    tip.classList.toggle('ne-warning', !!feedback)
    let instruction = t('Drag sites to move them. Select a site or route to edit it. Arrows show beer deliveries.')
    if (linking) instruction = t('Select a supplier, then its customer.')
    if (linking && source) instruction = hr ? `Odaberi kupca za lokaciju „${label(source)}”.` : `Select a customer for ${label(source)}.`
    tip.textContent = feedback || instruction
    button('connect').setAttribute('aria-pressed', String(linking))
  }

  function draw() {
    createNetworkMap(el('map'), displayMap(network), {
      selected, linking,
      onMove(id, x, y) {
        remember()
        selected = id
        current().x = x
        current().y = y
        changed()
      },
      onSelect(id) {
        if (linking && source) return addRoute(source, id)
        selected = id
        feedback = ''
        if (linking) {
          if (current().kind === 'shop') feedback = t('Select a brewery or depot to supply a customer.')
          else source = id
        }
        render()
      },
      onLink(index) {
        selected = network.links[index].from
        cancelLink()
        render()
        el('link-' + index).focus()
      },
    })
    hint()
  }

  function cancelLink() {
    linking = false
    source = feedback = ''
  }

  function changed() {
    cancelLink()
    render()
    persist()
  }

  function invalidRoute(from: string, to: string) {
    const target = network.sites.find(s => s.id === to)
    const seen = new Set<string>()
    function reachesSource(id: string): boolean {
      if (id === from) return true
      if (seen.has(id)) return false
      seen.add(id)
      return network.links.some(link => link.from === id && reachesSource(link.to))
    }
    if (!target || target.kind === 'brewery') return t('Choose a depot or shop to receive deliveries.')
    if (network.links.some(link => link.from === from && link.to === to)) return t('That route already exists. Select the route to edit its delay.')
    if (reachesSource(to)) return t('That would create a loop. Choose a different customer.')
    return ''
  }

  function addRoute(from: string, to: string) {
    feedback = invalidRoute(from, to)
    if (feedback) return hint()
    remember()
    network.links.push({ from, to, delay: Number(select('delay').value) })
    selected = from
    changed()
  }

  function routes() {
    const rows: HTMLElement[] = []
    network.links.forEach((link, index) => {
      if (selected !== link.from && selected !== link.to) return
      const row = document.createElement('div')
      const title = document.createElement('span')
      const incoming = link.to === selected
      title.textContent = incoming ? t('From ') + label(link.from) : t('To ') + label(link.to)
      const delay = document.createElement('select')
      delay.id = 'net-link-' + index
      delay.innerHTML = delayOptions()
      delay.value = String(link.delay)
      delay.setAttribute('aria-label', t('Shipping delay · ') + title.textContent)
      delay.onchange = () => {
        remember()
        link.delay = Number(delay.value)
        draw()
        persist()
      }
      const remove = document.createElement('button')
      remove.setAttribute('aria-label', t('Remove route · ') + title.textContent)
      remove.textContent = '×'
      remove.onclick = () => {
        remember()
        network.links.splice(index, 1)
        changed()
      }
      row.append(title, delay, remove)
      rows.push(row)
    })
    el('links').replaceChildren(...rows)
    if (!rows.length) el('links').textContent = t('No routes yet. Use Connect to add one.')
  }

  function customers() {
    const field = select('to')
    const from = select('from').value
    const preferred = current().kind === 'shop' ? selected : field.value
    const available = network.sites.filter(s => from && !invalidRoute(from, s.id))
    field.replaceChildren(...available.map(s => new Option(label(s.id), s.id, false, preferred === s.id)))
    if (!available.length) field.add(new Option(t('None left'), ''))
    field.disabled = button('add-link').disabled = !available.length
  }

  function lists() {
    for (const key of ['role', 'site']) {
      const field = select(key)
      const preferred = key === 'role' ? role : selected
      field.replaceChildren(...network.sites.map(s => new Option(
        label(s.id) + (key === 'site' ? ' · ' + t(types[s.kind]) : ''), s.id, false, preferred === s.id,
      )))
    }
    const suppliers = network.sites.filter(s => s.kind !== 'shop')
    const preferred = current().kind !== 'shop' ? selected : suppliers.find(s => !invalidRoute(s.id, selected))?.id
    select('from').replaceChildren(...suppliers.map(s => new Option(label(s.id), s.id, false, preferred === s.id)))
    customers()
  }

  function bars() {
    const values = current().demand
    const preview = values.slice(0, 100)
    const peak = Math.max(1, ...preview)
    el('bars').replaceChildren(...preview.map(n => {
      const bar = document.createElement('i')
      bar.style.height = 100 * n / peak + '%'
      return bar
    }))
  }

  function forecast() {
    const site = current()
    const trial = input('trial')
    const count = Math.min(network.rounds, 5)
    if (!trial.validity.valid || !input('price').validity.valid || !input('rounds').validity.valid || !site.demand.length) {
      el('forecast').textContent = t('Set the round count, demand and both prices to try a sale price.')
      return
    }
    const values = Array.from({ length: count }, (_, i) => retailDemand(site, i + 1, trial.valueAsNumber))
    el('forecast').textContent = hr ? `Pri cijeni od ${trial.value} $ potražnja po krugovima od 1. do ${count}. iznosila bi (u gajbama) ${values.join(', ')}.`
      : `At $${trial.value}, customers would request ${values.join(', ')} cases over the first ${count} rounds.`
  }
  input('trial').oninput = forecast

  function render() {
    lists()
    input('name').value = mapTitle(network.name)
    input('rounds').value = String(network.rounds)
    const site = current()
    input('site-name').value = siteName(network, site)
    input('price').value = String(site.price)
    demand.value = site.demand.join(', ')
    el('shop').hidden = site.kind !== 'shop'
    el('retail').hidden = site.kind !== 'shop'
    input('trial').value = String(site.price)
    forecast()
    button('remove').disabled = network.sites.length <= 1
    for (const kind of kinds) button('add-' + kind).disabled = network.sites.length >= 8
    bars()
    routes()
    draw()
    check()
  }

  for (const kind of kinds) {
    button('add-' + kind).onclick = () => {
      remember()
      let n = 1
      while (network.sites.some(s => s.id === 's' + n || s.name === t(types[kind]) + ' ' + n)) n++
      selected = 's' + n
      const { x, y } = freePosition(network.sites, kind)
      network.sites.push({ id: selected, name: t(types[kind]) + ' ' + n, kind, x, y,
        price: { brewery: 4, depot: 7, shop: 10 }[kind], demand: kind === 'shop' ? [4, 4, 8, 8] : [] })
      changed()
    }
  }
  button('remove').onclick = () => {
    remember()
    network.sites = network.sites.filter(s => s.id !== selected)
    network.links = network.links.filter(l => l.from !== selected && l.to !== selected)
    if (role === selected) role = network.sites[0].id
    selected = role
    changed()
  }
  button('undo').onclick = () => {
    const previous = undo.pop()
    if (!previous) return
    network = previous.network
    role = previous.role
    selected = previous.selected
    changed()
  }
  function loadDesign(design: Network) {
    remember()
    network = design
    role = selected = network.sites.find(s => s.kind === 'depot')?.id ?? network.sites[0].id
    changed()
  }
  const presets = select('presets')
  function refreshLibrary(name = '') {
    const maps = listPresets()
    presets.replaceChildren(...maps.map(m => new Option(mapTitle(m.name), m.name, false, m.name === name)))
    if (!maps.length) presets.add(new Option(t('No saved maps'), ''))
    presets.disabled = button('load').disabled = button('delete').disabled = !maps.length
  }
  refreshLibrary(network.name)
  button('save').onclick = () => {
    const name = network.name.trim()
    try {
      if (!savePreset(network)) {
        if (!window.confirm(hr ? `Zamijeniti spremljenu kartu „${mapTitle(network.name)}”? Za čuvanje obje karte promijeni naziv.` : `Replace the saved preset “${name}”? Change the map name to keep both.`)) return
        savePreset(network, true)
      }
      refreshLibrary(name)
      el('storage').classList.remove('ne-warning')
      el('storage').textContent = hr ? `Karta „${mapTitle(network.name)}” je spremljena. Odaberi je u pojedinačnoj igri ili pri otvaranju sobe.` : `Saved “${name}”. Choose it in Skirmish or when hosting a multiplayer room.`
    } catch {
      el('storage').classList.add('ne-warning')
      el('storage').textContent = t('Could not save this map in your browser. Export a file to keep a copy.')
    }
  }
  button('load').onclick = () => {
    const map = listPresets().find(m => m.name === presets.value)
    if (!map) {
      refreshLibrary()
      el('storage').textContent = t('This map is no longer available. Your draft is unchanged.')
      return
    }
    loadDesign(map)
    el('storage').textContent = hr ? `Učitana je karta „${mapTitle(map.name)}”. Gumb Poništi vraća prethodni nacrt.` : `Loaded “${map.name}”. Undo restores your previous draft.`
  }
  button('delete').onclick = () => {
    const name = presets.value
    if (!window.confirm(hr ? `Izbrisati kartu „${presets.selectedOptions[0].text}”? Nacrt i igre u tijeku ostaju sačuvani.` : `Delete “${name}” from saved maps? Your draft and active games will be kept.`)) return
    try {
      deletePreset(name)
      refreshLibrary()
      el('storage').textContent = hr ? 'Karta je izbrisana. Nacrt ostaje nepromijenjen.' : `Deleted “${name}”. Your draft is unchanged.`
    } catch {
      el('storage').textContent = t('Could not delete the map. Check browser storage permissions.')
    }
  }
  button('export').onclick = () => {
    const blob = new Blob([JSON.stringify(cleanNetwork(network), null, 2)], { type: 'application/json' })
    const anchor = document.createElement('a')
    anchor.href = URL.createObjectURL(blob)
    anchor.download = (network.name.replace(/[^a-z0-9]+/gi, '-').slice(0, 40) || 'network') + '.json'
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(anchor.href), 1000)
  }
  let fileError = ''
  button('import').onclick = () => input('file').click()
  input('file').onchange = async () => {
    const field = input('file')
    const file = field.files?.[0]
    if (!file) return
    field.value = ''
    const warning = el('file-error')
    fileError = warning.textContent = ''
    try {
      if (file.size > 64 * 1024) throw new Error('Choose a network JSON file up to 64 KB.')
      const data: Network = JSON.parse(await file.text())
      if (!host.contains(field)) return
      loadDesign(cleanNetwork(data))
    } catch (reason) {
      fileError = reason instanceof Error && reason.constructor === Error
        ? reason.message : 'Cannot read this file. Choose an exported network JSON file.'
      warning.textContent = errorText(fileError)
    }
  }
  const builtIns = builtInMaps()
  const restore = select('restore')
  function translateTools() {
    for (const kind of kinds) button('add-' + kind).textContent = '+ ' + t(types[kind])
    while (restore.length > 1) restore.remove(1)
    for (const [id, design] of builtIns) restore.add(new Option(mapTitle(design.name), id))
    const delay = select('delay')
    const value = delay.value || '1'
    delay.innerHTML = delayOptions()
    delay.value = value
  }
  translateTools()
  restore.onchange = () => {
    const design = builtIns.get(restore.value)
    if (design) loadDesign(structuredClone(design))
    restore.value = ''
  }
  button('connect').onclick = () => {
    const active = !linking
    cancelLink()
    linking = active
    draw()
  }
  select('from').onchange = customers
  el('route').onsubmit = event => {
    event.preventDefault()
    addRoute(select('from').value, select('to').value)
  }
  select('site').onchange = () => {
    selected = select('site').value
    cancelLink()
    render()
  }
  select('role').onchange = () => {
    remember()
    role = select('role').value
    persist()
  }
  for (const key of ['name', 'site-name', 'price', 'demand', 'rounds']) {
    const field = key === 'demand' ? demand : input(key)
    let editing = false
    field.onblur = () => { editing = false }
    field.oninput = () => {
      if (!editing) remember()
      editing = true
      if (key === 'name') network.name = field.value
      if (key === 'rounds') network.rounds = input('rounds').valueAsNumber || 0
      if (key === 'site-name') {
        current().name = field.value
        lists()
        draw()
      }
      if (key === 'price') {
        current().price = input('price').valueAsNumber || 0
        input('trial').value = field.value
        draw()
      }
      if (key === 'demand') {
        const parts = field.value.split(',', 101).map(p => p.trim())
        current().demand = parts.length <= 100 && parts.every(p => /^\d{1,3}$/.test(p)) ? parts.map(Number) : []
        bars()
      }
      forecast()
      persist()
    }
  }
  button('play').onclick = () => play(structuredClone(network), role)
  render()
  return () => {
    refreshText()
    translateTools()
    refreshLibrary(presets.value)
    feedback = ''
    input('name').value = mapTitle(network.name)
    input('site-name').value = siteName(network, current())
    el('file-error').textContent = errorText(fileError)
    const from = select('from').value
    const to = select('to').value
    lists()
    select('from').value = from
    customers()
    select('to').value = to
    routes()
    draw()
    forecast()
    check()
  }
}
