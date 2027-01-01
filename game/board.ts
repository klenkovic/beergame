import { message, t } from './i18n.ts'
import { Application, Sprite, Texture } from 'pixi.js'
import { drawHarbor, harborPosition, harborSites } from './harbor.ts'
import { sitesFor, type MapId, type Role } from './engine/scenario.ts'

type Point = [number, number]
const width = 1200
const height = 600
const riverSites = [
  { id: 'shop', name: 'Retailer', x: 174, y: 352, junction: 229 },
  { id: 'wholesale', name: 'Wholesaler', x: 385, y: 202, junction: 485 },
  { id: 'depot', name: 'Distributor', x: 799, y: 362, junction: 820 },
  { id: 'brewery', name: 'Brewery', x: 1006, y: 206, junction: 1101 },
] as const
const road: Point[] = [[-50, 404], [130, 494], [510, 304], [820, 459], [1110, 314], [1260, 389]]

// Paint the fixed landscape once. Pixi moves independently textured vehicles over it.
function paint(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, resolution = 2) {
  const canvas = document.createElement('canvas')
  canvas.width = w * resolution
  canvas.height = h * resolution
  const ctx = canvas.getContext('2d')!
  ctx.scale(resolution, resolution)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  draw(ctx)
  return canvas
}

export function brush(ctx: CanvasRenderingContext2D) {
  function line(color: string, thickness: number, ...points: Point[]) {
    ctx.beginPath()
    for (const [x, y] of points) ctx.lineTo(x, y)
    if (thickness) {
      ctx.lineWidth = thickness
      ctx.strokeStyle = color
      ctx.stroke()
    } else {
      ctx.fillStyle = color
      ctx.fill()
    }
  }

  function oval(color: string, x: number, y: number, rx: number, ry: number) {
    ctx.beginPath()
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
  }

  // Local coordinates run along the two roof edges, with z measured upward.
  function iso(x: number, y: number) {
    function at(u: number, v: number, z = 0): Point {
      return [x + u - v, y + (u + v) * 0.5 - z]
    }

    function box(u: number, v: number, z: number, w: number, d: number, h: number, top: string, left: string, right: string) {
      const t = z + h
      line(left, 0, at(u, v + d, z), at(u + w, v + d, z), at(u + w, v + d, t), at(u, v + d, t))
      line(right, 0, at(u + w, v + d, z), at(u + w, v, z), at(u + w, v, t), at(u + w, v + d, t))
      line(top, 0, at(u, v, t), at(u + w, v, t), at(u + w, v + d, t), at(u, v + d, t))
    }
    return { at, box }
  }
  return { line, oval, iso }
}

