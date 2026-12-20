// Builds assets/stats.svg: a SalehOS terminal with live GitHub numbers and an animated contribution grid.
// Runs in the profile repo's GitHub Action every day. No packages needed (Node 20+).
//   node scripts/stats.mjs            -> real data (needs GH_TOKEN and GH_USER)
//   node scripts/stats.mjs --demo     -> sample numbers, for a preview without a token
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const USER = process.env.GH_USER || 'SeN75'
const DEMO = process.argv.includes('--demo')

// Terminal Green (promo-ad/BRAND.md). Do not add colours here.
const C = { phosphor: '#9fd49a', ink: '#e6f3e3', leaf: '#7fb07a', moss: '#5f8f5a', bezel: '#2a4228', desk: '#3e593a', night: '#0d160c', void: '#071006' }
const LEVELS = ['#14210f', C.bezel, '#46703f', C.moss, C.phosphor] // grid shades, dark to the one glow

async function fetchData() {
  const query = `query($login:String!){ user(login:$login){
    contributionsCollection{ totalCommitContributions contributionCalendar{ totalContributions weeks{ contributionDays{ contributionCount date } } } }
    repositories(ownerAffiliations:OWNER, isFork:false, first:100, orderBy:{field:PUSHED_AT,direction:DESC}){ totalCount
      nodes{ stargazerCount languages(first:6, orderBy:{field:SIZE,direction:DESC}){ edges{ size node{ name } } } } } } }`
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${process.env.GH_TOKEN}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-stats' },
    body: JSON.stringify({ query, variables: { login: USER } }),
  })
  const json = await res.json()
  if (json.errors) throw new Error(JSON.stringify(json.errors))
  const u = json.data.user
  const days = u.contributionsCollection.contributionCalendar.weeks.flatMap((w) => w.contributionDays)
  const langs = {}
  for (const r of u.repositories.nodes) for (const e of r.languages.edges) langs[e.node.name] = (langs[e.node.name] || 0) + e.size
  return {
    commits: u.contributionsCollection.totalCommitContributions,
    total: u.contributionsCollection.contributionCalendar.totalContributions,
    repos: u.repositories.totalCount,
    stars: u.repositories.nodes.reduce((a, r) => a + r.stargazerCount, 0),
    days: days.map((d) => d.contributionCount),
    langs,
  }
}

function demoData() {
  let seed = 7
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280)
  const days = Array.from({ length: 371 }, (_, i) => (rnd() < 0.3 ? 0 : Math.floor(rnd() * rnd() * 14 + (i % 7 < 5 ? 1 : 0))))
  return { commits: 1284, total: 1512, repos: 42, stars: 87, days, langs: { TypeScript: 60, HTML: 14, SCSS: 11, Python: 8, Dart: 7 } }
}

const streaks = (days) => {
  let best = 0, run = 0
  for (const d of days) { run = d > 0 ? run + 1 : 0; best = Math.max(best, run) }
  let cur = 0
  for (let i = days.length - 1; i >= 0; i--) { if (days[i] > 0) cur++; else if (i === days.length - 1) continue; else break }
  return { best, cur }
}

