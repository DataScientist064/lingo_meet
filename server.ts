import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import express from 'express';
import type {Request, Response} from 'express';
import {WebSocketServer, WebSocket} from 'ws';
import type {
  ChatMessage,
  IceConfig,
  MeetingKind,
  MeetingStatus,
  MeetingSummary,
  ParticipantState,
  Poll,
  QuestionItem,
  RoomSettings,
  WaitingGuest,
  WhiteboardStroke,
} from './src/types/meeting.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

const AVATAR_PALETTE = [
  '#395E3A', // pistachio forest
  '#A44D2A', // deep peach terracotta
  '#5A8756', // pistachio leaf
  '#C46A44', // warm apricot
  '#4C5B4A', // sage charcoal
  '#8C5E45', // toasted almond
  '#4A6B5D', // eucalyptus
  '#9E6248', // sunlit clay
];

const MEETING_CODE_RE = /^[a-z0-9]{2,12}(?:-[a-z0-9]{2,12}){1,3}$/;

interface StoredMeeting {
  code: string;
  title: string;
  description: string;
  hostName: string;
  hostTokenHash: string;
  passcodeHash: string | null;
  passcodeSalt: string | null;
  kind: MeetingKind;
  scheduledFor: string | null;
  durationMinutes: number;
  invitees: string[];
  waitingRoom: boolean;
  locked: boolean;
  allowChat: boolean;
  allowScreenShare: boolean;
  allowReactions: boolean;
  notes: string;
  createdAt: string;
  endedAt: string | null;
  peakParticipants: number;
  messages: ChatMessage[];
  polls: Poll[];
  questions: QuestionItem[];
  strokes: WhiteboardStroke[];
}

interface StoredFeedback {
  id: string;
  meetingCode: string;
  rating: number;
  comment: string;
  createdAt: string;
}

interface StoreShape {
  meetings: Record<string, StoredMeeting>;
  feedback: StoredFeedback[];
}

interface ConnectedPeer {
  id: string;
  ws: WebSocket;
  meetingCode: string;
  state: ParticipantState;
  lastHeartbeat: number;
}

interface ConnectedWaiter {
  id: string;
  ws: WebSocket;
  meetingCode: string;
  guest: WaitingGuest;
  passcodeVerified: boolean;
}

interface LiveRoom {
  peers: Map<string, ConnectedPeer>;
  waiters: Map<string, ConnectedWaiter>;
}

const liveRooms = new Map<string, LiveRoom>();

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
}

function loadStore(): StoreShape {
  ensureDataDir();
  if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid store path');
  }
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreShape>;
      return {
        meetings: parsed.meetings && typeof parsed.meetings === 'object' ? parsed.meetings : {},
        feedback: Array.isArray(parsed.feedback) ? parsed.feedback : [],
      };
    }
  } catch (err) {
    console.error('Failed to read store.json, starting fresh:', err);
  }
  return {meetings: {}, feedback: []};
}

const store: StoreShape = loadStore();
let saveTimer: NodeJS.Timeout | null = null;

function flushStore(): void {
  try {
    ensureDataDir();
    const tmpPath = path.resolve(DATA_DIR, `store.${process.pid}.tmp`);
    if (!tmpPath.startsWith(DATA_DIR + path.sep) || !STORE_PATH.startsWith(DATA_DIR + path.sep)) {
      return;
    }
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.error('Failed to persist store.json:', err);
  }
}

function scheduleSave(): void {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushStore();
  }, 400);
}

function hashSecret(secret: string, saltHex?: string): {hash: string; salt: string} {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 32).toString('hex');
  return {hash: derived, salt};
}