function landscape(ctx: CanvasRenderingContext2D, active: readonly Role[]) {
  const { line, oval, iso } = brush(ctx)
  let seed = 724
  function random() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const pick = (colors: string[]) => colors[Math.floor(random() * colors.length)]!
  const river = (y: number) => 594 + 43 * Math.sin((y - 300) / 75) + 10 * Math.sin(y / 26)

  ctx.fillStyle = '#b3d974'
  ctx.fillRect(0, 0, width, height)
  for (let i = 0; i < 1200; i++) {
    oval(pick(['#e4f29225', '#83ba6128', '#95c76d33', '#f7e89130']), random() * width, random() * height, 12 + random() * 64, 5 + random() * 19)
  }
  for (let i = 0; i < 9000; i++) {
    const x = random() * width, y = random() * height
    line(pick(['#85ba5b', '#a7ce68', '#d2e985', '#eef299']), 1.4, [x, y], [x + random() * 4, y - random() * 2])
    if (i % 19 === 0) {
      for (let j = 0; j < 5; j++) oval(pick(['#ffec70', '#fff8c3', '#f89b62']), x + random() * 14, y + random() * 7, 1.9, 1.5)
    }
  }

  // Golden barley fields with furrows and fence posts.
  for (const [x, y] of [[130, -70], [444, 462], [1140, 436]] as Point[]) {
    const { at, box } = iso(x, y)
    box(0, 0, 0, 183, 166, 3, '#d7a353', '#bf874b', '#ba7d43')
    for (let i = 5; i < 182; i += 9) {
      line('#ecc05e', 7, at(i, 2, 4), at(i, 162, 4))
      line('#ffe17c', 3, at(i - 2, 2, 6), at(i - 2, 162, 6))
      for (let j = 0; j < 32; j++) {
        const v = 5 + random() * 155
        line('#fceba1', 1.8, at(i, v, 4), at(i + 1, v, 8))
      }
    }
    for (const z of [5, 10]) {
      line('#a57040', 3, at(0, 168, z), at(186, 168, z), at(186, 0, z))
      line('#f4d28a', 1.6, at(0, 168, z + 1), at(186, 168, z + 1), at(186, 0, z + 1))
    }
    for (let i = 0; i <= 168; i += 24) {
      box(i, 167, 0, 3, 3, 13, '#ffe4a0', '#ce925a', '#8f6242')
      box(185, i, 0, 3, 3, 13, '#ffe4a0', '#ce925a', '#8f6242')
    }
  }

  const water: Point[] = []
  for (let y = -60; y <= 660; y += 5) water.push([river(y), y])
  line('#76b45c', 108, ...water)
  line('#f5d992', 95, ...water)
  line('#ae8863', 85, ...water)
  line('#96e4cc', 81, ...water)
  line('#58c6c2', 70, ...water)
  line('#42b6bb', 48, ...water)
  for (let i = 0; i < 440; i++) {
    const y = random() * height
    const x = river(y) + random() * 62 - 31
    line(pick(['#63d5ce', '#99eddb', '#3babaf', '#cdf6da']), 1 + random(), [x - 3, y], [x + random() * 9, y])
    if (i % 6 === 0) {
      const bank = river(y) + (random() > .5 ? 1 : -1) * (44 + random() * 9)
      oval('#74927e', bank, y, 7, 4)
      oval('#b3b9a1', bank - 1, y - 2, 6, 3)
      oval('#e3d8b8', bank - 2, y - 3, 4, 2)
    }
  }

  function tree(x: number, y: number, s: number) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(s, s)
    oval('#3c604335', 8, 0, 23, 8)
    line('#654d37', 6, [0, -17], [0, 0])
    line('#bc8751', 2, [-2, -17], [-2, 0])
    if (random() < .47) {
      for (let j = 0; j < 3; j++) {
        const r = 22 - j * 4
        const base = -14 - j * 13
        const top = base - 34
        line('#205948', 0, [0, top], [-r, base], [0, base + 9], [r, base])
        line(j === 2 ? '#7cbf62' : '#47945b', 0, [0, top], [-r, base], [-5, base + 5])
        line('#307b51', 0, [0, top], [-5, base + 5], [r - 3, base - 1])
      }
    } else {
      const hue = random()
      const light = hue < .2 ? '#f3d567' : hue < .65 ? '#b7d957' : '#8fc957'
      const mid = hue < .2 ? '#e5a645' : hue < .65 ? '#81b442' : '#55a84f'
      const dark = hue < .2 ? '#b77437' : '#388049'
      oval(dark, 2, -26, 22, 18)
      oval(dark, 12, -32, 13, 14)
      oval(mid, -6, -33, 18, 19)
      oval(mid, 6, -43, 13, 15)
      oval(light, -4, -46, 13, 11)
      oval(light, -16, -35, 7, 9)
      oval('#ffffb669', -8, -50, 5, 3)
    }
    ctx.restore()
  }

  const trees: Point[] = []
  const groves = [[-5, 180, 160, 50], [330, 13, 125, 23], [510, 28, 89, 15], [788, 71, 133, 35], [1205, 103, 116, 35], [262, 602, 134, 30], [40, 605, 145, 30], [761, 618, 100, 19], [1265, 232, 123, 17], [652, 165, 73, 7], [476, 416, 61, 6], [913, 318, 44, 4], [239, 209, 59, 7]]
  for (const [x, y, r, count] of groves) {
    for (let i = 0; i < count; i++) {
      const tx = x + (random() * 2 - 1) * r
      const ty = y + (random() * 2 - 1) * r * .61
      if (Math.abs(tx - river(ty)) > 62) trees.push([tx, ty])
    }
  }
  for (const [x, y] of trees.sort((a, b) => a[1] - b[1])) tree(x, y, .62 + random() * .74)

  if (!active.length) return
  for (const [color, size] of [['#86b157', 41], ['#c19461', 36], ['#fae3a8', 32], ['#ebc98c', 23]] as const) {
    line(color, size, ...road)
    for (const {id, x, y, junction} of riverSites) {
      if (!active.includes(id)) continue
      const end = roadPosition(junction)
      line(color, size * .72, [x, y], [x, end[1] - (junction - x) / 2], end)
    }
  }
  // Timber bridge follows the road across the river.
  const span = iso(523, 310.5)
  span.box(-16, -16, -12, 144, 32, 13, '#a76a43', '#9d6243', '#714638')
  for (let i = -16; i < 128; i += 8) span.box(i, -16, 1, 7.3, 32, 2, '#dfab6f', '#835036', '#915434')
  for (const edge of [-17, 15]) {
    for (let i = -16; i <= 128; i += 24) span.box(i, edge, 0, 4, 4, 15, '#f2c583', '#9c623e', '#744932')
    span.box(-16, edge, 10, 148, 3, 3, '#f0ce99', '#a76546', '#714637')
  }

  function house(x: number, y: number, w: number, d: number, h: number, kind: string) {
    const { at, box } = iso(x + (d - w) / 2, y - (w + d) / 4)
    const shop = kind === 'shop'
    const brewery = kind === 'brewery'
    const depot = kind === 'depot'
    const pitch = shop || brewery ? 29 : 19
    const roof = shop ? '#dc5439' : brewery ? '#a24035' : depot ? '#355d77' : '#228883'
    const roofLight = shop ? '#ff8550' : brewery ? '#ea7145' : depot ? '#5789a0' : '#48b6a1'
    line('#264e433b', 0, at(-6, d + 6), at(w + 18, d + 6), at(w + 40, 4), at(0, -6))
    box(-4, -4, 0, w + 8, d + 8, 6, '#ded5ae', '#b69f7e', '#917d67')
    box(0, 0, 6, w, d, h, '#ffeecc', brewery ? '#d87646' : '#ffe5ae', brewery ? '#a5533d' : '#cda571')
    const eave = h + 6
    line(brewery ? '#a5533d' : '#dba976', 0, at(w, 0, eave), at(w, d / 2, eave + pitch), at(w, d, eave))
    for (let v = 6; v < d - 9; v += 16) {
      box(w, v, 17, 1, 10, h - 24, '#ffe1a3', '#fce5b5', '#523b34')
      box(w + 1, v + 1.5, 19, 1, 7, h - 28, '#f4cc86', '#2f565d', '#51838a')
      box(w + 1, v - 1, 15, 2, 12, 2, '#fff0bd', '#ffedb9', '#ecb577')
      box(w + 1, v, h - 16, 1, 10, 2, '#693f33', '#694330', '#6f4f3b')
    }
    const bays = shop ? 1 : brewery ? 4 : 3
    const gap = (w - 12) / bays
    for (let j = 0; j < bays; j++) {
      const u = 6 + gap * j
      const high = shop ? h - 15 : brewery ? h - 20 : h - 11
      box(u, d, 6, gap - 4, 1, high, '#7b5736', '#503f32', '#643d31')
      box(u + 2, d + 1, 6, gap - 8, 1, high - 2, '#183e49', '#245367', '#213b42')
      if (shop || brewery) {
        for (let k = 4; k < gap - 10; k += 12) {
          box(u + k, d + 2, 13, Math.min(10, gap - 8), 1, high - 11, '#9ed3c4', '#78b9be', '#386e73')
        }
        box(u + 1, d + 3, 10, gap - 5, 1, 4, '#efe2aa', '#f9c679', '#bd8157')
      } else {
        for (let z = 18; z < high; z += 5) box(u + 2, d + 2, z, gap - 8, 1, 4, '#517474', '#749595', '#587d7d')
        box(u + 3, d + 3, 7, 9, 6, 8, '#f3bd72', '#d8914f', '#996134')
      }
    }
    if (shop) {
      for (let u = -1; u < w; u += 7) {
        const color = (u + 1) % 14 ? '#ffeac5' : '#e64b38'
        line(color, 0, at(u, d, h - 4), at(u + 7, d, h - 4), at(u + 7, d + 14, h - 10), at(u, d + 14, h - 10))
        box(u, d + 14, h - 16, 7, 1, 6, color, color, color)
      }
    }
    // Overhanging roof with standing seams and a contrasting ridge cap.
    const ridge = eave + pitch
    line(roof, 0, at(-5, d / 2, ridge), at(-5, -5, eave), at(w + 5, -5, eave), at(w + 5, d / 2, ridge))
    line(roofLight, 0, at(-5, d / 2, ridge), at(-5, d + 5, eave), at(w + 5, d + 5, eave), at(w + 5, d / 2, ridge))
    for (let u = 0; u < w; u += 8) {
      line('#ffffff49', 1.7, at(u, d / 2, ridge), at(u, d + 5, eave))
      line('#502c342d', 1.6, at(u + 2, d / 2, ridge), at(u + 2, d + 5, eave))
    }
    line('#603d36', 5, at(-5, d + 5, eave), at(w + 5, d + 5, eave), at(w + 5, d / 2, ridge), at(w + 5, -5, eave))
    line('#fff0c1', 2.8, at(-5, d + 5, eave + 2), at(w + 5, d + 5, eave + 2), at(w + 5, d / 2, ridge + 2), at(w + 5, -5, eave + 2))
    line(roof, 5, at(-5, d / 2, ridge), at(w + 4, d / 2, ridge))
    if (shop || brewery) {
      box(12, 13, ridge - 11, 11, 11, 23, '#813e2a', '#b65e44', '#823c2f')
      box(10, 11, ridge + 10, 15, 15, 5, '#85513d', '#ffe1a9', '#cc9668')
    }
  }

  function tank(x: number, y: number, h: number, r: number) {
    oval('#3e523e42', x + 7, y, r + 6, r * .52)
    oval('#8c9f96', x, y, r, r / 2)
    ctx.fillStyle = '#8c9f96'
    ctx.fillRect(x - r, y - h, r * 2, h)
    ctx.fillStyle = '#d1d9bf'
    ctx.fillRect(x - r, y - h, r * 1.12, h)
    ctx.fillStyle = '#fef1cb'
    ctx.fillRect(x - r * .7, y - h, r * .33, h)
    for (let k = 3; k < h; k += 15) {
      ctx.beginPath()
      ctx.ellipse(x, y - k, r, r / 2, 0, 0, Math.PI)
      ctx.strokeStyle = '#657a75'
      ctx.lineWidth = 2
      ctx.stroke()
    }
    oval('#a35434', x, y - h, r + 1, r / 2)
    line('#d9773d', 0, [x - r - 1, y - h], [x, y - h - r * .83], [x + r + 1, y - h])
    line('#ffb961', 0, [x - r, y - h], [x, y - h - r * .83], [x - 3, y - h + 3])
  }

  for (const { id, x, y } of riverSites) {
    if (!active.includes(id)) {
      // Reclaim empty yards with small groves, leaving the through road clear.
      for (let i = 0; i < 12; i++) {
        tree(x + random() * 162 - 81, y - 64 + i * 7, .65 + random() * .6)
      }
      continue
    }
    const yard = iso(x, y - 64)
    yard.box(0, 0, 0, 135, 135, 2, '#e8d099', '#bca06e', '#c4ab70')
    for (let i = 0; i < 80; i++) {
      const p = yard.at(random() * 130, random() * 130, 3)
      oval('#d5b883', ...p, 2, 1)
    }
    tree(x - 100, y - 18, 1)
    tree(x - 76, y - 32, .78)
    if (id === 'brewery') {
      tank(x + 54, y - 29, 86, 21)
      tank(x + 85, y - 10, 86, 21)
      house(x - 13, y, 92, 63, 67, id)
      tank(x + 69, y + 22, 52, 16)
    } else if (id === 'shop') {
      tree(x + 79, y + 3, 1.25)
      house(x, y, 71, 60, 53, id)
    } else {
      house(x + 14, y - 13, 98, 54, 42, id)
      house(x - 19, y + 11, 96, 49, 40, id)
    }
    for (let i = 0; i < 3; i++) {
      const { box } = iso(x - 70 + i * 14, y + 18 + i * 7)
      for (let j = 0; j < (i === 1 ? 2 : 1); j++) {
        box(0, 0, j * 13, 12, 12, 12, '#ffc86b', '#c17a3e', '#985d36')
        box(5, 0, j * 13, 2, 12, 13, '#ffe2a0', '#edac5d', '#bf7c42')
      }
    }
    tree(x - 94, y + 40, .72)
  }
}

