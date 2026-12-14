import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface ClientSession {
  ws: WebSocket;
  uid: string;
  callsign: string;
  friendCode: string;
  outfitId: string;
  squadId: string;
  matchId: string | null;
}

interface SquadMemberInfo {
  uid: string;
  callsign: string;
  friendCode: string;
  outfitId: string;
  isLeader: boolean;
}

interface SquadRoom {
  squadId: string;
  code: string;
  leaderUid: string;
  difficulty: 'ROOKIE' | 'VETERAN' | 'LEGEND';
  fillAiAllies: boolean;
  members: SquadMemberInfo[];
  matchId: string | null;
}

function makeCode(prefix: string): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}-${out}`;
}

async function bootstrap() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const clientsByUid = new Map<string, ClientSession>();
  const squadsById = new Map<string, SquadRoom>();
  const squadIdByCode = new Map<string, string>();

  function sendJson(ws: WebSocket, type: string, payload: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type, payload }));
    }
  }

  function broadcastPresence(): void {
    const uids = Array.from(clientsByUid.keys());
    for (const c of clientsByUid.values()) {
      sendJson(c.ws, 'presence:list', { uids });
    }
  }

  function broadcastSquad(squadId: string): void {
    const sq = squadsById.get(squadId);
    if (!sq) return;
    for (const m of sq.members) {
      const client = clientsByUid.get(m.uid);
      if (client) {
        sendJson(client.ws, 'squad:update', sq);
      }
    }
  }

  function createSoloSquad(session: ClientSession): SquadRoom {
    const squadId = `sq_${session.uid}_${Date.now().toString(36)}`;
    let code = makeCode('SQ');
    while (squadIdByCode.has(code)) {
      code = makeCode('SQ');
    }
    const squad: SquadRoom = {
      squadId,
      code,
      leaderUid: session.uid,
      difficulty: 'VETERAN',
      fillAiAllies: true,
      members: [
        {
          uid: session.uid,
          callsign: session.callsign,
          friendCode: session.friendCode,
          outfitId: session.outfitId,
          isLeader: true,
        },
      ],
      matchId: null,
    };
    squadsById.set(squadId, squad);
    squadIdByCode.set(code, squadId);
    session.squadId = squadId;
    return squad;
  }

  function removeFromSquad(session: ClientSession): void {
    const sq = squadsById.get(session.squadId);
    if (!sq) return;
    sq.members = sq.members.filter((m) => m.uid !== session.uid);
    if (sq.members.length === 0) {
      squadsById.delete(sq.squadId);
      squadIdByCode.delete(sq.code);
      return;
    }
    if (sq.leaderUid === session.uid) {
      sq.leaderUid = sq.members[0].uid;
      sq.members[0].isLeader = true;
    }
    broadcastSquad(sq.squadId);
  }

  wss.on('connection', (ws) => {
    let session: ClientSession | null = null;

    ws.on('message', (raw) => {
      let msg: { type?: string; payload?: any };
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const type = msg.type || '';
      const payload = msg.payload || {};

      if (type === 'register') {
        const uid = String(payload.uid || '').slice(0, 128);
        if (!uid) return;
        const callsign = String(payload.callsign || 'Operator').slice(0, 20);
        const friendCode = String(payload.friendCode || 'VRX-GUEST').slice(0, 12);
        const outfitId = String(payload.outfitId || 'apex_vanguard').slice(0, 32);

        const prev = clientsByUid.get(uid);
        if (prev && prev.ws !== ws) {
          prev.ws.close();
        }

        if (!session) {
          session = {
            ws,
            uid,
            callsign,
            friendCode,
            outfitId,
            squadId: '',
            matchId: null,
          };
          clientsByUid.set(uid, session);
          const sq = createSoloSquad(session);
          sendJson(ws, 'squad:update', sq);
        } else {
          session.callsign = callsign;
          session.friendCode = friendCode;
          session.outfitId = outfitId;
          const sq = squadsById.get(session.squadId);
          if (sq) {
            const member = sq.members.find((m) => m.uid === uid);
            if (member) {
              member.callsign = callsign;
              member.friendCode = friendCode;
              member.outfitId = outfitId;
            }
            broadcastSquad(sq.squadId);
          }
        }
        broadcastPresence();
        return;
      }

      if (!session) return;

      if (type === 'squad:outfit') {
        const outfitId = String(payload.outfitId || 'apex_vanguard').slice(0, 32);
        session.outfitId = outfitId;
        const sq = squadsById.get(session.squadId);
        if (sq) {
          const member = sq.members.find((m) => m.uid === session!.uid);
          if (member) member.outfitId = outfitId;
          broadcastSquad(sq.squadId);
        }
        return;
      }

      if (type === 'squad:settings') {
        const sq = squadsById.get(session.squadId);
        if (!sq || sq.leaderUid !== session.uid) return;
        if (payload.difficulty === 'ROOKIE' || payload.difficulty === 'VETERAN' || payload.difficulty === 'LEGEND') {
          sq.difficulty = payload.difficulty;
        }
        if (typeof payload.fillAiAllies === 'boolean') {
          sq.fillAiAllies = payload.fillAiAllies;
        }
        broadcastSquad(sq.squadId);
        return;
      }

      if (type === 'squad:invite') {
        const targetUid = String(payload.targetUid || '');
        const target = clientsByUid.get(targetUid);
        const sq = squadsById.get(session.squadId);
        if (!sq) return;
        if (!target) {
          sendJson(ws, 'error', { message: 'Friend is offline or not in lobby right now.' });
          return;
        }
        if (sq.members.length >= 4) {
          sendJson(ws, 'error', { message: 'Squad is full (4/4 operators).' });
          return;
        }
        sendJson(target.ws, 'squad:invited', {
          squadId: sq.squadId,
          code: sq.code,
          fromUid: session.uid,
          fromCallsign: session.callsign,
          fromOutfit: session.outfitId,
        });
        return;
      }

      if (type === 'squad:join') {
        const code = String(payload.code || '').trim().toUpperCase();
        const targetSquadId = squadIdByCode.get(code);
        if (!targetSquadId) {
          sendJson(ws, 'error', { message: `Squad code ${code} not found.` });
          return;
        }
        const targetSq = squadsById.get(targetSquadId);
        if (!targetSq) return;
        if (targetSq.squadId === session.squadId) return;
        if (targetSq.members.length >= 4) {
          sendJson(ws, 'error', { message: 'That squad already has 4/4 operators.' });
          return;
        }

        removeFromSquad(session);
        session.squadId = targetSq.squadId;
        targetSq.members.push({
          uid: session.uid,
          callsign: session.callsign,
          friendCode: session.friendCode,
          outfitId: session.outfitId,
          isLeader: false,
        });
        broadcastSquad(targetSq.squadId);
        return;
      }

      if (type === 'squad:leave') {
        const current = squadsById.get(session.squadId);
        if (current && current.members.length > 1) {
          removeFromSquad(session);
          const solo = createSoloSquad(session);
          sendJson(ws, 'squad:update', solo);
        }
        return;
      }

      if (type === 'match:start') {
        const sq = squadsById.get(session.squadId);
        if (!sq || sq.leaderUid !== session.uid) return;
        if (payload.difficulty === 'ROOKIE' || payload.difficulty === 'VETERAN' || payload.difficulty === 'LEGEND') {
          sq.difficulty = payload.difficulty;
        }
        if (typeof payload.fillAiAllies === 'boolean') {
          sq.fillAiAllies = payload.fillAiAllies;
        }
        const matchId = `m_${Date.now().toString(36)}_${Math.floor(Math.random() * 9999)}`;
        const seed = Math.floor(Math.random() * 900000) + 10000;
        sq.matchId = matchId;

        for (const m of sq.members) {
          const client = clientsByUid.get(m.uid);
          if (client) {
            client.matchId = matchId;
            sendJson(client.ws, 'match:started', {
              matchId,
              seed,
              difficulty: sq.difficulty,
              squad: sq,
            });
          }
        }
        return;
      }

      if (type === 'match:player_state' || type === 'match:bot_sync' || type === 'match:crate_open' || type === 'match:damage') {
        const sq = squadsById.get(session.squadId);
        if (!sq) return;
        for (const m of sq.members) {
          if (m.uid === session.uid) continue;
          const client = clientsByUid.get(m.uid);
          if (client && client.matchId === session.matchId) {
            sendJson(client.ws, type, payload);
          }
        }
      }
    });

    ws.on('close', () => {
      if (!session) return;
      const current = clientsByUid.get(session.uid);
      if (current && current.ws === ws) {
        clientsByUid.delete(session.uid);
        removeFromSquad(session);
        broadcastPresence();
      }
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      playersOnline: clientsByUid.size,
      activeSquads: squadsById.size,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`VORAX Arena server running on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
