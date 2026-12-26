import type { brush } from './board.ts'
import type { Role } from './engine/scenario.ts'

type Point = [number, number]

// The same polyline is used for painting the quayside road and moving vehicles.
// Stop numbers locate loading bays and allow the chain to turn over the bridge.
const road: Point[] = [
  [-25, 197], [145, 221], [428, 198], [712, 221], [995, 197],
  [1110, 213], [1145, 245], [1145, 461], [1110, 498],
  [995, 522], [712, 502], [428, 528], [145, 506], [-30, 543],
]
const distance = [0]
for (let i = 1; i < road.length; i++) {
  const [x, y] = road[i]
  distance.push(distance[i - 1] + Math.hypot(x - road[i - 1][0], y - road[i - 1][1]))
}

function site(id: Role, name: string, stop: number) {
  return { id, name, x: road[stop][0], y: stop <= 4 ? 113 : 413, junction: distance[stop] }
}

export const harborSites = [
  site('shop', 'Retailer', 1), site('market', 'Market', 2),
  site('wholesale', 'Wholesaler', 3), site('depot', 'Distributor', 4),
  site('port', 'Port', 9), site('freight', 'Freight', 10),
  site('storage', 'Warehouse', 11), site('brewery', 'Brewery', 12),
]

export function harborPosition(travel: number): Point {
  if (travel <= 0) return road[0]
  if (travel >= distance[distance.length - 1]) return road[road.length - 1]
  const to = distance.findIndex(d => d > travel)
  const [x, y] = road[to - 1]
  const progress = (travel - distance[to - 1]) / (distance[to] - distance[to - 1])
  return [x + progress * (road[to][0] - x), y + progress * (road[to][1] - y)]
}

