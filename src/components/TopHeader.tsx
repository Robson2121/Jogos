import { Menu, Plus } from 'lucide-react';
import { NavSection } from '../types/app';

interface TopHeaderProps {
  activeSection: NavSection;
  selectedGameTitle?: string;
  onOpenConverter: () => void;
  onOpenMobileMenu: () => void;
}

const SECTION_LABELS: Record<NavSection, string> = {
  library: 'Biblioteca e Conversor Nativo',
  decompile: 'Decompilação para Porte Nativo PC',
  graphics: 'Otimização Automática de Gráficos',
  mods: 'Biblioteca Centralizada de Mods e Shaders',
  saves: 'Armazenamento Local e Sincronização de Saves',
  controllers: 'Controles, Periféricos e Baixa Latência',
};

export function TopHeader({
  activeSection,
  selectedGameTitle,
  onOpenConverter,
  onOpenMobileMenu,
}: TopHeaderProps) {
  return (
    <header className="h-16 shrink-0 flex items-center justify-between gap-8 px-4 sm:px-8 border-b border-white/8 bg-[#0B0F17]/95 backdrop-blur-sm sticky top-0 z-30">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="rounded-md p-2 text-slate-400 hover:bg-white/5 hover:text-slate-100 lg:hidden"
          aria-label="Abrir navegação"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-slate-400 whitespace-nowrap shrink-0 hidden sm:inline">
            Vektor Native
          </span>
          <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="font-display font-semibold text-slate-100 truncate">
            {SECTION_LABELS[activeSection]}
          </h1>
          {selectedGameTitle && (activeSection === 'graphics' || activeSection === 'mods') && (
            <>
              <span className="text-slate-600 hidden md:inline" aria-hidden="true">
                /
              </span>
              <span className="text-slate-400 truncate max-w-[200px] hidden md:inline">
                {selectedGameTitle}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="shrink-0">
        <button
          type="button"
          onClick={onOpenConverter}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Converter Jogo</span>
        </button>
      </div>
    </header>
  );
}
