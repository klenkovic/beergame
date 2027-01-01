import { cash, hr, t, unit } from './i18n.ts'
import { terrainImage } from './board.ts'
import './network-map.css'
import type { Kind, Network, Site } from './engine/network-types.ts'

interface MapOptions {
  selected: string
  onSelect?: (id: string) => void
  onMove?: (id: string, x: number, y: number) => void
  onLink?: (index: number) => void
  linking?: boolean
  prices?: Record<string, number>
  flows?: Record<string, number>
  orders?: Record<string, number>
}

const width = 740, height = 455
type Point = { x: number; y: number }
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const between = (a: Point, b: Point, t: number) => ({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })
const xy = (p: Point) => p.x + ',' + p.y
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value))
  return element
}

// All art is local. Draw on the same small isometric base to keep site types
// recognizable even when their names and prices change.
const art: Record<Kind, string> = {
  brewery: `
    <path d="M25 35V9h8v27m5-4V3h8v30" fill="#b4593a"/>
    <path d="M23 7h12v5H23zm13-6h12v5H36z" fill="#f3a55d"/>
    <path d="m9 31 30-10 26 10v24L35 65 9 54Z" fill="#e38b51"/>
    <path d="m35 40 30-9v24L35 65Z" fill="#aa5337"/>
    <path d="m6 31 12-15 29-8 21 21-33 12Z" fill="#ec6c42"/>
    <path d="m6 31 12-15 17 25Z" fill="#ffd087"/>
    <path d="m19 17 17 23 32-11" stroke="#fff3ba" stroke-width="3" fill="none"/>
    <path d="m16 54 1-15 10 4v16m13-15 6-2v8l-6 2Zm11-4 6-2v8l-6 2Z" fill="#325860"/>
    <path d="M59 34v19c0 6 18 6 18 0V34" fill="#dbd6ad"/>
    <path d="M68 35v21q9 0 9-4V34" fill="#92afa0" stroke="none"/>
    <ellipse cx="68" cy="34" rx="9" ry="4" fill="#fbe8b6"/>
    <path d="M59 47q9 6 18 0M59 38q9 5 18 0" fill="none"/>
    <path d="m59 33 9-7 9 7q-9 5-18 0Z" fill="#de6742"/>`,
  depot: `
    <path d="M7 29 47 16l25 11v25L34 65 7 54Z" fill="#f5c379"/>
    <path d="m34 40 38-13v25L34 65Z" fill="#bc7f4e"/>
    <path d="M4 29 20 13 57 3l18 24-41 14Z" fill="#458c91"/>
    <path d="m4 29 16-16 14 28Z" fill="#ffdb85"/>
    <path d="m20 13 14 28 41-14" stroke="#ffedc5" stroke-width="3" fill="none"/>
    <path d="m27 12 13 23m-3-26 14 23M47 6l14 23" stroke="#7ab8b0" fill="none"/>
    <path d="m12 55 1-18 16 6v18m11 1V45l11-4v17m5-2V39l11-4v17" fill="#365960"/>
    <path d="m15 43 12 4m-12 1 12 4m-12 1 12 4m15-9 7-2m-7 6 7-2m9-7 7-2" stroke="#94b7ad" fill="none"/>
    <path d="m52 55 10-4 11 4v9l-10 4-11-4Zm10-4v-8l9-4 9 4v10l-7 3" fill="#ec9b4e"/>
    <path d="m52 55 11 4 10-4m-10 4v9m-1-25 9 4v7m0-7 9-4" fill="none"/>`,
  shop: `
    <path d="m9 26 25-8 37 10v24L45 64 9 52Z" fill="#ffefbe"/>
    <path d="m45 38 26-10v24L45 64Z" fill="#dca56a"/>
    <path d="m9 26 26-11 36 13-26 11Z" fill="#e78254"/>
    <path d="m8 25 8-14 24-9 30 11 4 15-30 11Z" fill="#d86640"/>
    <path d="m8 25 8-14 29 10-1 18Z" fill="#ff9f61"/>
    <path d="m16 11 24-9 30 11-25 9Z" fill="#f5c474"/>
    <path d="m13 53 1-20 11 4v20m4-16 12 4v12l-12-4Zm21 3 15-7v12l-15 7Z" fill="#68b8b2"/>
    <path d="m7 24 37 13-5 9L2 33Zm37 13 29-11 4 9-38 11Z" fill="#e25b42"/>
    <path d="m12 26 5 2-4 9-5-2Zm12 4 5 2-4 9-5-2Zm12 4 5 2-4 9-5-2Zm12 2 6-3 1 8-7 3Zm12-5 6-2 2 8-7 2Z" fill="#fff5d5" stroke="none"/>
    <path d="m5 51 39 14 30-13" fill="none" stroke="#be7348" stroke-width="3"/>`,
}

