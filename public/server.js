// Draft Party : sert les pages du dossier public/ et relie les joueurs d'un même salon.
// Aucune dépendance : Node.js suffit. Lancer avec `node server.js`.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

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
    req.on('data', c => { body += c; if (body.length > 16384) req.destroy(); });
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
      if (JSON.stringify(next).length > 8192) { res.writeHead(413); return res.end(); }
      me.presence = next;
      broadcast(name);
      res.writeHead(204); res.end();
    });
    return;
  }

  if (req.method === 'GET') return serveFile(req, res);
  res.writeHead(405); res.end();
});

server.listen(PORT, () => console.log('Draft Party sur le port ' + PORT));