// Shared scenery for arbitrary site layouts. Route geometry comes from the map.
const terrainImages = new Map<MapId, string>()
export function terrainImage(map: MapId) {
  const cached = terrainImages.get(map)
  if (cached) return cached
  const image = paint(width, height, ctx => {
    if (map === 'harbor') drawHarbor(ctx, brush(ctx), [])
    else landscape(ctx, [])
  }, 1).toDataURL()
  terrainImages.set(map, image)
  return image
}

function truck(ctx: CanvasRenderingContext2D) {
  const { oval, iso } = brush(ctx)
  const { at, box } = iso(13, 9)
  oval('#37504959', 25, 27, 21, 7)
  for (const u of [4, 23]) oval('#22323b', ...at(u, 11, -1), 4, 5)
  box(0, 0, 1, 28, 12, 3, '#73513a', '#36404b', '#263344')
  box(0, 0, 4, 17, 12, 13, '#fff6db', '#fff1cb', '#c7bfa7')
  box(18, 0, 4, 10, 12, 10, '#ffc947', '#e37538', '#ab5334')
  box(19, 1, 8, 10, 10, 5, '#f8b646', '#416779', '#2e4559')
  box(18, 0, 13, 11, 12, 2, '#ffc951', '#ff962c', '#d57b2c')
  box(28, 1, 3, 2, 10, 2, '#fff2aa', '#f1a736', '#f5dc8c')
}