export function drawHarbor(ctx: CanvasRenderingContext2D, { line, oval, iso }: ReturnType<typeof brush>, active: readonly Role[]) {
  let seed = 719
  function random() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const sand = '#efd9ab'
  const stone = '#88796a'
  const deep = '#286578'
  const roadColor = '#647b7e'
  const wave = '#a4f3ea'
  const ivory = '#fff4d8'
  function rect(color: string, x: number, y: number, w: number, h: number) {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }

  // Stone wharves on either side of the channel. The lower bank opens out to sea.
  rect(sand, 0, 0, 1200, 600)
  for (let i = 0; i < 1800; i++) {
    oval(random() < .5 ? '#d2ac762b' : '#fff1cf4a', random() * 1200, random() * 600, random() * 22, random() * 6)
  }
  for (let i = 0; i < 3500; i++) {
    oval('#b69c732e', random() * 1200, random() * 600, random() * 4, random() * 1.5)
  }
  function channel(y: number, depth: number) {
    rect(deep, 0, y, 1200, depth)
    rect('#219eb3', 0, y + 3, 1200, depth - 6)
    rect('#45c4ce', 0, y + 8, 1200, depth - 16)
    rect('#46b8c5', 0, y + 18, 1200, depth - 36)
    for (let i = 0; i < 550; i++) {
      const px = random() * 1200, py = y + 5 + random() * (depth - 10)
      line(random() < .5 ? '#138ea654' : '#e5fff88c', 1 + random() * 2, [px, py], [px + random() * 16, py])
    }
    for (const edge of [y, y + depth]) {
      const level = edge === y ? y - 6 : edge
      rect(stone, 0, level, 1200, 7)
      for (let x = -6; x < 1200; x += 24) {
        rect('#ead4a6', x, level, 22, 3)
        if (x % 96 === 42) {
          oval('#314752', x, level + 3, 6, 3)
          oval('#637889', x, level - 1, 5, 2)
        }
      }
    }
  }
  channel(249, 112)
  channel(568, 150)

  function container(x: number, y: number, shade: number) {
    const { box, at } = iso(x, y)
    const palette = [
      ['#f68e53', '#cf4d36', '#98382a'], ['#99dfcf', '#289892', '#1d6873'],
      ['#fedd72', '#e9a03c', '#c3752b'], ['#91b5d2', '#527b9f', '#395d78'],
    ][shade % 4]
    box(0, 0, 0, 34, 15, 15, palette[0], palette[1], palette[2])
    for (let i = 2; i < 34; i += 4) {
      line('#ffffff4a', 1, at(i, 15, 2), at(i, 15, 13))
      line('#66312645', 1, at(i, 1, 15), at(i, 14, 15))
    }
    line('#fff3cf99', 1, at(34, 7, 2), at(34, 7, 13))
  }

  function ship(x: number, y: number, scale: number) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(scale, scale)
    for (let i = 0; i < 80; i++) {
      const px = -92 - random() * 70, py = (random() - .5) * 39
      line(wave, 1.6, [px, py], [px + random() * 20, py])
    }
    oval('#165e734d', 4, 4, 112, 22)
    for (const [level, color] of [[4, '#df6440'], [0, '#254659'], [-11, '#f4edd4'], [-15, '#738c8c']] as const) {
      line(color, 0, [-95, level - 16], [68, level - 16], [107, level], [74, level + 16], [-88, level + 16])
    }
    rect('#fff8d8', -83, -50, 34, 40)
    rect('#90b7bd', -83, -40, 34, 8)
    for (let i = 0; i < 4; i++) rect('#29546a', -81 + i * 8, -39, 5, 6)
    rect('#d05732', -87, -53, 42, 5)
    rect('#eeb44f', -82, -64, 10, 11)
    rect('#244857', -82, -67, 10, 4)
    line('#274450', 2, [-60, -53], [-60, -75])
    line('#ff6546', 0, [-60, -75], [-43, -71], [-60, -66])
    for (let i = 0; i < 4; i++) {
      const bx = -43 + i * 29
      rect(['#d9603f', '#319d8a', '#f4b044', '#477e99'][i], bx, -34, 27, 24)
      rect('#fff9dc6b', bx, -34, 27, 6)
      for (let k = 3; k < 27; k += 5) rect('#1c3e4f42', bx + k, -28, 2, 18)
    }
    for (let i = 0; i < 7; i++) oval('#b9dae2', -74 + i * 24, 8, 2, 2)
    line(wave, 2, [54, 25], [85, 19], [111, 1], [92, -10])
    ctx.restore()
  }
  ship(330, 307, .9)
  ship(719, 603, .84)

  function sail(x: number, y: number, scale: number) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(scale, scale)
    oval('#14677b88', 4, 2, 30, 6)
    line('#ad4b35', 0, [-28, -6], [30, -6], [17, 4], [-17, 4])
    line(ivory, 3, [-28, -6], [30, -6])
    line('#775436', 2, [0, -6], [0, -63])
    line('#fff9db', 0, [-2, -60], [-2, -11], [-26, -11])
    line('#f1bd56', 0, [3, -50], [24, -12], [3, -12])
    line('#e86a43', 0, [0, -64], [14, -61], [0, -57])
    ctx.restore()
  }
  sail(100, 326, .92)
  sail(620, 294, .59)
  sail(699, 340, .79)
  sail(53, 603, .9)

  if (!active.length) return
  // Asphalt, shoulder and painted center line are laid over a timber bridge.
  rect('#17596d88', 1115, 249, 76, 112)
  rect('#77533e', 1112, 241, 66, 131)
  for (let y = 241; y <= 370; y += 6) rect('#d19861', 1112, y, 66, 5)
  line('#c1a684', 38, ...road)
  line('#fff5d5', 33, ...road)
  line(roadColor, 28, ...road)
  ctx.setLineDash([12, 12])
  line('#f3e5b3', 2.5, ...road)
  ctx.setLineDash([])
  for (const { id, x, y, junction } of harborSites) {
    if (!active.includes(id)) continue
    const stop = harborPosition(junction)
    line('#fff5d5', 22, [x, y], stop)
    line(roadColor, 17, [x, y], stop)
    if (active.length < harborSites.length) continue // The shortened route has its own arrows.
    const margin = 30
    const direction = y > 300 ? 1 : -1
    const [tx, ty] = harborPosition(junction - margin)
    line('#ffe690', 3, [tx - direction * 5, ty - 6], [tx + direction * 2, ty], [tx - direction * 5, ty + 6])
  }
  for (const x of [1116, 1174]) {
    line('#57352e', 5, [x, 243], [x, 366])
    for (const y of [247, 359]) {
      for (let i = 0; i < 4; i++) rect(i % 2 ? ivory : '#d26041', x - 5, y - 35 + i * 9, 10, 9)
      oval('#812e2a', x, y - 36, 6, 3)
      oval('#ffd876', x, y - 40, 4, 5)
    }
    line('#bd4d35', 3, [x, 216], [x + 5, 275], [x + 5, 301], [x, 324])
  }

  function palm(x: number, y: number, size: number) {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(size, size)
    oval('#62533440', 8, 0, 25, 8)
    line('#7d583d', 7, [0, 0], [1, -24], [-6, -52])
    line('#c3904b', 3, [-2, 0], [-1, -24], [-8, -52])
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4
      const dx = Math.cos(angle) * 35, dy = Math.sin(angle) * 17
      const tip: Point = [-6 + dx, -44 + dy]
      line(i % 2 ? '#237456' : '#399052', 0, [-6, -52], [-6 + dx / 2 - 7, -65 + dy / 2], tip,
        [-6 + dx / 2 + 5, -50 + dy / 2])
      line(i % 2 ? '#7ec251' : '#badb66', 3, [-6, -52], [-6 + dx / 2, -60 + dy / 2], tip)
    }
    ctx.restore()
  }
  for (const [x, y] of [[38, 84], [231, 110], [302, 65], [532, 125], [823, 112],
    [1073, 74], [1183, 165], [25, 443], [279, 457], [549, 433], [1067, 474]] as Point[]) {
    palm(x + 24, y - 20, .7)
    palm(x, y, 1.02)
  }
  for (const [x, y] of [[185, -19], [547, -11], [870, 26], [1060, -11], [295, 377], [796, 374], [926, 539]] as Point[]) {
    container(x, y, x)
    container(x + 35, y + 17, x + 2)
    container(x - 16, y + 8, x + 1)
  }

  function hall(x: number, y: number, theme: Exclude<Role, 'port' | 'freight'>) {
    const { at, box } = iso(x, y - 34)
    const store = theme === 'shop' || theme === 'market'
    const brick = theme === 'brewery'
    const roof = {
      shop: '#cf5939', market: '#21977f', wholesale: '#458dab',
      depot: '#455d8a', storage: '#b46539', brewery: '#b9462f',
    }[theme]
    box(-6, -6, 0, 81, 81, 5, ivory, '#c5a270', '#95705b')
    box(0, 0, 5, 69, 69, 43, ivory, brick ? '#d07b48' : '#ffeaba', brick ? '#934c3c' : '#bc9564')
    for (let k = 5; k < 66; k += 16) {
      box(k, 69, 6, 12, 1, 30, '#a87648', '#47392b', '#a88147')
      box(k + 1, 70, 8, 10, 1, 26, '#61919a', '#428690', '#22535a')
      box(k, 71, 8, 11, 1, 4, sand, ivory, stone)
      box(69, k, 17, 1, 10, 18, '#eab279', '#6c4938', '#245464')
      box(70, k + 1, 19, 1, 8, 14, '#53929a', '#48758b', '#488493')
    }
    if (!store && !brick) {
      for (const k of [3, 35]) {
        box(k, 71, 5, 28, 1, 34, '#845a44', '#485b5b', '#797652')
        for (let z = 17; z < 38; z += 5) box(k + 2, 72, z, 24, 1, 4, '#a1aaa2', '#7a908a', '#597264')
      }
    }
    const ridge = 68
    line('#aa7952', 0, at(69, 0, 48), at(69, 34, ridge), at(69, 69, 48))
    line(roof, 0, at(-4, 34, ridge), at(-4, 0, 48), at(73, 0, 48), at(73, 34, ridge))
    line(roof, 0, at(-4, 34, ridge), at(-4, 73, 48), at(73, 73, 48), at(73, 34, ridge))
    line('#fff9d44f', 0, at(-4, 34, ridge), at(-4, 73, 48), at(73, 73, 48), at(73, 34, ridge))
    for (let k = 0; k < 70; k += 7) line('#fef2c670', 2, at(k, 34, ridge), at(k, 73, 48))
    line('#70482d', 5, at(-4, 73, 48), at(73, 73, 48), at(73, 34, ridge), at(73, 0, 48))
    line(ivory, 2, at(-4, 73, 50), at(73, 73, 50), at(73, 34, ridge + 2), at(73, 0, 50))
    if (brick || theme === 'shop') {
      box(14, 14, 54, 10, 10, 24, '#8e4935', '#bd623c', '#9c4c35')
      box(12, 12, 78, 14, 14, 4, '#a35b3c', ivory, '#bda574')
    }
    if (store) {
      for (let k = 0; k < 70; k += 7) {
        const color = k % 14 ? ivory : theme === 'shop' ? '#e95139' : '#229474'
        line(color, 0, at(k, 70, 41), at(k + 7, 70, 41), at(k + 7, 85, 32), at(k, 85, 32))
        box(k, 85, 26, 7, 1, 6, color, color, color)
      }
    }
  }

  function crane(x: number, y: number) {
    const { box } = iso(x, y - 14)
    box(0, 0, 0, 46, 40, 8, '#bdb199', '#968168', '#7c6d63')
    for (const side of [-1, 1]) {
      line('#aa5e2e', 11, [x + side * 26, y], [x, y - 84])
      line('#ffbc39', 7, [x + side * 26 - 2, y], [x - 2, y - 84])
    }
    for (let i = 0; i < 4; i++) {
      const dy = y - i * 15
      line('#c87927', 4, [x - 22 + i * 4, dy], [x + 18 - i * 4, dy - 15])
    }
    line('#304453', 2, [x + 33, y - 64], [x - 5, y - 114], [x - 112, y - 85])
    line('#aa5e2e', 8, [x - 5, y - 72], [x - 5, y - 114])
    line('#ffca44', 5, [x - 7, y - 72], [x - 7, y - 114])
    line('#9a4c29', 13, [x + 31, y - 64], [x - 112, y - 85])
    line('#ffb932', 8, [x + 31, y - 66], [x - 112, y - 87])
    box(-7, -8, 51, 24, 23, 19, '#ffdc5f', '#cd6626', '#a14b29')
    box(-7, 15, 59, 24, 1, 8, ivory, deep, stone)
    for (const d of [-3, 3]) line('#29475f', 2, [x - 103 + d, y - 85], [x - 103 + d, y - 42])
    container(x - 106, y - 36, 1)
  }
  for (const site of harborSites) {
    const { x, y, id } = site
    if (!active.includes(id)) {
      const side = x % 2 ? 1 : -1
      palm(x - side * 49, y + 6, .95)
      palm(x - side * 26, y + 19, .68)
      if (id === 'market' || id === 'storage' || id === 'depot') {
        palm(x + 35 * side, y + 7, .82)
      } else {
        container(x + 35 * side, y + 7, x)
        container(x + 35 * side - 16, y + 15, x + 1)
      }
      continue
    }
    oval('#73552a36', x + 10, y + 4, 81, 31)
    if (id === 'port') {
      crane(x, y)
      container(x + 43, y + 5, 0)
    } else if (id === 'freight') {
      for (const dy of [7, 17]) line('#555b53', 3, [x - 110, y + dy], [x + 97, y + dy])
      for (let dx = -106; dx <= 95; dx += 10) line('#8d795e', 3, [x + dx, y + 4], [x + dx, y + 19])
      for (let i = 0; i < 3; i++) {
        const tx = x - 96 + i * 64
        rect('#273a43', tx, y - 6, 66, 12)
        for (const dx of [11, 51]) oval('#35444a', tx + dx, y + 6, 7, 7)
        if (i === 0) {
          rect('#d76536', tx, y - 40, 55, 34)
          rect('#ffb13e', tx + 25, y - 57, 30, 40)
          rect('#224d63', tx + 30, y - 51, 19, 17)
          rect('#ffc445', tx + 7, y - 48, 9, 12)
          rect('#99452c', tx + 21, y - 60, 38, 5)
        } else {
          rect(i === 1 ? '#327a88' : '#cd5837', tx + 3, y - 35, 57, 29)
          for (let k = 0; k < 9; k++) rect('#fff2cc55', tx + 7 + 6 * k, y - 32, 2, 23)
        }
      }
    } else {
      if (id === 'brewery') {
        for (let i = 0; i < 2; i++) {
          const cx = x + 50 + 34 * i
          rect('#8f9e9d', cx - 17, y - 74, 34, 75)
          rect('#f6e8c1', cx - 17, y - 74, 21, 75)
          for (let j = 0; j < 5; j++) line(stone, 2, [cx - 17, y - j * 15], [cx + 17, y - j * 15])
          line('#e06d33', 0, [cx - 19, y - 74], [cx, y - 95], [cx + 19, y - 74])
        }
      }
      hall(x, y, id)
      if (id === 'market') {
        for (let k = 0; k < 2; k++) {
          const stand = iso(x + 69 - k * 35, y - 4 + k * 19)
          stand.box(0, 0, 0, 26, 19, 11, '#88b556', '#e8b254', '#94523f')
          for (const u of [1, 23]) stand.box(u, 16, 11, 2, 2, 11, ivory, '#99664c', '#7f5135')
          stand.box(0, 0, 20, 26, 19, 4, '#f9d163', '#de6742', '#9c4c30')
          for (let u = 0; u < 26; u += 6) stand.box(u, 0, 24, 3, 19, 1, ivory, ivory, ivory)
        }
      } else if (id !== 'shop') container(x - 80, y + 8, 2)
    }
  }
}