function svg(d) {
  const W = 840, H = 420
  const font = (f) => readFileSync(join(ROOT, 'assets/fonts', f)).toString('base64')
  const { best, cur } = streaks(d.days)
  // shade by quartiles of the active days, so one huge day does not flatten the rest
  const active = d.days.filter((n) => n > 0).sort((a, b) => a - b)
  const q = (p) => active[Math.floor(p * (active.length - 1))] ?? 1
  const [q1, q2, q3] = [q(0.25), q(0.5), q(0.75)]
  const level = (n) => (n === 0 ? 0 : n <= q1 ? 1 : n <= q2 ? 2 : n <= q3 ? 3 : 4)

  // contribution grid: 53 weeks x 7 days, lights up column by column
  const days = d.days.slice(-53 * 7)
  const cell = 11, gap = 3, gx = 32, gy = 262
  const grid = days.map((n, i) => {
    const col = Math.floor(i / 7), row = i % 7
    return `<rect class="c" x="${gx + col * (cell + gap)}" y="${gy + row * (cell + gap)}" width="${cell}" height="${cell}" fill="${LEVELS[level(n)]}" style="animation-delay:${(2.2 + col * 0.03).toFixed(2)}s"/>`
  }).join('')

  // languages: top 5 as pixel bars
  const total = Object.values(d.langs).reduce((a, b) => a + b, 0) || 1
  const top = Object.entries(d.langs).sort((a, b) => b[1] - a[1]).slice(0, 5)
  const bars = top.map(([name, v], i) => {
    const pct = Math.round((v / total) * 100), y = 100 + i * 30, w = Math.max(4, Math.round(pct * 1.8))
    return `<g class="l" style="animation-delay:${(1.2 + i * 0.12).toFixed(2)}s"><text x="560" y="${y}" class="s">${name}</text><rect x="660" y="${y - 12}" width="${w}" height="12" fill="${i === 0 ? C.phosphor : C.moss}"/><text x="${668 + w}" y="${y}" class="s dim">${pct}%</text></g>`
  }).join('')

  const lines = [
    ['> git log --author=saleh --since=1y', 'dim'],
    [`contributions .. ${d.total.toLocaleString('en')}`, ''],
    [`busiest day .... ${Math.max(0, ...d.days)}`, ''],
    [`streak ......... ${cur}d  (best ${best}d)`, ''],
    [`repos .......... ${d.repos}   stars ${d.stars}`, ''],
  ].map(([t, cls], i) => `<text x="32" y="${100 + i * 30}" class="t ${cls}" style="animation-delay:${(0.3 + i * 0.25).toFixed(2)}s">${t}</text>`).join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${USER} GitHub stats: ${d.total} contributions in the last year">
<style>
@font-face{font-family:PixelAE;src:url(data:font/ttf;base64,${font('PixelAE-Regular.ttf')}) format('truetype')}
text{font-family:PixelAE,monospace;fill:${C.ink}}
.h{font-size:22px;fill:${C.leaf};letter-spacing:2px}
.t{font-size:20px;animation:in .01s steps(1) backwards}
.s{font-size:17px}
.dim{fill:${C.leaf}}
.l{animation:in .01s steps(1) backwards}
.c{animation:in .01s steps(1) backwards}
.cur{fill:${C.phosphor};animation:blink 1s steps(1) infinite}
.glow{filter:drop-shadow(0 0 6px ${C.phosphor})}
@keyframes in{from,to{opacity:0}} /* hidden only while waiting its turn; visible if animation never runs */
@keyframes blink{50%{opacity:0}}
@media (prefers-reduced-motion:reduce){.t,.l,.c{animation:none}}
</style>
<rect width="${W}" height="${H}" rx="14" fill="${C.night}"/>
<rect x="3" y="3" width="${W - 6}" height="${H - 6}" rx="12" fill="none" stroke="${C.bezel}" stroke-width="6"/>
<rect x="6" y="6" width="${W - 12}" height="40" rx="8" fill="${C.bezel}"/>
<text x="24" y="33" class="h">SALEH-OS  ~/github/${USER}</text>
${[0, 1, 2].map((i) => `<rect x="${W - 90 + i * 24}" y="18" width="14" height="14" fill="${i === 2 ? C.phosphor : C.moss}"/>`).join('')}
${lines}
<text x="560" y="70" class="s dim">top languages</text>
${bars}
<text x="32" y="246" class="s dim">last 12 months</text>
${grid}
<rect class="cur glow" x="${32 + 12 * 0}" y="${H - 36}" width="10" height="18"/>
<text x="52" y="${H - 21}" class="s dim">updated ${new Date().toISOString().slice(0, 10)}</text>
</svg>`
}

const data = DEMO ? demoData() : await fetchData()
const out = join(ROOT, 'assets/stats.svg')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, svg(data))
console.log(`wrote ${out} (${data.total} contributions)`)