function roadPosition(x: number): Point {
  const next = road.findIndex(point => point[0] >= x)
  const [x0, y0] = road[next - 1]
  const [x1, y1] = road[next]
  return [x, y0 + (y1 - y0) * (x - x0) / (x1 - x0)]
}

// Mark the delivery direction across gaps, following the same road as the trucks.
function markRoute(ctx: CanvasRenderingContext2D, stops: number[], position: (n: number) => Point) {
  const { line, oval } = brush(ctx)
  for (let i = 1; i < stops.length; i++) {
    const origin = stops[i]
    const length = origin - stops[i - 1]
    const count = Math.ceil(length / 145)
    for (let j = 0; j < count; j++) {
      const step = origin - (j + .5) * length / count
      const [x, y] = position(step)
      const [tx, ty] = position(step - 5)
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(Math.atan2(ty - y, tx - x))
      line('#194e43', 10, [-5, -7], [4, 0], [-5, 7])
      line('#ffdf84', 5, [-5, -7], [4, 0], [-5, 7])
      ctx.restore()
    }
    oval('#194e43', ...position(origin), 10, 10)
    oval('#ffdf84', ...position(origin), 6, 6)
  }
}

function mapLayout(mapId: MapId, active: readonly Role[]) {
  const harbor = mapId === 'harbor'
  const allSites = harbor ? harborSites : riverSites
  const sites = allSites.filter(site => active.includes(site.id))
  // The left end of the road serves customers, even when the retailer is closed.
  const stops = [harbor ? 0 : 5, ...sites.map(site => site.junction)]
  const position = harbor ? harborPosition : roadPosition
  function drawMap(ctx: CanvasRenderingContext2D) {
    if (harbor) drawHarbor(ctx, brush(ctx), active)
    else landscape(ctx, active)
    if (sites.length < allSites.length) markRoute(ctx, stops, position)
  }
  return { harbor, sites, stops, position, drawMap }
}

