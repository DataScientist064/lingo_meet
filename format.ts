export function formatClock(date: Date): string {
  return date.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'});
}

export function formatHeaderDate(date: Date): string {
  return date.toLocaleDateString([], {weekday: 'short', month: 'short', day: 'numeric'});
}

export function formatMeetingDate(iso: string | null): string {
  if (!iso) return 'Instant room';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Instant room';
  return d.toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatElapsed(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (hrs > 0) return `${hrs}:${mm}:${ss}`;
  return `${mm}:${ss}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function extractMeetingCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.includes('://') || trimmed.startsWith('/')) {
      const url = new URL(trimmed, window.location.origin);
      const match = url.pathname.match(/\/m\/([a-z0-9-]+)/i);
      if (match) return match[1].toLowerCase();
      const codeParam = url.searchParams.get('code');
      if (codeParam) return codeParam.toLowerCase().trim();
    }
  } catch {
    // fall through to raw cleanup
  }
  return trimmed
    .toLowerCase()
    .replace(/^m\//, '')
    .replace(/[^a-z0-9-]/g, '');
}

export function getMeetingUrl(code: string): string {
  return `${window.location.origin}/m/${code}`;
}

export function downloadTextFile(filename: string, content: string, mime = 'text/markdown;charset=utf-8'): void {
  const blob = new Blob([content], {type: mime});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