function verifyHash(candidate: string, expectedHash: string, salt: string): boolean {
  if (!candidate || !expectedHash || !salt) return false;
  try {
    const {hash} = hashSecret(candidate, salt);
    const a = Buffer.from(hash, 'hex');
    const b = Buffer.from(expectedHash, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function verifyHostToken(meeting: StoredMeeting, candidateToken: string | undefined): boolean {
  if (!candidateToken || !meeting.hostTokenHash) return false;
  const candidateHash = hashToken(candidateToken);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(meeting.hostTokenHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function randomLetters(len: number): string {
  const chars = 'abcdefghijkmnpqrstuvwxyz';
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function generateMeetingCode(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = `${randomLetters(3)}-${randomLetters(4)}-${randomLetters(3)}`;
    if (!Object.prototype.hasOwnProperty.call(store.meetings, code)) {
      return code;
    }
  }
  return `${randomLetters(4)}-${randomLetters(4)}-${randomLetters(4)}`;
}

function normalizeCode(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40);
}

function isValidCode(code: string): boolean {
  return MEETING_CODE_RE.test(code);
}

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.trim().replace(/\u0000/g, '').slice(0, maxLen);
}

function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

function getLiveRoom(code: string): LiveRoom {
  let room = liveRooms.get(code);
  if (!room) {
    room = {peers: new Map(), waiters: new Map()};
    liveRooms.set(code, room);
  }
  return room;
}

function computeStatus(m: StoredMeeting, activeCount: number): MeetingStatus {
  if (activeCount > 0) return 'live';
  if (m.endedAt) return 'ended';
  if (m.scheduledFor) {
    const t = Date.parse(m.scheduledFor);
    if (!Number.isNaN(t) && t + m.durationMinutes * 60_000 < Date.now() - 15 * 60_000) {
      return 'ended';
    }
  }
  return 'upcoming';
}

function getMeeting(code: string): StoredMeeting | null {
  if (!Object.prototype.hasOwnProperty.call(store.meetings, code)) return null;
  return store.meetings[code];
}

function toSummary(m: StoredMeeting, includeHostToken?: string): MeetingSummary {
  const room = liveRooms.get(m.code);
  const activeCount = room ? room.peers.size : 0;
  const summary: MeetingSummary = {
    code: m.code,
    title: m.title,
    description: m.description,
    hostName: m.hostName,
    kind: m.kind,
    scheduledFor: m.scheduledFor,
    durationMinutes: m.durationMinutes,
    invitees: m.invitees,
    waitingRoom: m.waitingRoom,
    requiresPasscode: Boolean(m.passcodeHash),
    locked: m.locked,
    allowChat: m.allowChat,
    allowScreenShare: m.allowScreenShare,
    allowReactions: m.allowReactions,
    notes: m.notes,
    createdAt: m.createdAt,
    endedAt: m.endedAt,
    activeCount,
    peakParticipants: m.peakParticipants,
    status: computeStatus(m, activeCount),
  };
  if (includeHostToken) {
    summary.hostToken = includeHostToken;
  }
  return summary;
}

function getRoomSettings(m: StoredMeeting): RoomSettings {
  return {
    locked: m.locked,
    waitingRoom: m.waitingRoom,
    allowChat: m.allowChat,
    allowScreenShare: m.allowScreenShare,
    allowReactions: m.allowReactions,
  };
}

function createMeetingRecord(params: {
  code?: string;
  title?: string;
  description?: string;
  hostName?: string;
  kind?: MeetingKind;
  scheduledFor?: string | null;
  durationMinutes?: number;
  invitees?: string[];
  waitingRoom?: boolean;
  passcode?: string;
}): {meeting: StoredMeeting; hostToken: string} {
  const code = params.code && isValidCode(params.code) ? params.code : generateMeetingCode();
  const hostToken = crypto.randomBytes(24).toString('base64url');
  const passcodeClean = params.passcode ? params.passcode.trim().slice(0, 32) : '';
  const passcodePair = passcodeClean ? hashSecret(passcodeClean) : null;

  const meeting: StoredMeeting = {
    code,
    title: sanitizeText(params.title, 120) || 'Untitled meeting',
    description: sanitizeText(params.description, 1000),
    hostName: sanitizeText(params.hostName, 60) || 'Host',
    hostTokenHash: hashToken(hostToken),
    passcodeHash: passcodePair ? passcodePair.hash : null,
    passcodeSalt: passcodePair ? passcodePair.salt : null,
    kind: params.kind === 'scheduled' || params.kind === 'later' ? params.kind : 'instant',
    scheduledFor: params.scheduledFor || null,
    durationMinutes: Math.min(480, Math.max(15, Number(params.durationMinutes) || 45)),
    invitees: Array.isArray(params.invitees)
      ? params.invitees
          .map((e) => sanitizeText(e, 120).toLowerCase())
          .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
          .slice(0, 30)
      : [],
    waitingRoom: Boolean(params.waitingRoom),
    locked: false,
    allowChat: true,
    allowScreenShare: true,
    allowReactions: true,
    notes: '',
    createdAt: new Date().toISOString(),
    endedAt: null,
    peakParticipants: 0,
    messages: [],
    polls: [],
    questions: [],
    strokes: [],
  };

  store.meetings[code] = meeting;
  scheduleSave();
  return {meeting, hostToken};
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToRoom(code: string, payload: Record<string, unknown>, excludeId?: string): void {
  const room = liveRooms.get(code);
  if (!room) return;
  const serialized = JSON.stringify(payload);
  for (const peer of room.peers.values()) {
    if (excludeId && peer.id === excludeId) continue;
    if (peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(serialized);
    }
  }
}

function broadcastWaitingList(code: string): void {
  const room = liveRooms.get(code);
  if (!room) return;
  const waitingList = Array.from(room.waiters.values()).map((w) => w.guest);
  const payload = JSON.stringify({type: 'waiting:update', waiting: waitingList});
  for (const peer of room.peers.values()) {
    if (peer.state.isHost && peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(payload);
    }
  }
}

function buildIceConfig(): IceConfig {
  return {
    iceServers: [
      {urls: 'stun:stun.l.google.com:19302'},
      {urls: 'stun:stun1.l.google.com:19302'},
    ],
  };
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({limit: '256kb'}));

// Security headers suitable for iframe preview and WebRTC media
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.get('/api/health', (_req: Request, res: Response) => {
  let activePeers = 0;
  for (const r of liveRooms.values()) {
    activePeers += r.peers.size;
  }
  res.json({
    ok: true,
    uptimeSeconds: Math.floor(process.uptime()),
    activeRooms: liveRooms.size,
    activeParticipants: activePeers,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/ice-config', (_req: Request, res: Response) => {
  res.json(buildIceConfig());
});

app.get('/api/meetings', (req: Request, res: Response) => {
  const filter = typeof req.query.status === 'string' ? req.query.status : 'all';
  const list = Object.values(store.meetings)
    .map((m) => toSummary(m))
    .filter((s) => {
      if (filter === 'upcoming') return s.status === 'upcoming' || s.status === 'live';
      if (filter === 'ended') return s.status === 'ended';
      return true;
    })
    .sort((a, b) => {
      if (a.status === 'live' && b.status !== 'live') return -1;
      if (b.status === 'live' && a.status !== 'live') return 1;
      const aTime = a.scheduledFor ? Date.parse(a.scheduledFor) : Date.parse(a.createdAt);
      const bTime = b.scheduledFor ? Date.parse(b.scheduledFor) : Date.parse(b.createdAt);
      return bTime - aTime;
    });
  res.json({meetings: list});
});

app.post('/api/meetings', (req: Request, res: Response) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const kindRaw = body.kind;
  const kind: MeetingKind =
    kindRaw === 'scheduled' || kindRaw === 'later' || kindRaw === 'instant' ? kindRaw : 'instant';

  let scheduledFor: string | null = null;
  if (typeof body.scheduledFor === 'string' && body.scheduledFor.trim()) {
    const parsed = Date.parse(body.scheduledFor);
    if (Number.isNaN(parsed)) {
      res.status(400).json({error: 'Invalid scheduled date and time.'});
      return;
    }
    scheduledFor = new Date(parsed).toISOString();
  }

  const passcode = typeof body.passcode === 'string' ? body.passcode : '';
  const {meeting, hostToken} = createMeetingRecord({
    title: typeof body.title === 'string' ? body.title : kind === 'instant' ? 'Instant meeting' : 'Scheduled meeting',
    description: typeof body.description === 'string' ? body.description : '',
    hostName: typeof body.hostName === 'string' ? body.hostName : 'Host',
    kind,
    scheduledFor,
    durationMinutes: Number(body.durationMinutes) || 45,
    invitees: Array.isArray(body.invitees) ? (body.invitees as string[]) : [],
    waitingRoom: Boolean(body.waitingRoom),
    passcode,
  });

  res.status(201).json({meeting: toSummary(meeting, hostToken)});
});

app.get('/api/meetings/:code', (req: Request, res: Response) => {
  const code = normalizeCode(String(req.params.code || ''));
  if (!isValidCode(code)) {
    res.status(400).json({error: 'Invalid meeting code format.'});
    return;
  }
  const meeting = getMeeting(code);
  if (!meeting) {
    res.status(404).json({error: 'Meeting not found.', code});
    return;
  }
  res.json({meeting: toSummary(meeting)});
});

app.patch('/api/meetings/:code', (req: Request, res: Response) => {
  const code = normalizeCode(String(req.params.code || ''));
  const meeting = getMeeting(code);
  if (!meeting) {
    res.status(404).json({error: 'Meeting not found.'});
    return;
  }
  const headerToken = typeof req.headers['x-host-token'] === 'string' ? req.headers['x-host-token'] : undefined;
  const body = (req.body || {}) as Record<string, unknown>;
  const token = headerToken || (typeof body.hostToken === 'string' ? body.hostToken : undefined);
  if (!verifyHostToken(meeting, token)) {
    res.status(403).json({error: 'Host authorization required to update this meeting.'});
    return;
  }

  if (typeof body.title === 'string') meeting.title = sanitizeText(body.title, 120) || meeting.title;
  if (typeof body.description === 'string') meeting.description = sanitizeText(body.description, 1000);
  if (typeof body.waitingRoom === 'boolean') meeting.waitingRoom = body.waitingRoom;
  if (typeof body.locked === 'boolean') meeting.locked = body.locked;
  if (typeof body.allowChat === 'boolean') meeting.allowChat = body.allowChat;
  if (typeof body.allowScreenShare === 'boolean') meeting.allowScreenShare = body.allowScreenShare;
  if (typeof body.allowReactions === 'boolean') meeting.allowReactions = body.allowReactions;
  if (typeof body.notes === 'string') meeting.notes = body.notes.slice(0, 10_000);
  if (typeof body.durationMinutes === 'number') {
    meeting.durationMinutes = Math.min(480, Math.max(15, Math.round(body.durationMinutes)));
  }

  scheduleSave();
  broadcastToRoom(code, {type: 'room:settings', settings: getRoomSettings(meeting)});
  res.json({meeting: toSummary(meeting)});
});

app.delete('/api/meetings/:code', (req: Request, res: Response) => {
  const code = normalizeCode(String(req.params.code || ''));
  const meeting = getMeeting(code);
  if (!meeting) {
    res.status(404).json({error: 'Meeting not found.'});
    return;
  }
  const headerToken = typeof req.headers['x-host-token'] === 'string' ? req.headers['x-host-token'] : undefined;
  if (!verifyHostToken(meeting, headerToken)) {
    res.status(403).json({error: 'Only the meeting host can delete this meeting.'});
    return;
  }

  // Kick active room cleanly
  const room = liveRooms.get(code);
  if (room) {
    for (const peer of room.peers.values()) {
      sendJson(peer.ws, {type: 'room:ended', reason: 'This meeting was deleted by the host.'});
      peer.ws.close();
    }
    for (const waiter of room.waiters.values()) {
      sendJson(waiter.ws, {type: 'waiting:denied', reason: 'This meeting is no longer available.'});
      waiter.ws.close();
    }
    liveRooms.delete(code);
  }

  delete store.meetings[code];
  scheduleSave();
  res.json({ok: true});
});

app.post('/api/meetings/:code/verify-passcode', (req: Request, res: Response) => {
  const code = normalizeCode(String(req.params.code || ''));
  const meeting = getMeeting(code);
  if (!meeting) {
    res.status(404).json({error: 'Meeting not found.'});
    return;
  }
  if (!meeting.passcodeHash || !meeting.passcodeSalt) {
    res.json({valid: true});
    return;
  }
  const body = (req.body || {}) as Record<string, unknown>;
  const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
  const valid = verifyHash(passcode, meeting.passcodeHash, meeting.passcodeSalt);
  res.json({valid});
});

app.get('/api/meetings/:code/messages', (req: Request, res: Response) => {
  const code = normalizeCode(String(req.params.code || ''));
  const meeting = getMeeting(code);
  if (!meeting) {
    res.status(404).json({error: 'Meeting not found.'});
    return;
  }
  res.json({messages: meeting.messages});
});

app.post('/api/meetings/:code/notes', (req: Request, res: Response) => {
  const code = normalizeCode(String(req.params.code || ''));
  const meeting = getMeeting(code);
  if (!meeting) {
    res.status(404).json({error: 'Meeting not found.'});
    return;
  }
  const body = (req.body || {}) as Record<string, unknown>;
  const notes = typeof body.notes === 'string' ? body.notes.slice(0, 10_000) : '';
  meeting.notes = notes;
  scheduleSave();
  broadcastToRoom(code, {type: 'notes:updated', notes});
  res.json({ok: true, notes});
});

app.post('/api/feedback', (req: Request, res: Response) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const rating = Number(body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    res.status(400).json({error: 'Rating must be an integer between 1 and 5.'});
    return;
  }
  const entry: StoredFeedback = {
    id: crypto.randomUUID(),
    meetingCode: normalizeCode(String(body.meetingCode || 'unknown')),
    rating,
    comment: sanitizeText(body.comment, 500),
    createdAt: new Date().toISOString(),
  };
  store.feedback.push(entry);
  if (store.feedback.length > 500) {
    store.feedback.splice(0, store.feedback.length - 500);
  }
  scheduleSave();
  res.status(201).json({ok: true});
});

const server = http.createServer(app);

// WebSocket signaling & real-time room server
const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 256 * 1024,
});

function admitPeerIntoRoom(
  ws: WebSocket,
  peerId: string,
  meeting: StoredMeeting,
  name: string,
  isHost: boolean,
  isMuted: boolean,
  isCameraOff: boolean,
  issuedHostToken?: string,
): ConnectedPeer {
  const room = getLiveRoom(meeting.code);
  const avatarColor = pickAvatarColor(`${name}-${peerId}`);
  const state: ParticipantState = {
    id: peerId,
    name,
    avatarColor,
    isHost,
    isMuted,
    isCameraOff,
    isScreenSharing: false,
    handRaisedAt: null,
    isSpeaking: false,
    joinedAt: new Date().toISOString(),
  };
  const peer: ConnectedPeer = {
    id: peerId,
    ws,
    meetingCode: meeting.code,
    state,
    lastHeartbeat: Date.now(),
  };

  room.peers.set(peerId, peer);
  meeting.endedAt = null;
  if (room.peers.size > meeting.peakParticipants) {
    meeting.peakParticipants = room.peers.size;
  }
  scheduleSave();

  const otherParticipants = Array.from(room.peers.values())
    .filter((p) => p.id !== peerId)
    .map((p) => p.state);

  const waitingList = isHost ? Array.from(room.waiters.values()).map((w) => w.guest) : [];

  sendJson(ws, {
    type: 'room:welcome',
    peerId,
    isHost,
    hostToken: issuedHostToken,
    meeting: toSummary(meeting),
    settings: getRoomSettings(meeting),
    participants: Array.from(room.peers.values()).map((p) => p.state),
    existingPeers: otherParticipants.map((p) => p.id),
    messages: meeting.messages.slice(-150),
    polls: meeting.polls,
    questions: meeting.questions,
    strokes: meeting.strokes.slice(-500),
    notes: meeting.notes,
    waiting: waitingList,
  });

  broadcastToRoom(
    meeting.code,
    {
      type: 'peer:joined',
      participant: state,
    },
    peerId,
  );

  return peer;
}

function removeSocketFromRooms(ws: WebSocket): void {
  for (const [code, room] of liveRooms.entries()) {
    for (const [peerId, peer] of room.peers.entries()) {
      if (peer.ws === ws) {
        room.peers.delete(peerId);
        broadcastToRoom(code, {type: 'peer:left', peerId});
        const meeting = getMeeting(code);
        if (meeting && room.peers.size === 0) {
          meeting.endedAt = new Date().toISOString();
          scheduleSave();
        }
      }
    }
    let waiterRemoved = false;
    for (const [waiterId, waiter] of room.waiters.entries()) {
      if (waiter.ws === ws) {
        room.waiters.delete(waiterId);
        waiterRemoved = true;
      }
    }
    if (waiterRemoved) {
      broadcastWaitingList(code);
    }
    if (room.peers.size === 0 && room.waiters.size === 0) {
      liveRooms.delete(code);
    }
  }
}

wss.on('connection', (ws: WebSocket) => {
  let currentPeer: ConnectedPeer | null = null;
  let currentWaiter: ConnectedWaiter | null = null;
  const socketId = crypto.randomUUID();

  ws.on('pong', () => {
    if (currentPeer) {
      currentPeer.lastHeartbeat = Date.now();
    }
  });

  ws.on('message', (raw) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
    } catch {
      sendJson(ws, {type: 'error', message: 'Invalid message payload.'});
      return;
    }

    const type = typeof msg.type === 'string' ? msg.type : '';

    if (type === 'ping') {
      if (currentPeer) currentPeer.lastHeartbeat = Date.now();
      sendJson(ws, {type: 'pong'});
      return;
    }

    if (type === 'room:join') {
      const code = normalizeCode(typeof msg.code === 'string' ? msg.code : '');
      if (!isValidCode(code)) {
        sendJson(ws, {type: 'error', message: 'Please enter a valid meeting code.'});
        return;
      }

      // Remove from any previous room first (idempotent reconnect guard)
      removeSocketFromRooms(ws);
      currentPeer = null;
      currentWaiter = null;

      let meeting = getMeeting(code);
      let issuedHostToken: string | undefined;
      const requestedName = sanitizeText(msg.name, 60) || 'Guest';
      const providedHostToken = typeof msg.hostToken === 'string' ? msg.hostToken : undefined;
      const providedPasscode = typeof msg.passcode === 'string' ? msg.passcode.trim() : '';
      const isMuted = Boolean(msg.isMuted);
      const isCameraOff = Boolean(msg.isCameraOff);

      if (!meeting) {
        const created = createMeetingRecord({
          code,
          title: `Meeting ${code}`,
          hostName: requestedName,
          kind: 'instant',
        });
        meeting = created.meeting;
        issuedHostToken = created.hostToken;
      }

      const isHost = Boolean(issuedHostToken) || verifyHostToken(meeting, providedHostToken);

      if (!isHost && meeting.passcodeHash && meeting.passcodeSalt) {
        if (!verifyHash(providedPasscode, meeting.passcodeHash, meeting.passcodeSalt)) {
          sendJson(ws, {type: 'room:rejected', reason: 'Incorrect meeting passcode.', code: 'PASSCODE'});
          return;
        }
      }

      const room = getLiveRoom(code);
      if (!isHost && meeting.locked && room.peers.size > 0) {
        sendJson(ws, {
          type: 'room:rejected',
          reason: 'This meeting is currently locked by the host.',
          code: 'LOCKED',
        });
        return;
      }

      const hasActiveHost = Array.from(room.peers.values()).some((p) => p.state.isHost);
      if (!isHost && meeting.waitingRoom && hasActiveHost) {
        const waiter: ConnectedWaiter = {
          id: socketId,
          ws,
          meetingCode: code,
          passcodeVerified: true,
          guest: {
            id: socketId,
            name: requestedName,
            avatarColor: pickAvatarColor(`${requestedName}-${socketId}`),
            requestedAt: new Date().toISOString(),
          },
        };
        room.waiters.set(socketId, waiter);
        currentWaiter = waiter;
        sendJson(ws, {
          type: 'waiting:pending',
          meetingTitle: meeting.title,
          message: 'Waiting for the host to let you in...',
        });
        broadcastWaitingList(code);
        return;
      }

      currentPeer = admitPeerIntoRoom(
        ws,
        socketId,
        meeting,
        requestedName,
        isHost,
        isMuted,
        isCameraOff,
        issuedHostToken,
      );
      return;
    }

    if (!currentPeer) {
      if (type === 'waiting:cancel' && currentWaiter) {
        const room = liveRooms.get(currentWaiter.meetingCode);
        if (room) {
          room.waiters.delete(currentWaiter.id);
          broadcastWaitingList(currentWaiter.meetingCode);
        }
        currentWaiter = null;
      }
      return;
    }

    const code = currentPeer.meetingCode;
    const meeting = getMeeting(code);
    const room = liveRooms.get(code);
    if (!meeting || !room) return;

    // WebRTC signaling relay (point-to-point)
    if (type === 'rtc:offer' || type === 'rtc:answer' || type === 'rtc:ice') {
      const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
      const target = room.peers.get(targetId);
      if (!target) return;
      sendJson(target.ws, {
        type,
        fromId: currentPeer.id,
        ...(type === 'rtc:ice' ? {candidate: msg.candidate} : {sdp: msg.sdp}),
      });
      return;
    }

    if (type === 'peer:media') {
      if (typeof msg.isMuted === 'boolean') currentPeer.state.isMuted = msg.isMuted;
      if (typeof msg.isCameraOff === 'boolean') currentPeer.state.isCameraOff = msg.isCameraOff;
      if (typeof msg.isScreenSharing === 'boolean') {
        if (msg.isScreenSharing && !meeting.allowScreenShare && !currentPeer.state.isHost) {
          sendJson(ws, {type: 'notice', message: 'Screen sharing is paused by the host.'});
          return;
        }
        currentPeer.state.isScreenSharing = msg.isScreenSharing;
      }
      if (typeof msg.isSpeaking === 'boolean') currentPeer.state.isSpeaking = msg.isSpeaking;
      if (typeof msg.name === 'string') {
        const clean = sanitizeText(msg.name, 60);
        if (clean) currentPeer.state.name = clean;
      }
      broadcastToRoom(code, {type: 'peer:updated', participant: currentPeer.state});
      return;
    }

    if (type === 'peer:hand') {
      const raised = Boolean(msg.raised);
      currentPeer.state.handRaisedAt = raised ? Date.now() : null;
      broadcastToRoom(code, {type: 'peer:updated', participant: currentPeer.state});
      return;
    }

    if (type === 'reaction:send') {
      if (!meeting.allowReactions && !currentPeer.state.isHost) return;
      const emoji = sanitizeText(msg.emoji, 12);
      if (!emoji) return;
      broadcastToRoom(code, {
        type: 'reaction:event',
        id: crypto.randomUUID(),
        emoji,
        senderName: currentPeer.state.name,
        xPercent: 18 + Math.random() * 64,
      });
      return;
    }

    if (type === 'chat:send') {
      if (!meeting.allowChat && !currentPeer.state.isHost) {
        sendJson(ws, {type: 'notice', message: 'Chat is paused by the host.'});
        return;
      }
      const text = sanitizeText(msg.text, 1500);
      if (!text) return;
      const message: ChatMessage = {
        id: typeof msg.id === 'string' && msg.id.length <= 64 ? msg.id : crypto.randomUUID(),
        meetingCode: code,
        senderId: currentPeer.id,
        senderName: currentPeer.state.name,
        senderColor: currentPeer.state.avatarColor,
        text,
        createdAt: new Date().toISOString(),
      };
      if (!meeting.messages.some((m) => m.id === message.id)) {
        meeting.messages.push(message);
        if (meeting.messages.length > 500) {
          meeting.messages.splice(0, meeting.messages.length - 500);
        }
        scheduleSave();
      }
      broadcastToRoom(code, {type: 'chat:message', message});
      return;
    }

    if (type === 'caption:send') {
      const text = sanitizeText(msg.text, 400);
      if (!text) return;
      broadcastToRoom(code, {
        type: 'caption:entry',
        entry: {
          id: typeof msg.id === 'string' && msg.id.length <= 64 ? msg.id : crypto.randomUUID(),
          senderId: currentPeer.id,
          senderName: currentPeer.state.name,
          text,
          isFinal: Boolean(msg.isFinal),
          timestamp: new Date().toISOString(),
        },
      });
      return;
    }

    if (type === 'notes:update') {
      const notes = typeof msg.notes === 'string' ? msg.notes.slice(0, 10_000) : '';
      meeting.notes = notes;
      scheduleSave();
      broadcastToRoom(code, {type: 'notes:updated', notes}, currentPeer.id);
      return;
    }

    // Polls
    if (type === 'poll:create') {
      const question = sanitizeText(msg.question, 200);
      const rawOptions = Array.isArray(msg.options) ? msg.options : [];
      const options = rawOptions
        .map((o) => sanitizeText(o, 120))
        .filter(Boolean)
        .slice(0, 6)
        .map((label) => ({id: crypto.randomUUID(), label, votes: [] as string[]}));
      if (!question || options.length < 2) return;
      const poll: Poll = {
        id: crypto.randomUUID(),
        question,
        options,
        createdBy: currentPeer.state.name,
        createdAt: new Date().toISOString(),
        closed: false,
      };
      meeting.polls.unshift(poll);
      scheduleSave();
      broadcastToRoom(code, {type: 'polls:update', polls: meeting.polls});
      return;
    }

    if (type === 'poll:vote') {
      const pollId = typeof msg.pollId === 'string' ? msg.pollId : '';
      const optionId = typeof msg.optionId === 'string' ? msg.optionId : '';
      const poll = meeting.polls.find((p) => p.id === pollId);
      if (!poll || poll.closed) return;
      for (const opt of poll.options) {
        opt.votes = opt.votes.filter((uid) => uid !== currentPeer!.id);
        if (opt.id === optionId) {
          opt.votes.push(currentPeer.id);
        }
      }
      scheduleSave();
      broadcastToRoom(code, {type: 'polls:update', polls: meeting.polls});
      return;
    }

    if (type === 'poll:close' && currentPeer.state.isHost) {
      const pollId = typeof msg.pollId === 'string' ? msg.pollId : '';
      const poll = meeting.polls.find((p) => p.id === pollId);
      if (!poll) return;
      poll.closed = true;
      scheduleSave();
      broadcastToRoom(code, {type: 'polls:update', polls: meeting.polls});
      return;
    }

    // Q&A
    if (type === 'qa:ask') {
      const text = sanitizeText(msg.text, 400);
      if (!text) return;
      const item: QuestionItem = {
        id: crypto.randomUUID(),
        text,
        authorId: currentPeer.id,
        authorName: currentPeer.state.name,
        upvotes: [currentPeer.id],
        answered: false,
        createdAt: new Date().toISOString(),
      };
      meeting.questions.unshift(item);
      scheduleSave();
      broadcastToRoom(code, {type: 'qa:update', questions: meeting.questions});
      return;
    }

    if (type === 'qa:upvote') {
      const qId = typeof msg.questionId === 'string' ? msg.questionId : '';
      const item = meeting.questions.find((q) => q.id === qId);
      if (!item) return;
      if (item.upvotes.includes(currentPeer.id)) {
        item.upvotes = item.upvotes.filter((id) => id !== currentPeer!.id);
      } else {
        item.upvotes.push(currentPeer.id);
      }
      scheduleSave();
      broadcastToRoom(code, {type: 'qa:update', questions: meeting.questions});
      return;
    }

    if (type === 'qa:answer' && currentPeer.state.isHost) {
      const qId = typeof msg.questionId === 'string' ? msg.questionId : '';
      const item = meeting.questions.find((q) => q.id === qId);
      if (!item) return;
      item.answered = !item.answered;
      scheduleSave();
      broadcastToRoom(code, {type: 'qa:update', questions: meeting.questions});
      return;
    }

    // Collaborative Whiteboard
    if (type === 'wb:stroke') {
      const rawStroke = msg.stroke as Partial<WhiteboardStroke> | undefined;
      if (!rawStroke || !Array.isArray(rawStroke.points) || rawStroke.points.length === 0) return;
      const points = rawStroke.points
        .slice(0, 600)
        .filter((pt) => pt && typeof pt.x === 'number' && typeof pt.y === 'number')
        .map((pt) => ({x: Math.max(0, Math.min(1, pt.x)), y: Math.max(0, Math.min(1, pt.y))}));
      if (points.length === 0) return;
      const stroke: WhiteboardStroke = {
        id: typeof rawStroke.id === 'string' ? rawStroke.id.slice(0, 64) : crypto.randomUUID(),
        points,
        color: typeof rawStroke.color === 'string' ? rawStroke.color.slice(0, 20) : '#262420',
        width: Math.max(1, Math.min(28, Number(rawStroke.width) || 3)),
        tool:
          rawStroke.tool === 'highlighter' || rawStroke.tool === 'eraser' ? rawStroke.tool : 'pen',
        authorId: currentPeer.id,
      };
      if (!meeting.strokes.some((s) => s.id === stroke.id)) {
        meeting.strokes.push(stroke);
        if (meeting.strokes.length > 600) {
          meeting.strokes.splice(0, meeting.strokes.length - 600);
        }
        scheduleSave();
      }
      broadcastToRoom(code, {type: 'wb:stroke', stroke}, currentPeer.id);
      return;
    }

    if (type === 'wb:undo') {
      for (let i = meeting.strokes.length - 1; i >= 0; i--) {
        if (meeting.strokes[i].authorId === currentPeer.id || currentPeer.state.isHost) {
          meeting.strokes.splice(i, 1);
          break;
        }
      }
      scheduleSave();
      broadcastToRoom(code, {type: 'wb:sync', strokes: meeting.strokes});
      return;
    }

    if (type === 'wb:clear') {
      meeting.strokes = [];
      scheduleSave();
      broadcastToRoom(code, {type: 'wb:sync', strokes: []});
      return;
    }

    // Host Controls
    if (type.startsWith('host:')) {
      if (!currentPeer.state.isHost) {
        sendJson(ws, {type: 'notice', message: 'Only the host can perform that action.'});
        return;
      }

      if (type === 'host:mute') {
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = room.peers.get(targetId);
        if (target) {
          target.state.isMuted = true;
          sendJson(target.ws, {type: 'host:forceMute', by: currentPeer.state.name});
          broadcastToRoom(code, {type: 'peer:updated', participant: target.state});
        }
        return;
      }

      if (type === 'host:muteAll') {
        for (const p of room.peers.values()) {
          if (p.id === currentPeer.id) continue;
          p.state.isMuted = true;
          sendJson(p.ws, {type: 'host:forceMute', by: currentPeer.state.name});
          broadcastToRoom(code, {type: 'peer:updated', participant: p.state});
        }
        return;
      }

      if (type === 'host:lowerAllHands') {
        for (const p of room.peers.values()) {
          if (p.state.handRaisedAt !== null) {
            p.state.handRaisedAt = null;
            broadcastToRoom(code, {type: 'peer:updated', participant: p.state});
          }
        }
        return;
      }

      if (type === 'host:remove') {
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = room.peers.get(targetId);
        if (target && target.id !== currentPeer.id) {
          sendJson(target.ws, {type: 'room:ended', reason: 'You were removed from the meeting by the host.'});
          room.peers.delete(targetId);
          broadcastToRoom(code, {type: 'peer:left', peerId: targetId});
          target.ws.close();
        }
        return;
      }

      if (type === 'host:admit') {
        const waiterId = typeof msg.waiterId === 'string' ? msg.waiterId : '';
        const waiter = room.waiters.get(waiterId);
        if (waiter) {
          room.waiters.delete(waiterId);
          admitPeerIntoRoom(
            waiter.ws,
            waiter.id,
            meeting,
            waiter.guest.name,
            false,
            true,
            false,
          );
          broadcastWaitingList(code);
        }
        return;
      }

      if (type === 'host:deny') {
        const waiterId = typeof msg.waiterId === 'string' ? msg.waiterId : '';
        const waiter = room.waiters.get(waiterId);
        if (waiter) {
          room.waiters.delete(waiterId);
          sendJson(waiter.ws, {type: 'waiting:denied', reason: 'The host declined your request to join.'});
          broadcastWaitingList(code);
        }
        return;
      }

      if (type === 'host:settings') {
        if (typeof msg.locked === 'boolean') meeting.locked = msg.locked;
        if (typeof msg.waitingRoom === 'boolean') meeting.waitingRoom = msg.waitingRoom;
        if (typeof msg.allowChat === 'boolean') meeting.allowChat = msg.allowChat;
        if (typeof msg.allowScreenShare === 'boolean') meeting.allowScreenShare = msg.allowScreenShare;
        if (typeof msg.allowReactions === 'boolean') meeting.allowReactions = msg.allowReactions;
        scheduleSave();
        broadcastToRoom(code, {type: 'room:settings', settings: getRoomSettings(meeting)});
        return;
      }

      if (type === 'host:endForAll') {
        meeting.endedAt = new Date().toISOString();
        scheduleSave();
        for (const peer of room.peers.values()) {
          sendJson(peer.ws, {type: 'room:ended', reason: 'The host ended the meeting for everyone.'});
          if (peer.ws !== ws) peer.ws.close();
        }
        room.peers.clear();
        liveRooms.delete(code);
        return;
      }
    }

    if (type === 'room:leave') {
      removeSocketFromRooms(ws);
      currentPeer = null;
    }
  });

  ws.on('close', () => {
    removeSocketFromRooms(ws);
  });

  ws.on('error', () => {
    removeSocketFromRooms(ws);
  });
});

// Keep connections alive & prune stale peers
const heartbeatInterval = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.ping();
    }
  }
}, 25_000);

wss.on('close', () => {
  clearInterval(heartbeatInterval);
});

async function startServer(): Promise<void> {
  if (!IS_PROD) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api|\/ws).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Lingo server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
