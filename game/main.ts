import { flowBars } from './flow.ts'
import '@fontsource-variable/nunito'
import { setupNetworks } from './network-game.ts'
import { setupTheme } from './theme.ts'
import { mapNames, sitesFor } from './engine/scenario.ts'
import { missions, performanceFor } from './engine/campaign.ts'
import { roleNames as labels } from './engine/maps.ts'
import { setupForm } from './setup.ts'
import { setupOnline } from './online.ts'
import { createBoard, createPreview } from './board.ts'
import { planOrder, type Role, type SoloOptions, type SoloGame } from './engine/solo.ts'

const shapes = {
  network: 'M3 9h6v6H3zM15 3h6v6h-6zM15 15h6v6h-6zM9 12h3V6h3m-3 6v6h3',
  home: 'M3 10l9-7 9 7v11h-7v-7h-4v7H3z',
  flag: 'M5 22V3m0 1c5-5 9 4 15 0v10c-6 4-10-5-15 0',
  help: 'M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20M9 9a3 3 0 1 1 5 2.3q-2 1-2 2.7m0 3h.01',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  close: 'M5 5l14 14M19 5 5 19',
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  history: 'M3 4v6h6M3 10a9 9 0 1 1 1 7M12 7v5l3 2',
  box: 'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
  backlog: 'M5 2h14M5 22h14M7 2v5l5 5-5 5v5M17 2v5l-5 5 5 5v5M8 6h8m-8 12h8',
  truck: 'M5 17H2V5h12v12H9M14 9h4l4 5v3h-2M14 17h2M7 20a2 2 0 1 1 .01 0M18 20a2 2 0 1 1 .01 0',
  cost: 'M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20M15 8h-4a2 2 0 1 0 0 4h2a2 2 0 1 1 0 4H9m3-10v2m0 8v2',
  list: 'M9 5H5v16h14V5h-4M9 3h6v4H9zM9 11h6m-6 5h4',
  incoming: 'M12 2v12m-5-5 5 5 5-5M3 13v7h18v-7',
}

function icon(name: keyof typeof shapes, size = 20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${shapes[name]}"/></svg>`
}
document.querySelectorAll<HTMLElement>('[data-icon]').forEach((el) => {
  el.innerHTML = icon(el.dataset.icon as keyof typeof shapes)
})

function portrait(role: Role) {
  const buildings = {
    shop: '<path fill="#fffdf3" d="M5 16h30v18H5z"/><path fill="#76bfb1" d="M9 21h8v13H9zm12 0h10v8H21z"/><path fill="#ec7652" d="M3 14 7 6h26l4 8v2q-4 6-9 0-4 6-8 0-4 6-8 0-4 6-9 0Z"/><path fill="#fffdf3" d="M13 6h5l-1 8h-6ZM22 6h5l2 8h-6Z" stroke="none"/>',
    wholesale:
      '<path fill="#e69f4c" d="M3 12 20 4l17 8v22H3z"/><path fill="#fffdf3" d="M10 15h20v19H10Z"/><path d="M10 21h20m-20 6h20"/>',
    depot:
      '<path fill="#56ad9b" d="M3 9h21v20H3z"/><path fill="#ffb748" d="M24 15h8l5 8v6H24Z"/><circle fill="#fff" cx="10" cy="30" r="4"/><circle fill="#fff" cx="30" cy="30" r="4"/>',
    brewery:
      '<path fill="#d77c53" d="M26 3h6v21h-6Z"/><path fill="#f3a955" d="M4 35V17l10-6v8l11-6v7l11-6v21Z"/><path d="M9 26h4m5 0h4m5 0h4"/>',
  }
  return `<svg aria-hidden="true" width="44" height="44" viewBox="0 0 40 40" stroke="#173f34" stroke-linejoin="round" stroke-width="2.2">${buildings[role === 'market' ? 'shop' : role === 'freight' || role === 'port' ? 'depot' : role === 'storage' ? 'wholesale' : role]}</svg>`
}
const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const form = element<HTMLFormElement>('order')
const input = element<HTMLInputElement>('quantity')
const modal = element<HTMLDialogElement>('modal')
const money = (value: number) => '$' + value.toLocaleString('en-US')
let options: SoloOptions = { map: 'river', role: 'shop', rounds: 16, policy: 'Echo' }
let game: SoloGame | undefined
let roles = sitesFor(options.map)
let boardKey: string | undefined
let board: Awaited<ReturnType<typeof createBoard>> | undefined
let chartObserver: ResizeObserver | undefined
let drawChart: (() => void) | undefined
let rooms: ReturnType<typeof setupOnline> | undefined
setupTheme(dark => {
  if (rooms && document.body.classList.contains('at-menu')) paintMenu(dark)
  rooms?.refreshTheme()
  board?.setNight(dark)
  drawChart?.()
})

