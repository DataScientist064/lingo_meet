import {useEffect, useRef, useState} from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Lock,
  Mic,
  MicOff,
  MonitorUp,
  Sparkles,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import type {MeetingSummary, VideoEffect} from '../types/meeting.ts';
import {fetchMeeting, getHostToken, playChime, saveUserProfile, verifyPasscode, type UserProfile} from '../lib/api.ts';
import {getInitials, getMeetingUrl} from '../lib/format.ts';
import {BrandMark} from './BrandMark.tsx';

export interface JoinPreferences {
  name: string;
  isMuted: boolean;
  isCameraOff: boolean;
  videoDeviceId: string;
  audioDeviceId: string;
  speakerDeviceId: string;
  effect: VideoEffect;
  mirror: boolean;
  passcode: string;
  startPresenting: boolean;
}

interface PreJoinViewProps {
  code: string;
  profile: UserProfile;
  onProfileChange: (next: UserProfile) => void;
  onBack: () => void;
  onJoin: (prefs: JoinPreferences, meeting: MeetingSummary | null) => void;
  onToast: (message: string, tone?: 'default' | 'error' | 'success') => void;
}

const EFFECTS: {id: VideoEffect; label: string; filterClass: string; swatch: string}[] = [
  {id: 'none', label: 'Original', filterClass: '', swatch: '#FAF6F0'},
  {id: 'warm-glow', label: 'Warm cream', filterClass: 'brightness-[1.06] sepia-[0.14] contrast-[0.98]', swatch: '#F5E7D3'},
  {id: 'pistachio-studio', label: 'Pistachio', filterClass: 'brightness-[1.04] hue-rotate-[18deg] saturate-[0.92]', swatch: '#DCEAD7'},
  {id: 'peach-sun', label: 'Peach sun', filterClass: 'brightness-[1.05] sepia-[0.22] saturate-[1.08]', swatch: '#F8DAC6'},
  {id: 'soft-blur', label: 'Soft focus', filterClass: 'blur-[2px] brightness-[1.05]', swatch: '#EAE3D9'},
];

