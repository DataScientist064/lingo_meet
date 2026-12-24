import {useCallback, useEffect, useState} from 'react';
import {CheckCircle2, AlertCircle, Info, X} from 'lucide-react';
import type {ChatMessage, MeetingSummary, Poll} from './types/meeting.ts';
import {loadUserProfile, type UserProfile} from './lib/api.ts';
import {HomeView} from './components/HomeView.tsx';
import {PreJoinView, type JoinPreferences} from './components/PreJoinView.tsx';
import {MeetingRoom} from './components/MeetingRoom.tsx';
import {LeftView} from './components/LeftView.tsx';

type AppRoute =
  | {view: 'home'}
  | {view: 'prejoin'; code: string}
  | {view: 'room'; code: string; prefs: JoinPreferences; meeting: MeetingSummary | null}
  | {
      view: 'left';
      code: string;
      meetingTitle: string;
      reason: string | null;
      messages: ChatMessage[];
      notes: string;
      polls: Poll[];
    };

interface ToastItem {
  id: number;
  message: string;
  tone: 'default' | 'error' | 'success';
}

function parseRouteFromPath(): AppRoute {
  const match = window.location.pathname.match(/^\/m\/([a-z0-9-]+)\/?$/i);
  if (match) {
    return {view: 'prejoin', code: match[1].toLowerCase()};
  }
  return {view: 'home'};
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseRouteFromPath());
  const [profile, setProfile] = useState<UserProfile>(() => loadUserProfile());
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pushToast = useCallback((message: string, tone: 'default' | 'error' | 'success' = 'default') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), {id, message, tone}]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setRoute(parseRouteFromPath());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTo = useCallback((next: AppRoute, path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(next);
  }, []);

  return (
    <>
      {route.view === 'home' && (
        <HomeView
          profile={profile}
          onProfileChange={setProfile}
          onJoinCode={(code) => navigateTo({view: 'prejoin', code}, `/m/${code}`)}
          onToast={pushToast}
        />
      )}

      {route.view === 'prejoin' && (
        <PreJoinView
          code={route.code}
          profile={profile}
          onProfileChange={setProfile}
          onBack={() => navigateTo({view: 'home'}, '/')}
          onJoin={(prefs, meeting) => {
            setRoute({view: 'room', code: route.code, prefs, meeting});
          }}
          onToast={pushToast}
        />
      )}

      {route.view === 'room' && (
        <MeetingRoom
          code={route.code}
          initialMeeting={route.meeting}
          prefs={route.prefs}
          onLeave={(summary) => {
            setRoute({
              view: 'left',
              code: route.code,
              meetingTitle: summary.meetingTitle,
              reason: summary.reason,
              messages: summary.messages,
              notes: summary.notes,
              polls: summary.polls,
            });
          }}
          onToast={pushToast}
        />
      )}

      {route.view === 'left' && (
        <LeftView
          meetingCode={route.code}
          meetingTitle={route.meetingTitle}
          reason={route.reason}
          messages={route.messages}
          notes={route.notes}
          polls={route.polls}
          onRejoin={() => navigateTo({view: 'prejoin', code: route.code}, `/m/${route.code}`)}
          onGoHome={() => navigateTo({view: 'home'}, '/')}
        />
      )}

      {/* Toast stack */}
      <div
        className="pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 z-[100] flex flex-col items-center gap-2 w-full max-w-md px-4"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`animate-soft-in pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-2xl border shadow-lg text-sm ${
              t.tone === 'error'
                ? 'bg-[#FFF5EE] border-[#F6D1B8] text-[#A44D2A]'
                : t.tone === 'success'
                  ? 'bg-[#F2F7EF] border-[#C7DEC2] text-[#2A472B]'
                  : 'bg-white border-[#E1D6C8] text-[#262420]'
            }`}
          >
            {t.tone === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : t.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <Info className="w-4 h-4 shrink-0 text-[#6F675C]" />
            )}
            <span className="flex-1">{t.message}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
              aria-label="Dismiss notification"
              className="opacity-60 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
