import React from 'react';
import { FolderOpen } from 'lucide-react';
import { AppIcon } from './AppIcon';

interface TopBarProps {
  activeModal: 'none' | 'rust' | 'export' | 'shortcuts';
  onSelectViewer: () => void;
  onOpenRustSource: () => void;
  onOpenExport: () => void;
  onOpenShortcuts: () => void;
  onOpenFolder: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeModal,
  onSelectViewer,
  onOpenRustSource,
  onOpenExport,
  onOpenShortcuts,
  onOpenFolder,
}) => {
  return (
    <header className="h-12 px-5 bg-[#141414] border-b border-[#262626] flex items-center justify-between gap-8 shrink-0 select-none">
      {/* Zone 1: Single brand wordmark with round 6-color gallery icon */}
      <button
        type="button"
        onClick={onSelectViewer}
        className="inline-flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-[#F2F2F2] hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#E5A93C] rounded"
      >
        <AppIcon className="w-5 h-5 shrink-0" />
        <span>LumaRAW</span>
      </button>

      {/* Zone 2: Clean single-line text navigation links */}
      <nav aria-label="Workspace navigation" className="flex items-center gap-6 text-[13px] font-medium">
        <button
          type="button"
          onClick={onSelectViewer}
          className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b ${
            activeModal === 'none'
              ? 'text-[#F2F2F2] border-[#E5A93C]'
              : 'text-[#828282] border-transparent hover:text-[#F2F2F2]'
          }`}
        >
          Darkroom
        </button>
        <button
          type="button"
          onClick={onOpenRustSource}
          className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b ${
            activeModal === 'rust'
              ? 'text-[#F2F2F2] border-[#E5A93C]'
              : 'text-[#828282] border-transparent hover:text-[#F2F2F2]'
          }`}
        >
          Rust egui
        </button>
        <button
          type="button"
          onClick={onOpenExport}
          className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b ${
            activeModal === 'export'
              ? 'text-[#F2F2F2] border-[#E5A93C]'
              : 'text-[#828282] border-transparent hover:text-[#F2F2F2]'
          }`}
        >
          Export
        </button>
        <button
          type="button"
          onClick={onOpenShortcuts}
          className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b ${
            activeModal === 'shortcuts'
              ? 'text-[#F2F2F2] border-[#E5A93C]'
              : 'text-[#828282] border-transparent hover:text-[#F2F2F2]'
          }`}
        >
          Shortcuts
        </button>
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onOpenFolder}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 text-[12px] font-semibold bg-[#E5A93C] text-[#0D0D0D] rounded hover:bg-[#EEB852] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5A93C]/60"
        >
          <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Open Folder</span>
        </button>
      </div>
    </header>
  );
};
