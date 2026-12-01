// Draft Party : sert les pages du dossier public/ et relie les joueurs d'un même salon.
// Aucune dépendance : Node.js suffit. Lancer avec `node server.js`.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

// ---------- Classement commun (base Upstash Redis, sinon mémoire) ----------
// Sur Render : variables d'environnement UPSTASH_REDIS_REST_URL et UPSTASH_REDIS_REST_TOKEN.
const DB_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const DB_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const SHARED = !!(DB_URL && DB_TOKEN);
const mem = { gids: new Set(), names: {}, games: {}, wins: {} };
async function redis(cmds) {
  const r = await fetch(DB_URL + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + DB_TOKEN, 'content-type': 'application/json' }, body: JSON.stringify(cmds) });
  if (!r.ok) throw new Error('Upstash ' + r.status);
  const out = await r.json();
  for (const x of out) if (x && x.error) throw new Error(x.error);
  return out.map(x => x.result);
}
const pairs = a => { const o = {}; for (let i = 0; i + 1 < (a || []).length; i += 2) o[a[i]] = a[i + 1]; return o; };
const nkey = n => String(n || '').trim().toLowerCase();
const cleanName = n => String(n || '').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯]/g, '').trim().slice(0, 14);
let lbCache = null, lbAt = 0;
async function getLeaderboard() {
  if (lbCache && Date.now() - lbAt < 3000) return lbCache;
  let names, games, wins;
  if (SHARED) [names, games, wins] = (await redis([['HGETALL', 'dp:names'], ['HGETALL', 'dp:games'], ['HGETALL', 'dp:wins']])).map(pairs);
  else ({ names, games, wins } = mem);
  const list = Object.keys(games).map(k => ({ n: names[k] || k, g: +games[k] || 0, w: +wins[k] || 0 }))
    .sort((a, b) => b.w - a.w || b.g - a.g || a.n.localeCompare(b.n)).slice(0, 200);
  lbCache = list; lbAt = Date.now();
  return list;
}
async function addResult(gid, players, winners) {
  if (SHARED) {
    const [first] = await redis([['SET', 'dp:gid:' + gid, '1', 'NX', 'EX', '2592000']]);
    if (first !== 'OK') return false; // partie déjà enregistrée par un autre téléphone
    const cmds = [];
    for (const n of players) {
      const k = nkey(n);
      cmds.push(['HSETNX', 'dp:names', k, n], ['HINCRBY', 'dp:games', k, '1']);
      if (winners.has(k)) cmds.push(['HINCRBY', 'dp:wins', k, '1']);
    }
    await redis(cmds);
  } else {
    if (mem.gids.has(gid)) return false;
    mem.gids.add(gid);
    for (const n of players) {
      const k = nkey(n);
      mem.names[k] = mem.names[k] || n; mem.games[k] = (mem.games[k] || 0) + 1;
      if (winners.has(k)) mem.wins[k] = (mem.wins[k] || 0) + 1;
    }
  }
  lbCache = null;
  return true;
}
function sendJson(res, code, obj) { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); }

// rooms : nom du salon -> Map(peer -> { presence, res })
const rooms = new Map();
const ok = s => typeof s === 'string' && /^[a-z0-9_.-]{1,48}$/i.test(s);

function snapshot(room) {
  return JSON.stringify({ peers: [...room.entries()].map(([peer, p]) => ({ peer, presence: p.presence })) });
}
function broadcast(name) {
  const room = rooms.get(name);
  if (!room) return;
  const msg = 'data: ' + snapshot(room) + '\n\n';
  for (const p of room.values()) if (p.res) p.res.write(msg);
}

function serveFile(req, res) {
  let url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/') url = '/index.html';
  const file = path.join(PUBLIC, path.normalize(url));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('Page introuvable'); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const name = u.searchParams.get('room'), peer = u.searchParams.get('peer');

  // Flux en direct d'un salon (Server-Sent Events)
  if (req.method === 'GET' && u.pathname === '/events') {
    if (!ok(name) || !ok(peer)) { res.writeHead(400); return res.end(); }
    if (!rooms.has(name)) {
      if (rooms.size > 500) { res.writeHead(503); return res.end(); }
      rooms.set(name, new Map());
    }
    const room = rooms.get(name);
    if (room.size >= 20 && !room.has(peer)) { res.writeHead(503); return res.end(); }
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    res.write('retry: 2000\n\n');
    const prev = room.get(peer);
    room.set(peer, { presence: prev ? prev.presence : {}, res });
    broadcast(name);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => {
      clearInterval(ping);
      const cur = room.get(peer);
      if (cur && cur.res === res) room.delete(peer);
      if (room.size === 0) rooms.delete(name); else broadcast(name);
    });
    return;
  }

  // Mise à jour de la « présence » d'un joueur (son pseudo, son action, ou l'état de la partie pour l'hôte)
  if (req.method === 'POST' && u.pathname === '/presence') {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 65536) req.destroy(); });
    req.on('end', () => {
      const room = rooms.get(name), me = room && room.get(peer);
      if (!me) { res.writeHead(404); return res.end(); }
      let patch;
      try { patch = JSON.parse(body); } catch { res.writeHead(400); return res.end(); }
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) { res.writeHead(400); return res.end(); }
      const next = { ...me.presence };
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) { delete next[k]; continue; }
        // les requêtes peuvent arriver dans le désordre : on ignore un état ou une action plus ancienne
        if ((k === 'st' || k === 'a') && next[k] && v && typeof v.s === 'number' && typeof next[k].s === 'number' && v.s < next[k].s) continue;
        next[k] = v;
      }
      if (JSON.stringify(next).length > 32768) { res.writeHead(413); return res.end(); }
      me.presence = next;
      broadcast(name);
      res.writeHead(204); res.end();
    });
    return;
  }

  // Classement : lecture
  if (req.method === 'GET' && u.pathname === '/api/leaderboard') {
    getLeaderboard().then(list => sendJson(res, 200, { dp: true, shared: SHARED, list }))
      .catch(e => { console.error('classement :', e.message); sendJson(res, 200, { dp: true, shared: false, list: [] }); });
    return;
  }
  // Classement : une partie terminée
  if (req.method === 'POST' && u.pathname === '/api/result') {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 4096) req.destroy(); });
    req.on('end', () => {
      let d;
      try { d = JSON.parse(body); } catch { return sendJson(res, 400, { ok: false }); }
      const gid = String(d && d.gid || '');
      if (!/^[a-z0-9:_.-]{4,80}$/i.test(gid) || !Array.isArray(d.players) || !Array.isArray(d.winners)) return sendJson(res, 400, { ok: false });
      const seen = new Set(), players = [];
      for (const p of d.players.slice(0, 8)) {
        const n = cleanName(p), k = nkey(n);
        if (!k || /^joueur \d+$/.test(k) || seen.has(k)) continue;
        seen.add(k); players.push(n);
      }
      const winners = new Set(d.winners.map(w => nkey(cleanName(w))).filter(k => seen.has(k)));
      if (players.length < 1 || winners.size < 1) return sendJson(res, 400, { ok: false });
      addResult(gid, players, winners).then(added => sendJson(res, 200, { ok: true, added }))
        .catch(e => { console.error('classement :', e.message); sendJson(res, 502, { ok: false }); });
    });
    return;
  }

  if (req.method === 'GET') return serveFile(req, res);
  res.writeHead(405); res.end();
});

server.listen(PORT, () => console.log('Draft Party sur le port ' + PORT + (SHARED ? ' · classement commun : base Upstash connectée' : ' · classement en mémoire seulement (pas de base configurée)')));
