import { Download, FolderArchive, Gauge, Keyboard, Thermometer } from 'lucide-react';
import type { MonitorConfig } from '../types/monitor';

interface GuideViewProps {
  config: MonitorConfig;
  onDownloadZip: () => void;
  isExporting: boolean;
}

export function GuideView({ config, onDownloadZip, isExporting }: GuideViewProps) {
  return (
    <div className="max-w-4xl mx-auto py-8 px-6 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-zinc-800/90">
        <div>
          <h1
            className="text-2xl sm:text-3xl font-semibold text-zinc-100 tracking-tight"
            style={{ fontFamily: '"Outfit", system-ui, sans-serif' }}
          >
            Kompilieren & Einrichten unter Windows
          </h1>
          <p className="text-sm text-zinc-400 mt-2 max-w-2xl leading-relaxed">
            Das generierte C++17-Projekt nutzt ausschließlich native Windows-Schnittstellen (Direct2D, DirectWrite, DXGI, Core Audio, IPHelper). Es werden keine externen Bibliotheken benötigt.
          </p>
        </div>
        <button
          onClick={onDownloadZip}
          disabled={isExporting}
          className="flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-zinc-950 bg-sky-400 hover:bg-sky-300 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <FolderArchive size={15} />
          {isExporting ? 'Erstelle ZIP...' : 'ZIP herunterladen'}
        </button>
      </div>

      {/* Step list */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-5 bg-[#0d1016] border border-zinc-800/90 rounded-lg space-y-2.5">
          <div className="flex items-center gap-2.5 text-zinc-100 font-semibold text-sm">
            <Download size={17} className="text-sky-400" />
            01. Windows 11 Installation (1 Klick)
          </div>
          <ol className="text-xs text-zinc-400 leading-relaxed space-y-1.5 list-decimal list-inside">
            <li><span className="text-zinc-200 font-medium">ZIP herunterladen</span> und entpacken.</li>
            <li><span className="font-mono text-zinc-200">install.bat</span> doppelt anklicken (baut die EXE bei Bedarf automatisch).</li>
            <li>Richtet <span className="text-zinc-200">Startmenü</span>, optional <span className="text-zinc-200">Desktop</span>, <span className="text-zinc-200">Autostart</span> &amp; Eintrag in <span className="text-zinc-200">Einstellungen → Apps</span> ein.</li>
            <li>Für eine echte <span className="font-mono text-zinc-200">Setup.exe</span>: <span className="font-mono text-zinc-200">build_installer.bat</span> starten (Inno Setup 6).</li>
          </ol>
          <p className="text-[11px] text-zinc-500 pt-1">
            Deinstallation jederzeit über Windows 11 <span className="text-zinc-400">Apps → Installierte Apps</span> oder <span className="font-mono text-zinc-400">uninstall.bat</span>.
          </p>
        </div>

        <div className="p-5 bg-[#0d1016] border border-zinc-800/90 rounded-lg space-y-2.5">
          <div className="flex items-center gap-2.5 text-zinc-100 font-semibold text-sm">
            <Gauge size={17} className="text-sky-400" />
            02. Auflösung jederzeit ändern
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Aktuell vorkonfiguriert: <span className="font-mono text-zinc-100">{config.width} × {config.height} px</span>.
          </p>
          <ul className="text-xs text-zinc-400 leading-relaxed space-y-1.5 list-disc list-inside">
            <li>Per <span className="text-zinc-200 font-medium">Rechtsklick</span> im Fenster sofort wechseln (<span className="font-mono">1920×1080</span>, <span className="font-mono">2560×1440</span>, <span className="font-mono">1024×600</span>, <span className="font-mono">800×480</span> u. a.).</li>
            <li>Oder die Datei <span className="font-mono text-zinc-200">config.ini</span> bearbeiten und Taste <span className="font-mono text-zinc-200">R</span> drücken – ohne Neukompilieren.</li>
          </ul>
        </div>

        <div className="p-5 bg-[#0d1016] border border-zinc-800/90 rounded-lg space-y-2.5">
          <div className="flex items-center gap-2.5 text-zinc-100 font-semibold text-sm">
            <Thermometer size={17} className="text-sky-400" />
            03. Exakte Ryzen / Radeon Sensoren
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            CPU-Auslastung, RAM, VRAM (DXGI), Netzwerk, Laufwerke, Lautstärke, Uhrzeit und Monitor-Hz funktionieren sofort ohne Zusatztools.
          </p>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Für exakte <span className="text-zinc-200 font-medium">Temperaturen, Watt, Hotspot &amp; Lüfter-RPM</span> starte <span className="text-zinc-200">LibreHardwareMonitor</span> und aktiviere <span className="font-mono text-zinc-200">Options → Remote Web Server → Run</span> (Port <span className="font-mono">8085</span>). Die C++-App übernimmt die Werte automatisch live.
          </p>
        </div>

        <div className="p-5 bg-[#0d1016] border border-zinc-800/90 rounded-lg space-y-2.5">
          <div className="flex items-center gap-2.5 text-zinc-100 font-semibold text-sm">
            <Keyboard size={17} className="text-sky-400" />
            04. Tastenkürzel im C++-Monitor
          </div>
          <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs pt-1">
            <div className="flex items-center justify-between border-b border-zinc-800/70 pb-1">
              <span className="text-zinc-400">Vollbild</span>
              <kbd className="font-mono text-zinc-200">F11</kbd>
            </div>
            <div className="flex items-center justify-between border-b border-zinc-800/70 pb-1">
              <span className="text-zinc-400">Im Vordergrund</span>
              <kbd className="font-mono text-zinc-200">F12</kbd>
            </div>
            <div className="flex items-center justify-between border-b border-zinc-800/70 pb-1">
              <span className="text-zinc-400">Config neu laden</span>
              <kbd className="font-mono text-zinc-200">R</kbd>
            </div>
            <div className="flex items-center justify-between border-b border-zinc-800/70 pb-1">
              <span className="text-zinc-400">Beenden</span>
              <kbd className="font-mono text-zinc-200">Esc</kbd>
            </div>
            <div className="flex items-center justify-between col-span-2">
              <span className="text-zinc-400">Auflösung &amp; Menü</span>
              <kbd className="font-mono text-zinc-200">Rechtsklick ins Fenster</kbd>
            </div>
          </div>
        </div>
      </div>

      {/* CLI reference */}
      <div className="p-5 bg-[#0d1016] border border-zinc-800/90 rounded-lg space-y-3">
        <h2 className="text-sm font-semibold text-zinc-100">Manuelles Kompilieren (Terminal)</h2>
        <div className="space-y-2.5 text-xs font-mono">
          <div>
            <div className="text-zinc-400 font-sans mb-1">Visual Studio / CMake:</div>
            <div className="p-3 bg-black/70 border border-zinc-800 rounded text-zinc-200 overflow-x-auto whitespace-pre">
              {`cmake -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release`}
            </div>
          </div>
          <div>
            <div className="text-zinc-400 font-sans mb-1">MinGW-w64 (g++):</div>
            <div className="p-3 bg-black/70 border border-zinc-800 rounded text-zinc-200 overflow-x-auto whitespace-pre">
              {`g++ -std=c++17 -O2 -mwindows -DUNICODE -D_UNICODE -DNOMINMAX -DWIN32_LEAN_AND_MEAN -D_WIN32_WINNT=0x0A00 src/main.cpp src/telemetry.cpp src/renderer.cpp src/settings_ui.cpp -o PCMonitorStudio.exe -ld2d1 -ldwrite -ldwmapi -lwindowscodecs -lcomdlg32 -lpdh -ldxgi -liphlpapi -lws2_32 -lole32 -lwinhttp -lwinmm -luser32 -lgdi32 -ladvapi32 -lshell32 -loleaut32`}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
