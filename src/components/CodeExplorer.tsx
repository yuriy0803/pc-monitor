import { useState } from 'react';
import { Check, Copy, Download, FileCode2, FileText, FolderArchive } from 'lucide-react';
import type { GeneratedFile } from '../types/monitor';

interface CodeExplorerProps {
  files: GeneratedFile[];
  onDownloadZip: () => void;
  isExporting: boolean;
}

export function CodeExplorer({ files, onDownloadZip, isExporting }: CodeExplorerProps) {
  const [selectedPath, setSelectedPath] = useState(files[0]?.path ?? 'src/main.cpp');
  const [copied, setCopied] = useState(false);

  const activeFile = files.find((f) => f.path === selectedPath) ?? files[0];
  const lines = activeFile ? activeFile.content.split('\n') : [];

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback
    }
  };

  const handleDownloadFile = () => {
    if (!activeFile) return;
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.name.split('/').pop() ?? activeFile.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col md:flex-row h-full bg-[#090b0f] border border-zinc-800/90 rounded-lg overflow-hidden">
      {/* File list sidebar */}
      <div className="w-full md:w-72 shrink-0 bg-[#0d1016] border-b md:border-b-0 md:border-r border-zinc-800/90 flex flex-col">
        <div className="px-4 py-3 border-b border-zinc-800/80 flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-200">C++17 Projektdateien</span>
          <span className="text-[11px] font-mono text-zinc-500">{files.length} Dateien</span>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-0.5 max-h-56 md:max-h-none">
          {files.map((file) => {
            const isSelected = file.path === activeFile?.path;
            const Icon = file.language === 'cpp' || file.language === 'cmake' ? FileCode2 : FileText;
            return (
              <button
                key={file.path}
                onClick={() => setSelectedPath(file.path)}
                className={`w-full text-left px-3 py-2 rounded-md transition-colors flex items-start gap-2.5 ${
                  isSelected
                    ? 'bg-sky-500/15 text-zinc-100 border border-sky-500/35'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60 border border-transparent'
                }`}
              >
                <Icon size={15} className={`mt-0.5 shrink-0 ${isSelected ? 'text-sky-400' : 'text-zinc-500'}`} />
                <div className="min-w-0">
                  <div className="text-xs font-mono truncate">{file.path}</div>
                  <div className="text-[11px] text-zinc-500 truncate mt-0.5">{file.description}</div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="p-3 border-t border-zinc-800/80 bg-[#0b0d12]">
          <button
            onClick={onDownloadZip}
            disabled={isExporting}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-zinc-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
          >
            <FolderArchive size={15} />
            {isExporting ? 'Erstelle ZIP...' : 'Komplettes Projekt (.ZIP)'}
          </button>
        </div>
      </div>

      {/* Code viewport */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {activeFile && (
          <>
            <div className="px-4 py-2.5 bg-[#0c0e14] border-b border-zinc-800/90 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="text-xs font-mono font-semibold text-zinc-100 truncate">
                  {activeFile.path}
                </div>
                <div className="text-[11px] text-zinc-500 truncate">
                  {activeFile.description} · {lines.length} Zeilen
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={handleCopy}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-md transition-colors whitespace-nowrap"
                >
                  {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                  {copied ? 'Kopiert' : 'Kopieren'}
                </button>
                <button
                  onClick={handleDownloadFile}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-200 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 rounded-md transition-colors whitespace-nowrap"
                >
                  <Download size={13} />
                  Datei
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-[#07090d] p-4">
              <pre className="text-[12.5px] leading-[1.6] font-mono text-zinc-200">
                <code>
                  {lines.map((line, i) => (
                    <div key={i} className="flex hover:bg-white/[0.03] px-2 -mx-2 rounded-sm">
                      <span className="w-11 shrink-0 select-none text-right pr-4 text-zinc-600 tabular-nums">
                        {i + 1}
                      </span>
                      <span className="whitespace-pre">{line || ' '}</span>
                    </div>
                  ))}
                </code>
              </pre>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
