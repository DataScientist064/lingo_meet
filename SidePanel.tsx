import {useEffect, useRef, useState} from 'react';
import {
  BarChart3,
  Check,
  ChevronLeft,
  Copy,
  Download,
  FileText,
  Hand,
  HelpCircle,
  Lock,
  Mic,
  MicOff,
  PenTool,
  Plus,
  Send,
  Shield,
  ThumbsUp,
  Unlock,
  UserMinus,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type {
  ActivityView,
  ChatMessage,
  MeetingSummary,
  ParticipantState,
  Poll,
  QuestionItem,
  RoomSettings,
  SidePanelTab,
  WaitingGuest,
} from '../types/meeting.ts';
import {downloadTextFile, getInitials, getMeetingUrl} from '../lib/format.ts';

interface SidePanelProps {
  tab: SidePanelTab;
  activityView: ActivityView;
  onSetActivityView: (view: ActivityView) => void;
  onClose: () => void;
  meeting: MeetingSummary | null;
  meetingCode: string;
  peerId: string;
  isHost: boolean;
  participants: ParticipantState[];
  waiting: WaitingGuest[];
  messages: ChatMessage[];
  polls: Poll[];
  questions: QuestionItem[];
  notes: string;
  settings: RoomSettings;
  showWhiteboard: boolean;
  onToggleWhiteboard: () => void;
  onSendMessage: (text: string) => void;
  onCreatePoll: (question: string, options: string[]) => void;
  onVotePoll: (pollId: string, optionId: string) => void;
  onClosePoll: (pollId: string) => void;
  onAskQuestion: (text: string) => void;
  onUpvoteQuestion: (qId: string) => void;
  onMarkAnswered: (qId: string) => void;
  onNotesChange: (next: string) => void;
  onHostMute: (targetId: string) => void;
  onHostMuteAll: () => void;
  onHostLowerAllHands: () => void;
  onHostRemove: (targetId: string) => void;
  onHostAdmit: (waiterId: string) => void;
  onHostDeny: (waiterId: string) => void;
  onUpdateSettings: (partial: Partial<RoomSettings>) => void;
  onEndForAll: () => void;
  onCopyLink: () => void;
  copiedLink: boolean;
}

export function SidePanel(props: SidePanelProps) {
  const {
    tab,
    activityView,
    onSetActivityView,
    onClose,
    meeting,
    meetingCode,
    peerId,
    isHost,
    participants,
    waiting,
    messages,
    polls,
    questions,
    notes,
    settings,
    showWhiteboard,
    onToggleWhiteboard,
    onSendMessage,
    onCreatePoll,
    onVotePoll,
    onClosePoll,
    onAskQuestion,
    onUpvoteQuestion,
    onMarkAnswered,
    onNotesChange,
    onHostMute,
    onHostMuteAll,
    onHostLowerAllHands,
    onHostRemove,
    onHostAdmit,
    onHostDeny,
    onUpdateSettings,
    onEndForAll,
    onCopyLink,
    copiedLink,
  } = props;

  const [chatDraft, setChatDraft] = useState('');
  const [peopleSearch, setPeopleSearch] = useState('');
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [creatingPoll, setCreatingPoll] = useState(false);
  const [qaDraft, setQaDraft] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (tab === 'chat') {
      chatEndRef.current?.scrollIntoView({behavior: 'smooth'});
    }
  }, [messages.length, tab]);

  if (tab === 'none') return null;

  const raisedHands = participants
    .filter((p) => p.handRaisedAt !== null)
    .sort((a, b) => (a.handRaisedAt || 0) - (b.handRaisedAt || 0));

  const filteredPeople = participants.filter((p) =>
    p.name.toLowerCase().includes(peopleSearch.trim().toLowerCase()),
  );

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatDraft.trim();
    if (!text) return;
    onSendMessage(text);
    setChatDraft('');
  };

  const handlePollSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOptions = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || cleanOptions.length < 2) return;
    onCreatePoll(pollQuestion.trim(), cleanOptions);
    setPollQuestion('');
    setPollOptions(['', '']);
    setCreatingPoll(false);
  };

  const handleQaSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!qaDraft.trim()) return;
    onAskQuestion(qaDraft.trim());
    setQaDraft('');
  };

  const exportTranscript = () => {
    const lines = [
      `# Chat Transcript — ${meeting?.title || meetingCode}`,
      `Room: ${meetingCode}`,
      '',
      ...messages.map((m) => {
        const t = new Date(m.createdAt).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
        return `- [${t}] **${m.senderName}**: ${m.text}`;
      }),
    ];
    downloadTextFile(`lingo-chat-${meetingCode}.md`, lines.join('\n'));
  };

  const exportNotes = () => {
    downloadTextFile(
      `lingo-notes-${meetingCode}.md`,
      `# ${meeting?.title || meetingCode}\n\n${notes.trim() || 'No notes recorded.'}\n`,
    );
  };

  const titles: Record<Exclude<SidePanelTab, 'none'>, string> = {
    info: 'Meeting details',
    people: `People (${participants.length})`,
    chat: 'In-call messages',
    activities:
      activityView === 'polls'
        ? 'Polls'
        : activityView === 'qa'
          ? 'Q&A'
          : activityView === 'notes'
            ? 'Shared notes'
            : 'Activities',
    host: 'Host controls',
  };

  return (
    <aside
      aria-label={titles[tab]}
      className="animate-soft-in w-full sm:w-[340px] lg:w-[360px] h-full shrink-0 rounded-3xl bg-white border border-[#E1D6C8] flex flex-col overflow-hidden shadow-sm"
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-[#EFE6D9] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {tab === 'activities' && activityView !== 'menu' && (
            <button
              type="button"
              onClick={() => onSetActivityView('menu')}
              aria-label="Back to activities"
              className="w-7 h-7 rounded-full hover:bg-[#FAF6F0] flex items-center justify-center text-[#4C463D]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
          <h2 className="font-display font-semibold text-base text-[#262420] truncate">
            {titles[tab]}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close panel"
          className="w-8 h-8 rounded-full hover:bg-[#FAF6F0] flex items-center justify-center text-[#6F675C]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {tab === 'info' && (
          <div className="p-5 space-y-5">
            <div>
              <h3 className="text-sm font-semibold text-[#262420]">Joining info</h3>
              <p className="mt-1.5 text-xs font-mono text-[#6F675C] break-all">
                {getMeetingUrl(meetingCode)}
              </p>
              <button
                type="button"
                onClick={onCopyLink}
                className="mt-3 h-9 px-3.5 rounded-xl bg-[#E2EEE0] hover:bg-[#C7DEC2] text-[#2A472B] text-xs font-medium flex items-center gap-2 transition-colors"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLink ? 'Link copied' : 'Copy joining info'}
              </button>
            </div>

            <div className="pt-4 border-t border-[#EFE6D9] space-y-2 text-xs text-[#4C463D]">
              <div className="flex justify-between">
                <span className="text-[#6F675C]">Room title</span>
                <span className="font-medium text-right">{meeting?.title || meetingCode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6F675C]">Host</span>
                <span className="font-medium">{meeting?.hostName || 'Host'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6F675C]">Waiting room</span>
                <span className="font-medium">{settings.waitingRoom ? 'Enabled' : 'Open'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6F675C]">Room lock</span>
                <span className="font-medium">{settings.locked ? 'Locked' : 'Unlocked'}</span>
              </div>
            </div>

            {meeting?.description && (
              <div className="pt-4 border-t border-[#EFE6D9]">
                <h3 className="text-xs font-semibold text-[#262420] mb-1.5">Agenda</h3>
                <p className="text-xs text-[#6F675C] whitespace-pre-wrap leading-relaxed">
                  {meeting.description}
                </p>
              </div>
            )}
          </div>
        )}

        {tab === 'people' && (
          <div className="p-4 space-y-4">
            <input
              type="text"
              value={peopleSearch}
              onChange={(e) => setPeopleSearch(e.target.value)}
              placeholder="Search people"
              aria-label="Search participants"
              className="w-full h-9 px-3 rounded-xl bg-[#FAF6F0] border border-[#E8DED0] text-xs text-[#262420]"
            />

            {isHost && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onHostMuteAll}
                  className="flex-1 h-8 rounded-lg bg-[#FAF6F0] hover:bg-[#F3ECE1] border border-[#E8DED0] text-xs font-medium text-[#4C463D]"
                >
                  Mute all
                </button>
                {raisedHands.length > 0 && (
                  <button
                    type="button"
                    onClick={onHostLowerAllHands}
                    className="flex-1 h-8 rounded-lg bg-[#FCE9DC] hover:bg-[#F6D1B8] text-xs font-medium text-[#A44D2A]"
                  >
                    Lower hands
                  </button>
                )}
              </div>
            )}

            {/* Waiting Room */}
            {isHost && waiting.length > 0 && (
              <div className="space-y-2 pb-3 border-b border-[#EFE6D9]">
                <p className="text-xs font-semibold text-[#A44D2A]">
                  Waiting to join ({waiting.length})
                </p>
                {waiting.map((w) => (
                  <div
                    key={w.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FFF5EE] border border-[#F6D1B8]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-8 h-8 rounded-full text-white text-xs font-semibold flex items-center justify-center shrink-0"
                        style={{backgroundColor: w.avatarColor}}
                      >
                        {getInitials(w.name)}
                      </span>
                      <span className="text-xs font-medium text-[#262420] truncate">{w.name}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onHostDeny(w.id)}
                        className="h-7 px-2 rounded-lg text-xs text-[#6F675C] hover:bg-white"
                      >
                        Deny
                      </button>
                      <button
                        type="button"
                        onClick={() => onHostAdmit(w.id)}
                        className="h-7 px-2.5 rounded-lg bg-[#395E3A] text-white text-xs font-medium"
                      >
                        Admit
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Raised hands queue */}
            {raisedHands.length > 0 && (
              <div className="space-y-1.5 pb-3 border-b border-[#EFE6D9]">
                <p className="text-xs font-semibold text-[#4C463D] flex items-center gap-1.5">
                  <Hand className="w-3.5 h-3.5 text-[#D98258]" />
                  Raised hands ({raisedHands.length})
                </p>
                {raisedHands.map((p, idx) => (
                  <div key={p.id} className="flex items-center justify-between text-xs text-[#4C463D] px-1">
                    <span className="truncate">
                      <span className="font-mono text-[#8E8579] mr-1.5 tabular-nums">{idx + 1}.</span>
                      {p.name}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* In call list */}
            <div className="space-y-1">
              <p className="text-xs font-medium text-[#6F675C] px-1 mb-2">In this call</p>
              {filteredPeople.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 px-2 py-2 rounded-xl hover:bg-[#FAF6F0] transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-8 h-8 rounded-full text-white text-xs font-semibold flex items-center justify-center shrink-0"
                      style={{backgroundColor: p.avatarColor}}
                    >
                      {getInitials(p.name)}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#262420] truncate">
                        {p.name} {p.id === peerId ? '(You)' : ''}
                      </div>
                      <div className="text-[11px] text-[#6F675C]">
                        {p.isHost ? 'Meeting host' : p.isScreenSharing ? 'Presenting' : 'Participant'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {p.handRaisedAt && <Hand className="w-3.5 h-3.5 text-[#D98258]" />}
                    {p.isMuted ? (
                      <MicOff className="w-3.5 h-3.5 text-[#8E8579]" />
                    ) : (
                      <Mic className="w-3.5 h-3.5 text-[#395E3A]" />
                    )}
                    {p.isCameraOff ? (
                      <VideoOff className="w-3.5 h-3.5 text-[#8E8579]" />
                    ) : (
                      <Video className="w-3.5 h-3.5 text-[#395E3A]" />
                    )}
                    {isHost && p.id !== peerId && (
                      <>
                        {!p.isMuted && (
                          <button
                            type="button"
                            onClick={() => onHostMute(p.id)}
                            aria-label={`Mute ${p.name}`}
                            title="Mute participant"
                            className="w-7 h-7 rounded-lg hover:bg-[#EFE6D9] flex items-center justify-center text-[#4C463D]"
                          >
                            <MicOff className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onHostRemove(p.id)}
                          aria-label={`Remove ${p.name}`}
                          title="Remove from call"
                          className="w-7 h-7 rounded-lg hover:bg-[#FFF5EE] flex items-center justify-center text-[#C24136]"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'chat' && (
          <div className="flex flex-col h-full">
            <div className="px-4 py-2.5 bg-[#FAF6F0] border-b border-[#EFE6D9] flex items-center justify-between text-xs text-[#6F675C]">
              <span>
                {settings.allowChat || isHost
                  ? 'Messages persist for this meeting'
                  : 'Chat is paused by the host'}
              </span>
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={exportTranscript}
                  className="text-[#395E3A] hover:underline flex items-center gap-1"
                >
                  <Download className="w-3 h-3" />
                  Export
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12">
                  <p className="text-sm font-medium text-[#4C463D]">No messages yet</p>
                  <p className="mt-1 text-xs text-[#8E8579]">
                    Share links, notes, or quick replies with everyone in this room.
                  </p>
                </div>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className="space-y-0.5">
                    <div className="flex items-baseline gap-2">
                      <span className="text-xs font-semibold text-[#262420]">
                        {m.senderId === peerId ? 'You' : m.senderName}
                      </span>
                      <span className="text-[11px] text-[#8E8579] tabular-nums">
                        {new Date(m.createdAt).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})}
                      </span>
                    </div>
                    <p className="text-sm text-[#4C463D] whitespace-pre-wrap break-words leading-relaxed">
                      {m.text}
                    </p>
                  </div>
                ))
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              onSubmit={handleChatSubmit}
              className="p-3 border-t border-[#EFE6D9] bg-white flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                disabled={!settings.allowChat && !isHost}
                placeholder={settings.allowChat || isHost ? 'Send a message to everyone' : 'Chat is disabled'}
                className="flex-1 h-10 px-3.5 rounded-full bg-[#FAF6F0] border border-[#E8DED0] text-sm text-[#262420] placeholder:text-[#8E8579] disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!chatDraft.trim() || (!settings.allowChat && !isHost)}
                aria-label="Send message"
                className="w-10 h-10 rounded-full bg-[#395E3A] hover:bg-[#2A472B] disabled:bg-[#E8DED0] disabled:text-[#8E8579] text-white flex items-center justify-center transition-colors shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        {tab === 'activities' && activityView === 'menu' && (
          <div className="p-4 space-y-2.5">
            <button
              type="button"
              onClick={onToggleWhiteboard}
              className="w-full p-4 rounded-2xl bg-[#FAF6F0] hover:bg-[#F2F7EF] border border-[#E8DED0] hover:border-[#C7DEC2] flex items-center gap-3.5 text-left transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-[#E2EEE0] text-[#395E3A] flex items-center justify-center shrink-0">
                <PenTool className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#262420]">
                  Whiteboard {showWhiteboard ? '· Open' : ''}
                </div>
                <div className="text-xs text-[#6F675C]">Sketch ideas together live on a shared canvas</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSetActivityView('polls')}
              className="w-full p-4 rounded-2xl bg-[#FAF6F0] hover:bg-[#FFF5EE] border border-[#E8DED0] hover:border-[#F6D1B8] flex items-center gap-3.5 text-left transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-[#FCE9DC] text-[#A44D2A] flex items-center justify-center shrink-0">
                <BarChart3 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#262420]">
                  Polls {polls.length > 0 ? `· ${polls.length}` : ''}
                </div>
                <div className="text-xs text-[#6F675C]">Run quick live votes with instant tallies</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSetActivityView('qa')}
              className="w-full p-4 rounded-2xl bg-[#FAF6F0] hover:bg-[#F2F7EF] border border-[#E8DED0] hover:border-[#C7DEC2] flex items-center gap-3.5 text-left transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-[#E2EEE0] text-[#395E3A] flex items-center justify-center shrink-0">
                <HelpCircle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#262420]">
                  Q&A {questions.length > 0 ? `· ${questions.length}` : ''}
                </div>
                <div className="text-xs text-[#6F675C]">Collect and upvote audience questions</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSetActivityView('notes')}
              className="w-full p-4 rounded-2xl bg-[#FAF6F0] hover:bg-[#FFF5EE] border border-[#E8DED0] hover:border-[#F6D1B8] flex items-center gap-3.5 text-left transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-[#FCE9DC] text-[#A44D2A] flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#262420]">Shared notes</div>
                <div className="text-xs text-[#6F675C]">Capture live meeting minutes and action items</div>
              </div>
            </button>
          </div>
        )}

        {tab === 'activities' && activityView === 'polls' && (
          <div className="p-4 space-y-4">
            {!creatingPoll ? (
              <button
                type="button"
                onClick={() => setCreatingPoll(true)}
                className="w-full h-10 rounded-xl bg-[#395E3A] hover:bg-[#2A472B] text-white text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Start a poll
              </button>
            ) : (
              <form onSubmit={handlePollSubmit} className="p-3.5 rounded-2xl bg-[#FAF6F0] border border-[#E8DED0] space-y-2.5">
                <input
                  type="text"
                  required
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  placeholder="Ask a question..."
                  className="w-full h-9 px-3 rounded-lg bg-white border border-[#E1D6C8] text-xs"
                />
                {pollOptions.map((opt, idx) => (
                  <input
                    key={idx}
                    type="text"
                    value={opt}
                    onChange={(e) => {
                      const next = [...pollOptions];
                      next[idx] = e.target.value;
                      setPollOptions(next);
                    }}
                    placeholder={`Option ${idx + 1}`}
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#E1D6C8] text-xs"
                  />
                ))}
                {pollOptions.length < 5 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions((prev) => [...prev, ''])}
                    className="text-xs text-[#395E3A] font-medium hover:underline"
                  >
                    + Add option
                  </button>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setCreatingPoll(false)}
                    className="h-8 px-3 rounded-lg text-xs text-[#6F675C]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="h-8 px-3.5 rounded-lg bg-[#395E3A] text-white text-xs font-medium"
                  >
                    Launch
                  </button>
                </div>
              </form>
            )}

            {polls.length === 0 ? (
              <p className="text-xs text-[#8E8579] text-center py-8">No polls created yet.</p>
            ) : (
              polls.map((poll) => {
                const total = poll.options.reduce((sum, o) => sum + o.votes.length, 0);
                return (
                  <div key={poll.id} className="p-4 rounded-2xl bg-[#FAF6F0] border border-[#E8DED0] space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[#262420] leading-snug">{poll.question}</h3>
                      {poll.closed && (
                        <span className="text-[11px] text-[#8E8579] shrink-0">Closed</span>
                      )}
                    </div>
                    <div className="space-y-2">
                      {poll.options.map((opt) => {
                        const pct = total > 0 ? Math.round((opt.votes.length / total) * 100) : 0;
                        const voted = opt.votes.includes(peerId);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={poll.closed}
                            onClick={() => onVotePoll(poll.id, opt.id)}
                            className={`relative w-full text-left rounded-xl p-2.5 border overflow-hidden transition-colors ${
                              voted ? 'border-[#395E3A] bg-white' : 'border-[#E8DED0] bg-white hover:border-[#C7DEC2]'
                            }`}
                          >
                            <div
                              className="absolute inset-y-0 left-0 bg-[#E2EEE0] transition-all duration-200"
                              style={{width: `${pct}%`}}
                              aria-hidden="true"
                            />
                            <div className="relative flex items-center justify-between text-xs">
                              <span className="font-medium text-[#262420]">{opt.label}</span>
                              <span className="font-mono tabular-nums text-[#4C463D]">
                                {opt.votes.length} ({pct}%)
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#6F675C]">
                      <span className="tabular-nums">{total} total vote{total === 1 ? '' : 's'}</span>
                      {isHost && !poll.closed && (
                        <button
                          type="button"
                          onClick={() => onClosePoll(poll.id)}
                          className="text-[#A44D2A] hover:underline font-medium"
                        >
                          End poll
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'activities' && activityView === 'qa' && (
          <div className="flex flex-col h-full">
            <form onSubmit={handleQaSubmit} className="p-4 border-b border-[#EFE6D9] flex gap-2">
              <input
                type="text"
                value={qaDraft}
                onChange={(e) => setQaDraft(e.target.value)}
                placeholder="Ask a question..."
                className="flex-1 h-9 px-3 rounded-xl bg-[#FAF6F0] border border-[#E8DED0] text-xs"
              />
              <button
                type="submit"
                disabled={!qaDraft.trim()}
                className="h-9 px-3 rounded-xl bg-[#395E3A] disabled:bg-[#E8DED0] text-white text-xs font-medium"
              >
                Ask
              </button>
            </form>
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {questions.length === 0 ? (
                <p className="text-xs text-[#8E8579] text-center py-8">
                  No questions yet. Invite participants to submit one above.
                </p>
              ) : (
                [...questions]
                  .sort((a, b) => Number(a.answered) - Number(b.answered) || b.upvotes.length - a.upvotes.length)
                  .map((q) => {
                    const upvoted = q.upvotes.includes(peerId);
                    return (
                      <div
                        key={q.id}
                        className={`p-3.5 rounded-2xl border ${
                          q.answered ? 'bg-[#F2F7EF] border-[#D8E8CF]' : 'bg-[#FAF6F0] border-[#E8DED0]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] text-[#6F675C]">
                              {q.authorName}
                              {q.answered ? ' · Answered' : ''}
                            </p>
                            <p className="mt-1 text-sm text-[#262420] leading-snug">{q.text}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onUpvoteQuestion(q.id)}
                            aria-label="Upvote question"
                            className={`h-8 px-2.5 rounded-lg flex items-center gap-1 text-xs font-mono tabular-nums shrink-0 ${
                              upvoted ? 'bg-[#FCE9DC] text-[#A44D2A]' : 'bg-white text-[#4C463D] border border-[#E8DED0]'
                            }`}
                          >
                            <ThumbsUp className="w-3 h-3" />
                            {q.upvotes.length}
                          </button>
                        </div>
                        {isHost && (
                          <button
                            type="button"
                            onClick={() => onMarkAnswered(q.id)}
                            className="mt-2 text-[11px] font-medium text-[#395E3A] hover:underline"
                          >
                            {q.answered ? 'Reopen question' : 'Mark as answered'}
                          </button>
                        )}
                      </div>
                    );
                  })
              )}
            </div>
          </div>
        )}

        {tab === 'activities' && activityView === 'notes' && (
          <div className="flex flex-col h-full p-4 gap-3">
            <div className="flex items-center justify-between text-xs text-[#6F675C]">
              <span>Synced live with everyone in the room</span>
              <button
                type="button"
                onClick={exportNotes}
                className="text-[#395E3A] hover:underline flex items-center gap-1"
              >
                <Download className="w-3 h-3" />
                Save .md
              </button>
            </div>
            <textarea
              value={notes}
              onChange={(e) => onNotesChange(e.target.value)}
              placeholder="Write meeting notes, decisions, and next steps here..."
              className="flex-1 w-full p-4 rounded-2xl bg-[#FAF6F0] border border-[#E8DED0] text-sm text-[#262420] leading-relaxed resize-none"
            />
          </div>
        )}

        {tab === 'host' && (
          <div className="p-5 space-y-5">
            {!isHost ? (
              <div className="rounded-2xl bg-[#FAF6F0] p-4 text-xs text-[#6F675C] leading-relaxed flex items-start gap-2.5">
                <Shield className="w-4 h-4 text-[#8E8579] shrink-0 mt-0.5" />
                <span>Only the meeting host can adjust room security and participant permissions.</span>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-[#6F675C]">Room access</p>
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <div className="text-sm font-medium text-[#262420] flex items-center gap-1.5">
                        {settings.locked ? <Lock className="w-3.5 h-3.5 text-[#A44D2A]" /> : <Unlock className="w-3.5 h-3.5 text-[#395E3A]" />}
                        Lock meeting
                      </div>
                      <div className="text-xs text-[#6F675C]">Prevent new guests from entering</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.locked}
                      onChange={(e) => onUpdateSettings({locked: e.target.checked})}
                      className="w-4 h-4 accent-[#395E3A]"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <div className="text-sm font-medium text-[#262420]">Waiting room</div>
                      <div className="text-xs text-[#6F675C]">Guests must be admitted by you</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.waitingRoom}
                      onChange={(e) => onUpdateSettings({waitingRoom: e.target.checked})}
                      className="w-4 h-4 accent-[#395E3A]"
                    />
                  </label>
                </div>

                <div className="pt-4 border-t border-[#EFE6D9] space-y-3">
                  <p className="text-xs font-semibold text-[#6F675C]">Participant permissions</p>
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-sm text-[#262420]">Send chat messages</span>
                    <input
                      type="checkbox"
                      checked={settings.allowChat}
                      onChange={(e) => onUpdateSettings({allowChat: e.target.checked})}
                      className="w-4 h-4 accent-[#395E3A]"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-sm text-[#262420]">Share their screen</span>
                    <input
                      type="checkbox"
                      checked={settings.allowScreenShare}
                      onChange={(e) => onUpdateSettings({allowScreenShare: e.target.checked})}
                      className="w-4 h-4 accent-[#395E3A]"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-sm text-[#262420]">Send emoji reactions</span>
                    <input
                      type="checkbox"
                      checked={settings.allowReactions}
                      onChange={(e) => onUpdateSettings({allowReactions: e.target.checked})}
                      className="w-4 h-4 accent-[#395E3A]"
                    />
                  </label>
                </div>

                <div className="pt-4 border-t border-[#EFE6D9]">
                  <button
                    type="button"
                    onClick={onEndForAll}
                    className="w-full h-10 rounded-xl bg-[#FFF5EE] hover:bg-[#FCE9DC] border border-[#F6D1B8] text-[#C24136] text-sm font-medium transition-colors"
                  >
                    End meeting for everyone
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
