import { copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'

// Ship the original notices for the entire browser dependency tree, including
// the locally hosted typeface, even when the bundler removes code comments.
const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8'))
const notices = []
for (const [path, metadata] of Object.entries(packages)) {
  if (!path || metadata.dev) continue
  const license = readdirSync(path).find(name => /^license(\.md|\.txt)?$/i.test(name))
  if (!license) throw new Error(`Missing license for ${path}`)
  const name = path.split('node_modules/').at(-1)
  notices.push(`${name} ${metadata.version}\n\n${readFileSync(path + '/' + license, 'utf8').trim()}`)
}
writeFileSync('game/dist/THIRD-PARTY-NOTICES.txt', notices.join('\n\n--------\n\n') + '\n')
copyFileSync('LICENSE.md', 'game/dist/LICENSE.md')