function openDialog(title: string, html: string, wide = false) {
  element('modal-title').textContent = title
  element('content').innerHTML = html
  modal.classList.toggle('wide', wide)
  modal.showModal()
}
element('close').onclick = () => modal.close()
const networks = setupNetworks(openDialog)
element('help').onclick = () =>
  document.body.classList.contains('at-menu') || networks.active() || rooms?.playingNetwork() ? networks.help() : openDialog(
    'How to play',
    `
  <p>Run the ${labels[options.role].toLowerCase()} with your team. Cases move from the ${labels[roles.at(-1)!].toLowerCase()} to customers. Orders travel in reverse. Keep total supply chain costs low while meeting demand.</p>
  <p><b>Each round</b>, deliveries arrive and your site ships as many cases as possible. Unfilled requests carry over as backorders. You pay ${money(options.tuning?.holding ?? 1)} per case in stock and ${money(options.tuning?.penalty ?? 2)} per backorder every round.</p>
  <p><b>Choose how many cases to order.</b> Enter zero to skip ordering and advance the round. Resupply takes at least ${game?.view().leadTime ?? 2} rounds. The ${labels[roles.at(-1)!].toLowerCase()} produces cases in two rounds.</p>
  <p><b>Pending</b> includes cases you’ve already ordered that haven’t arrived. Ordering them again can turn a small shortage into a surge upstream.</p>
  <p>After ${options.rounds} rounds, compare your orders with customer demand and see how your team did.</p>`,
  )

function mountBoard() {
  const key = [options.map, ...roles].join('/')
  if (boardKey === key) return
  board?.destroy()
  board = undefined
  boardKey = key
  const host = element('board')
  host.setAttribute('aria-label', `${mapNames[options.map]}. Cases travel from ${[...roles].reverse().map(id => labels[id]).join(' to ')}. Orders travel in reverse.`)
  // A slow renderer initialization must not replace a more recently chosen map.
  const layer = document.createElement('div')
  layer.style.height = '100%'
  host.replaceChildren(layer)
  createBoard(layer, options.map, roles).then(scene => {
    if (!host.contains(layer)) {
      scene.destroy()
      return
    }
    board = scene
    scene.setNight(document.documentElement.hasAttribute('data-dark'))
    if (!game) return
    const view = game.view()
    const seat = view.history.at(-1)!
    if (!view.finished) scene.update(options.role, view.round, seat.arrived, seat.shipped, view.history.at(-2)?.order)
  }).catch(() => {
    if (!host.contains(layer)) return
    boardKey = undefined
    layer.textContent = 'Map unavailable. You can play using the round report.'
  })
}

function paintMenu(dark: boolean) {
  const host = element('menu-landscape')
  const key = options.map + dark
  if (host.dataset.key === key) return
  createPreview(host, options.map, sitesFor(options.map), undefined, dark)
  host.dataset.key = key
}

function showMenu() {
  networks.close()
  chartObserver?.disconnect()
  drawChart = undefined
  document.body.classList.add('at-menu')
  document.title = 'Beergame'
  paintMenu(document.documentElement.hasAttribute('data-dark'))
  const resume = element('continue')
  const room = rooms?.savedCode()
  element('resume-room').hidden = !room
  element('resume-room').querySelector('em')!.textContent = room ? 'Room ' + room : ''
  element('online').hidden = !!room
  const continuing = networks.inProgress()
  resume.classList.toggle('primary', !room && continuing)
  element('new').classList.toggle('primary', !room && !continuing)
  const unlocked = networks.progress()
  element('campaign').querySelector('em')!.textContent = unlocked
    ? `${unlocked} of ${missions.length} missions complete` : `Play through ${missions.length} missions`
  window.scrollTo(0, 0)
}
element('home').onclick = showMenu
element('resume-room').onclick = () => rooms?.resume()