const nightTint = '#6381ad'
function drawGlow(ctx: CanvasRenderingContext2D) {
  const light = ctx.createRadialGradient(120, 120, 0, 120, 120, 120)
  light.addColorStop(0, '#ffbe6080')
  light.addColorStop(.5, '#ffad4d42')
  light.addColorStop(1, '#ff982900')
  ctx.fillStyle = light
  ctx.fillRect(0, 0, 240, 240)
}

function mountMap(host: HTMLElement, canvas: HTMLCanvasElement, { harbor, sites }: ReturnType<typeof mapLayout>) {
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  host.style.position = 'relative'
  host.style.containerType = 'inline-size'
  host.replaceChildren(canvas)
  const markers = sites.map(site => {
    const marker = document.createElement('span')
    marker.textContent = message(site.name)
    marker.style.cssText = `
      position:absolute; left:${site.x / 12}%; top:${(site.y + (harbor ? 48 : 75)) / 6}%;
      transform:translateX(-50%); padding:.38em .78em; border-radius:.66em;
      white-space:nowrap; border-width:2px; border-style:solid; font-size:clamp(10px,1.94cqw,18px);
      font-weight:900; line-height:1.1; box-shadow:0 3px 1px #163e343d;
    `
    if (harbor) {
      marker.style.fontSize = 'clamp(min(9px, 2.9cqw), 1.8cqw, 17px)'
      marker.style.padding = '.27em .5em'
      marker.style.borderWidth = '1.5px'
    }
    host.append(marker)
    return marker
  })

  function select(index: number) {
    markers.forEach((marker, i) => {
      const current = i === index
      marker.className = current ? 'site active' : 'site'
      marker.textContent = (current ? '★ ' : '') + message(sites[i].name)
    })
  }
  return { select, markers }
}