export function PreJoinView({code, profile, onProfileChange, onBack, onJoin, onToast}: PreJoinViewProps) {
  const [meeting, setMeeting] = useState<MeetingSummary | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [name, setName] = useState(profile.name || '');
  const [passcode, setPasscode] = useState('');
  const [passError, setPassError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [mirror, setMirror] = useState(true);
  const [effect, setEffect] = useState<VideoEffect>('none');
  const [showEffects, setShowEffects] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [copied, setCopied] = useState(false);

  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [speakerDevices, setSpeakerDevices] = useState<MediaDeviceInfo[]>([]);
  const [videoDeviceId, setVideoDeviceId] = useState('');
  const [audioDeviceId, setAudioDeviceId] = useState('');
  const [speakerDeviceId, setSpeakerDeviceId] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const hasHostToken = Boolean(getHostToken(code));

  useEffect(() => {
    let active = true;
    setLoadingMeta(true);
    fetchMeeting(code)
      .then((m) => {
        if (active) setMeeting(m);
      })
      .catch(() => {
        if (active) setMeeting(null);
      })
      .finally(() => {
        if (active) setLoadingMeta(false);
      });
    return () => {
      active = false;
    };
  }, [code]);

  const stopPreview = () => {
    if (analyserRafRef.current) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setAudioLevel(0);
  };

  useEffect(() => {
    let cancelled = false;

    const startMedia = async () => {
      stopPreview();
      setMediaNotice(null);

      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaNotice('Camera and microphone are unavailable in this browser. You can still join with audio/chat.');
        setIsCameraOff(true);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoDeviceId ? {deviceId: {exact: videoDeviceId}, width: {ideal: 1280}, height: {ideal: 720}} : {width: {ideal: 1280}, height: {ideal: 720}},
          audio: audioDeviceId ? {deviceId: {exact: audioDeviceId}, echoCancellation: true, noiseSuppression: true} : {echoCancellation: true, noiseSuppression: true},
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        stream.getVideoTracks().forEach((t) => {
          t.enabled = !isCameraOff;
        });
        stream.getAudioTracks().forEach((t) => {
          t.enabled = !isMuted;
        });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }

        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (!cancelled) {
          setVideoDevices(devices.filter((d) => d.kind === 'videoinput'));
          setAudioDevices(devices.filter((d) => d.kind === 'audioinput'));
          setSpeakerDevices(devices.filter((d) => d.kind === 'audiooutput'));
        }

        // Real AudioContext mic level meter
        const AudioCtx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
        if (AudioCtx && stream.getAudioTracks().length > 0) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const buf = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            analyser.getByteFrequencyData(buf);
            let sum = 0;
            for (let i = 0; i < buf.length; i++) sum += buf[i];
            const avg = sum / buf.length;
            setAudioLevel(Math.min(1, avg / 65));
            analyserRafRef.current = requestAnimationFrame(tick);
          };
          analyserRafRef.current = requestAnimationFrame(tick);
        }
      } catch {
        if (!cancelled) {
          setIsCameraOff(true);
          setMediaNotice('Camera or microphone access was blocked or not found. You can join as a viewer and enable devices later.');
        }
      }
    };

    void startMedia();
    return () => {
      cancelled = true;
      stopPreview();
    };
    // Intentionally re-acquire only when selected device IDs change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoDeviceId, audioDeviceId]);

  useEffect(() => {
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !isMuted;
      });
    }
  }, [isMuted]);

  useEffect(() => {
    if (streamRef.current) {
      streamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = !isCameraOff;
      });
    }
    if (!isCameraOff && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [isCameraOff]);

  const handleJoinClick = async (startPresenting: boolean) => {
    const cleanName = name.trim() || 'Guest';
    setPassError(null);

    if (meeting?.requiresPasscode && !hasHostToken) {
      if (!passcode.trim()) {
        setPassError('Please enter the meeting passcode.');
        return;
      }
      setVerifying(true);
      try {
        const ok = await verifyPasscode(code, passcode.trim());
        if (!ok) {
          setPassError('That passcode did not match. Please try again.');
          setVerifying(false);
          return;
        }
      } catch {
        setPassError('Could not verify passcode right now.');
        setVerifying(false);
        return;
      }
      setVerifying(false);
    }

    const updatedProfile: UserProfile = {name: cleanName, email: profile.email};
    saveUserProfile(updatedProfile);
    onProfileChange(updatedProfile);
    stopPreview();
    onJoin(
      {
        name: cleanName,
        isMuted,
        isCameraOff,
        videoDeviceId,
        audioDeviceId,
        speakerDeviceId,
        effect,
        mirror,
        passcode: passcode.trim(),
        startPresenting,
      },
      meeting,
    );
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(getMeetingUrl(code));
      setCopied(true);
      onToast('Meeting link copied.', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast(getMeetingUrl(code), 'default');
    }
  };

  const activeEffect = EFFECTS.find((e) => e.id === effect) || EFFECTS[0];
  const requiresApproval = Boolean(meeting?.waitingRoom && !hasHostToken && (meeting?.activeCount || 0) > 0);

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#262420] flex flex-col">
      <header className="px-6 h-16 flex items-center justify-between border-b border-[#E8DED0]">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onBack();
            }}
            aria-label="Back to home"
            className="w-9 h-9 rounded-full hover:bg-[#F3ECE1] flex items-center justify-center text-[#4C463D] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2 font-display font-semibold text-base">
            <BrandMark size={28} />
            <span>Lingo</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleCopy()}
          className="h-9 px-3.5 rounded-xl bg-white border border-[#E1D6C8] hover:border-[#C7DEC2] text-xs font-medium text-[#4C463D] flex items-center gap-2 transition-colors whitespace-nowrap"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-[#395E3A]" /> : <Copy className="w-3.5 h-3.5" />}
          <span className="font-mono">{code}</span>
        </button>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 lg:py-12 flex items-center">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 w-full items-center">
          {/* Left Camera Preview Stage */}
          <div className="lg:col-span-7">
            <div className="relative rounded-3xl overflow-hidden bg-[#ECE3D6] border border-[#E1D6C8] aspect-video shadow-sm">
              {!isCameraOff ? (
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  className={`w-full h-full object-cover transition-all duration-200 ${mirror ? '-scale-x-100' : ''} ${activeEffect.filterClass}`}
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-[#F3ECE1]">
                  <div className="w-24 h-24 rounded-full bg-[#395E3A] text-white font-display text-3xl font-semibold flex items-center justify-center shadow-sm">
                    {getInitials(name || 'Guest')}
                  </div>
                  <p className="mt-4 text-sm text-[#6F675C]">Camera is off</p>
                </div>
              )}

              {/* Subtle bottom gradient scrim for legible controls */}
              <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#262420]/65 via-[#262420]/25 to-transparent pointer-events-none" />

              {/* Live audio level bars */}
              <div className="absolute top-4 left-4 flex items-center gap-1 h-7 px-2.5 rounded-full bg-[#262420]/55 backdrop-blur-sm">
                {[0.25, 0.5, 0.75].map((threshold, i) => (
                  <span
                    key={i}
                    className="w-1 rounded-full bg-[#C7DEC2] transition-all duration-75"
                    style={{
                      height: !isMuted && audioLevel > threshold * 0.45 ? `${Math.min(18, 6 + audioLevel * 18)}px` : '4px',
                      opacity: isMuted ? 0.35 : 1,
                    }}
                  />
                ))}
              </div>

              {/* Controls inside preview */}
              <div className="absolute bottom-4 inset-x-0 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  aria-label={isMuted ? 'Turn on microphone' : 'Turn off microphone'}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors shadow-md ${
                    isMuted
                      ? 'bg-[#C24136] text-white hover:bg-[#A33329]'
                      : 'bg-white/95 text-[#262420] hover:bg-white'
                  }`}
                >
                  {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setIsCameraOff((c) => !c)}
                  aria-label={isCameraOff ? 'Turn on camera' : 'Turn off camera'}
                  className={`w-12 h-12 rounded-full flex items-center justify-center transition-colors shadow-md ${
                    isCameraOff
                      ? 'bg-[#C24136] text-white hover:bg-[#A33329]'
                      : 'bg-white/95 text-[#262420] hover:bg-white'
                  }`}
                >
                  {isCameraOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setShowEffects((s) => !s)}
                  aria-label="Visual studio effects"
                  className={`h-12 px-4 rounded-full flex items-center gap-2 text-xs font-medium transition-colors shadow-md ${
                    showEffects || effect !== 'none'
                      ? 'bg-[#FCE9DC] text-[#A44D2A]'
                      : 'bg-white/95 text-[#262420] hover:bg-white'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  Effects
                </button>
              </div>
            </div>

            {/* Effects strip */}
            {showEffects && (
              <div className="animate-soft-in mt-3 p-3.5 rounded-2xl bg-white border border-[#E1D6C8] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {EFFECTS.map((ef) => (
                    <button
                      key={ef.id}
                      type="button"
                      onClick={() => setEffect(ef.id)}
                      className={`h-9 px-3 rounded-xl text-xs font-medium flex items-center gap-2 border transition-colors ${
                        effect === ef.id
                          ? 'border-[#395E3A] bg-[#F2F7EF] text-[#2A472B]'
                          : 'border-[#E8DED0] bg-[#FAF6F0] text-[#4C463D] hover:bg-[#F3ECE1]'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-[#D8CCBD]"
                        style={{backgroundColor: ef.swatch}}
                        aria-hidden="true"
                      />
                      {ef.label}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-xs text-[#4C463D] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mirror}
                    onChange={(e) => setMirror(e.target.checked)}
                    className="accent-[#395E3A]"
                  />
                  Mirror view
                </label>
              </div>
            )}

            {/* Device selectors */}
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={audioDeviceId}
                onChange={(e) => setAudioDeviceId(e.target.value)}
                aria-label="Select microphone"
                className="h-9 px-3 rounded-xl bg-white border border-[#E1D6C8] text-xs text-[#4C463D] truncate"
              >
                <option value="">Default microphone</option>
                {audioDevices.map((d, idx) => (
                  <option key={d.deviceId || idx} value={d.deviceId}>
                    {d.label || `Microphone ${idx + 1}`}
                  </option>
                ))}
              </select>

              <select
                value={videoDeviceId}
                onChange={(e) => setVideoDeviceId(e.target.value)}
                aria-label="Select camera"
                className="h-9 px-3 rounded-xl bg-white border border-[#E1D6C8] text-xs text-[#4C463D] truncate"
              >
                <option value="">Default camera</option>
                {videoDevices.map((d, idx) => (
                  <option key={d.deviceId || idx} value={d.deviceId}>
                    {d.label || `Camera ${idx + 1}`}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1.5">
                <select
                  value={speakerDeviceId}
                  onChange={(e) => setSpeakerDeviceId(e.target.value)}
                  aria-label="Select speaker"
                  className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-white border border-[#E1D6C8] text-xs text-[#4C463D] truncate"
                >
                  <option value="">Default speaker</option>
                  {speakerDevices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `Speaker ${idx + 1}`}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={playChime}
                  aria-label="Test speaker sound"
                  title="Test speaker"
                  className="w-9 h-9 rounded-xl bg-white border border-[#E1D6C8] hover:border-[#395E3A] flex items-center justify-center text-[#4C463D] shrink-0"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {mediaNotice && (
              <p className="mt-3 text-xs text-[#A44D2A] bg-[#FFF5EE] border border-[#F6D1B8] rounded-xl px-3.5 py-2.5">
                {mediaNotice}
              </p>
            )}
          </div>

          {/* Right Join Card */}
          <div className="lg:col-span-5">
            <div className="bg-white rounded-3xl border border-[#E1D6C8] p-7">
              <p className="text-xs text-[#6F675C]">
                {loadingMeta
                  ? 'Checking room status...'
                  : meeting
                    ? `${meeting.activeCount > 0 ? `${meeting.activeCount} in call right now` : 'No one else is here yet'} · ${meeting.hostName}`
                    : 'New room will be created when you join'}
              </p>
              <h1 className="mt-2 font-display font-semibold text-2xl text-[#262420] leading-snug">
                {meeting?.title || 'Ready to join?'}
              </h1>
              {meeting?.description && (
                <p className="mt-2 text-sm text-[#6F675C] leading-relaxed">{meeting.description}</p>
              )}

              <div className="mt-6 space-y-4">
                <div>
                  <label htmlFor="lobby-name" className="block text-xs font-medium text-[#4C463D] mb-1.5">
                    Your name
                  </label>
                  <input
                    id="lobby-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your display name"
                    className="w-full h-11 px-3.5 rounded-xl bg-[#FAF6F0] border border-[#E1D6C8] text-sm text-[#262420]"
                  />
                </div>

                {meeting?.requiresPasscode && !hasHostToken && (
                  <div>
                    <label htmlFor="lobby-pass" className="block text-xs font-medium text-[#4C463D] mb-1.5">
                      <span className="inline-flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-[#A44D2A]" />
                        Meeting passcode
                      </span>
                    </label>
                    <input
                      id="lobby-pass"
                      type="password"
                      value={passcode}
                      onChange={(e) => {
                        setPasscode(e.target.value);
                        setPassError(null);
                      }}
                      placeholder="Enter passcode from host"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#FAF6F0] border border-[#E1D6C8] text-sm text-[#262420]"
                    />
                    {passError && <p className="mt-1.5 text-xs text-[#C24136]">{passError}</p>}
                  </div>
                )}

                <div className="pt-2 flex flex-col gap-2.5">
                  <button
                    type="button"
                    disabled={verifying}
                    onClick={() => void handleJoinClick(false)}
                    className="w-full h-12 rounded-xl bg-[#395E3A] hover:bg-[#2A472B] disabled:opacity-60 text-white font-medium text-sm transition-colors shadow-sm"
                  >
                    {verifying ? 'Checking passcode...' : requiresApproval ? 'Ask to join' : 'Join now'}
                  </button>
                  <button
                    type="button"
                    disabled={verifying}
                    onClick={() => void handleJoinClick(true)}
                    className="w-full h-11 rounded-xl bg-[#FCE9DC] hover:bg-[#F6D1B8] disabled:opacity-60 text-[#A44D2A] font-medium text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <MonitorUp className="w-4 h-4" />
                    Present screen
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