function present() {
  document.body.classList.remove('at-menu')
  chartObserver?.disconnect()
  drawChart = undefined
  roles = options.active ?? sitesFor(options.map)
  document.title = mapNames[options.map] + ' · Beergame'
  document.querySelector('.heading h1')!.textContent = mapNames[options.map]
  element('results').hidden = true
  element('play').hidden = false
  element('role').textContent = labels[options.role]
  const position = roles.indexOf(options.role)
  const route = element('neighbors')
  route.hidden = roles.length === sitesFor(options.map).length
  route.textContent = [
    position === roles.length - 1 ? 'Produces here' : 'Orders from ' + labels[roles[position + 1]],
    'ships to ' + (position === 0 ? 'customers' : labels[roles[position - 1]]),
  ].join(' · ')
  element('portrait').innerHTML = portrait(options.role)
  const producing = options.role === roles.at(-1)
  element('order-label').textContent = producing ? 'Cases to produce' : 'Cases to order'
  element('hint').textContent = producing ? 'Production hint' : 'Order hint'
  input.value = String(game!.view().history.at(-2)?.order ?? 4)
  mountBoard()
  render()
  window.scrollTo(0, 0)
}

element('campaign').onclick = () => newGame(true)
element('new').onclick = () => newGame(false)
function newGame(campaign: boolean) {
  openDialog('New game', '')
  setupForm(labels, networks.progress(), index => {
    if (networks.startMission(index)) modal.close()
  }, (network, role) => {
    if (networks.start(network, role)) modal.close()
  })
  if (campaign) element('campaign-tab').click()
}

