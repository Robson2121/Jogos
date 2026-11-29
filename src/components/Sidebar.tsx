import {
  Cpu,
  FileCode2,
  Gamepad2,
  HardDrive,
  Layers,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { HardwareProfile, NavSection } from '../types/app';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  hardware: HardwareProfile;
  gameCount: number;
  activeModsCount: number;
  savesCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: {
  id: NavSection;
  label: string;
  icon: typeof Cpu;
}[] = [
  { id: 'library', label: 'Biblioteca e Conversor', icon: Cpu },
  { id: 'decompile', label: 'Decompilador PC Nativo', icon: FileCode2 },
  { id: 'graphics', label: 'Otimização Gráfica', icon: SlidersHorizontal },
  { id: 'mods', label: 'Mods e Shaders', icon: Layers },
  { id: 'saves', label: 'Saves e Sincronização', icon: HardDrive },
  { id: 'controllers', label: 'Controles e Latência', icon: Gamepad2 },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  hardware,
  gameCount,
  activeModsCount,
  savesCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col justify-between bg-[#0E131E] border-r border-white/8">
      <div>
        <div className="flex h-16 items-center justify-between px-6 border-b border-white/8">
          <span className="font-display text-lg font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            Vektor Native
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-md p-2 text-slate-400 hover:bg-white/5 hover:text-slate-100 lg:hidden"
            aria-label="Fechar menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="p-3 space-y-1" aria-label="Navegação principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            const countText =
              item.id === 'library'
                ? String(gameCount)
                : item.id === 'mods'
                ? String(activeModsCount)
                : item.id === 'saves'
                ? String(savesCount)
                : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectSection(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-blue-600/15 text-blue-400'
                    : 'text-slate-400 hover:bg-white/5 hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-blue-400' : 'text-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {countText !== null && (
                  <span className="font-mono text-xs tabular-nums text-slate-500 shrink-0">
                    {countText}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-white/8 space-y-2">
        <div className="text-xs font-medium text-slate-400">Perfil de Hardware Ativo</div>
        <div className="text-xs text-slate-200 font-medium truncate" title={hardware.gpuName}>
          {hardware.gpuName}
        </div>
        <div className="flex items-center gap-1.5 text-xs text-slate-500 font-mono tabular-nums">
          <span>{hardware.cpuCores} Threads</span>
          <span aria-hidden="true">·</span>
          <span>{hardware.vramGb} GB VRAM</span>
          <span aria-hidden="true">·</span>
          <span>{hardware.displayRefreshHz} Hz</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64 max-w-[82vw] h-full">{navContent}</div>
        </div>
      )}
    </>
  );
}
