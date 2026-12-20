// Visitors play with the profile through issues:
//   "guestbook: sign"  -> adds the visitor's handle to the SalehOS guestbook
//   "ttt: move N"      -> plays X on cell N (0-8); SalehOS answers with O
// The workflow passes the issue through env (never through the shell), this script
// updates data/*.json, the SVGs and the marked blocks in README.md, and writes the
// reply comment to .reply.md. Run `node scripts/play.mjs --init` to rebuild everything.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const REPO = process.env.GITHUB_REPOSITORY || 'SeN75/SeN75'
const C = { phosphor: '#9fd49a', ink: '#e6f3e3', leaf: '#7fb07a', moss: '#5f8f5a', bezel: '#2a4228', desk: '#3e593a', night: '#0d160c', void: '#071006' }
const p = (...a) => join(ROOT, ...a)
const readJson = (f, d) => (existsSync(p(f)) ? JSON.parse(readFileSync(p(f), 'utf8')) : d)
const writeJson = (f, v) => { mkdirSync(dirname(p(f)), { recursive: true }); writeFileSync(p(f), JSON.stringify(v, null, 2) + '\n') }
const write = (f, s) => { mkdirSync(dirname(p(f)), { recursive: true }); writeFileSync(p(f), s) }
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const issueUrl = (title, body) => `https://github.com/${REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`
const fontCss = () => `@font-face{font-family:PixelAE;src:url(data:font/ttf;base64,${readFileSync(p('assets/fonts/PixelAE-Regular.ttf')).toString('base64')}) format('truetype')}`
const stamp = () => Date.now().toString(36)

function replaceBlock(name, html) {
  const f = p('README.md')
  const s = readFileSync(f, 'utf8')
  const re = new RegExp(`<!-- ${name}:START -->[\\s\\S]*?<!-- ${name}:END -->`)
  if (!re.test(s)) throw new Error(`README has no ${name} block`)
  writeFileSync(f, s.replace(re, `<!-- ${name}:START -->\n${html}\n<!-- ${name}:END -->`))
}

/* ---------------- guestbook ---------------- */
const SIGN = issueUrl('guestbook: sign', 'Press "Create" and your handle goes into the SalehOS guestbook. No need to write anything.')

function guestbookSvg(g) {
  const W = 840, rows = g.entries.slice(0, 8), H = 120 + Math.max(rows.length, 1) * 30 + 40
  const lines = rows.length
    ? rows.map((e, i) => `<text x="32" y="${118 + i * 30}" class="t" style="animation-delay:${(0.3 + i * 0.15).toFixed(2)}s">@${esc(e.login)}<tspan class="dim"> ${'.'.repeat(Math.max(2, 26 - e.login.length))} ${e.date}</tspan></text>`).join('')
    : `<text x="32" y="118" class="t dim">no visitors yet. be the first.</text>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="SalehOS guestbook: ${g.total} visitors signed">
<style>${fontCss()}
text{font-family:PixelAE,monospace;fill:${C.ink}}
.h{font-size:22px;fill:${C.leaf};letter-spacing:2px}.t{font-size:20px;animation:in .01s steps(1) backwards}.dim{fill:${C.leaf}}
.cur{fill:${C.phosphor};animation:blink 1s steps(1) infinite}
@keyframes in{from,to{opacity:0}}@keyframes blink{50%{opacity:0}}
@media (prefers-reduced-motion:reduce){.t{animation:none}}
</style>
<rect width="${W}" height="${H}" rx="14" fill="${C.night}"/>
<rect x="3" y="3" width="${W - 6}" height="${H - 6}" rx="12" fill="none" stroke="${C.bezel}" stroke-width="6"/>
<rect x="6" y="6" width="${W - 12}" height="40" rx="8" fill="${C.bezel}"/>
<text x="24" y="33" class="h">guestbook.exe</text>
<text x="${W - 24}" y="33" class="h" text-anchor="end">${g.total} signed</text>
<text x="32" y="84" class="t dim">&gt; who visited</text>
${lines}
<text x="32" y="${H - 22}" class="t dim">&gt; sign</text><rect class="cur" x="92" y="${H - 38}" width="10" height="20"/>
</svg>`
}