function table(columns: string[], rows: (string | number)[][]) {
  return `<div class="scroller" tabindex="0"><table><thead><tr>${columns.map((c) => `<th>${c}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((row) => `<tr>${row.map((v) => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
}
element('history').onclick = () => {
  const rows = game!
    .view()
    .history.map((s, i) => [
      i + 1,
      s.incomingOrder,
      s.arrived,
      s.shipped,
      s.inventory,
      s.backlog,
      s.pending,
      s.order ?? '—',
      money(s.cost),
    ])
  openDialog(
    labels[options.role] + ' history',
    table(
      ['Round', 'Demand', 'Received', 'Shipped', 'Stock', 'Backlog', 'Pending', 'Ordered', 'Cost'],
      rows.reverse(),
    ),
    true,
  )
}
function balance(symbol: 'box' | 'backlog' | 'truck' | 'cost', label: string, value: string | number, debt = false) {
  const meaning = {
    box: 'Cases left after shipping',
    backlog: 'Cases you still owe',
    truck: 'Ordered but not yet received',
    cost: 'Your cost so far',
  }[symbol]
  return `<div class="${debt ? 'debt' : ''}"><dt><i>${icon(symbol)}</i><span>${label}<em>${meaning}</em></span></dt><dd>${value}</dd></div>`
}
function activity(symbol: keyof typeof shapes, label: string, value: number) {
  return `<div><dt><i>${icon(symbol, 25)}</i>${label}</dt><dd>${value} <span>${value === 1 ? 'case' : 'cases'}</span></dd></div>`
}

function roundFacts() {
  const { history, round } = game!.view()
  const seat = history.at(-1)!
  const prior = history.at(-2)
  const opening = prior?.inventory ?? seat.inventory + seat.shipped - seat.arrived
  const owed = prior?.backlog ?? 0
  const requested = owed + seat.incomingOrder
  const available = opening + seat.arrived
  const supplier = options.role === roles.at(-1) ? 'production' : labels[roles[roles.indexOf(options.role) + 1]]
  const customer = options.role === roles[0] ? 'Customers' : labels[roles[roles.indexOf(options.role) - 1]]
  return { seat, prior, round, opening, owed, requested, available, supplier, customer }
}

function renderFlow() {
  const { seat } = roundFacts()
  element('flow').innerHTML = flowBars(seat.inventory, seat.backlog, seat.pending, seat.shipped, seat.arrived)
  element('summary').innerHTML = `<b>${seat.shipped} shipped</b> · <b>${seat.arrived} received</b> · ${money(seat.cost)}`
}

element('explain').onclick = () => {
  const { seat, prior, round, opening, owed, requested, available, supplier, customer } = roundFacts()
  const received = options.role === roles.at(-1) ? 'finished production' : `arrived from the ${supplier}`
  const waiting = options.role === roles.at(-1) ? 'still in production' : 'still due from your supplier, including cases waiting to ship'
  const holding = options.tuning?.holding ?? 1
  const penalty = options.tuning?.penalty ?? 2
  openDialog(`Round ${round} explained`, `
    <p><b>Stock</b> is what you can ship. You started with ${opening} cases and ${seat.arrived} ${received}.</p>
    <div class="math">${opening} + ${seat.arrived} received = ${available} available</div>
    <p><b>Demand</b> is what your customer asked for this round. ${customer} requested ${seat.incomingOrder} cases. You already owed ${owed} from earlier rounds.</p>
    <div class="math">${owed} owed + ${seat.incomingOrder} new = ${requested} requested</div>
    <p>You automatically <b>shipped ${seat.shipped}</b>, leaving ${seat.inventory} in stock. ${seat.backlog ? `You still owe ${seat.backlog} cases. These <b>backorders</b> carry over to the next round.` : 'You met every request, so you have no <b>backorders</b>.'}</p>
    <p><b>Pending</b> counts cases you ordered that are ${waiting}.</p>
    <div class="math">${prior?.pending ?? 0} pending + ${prior?.order ?? 0} ordered last round − ${seat.arrived} received = ${seat.pending} pending</div>
    <p>Each case in stock costs ${money(holding)} per round, and each backordered case costs ${money(penalty)}.</p>
    <div class="math">${seat.inventory} × ${money(holding)} + ${seat.backlog} × ${money(penalty)} = ${money(seat.cost)} this round</div>`)
}

element('hint').onclick = () => {
  const view = game!.view()
  const seat = view.history.at(-1)!
  const { recent, target, position, limit, quantity } = planOrder(view)
  const late = view.round + view.leadTime > options.rounds
  const suggestion = late ? 0 : quantity
  openDialog(options.role === roles.at(-1) ? 'Production hint' : 'Order hint', `
    <p>${late ? 'New cases would arrive after the game ends. You can skip this turn.' :
      `Planner would ${quantity ? (options.role === roles.at(-1) ? 'produce' : 'order') + ' <b>' + quantity + '</b> cases' : '<b>skip this round</b>'} using your information.`}</p>
    <p>Count cases already on order once, then subtract what you owe.</p>
    <div class="math">${seat.inventory} in stock + ${seat.pending} pending − ${seat.backlog} owed = ${position}</div>
    <p>Recent demand (${recent.join(', ')}) gives a target of <b>${target} cases</b> to cover ${view.leadTime} rounds plus half a round in reserve.</p>
    <p>${position >= target ? 'Your stock and pending orders cover the target.' : `The gap is ${target - position} cases. Planner limits this order to ${limit} to avoid a sudden surge upstream.`}</p>
    <button class="primary" id="use-hint">Set quantity to ${suggestion}</button>`)
  element('use-hint').onclick = () => {
    input.value = String(suggestion)
    syncStepper()
    modal.close()
    input.focus()
  }
}

function render() {
  const { round, finished, history } = game!.view()
  const seat = history.at(-1)!
  element('round').innerHTML = `Round ${round} <span>/ ${options.rounds}</span>`
  element('segments').innerHTML = Array.from(
    { length: options.rounds },
    (_, i) => `<b class="${finished || i + 1 < round ? 'done' : i + 1 === round ? 'current' : ''}"></b>`,
  ).join('')
  if (finished) {
    showResults(game!.results())
    return
  }
  board?.update(options.role, round, seat.arrived, seat.shipped, history.at(-2)?.order)
  element('activity').innerHTML =
    activity('list', 'Demand', seat.incomingOrder) +
    activity('incoming', 'Received', seat.arrived) +
    activity('truck', 'Shipped', seat.shipped)
  element('balances').innerHTML =
    balance('box', 'In stock', seat.inventory) +
    balance('backlog', 'Backorders', seat.backlog, seat.backlog > 0) +
    balance('truck', 'Pending', seat.pending) +
    balance('cost', 'Total cost', money(seat.totalCost))
  element('balances').classList.toggle(
    'large-values',
    seat.totalCost >= 10000 || seat.pending >= 1000 || seat.inventory >= 1000 || seat.backlog >= 1000,
  )
  renderFlow()
  syncStepper()
}

function syncStepper() {
  const skip = input.valueAsNumber === 0
  const producing = options.role === roles.at(-1)
  const action = producing ? 'Start production' : 'Place order'
  element('submit').innerHTML = (skip ? (producing ? 'Skip production' : 'Skip order') : action) + icon('arrow')
  const view = game!.view()
  const delivery = view.round + view.leadTime
  element('eta').textContent = skip
    ? 'Advance one round without adding cases.'
    : delivery <= options.rounds
      ? `Earliest delivery · Round ${delivery}`
      : 'This order will arrive after the game ends.'
  element<HTMLButtonElement>('subtract').disabled = input.valueAsNumber <= 0
  element<HTMLButtonElement>('add').disabled = input.valueAsNumber >= 9999
}
input.oninput = syncStepper
input.onfocus = () => input.select()
element('add').onclick = () => {
  input.stepUp()
  syncStepper()
}
element('subtract').onclick = () => {
  input.stepDown()
  syncStepper()
}
// Only the first click in a double-click belongs to the displayed round.
element('submit').onclick = (event) => {
  if (event.detail > 1) event.preventDefault()
}
form.onkeydown = (event) => {
  if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault()
}
form.onsubmit = (event) => {
  event.preventDefault()
  const { round, finished } = game!.view()
  if (finished) return
  game!.submit(round, input.valueAsNumber)

}

type Results = ReturnType<SoloGame['results']>

function cases(quantity: number) {
  return `${quantity.toLocaleString('en-US')} ${quantity === 1 ? 'case' : 'cases'}`
}

function showResults(rows: Results) {
  const end = rows.at(-1)!
  const { teamCost: cost, service } = performanceFor(rows, options.role)
  const backlog = roles.reduce((sum, id) => sum + end.seats[id].backlog, 0)
  const producer = roles.at(-1)!
  const storefront = roles[0]
  const peak = rows.reduce((largest, row) =>
    (row.seats[producer].order ?? 0) > (largest.seats[producer].order ?? 0) ? row : largest,
  )
  element('play').hidden = true
  element('results').hidden = false
  element('results').innerHTML = `
    <h2>Game complete</h2>
    <p>Team cost <b>${money(cost)}</b> · <b>${cases(backlog)}</b> on backorder.</p>
    <p>${service === null ? 'Your site received no requests.' : `You filled <b>${service}%</b> of requested cases on time.`}
       You spent <b>${money(end.seats[options.role].totalCost)}</b> at the ${labels[options.role].toLowerCase()}.
       ${end.seats[storefront].backlog ? `Customers are still waiting for <b>${cases(end.seats[storefront].backlog)}</b> at the ${labels[storefront].toLowerCase()}.` : 'All customer requests were filled.'}</p>
    <h2>Orders and customer demand</h2>
    <p>The ${labels[producer].toLowerCase()}’s production requests peaked at <b>${peak.seats[producer].order}</b> in round ${peak.round}.
       Customers requested ${peak.demand} cases that round. Move back through the rounds to see how
       orders changed while earlier deliveries were still pending.</p>
    <div id="legend"></div>
    <canvas id="chart" aria-label="Cases per round. Use the slider to inspect each round in the table."></canvas>
    <label for="inspect" id="selection"></label>
    <input type="range" min="1" max="${end.round}" value="${peak.round}" id="inspect">
    <div id="ledger"></div>`
  const slider = element<HTMLInputElement>('inspect')
  const series = [
    { label: 'Customers', color: 'light-dark(#223631, #f8fff8)', values: rows.map((r) => r.demand) },
    ...roles.map((role, i) => ({
      label: labels[role],
      color: [
        'light-dark(#167856, #64e7a6)', 'light-dark(#215cb1, #80baff)',
        'light-dark(#a04191, #ff96eb)', 'light-dark(#c34f18, #ff9959)',
        'light-dark(#118090, #58e0ef)', 'light-dark(#7556a6, #c0a3ff)',
        'light-dark(#93650d, #ffda60)', 'light-dark(#a42e38, #ff7988)',
      ][i],
      values: rows.map((r) => r.seats[role].order),
    })),
  ]
  element('legend').innerHTML = series
    .map((s) => `<span style="border-color:${s.color}">${s.label}</span>`)
    .join('')
  const canvas = element<HTMLCanvasElement>('chart')
  const legend = Array.from(element('legend').children)
  function draw() {
    const { clientWidth: w, clientHeight: h } = canvas
    const ratio = window.devicePixelRatio || 1
    canvas.width = w * ratio
    canvas.height = h * ratio
    const ctx = canvas.getContext('2d')!
    ctx.scale(ratio, ratio)
    const max = Math.ceil(Math.max(1, ...series.flatMap((s) => s.values.map((v) => v ?? 0))) / 4) * 4
    const x = (n: number) => 46 + ((w - 63) * (n - 1)) / (rows.length - 1)
    const y = (value: number) => h - 28 - ((h - 48) * value) / max
    ctx.font = '12px sans-serif'
    ctx.fillStyle = getComputedStyle(canvas).color
    ctx.textAlign = 'right'
    for (let i = 0; i <= 4; i++) {
      const value = (max * i) / 4
      ctx.fillText(String(value), 40, y(value) + 4)
      ctx.fillRect(x(1), y(value), x(end.round) - x(1), 0.4)
    }
    ctx.textAlign = 'center'
    for (const n of [1, ...rows.filter((r) => r.round % (rows.length / 4) === 0).map((r) => r.round)]) {
      ctx.fillText(String(n), x(n), h - 7)
    }
    ctx.fillRect(x(slider.valueAsNumber), 10, 1, h - 32)
    for (let index = series.length - 1; index >= 0; index--) {
      const s = series[index]
      ctx.strokeStyle = getComputedStyle(legend[index]).borderBottomColor
      ctx.lineWidth = 2.5
      ctx.setLineDash(s.label === 'Customers' ? [5, 4] : [])
      ctx.beginPath()
      s.values.forEach((value, i) => {
        if (value !== undefined) ctx.lineTo(x(i + 1), y(value))
      })
      ctx.stroke()
    }
  }
  function inspect() {
    const row = rows[slider.valueAsNumber - 1]
    element('selection').textContent = `Round ${row.round} · Customer demand ${row.demand}`
    element('ledger').innerHTML = table(
      ['Role', 'Demand', 'Ordered', 'Pending', 'Received', 'Shipped', 'Stock', 'Backorders', 'Oldest wait', 'Total cost'],
      roles.map((id) => {
        const s = row.seats[id]
        return [
          labels[id] + (id === options.role ? ' (you)' : ''),
          s.incomingOrder,
          s.order ?? '—',
          s.pending,
          s.arrived,
          s.shipped,
          s.inventory,
          s.backlog,
          s.backlog ? s.oldestWait + (s.oldestWait === 1 ? ' round' : ' rounds') : '—',
          money(s.totalCost),
        ]
      }),
    )
    draw()
  }
  slider.oninput = inspect
  drawChart = draw
  chartObserver = new ResizeObserver(draw)
  chartObserver.observe(canvas)
  inspect()
  window.scrollTo(0, 0)
}

rooms = setupOnline({
  labels, portrait,
  onEnter() {
    document.body.classList.remove('at-menu')
    element('home').hidden = true
  },
  onMatch(settings, match, first) {
    options = settings
    game = match
    if (first) present()
    else render()
  },
  onExit() {
    game = undefined
    element('home').hidden = false
    showMenu()
  },
})
showMenu()
