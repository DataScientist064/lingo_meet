import type {ChatMessage, IceConfig, MeetingKind, MeetingSummary} from '../types/meeting.ts';

const PROFILE_KEY = 'veranda_meet_profile';
const HOST_TOKENS_KEY = 'veranda_meet_host_tokens';

export interface UserProfile {
  name: string;
  email: string;
}

export function loadUserProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserProfile>;
      return {
        name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : 'Guest',
        email: typeof parsed.email === 'string' ? parsed.email.trim() : '',
      };
    }
  } catch {
    // ignore storage failures
  }
  return {name: '', email: ''};
}

export function saveUserProfile(profile: UserProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage failures
  }
}

export function getHostToken(code: string): string | undefined {
  try {
    const raw = localStorage.getItem(HOST_TOKENS_KEY);
    if (!raw) return undefined;
    const map = JSON.parse(raw) as Record<string, string>;
    return typeof map[code] === 'string' ? map[code] : undefined;
  } catch {
    return undefined;
  }
}

export function setHostToken(code: string, token: string): void {
  try {
    const raw = localStorage.getItem(HOST_TOKENS_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    map[code] = token;
    localStorage.setItem(HOST_TOKENS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage failures
  }
}

async function readJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & {error?: string};
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchMeetings(): Promise<MeetingSummary[]> {
  const res = await fetch('/api/meetings');
  const data = await readJson<{meetings: MeetingSummary[]}>(res);
  return data.meetings;
}

export async function fetchMeeting(code: string): Promise<MeetingSummary | null> {
  const res = await fetch(`/api/meetings/${encodeURIComponent(code)}`);
  if (res.status === 404) return null;
  const data = await readJson<{meeting: MeetingSummary}>(res);
  return data.meeting;
}

export interface CreateMeetingPayload {
  title: string;
  description?: string;
  hostName: string;
  kind: MeetingKind;
  scheduledFor?: string | null;
  durationMinutes?: number;
  invitees?: string[];
  waitingRoom?: boolean;
  passcode?: string;
}

export async function createMeeting(payload: CreateMeetingPayload): Promise<MeetingSummary> {
  const res = await fetch('/api/meetings', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
  });
  const data = await readJson<{meeting: MeetingSummary}>(res);
  if (data.meeting.hostToken) {
    setHostToken(data.meeting.code, data.meeting.hostToken);
  }
  return data.meeting;
}

export async function deleteMeeting(code: string): Promise<void> {
  const token = getHostToken(code);
  const res = await fetch(`/api/meetings/${encodeURIComponent(code)}`, {
    method: 'DELETE',
    headers: token ? {'x-host-token': token} : {},
  });
  await readJson<{ok: boolean}>(res);
}

export async function verifyPasscode(code: string, passcode: string): Promise<boolean> {
  const res = await fetch(`/api/meetings/${encodeURIComponent(code)}/verify-passcode`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({passcode}),
  });
  const data = await readJson<{valid: boolean}>(res);
  return data.valid;
}

export async function fetchMeetingMessages(code: string): Promise<ChatMessage[]> {
  const res = await fetch(`/api/meetings/${encodeURIComponent(code)}/messages`);
  const data = await readJson<{messages: ChatMessage[]}>(res);
  return data.messages;
}

export async function fetchIceConfig(): Promise<IceConfig> {
  try {
    const res = await fetch('/api/ice-config');
    return await readJson<IceConfig>(res);
  } catch {
    return {
      iceServers: [
        {urls: 'stun:stun.l.google.com:19302'},
        {urls: 'stun:stun1.l.google.com:19302'},
      ],
    };
  }
}

export async function submitFeedback(meetingCode: string, rating: number, comment: string): Promise<void> {
  const res = await fetch('/api/feedback', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({meetingCode, rating, comment}),
  });
  await readJson<{ok: boolean}>(res);
}

export function playChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.09, now + i * 0.11 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.11 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.4);
    });
  } catch {
    // audio playback blocked
  }
}