function renderGuestbook(g) {
  write('assets/guestbook.svg', guestbookSvg(g))
  replaceBlock('GUESTBOOK', `<a href="${SIGN}"><img src="assets/guestbook.svg?v=${stamp()}" width="100%" alt="SalehOS guestbook, ${g.total} visitors signed. Click to sign."></a>
<p align="center"><a href="${SIGN}"><img src="assets/btn-sign.svg" height="44" alt="Sign the guestbook"></a></p>`)
}

function sign(login) {
  const g = readJson('data/guestbook.json', { total: 0, entries: [] })
  const date = new Date().toISOString().slice(0, 10)
  const had = g.entries.some((e) => e.login === login)
  g.entries = [{ login, date }, ...g.entries.filter((e) => e.login !== login)].slice(0, 200)
  if (!had) g.total += 1
  writeJson('data/guestbook.json', g)
  renderGuestbook(g)
  return had
    ? `Welcome back @${login}. You are already in the SalehOS guestbook, moved you to the top.`
    : `Thanks @${login}, you are now in the SalehOS guestbook. Visitor #${g.total}.`
}

/* ---------------- tic-tac-toe ---------------- */
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]]
const winner = (b) => { for (const [a, c, d] of LINES) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a]; return b.every(Boolean) ? 'draw' : null }
function minimax(b, me) {
  const w = winner(b)
  if (w === 'O') return { s: 1 }
  if (w === 'X') return { s: -1 }
  if (w === 'draw') return { s: 0 }
  let best = { s: me === 'O' ? -2 : 2 }
  b.forEach((v, i) => {
    if (v) return
    b[i] = me
    const r = minimax(b, me === 'O' ? 'X' : 'O')
    b[i] = ''
    if ((me === 'O' && r.s > best.s) || (me === 'X' && r.s < best.s)) best = { s: r.s, i }
  })
  return best
}
// SalehOS plays well but not perfectly, so visitors can win now and then.
function botMove(b) {
  const free = b.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0)
  if (Math.random() < 0.25) return free[Math.floor(Math.random() * free.length)]
  return minimax([...b], 'O').i
}

const cellSvg = (v) => {
  const px = (rows, color) => rows.flatMap((r, y) => [...r].map((ch, x) => (ch === '#' ? `<rect x="${x * 8 + 16}" y="${y * 8 + 16}" width="8" height="8" fill="${color}"/>` : ''))).join('')
  const X = ['##....##', '###..###', '.######.', '..####..', '..####..', '.######.', '###..###', '##....##']
  const O = ['..####..', '.######.', '###..###', '##....##', '##....##', '###..###', '.######.', '..####..']
  const body = v === 'X' ? px(X, C.phosphor) : v === 'O' ? px(O, C.leaf) : `<rect x="44" y="44" width="8" height="8" fill="${C.moss}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96" shape-rendering="crispEdges"><rect width="96" height="96" fill="${C.void}"/><rect x="3" y="3" width="90" height="90" fill="none" stroke="${C.bezel}" stroke-width="6"/>${body}</svg>`
}

function renderTtt(t) {
  const rows = [0, 1, 2].map((r) => [0, 1, 2].map((c) => {
    const i = r * 3 + c, v = t.board[i]
    const img = `<img src="assets/ttt/${v ? v.toLowerCase() : 'e'}.svg" width="88" alt="${v || `empty cell ${i}`}">`
    return v && !t.over ? img : `<a href="${issueUrl(`ttt: move ${i}`, 'Press "Create" to play. SalehOS answers in about a minute.')}">${img}</a>`
  }).join('')).join('<br>\n')
  const s = t.stats
  replaceBlock('TTT', `<p align="center"><img src="assets/ttt/head.svg" width="300" alt="tictactoe.exe: you are X, SalehOS is O"></p>
<p align="center">
${rows}
</p>
<p align="center"><sub>${esc(t.message)}<br>games ${s.games} · visitors won ${s.x} · SalehOS won ${s.o} · draws ${s.draw}</sub></p>`)
}

