import {useEffect, useState} from 'react';
import {Check, Download, Home, RotateCcw, Star} from 'lucide-react';
import {submitFeedback} from '../lib/api.ts';
import {downloadTextFile} from '../lib/format.ts';
import type {ChatMessage, Poll} from '../types/meeting.ts';
import {BrandMark} from './BrandMark.tsx';

interface LeftViewProps {
  meetingCode: string;
  meetingTitle: string;
  reason?: string | null;
  messages: ChatMessage[];
  notes: string;
  polls: Poll[];
  onRejoin: () => void;
  onGoHome: () => void;
}

export function LeftView({
  meetingCode,
  meetingTitle,
  reason,
  messages,
  notes,
  polls,
  onRejoin,
  onGoHome,
}: LeftViewProps) {
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [rating, setRating] = useState<number>(0);
  const [comment, setComment] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);

  useEffect(() => {
    const t = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  const handleFeedback = async (selectedRating: number) => {
    setRating(selectedRating);
    if (selectedRating >= 4) {
      try {
        await submitFeedback(meetingCode, selectedRating, '');
        setFeedbackSent(true);
      } catch {
        // non-blocking
      }
    }
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rating) return;
    try {
      await submitFeedback(meetingCode, rating, comment.trim());
      setFeedbackSent(true);
    } catch {
      setFeedbackSent(true);
    }
  };

  const handleDownloadRecap = () => {
    const lines: string[] = [
      `# ${meetingTitle || `Meeting ${meetingCode}`}`,
      `Room code: ${meetingCode}`,
      `Exported: ${new Date().toLocaleString()}`,
      '',
    ];
    if (notes.trim()) {
      lines.push('## Notes', notes.trim(), '');
    }
    if (polls.length > 0) {
      lines.push('## Polls');
      for (const p of polls) {
        lines.push(`- **${p.question}**`);
        for (const o of p.options) {
          lines.push(`  - ${o.label}: ${o.votes.length} vote${o.votes.length === 1 ? '' : 's'}`);
        }
      }
      lines.push('');
    }
    if (messages.length > 0) {
      lines.push('## Chat Transcript');
      for (const m of messages) {
        const time = new Date(m.createdAt).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
        lines.push(`- [${time}] **${m.senderName}**: ${m.text}`);
      }
    }
    downloadTextFile(`lingo-recap-${meetingCode}.md`, lines.join('\n'));
  };

  const hasRecap = Boolean(notes.trim() || messages.length > 0 || polls.length > 0);

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#262420] flex flex-col">
      <header className="px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5 text-base font-display font-semibold">
          <BrandMark size={28} />
          <span>Lingo</span>
        </div>
        <span className="text-xs font-mono text-[#6F675C] tabular-nums">{meetingCode}</span>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-6 pb-16">
        <div className="w-full max-w-md text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-[#FCE9DC] text-[#A44D2A] text-sm font-mono tabular-nums mb-5 border border-[#F6D1B8]">
            {secondsLeft}s
          </div>

          <h1 className="font-display font-semibold text-3xl text-[#262420] tracking-tight">
            {reason ? 'Meeting ended' : 'You left the meeting'}
          </h1>
          <p className="mt-2.5 text-sm text-[#6F675C]">
            {reason || 'Your audio and camera have been disconnected cleanly.'}
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            {!reason && (
              <button
                type="button"
                onClick={onRejoin}
                className="h-11 px-5 rounded-xl bg-white border border-[#E1D6C8] hover:border-[#395E3A] text-[#262420] text-sm font-medium flex items-center gap-2 transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                Rejoin
              </button>
            )}
            <button
              type="button"
              onClick={onGoHome}
              className="h-11 px-5 rounded-xl bg-[#395E3A] hover:bg-[#2A472B] text-white text-sm font-medium flex items-center gap-2 transition-colors"
            >
              <Home className="w-4 h-4" />
              Return to home screen
            </button>
          </div>

          {hasRecap && (
            <div className="mt-6">
              <button
                type="button"
                onClick={handleDownloadRecap}
                className="inline-flex items-center gap-2 text-xs font-medium text-[#395E3A] hover:underline"
              >
                <Download className="w-3.5 h-3.5" />
                Download meeting recap (.md)
              </button>
            </div>
          )}

          <div className="mt-10 rounded-2xl bg-white border border-[#E1D6C8] p-5 text-left">
            {feedbackSent ? (
              <div className="flex items-center justify-center gap-2 text-sm text-[#395E3A] py-2">
                <Check className="w-4 h-4" />
                <span>Thank you for sharing your feedback.</span>
              </div>
            ) : (
              <>
                <p className="text-sm font-medium text-[#262420] text-center">
                  How was the audio and video quality?
                </p>
                <div className="mt-3 flex items-center justify-center gap-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => void handleFeedback(n)}
                      aria-label={`Rate ${n} out of 5 stars`}
                      className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                        rating >= n
                          ? 'bg-[#FCE9DC] text-[#A44D2A]'
                          : 'bg-[#FAF6F0] text-[#8E8579] hover:text-[#262420]'
                      }`}
                    >
                      <Star className={`w-4 h-4 ${rating >= n ? 'fill-current' : ''}`} />
                    </button>
                  ))}
                </div>
                {rating > 0 && rating <= 3 && (
                  <form onSubmit={handleSubmitComment} className="mt-4 flex gap-2">
                    <input
                      type="text"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="What could be better? (optional)"
                      className="flex-1 h-9 px-3 rounded-lg bg-[#FAF6F0] border border-[#E1D6C8] text-xs text-[#262420]"
                    />
                    <button
                      type="submit"
                      className="h-9 px-3.5 rounded-lg bg-[#395E3A] text-white text-xs font-medium"
                    >
                      Send
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