function center(site: Site): Point {
  return { x: clamp(site.x * width / 100, 70, width - 70), y: clamp(site.y * height / 100, 59, height - 59) }
}

// Slab intersection with an expanded card. In a straight row a bypass route
// must go around the middle building so users can still select it.
function crosses(a: Point, b: Point, p: Point) {
  let lo = 0, hi = 1
  for (const axis of ['x', 'y'] as const) {
    const radius = axis === 'x' ? 65 : 56
    const dist = p[axis] - a[axis]
    const delta = b[axis] - a[axis]
    if (!delta) {
      if (Math.abs(dist) >= radius) return false
    } else {
      lo = Math.max(lo, dist / delta - radius / Math.abs(delta))
      hi = Math.min(hi, dist / delta + radius / Math.abs(delta))
    }
  }
  return lo < hi
}

function route(a: Point, b: Point, blocked: Point[]) {
  const direct = (p: Point, q: Point) => !blocked.some(o => crosses(p, q, o))
  if (direct(a, b)) return [a, b]
  // Shortest visible path via padded corners. At most six obstacles per edge.
  const nodes = [a, b]
  for (const o of blocked) {
    for (const dx of [-73, 73]) for (const dy of [-64, 64]) {
      nodes.push({ x: clamp(o.x + dx, 3, width - 3), y: clamp(o.y + dy, 3, height - 3) })
    }
  }
  const costs = nodes.map(() => Infinity), prev = nodes.map(() => -1)
  const pending = new Set(nodes.keys())
  costs[0] = 0
  while (pending.size) {
    const i = [...pending].reduce((best, n) => costs[best] < costs[n] ? best : n)
    if (!Number.isFinite(costs[i])) break
    if (i === 1) {
      const result = []
      for (let j = 1; j !== -1; j = prev[j]) result.unshift(nodes[j])
      return result
    }
    pending.delete(i)
    for (const j of pending) {
      const cost = costs[i] + distance(nodes[i], nodes[j]) + 6
      if (cost < costs[j] && direct(nodes[i], nodes[j])) {
        costs[j] = cost
        prev[j] = i
      }
    }
  }
  return [a, b]
}

function edge(center: Point, next: Point) {
  const scale = Math.max(Math.abs(next.x - center.x) / 64, Math.abs(next.y - center.y) / 55)
  return between(center, next, Math.min(.49, 1 / scale))
}

function road(points: Point[]) {
  const end = points.length - 1
  const p = points.slice()
  p[0] = edge(points[0], points[1])
  p[end] = edge(points[end], points[end - 1])
  let path = 'M' + xy(p[0])
  for (let j = 1; j < end; j++) {
    const corner = p[j]
    const inset = (to: Point) => xy(between(corner, to, Math.min(.4, 12 / distance(corner, to))))
    path += ' L' + inset(p[j - 1]) + ' Q' + xy(corner) + ' ' + inset(p[j + 1])
  }
  return path + ' L' + xy(p[end])
}

function action(group: SVGGElement, label: string, run?: () => void) {
  group.setAttribute('aria-label', label)
  if (!run) return
  group.setAttribute('tabindex', '0')
  group.setAttribute('role', 'button')
  group.onclick = run
  group.onkeydown = event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      run()
    }
  }
}