function ttt(login, cell) {
  const t = readJson('data/ttt.json', { board: Array(9).fill(''), over: false, message: '', stats: { games: 0, x: 0, o: 0, draw: 0 }, players: [] })
  if (t.over) { t.board = Array(9).fill(''); t.over = false; t.players = [] }
  if (!(cell >= 0 && cell <= 8)) return `That move did not read as a cell. Use the board on the profile.`
  if (t.board[cell]) return `Cell ${cell} is taken already, @${login}. The board may have changed: refresh the profile and pick an empty one.`
  t.board[cell] = 'X'
  if (!t.players.includes(login)) t.players.push(login)
  let w = winner(t.board), reply
  if (!w) { const m = botMove(t.board); t.board[m] = 'O'; w = winner(t.board); reply = `@${login} played ${cell}, SalehOS answered ${m}.` }
  else reply = `@${login} played ${cell}.`
  const who = t.players.map((u) => '@' + u).join(', ')
  if (w) {
    t.over = true; t.stats.games += 1
    if (w === 'X') { t.stats.x += 1; t.message = `${who} beat SalehOS. New game: pick any cell.`; reply += ' You won. Nice.' }
    else if (w === 'O') { t.stats.o += 1; t.message = `SalehOS won against ${who}. Your revenge: pick any cell.`; reply += ' SalehOS won this one.' }
    else { t.stats.draw += 1; t.message = `Draw with ${who}. New game: pick any cell.`; reply += ' Draw.' }
  } else t.message = `Last move by @${login}. Your turn: you are X.`
  writeJson('data/ttt.json', t)
  renderTtt(t)
  return reply + `\n\n[Back to the profile](https://github.com/${REPO.split('/')[0]})`
}

/* ---------------- static pieces + entry ---------------- */
function statics() {
  for (const v of ['X', 'O', '']) write(`assets/ttt/${v ? v.toLowerCase() : 'e'}.svg`, cellSvg(v))
  const box = (w, h, label, glow) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><style>${fontCss()}text{font-family:PixelAE,monospace}</style><rect width="${w}" height="${h}" fill="${C.bezel}"/><rect x="3" y="3" width="${w - 6}" height="${h - 6}" fill="${glow ? C.moss : C.night}" stroke="${C.void}" stroke-width="3"/><text x="${w / 2}" y="${h / 2 + 7}" text-anchor="middle" font-size="20" fill="${glow ? C.void : C.leaf}">${label}</text></svg>`
  write('assets/ttt/head.svg', box(300, 44, 'tictactoe.exe · you are X'))
  write('assets/btn-sign.svg', box(260, 44, '&gt; sign the guestbook', true))
}

const title = (process.env.ISSUE_TITLE || '').trim().toLowerCase()
const login = (process.env.ISSUE_USER || '').replace(/[^A-Za-z0-9-]/g, '')
let reply = ''
if (process.argv.includes('--init')) {
  statics()
  renderGuestbook(readJson('data/guestbook.json', { total: 0, entries: [] }))
  const t = readJson('data/ttt.json', { board: Array(9).fill(''), over: false, message: 'Pick any cell to start. You are X.', stats: { games: 0, x: 0, o: 0, draw: 0 }, players: [] })
  writeJson('data/ttt.json', t); renderTtt(t)
} else if (title.startsWith('guestbook')) reply = sign(login)
else if (title.startsWith('ttt')) reply = ttt(login, Number((title.match(/move\s+(\d)/) || [])[1]))
if (reply) writeFileSync(p('.reply.md'), reply)
console.log(reply || 'nothing to do')
