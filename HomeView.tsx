import {useEffect, useMemo, useRef, useState} from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Keyboard,
  Link2,
  Plus,
  Search,
  Trash2,
  User,
  Video,
  X,
} from 'lucide-react';
import type {MeetingSummary} from '../types/meeting.ts';
import {
  createMeeting,
  deleteMeeting,
  fetchMeetings,
  getHostToken,
  saveUserProfile,
  type UserProfile,
} from '../lib/api.ts';
import {
  extractMeetingCode,
  formatClock,
  formatHeaderDate,
  formatMeetingDate,
  getInitials,
  getMeetingUrl,
} from '../lib/format.ts';
import {BrandMark} from './BrandMark.tsx';

interface HomeViewProps {
  profile: UserProfile;
  onProfileChange: (next: UserProfile) => void;
  onJoinCode: (code: string) => void;
  onToast: (message: string, tone?: 'default' | 'error' | 'success') => void;
}

const SLIDES = [
  {
    id: 'studio',
    image: '/src/assets/images/hero_studio_call_1798030612798.jpg',
    alt: 'Minimalist sunlit studio desk showing a calm video meeting on a laptop beside eucalyptus and peach curtains',
    title: 'Gather in a calmer room',
    body: 'Crisp browser-native video, live screen sharing, captions, polls, and a shared whiteboard in one warm workspace.',
  },
  {
    id: 'share',
    image: '/src/assets/images/carousel_share_link_1798030612926.jpg',
    alt: 'Interlocking cream stone rings and a pistachio sage leaf resting on warm linen',
    title: 'Get a link you can share',
    body: 'Click New meeting to generate a persistent room link you can send to guests or schedule ahead of time.',
  },
  {
    id: 'privacy',
    image: '/src/assets/images/carousel_privacy_calm_1798030613000.jpg',
    alt: 'Frosted ribbed glass privacy screen catching warm peach sunlight beside an olive tree',
    title: 'Your meeting is protected',
    body: 'Add optional passcodes, turn on the waiting room, lock active calls, and manage participants with host controls.',
  },
];

type TabFilter = 'upcoming' | 'all' | 'ended';

