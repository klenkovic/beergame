import { flowBars } from './flow.ts'
import { missions, missionMap, missionScore } from './engine/campaign.ts'
import { goals } from './setup.ts'
import './network-game.css'
import { createNetworkMap } from './network-map.ts'
import { editNetwork } from './network-editor.ts'
import { checkDraft, defaultRules, exampleNetwork, networkBot } from './engine/network.ts'
import { networkSession } from './engine/network-solo.ts'
import type { LiveCommand, RoomState } from './protocol.ts'
import type { Account, Network } from './engine/network-types.ts'

const draftKey = 'beergame-network-draft-v1'
const gameKey = 'beergame-game-v3'
const progressKey = 'beergame-missions-v3'
const el = (id: string) => document.getElementById(id)!
const cash = (n: number) => (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('en-US')
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
const ordered = (a: Account) => a.orders ? sum(Object.values(a.orders)) : '—'
const instructions = `
  <p>Run one site and try to grow profit while filling orders. Starting stock and operating costs are set in game setup. The arrows show shipments. Orders travel in reverse.</p>
  <p><b>Reading your round.</b> Stock is ready to ship. Backorders are cases you owe. Pending cases are on order or in production. The green bars show how shipments used available stock and filled requests. Blue shows arrivals. Zero skips an order.</p>
  <p><b>Buying.</b> Split orders across suppliers. The price on screen is locked when you order. Suppliers receive requests next round. Add the shipping time on the arrow to find the earliest arrival. A brewery makes its own beer in two rounds for $2 per case.</p>
  <p><b>Selling.</b> Your new price applies next round. AI buyers keep their starting sale price. They reject offers above that price, prefer the lowest price plus $1 per round of lead time and split ties. Their strategy determines quantities. Market AI skips late deliveries.</p>
  <p><b>Retail demand.</b> Each shop repeats its own sequence. A price 25% above its starting price reduces demand by 25%, rounded to whole cases. Double the starting price means no new sales.</p>
  <p><b>Shortages.</b> Serve older requests first. Same-round customers share available stock in proportion to their orders. Backorders keep their original price.</p>
  <p><b>Profit.</b> A shipment earns the seller revenue and costs the buyer the same amount at dispatch. Production is charged at the next settlement. You pay the configured rates for stock and outstanding backorders at each settlement. Internal trades cancel out in team profit.</p>`

function table(columns: string[], rows: (string | number)[][]) {
  const wrap = document.createElement('div')
  wrap.className = 'scroller'
  wrap.tabIndex = 0
  const grid = document.createElement('table')
  const header = grid.createTHead().insertRow()
  for (const title of columns) {
    const th = document.createElement('th')
    th.textContent = title
    header.append(th)
  }
  const body = grid.createTBody()
  for (const row of rows) {
    const tr = body.insertRow()
    for (const value of row) tr.insertCell().textContent = String(value)
  }
  wrap.append(grid)
  return wrap
}

function historyTable(rows: Account[]) {
  return table(['Round', 'Price', 'Demand', 'Ordered', 'Received', 'Shipped', 'Stock', 'Owed', 'Pending',
    'Revenue', 'Supply', 'Operating', 'Profit', 'Total profit'],
  rows.slice().reverse().map(a => [a.round, cash(a.price), a.demand, ordered(a), a.received, a.shipped, a.stock, a.backlog,
    a.pending, cash(a.revenue), cash(a.purchases), cash(a.operating), cash(a.profit), cash(a.totalProfit)]))
}

type Game = ReturnType<typeof networkSession>
function results(host: HTMLElement, game: Omit<Game, 'save'>) {
  const rows = game.results()
  const sites = game.board.sites
  const end = rows.at(-1)!
  const team = sum(Object.values(end).map(a => a.totalProfit))
  host.innerHTML = `
    <div class="heading"><h1>Game results</h1><div class="nw-actions"><button id="nw-edit">Edit map</button><button id="nw-replay">Play again</button></div></div>
    <section class="card"><small>Team profit</small><h2>${cash(team)}</h2>
      <p>Internal sales cancel out. Team profit is retail sales less brewing, inventory and backorder costs.</p>
      <div id="nw-outcomes"></div>
    </section>
    <section class="card"><div class="spread"><h2>Demand and orders</h2><select id="nw-inspect" aria-label="Site history"></select></div>
      <p>Compare the shops’ combined demand with orders placed by the selected site. Look for large swings upstream after a small change in sales.</p>
      <div class="nw-key"><b>Retail demand</b><b>Site orders</b></div><div id="nw-chart"></div>
      <label class="nw-round">Round <output id="nw-selected-round" for="nw-round"></output>
        <input id="nw-round" type="range" min="1" max="${rows.length}" value="${rows.length}" aria-label="Compare sites in round"></label>
      <div id="nw-comparison"></div>
      <div id="nw-log"></div></section>`
  el('nw-outcomes').append(table(['Site', 'Cases sold', 'Backorders', 'Revenue', 'Supply', 'Operating', 'Profit'],
    sites.map(({ id, name }) => {
      const total = (key: 'shipped' | 'revenue' | 'purchases' | 'operating') => sum(rows.map(r => r[id][key]))
      return [name + (game.role === id ? ' (you)' : ''), total('shipped'), end[id].backlog, cash(total('revenue')),
        cash(total('purchases')), cash(total('operating')), cash(end[id].totalProfit)]
    })))
  const select = el('nw-inspect') as HTMLSelectElement
  for (const s of sites) select.add(new Option(s.name, s.id, false, s.id === game.role))
  const retail = rows.map(r => sum(sites.filter(s => s.kind === 'shop').map(s => r[s.id].demand)))
  const round = el('nw-round') as HTMLInputElement
  function compare() {
    const index = round.valueAsNumber - 1
    el('nw-selected-round').textContent = round.value
    el('nw-marker').setAttribute('transform', `translate(${index * 800 / (rows.length - 1)},0)`)
    el('nw-comparison').replaceChildren(table(
      ['Site', 'Demand', 'Ordered', 'Received', 'Shipped', 'Stock', 'Owed', 'Pending', 'Profit'],
      sites.map(({ id, name }) => {
        const a = rows[index][id]
        return [name, a.demand, ordered(a), a.received, a.shipped, a.stock, a.backlog, a.pending, cash(a.profit)]
      })))
  }
  round.oninput = compare
  function inspect() {
    const history = rows.map(r => r[select.value])
    const orders = history.slice(0, -1).map(a => Number(ordered(a)))
    const peak = Math.max(1, ...retail, ...orders)
    const points = (values: number[]) => values.map((n, i) => [i * 800 / (rows.length - 1), 140 - 135 * n / peak].join(',')).join(' ')
    el('nw-chart').innerHTML = `<span>${peak}</span><span>0</span>
      <svg viewBox="0 0 800 145" preserveAspectRatio="none" aria-label="Cases per round" role="img">
        <path stroke="var(--line)" d="M0 5H800 M0 72H800 M0 140H800"/>
        <path id="nw-marker" stroke="var(--pine)" stroke-width="2" d="M0 0V145"/>
        <polyline fill="none" vector-effect="non-scaling-stroke" stroke="var(--jade)" stroke-width="3" points="${points(orders)}"/>
        <polyline fill="none" vector-effect="non-scaling-stroke" stroke="var(--retail)" stroke-width="3" stroke-dasharray="6 4" points="${points(retail)}"/>
      </svg><div class="spread"><span>Round 1</span><span>Round ${rows.length}</span></div>`
    compare()
    const title = document.createElement('h3')
    title.textContent = select.selectedOptions[0].text + ' history'
    el('nw-log').replaceChildren(title, historyTable(history))
  }
  select.onchange = inspect
  inspect()
}

function playRound(host: HTMLElement, game: Omit<Game, 'save'>, refresh?: () => void) {
  const { board, role } = game
  const view = game.view()
  const a = view.history.at(-1)!
  const site = board.sites.find(s => s.id === role)!
  const brewery = site.kind === 'brewery' || board.sites.length === 1
  const rules = board.rules ?? defaultRules
  const name = (id: string) => board.sites.find(s => s.id === id)?.name ?? 'Local customers'
  host.innerHTML = `
    <div class="heading"><h1></h1><strong>Round ${a.round} / ${board.rounds}</strong></div>
    <div class="nw-layout">
      <div class="nw-map"><div id="nw-map"></div>
        <p>Arrows show shipping time. Orders take one additional round. Prices are per case.</p>
      </div>
      <form class="card" id="nw-form">
        <small>Your ${board.sites.length === 1 ? 'brewery and shop' : site.kind}</small><h2></h2>
        <div class="nw-metrics">${[['In stock',a.stock],['Backorders',a.backlog],['Pending',a.pending],['Demand',a.demand],['Received',a.received],['Shipped',a.shipped]].map(([label,n])=>`<div>${label}<b>${n}</b></div>`).join('')}</div>
        <div class="nw-actions"><button type="button" id="nw-explain">Explain round</button><button type="button" id="nw-hint">${brewery ? 'Production' : 'Order'} hint</button></div>
        <p id="nw-advice" role="status" hidden></p>
        <h3>${brewery ? 'Cases to brew' : 'Cases to order'}</h3>
        <div id="nw-sources"></div>
        <label id="nw-sale">Next sale price ($)<input type="number" min="1" max="99" required value="${a.price}"></label>
        <p id="nw-price-note"></p>
        <button class="primary" type="submit">Advance round →</button>
        <p id="nw-commit"></p>
      </form>
      <section class="card nw-books"><div class="spread"><h2>Sales this round</h2><b>Profit ${cash(a.profit)}</b></div>
        <div class="nw-flow">${flowBars(a.stock, a.backlog, a.pending, a.shipped, a.received)}</div>
        <div class="recap"><b>${a.shipped} shipped</b> · <b>${a.received} received</b></div>
        <div id="nw-buyers"></div>
        <div class="nw-metrics">${[['Revenue',a.revenue],[brewery?'Brewing':'Purchases',a.purchases],['Operating',a.operating]].map(([l,n])=>`<div>${l}<b>${cash(Number(n))}</b></div>`).join('')}</div>
        <div class="spread"><b>Total profit · ${cash(a.totalProfit)}</b><button id="nw-history">History</button></div>
      </section>
    </div><div id="nw-log" class="card" hidden></div>`
  host.querySelector('h1')!.textContent = board.name
  host.querySelector('#nw-form h2')!.textContent = site.name
  const flows: Record<string, number> = {}
  const orders: Record<string, number> = {}
  for (const [id, buyer] of Object.entries(a.buyers)) {
    flows[role + ':' + id] = buyer.shipped
    orders[role + ':' + id] = buyer.demand
  }
  for (const [id, source] of Object.entries(a.suppliers)) {
    flows[id + ':' + role] = source.received
    orders[id + ':' + role] = view.history.at(-2)?.orders?.[id] ?? 0
  }
  createNetworkMap(el('nw-map'), board, { selected: role, prices: view.prices, flows, orders })
  el('nw-buyers').append(table(['Customer', 'Demand', 'Shipped', 'Still owed'], Object.entries(a.buyers).map(
    ([id, b]) => [name(id), b.demand, b.shipped, b.backlog])))
  el('nw-log').append(historyTable(view.history))
  el('nw-history').onclick = () => {
    el('nw-log').hidden = !el('nw-log').hidden
    if (!el('nw-log').hidden) el('nw-log').scrollIntoView({ block: 'nearest' })
  }
  const sale = host.querySelector<HTMLInputElement>('#nw-sale input')!
  const controls = view.sources.map(source => {
    const label = document.createElement('label')
    const text = document.createElement('span')
    text.textContent = (brewery ? 'Production' : name(source.id)) + ' · ' + cash(source.price)
    const info = document.createElement('em')
    const due = a.round + source.delay
    info.textContent = `${a.suppliers[source.id].pending} pending · ` + (due > board.rounds ? 'After game ends' : 'Earliest R' + due)
    text.append(info)
    const input = document.createElement('input')
    input.type = 'number'
    input.inputMode = 'numeric'
    input.required = true
    input.min = '0'
    input.max = '9999'
    input.value = String(due > board.rounds ? 0 : view.history.at(-2)?.orders?.[source.id] ?? 0)
    label.append(text, input)
    el('nw-sources').append(label)
    return { input, source }
  })
  if (a.orders) {
    for (const { input, source } of controls) input.value = String(a.orders[source.id])
    sale.value = String(a.nextPrice)
  }
  function quote() {
    const price = sale.valueAsNumber
    const pct = Math.max(0, Math.round(100 * (2 - price / site.price)))
    el('nw-price-note').textContent = !sale.validity.valid ? 'Choose $1–$99.' : site.kind === 'shop'
      ? `At ${cash(price)}, expect ${pct}% of base demand. Starting price was ${cash(site.price)}.`
      : 'New orders use this price next round. Existing orders keep their price.'
    const total = sum(controls.map(c => c.input.valueAsNumber * c.source.price))
    el('nw-commit').textContent = !Number.isFinite(total) ? 'Enter a whole quantity.' : total
      ? cash(total) + (brewery ? ' charged next round' : ' ordered · paid as shipped')
      : brewery ? 'Skip brewing this round' : 'Skip ordering this round'
  }
  const advice = el('nw-advice')
  function showAdvice(text: string) {
    advice.hidden = advice.textContent === text && !advice.hidden
    advice.textContent = text
  }
  el('nw-explain').onclick = () => {
    const prior = view.history.at(-2)
    showAdvice(`You started with ${prior?.stock ?? rules.inventory} cases and received ${a.received}. You owed ${prior?.backlog ?? 0} and got ${a.demand} new requests. Shipping ${a.shipped} left ${a.stock} in stock and ${a.backlog} owed. ${a.pending} already ordered cases are still due. Stock cost ${cash(a.stock * rules.holding)} and backorders cost ${cash(a.backlog * rules.penalty)}.`)
  }
  el('nw-hint').onclick = () => {
    const plan = networkBot(view, 'Planner')
    const recommended = controls.map(({ source }) => {
      const quantity = a.round + source.delay > board.rounds ? 0 : plan.orders[source.id]
      return quantity + (brewery ? ' to brew' : ' from ' + name(source.id))
    })
    showAdvice('Planner suggests ' + recommended.join(', ') + '. It uses recent demand and lead time, counting stock plus pending cases minus backorders (' +
      (a.stock + a.pending - a.backlog) + '). Skip deliveries due after the last round.')
  }
  const form = el('nw-form') as HTMLFormElement
  if (!refresh) form.querySelector<HTMLButtonElement>('[type=submit]')!.textContent = a.orders ? 'Decision locked' : 'Submit decision'
  form.onkeydown = event => {
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault()
  }
  form.querySelector<HTMLButtonElement>('[type=submit]')!.onclick = event => {
    if (event.detail > 1) event.preventDefault()
  }
  form.oninput = quote
  quote()
  form.onsubmit = event => {
    event.preventDefault()
    const orders = Object.fromEntries(controls.map(c => [c.source.id, c.input.valueAsNumber]))
    game.submit(a.round, { orders, price: sale.valueAsNumber })
    refresh?.()
  }
}

export function renderNetworkRoom(host: HTMLElement, room: RoomState, send: (action: LiveCommand) => void) {
  const match = {
    board: room.settings.network!, role: room.you!,
    view: () => room.networkView!, results: () => room.networkLedger!,
    submit(round, decision) { send({ action: 'decision', round, decision }) },
  } satisfies Omit<Game, 'save'>
  if (room.phase === 'finished') {
    results(host, match)
    host.querySelector('.nw-actions')!.remove()
  } else playRound(host, match)
}

export function setupNetworks(dialog: (title: string, html: string) => void) {
  const host = el('network-workspace')
  const main = document.querySelector('main')!
  const resume = el('continue')
  let mission: number | null = null
  let unlocked = 0
  let draft = { network: exampleNetwork(), role: 's3' }
  let game: Game | undefined

  function warn(text: string) {
    const warning = el('network-warning')
    warning.hidden = false
    warning.textContent = text
  }
  function store(key: string, data: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(data))
    } catch {
      warn('Browser storage is unavailable. Keep this tab open to retain your changes.')
    }
  }
  function save(network: Network, role: string) {
    // An empty input during typing must not overwrite the last recoverable draft.
    try { checkDraft(network) } catch { return }
    draft = { network, role }
    store(draftKey, draft)
  }
  function describe() {
    resume.hidden = !game
    if (!game) return
    const { board, role } = game
    const view = game.view()
    resume.querySelector('b')!.textContent = view.finished ? 'View results' : 'Continue'
    resume.querySelector('em')!.textContent = (mission === null ? board.name : missions[mission].title) + ' · ' + board.sites.find(s => s.id === role)!.name +
      ' · Round ' + view.history.length + ' of ' + board.rounds
  }
  try {
    const raw = localStorage.getItem(draftKey)
    if (raw) {
      const loaded = JSON.parse(raw)
      checkDraft(loaded.network)
      draft = loaded
    }
  } catch {
    warn('The saved design could not be loaded. Showing the example network.')
  }
  try {
    for (const obsolete of ['beergame-solo-v2', 'beergame-network-game-v1', 'beergame-missions-v2']) {
      localStorage.removeItem(obsolete)
    }
    const progress = Number(localStorage.getItem(progressKey))
    if (Number.isInteger(progress) && progress >= 0 && progress <= missions.length) unlocked = progress
    const raw = localStorage.getItem(gameKey)
    if (raw) {
      const saved = JSON.parse(raw)
      mission = saved.mission ?? null
      if (mission !== null) {
        if (!Number.isInteger(mission) || !missions[mission] || mission > unlocked) throw new Error('Invalid mission.')
        saved.network = missionMap(mission)
        saved.role = missions[mission].options.role
      }
      game = networkSession(saved)
    }
    describe()
  } catch {
    warn('The saved match could not be restored. Your editor design is stored separately.')
  }

  function show(title: string) {
    main.hidden = true
    document.body.classList.remove('at-menu')
    el('net-page').hidden = false
    document.title = title + ' · Beergame'
    window.scrollTo(0, 0)
  }
  function saveGame() {
    store(gameKey, { ...game!.save(), mission })
  }
  function render() {
    if (!game) return
    show(game.board.name)
    describe()
    if (game.view().finished) {
      results(host, game)
      el('nw-replay').onclick = () => start(game!.save().network, game!.role, mission)
      if (mission !== null) {
        const { service, teamCost, passed } = missionScore(mission, game.results())
        const title = passed ? 'Mission complete' : 'Mission incomplete'
        host.querySelector('h1')!.textContent = title
        const score = document.createElement('p')
        score.textContent = `On-time service ${service === null ? '—' : service + '%'} · Team operating cost ${cash(teamCost)}. ${goals(mission)}`
        host.querySelector('.heading')!.after(score)
        if (passed) {
          unlocked = Math.max(unlocked, mission + 1)
          store(progressKey, unlocked)
          const next = mission + 1
          if (missions[next]) {
            const button = document.createElement('button')
            button.textContent = 'Next mission'
            button.onclick = () => startMission(next)
            host.querySelector('.nw-actions')!.append(button)
          } else host.querySelector('h1')!.textContent = 'Campaign complete'
        }
      }
      el('nw-edit').onclick = () => {
        const { network, role } = game!.save()
        if (JSON.stringify(network) !== JSON.stringify(draft.network) &&
            !window.confirm('Load the played map into the editor? This replaces the current draft. Saved presets stay unchanged.')) return
        save(network, role)
        editor()
      }
    } else {
      const current = game
      playRound(host, current, () => {
        saveGame()
        render()
      })
      if (mission !== null) {
        const banner = document.createElement('p')
        banner.className = 'nw-mission'
        banner.textContent = missions[mission].title + ' · ' + goals(mission)
        host.querySelector('.heading')!.after(banner)
      }
    }
  }
  function startMission(index: number) {
    return start(missionMap(index), missions[index].options.role, index)
  }
  function start(network: Network, role: string, index: number | null = null) {
    if (game && !game.view().finished && !window.confirm('Replace your current solo match?')) return false
    game = networkSession({ network, role, version: 2, decisions: [] })
    mission = index
    saveGame()
    render()
    return true
  }
  function editor() {
    show('Map editor')
    editNetwork(host, draft.network, draft.role, save, start)
  }
  el('network-editor').onclick = editor
  resume.onclick = render
  return {
    start, startMission,
    progress: () => unlocked,
    inProgress: () => !!game && !game.view().finished,
    active: () => !el('net-page').hidden,
    help: () => dialog('How to play', instructions),
    close() {
      el('net-page').hidden = true
      host.replaceChildren()
      main.hidden = false
    },
  }
}
