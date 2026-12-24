import {useEffect, useRef, useState} from 'react';
import {Download, Eraser, Highlighter, Pen, Trash2, Undo2, X} from 'lucide-react';
import type {WhiteboardStroke} from '../types/meeting.ts';

interface WhiteboardProps {
  strokes: WhiteboardStroke[];
  peerId: string;
  onAddStroke: (stroke: WhiteboardStroke) => void;
  onUndo: () => void;
  onClear: () => void;
  onClose: () => void;
}

const SWATCHES = [
  {color: '#262420', label: 'Espresso'},
  {color: '#395E3A', label: 'Pistachio'},
  {color: '#D98258', label: 'Peach'},
  {color: '#C24136', label: 'Coral'},
  {color: '#5A8756', label: 'Sage'},
];

export function Whiteboard({strokes, peerId, onAddStroke, onUndo, onClear, onClose}: WhiteboardProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeStrokeRef = useRef<WhiteboardStroke | null>(null);

  const [tool, setTool] = useState<'pen' | 'highlighter' | 'eraser'>('pen');
  const [color, setColor] = useState('#395E3A');
  const [width, setWidth] = useState(3);

  const drawStroke = (ctx: CanvasRenderingContext2D, stroke: WhiteboardStroke, w: number, h: number) => {
    if (stroke.points.length === 0) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (stroke.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = stroke.width * 4;
    } else if (stroke.tool === 'highlighter') {
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 0.35;
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width * 4;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width;
    }

    ctx.beginPath();
    const first = stroke.points[0];
    ctx.moveTo(first.x * w, first.y * h);
    if (stroke.points.length === 1) {
      ctx.lineTo(first.x * w + 0.1, first.y * h + 0.1);
    } else {
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x * w, stroke.points[i].y * h);
      }
    }
    ctx.stroke();
    ctx.restore();
  };

  const renderAll = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of strokes) {
      drawStroke(ctx, s, canvas.width, canvas.height);
    }
    if (activeStrokeRef.current) {
      drawStroke(ctx, activeStrokeRef.current, canvas.width, canvas.height);
    }
  };

  useEffect(() => {
    const resize = () => {
      const container = containerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      renderAll();
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    renderAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes]);

  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPoint(e);
    activeStrokeRef.current = {
      id: `${peerId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      points: [pt],
      color,
      width,
      tool,
      authorId: peerId,
    };
    renderAll();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!activeStrokeRef.current) return;
    const pt = getNormalizedPoint(e);
    activeStrokeRef.current.points.push(pt);
    renderAll();
  };

  const finishStroke = () => {
    const finished = activeStrokeRef.current;
    if (!finished) return;
    activeStrokeRef.current = null;
    onAddStroke(finished);
  };

  const handleExport = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, 0, 0);
    const link = document.createElement('a');
    link.download = `lingo-whiteboard-${Date.now()}.png`;
    link.href = out.toDataURL('image/png');
    link.click();
  };

  return (
    <div className="flex flex-col w-full h-full rounded-3xl bg-white border border-[#E1D6C8] overflow-hidden shadow-sm">
      {/* Toolbar */}
      <div className="px-4 py-2.5 bg-[#FAF6F0] border-b border-[#E8DED0] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-display font-semibold text-[#262420] mr-1">Whiteboard</span>
          <div className="flex items-center p-0.5 bg-[#EFE6D9] rounded-lg">
            {(
              [
                {id: 'pen', icon: Pen, label: 'Pen'},
                {id: 'highlighter', icon: Highlighter, label: 'Highlighter'},
                {id: 'eraser', icon: Eraser, label: 'Eraser'},
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTool(t.id)}
                  aria-label={t.label}
                  className={`h-8 px-2.5 rounded-md flex items-center gap-1.5 text-xs font-medium transition-colors ${
                    tool === t.id ? 'bg-white text-[#262420] shadow-xs' : 'text-[#6F675C] hover:text-[#262420]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 ml-1">
            {SWATCHES.map((s) => (
              <button
                key={s.color}
                type="button"
                aria-label={s.label}
                onClick={() => {
                  setColor(s.color);
                  if (tool === 'eraser') setTool('pen');
                }}
                className={`w-6 h-6 rounded-full border-2 transition-transform ${
                  color === s.color && tool !== 'eraser' ? 'border-[#262420] scale-110' : 'border-white'
                }`}
                style={{backgroundColor: s.color}}
              />
            ))}
          </div>

          <select
            value={width}
            onChange={(e) => setWidth(Number(e.target.value))}
            aria-label="Stroke width"
            className="h-8 px-2 rounded-lg bg-white border border-[#E1D6C8] text-xs text-[#4C463D]"
          >
            <option value={2}>Thin</option>
            <option value={4}>Medium</option>
            <option value={7}>Bold</option>
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onUndo}
            aria-label="Undo last stroke"
            className="h-8 px-2.5 rounded-lg hover:bg-[#EFE6D9] text-[#4C463D] flex items-center gap-1 text-xs font-medium"
          >
            <Undo2 className="w-3.5 h-3.5" />
            Undo
          </button>
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear board"
            className="h-8 px-2.5 rounded-lg hover:bg-[#FFF5EE] text-[#A44D2A] flex items-center gap-1 text-xs font-medium"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
          <button
            type="button"
            onClick={handleExport}
            aria-label="Export whiteboard PNG"
            className="h-8 px-2.5 rounded-lg bg-[#E2EEE0] hover:bg-[#C7DEC2] text-[#2A472B] flex items-center gap-1 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            Save
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close whiteboard"
            className="w-8 h-8 rounded-lg hover:bg-[#EFE6D9] text-[#4C463D] flex items-center justify-center ml-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Canvas */}
      <div
        ref={containerRef}
        className="relative flex-1 min-h-0 bg-white touch-none"
        style={{
          backgroundImage: 'radial-gradient(#E8DED0 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className={`block w-full h-full ${tool === 'eraser' ? 'cursor-cell' : 'cursor-crosshair'}`}
        />
        {strokes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <p className="text-sm text-[#8E8579]">Draw anywhere to sketch together in real time</p>
          </div>
        )}
      </div>
    </div>
  );
}
