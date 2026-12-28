import { useEffect, useRef, useState } from 'react';
import { Eraser } from 'lucide-react';

/** Finger/stylus signature capture. Calls onChange with a PNG data URL (or null when cleared). */
export default function SignaturePad({ onChange }) {
  const canvas = useRef(null);
  const drawing = useRef(false);
  const last = useRef(null);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
  }, []);

  const point = (e) => {
    const r = canvas.current.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * canvas.current.width, y: ((e.clientY - r.top) / r.height) * canvas.current.height };
  };

  const down = (e) => {
    e.preventDefault();
    canvas.current.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = point(e);
  };
  const move = (e) => {
    if (!drawing.current) return;
    const ctx = canvas.current.getContext('2d');
    const p = point(e);
    ctx.strokeStyle = '#0b1f17';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
    if (empty) setEmpty(false);
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (!empty) onChange(canvas.current.toDataURL('image/png'));
  };
  const clear = () => {
    const c = canvas.current;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    setEmpty(true);
    onChange(null);
  };

  return (
    <div>
      <div className="relative overflow-hidden rounded-xl ring-1 ring-white/10">
        <canvas
          ref={canvas}
          width={720}
          height={220}
          className="block h-44 w-full touch-none bg-white"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerLeave={up}
          aria-label="Signature area"
        />
        {empty && <span className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-neutral-400">Customer signs here</span>}
        <div className="pointer-events-none absolute right-6 bottom-8 left-6 border-b border-dashed border-neutral-300" />
      </div>
      <button type="button" onClick={clear} className="mt-2 inline-flex items-center gap-1.5 text-xs text-fog-400 hover:text-fog-100">
        <Eraser className="h-3.5 w-3.5" /> Clear signature
      </button>
    </div>
  );
}
