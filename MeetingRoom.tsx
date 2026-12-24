import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Check,
  Captions,
  Copy,
  Hand,
  Info,
  Keyboard,
  LayoutGrid,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  MoreVertical,
  PenTool,
  PhoneOff,
  Pin,
  PinOff,
  Radio,
  Settings,
  Shield,
  Smile,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type {
  ActivityView,
  CaptionEntry,
  ChatMessage,
  FloatingReaction,
  MeetingSummary,
  ParticipantState,
  Poll,
  QuestionItem,
  RoomSettings,
  SidePanelTab,
  VideoEffect,
  VideoLayout,
  WaitingGuest,
  WhiteboardStroke,
} from '../types/meeting.ts';
import {fetchIceConfig, getHostToken, setHostToken} from '../lib/api.ts';
import {formatClock, formatElapsed, getInitials, getMeetingUrl} from '../lib/format.ts';
import type {JoinPreferences} from './PreJoinView.tsx';
import {SidePanel} from './SidePanel.tsx';
import {Whiteboard} from './Whiteboard.tsx';

interface MeetingRoomProps {
  code: string;
  initialMeeting: MeetingSummary | null;
  prefs: JoinPreferences;
  onLeave: (summary: {
    meetingTitle: string;
    reason: string | null;
    messages: ChatMessage[];
    notes: string;
    polls: Poll[];
  }) => void;
  onToast: (message: string, tone?: 'default' | 'error' | 'success') => void;
}

const REACTION_EMOJIS = ['👍', '👏', '❤️', '🎉', '😊', '😮', '✋', '🌿'];

const EFFECT_CLASS: Record<VideoEffect, string> = {
  none: '',
  'warm-glow': 'brightness-[1.06] sepia-[0.14] contrast-[0.98]',
  'pistachio-studio': 'brightness-[1.04] hue-rotate-[18deg] saturate-[0.92]',
  'peach-sun': 'brightness-[1.05] sepia-[0.22] saturate-[1.08]',
  'soft-blur': 'blur-[2px] brightness-[1.05]',
};

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VideoTileProps {
  participant: ParticipantState;
  stream: MediaStream | null;
  isLocal: boolean;
  mirror: boolean;
  effectClass: string;
  isPinned: boolean;
  onTogglePin: () => void;
  compact?: boolean;
}