// A lobby can change several times in a second. Avoid allocating a WebGL context
// or animation loop for each edit while keeping the route and labels identical.
export function createPreview(host: HTMLElement, mapId: MapId, active: readonly Role[], role: Role | undefined, dark: boolean) {
  const layout = mapLayout(mapId, active)
  const { harbor, sites, drawMap } = layout
  const canvas = paint(width, height, drawMap, 1)
  if (dark) {
    const ctx = canvas.getContext('2d')!
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = nightTint
    ctx.fillRect(0, 0, width, height)
    ctx.globalCompositeOperation = 'lighter'
    const glow = paint(240, 240, drawGlow, 1)
    const rx = 240 * (harbor ? .46 : .62), ry = 240 * (harbor ? .29 : .4)
    for (const { x, y } of sites) ctx.drawImage(glow, x - rx, y + 12 - ry, rx * 2, ry * 2)
  }
  mountMap(host, canvas, layout).select(sites.findIndex(site => site.id === role))
}

export async function createBoard(host: HTMLElement, mapId: MapId = 'river', active: readonly Role[] = sitesFor(mapId)) {
  const layout = mapLayout(mapId, active)
  const { harbor, sites, stops, position, drawMap } = layout
  const app = new Application()
  await app.init({ width, height, autoStart: false, preference: ['webgl', 'canvas'] })
  const { select, markers } = mountMap(host, app.canvas, layout)
  const map = Sprite.from(paint(width, height, drawMap))
  map.scale.set(.5)
  app.stage.addChild(map)

  // Light the static scenery separately so moving trucks and letters stay bright.
  const glow = Texture.from(paint(240, 240, drawGlow))
  const lights = sites.map(site => {
    const lamp = new Sprite(glow)
    lamp.anchor.set(.5)
    lamp.scale.set(harbor ? .46 : .62, harbor ? .29 : .4)
    lamp.position.set(site.x, site.y + 12)
    lamp.blendMode = 'add'
    app.stage.addChild(lamp)
    return lamp
  })
  function setNight(dark: boolean) {
    map.tint = dark ? nightTint : '#ffffff'
    for (const light of lights) light.visible = dark
    app.render()
  }

  const truckTexture = Texture.from(paint(48, 40, truck))
  const vehicles = [new Sprite(truckTexture), new Sprite(truckTexture)]
  for (const vehicle of vehicles) {
    vehicle.anchor.set(.5, .62)
    vehicle.scale.set(-.65, .65)
    app.stage.addChild(vehicle)
  }
  const envelope = Sprite.from(paint(58, 42, ctx => {
    const { line, oval } = brush(ctx)
    line('#163e34', 0, [1, 1], [57, 1], [57, 41], [1, 41])
    line('#fff5cc', 0, [4, 4], [54, 4], [54, 38], [4, 38])
    line('#b97e42', 2, [4, 38], [29, 17], [54, 38])
    line('#fffdfa', 0, [4, 4], [54, 4], [29, 24])
    line('#163e34', 2.5, [3, 4], [29, 24], [55, 4])
    oval('#e85c32', 29, 24, 5, 5)
  }))
  envelope.anchor.set(.5)
  app.stage.addChild(envelope)
  const tags = ['sent', 'received', 'ordered'].map(kind => {
    const tag = document.createElement('span')
    tag.className = 'cargo ' + kind
    tag.hidden = true
    host.append(tag)
    return tag
  })
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let frame = 0
  let lastRound = 0
  function update(role: string, round: number, arrived: number, shipped: number, previousOrder?: number) {
    const index = sites.findIndex(site => site.id === role)
    select(index)
    cancelAnimationFrame(frame)
    const start = performance.now()
    const animate = round > lastRound && !motion.matches
    lastRound = round
    const source = sites[index]
    const supplier = sites[index + 1]
    const order = previousOrder ?? 0
    const legs = [shipped, arrived].map((quantity, i) => {
      const destination = stops[index + i]
      // Production finishes on site and has no incoming vehicle.
      const origin = stops[index + i + 1] ?? destination
      const length = origin - destination
      // Fixed clearance keeps long trips close to the loading bays at both ends.
      const inset = Math.min(35, length * .12)
      const start = i === 0 ? 900 : 200
      const time = Math.min(2400, Math.max(1200, length * 1.65))
      return { quantity, origin: origin - inset, destination: destination + inset, start, time }
    })
    const duration = Math.max(...legs.map(leg => leg.start + leg.time))
    const ease = (t: number) => t * t * (3 - 2 * t)
    function phase(elapsed: number, offset: number, length: number) {
      return Math.max(0, Math.min(1, (elapsed - offset) / length))
    }
    function caption(index: number, quantity: number, x: number, y: number, progress: number) {
      const tag = tags[index]
      tag.hidden = !quantity || progress <= 0 || progress >= 1
      if (tag.hidden) return
      const action = [t('shipped'), t('received'), supplier ? t('ordered') : t('queued')][index]
      tag.textContent = `${quantity} ${action}`
      tag.style.left = Math.max(15, Math.min(85, x / 12)) + '%'
      tag.style.top = Math.max(9, y / 6) + '%'
      tag.style.opacity = String(Math.min(1, progress * 8, (1 - progress) * 6))
    }
    function render(now: number) {
      const elapsed = animate ? Math.max(0, now - start) : duration
      // Orders travel first. Receipts unload before this round's dispatch.
      const flight = phase(elapsed, 0, 850)
      const lift = Math.sin(flight * Math.PI)
      const target = supplier ?? source
      const x = source.x + (target.x - source.x) * ease(flight)
      const altitude = harbor ? 32 + 40 * lift : 65 + 110 * lift
      const y = source.y + (target.y - source.y) * ease(flight) - altitude
      envelope.visible = flight < 1 && order > 0 && !!supplier
      if (envelope.visible) {
        envelope.position.set(x, y)
        envelope.scale.set(.55 * Math.min(1, lift * 4))
        envelope.rotation = (flight - .5) * .8
      }
      caption(2, order, x, y - 51, flight)
      vehicles.forEach((vehicle, i) => {
        const { quantity, origin, destination, start, time } = legs[i]
        const progress = phase(elapsed, start, time)
        vehicle.visible = quantity > 0 && (i === 0 || !!supplier) && progress > 0
        if (!vehicle.visible) {
          caption(i, quantity, source.x, source.y - 25, progress)
          return
        }
        const travel = origin + (destination - origin) * ease(progress)
        const [tx, ty] = position(travel)
        let turn = 0
        if (harbor) {
          // A truck travels right on the south quay and left along the north.
          // Follow the bend rather than flipping direction halfway over the bridge.
          const [nextX, nextY] = position(travel - 4)
          const right = nextX > tx
          vehicle.scale.x = right ? .62 : -.62
          turn = Math.atan2(nextY - ty, Math.abs(nextX - tx)) * (right ? 1 : -1)
        }
        const bounce = Math.sin(progress * Math.PI)
        vehicle.position.set(tx, ty + bounce * Math.sin(progress * 36) * 1.8)
        vehicle.rotation = turn + bounce * Math.sin(progress * 24) * .035
        caption(i, quantity, tx, ty - 66, progress)
      })
      app.render()
      if (elapsed < duration) frame = requestAnimationFrame(render)
    }
    render(start)
  }
  return {
    update,
    setNight,
    destroy() {
      cancelAnimationFrame(frame)
      tags.forEach(tag => tag.remove())
      markers.forEach(marker => marker.remove())
      app.destroy(true, { children: true, texture: true, textureSource: true })
    },
  }
}
