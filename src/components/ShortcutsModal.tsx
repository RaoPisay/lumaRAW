import React from 'react';
import { X } from 'lucide-react';

interface ShortcutsModalProps {
  onClose: () => void;
}

const SHORTCUT_GROUPS: Array<{ title: string; items: Array<[string, string]> }> = [
  {
    title: 'Navigation & Zoom',
    items: [
      ['← / →', 'Previous / Next image at Fit; pan left / right when zoomed'],
      ['↑ / ↓', 'Pan up / down when zoomed in or out'],
      ['Shift + Arrows', 'Fine precision panning when zoomed'],
      ['Ctrl + ← / →', 'Previous / Next image & reset to original Fit'],
      ['Ctrl + + / -', 'Zoom in / Zoom out smoothly'],
      ['ESC', 'Reset zoomed image to Fit (press again to exit F11)'],
      ['Mouse Wheel', 'Zoom directly toward cursor'],
      ['Click & Drag', 'Pan image when zoomed'],
      ['0 or F', 'Fit image cleanly to window'],
      ['Shift + 1', '100% actual pixel magnification'],
      ['Double-Click', 'Toggle Fit and 100% view'],
      ['L', 'Toggle Lock Zoom vs. Auto-Fit on photo switch'],
    ],
  },
  {
    title: 'Transforms & Darkroom',
    items: [
      ['F11', 'Toggle distraction-free Fullscreen mode'],
      ['R / Shift + R', 'Rotate 90° clockwise / counter-clockwise'],
      ['H / V', 'Flip horizontal / Flip vertical'],
      ['1 – 5', 'Assign 1–5 star rating (repeat key to clear)'],
      ['Space', 'Start / Pause slideshow'],
      ['I', 'Toggle EXIF metadata & RGB histogram panel'],
      ['B', 'Toggle bottom filmstrip & filter rail'],
      ['E', 'Export rotated & flipped image to disk'],
      ['?', 'Open / Close Keyboard Shortcuts page'],
      ['Ctrl + N', 'Open a second LumaRAW window (Desktop app)'],
    ],
  },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ onClose }) => {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-[#141414] border border-[#262626] rounded-lg overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#262626] flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-[#F2F2F2]">Keyboard Shortcuts</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="p-1 text-[#828282] hover:text-[#F2F2F2] rounded transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2.5">
              <h3 className="text-[12px] font-semibold text-[#E5A93C]">{group.title}</h3>
              <dl className="space-y-2">
                {group.items.map(([keys, desc]) => (
                  <div
                    key={keys}
                    className="flex items-baseline justify-between gap-3 text-[12px] pb-1.5 border-b border-[#1E1E1E] last:border-b-0"
                  >
                    <dt className="font-mono-tabular text-[#F2F2F2] bg-[#1C1C1C] border border-[#2A2A2A] px-1.5 py-0.5 rounded text-[11px] shrink-0">
                      {keys}
                    </dt>
                    <dd className="text-[#828282] text-right">{desc}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