function VideoTile({
  participant,
  stream,
  isLocal,
  mirror,
  effectClass,
  isPinned,
  onTogglePin,
  compact = false,
}: VideoTileProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hasVideo = Boolean(
    stream && stream.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled),
  );

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    if (stream) {
      void el.play().catch(() => undefined);
    }
  }, [stream, participant.isCameraOff, participant.isScreenSharing]);

  const showVideo = stream && (participant.isScreenSharing || (!participant.isCameraOff && hasVideo));

  return (
    <div
      className={`group relative rounded-3xl overflow-hidden bg-[#EDE5D9] transition-all duration-200 flex items-center justify-center w-full h-full min-h-[160px] ${
        participant.isSpeaking && !participant.isMuted
          ? 'ring-[3px] ring-[#5A8756] shadow-md'
          : 'border border-[#E1D6C8]'
      }`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isLocal}
        className={`w-full h-full ${participant.isScreenSharing ? 'object-contain bg-[#262420]' : 'object-cover'} ${
          showVideo ? 'opacity-100' : 'opacity-0 pointer-events-none absolute inset-0'
        } ${isLocal && mirror && !participant.isScreenSharing ? '-scale-x-100' : ''} ${
          isLocal && !participant.isScreenSharing ? effectClass : ''
        }`}
      />

      {!showVideo && (
        <div className="flex flex-col items-center justify-center p-4">
          <div
            className={`${compact ? 'w-14 h-14 text-lg' : 'w-20 h-20 text-2xl'} rounded-full text-white font-display font-semibold flex items-center justify-center shadow-sm`}
            style={{backgroundColor: participant.avatarColor}}
          >
            {getInitials(participant.name)}
          </div>
        </div>
      )}

      {/* Subtle bottom scrim when video visible */}
      {showVideo && (
        <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#262420]/70 via-[#262420]/25 to-transparent pointer-events-none" />
      )}

      {/* Top right pin button */}
      <button
        type="button"
        onClick={onTogglePin}
        aria-label={isPinned ? `Unpin ${participant.name}` : `Pin ${participant.name}`}
        className={`absolute top-3 right-3 w-8 h-8 rounded-full bg-[#262420]/55 hover:bg-[#262420]/75 text-white flex items-center justify-center transition-opacity ${
          isPinned ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
        }`}
      >
        {isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
      </button>

      {/* Top left hand raise badge */}
      {participant.handRaisedAt && (
        <div className="absolute top-3 left-3 h-7 px-2.5 rounded-full bg-[#FCE9DC] text-[#A44D2A] text-xs font-medium flex items-center gap-1.5 shadow-sm">
          <Hand className="w-3.5 h-3.5" />
          <span>Hand raised</span>
        </div>
      )}

      {/* Bottom name & mic badge */}
      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
        <span
          className={`text-xs font-medium truncate px-2.5 py-1 rounded-full ${
            showVideo ? 'bg-[#262420]/60 text-white backdrop-blur-xs' : 'text-[#262420] bg-white/80'
          }`}
        >
          {participant.name}
          {isLocal ? ' (You)' : ''}
          {participant.isScreenSharing ? ' · Presenting' : ''}
        </span>
        {participant.isMuted && (
          <span
            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
              showVideo ? 'bg-[#262420]/65 text-white' : 'bg-[#FFF5EE] text-[#C24136] border border-[#F6D1B8]'
            }`}
            aria-label="Muted"
          >
            <MicOff className="w-3.5 h-3.5" />
          </span>
        )}
      </div>
    </div>
  );
}

export function MeetingRoom({code, initialMeeting, prefs, onLeave, onToast}: MeetingRoomProps) {
  const [meeting, setMeeting] = useState<MeetingSummary | null>(initialMeeting);
  const [peerId, setPeerId] = useState('local');
  const [isHost, setIsHost] = useState(Boolean(getHostToken(code)));
  const [waitingState, setWaitingState] = useState<{pending: boolean; message: string} | null>(null);
  const [connected, setConnected] = useState(false);

  const [participants, setParticipants] = useState<ParticipantState[]>([]);
  const [waiting, setWaiting] = useState<WaitingGuest[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [unreadChat, setUnreadChat] = useState(0);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [strokes, setStrokes] = useState<WhiteboardStroke[]>([]);
  const [notes, setNotes] = useState(initialMeeting?.notes || '');
  const [settings, setSettings] = useState<RoomSettings>({
    locked: initialMeeting?.locked || false,
    waitingRoom: initialMeeting?.waitingRoom || false,
    allowChat: initialMeeting?.allowChat ?? true,
    allowScreenShare: initialMeeting?.allowScreenShare ?? true,
    allowReactions: initialMeeting?.allowReactions ?? true,
  });

  // Media state
  const [isMuted, setIsMuted] = useState(prefs.isMuted);
  const [isCameraOff, setIsCameraOff] = useState(prefs.isCameraOff);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [effect, setEffect] = useState<VideoEffect>(prefs.effect);
  const [mirror, setMirror] = useState(prefs.mirror);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});

  // UI state
  const [now, setNow] = useState(() => new Date());
  const [elapsed, setElapsed] = useState(0);
  const [layout, setLayout] = useState<VideoLayout>('grid');
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [sideTab, setSideTab] = useState<SidePanelTab>('none');
  const [activityView, setActivityView] = useState<ActivityView>('menu');
  const [showWhiteboard, setShowWhiteboard] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(false);
  const [captions, setCaptions] = useState<CaptionEntry[]>([]);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [isRecording, setIsRecording] = useState(false);

  // Refs for WebRTC & WebSocket
  const rootRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const peerIdRef = useRef<string>('local');
  const sideTabRef = useRef<SidePanelTab>('none');
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const iceConfigRef = useRef<RTCConfiguration>({
    iceServers: [
      {urls: 'stun:stun.l.google.com:19302'},
      {urls: 'stun:stun1.l.google.com:19302'},
    ],
  });
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const notesTimerRef = useRef<number | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const notesRef = useRef<string>('');
  const pollsRef = useRef<Poll[]>([]);
  const meetingTitleRef = useRef<string>(initialMeeting?.title || `Meeting ${code}`);
  const leftRef = useRef(false);

  useEffect(() => {
    sideTabRef.current = sideTab;
    if (sideTab === 'chat') setUnreadChat(0);
  }, [sideTab]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);
  useEffect(() => {
    pollsRef.current = polls;
  }, [polls]);
  useEffect(() => {
    if (meeting?.title) meetingTitleRef.current = meeting.title;
  }, [meeting?.title]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const cleanupAllMedia = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
      recorderRef.current = null;
    }
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    for (const pc of pcsRef.current.values()) {
      pc.close();
    }
    pcsRef.current.clear();
  }, []);

  const exitRoom = useCallback(
    (reason: string | null) => {
      if (leftRef.current) return;
      leftRef.current = true;
      sendWs({type: 'room:leave'});
      wsRef.current?.close();
      wsRef.current = null;
      cleanupAllMedia();
      onLeave({
        meetingTitle: meetingTitleRef.current,
        reason,
        messages: messagesRef.current,
        notes: notesRef.current,
        polls: pollsRef.current,
      });
    },
    [cleanupAllMedia, onLeave, sendWs],
  );

  // Create or fetch RTCPeerConnection for a remote peer
  const getOrCreatePeerConnection = useCallback(
    (remoteId: string, initiator: boolean): RTCPeerConnection => {
      const existing = pcsRef.current.get(remoteId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(iceConfigRef.current);
      pcsRef.current.set(remoteId, pc);

      // Add local tracks (prefer active screen video track if currently sharing)
      const camStream = localStreamRef.current;
      const screenStream = screenStreamRef.current;
      if (camStream) {
        for (const track of camStream.getAudioTracks()) {
          pc.addTrack(track, camStream);
        }
        if (screenStream && screenStream.getVideoTracks()[0]) {
          pc.addTrack(screenStream.getVideoTracks()[0], camStream);
        } else {
          for (const track of camStream.getVideoTracks()) {
            pc.addTrack(track, camStream);
          }
        }
      } else if (screenStream && screenStream.getVideoTracks()[0]) {
        pc.addTrack(screenStream.getVideoTracks()[0], screenStream);
      }

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendWs({type: 'rtc:ice', targetId: remoteId, candidate: e.candidate});
        }
      };

      pc.ontrack = (e) => {
        const stream = e.streams[0];
        if (!stream) return;
        setRemoteStreams((prev) => ({...prev, [remoteId]: stream}));
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          pc.restartIce?.();
        }
        if (pc.connectionState === 'closed') {
          pcsRef.current.delete(remoteId);
        }
      };

      if (initiator) {
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .then(() => {
            if (pc.localDescription) {
              sendWs({type: 'rtc:offer', targetId: remoteId, sdp: pc.localDescription});
            }
          })
          .catch(() => undefined);
      }

      return pc;
    },
    [sendWs],
  );

  // Clock & call timer
  useEffect(() => {
    const t = window.setInterval(() => {
      setNow(new Date());
      setElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  // Main lifecycle: acquire camera/mic, load ICE config, connect WebSocket
  useEffect(() => {
    let cancelled = false;
    let audioCtx: AudioContext | null = null;
    let speakingTimer: number | null = null;

    const boot = async () => {
      const ice = await fetchIceConfig();
      if (!cancelled) iceConfigRef.current = ice;

      // Acquire local media
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: prefs.videoDeviceId
              ? {deviceId: {exact: prefs.videoDeviceId}, width: {ideal: 1280}, height: {ideal: 720}}
              : {width: {ideal: 1280}, height: {ideal: 720}},
            audio: prefs.audioDeviceId
              ? {deviceId: {exact: prefs.audioDeviceId}, echoCancellation: true, noiseSuppression: true}
              : {echoCancellation: true, noiseSuppression: true},
          });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          stream.getAudioTracks().forEach((t) => {
            t.enabled = !prefs.isMuted;
          });
          stream.getVideoTracks().forEach((t) => {
            t.enabled = !prefs.isCameraOff;
          });
          localStreamRef.current = stream;
          setLocalStream(stream);

          // Live speaking detection
          const AudioCtx =
            window.AudioContext ||
            (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
          if (AudioCtx && stream.getAudioTracks().length > 0) {
            audioCtx = new AudioCtx();
            const source = audioCtx.createMediaStreamSource(stream);
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 256;
            source.connect(analyser);
            const data = new Uint8Array(analyser.frequencyBinCount);
            let lastSpeaking = false;
            speakingTimer = window.setInterval(() => {
              analyser.getByteFrequencyData(data);
              const avg = data.reduce((s, v) => s + v, 0) / data.length;
              const audioEnabled = stream.getAudioTracks().some((t) => t.enabled);
              const speaking = audioEnabled && avg > 24;
              if (speaking !== lastSpeaking) {
                lastSpeaking = speaking;
                sendWs({type: 'peer:media', isSpeaking: speaking});
              }
            }, 350);
          }
        } catch {
          if (!cancelled) {
            setIsCameraOff(true);
            setIsMuted(true);
            onToast('Joined without camera or microphone access.', 'default');
          }
        }
      }

      if (cancelled) return;

      // Connect signaling WebSocket
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        ws.send(
          JSON.stringify({
            type: 'room:join',
            code,
            name: prefs.name,
            hostToken: getHostToken(code),
            passcode: prefs.passcode,
            isMuted: prefs.isMuted,
            isCameraOff: prefs.isCameraOff,
          }),
        );
      };

      ws.onmessage = async (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = typeof msg.type === 'string' ? msg.type : '';

        if (type === 'waiting:pending') {
          setWaitingState({
            pending: true,
            message: typeof msg.message === 'string' ? msg.message : 'Waiting for host approval...',
          });
          return;
        }

        if (type === 'waiting:denied') {
          exitRoom(typeof msg.reason === 'string' ? msg.reason : 'The host declined your request to join.');
          return;
        }

        if (type === 'room:rejected') {
          onToast(typeof msg.reason === 'string' ? msg.reason : 'Could not join meeting.', 'error');
          exitRoom(typeof msg.reason === 'string' ? msg.reason : 'Could not join meeting.');
          return;
        }

        if (type === 'room:welcome') {
          setWaitingState(null);
          const myId = String(msg.peerId);
          peerIdRef.current = myId;
          setPeerId(myId);
          const hostFlag = Boolean(msg.isHost);
          setIsHost(hostFlag);
          if (typeof msg.hostToken === 'string' && msg.hostToken) {
            setHostToken(code, msg.hostToken);
          }
          if (msg.meeting) setMeeting(msg.meeting as MeetingSummary);
          if (msg.settings) setSettings(msg.settings as RoomSettings);
          if (Array.isArray(msg.participants)) setParticipants(msg.participants as ParticipantState[]);
          if (Array.isArray(msg.messages)) setMessages(msg.messages as ChatMessage[]);
          if (Array.isArray(msg.polls)) setPolls(msg.polls as Poll[]);
          if (Array.isArray(msg.questions)) setQuestions(msg.questions as QuestionItem[]);
          if (Array.isArray(msg.strokes)) setStrokes(msg.strokes as WhiteboardStroke[]);
          if (typeof msg.notes === 'string') setNotes(msg.notes);
          if (Array.isArray(msg.waiting)) setWaiting(msg.waiting as WaitingGuest[]);

          // Initiate WebRTC offers to all existing peers in the room
          const existing = Array.isArray(msg.existingPeers) ? (msg.existingPeers as string[]) : [];
          for (const remoteId of existing) {
            getOrCreatePeerConnection(remoteId, true);
          }

          if (prefs.startPresenting) {
            window.setTimeout(() => {
              void startScreenShareRef.current();
            }, 300);
          }
          return;
        }

        if (type === 'peer:joined') {
          const p = msg.participant as ParticipantState;
          if (!p) return;
          setParticipants((prev) => (prev.some((x) => x.id === p.id) ? prev : [...prev, p]));
          onToast(`${p.name} joined the meeting.`, 'default');
          return;
        }

        if (type === 'peer:updated') {
          const p = msg.participant as ParticipantState;
          if (!p) return;
          setParticipants((prev) => prev.map((x) => (x.id === p.id ? p : x)));
          return;
        }

        if (type === 'peer:left') {
          const leftId = String(msg.peerId || '');
          setParticipants((prev) => prev.filter((p) => p.id !== leftId));
          const pc = pcsRef.current.get(leftId);
          if (pc) {
            pc.close();
            pcsRef.current.delete(leftId);
          }
          setRemoteStreams((prev) => {
            const next = {...prev};
            delete next[leftId];
            return next;
          });
          setPinnedId((prev) => (prev === leftId ? null : prev));
          return;
        }

        if (type === 'rtc:offer') {
          const fromId = String(msg.fromId || '');
          const sdp = msg.sdp as RTCSessionDescriptionInit;
          if (!fromId || !sdp) return;
          const pc = getOrCreatePeerConnection(fromId, false);
          await pc.setRemoteDescription(new RTCSessionDescription(sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (pc.localDescription) {
            sendWs({type: 'rtc:answer', targetId: fromId, sdp: pc.localDescription});
          }
          return;
        }

        if (type === 'rtc:answer') {
          const fromId = String(msg.fromId || '');
          const sdp = msg.sdp as RTCSessionDescriptionInit;
          const pc = pcsRef.current.get(fromId);
          if (pc && sdp && pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
          }
          return;
        }

        if (type === 'rtc:ice') {
          const fromId = String(msg.fromId || '');
          const candidate = msg.candidate as RTCIceCandidateInit;
          const pc = pcsRef.current.get(fromId);
          if (pc && candidate) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
          }
          return;
        }

        if (type === 'chat:message') {
          const m = msg.message as ChatMessage;
          if (!m) return;
          setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
          if (m.senderId !== peerIdRef.current && sideTabRef.current !== 'chat') {
            setUnreadChat((c) => c + 1);
          }
          return;
        }

        if (type === 'reaction:event') {
          const item: FloatingReaction = {
            id: String(msg.id || Date.now()),
            emoji: String(msg.emoji || '👍'),
            senderName: String(msg.senderName || ''),
            xPercent: Number(msg.xPercent) || 50,
          };
          setReactions((prev) => [...prev.slice(-14), item]);
          window.setTimeout(() => {
            setReactions((prev) => prev.filter((r) => r.id !== item.id));
          }, 3300);
          return;
        }

        if (type === 'caption:entry') {
          const entry = msg.entry as CaptionEntry;
          if (!entry) return;
          setCaptions((prev) => {
            const existingIdx = prev.findIndex(
              (c) => c.senderId === entry.senderId && !c.isFinal && !entry.isFinal,
            );
            if (existingIdx >= 0) {
              const next = [...prev];
              next[existingIdx] = entry;
              return next;
            }
            return [...prev.slice(-3), entry];
          });
          return;
        }

        if (type === 'polls:update') {
          setPolls((msg.polls as Poll[]) || []);
          return;
        }

        if (type === 'qa:update') {
          setQuestions((msg.questions as QuestionItem[]) || []);
          return;
        }

        if (type === 'wb:stroke') {
          const stroke = msg.stroke as WhiteboardStroke;
          if (stroke) {
            setStrokes((prev) => (prev.some((s) => s.id === stroke.id) ? prev : [...prev, stroke]));
          }
          return;
        }

        if (type === 'wb:sync') {
          setStrokes((msg.strokes as WhiteboardStroke[]) || []);
          return;
        }

        if (type === 'notes:updated') {
          if (typeof msg.notes === 'string') setNotes(msg.notes);
          return;
        }

        if (type === 'waiting:update') {
          const list = (msg.waiting as WaitingGuest[]) || [];
          setWaiting(list);
          if (list.length > 0) {
            onToast(`${list[list.length - 1].name} is waiting to join.`, 'default');
          }
          return;
        }

        if (type === 'room:settings') {
          setSettings(msg.settings as RoomSettings);
          return;
        }

        if (type === 'host:forceMute') {
          setIsMuted(true);
          localStreamRef.current?.getAudioTracks().forEach((t) => {
            t.enabled = false;
          });
          onToast(`${String(msg.by || 'The host')} muted your microphone.`, 'default');
          return;
        }

        if (type === 'notice' && typeof msg.message === 'string') {
          onToast(msg.message, 'default');
          return;
        }

        if (type === 'room:ended') {
          exitRoom(typeof msg.reason === 'string' ? msg.reason : 'The meeting ended.');
        }
      };

      ws.onclose = () => {
        setConnected(false);
      };
    };

    void boot();

    return () => {
      cancelled = true;
      if (speakingTimer) window.clearInterval(speakingTimer);
      if (audioCtx) void audioCtx.close().catch(() => undefined);
      wsRef.current?.close();
      wsRef.current = null;
      cleanupAllMedia();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  // Toggle mic
  const toggleMic = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      localStreamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
      sendWs({type: 'peer:media', isMuted: next});
      return next;
    });
  }, [sendWs]);

  // Toggle camera
  const toggleCamera = useCallback(() => {
    setIsCameraOff((prev) => {
      const next = !prev;
      localStreamRef.current?.getVideoTracks().forEach((t) => {
        t.enabled = !next;
      });
      sendWs({type: 'peer:media', isCameraOff: next});
      return next;
    });
  }, [sendWs]);

  // Screen sharing
  const stopScreenShare = useCallback(() => {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setIsScreenSharing(false);
    const camTrack = localStreamRef.current?.getVideoTracks()[0];
    if (camTrack) {
      for (const pc of pcsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) void sender.replaceTrack(camTrack).catch(() => undefined);
      }
    }
    sendWs({type: 'peer:media', isScreenSharing: false});
  }, [sendWs]);

  const startScreenShare = useCallback(async () => {
    if (!settings.allowScreenShare && !isHost) {
      onToast('Screen sharing is currently paused by the host.', 'default');
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      onToast('Screen sharing is not supported in this browser.', 'error');
      return;
    }
    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({video: true, audio: false});
      const screenTrack = screenStream.getVideoTracks()[0];
      screenStreamRef.current = screenStream;
      setIsScreenSharing(true);
      setShowWhiteboard(false);
      screenTrack.onended = () => stopScreenShare();
      for (const pc of pcsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          void sender.replaceTrack(screenTrack).catch(() => undefined);
        } else {
          pc.addTrack(screenTrack, screenStream);
        }
      }
      sendWs({type: 'peer:media', isScreenSharing: true});
    } catch {
      // User cancelled share picker
    }
  }, [isHost, onToast, sendWs, settings.allowScreenShare, stopScreenShare]);

  const startScreenShareRef = useRef(startScreenShare);
  useEffect(() => {
    startScreenShareRef.current = startScreenShare;
  }, [startScreenShare]);

  // Live Captions via Web Speech API
  const toggleCaptions = useCallback(() => {
    if (captionsOn) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      setCaptionsOn(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      onToast('Live captions require Chrome, Edge, or Safari speech recognition support.', 'default');
      return;
    }

    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    rec.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0]?.transcript?.trim();
        if (!text) continue;
        sendWs({
          type: 'caption:send',
          id: `${peerIdRef.current}-${i}`,
          text,
          isFinal: result.isFinal,
        });
      }
    };
    rec.onerror = () => {
      setCaptionsOn(false);
    };
    rec.onend = () => {
      setCaptionsOn(false);
    };
    try {
      rec.start();
      recognitionRef.current = rec;
      setCaptionsOn(true);
    } catch {
      onToast('Could not start live captions.', 'error');
    }
  }, [captionsOn, onToast, sendWs]);

  // Local Recording (MediaRecorder)
  const toggleRecording = useCallback(async () => {
    if (isRecording && recorderRef.current) {
      recorderRef.current.stop();
      recorderRef.current = null;
      setIsRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === 'undefined') {
      onToast('Local recording is not supported in this browser.', 'error');
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({video: true, audio: true});
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(display, {mimeType: 'video/webm'});
      recorderRef.current = rec;
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = () => {
        display.getTracks().forEach((t) => t.stop());
        setIsRecording(false);
        const blob = new Blob(chunks, {type: 'video/webm'});
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `lingo-recording-${code}.webm`;
        a.click();
        URL.revokeObjectURL(url);
        onToast('Recording saved to your downloads.', 'success');
      };
      display.getVideoTracks()[0].onended = () => {
        if (rec.state !== 'inactive') rec.stop();
      };
      rec.start();
      setIsRecording(true);
      onToast('Recording started. Stop anytime to download the WebM file.', 'default');
    } catch {
      // cancelled
    }
  }, [code, isRecording, onToast]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        toggleMic();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        toggleCamera();
      } else if (e.key === 'Escape' && !inField) {
        setShowMoreMenu(false);
        setShowReactions(false);
        setShowSettingsModal(false);
        setShowShortcutsModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleCamera, toggleMic]);

  const toggleHand = () => {
    setHandRaised((prev) => {
      const next = !prev;
      sendWs({type: 'peer:hand', raised: next});
      return next;
    });
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void rootRef.current?.requestFullscreen().then(() => setIsFullscreen(true)).catch(() => undefined);
    } else {
      void document.exitFullscreen().then(() => setIsFullscreen(false)).catch(() => undefined);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(getMeetingUrl(code));
      setCopiedLink(true);
      onToast('Meeting link copied.', 'success');
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      onToast(getMeetingUrl(code), 'default');
    }
  };

  const toggleSideTab = (next: SidePanelTab) => {
    setSideTab((prev) => (prev === next ? 'none' : next));
    if (next === 'activities') setActivityView('menu');
  };

  const handleNotesChange = (next: string) => {
    setNotes(next);
    if (notesTimerRef.current) window.clearTimeout(notesTimerRef.current);
    notesTimerRef.current = window.setTimeout(() => {
      sendWs({type: 'notes:update', notes: next});
    }, 280);
  };

  // Compute grid stream mapping
  const effectiveLocalStream = useMemo(() => {
    if (isScreenSharing && screenStreamRef.current) {
      const combined = new MediaStream([
        ...(screenStreamRef.current.getVideoTracks()),
        ...(localStream?.getAudioTracks() || []),
      ]);
      return combined;
    }
    return localStream;
  }, [isScreenSharing, localStream]);

  const displayParticipants: ParticipantState[] = useMemo(() => {
    if (participants.length > 0) return participants;
    return [
      {
        id: peerId,
        name: prefs.name,
        avatarColor: '#395E3A',
        isHost,
        isMuted,
        isCameraOff,
        isScreenSharing,
        handRaisedAt: handRaised ? Date.now() : null,
        isSpeaking: false,
        joinedAt: new Date().toISOString(),
      },
    ];
  }, [handRaised, isCameraOff, isHost, isMuted, isScreenSharing, participants, peerId, prefs.name]);

  const gridColsClass = (count: number) => {
    if (count <= 1) return 'grid-cols-1 max-w-4xl mx-auto';
    if (count === 2) return 'grid-cols-1 md:grid-cols-2';
    if (count <= 4) return 'grid-cols-1 sm:grid-cols-2';
    return 'grid-cols-2 lg:grid-cols-3';
  };

  const activePinned = pinnedId
    ? displayParticipants.find((p) => p.id === pinnedId)
    : displayParticipants.find((p) => p.isScreenSharing);

  const useSidebarMode = !showWhiteboard && (layout === 'sidebar' || layout === 'spotlight' || Boolean(activePinned)) && displayParticipants.length > 1;
  const featured = activePinned || displayParticipants[0];
  const sidebarPeers = displayParticipants.filter((p) => p.id !== featured?.id);

  // Waiting room view for guest
  if (waitingState?.pending) {
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-sm w-full bg-white rounded-3xl border border-[#E1D6C8] p-8">
          <div className="w-14 h-14 rounded-full bg-[#FCE9DC] text-[#A44D2A] mx-auto flex items-center justify-center mb-5">
            <Users className="w-6 h-6" />
          </div>
          <h1 className="font-display font-semibold text-xl text-[#262420]">Asking to join...</h1>
          <p className="mt-2 text-sm text-[#6F675C]">{waitingState.message}</p>
          <button
            type="button"
            onClick={() => {
              sendWs({type: 'waiting:cancel'});
              exitRoom(null);
            }}
            className="mt-6 h-10 px-5 rounded-xl bg-[#FAF6F0] hover:bg-[#F3ECE1] border border-[#E8DED0] text-sm font-medium text-[#4C463D]"
          >
            Cancel request
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className="h-screen w-screen overflow-hidden bg-[#FAF6F0] text-[#262420] flex flex-col"
    >
      {/* Top subtle strip inside call (recording indicator, waiting count, connection) */}
      {(isRecording || (isHost && waiting.length > 0)) && (
        <div className="px-5 pt-3 flex items-center justify-between gap-3 shrink-0">
          <div>
            {isRecording && (
              <div className="inline-flex items-center gap-2 h-8 px-3 rounded-full bg-[#FFF5EE] border border-[#F6D1B8] text-xs font-medium text-[#C24136]">
                <Radio className="w-3.5 h-3.5 animate-pulse" />
                Recording screen
              </div>
            )}
          </div>
          {isHost && waiting.length > 0 && (
            <button
              type="button"
              onClick={() => setSideTab('people')}
              className="h-8 px-3.5 rounded-full bg-[#FCE9DC] hover:bg-[#F6D1B8] text-[#A44D2A] text-xs font-medium flex items-center gap-2"
            >
              <Users className="w-3.5 h-3.5" />
              {waiting.length} waiting to join · Review
            </button>
          )}
        </div>
      )}

      {/* Main Stage + Side Panel */}
      <div className="relative flex-1 min-h-0 flex gap-3 p-3 sm:p-4 overflow-hidden">
        {/* Video / Whiteboard stage */}
        <div className="relative flex-1 min-w-0 min-h-0 flex flex-col">
          {showWhiteboard ? (
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3">
              <div className="flex-1 min-w-0 min-h-0">
                <Whiteboard
                  strokes={strokes}
                  peerId={peerId}
                  onAddStroke={(stroke) => {
                    setStrokes((prev) => [...prev, stroke]);
                    sendWs({type: 'wb:stroke', stroke});
                  }}
                  onUndo={() => sendWs({type: 'wb:undo'})}
                  onClear={() => sendWs({type: 'wb:clear'})}
                  onClose={() => setShowWhiteboard(false)}
                />
              </div>
              <div className="hidden lg:flex flex-col gap-2 w-52 shrink-0 overflow-y-auto">
                {displayParticipants.slice(0, 4).map((p) => (
                  <div key={p.id} className="h-32 shrink-0">
                    <VideoTile
                      participant={p}
                      stream={p.id === peerId ? effectiveLocalStream : remoteStreams[p.id] || null}
                      isLocal={p.id === peerId}
                      mirror={mirror}
                      effectClass={EFFECT_CLASS[effect]}
                      isPinned={pinnedId === p.id}
                      onTogglePin={() => setPinnedId((cur) => (cur === p.id ? null : p.id))}
                      compact
                    />
                  </div>
                ))}
              </div>
            </div>
          ) : useSidebarMode && featured ? (
            <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3">
              <div className="flex-1 min-w-0 min-h-0">
                <VideoTile
                  participant={featured}
                  stream={featured.id === peerId ? effectiveLocalStream : remoteStreams[featured.id] || null}
                  isLocal={featured.id === peerId}
                  mirror={mirror}
                  effectClass={EFFECT_CLASS[effect]}
                  isPinned={pinnedId === featured.id}
                  onTogglePin={() => setPinnedId((cur) => (cur === featured.id ? null : featured.id))}
                />
              </div>
              {layout !== 'spotlight' && (
                <div className="flex lg:flex-col gap-2.5 h-32 lg:h-full lg:w-60 shrink-0 overflow-x-auto lg:overflow-y-auto">
                  {sidebarPeers.map((p) => (
                    <div key={p.id} className="w-44 lg:w-full h-full lg:h-36 shrink-0">
                      <VideoTile
                        participant={p}
                        stream={p.id === peerId ? effectiveLocalStream : remoteStreams[p.id] || null}
                        isLocal={p.id === peerId}
                        mirror={mirror}
                        effectClass={EFFECT_CLASS[effect]}
                        isPinned={pinnedId === p.id}
                        onTogglePin={() => setPinnedId((cur) => (cur === p.id ? null : p.id))}
                        compact
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className={`flex-1 min-h-0 w-full grid gap-3 auto-rows-fr ${gridColsClass(displayParticipants.length)}`}>
              {displayParticipants.map((p) => (
                <VideoTile
                  key={p.id}
                  participant={p}
                  stream={p.id === peerId ? effectiveLocalStream : remoteStreams[p.id] || null}
                  isLocal={p.id === peerId}
                  mirror={mirror}
                  effectClass={EFFECT_CLASS[effect]}
                  isPinned={pinnedId === p.id}
                  onTogglePin={() => setPinnedId((cur) => (cur === p.id ? null : p.id))}
                />
              ))}
            </div>
          )}

          {/* Floating Emoji Reactions */}
          <div className="pointer-events-none absolute inset-x-0 bottom-8 h-64 overflow-hidden">
            {reactions.map((r) => (
              <div
                key={r.id}
                className="animate-reaction-float absolute bottom-0 flex flex-col items-center"
                style={{left: `${r.xPercent}%`}}
              >
                <span className="text-3xl">{r.emoji}</span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/90 text-[#262420] border border-[#E8DED0] whitespace-nowrap">
                  {r.senderName}
                </span>
              </div>
            ))}
          </div>

          {/* Live Captions Bar */}
          {(captionsOn || captions.length > 0) && (
            <div className="pointer-events-none absolute inset-x-4 bottom-3 flex flex-col items-center gap-1.5">
              {captions.slice(-2).map((c) => (
                <div
                  key={c.id}
                  className="max-w-2xl rounded-2xl bg-[#262420]/85 text-white px-4 py-2 text-sm backdrop-blur-xs shadow-lg"
                >
                  <span className="font-semibold text-[#C7DEC2] mr-2">{c.senderName}</span>
                  <span>{c.text}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Side Panel */}
        <SidePanel
          tab={sideTab}
          activityView={activityView}
          onSetActivityView={setActivityView}
          onClose={() => setSideTab('none')}
          meeting={meeting}
          meetingCode={code}
          peerId={peerId}
          isHost={isHost}
          participants={displayParticipants}
          waiting={waiting}
          messages={messages}
          polls={polls}
          questions={questions}
          notes={notes}
          settings={settings}
          showWhiteboard={showWhiteboard}
          onToggleWhiteboard={() => setShowWhiteboard((s) => !s)}
          onSendMessage={(text) => sendWs({type: 'chat:send', id: `${peerId}-${Date.now()}`, text})}
          onCreatePoll={(question, options) => sendWs({type: 'poll:create', question, options})}
          onVotePoll={(pollId, optionId) => sendWs({type: 'poll:vote', pollId, optionId})}
          onClosePoll={(pollId) => sendWs({type: 'poll:close', pollId})}
          onAskQuestion={(text) => sendWs({type: 'qa:ask', text})}
          onUpvoteQuestion={(questionId) => sendWs({type: 'qa:upvote', questionId})}
          onMarkAnswered={(questionId) => sendWs({type: 'qa:answer', questionId})}
          onNotesChange={handleNotesChange}
          onHostMute={(targetId) => sendWs({type: 'host:mute', targetId})}
          onHostMuteAll={() => sendWs({type: 'host:muteAll'})}
          onHostLowerAllHands={() => sendWs({type: 'host:lowerAllHands'})}
          onHostRemove={(targetId) => sendWs({type: 'host:remove', targetId})}
          onHostAdmit={(waiterId) => sendWs({type: 'host:admit', waiterId})}
          onHostDeny={(waiterId) => sendWs({type: 'host:deny', waiterId})}
          onUpdateSettings={(partial) => sendWs({type: 'host:settings', ...partial})}
          onEndForAll={() => sendWs({type: 'host:endForAll'})}
          onCopyLink={() => void handleCopyLink()}
          copiedLink={copiedLink}
        />
      </div>

      {/* Bottom Control Bar */}
      <footer className="h-[76px] px-4 sm:px-6 bg-white border-t border-[#E8DED0] flex items-center justify-between gap-4 shrink-0">
        {/* Left: clock, elapsed, meeting code */}
        <div className="hidden lg:flex items-center gap-3 min-w-0 text-sm text-[#4C463D]">
          <span className="tabular-nums font-medium">{formatClock(now)}</span>
          <span className="h-4 w-px bg-[#E1D6C8]" aria-hidden="true" />
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="flex items-center gap-1.5 font-mono text-xs text-[#6F675C] hover:text-[#262420] transition-colors"
            title="Copy meeting link"
          >
            <span>{code}</span>
            {copiedLink ? <Check className="w-3.5 h-3.5 text-[#395E3A]" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
          <span className="h-4 w-px bg-[#E1D6C8]" aria-hidden="true" />
          <span className="font-mono text-xs tabular-nums text-[#6F675C]">{formatElapsed(elapsed)}</span>
          {!connected && <span className="text-xs text-[#A44D2A]">Reconnecting...</span>}
        </div>

        {/* Center: Core media controls */}
        <div className="flex items-center justify-center gap-2 sm:gap-2.5 flex-1 lg:flex-initial">
          <button
            type="button"
            onClick={toggleMic}
            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            title="Mic (Ctrl+D)"
            className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
              isMuted
                ? 'bg-[#C24136] text-white hover:bg-[#A33329]'
                : 'bg-[#F3ECE1] text-[#262420] hover:bg-[#E8DED0]'
            }`}
          >
            {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={toggleCamera}
            aria-label={isCameraOff ? 'Turn on camera' : 'Turn off camera'}
            title="Camera (Ctrl+E)"
            className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
              isCameraOff
                ? 'bg-[#C24136] text-white hover:bg-[#A33329]'
                : 'bg-[#F3ECE1] text-[#262420] hover:bg-[#E8DED0]'
            }`}
          >
            {isCameraOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={toggleCaptions}
            aria-label={captionsOn ? 'Turn off captions' : 'Turn on live captions'}
            title="Live captions"
            className={`hidden sm:flex w-11 h-11 rounded-full items-center justify-center transition-colors ${
              captionsOn
                ? 'bg-[#E2EEE0] text-[#2A472B]'
                : 'bg-[#F3ECE1] text-[#262420] hover:bg-[#E8DED0]'
            }`}
          >
            <Captions className="w-5 h-5" />
          </button>

          {/* Reactions */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowReactions((s) => !s);
                setShowMoreMenu(false);
              }}
              aria-label="Send a reaction"
              title="Reactions"
              className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
                showReactions
                  ? 'bg-[#FCE9DC] text-[#A44D2A]'
                  : 'bg-[#F3ECE1] text-[#262420] hover:bg-[#E8DED0]'
              }`}
            >
              <Smile className="w-5 h-5" />
            </button>
            {showReactions && (
              <div className="animate-soft-in absolute bottom-14 left-1/2 -translate-x-1/2 px-2.5 py-2 rounded-full bg-white border border-[#E1D6C8] shadow-xl flex items-center gap-1 z-30">
                {REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      sendWs({type: 'reaction:send', emoji});
                      setShowReactions(false);
                    }}
                    className="w-9 h-9 rounded-full hover:bg-[#FAF6F0] flex items-center justify-center text-lg transition-transform hover:scale-125"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => (isScreenSharing ? stopScreenShare() : void startScreenShare())}
            aria-label={isScreenSharing ? 'Stop presenting' : 'Present screen'}
            title="Present now"
            className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
              isScreenSharing
                ? 'bg-[#395E3A] text-white'
                : 'bg-[#F3ECE1] text-[#262420] hover:bg-[#E8DED0]'
            }`}
          >
            <MonitorUp className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={toggleHand}
            aria-label={handRaised ? 'Lower hand' : 'Raise hand'}
            title="Raise hand"
            className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
              handRaised
                ? 'bg-[#FCE9DC] text-[#A44D2A] ring-2 ring-[#F2B591]'
                : 'bg-[#F3ECE1] text-[#262420] hover:bg-[#E8DED0]'
            }`}
          >
            <Hand className="w-5 h-5" />
          </button>

          {/* More menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowMoreMenu((m) => !m);
                setShowReactions(false);
              }}
              aria-label="More options"
              className="w-11 h-11 rounded-full bg-[#F3ECE1] text-[#262420] hover:bg-[#E8DED0] flex items-center justify-center transition-colors"
            >
              <MoreVertical className="w-5 h-5" />
            </button>
            {showMoreMenu && (
              <div className="animate-soft-in absolute bottom-14 right-0 w-60 rounded-2xl bg-white border border-[#E1D6C8] shadow-xl py-2 z-30 text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setShowWhiteboard((s) => !s);
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-[#FAF6F0] flex items-center gap-3"
                >
                  <PenTool className="w-4 h-4 text-[#395E3A]" />
                  {showWhiteboard ? 'Close whiteboard' : 'Open whiteboard'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLayout((l) => (l === 'grid' ? 'sidebar' : l === 'sidebar' ? 'spotlight' : 'grid'));
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-[#FAF6F0] flex items-center gap-3"
                >
                  <LayoutGrid className="w-4 h-4 text-[#4C463D]" />
                  Layout: {layout === 'grid' ? 'Tiled' : layout === 'sidebar' ? 'Sidebar' : 'Spotlight'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void toggleRecording();
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-[#FAF6F0] flex items-center gap-3"
                >
                  <Radio className={`w-4 h-4 ${isRecording ? 'text-[#C24136]' : 'text-[#4C463D]'}`} />
                  {isRecording ? 'Stop recording' : 'Record meeting'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    toggleFullscreen();
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-[#FAF6F0] flex items-center gap-3"
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4 text-[#4C463D]" /> : <Maximize2 className="w-4 h-4 text-[#4C463D]" />}
                  {isFullscreen ? 'Exit fullscreen' : 'Full screen'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsModal(true);
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-[#FAF6F0] flex items-center gap-3"
                >
                  <Settings className="w-4 h-4 text-[#4C463D]" />
                  Visual effects
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowShortcutsModal(true);
                    setShowMoreMenu(false);
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-[#FAF6F0] flex items-center gap-3"
                >
                  <Keyboard className="w-4 h-4 text-[#4C463D]" />
                  Keyboard shortcuts
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => exitRoom(null)}
            aria-label="Leave call"
            title="Leave call"
            className="w-16 h-11 rounded-full bg-[#C24136] hover:bg-[#A33329] text-white flex items-center justify-center transition-colors ml-1"
          >
            <PhoneOff className="w-5 h-5" />
          </button>
        </div>

        {/* Right: Panel toggles */}
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => toggleSideTab('info')}
            aria-label="Meeting details"
            className={`hidden md:flex w-10 h-10 rounded-full items-center justify-center transition-colors ${
              sideTab === 'info' ? 'bg-[#E2EEE0] text-[#2A472B]' : 'hover:bg-[#FAF6F0] text-[#4C463D]'
            }`}
          >
            <Info className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => toggleSideTab('people')}
            aria-label="Participants"
            className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
              sideTab === 'people' ? 'bg-[#E2EEE0] text-[#2A472B]' : 'hover:bg-[#FAF6F0] text-[#4C463D]'
            }`}
          >
            <Users className="w-5 h-5" />
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#F3ECE1] text-[#262420] text-[10px] font-mono tabular-nums flex items-center justify-center border border-white">
              {displayParticipants.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => toggleSideTab('chat')}
            aria-label="In-call messages"
            className={`relative w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
              sideTab === 'chat' ? 'bg-[#E2EEE0] text-[#2A472B]' : 'hover:bg-[#FAF6F0] text-[#4C463D]'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            {unreadChat > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#D98258] text-white text-[10px] font-mono tabular-nums flex items-center justify-center">
                {unreadChat}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => toggleSideTab('activities')}
            aria-label="Activities"
            className={`hidden sm:flex w-10 h-10 rounded-full items-center justify-center transition-colors ${
              sideTab === 'activities' ? 'bg-[#E2EEE0] text-[#2A472B]' : 'hover:bg-[#FAF6F0] text-[#4C463D]'
            }`}
          >
            <LayoutGrid className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => toggleSideTab('host')}
            aria-label="Host controls"
            className={`hidden sm:flex w-10 h-10 rounded-full items-center justify-center transition-colors ${
              sideTab === 'host' ? 'bg-[#FCE9DC] text-[#A44D2A]' : 'hover:bg-[#FAF6F0] text-[#4C463D]'
            }`}
          >
            <Shield className="w-5 h-5" />
          </button>
        </div>
      </footer>

      {/* Visual Effects Modal */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 bg-[#262420]/35 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="animate-soft-in w-full max-w-sm rounded-3xl bg-white border border-[#E1D6C8] p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-semibold text-base text-[#262420]">Visual studio effects</h2>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                aria-label="Close settings"
                className="w-8 h-8 rounded-full hover:bg-[#FAF6F0] flex items-center justify-center text-[#6F675C]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {(
                [
                  {id: 'none', label: 'Original'},
                  {id: 'warm-glow', label: 'Warm cream'},
                  {id: 'pistachio-studio', label: 'Pistachio'},
                  {id: 'peach-sun', label: 'Peach sun'},
                  {id: 'soft-blur', label: 'Soft focus'},
                ] as const
              ).map((ef) => (
                <button
                  key={ef.id}
                  type="button"
                  onClick={() => setEffect(ef.id)}
                  className={`h-10 rounded-xl text-xs font-medium border transition-colors ${
                    effect === ef.id
                      ? 'bg-[#E2EEE0] border-[#395E3A] text-[#2A472B]'
                      : 'bg-[#FAF6F0] border-[#E8DED0] text-[#4C463D]'
                  }`}
                >
                  {ef.label}
                </button>
              ))}
            </div>
            <label className="mt-4 flex items-center justify-between text-sm text-[#262420] cursor-pointer">
              <span>Mirror self-view</span>
              <input
                type="checkbox"
                checked={mirror}
                onChange={(e) => setMirror(e.target.checked)}
                className="w-4 h-4 accent-[#395E3A]"
              />
            </label>
          </div>
        </div>
      )}

      {/* Shortcuts Modal */}
      {showShortcutsModal && (
        <div className="fixed inset-0 z-50 bg-[#262420]/35 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="animate-soft-in w-full max-w-xs rounded-3xl bg-white border border-[#E1D6C8] p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-semibold text-base text-[#262420]">Keyboard shortcuts</h2>
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                aria-label="Close shortcuts"
                className="w-8 h-8 rounded-full hover:bg-[#FAF6F0] flex items-center justify-center text-[#6F675C]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-[#4C463D]">Toggle microphone</span>
                <kbd className="font-mono text-xs px-2 py-0.5 rounded bg-[#FAF6F0] border border-[#E1D6C8]">Ctrl+D</kbd>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#4C463D]">Toggle camera</span>
                <kbd className="font-mono text-xs px-2 py-0.5 rounded bg-[#FAF6F0] border border-[#E1D6C8]">Ctrl+E</kbd>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#4C463D]">Close open menus</span>
                <kbd className="font-mono text-xs px-2 py-0.5 rounded bg-[#FAF6F0] border border-[#E1D6C8]">Esc</kbd>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