export function createNetworkMap(host: HTMLElement, network: Network, options: MapOptions) {
  const scroll = document.createElement('div')
  scroll.className = 'chain-scroll'
  const board = svg('svg', { viewBox: '0 0 740 455', class: 'chain-canvas', role: 'group', 'aria-label': t('Routes from suppliers to customers. Numbers show shipping rounds.') })
  if (!options.onMove) {
    board.append(svg('image', {
      href: terrainImage(network.terrain ?? 'river'), class: 'chain-terrain',
      width, height, preserveAspectRatio: 'none',
    }))
  }
  scroll.append(board)
  const focus = host.contains(document.activeElement) ? document.activeElement?.getAttribute('data-node') : null
  const prior = host.firstElementChild?.scrollLeft ?? 0
  host.replaceChildren(scroll)
  const positions = new Map(network.sites.map(s => [s.id, center(s)]))
  const paths = svg('g'), badges = svg('g')
  board.append(paths, badges)
  const links = network.links.map(({ from, to, delay }, index) => {
    const group = svg('g', { class: 'chain-road' })
    const label = svg('g', { class: 'chain-delay' })
    const source = network.sites.find(s => s.id === from)
    const target = network.sites.find(s => s.id === to)
    if (!source || !target) return
    const text = hr ? `${source.name} → ${target.name}, dostava za ${delay} ${unit(delay, 'round')}`
      : source.name + ' to ' + target.name + ', ' + delay + (delay === 1 ? ' shipping round' : ' shipping rounds')
    action(group, text, options.onLink && (() => options.onLink!(index)))
    const title = svg('title')
    title.textContent = text
    const asphalt = svg('path', { class: 'chain-asphalt' })
    const stripe = svg('path', { class: 'chain-stripe' })
    const hit = svg('path', { class: 'chain-hit' })
    const arrow = svg('path', { class: 'chain-arrow', d: 'M-12 -7L1 0L-12 7Z' })
    group.append(title, asphalt, stripe, arrow, hit)
    paths.append(group)
    label.append(svg('rect', { x: -18, y: -11, width: 36, height: 22, rx: 10 }))
    const time = svg('text', { y: 4.5 })
    time.textContent = delay + (hr ? ' kr.' : 'r')
    label.append(time)
    if (options.onLink) {
      label.classList.add('editable')
      label.onclick = () => options.onLink!(index)
    }
    badges.append(label)
    if ((options.orders?.[from + ':' + to] ?? 0) > 0) {
      const mail = svg('g', { class: 'chain-cargo chain-order' })
      mail.append(svg('rect', { x: -11, y: -8, width: 22, height: 16, rx: 2 }),
        svg('path', { d: 'M-10 -7L0 1L10 -7' }),
        svg('animateMotion', { dur: '1.6s', calcMode: 'linear', keyPoints: '1;0', keyTimes: '0;1' }))
      group.append(mail)
    }
    const shipped = options.flows?.[from + ':' + to] ?? 0
    if (shipped > 0) {
      const cargo = svg('g', { class: 'chain-cargo' })
      cargo.append(svg('rect', { x: -11, y: -9, width: 22, height: 18, rx: 3 }), svg('path', { d: 'M-4 -9V9M4 -9V9' }))
      const animation = svg('animateMotion', { dur: '1.6s', fill: 'remove' })
      cargo.append(animation)
      group.append(cargo)
      // Keep shipment quantities visible after the animation finishes.
      const count = svg('text', { y: -17, class: 'chain-count' })
      count.textContent = shipped + (to === options.selected ? ' ' + t('received') : hr ? ' poslano' : ' sent')
      label.append(count)
    }
    return (occupied: Point[]) => {
      const a = positions.get(from)!, b = positions.get(to)!
      const d = road(route(a, b, [...positions.values()].filter(p => p !== a && p !== b)))
      for (const part of [asphalt, stripe, hit]) part.setAttribute('d', d)
      const length = asphalt.getTotalLength()
      const end = asphalt.getPointAtLength(length), before = asphalt.getPointAtLength(Math.max(0, length - 5))
      const angle = Math.atan2(end.y - before.y, end.x - before.x) * 180 / Math.PI
      arrow.setAttribute('transform', 'translate(' + xy(end) + ') rotate(' + angle + ')')
      for (const motion of group.querySelectorAll('animateMotion')) motion.setAttribute('path', d)
      const candidates = [.45, .28, .65, .18, .8].map(t => asphalt.getPointAtLength(t * length))
      const point = candidates.find(p => occupied.every(q => Math.abs(p.x - q.x) > 40 || Math.abs(p.y - q.y) > 26)) ?? candidates[0]
      occupied.push(point)
      label.setAttribute('transform', 'translate(' + xy(point) + ')')
    }
  })
  function redraw() {
    const occupied: Point[] = []
    for (const link of links) link?.(occupied)
  }
  redraw()

  for (const site of network.sites) {
    const group = svg('g', { class: 'chain-node', 'data-node': site.id })
    const selected = site.id === options.selected
    const price = options.prices?.[site.id] ?? site.price
    group.classList.toggle('chosen', selected)
    group.classList.toggle('movable', !!options.onMove && !options.linking)
    group.classList.toggle('connecting', !!options.linking)
    group.innerHTML = `
      <rect x="-62" y="-52" width="124" height="104" rx="16" class="chain-base"/>
      <g transform="translate(-41 -45)" stroke="#28493f" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">
        <ellipse cx="41" cy="50" rx="40" ry="14" fill="#24493225" stroke="none"/>
        ${art[site.kind]}
      </g>
      <rect x="17" y="-46" width="39" height="21" rx="9" class="chain-tag"/>
      <text x="36.5" y="-31" class="chain-price"></text>
      <text y="41" class="chain-name"></text>`
    group.querySelector('.chain-price')!.textContent = cash(price)
    const name = group.querySelector('.chain-name')!
    name.textContent = site.name.length > 17 ? site.name.slice(0, 16) + '…' : site.name
    const title = svg('title')
    title.textContent = site.name + ' · ' + t(site.kind) + (hr ? ` · ${price} $ po gajbi` : ` · $${price} per case`)
    group.prepend(title)
    board.append(group)
    if ((name as SVGTextElement).getComputedTextLength() > 112) {
      name.setAttribute('textLength', '112')
      name.setAttribute('lengthAdjust', 'spacingAndGlyphs')
    }
    function place(p: Point) {
      positions.set(site.id, p)
      group.setAttribute('transform', 'translate(' + xy(p) + ')')
    }
    place(positions.get(site.id)!)
    let moved = false
    action(group, title.textContent, options.onSelect && (() => {
      if (!moved) options.onSelect!(site.id)
      moved = false
    }))
    if (site.id === focus) group.focus({ preventScroll: true })
    const move = options.onMove
    if (!move || options.linking) continue
    group.setAttribute('aria-description', t('Use arrow keys to move this site.'))
    group.addEventListener('keydown', event => {
      const dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft')
      const dy = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp')
      if (!dx && !dy) return
      event.preventDefault()
      move(site.id, clamp(site.x + 2 * dx, 10, 90), clamp(site.y + 2 * dy, 13, 87))
    })
    group.onpointerdown = event => {
      if (event.button !== 0 || !event.isPrimary) return
      moved = false
      const start = center(site)
      const scale = width / board.getBoundingClientRect().width
      group.setPointerCapture(event.pointerId)
      group.onpointermove = step => {
        const dx = (step.clientX - event.clientX) * scale, dy = (step.clientY - event.clientY) * scale
        if (!moved && Math.hypot(dx, dy) < 4) return
        moved = true
        place({ x: clamp(start.x + dx, 70, width - 70), y: clamp(start.y + dy, 59, height - 59) })
        redraw()
      }
      group.onlostpointercapture = () => {
        group.onpointermove = null
        if (!moved) return
        const point = positions.get(site.id)!
        move(site.id, Math.round(point.x * 100 / width), Math.round(point.y * 100 / height))
      }
    }
  }
  scroll.scrollLeft = prior
  revealSelection(scroll)
}

// Keep the selected site visible when changing orientation or narrowing the window.
// Users can still pan to either side without the map snapping back.
function revealSelection(scroll: HTMLElement) {
  const box = scroll.querySelector('.chain-node.chosen .chain-base')?.getBoundingClientRect()
  if (!box || scroll.scrollWidth <= scroll.clientWidth) return
  const viewport = scroll.getBoundingClientRect()
  if (box.left < viewport.left + 4 || box.right > viewport.right - 4) {
    scroll.scrollLeft += (box.left + box.right - viewport.left - viewport.right) / 2
  }
}

window.addEventListener('resize', () => {
  document.querySelectorAll<HTMLElement>('.chain-scroll').forEach(revealSelection)
})
