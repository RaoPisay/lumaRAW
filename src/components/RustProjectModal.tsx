import React, { useState } from 'react';
import { Check, Copy, Download, FileCode2, X } from 'lucide-react';
import { RUST_EGUI_PROJECT_FILES } from '../data/rustEguiProject';
import { buildZipBlob } from '../engine/zipBuilder';
import { AppIcon } from './AppIcon';

interface RustProjectModalProps {
  onClose: () => void;
  onDownloaded: (msg: string) => void;
}

export const RustProjectModal: React.FC<RustProjectModalProps> = ({ onClose, onDownloaded }) => {
  const [selectedPath, setSelectedPath] = useState(RUST_EGUI_PROJECT_FILES[0].path);
  const [copied, setCopied] = useState(false);

  const activeFile =
    RUST_EGUI_PROJECT_FILES.find((f) => f.path === selectedPath) ?? RUST_EGUI_PROJECT_FILES[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const handleDownloadZip = async () => {
    const entries: Array<{ path: string; content: string | Uint8Array }> =
      RUST_EGUI_PROJECT_FILES.map((f) => ({ path: f.path, content: f.content }));

    try {
      const res = await fetch('/favicon.ico');
      if (res.ok) {
        const buf = await res.arrayBuffer();
        if (buf.byteLength > 0) {
          entries.push({ path: 'lumaraw/assets/lumaraw.ico', content: new Uint8Array(buf) });
        }
      }
    } catch {
      // build.rs also regenerates assets/lumaraw.ico offline at compile time
    }

    const blob = buildZipBlob(entries);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lumaraw-rust-egui.zip';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    onDownloaded('Downloaded lumaraw-rust-egui.zip (complete Rust source, icon & Windows installers)');
  };

  const lines = activeFile.content.split('\n');

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Native Rust egui desktop project"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl h-[84vh] bg-[#141414] border border-[#262626] rounded-lg flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#262626] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <AppIcon className="w-7 h-7 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[14px] font-semibold text-[#F2F2F2]">
                Native Rust + egui Desktop Source
              </h2>
              <p className="text-[12px] text-[#828282] truncate">
                Unzip and run{' '}
                <code className="font-mono-tabular text-[#D4D4D4]">
                  powershell -ExecutionPolicy Bypass -File .\build-installer.ps1 -InstallInnoSetup
                </code>{' '}
                to build <code className="font-mono-tabular text-[#D4D4D4]">LumaRAW-Setup-x64.exe</code>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadZip}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 text-[12px] font-semibold bg-[#E5A93C] text-[#0D0D0D] rounded hover:bg-[#EEB852] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Cargo Project (.zip)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Rust source drawer"
              className="p-1.5 text-[#828282] hover:text-[#F2F2F2] rounded transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body Split: File Sidebar + Code Pane */}
        <div className="flex-1 flex min-h-0">
          <nav
            aria-label="Rust project files"
            className="w-60 bg-[#111111] border-r border-[#262626] p-3 flex flex-col gap-1 overflow-y-auto shrink-0"
          >
            {RUST_EGUI_PROJECT_FILES.map((file) => {
              const active = file.path === activeFile.path;
              const shortPath = file.path.replace(/^lumaraw\//, '');
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`w-full text-left px-2.5 py-2 rounded text-[12px] font-mono-tabular flex items-center gap-2 transition-colors ${
                    active
                      ? 'bg-[#1C1C1C] text-[#E5A93C]'
                      : 'text-[#B5B5B5] hover:bg-[#181818] hover:text-[#F2F2F2]'
                  }`}
                >
                  <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  <span className="truncate">{shortPath}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex-1 flex flex-col min-w-0 bg-[#0D0D0D]">
            <div className="px-4 py-2.5 bg-[#141414] border-b border-[#262626] flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <span className="text-[12px] font-mono-tabular text-[#F2F2F2]">{activeFile.path}</span>
                <span className="mx-2 text-[#484848]" aria-hidden="true">·</span>
                <span className="text-[12px] text-[#828282]">{activeFile.summary}</span>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11.5px] text-[#B5B5B5] hover:text-[#F2F2F2] bg-[#1C1C1C] border border-[#262626] rounded transition-colors shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#E5A93C]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="flex-1 overflow-auto p-4 font-mono-tabular text-[12px] leading-[1.6] text-[#DCDCDC]">
              <pre className="m-0">
                {lines.map((line, i) => (
                  <div key={i} className="flex">
                    <span className="w-10 pr-4 text-right text-[#4E4E4E] select-none shrink-0">
                      {i + 1}
                    </span>
                    <span className="whitespace-pre">{line}</span>
                  </div>
                ))}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
