import { useEffect, useRef } from 'react';
import { Toaster, useToasterStore } from 'react-hot-toast';

// Modal dialogs render in the browser's top layer, above any z-index. Toasts
// sit in a popover that is re-opened for each new toast, so they stay on top.
export default function ToastLayer() {
  const ref = useRef(null);
  const { toasts } = useToasterStore();
  const newest = toasts[0]?.id;
  useEffect(() => {
    const el = ref.current;
    if (!el?.showPopover) return;
    if (el.matches(':popover-open')) el.hidePopover();
    if (newest) el.showPopover();
  }, [newest]);
  return (
    <div ref={ref} popover="manual" className="toast-layer">
      <Toaster
        position="bottom-center"
        toastOptions={{
          style: { background: '#161d27', color: '#e7ecef', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, fontSize: 14 },
          success: { iconTheme: { primary: '#4cecaa', secondary: '#07090c' } },
          error: { iconTheme: { primary: '#ff5436', secondary: '#07090c' }, duration: 6000 },
        }}
      />
    </div>
  );
}