export function HomeView({profile, onProfileChange, onJoinCode, onToast}: HomeViewProps) {
  const [now, setNow] = useState(() => new Date());
  const [slideIndex, setSlideIndex] = useState(0);
  const [codeInput, setCodeInput] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [meetings, setMeetings] = useState<MeetingSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabFilter>('upcoming');
  const [search, setSearch] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [creatingInstant, setCreatingInstant] = useState(false);

  // Modals
  const [showLaterModal, setShowLaterModal] = useState(false);
  const [laterMeeting, setLaterMeeting] = useState<MeetingSummary | null>(null);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);

  // Schedule form state
  const [schedTitle, setSchedTitle] = useState('');
  const [schedDesc, setSchedDesc] = useState('');
  const [schedDate, setSchedDate] = useState(() => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [schedDuration, setSchedDuration] = useState(45);
  const [schedInvitees, setSchedInvitees] = useState('');
  const [schedPasscode, setSchedPasscode] = useState('');
  const [schedWaiting, setSchedWaiting] = useState(false);
  const [schedSubmitting, setSchedSubmitting] = useState(false);

  // Profile form state
  const [draftName, setDraftName] = useState(profile.name);
  const [draftEmail, setDraftEmail] = useState(profile.email);

  const menuRef = useRef<HTMLDivElement | null>(null);
  const meetingsSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const loadMeetings = async () => {
    try {
      setLoadError(null);
      const data = await fetchMeetings();
      setMeetings(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load meetings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMeetings();
    const interval = window.setInterval(() => {
      void loadMeetings();
    }, 20_000);
    return () => window.clearInterval(interval);
  }, []);

  const filteredMeetings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return meetings.filter((m) => {
      if (activeTab === 'upcoming' && m.status === 'ended') return false;
      if (activeTab === 'ended' && m.status !== 'ended') return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        m.hostName.toLowerCase().includes(q)
      );
    });
  }, [meetings, activeTab, search]);

  const handleCopy = async (code: string) => {
    const url = getMeetingUrl(code);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(code);
      onToast('Meeting link copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedCode((prev) => (prev === code ? null : prev)), 2000);
    } catch {
      onToast(`Copy this link: ${url}`, 'default');
    }
  };

  const handleStartInstant = async () => {
    setMenuOpen(false);
    setCreatingInstant(true);
    try {
      const m = await createMeeting({
        title: `${profile.name.trim() || 'Guest'}'s meeting`,
        hostName: profile.name.trim() || 'Host',
        kind: 'instant',
      });
      onJoinCode(m.code);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create meeting.', 'error');
    } finally {
      setCreatingInstant(false);
    }
  };

  const handleCreateForLater = async () => {
    setMenuOpen(false);
    try {
      const m = await createMeeting({
        title: `${profile.name.trim() || 'Team'} catch-up`,
        hostName: profile.name.trim() || 'Host',
        kind: 'later',
      });
      setLaterMeeting(m);
      setShowLaterModal(true);
      await loadMeetings();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not create meeting link.', 'error');
    }
  };

  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedTitle.trim()) return;
    setSchedSubmitting(true);
    try {
      const invitees = schedInvitees
        .split(/[\s,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const m = await createMeeting({
        title: schedTitle.trim(),
        description: schedDesc.trim(),
        hostName: profile.name.trim() || 'Host',
        kind: 'scheduled',
        scheduledFor: schedDate ? new Date(schedDate).toISOString() : null,
        durationMinutes: schedDuration,
        invitees,
        passcode: schedPasscode.trim(),
        waitingRoom: schedWaiting,
      });
      setShowScheduleModal(false);
      setSchedTitle('');
      setSchedDesc('');
      setSchedInvitees('');
      setSchedPasscode('');
      setSchedWaiting(false);
      setLaterMeeting(m);
      setShowLaterModal(true);
      onToast('Meeting scheduled and ready to share.', 'success');
      await loadMeetings();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not schedule meeting.', 'error');
    } finally {
      setSchedSubmitting(false);
    }
  };

  const handleDelete = async (code: string) => {
    try {
      await deleteMeeting(code);
      setMeetings((prev) => prev.filter((m) => m.code !== code));
      onToast('Meeting removed.', 'default');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not remove meeting.', 'error');
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = extractMeetingCode(codeInput);
    if (!parsed || parsed.length < 3) {
      onToast('Enter a valid meeting code or link (for example, abc-defg-hij).', 'error');
      return;
    }
    onJoinCode(parsed);
  };

  const handleProfileSave = (e: React.FormEvent) => {
    e.preventDefault();
    const next: UserProfile = {
      name: draftName.trim() || 'Guest',
      email: draftEmail.trim(),
    };
    saveUserProfile(next);
    onProfileChange(next);
    setShowProfileModal(false);
    onToast('Profile updated.', 'success');
  };

  const activeSlide = SLIDES[slideIndex];

  const scrollToMeetings = (tab: TabFilter) => {
    setActiveTab(tab);
    meetingsSectionRef.current?.scrollIntoView({behavior: 'smooth'});
  };

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#262420] flex flex-col">
      {/* Top Bar — clean 3-zone layout */}
      <header className="sticky top-0 z-30 bg-[#FAF6F0]/90 backdrop-blur-md border-b border-[#E8DED0]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({top: 0, behavior: 'smooth'});
            }}
            className="flex items-center gap-2.5 text-lg font-display font-semibold tracking-tight text-[#262420] whitespace-nowrap shrink-0"
          >
            <BrandMark size={30} />
            <span>Lingo</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#6F675C]">
            <button
              type="button"
              onClick={() => scrollToMeetings('upcoming')}
              className="hover:text-[#262420] transition-colors whitespace-nowrap shrink-0"
            >
              Meetings
            </button>
            <button
              type="button"
              onClick={() => setShowScheduleModal(true)}
              className="hover:text-[#262420] transition-colors whitespace-nowrap shrink-0"
            >
              Schedule
            </button>
            <button
              type="button"
              onClick={() => scrollToMeetings('ended')}
              className="hover:text-[#262420] transition-colors whitespace-nowrap shrink-0"
            >
              History
            </button>
            <span className="h-4 w-px bg-[#E1D6C8]" aria-hidden="true" />
            <span className="tabular-nums text-[#6F675C] whitespace-nowrap shrink-0">
              {formatClock(now)} · {formatHeaderDate(now)}
            </span>
          </nav>

          <button
            type="button"
            onClick={() => {
              setDraftName(profile.name);
              setDraftEmail(profile.email);
              setShowProfileModal(true);
            }}
            aria-label="Edit your profile"
            className="flex items-center gap-2.5 pl-1 pr-3 py-1 rounded-full bg-white border border-[#E1D6C8] hover:border-[#C7DEC2] transition-colors whitespace-nowrap shrink-0"
          >
            <span className="w-8 h-8 rounded-full bg-[#395E3A] text-white text-xs font-semibold flex items-center justify-center">
              {profile.name ? getInitials(profile.name) : <User className="w-4 h-4" />}
            </span>
            <span className="text-sm font-medium text-[#262420] max-w-[120px] truncate">
              {profile.name || 'Set name'}
            </span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {/* Hero Split */}
        <section className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
            {/* Left Action Column */}
            <div className="lg:col-span-6 flex flex-col items-start">
              <h1
                className="font-display font-semibold tracking-tight text-[#262420] leading-[1.1] max-w-xl"
                style={{fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance'}}
              >
                Video calls and meetings for everyone
              </h1>
              <p className="mt-5 text-base lg:text-lg text-[#6F675C] leading-relaxed max-w-lg">
                Start an instant room, schedule sessions ahead of time, share your screen, run polls, and collaborate on a shared whiteboard right in the browser.
              </p>

              <div className="mt-9 flex flex-col sm:flex-row sm:items-center gap-3 w-full max-w-xl">
                {/* New meeting dropdown */}
                <div className="relative" ref={menuRef}>
                  <button
                    type="button"
                    disabled={creatingInstant}
                    onClick={() => setMenuOpen((o) => !o)}
                    className="w-full sm:w-auto h-12 px-5 rounded-xl bg-[#395E3A] hover:bg-[#2A472B] disabled:opacity-60 text-white font-medium text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 shadow-sm"
                  >
                    <Video className="w-4 h-4" />
                    <span>{creatingInstant ? 'Creating...' : 'New meeting'}</span>
                  </button>

                  {menuOpen && (
                    <div className="animate-soft-in absolute left-0 mt-2 w-72 rounded-2xl bg-white border border-[#E1D6C8] shadow-xl py-2 z-20">
                      <button
                        type="button"
                        onClick={handleCreateForLater}
                        className="w-full px-4 py-3 text-left flex items-center gap-3 hover:bg-[#FAF6F0] transition-colors text-sm text-[#262420]"
                      >
                        <Link2 className="w-4 h-4 text-[#395E3A] shrink-0" />
                        <div>
                          <div className="font-medium">Create a meeting for later</div>
                          <div className="text-xs text-[#6F675C]">Generate a shareable link</div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={handleStartInstant}
                        className="w-full px-4 py-3 text-left flex items-center gap-3 hover:bg-[#FAF6F0] transition-colors text-sm text-[#262420]"
                      >
                        <Plus className="w-4 h-4 text-[#395E3A] shrink-0" />
                        <div>
                          <div className="font-medium">Start an instant meeting</div>
                          <div className="text-xs text-[#6F675C]">Open the lobby right now</div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setShowScheduleModal(true);
                        }}
                        className="w-full px-4 py-3 text-left flex items-center gap-3 hover:bg-[#FAF6F0] transition-colors text-sm text-[#262420]"
                      >
                        <Calendar className="w-4 h-4 text-[#A44D2A] shrink-0" />
                        <div>
                          <div className="font-medium">Schedule a meeting</div>
                          <div className="text-xs text-[#6F675C]">Set date, passcode, or lobby</div>
                        </div>
                      </button>
                    </div>
                  )}
                </div>

                {/* Join by code form */}
                <form onSubmit={handleJoinSubmit} className="flex items-center gap-2 flex-1">
                  <div className="relative flex-1">
                    <Keyboard className="w-4 h-4 text-[#8E8579] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value)}
                      placeholder="Enter a code or link"
                      aria-label="Enter a meeting code or link"
                      className="w-full h-12 pl-10 pr-4 rounded-xl bg-white border border-[#E1D6C8] text-sm text-[#262420] placeholder:text-[#8E8579] focus:border-[#395E3A] transition-colors"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!codeInput.trim()}
                    className={`h-12 px-5 rounded-xl font-medium text-sm transition-colors whitespace-nowrap shrink-0 ${
                      codeInput.trim()
                        ? 'bg-[#FCE9DC] text-[#A44D2A] hover:bg-[#F6D1B8]'
                        : 'text-[#8E8579] bg-transparent cursor-default'
                    }`}
                  >
                    Join
                  </button>
                </form>
              </div>

              <div className="mt-8 pt-6 border-t border-[#E8DED0] w-full max-w-xl flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#6F675C]">
                <span>HD peer-to-peer WebRTC</span>
                <span aria-hidden="true">·</span>
                <span>Screen sharing and live captions</span>
                <span aria-hidden="true">·</span>
                <span>No downloads required</span>
              </div>
            </div>

            {/* Right Visual Carousel Column */}
            <div className="lg:col-span-6">
              <div className="bg-white rounded-3xl border border-[#E1D6C8] p-5 sm:p-6">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSlideIndex((i) => (i - 1 + SLIDES.length) % SLIDES.length)}
                    aria-label="Previous highlight"
                    className="w-10 h-10 rounded-full hover:bg-[#FAF6F0] flex items-center justify-center text-[#6F675C] hover:text-[#262420] transition-colors shrink-0"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>

                  <div className="flex-1 overflow-hidden rounded-2xl bg-[#F3ECE1] aspect-[4/3] relative">
                    <img
                      src={activeSlide.image}
                      alt={activeSlide.alt}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-opacity duration-200"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setSlideIndex((i) => (i + 1) % SLIDES.length)}
                    aria-label="Next highlight"
                    className="w-10 h-10 rounded-full hover:bg-[#FAF6F0] flex items-center justify-center text-[#6F675C] hover:text-[#262420] transition-colors shrink-0"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>

                <div className="mt-5 text-center px-6">
                  <h2 className="font-display font-semibold text-lg text-[#262420]">
                    {activeSlide.title}
                  </h2>
                  <p className="mt-1.5 text-sm text-[#6F675C] max-w-md mx-auto leading-relaxed">
                    {activeSlide.body}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-center gap-2" role="tablist" aria-label="Feature slides">
                  {SLIDES.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      role="tab"
                      aria-selected={idx === slideIndex}
                      aria-label={s.title}
                      onClick={() => setSlideIndex(idx)}
                      className={`h-2 rounded-full transition-all ${
                        idx === slideIndex ? 'w-6 bg-[#395E3A]' : 'w-2 bg-[#E1D6C8] hover:bg-[#C7DEC2]'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Meetings Directory Section */}
        <section
          ref={meetingsSectionRef}
          className="max-w-7xl mx-auto px-6 pb-20 border-t border-[#E8DED0] pt-12"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h2 className="font-display font-semibold text-2xl text-[#262420]">Your meetings</h2>
              <p className="mt-1 text-sm text-[#6F675C]">
                Jump back into an active room, share scheduled links, or review past sessions.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="flex items-center p-1 bg-[#F3ECE1] rounded-xl">
                {(
                  [
                    {id: 'upcoming', label: 'Upcoming & live'},
                    {id: 'all', label: 'All rooms'},
                    {id: 'ended', label: 'History'},
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      activeTab === tab.id
                        ? 'bg-white text-[#262420] shadow-sm'
                        : 'text-[#6F675C] hover:text-[#262420]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-[#8E8579] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search rooms"
                  aria-label="Search meetings"
                  className="h-9 pl-9 pr-3 w-full sm:w-52 rounded-xl bg-white border border-[#E1D6C8] text-sm text-[#262420] placeholder:text-[#8E8579]"
                />
              </div>
            </div>
          </div>

          <div className="mt-6">
            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-40 rounded-2xl bg-white border border-[#E8DED0] animate-pulse"
                  />
                ))}
              </div>
            ) : loadError ? (
              <div className="rounded-2xl bg-[#FFF5EE] border border-[#F6D1B8] p-6 flex items-center justify-between gap-4">
                <p className="text-sm text-[#A44D2A]">{loadError}</p>
                <button
                  type="button"
                  onClick={() => void loadMeetings()}
                  className="px-4 py-2 rounded-xl bg-white border border-[#F6D1B8] text-sm font-medium text-[#A44D2A] hover:bg-[#FCE9DC] whitespace-nowrap"
                >
                  Retry
                </button>
              </div>
            ) : filteredMeetings.length === 0 ? (
              <div className="rounded-3xl bg-white border border-[#E1D6C8] px-6 py-14 text-center">
                <div className="w-12 h-12 rounded-2xl bg-[#F2F7EF] text-[#395E3A] mx-auto flex items-center justify-center">
                  <Calendar className="w-5 h-5" />
                </div>
                <h3 className="mt-4 font-display font-semibold text-base text-[#262420]">
                  {search ? 'No matching meetings' : activeTab === 'ended' ? 'No past sessions yet' : 'No scheduled rooms yet'}
                </h3>
                <p className="mt-1.5 text-sm text-[#6F675C] max-w-sm mx-auto">
                  {search
                    ? 'Try a different title, host name, or meeting code.'
                    : 'Start an instant meeting or schedule a room to share with your team.'}
                </p>
                {!search && (
                  <div className="mt-5 flex items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setShowScheduleModal(true)}
                      className="px-4 py-2 rounded-xl bg-[#FCE9DC] text-[#A44D2A] hover:bg-[#F6D1B8] text-sm font-medium transition-colors"
                    >
                      Schedule a meeting
                    </button>
                    <button
                      type="button"
                      onClick={handleStartInstant}
                      className="px-4 py-2 rounded-xl bg-[#395E3A] text-white hover:bg-[#2A472B] text-sm font-medium transition-colors"
                    >
                      Start instant room
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredMeetings.map((m) => (
                  <article
                    key={m.code}
                    className="rounded-2xl bg-white border border-[#E1D6C8] hover:border-[#C7DEC2] p-5 flex flex-col justify-between transition-colors"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="font-display font-semibold text-base text-[#262420] leading-snug line-clamp-1">
                          {m.title}
                        </h3>
                        {m.status === 'live' && (
                          <span className="text-xs font-medium text-[#395E3A] flex items-center gap-1.5 whitespace-nowrap shrink-0">
                            <span className="w-2 h-2 rounded-full bg-[#395E3A]" aria-hidden="true" />
                            Live ({m.activeCount})
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#6F675C]">
                        <span className="tabular-nums">{formatMeetingDate(m.scheduledFor)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{m.durationMinutes} min</span>
                        {m.requiresPasscode && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Passcode</span>
                          </>
                        )}
                        {m.waitingRoom && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Lobby</span>
                          </>
                        )}
                      </div>

                      <div className="mt-3 flex items-center gap-2 text-xs text-[#4C463D]">
                        <span className="font-mono text-[#6F675C] select-all">{m.code}</span>
                        <span aria-hidden="true" className="text-[#CFC4B5]">·</span>
                        <span className="truncate">Host: {m.hostName}</span>
                      </div>

                      {m.description && (
                        <p className="mt-2.5 text-xs text-[#6F675C] line-clamp-2 leading-relaxed">
                          {m.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-5 pt-4 border-t border-[#F3ECE1] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopy(m.code)}
                          aria-label={`Copy link for ${m.title}`}
                          className="h-9 px-3 rounded-lg bg-[#FAF6F0] hover:bg-[#F3ECE1] text-[#4C463D] text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          {copiedCode === m.code ? (
                            <Check className="w-3.5 h-3.5 text-[#395E3A]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedCode === m.code ? 'Copied' : 'Copy link'}
                        </button>
                        {getHostToken(m.code) && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(m.code)}
                            aria-label={`Delete ${m.title}`}
                            className="w-9 h-9 rounded-lg hover:bg-[#FFF5EE] text-[#8E8579] hover:text-[#C24136] flex items-center justify-center transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onJoinCode(m.code)}
                        className="h-9 px-4 rounded-lg bg-[#395E3A] hover:bg-[#2A472B] text-white text-xs font-medium transition-colors whitespace-nowrap"
                      >
                        {m.status === 'live' ? 'Join live' : m.status === 'ended' ? 'Reopen' : 'Join'}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#E8DED0] bg-[#FCF9F4]">
        <div className="max-w-7xl mx-auto px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6F675C]">
          <span>Lingo · Calm browser-based video conferencing</span>
          <span>WebRTC peer-to-peer rooms with live signaling</span>
        </div>
      </footer>

      {/* Create for Later / Share Link Modal */}
      {showLaterModal && laterMeeting && (
        <div className="fixed inset-0 z-50 bg-[#262420]/35 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="animate-soft-in w-full max-w-md rounded-3xl bg-white border border-[#E1D6C8] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display font-semibold text-lg text-[#262420]">
                  Here is the link to your meeting
                </h2>
                <p className="mt-1 text-sm text-[#6F675C]">
                  Share this link with anyone you want to invite. Save it so you can join later too.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLaterModal(false)}
                aria-label="Close modal"
                className="w-8 h-8 rounded-full hover:bg-[#FAF6F0] flex items-center justify-center text-[#6F675C]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-5 flex items-center gap-2 p-3 rounded-xl bg-[#FAF6F0] border border-[#E8DED0]">
              <span className="flex-1 text-sm font-mono text-[#262420] truncate">
                {getMeetingUrl(laterMeeting.code)}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(laterMeeting.code)}
                className="h-9 px-3 rounded-lg bg-white border border-[#E1D6C8] hover:border-[#395E3A] text-xs font-medium text-[#262420] flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {copiedCode === laterMeeting.code ? (
                  <Check className="w-3.5 h-3.5 text-[#395E3A]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedCode === laterMeeting.code ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowLaterModal(false)}
                className="h-10 px-4 rounded-xl text-sm font-medium text-[#6F675C] hover:bg-[#FAF6F0]"
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLaterModal(false);
                  onJoinCode(laterMeeting.code);
                }}
                className="h-10 px-4 rounded-xl bg-[#395E3A] hover:bg-[#2A472B] text-white text-sm font-medium"
              >
                Join now
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Schedule Meeting Modal */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 bg-[#262420]/35 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="animate-soft-in w-full max-w-lg rounded-3xl bg-white border border-[#E1D6C8] p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display font-semibold text-lg text-[#262420]">
                  Schedule a meeting
                </h2>
                <p className="mt-1 text-sm text-[#6F675C]">
                  Configure the agenda, security options, and shareable room link.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                aria-label="Close modal"
                className="w-8 h-8 rounded-full hover:bg-[#FAF6F0] flex items-center justify-center text-[#6F675C]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleScheduleSubmit} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#4C463D] mb-1.5" htmlFor="sched-title">
                  Meeting title
                </label>
                <input
                  id="sched-title"
                  type="text"
                  required
                  value={schedTitle}
                  onChange={(e) => setSchedTitle(e.target.value)}
                  placeholder="Weekly design review"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FAF6F0] border border-[#E1D6C8] text-sm text-[#262420]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4C463D] mb-1.5" htmlFor="sched-date">
                    Date and time
                  </label>
                  <input
                    id="sched-date"
                    type="datetime-local"
                    value={schedDate}
                    onChange={(e) => setSchedDate(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#FAF6F0] border border-[#E1D6C8] text-sm text-[#262420] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4C463D] mb-1.5" htmlFor="sched-duration">
                    Duration
                  </label>
                  <select
                    id="sched-duration"
                    value={schedDuration}
                    onChange={(e) => setSchedDuration(Number(e.target.value))}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#FAF6F0] border border-[#E1D6C8] text-sm text-[#262420]"
                  >
                    <option value={15}>15 minutes</option>
                    <option value={30}>30 minutes</option>
                    <option value={45}>45 minutes</option>
                    <option value={60}>1 hour</option>
                    <option value={90}>1.5 hours</option>
                    <option value={120}>2 hours</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4C463D] mb-1.5" htmlFor="sched-desc">
                  Agenda or description (optional)
                </label>
                <textarea
                  id="sched-desc"
                  rows={2}
                  value={schedDesc}
                  onChange={(e) => setSchedDesc(e.target.value)}
                  placeholder="Key topics, links, or preparation notes"
                  className="w-full p-3.5 rounded-xl bg-[#FAF6F0] border border-[#E1D6C8] text-sm text-[#262420] resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#4C463D] mb-1.5" htmlFor="sched-invitees">
                    Invitee emails (optional)
                  </label>
                  <input
                    id="sched-invitees"
                    type="text"
                    value={schedInvitees}
                    onChange={(e) => setSchedInvitees(e.target.value)}
                    placeholder="alex@team.com, sam@team.com"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#FAF6F0] border border-[#E1D6C8] text-sm text-[#262420]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4C463D] mb-1.5" htmlFor="sched-pass">
                    Passcode (optional)
                  </label>
                  <input
                    id="sched-pass"
                    type="text"
                    value={schedPasscode}
                    onChange={(e) => setSchedPasscode(e.target.value)}
                    placeholder="Leave blank for open link"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#FAF6F0] border border-[#E1D6C8] text-sm text-[#262420]"
                  />
                </div>
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F2F7EF] border border-[#D8E8CF] cursor-pointer">
                <input
                  type="checkbox"
                  checked={schedWaiting}
                  onChange={(e) => setSchedWaiting(e.target.checked)}
                  className="mt-0.5 accent-[#395E3A] w-4 h-4"
                />
                <span className="text-sm">
                  <span className="font-medium text-[#262420] block">Enable waiting room</span>
                  <span className="text-xs text-[#4C463D]">
                    Guests ask to join and wait until the host admits them.
                  </span>
                </span>
              </label>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(false)}
                  className="h-10 px-4 rounded-xl text-sm font-medium text-[#6F675C] hover:bg-[#FAF6F0]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={schedSubmitting || !schedTitle.trim()}
                  className="h-10 px-5 rounded-xl bg-[#395E3A] hover:bg-[#2A472B] disabled:opacity-60 text-white text-sm font-medium"
                >
                  {schedSubmitting ? 'Saving...' : 'Create meeting'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Profile Modal */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 bg-[#262420]/35 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="animate-soft-in w-full max-w-sm rounded-3xl bg-white border border-[#E1D6C8] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <h2 className="font-display font-semibold text-lg text-[#262420]">Your profile</h2>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                aria-label="Close modal"
                className="w-8 h-8 rounded-full hover:bg-[#FAF6F0] flex items-center justify-center text-[#6F675C]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleProfileSave} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#4C463D] mb-1.5" htmlFor="prof-name">
                  Display name
                </label>
                <input
                  id="prof-name"
                  type="text"
                  required
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  placeholder="Your name"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FAF6F0] border border-[#E1D6C8] text-sm text-[#262420]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#4C463D] mb-1.5" htmlFor="prof-email">
                  Email (optional)
                </label>
                <input
                  id="prof-email"
                  type="email"
                  value={draftEmail}
                  onChange={(e) => setDraftEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FAF6F0] border border-[#E1D6C8] text-sm text-[#262420]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowProfileModal(false)}
                  className="h-10 px-4 rounded-xl text-sm font-medium text-[#6F675C] hover:bg-[#FAF6F0]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-10 px-5 rounded-xl bg-[#395E3A] hover:bg-[#2A472B] text-white text-sm font-medium"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
