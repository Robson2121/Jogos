import { useMemo, useState } from 'react';
import {
  Binary,
  Layers,
  PackageCheck,
  Play,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { GameTitle, ModShaderItem, SaveRecord } from '../types/app';
import { resolveOriginalGameCover } from '../utils/coverArt';
import { GameCover } from './GameCover';
import { GamePlayerModal } from './GamePlayerModal';

interface LibraryConverterViewProps {
  games: GameTitle[];
  mods: ModShaderItem[];
  saves: SaveRecord[];
  onOpenConverter: () => void;
  onOpenInstaller: (game: GameTitle) => void;
  onSelectGameForGraphics: (gameId: string) => void;
  onSelectGameForMods: (gameId: string) => void;
  onSelectGameForDecompile: (gameId: string) => void;
  onUpdateGameCover: (gameId: string, coverImage: string) => void;
  onDeleteGame: (gameId: string) => void;
  onAttachGameRom?: (gameId: string, file: File) => void;
  onMarkGamePlayed?: (gameId: string) => void;
}

type ConsoleFilter = 'Todos' | 'Clássicos / Retro' | 'PlayStation' | 'Nintendo' | 'Xbox';

const RETRO_FILTER_SET = new Set([
  'Atari 2600 / 7800',
  'NES / Famicom',
  'Master System / Game Gear',
  'Mega Drive / Genesis',
  'Super Nintendo',
  'PC Engine',
  'Neo Geo',
  'Game Boy / GBA',
  'Nintendo DS',
  'PlayStation 1',
  'Sega Saturn',
  'Nintendo 64',
  'Dreamcast',
]);

const SUPPORTED_ARCHITECTURES = [
  {
    console: 'Atari / NES / Master System / PCE',
    cpuSource: 'MOS 6502 / 6507 / Z80 / HuC6280',
    pcTarget: 'x86_64 Recompilação Estática 1:1',
    graphicsTranslation: 'PPU / VDP → Vulkan Integer 4x',
    formats: '.NES, .A26, .A78, .SMS, .GG, .PCE',
  },
  {
    console: 'Super Nintendo / Mega Drive / Neo Geo',
    cpuSource: 'Ricoh 5A22 / Motorola 68000',
    pcTarget: 'x86_64 + Áudio FM/SPC700 48kHz',
    graphicsTranslation: 'Mode 7 / VDP → Vulkan + Shaders CRT',
    formats: '.SFC, .SMC, .MD, .GEN, .NEO',
  },
  {
    console: 'Game Boy / GBC / GBA / Nintendo DS',
    cpuSource: 'LR35902 / ARM7TDMI / Dual ARM9',
    pcTarget: 'x86_64 Dual-Screen Baixa Latência',
    graphicsTranslation: 'LCD / Dual 3D → Vulkan Scale 4x',
    formats: '.GB, .GBC, .GBA, .NDS, .DSI',
  },
  {
    console: 'PlayStation 1 / Sega Saturn / N64',
    cpuSource: 'MIPS R3000A / Dual SH-2 / VR4300',
    pcTarget: 'x86_64 + Correção PGXP',
    graphicsTranslation: 'GPU/VDP2/RDP → Vulkan 1.3',
    formats: '.CUE, .BIN, .CHD, .Z64, .N64',
  },
  {
    console: 'Dreamcast / PlayStation 2 / PSP',
    cpuSource: 'Hitachi SH-4 / MIPS R5900 / Allegrex',
    pcTarget: 'x86_64 AVX2 Estático',
    graphicsTranslation: 'PowerVR2 / GS → Vulkan 1.3',
    formats: '.GDI, .CDI, .ISO, .CSO, .CHD',
  },
  {
    console: 'GameCube / Wii / Nintendo Switch',
    cpuSource: 'PowerPC Broadway / ARM64 Cortex-A57',
    pcTarget: 'x86_64 / ARM64 Nativo',
    graphicsTranslation: 'GX / NVN → Vulkan 1.3',
    formats: '.RVZ, .GCM, .WBFS, .NSP, .XCI',
  },
  {
    console: 'PlayStation 3 / Xbox 360',
    cpuSource: 'Cell BE (PPU/SPU) / PowerPC Xenon',
    pcTarget: 'x86_64 Multi-Thread Nativo',
    graphicsTranslation: 'RSX / Xenos → DirectX 12 / Vulkan',
    formats: '.PKG, .XEX, .ISO, .GOD',
  },
];

export function LibraryConverterView({
  games,
  mods,
  saves,
  onOpenConverter,
  onOpenInstaller,
  onSelectGameForGraphics,
  onSelectGameForMods,
  onSelectGameForDecompile,
  onUpdateGameCover,
  onDeleteGame,
  onAttachGameRom,
  onMarkGamePlayed,
}: LibraryConverterViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [consoleFilter, setConsoleFilter] = useState<ConsoleFilter>('Todos');
  const [playingGame, setPlayingGame] = useState<GameTitle | null>(null);
  const [refreshingCoverId, setRefreshingCoverId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleRefreshCover = async (game: GameTitle) => {
    setRefreshingCoverId(game.id);
    try {
      const found = await resolveOriginalGameCover(game.title, game.console);
      if (found) {
        onUpdateGameCover(game.id, found);
      }
    } finally {
      setRefreshingCoverId(null);
    }
  };

  const filteredGames = useMemo(() => {
    return games.filter((game) => {
      const matchesQuery =
        game.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        game.console.toLowerCase().includes(searchQuery.toLowerCase());
      if (!matchesQuery) return false;

      if (consoleFilter === 'Todos') return true;
      if (consoleFilter === 'Clássicos / Retro') {
        return RETRO_FILTER_SET.has(game.console);
      }
      if (consoleFilter === 'PlayStation') {
        return game.console.includes('PlayStation') || game.console.includes('PSP');
      }
      if (consoleFilter === 'Nintendo') {
        return (
          game.console.includes('Nintendo') ||
          game.console.includes('GameCube') ||
          game.console.includes('NES') ||
          game.console.includes('Game Boy')
        );
      }
      if (consoleFilter === 'Xbox') {
        return game.console.includes('Xbox');
      }
      return true;
    });
  }, [games, searchQuery, consoleFilter]);

  const totalSizeGb = useMemo(
    () => games.reduce((acc, g) => acc + g.sizeGb, 0).toFixed(2),
    [games]
  );

  const activeModsCount = useMemo(
    () => mods.filter((m) => m.enabled).length,
    [mods]
  );

  return (
    <div className="space-y-8">
      {/* Compact 4-column overview strip with hairline dividers */}
      <section className="grid grid-cols-2 lg:grid-cols-4 rounded-xl border border-white/8 bg-[#121824] divide-y lg:divide-y-0 lg:divide-x divide-white/8">
        <div className="p-5">
          <div className="text-xs text-slate-400">Títulos Convertidos</div>
          <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-slate-100">
            {games.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Binários nativos prontos no PC</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-400">Volume Total</div>
          <div className="mt-1 font-display text-2xl font-semibold font-mono tabular-nums text-slate-100">
            {totalSizeGb} GB
          </div>
          <div className="mt-1 text-xs text-slate-500">Compressão de assets nativa</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-400">Mods e Shaders Ativos</div>
          <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-slate-100">
            {activeModsCount}
          </div>
          <div className="mt-1 text-xs text-slate-500">Aplicados na ordem de carga</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-slate-400">Saves Locais em Cofre</div>
          <div className="mt-1 font-display text-2xl font-semibold tabular-nums text-slate-100">
            {saves.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Armazenados em IndexedDB</div>
        </div>
      </section>

      {/* Filter Toolbar */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 rounded-lg bg-[#121824] p-1 border border-white/8 overflow-x-auto">
          {(['Todos', 'Clássicos / Retro', 'PlayStation', 'Nintendo', 'Xbox'] as ConsoleFilter[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setConsoleFilter(tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                consoleFilter === tab
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar título ou console..."
            aria-label="Buscar título ou console"
            className="w-full rounded-lg border border-white/10 bg-[#121824] pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
        </div>
      </section>

      {/* Converted Library Grid */}
      {filteredGames.length === 0 ? (
        <div className="rounded-xl border border-white/8 bg-[#121824] p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-200">
            Nenhum jogo encontrado para os filtros aplicados.
          </p>
          <p className="text-xs text-slate-400">
            Limpe a busca ou importe uma nova ROM/ISO de console para gerar um executável nativo no PC.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenConverter}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
            >
              Converter Novo Jogo
            </button>
          </div>
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredGames.map((game) => {
            const gameModsCount = mods.filter(
              (m) => m.enabled && (m.gameId === game.id || m.gameId === 'all')
            ).length;

            return (
              <article
                key={game.id}
                className="flex flex-col rounded-xl border border-white/8 bg-[#121824] overflow-hidden"
              >
                <div className="aspect-4/3 w-full overflow-hidden bg-[#0B0F17] relative group">
                  <GameCover
                    src={game.coverImage}
                    alt={`Arte de capa de ${game.title}`}
                    title={game.title}
                    consoleName={game.console}
                    className="h-full w-full"
                  />
                  <button
                    type="button"
                    onClick={() => handleRefreshCover(game)}
                    disabled={refreshingCoverId === game.id}
                    title="Buscar capa original do jogo"
                    className="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0B0F17]/85 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:border-blue-400/50 hover:text-white transition-opacity backdrop-blur-xs"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${refreshingCoverId === game.id ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>{refreshingCoverId === game.id ? 'Buscando...' : 'Capa Original'}</span>
                  </button>
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#121824] via-[#121824]/60 to-transparent" />
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <h2 className="font-display text-lg font-semibold text-slate-100 truncate">
                        {game.title}
                      </h2>
                      <span className="font-mono text-xs tabular-nums text-emerald-400 shrink-0">
                        {game.graphicsConfig.targetFps} FPS · {game.graphicsConfig.resolutionScale}x
                      </span>
                    </div>

                    {/* Clean unboxed metadata with typographic separators */}
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                      <span>{game.console}</span>
                      <span aria-hidden="true">·</span>
                      <span>{game.nativeTarget}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{game.sizeGb} GB</span>
                    </div>

                    <div className="flex items-center justify-between pt-1 text-xs text-slate-500">
                      <span className="font-mono truncate">{game.executableName}</span>
                      <span className="shrink-0">{gameModsCount} mods/shaders</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/8">
                    <button
                      type="button"
                      onClick={() => setPlayingGame(game)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Executar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectGameForGraphics(game.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0E131E] px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      <span>Gráficos</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectGameForMods(game.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0E131E] px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Layers className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      <span>Mods</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectGameForDecompile(game.id)}
                      title="Decompilar binário para código C++20 e gerar porte nativo PC"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0E131E] px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Binary className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      <span>Porte C++</span>
                    </button>

                    <div className="ml-auto flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenInstaller(game)}
                        title="Gerar instalador nativo para Windows ou Linux"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-600/15 px-3 py-2 text-xs font-medium text-blue-300 hover:bg-blue-600/25 transition-colors whitespace-nowrap shrink-0"
                      >
                        <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Instalador PC</span>
                      </button>

                      {confirmDeleteId === game.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              if (playingGame?.id === game.id) {
                                setPlayingGame(null);
                              }
                              onDeleteGame(game.id);
                            }}
                            className="rounded-lg bg-rose-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-rose-500 transition-colors whitespace-nowrap"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-white/10 bg-[#0E131E] px-2 py-2 text-xs text-slate-300 hover:bg-white/5 transition-colors"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(game.id)}
                          title="Apagar jogo da lista"
                          aria-label={`Apagar ${game.title}`}
                          className="rounded-lg border border-white/10 bg-[#0E131E] p-2 text-slate-400 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-400 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Supported Consoles & Translation Matrix Table */}
      <section className="rounded-xl border border-white/8 bg-[#121824] overflow-hidden">
        <div className="px-6 py-4 border-b border-white/8 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Matriz de Arquiteturas Suportadas
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Camadas de recompilação estática e tradução gráfica para execução nativa no PC.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/8 text-slate-400">
                <th className="py-3 px-6 font-medium">Console</th>
                <th className="py-3 px-4 font-medium">Arquitetura Original</th>
                <th className="py-3 px-4 font-medium">Alvo Nativo PC</th>
                <th className="py-3 px-4 font-medium">Pipeline Gráfico</th>
                <th className="py-3 px-6 font-medium text-right">Formatos Aceitos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {SUPPORTED_ARCHITECTURES.map((row) => (
                <tr key={row.console} className="hover:bg-white/[0.02]">
                  <td className="py-3 px-6 font-medium text-slate-200 whitespace-nowrap">
                    {row.console}
                  </td>
                  <td className="py-3 px-4 text-slate-400 font-mono">{row.cpuSource}</td>
                  <td className="py-3 px-4 text-slate-300">{row.pcTarget}</td>
                  <td className="py-3 px-4 text-slate-400">{row.graphicsTranslation}</td>
                  <td className="py-3 px-6 text-right font-mono text-slate-400 whitespace-nowrap">
                    {row.formats}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* In-App Direct Game Execution Player */}
      <GamePlayerModal
        game={playingGame}
        onClose={() => setPlayingGame(null)}
        onOpenInstaller={onOpenInstaller}
        onAttachRomFile={onAttachGameRom}
        onMarkPlayed={onMarkGamePlayed}
      />
    </div>
  );
}
