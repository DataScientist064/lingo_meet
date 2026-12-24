export type MeetingKind = 'instant' | 'scheduled' | 'later';

export type MeetingStatus = 'upcoming' | 'live' | 'ended';

export interface MeetingSummary {
  code: string;
  title: string;
  description: string;
  hostName: string;
  kind: MeetingKind;
  scheduledFor: string | null;
  durationMinutes: number;
  invitees: string[];
  waitingRoom: boolean;
  requiresPasscode: boolean;
  locked: boolean;
  allowChat: boolean;
  allowScreenShare: boolean;
  allowReactions: boolean;
  notes: string;
  createdAt: string;
  endedAt: string | null;
  activeCount: number;
  peakParticipants: number;
  status: MeetingStatus;
  hostToken?: string;
}

export interface ChatMessage {
  id: string;
  meetingCode: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  text: string;
  createdAt: string;
  isSystem?: boolean;
}

export interface ParticipantState {
  id: string;
  name: string;
  avatarColor: string;
  isHost: boolean;
  isMuted: boolean;
  isCameraOff: boolean;
  isScreenSharing: boolean;
  handRaisedAt: number | null;
  isSpeaking: boolean;
  joinedAt: string;
}

export interface WaitingGuest {
  id: string;
  name: string;
  avatarColor: string;
  requestedAt: string;
}

export interface PollOption {
  id: string;
  label: string;
  votes: string[]; // participant IDs
}

export interface Poll {
  id: string;
  question: string;
  options: PollOption[];
  createdBy: string;
  createdAt: string;
  closed: boolean;
}

export interface QuestionItem {
  id: string;
  text: string;
  authorId: string;
  authorName: string;
  upvotes: string[]; // participant IDs
  answered: boolean;
  createdAt: string;
}

export interface CaptionEntry {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  isFinal: boolean;
  timestamp: string;
}

export interface FloatingReaction {
  id: string;
  emoji: string;
  senderName: string;
  xPercent: number;
}

export interface WhiteboardStroke {
  id: string;
  points: { x: number; y: number }[];
  color: string;
  width: number;
  tool: 'pen' | 'highlighter' | 'eraser';
  authorId: string;
}

export interface RoomSettings {
  locked: boolean;
  waitingRoom: boolean;
  allowChat: boolean;
  allowScreenShare: boolean;
  allowReactions: boolean;
}

export type VideoLayout = 'grid' | 'spotlight' | 'sidebar';
export type VideoEffect = 'none' | 'soft-blur' | 'warm-glow' | 'pistachio-studio' | 'peach-sun';
export type SidePanelTab = 'none' | 'info' | 'people' | 'chat' | 'activities' | 'host';
export type ActivityView = 'menu' | 'whiteboard' | 'polls' | 'qa' | 'notes';

export interface IceConfig {
  iceServers: RTCIceServer[];
}
