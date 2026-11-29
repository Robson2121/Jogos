import { useEffect, useMemo, useState } from 'react';
import { ControllersLatencyView } from './components/ControllersLatencyView';
import { ConverterModal } from './components/ConverterModal';
import { DecompilerPortView } from './components/DecompilerPortView';
import { GraphicsOptimizerView } from './components/GraphicsOptimizerView';
import { InstallerModal } from './components/InstallerModal';
import { LibraryConverterView } from './components/LibraryConverterView';
import { ModsShadersView } from './components/ModsShadersView';
import { SavesSyncView } from './components/SavesSyncView';
import { Sidebar } from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import {
  DEFAULT_SHADER_UNIFORMS,
  INITIAL_CONTROLLER_PROFILES,
  INITIAL_GAMES,
  INITIAL_MODS,
  INITIAL_SAVES,
} from './data/initialData';
import {
  ControllerProfile,
  GameTitle,
  GraphicsConfig,
  HardwareProfile,
  ModShaderItem,
  NavSection,
  SaveRecord,
  ShaderUniforms,
} from './types/app';
import { detectBrowserHardware } from './utils/hardwareDetect';
import { resolveOriginalGameCover } from './utils/coverArt';
import { deleteStoredRomFile } from './utils/indexedDbRoms';
import {
  deleteLocalSave,
  getAllLocalSaves,
  putLocalSave,
  putManyLocalSaves,
} from './utils/indexedDbSaves';

const INITIAL_SHOWCASE_IDS = new Set(INITIAL_GAMES.map((g) => g.id));

const LS_GAMES_KEY = 'vektor_native_games_v1';
const LS_MODS_KEY = 'vektor_native_mods_v1';
const LS_UNIFORMS_KEY = 'vektor_native_uniforms_v1';
const LS_CONTROLLERS_KEY = 'vektor_native_controllers_v1';

function normalizeStoredGames(list: GameTitle[]): GameTitle[] {
  return list.map((g) => {
    if (INITIAL_SHOWCASE_IDS.has(g.id)) return g;
    const hint = `${g.sourceFileName || ''} ${g.title || ''}`.toLowerCase();
    const isClearlyWiiOrGc =
      /(?:^|[^a-z0-9])(wii|gamecube|nkit|wbfs|rvz|wia|gcz)(?:[^a-z0-9]|$)/i.test(hint) ||
      /(?:bros|mario|zelda|metroid|kart|smash|party|sports|galaxy|donkey|kirby)wii/i.test(hint);
    if (isClearlyWiiOrGc && g.console !== 'GameCube / Wii') {
      return {
        ...g,
        console: 'GameCube / Wii',
        originalFormat: g.sourceFileName?.toLowerCase().endsWith('.wbfs')
          ? 'Wii WBFS · PowerPC Broadway'
          : g.sourceFileName?.toLowerCase().endsWith('.rvz')
          ? 'Dolphin RVZ · PowerPC Broadway'
          : 'Wii Disc ISO · PowerPC Broadway',
        nativeTarget: g.nativeTarget
          .replace(/PCSX2|DuckStation|RPCS3|RetroArch|mGBA|melonDS|Vektor Reverse C\+\+20 Engine.*/i, 'Dolphin Engine')
          .includes('Dolphin')
          ? g.nativeTarget.replace(/PCSX2|DuckStation|RPCS3|RetroArch|mGBA|melonDS/i, 'Dolphin Engine')
          : `${g.nativeTarget.split(' · ')[0]} · Dolphin Engine`,
      };
    }

    const srcName = (g.sourceFileName || '').toLowerCase();
    const isClearlyPs1 =
      srcName.endsWith('.ecm') ||
      /(?:^|[^a-z0-9])(ps1|psx|psone|playstation[\s._-]*1)(?:[^a-z0-9]|$)/i.test(hint) ||
      (/\.(bin|img|mdf)$/i.test(srcName) && g.console === 'PlayStation 2' && g.sizeGb > 0 && g.sizeGb < 0.86);
    if (isClearlyPs1 && g.console !== 'PlayStation 1') {
      return {
        ...g,
        console: 'PlayStation 1',
        originalFormat: srcName.endsWith('.ecm')
          ? 'PS1 Disc Image (.ecm) · MIPS R3000A'
          : 'PS1 Disc Image · MIPS R3000A',
        nativeTarget: g.nativeTarget
          .replace(/PCSX2|Dolphin Engine|RPCS3|RetroArch|mGBA|melonDS|Vektor Reverse C\+\+20 Engine.*/i, 'DuckStation Engine')
          .includes('DuckStation')
          ? g.nativeTarget.replace(/PCSX2|Dolphin Engine|RPCS3|RetroArch|mGBA|melonDS/i, 'DuckStation Engine')
          : `${g.nativeTarget.split(' · ')[0]} · DuckStation Engine`,
      };
    }
    return g;
  });
}

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('library');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [converterOpen, setConverterOpen] = useState(false);
  const [installerGame, setInstallerGame] = useState<GameTitle | null>(null);

  const detectedHardware = useMemo<HardwareProfile>(
    () => detectBrowserHardware(),
    []
  );
  const [activeHardware, setActiveHardware] = useState<HardwareProfile>(
    detectedHardware
  );

  const [games, setGames] = useState<GameTitle[]>(() =>
    normalizeStoredGames(readStored(LS_GAMES_KEY, INITIAL_GAMES))
  );
  const [selectedGraphicsGameId, setSelectedGraphicsGameId] = useState<string>(
    () => games[0]?.id || ''
  );
  const [decompileGameId, setDecompileGameId] = useState<string | null>(null);

  const [mods, setMods] = useState<ModShaderItem[]>(() =>
    readStored(LS_MODS_KEY, INITIAL_MODS)
  );
  const [modsFilterGameId, setModsFilterGameId] = useState<string>('all');

  const [uniforms, setUniforms] = useState<ShaderUniforms>(() =>
    readStored(LS_UNIFORMS_KEY, DEFAULT_SHADER_UNIFORMS)
  );

  const [saves, setSaves] = useState<SaveRecord[]>([]);

  const [controllerProfiles, setControllerProfiles] = useState<ControllerProfile[]>(
    () => readStored(LS_CONTROLLERS_KEY, INITIAL_CONTROLLER_PROFILES)
  );
  const [activeControllerId, setActiveControllerId] = useState<string>(
    () => controllerProfiles[0]?.id || ''
  );

  // Sync local settings to localStorage
  useEffect(() => {
    try {
      const serializable = games.map(({ sourceFile: _ignored, ...rest }) => rest);
      localStorage.setItem(LS_GAMES_KEY, JSON.stringify(serializable));
    } catch {
      // Ignore storage quota errors
    }
  }, [games]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_MODS_KEY, JSON.stringify(mods));
    } catch {
      // Ignore
    }
  }, [mods]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_UNIFORMS_KEY, JSON.stringify(uniforms));
    } catch {
      // Ignore
    }
  }, [uniforms]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_CONTROLLERS_KEY, JSON.stringify(controllerProfiles));
    } catch {
      // Ignore
    }
  }, [controllerProfiles]);

  // Load or seed IndexedDB local save vault on mount
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const existing = await getAllLocalSaves();
        if (existing.length === 0) {
          await putManyLocalSaves(INITIAL_SAVES);
          if (active) setSaves(INITIAL_SAVES);
        } else if (active) {
          setSaves(existing);
        }
      } catch {
        if (active) setSaves(INITIAL_SAVES);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const enabledShaders = useMemo(() => {
    const isOn = (key: ModShaderItem['shaderKey']) =>
      mods.some((m) => m.shaderKey === key && m.enabled);
    return {
      cas: isOn('cas'),
      filmic: isOn('filmic'),
      bloom: isOn('bloom'),
      crt: isOn('crt'),
    };
  }, [mods]);

  const handleCompleteConversion = (newGame: GameTitle) => {
    setGames((prev) => [newGame, ...prev]);
    setSelectedGraphicsGameId(newGame.id);
  };

  // Auto-resolve original covers for user-converted games still using fallback art
  useEffect(() => {
    let active = true;
    const candidates = games.filter(
      (g) =>
        !INITIAL_SHOWCASE_IDS.has(g.id) &&
        (!g.coverImage || g.coverImage.startsWith('/src/assets/images/'))
    );
    if (candidates.length === 0) return;

    (async () => {
      for (const g of candidates) {
        if (!active) break;
        const realCover = await resolveOriginalGameCover(g.title, g.console);
        if (realCover && active) {
          setGames((prev) =>
            prev.map((item) =>
              item.id === g.id ? { ...item, coverImage: realCover } : item
            )
          );
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const handleUpdateGraphics = (gameId: string, config: GraphicsConfig) => {
    setGames((prev) =>
      prev.map((g) =>
        g.id === gameId
          ? { ...g, graphicsConfig: config, buildStatus: 'Otimizado' }
          : g
      )
    );
  };

  const handleUpdateGameCover = (gameId: string, coverImage: string) => {
    setGames((prev) =>
      prev.map((g) => (g.id === gameId ? { ...g, coverImage } : g))
    );
  };

  const handleDeleteGame = (gameId: string) => {
    setGames((prev) => {
      const next = prev.filter((g) => g.id !== gameId);
      if (selectedGraphicsGameId === gameId) {
        setSelectedGraphicsGameId(next[0]?.id || '');
      }
      return next;
    });
    setInstallerGame((curr) => (curr?.id === gameId ? null : curr));
    if (modsFilterGameId === gameId) {
      setModsFilterGameId('all');
    }
    if (decompileGameId === gameId) {
      setDecompileGameId(null);
    }
    void deleteStoredRomFile(gameId);
  };

  const handleAttachGameRom = (gameId: string, file: File) => {
    setGames((prev) =>
      prev.map((g) =>
        g.id === gameId
          ? { ...g, sourceFile: file, sourceFileName: file.name }
          : g
      )
    );
  };

  const handleMarkGamePlayed = (gameId: string) => {
    setGames((prev) =>
      prev.map((g) =>
        g.id === gameId ? { ...g, lastPlayed: 'Executado agora' } : g
      )
    );
  };

  const handleToggleMod = (id: string) => {
    setMods((prev) =>
      prev.map((m) => (m.id === id ? { ...m, enabled: !m.enabled } : m))
    );
  };

  const handleMoveModPriority = (id: string, direction: 'up' | 'down') => {
    setMods((prev) => {
      const sorted = [...prev].sort((a, b) => a.priority - b.priority);
      const idx = sorted.findIndex((m) => m.id === id);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= sorted.length) return prev;

      const currentPriority = sorted[idx].priority;
      sorted[idx] = { ...sorted[idx], priority: sorted[targetIdx].priority };
      sorted[targetIdx] = { ...sorted[targetIdx], priority: currentPriority };
      return sorted;
    });
  };

  const handleDeleteMod = (id: string) => {
    setMods((prev) => prev.filter((m) => m.id !== id));
  };

  const handleAddMod = (mod: ModShaderItem) => {
    setMods((prev) => [...prev, mod]);
  };

  const handleResolveConflictGroup = (conflictGroup: string) => {
    setMods((prev) => {
      const matching = prev
        .filter((m) => m.enabled && m.conflictGroup === conflictGroup)
        .sort((a, b) => a.priority - b.priority);
      const keepId = matching[0]?.id;
      return prev.map((m) =>
        m.conflictGroup === conflictGroup && m.id !== keepId
          ? { ...m, enabled: false }
          : m
      );
    });
  };

  const handleSaveRecord = async (record: SaveRecord) => {
    await putLocalSave(record);
    const all = await getAllLocalSaves();
    setSaves(all);
  };

  const handleSaveMany = async (records: SaveRecord[]) => {
    await putManyLocalSaves(records);
    const all = await getAllLocalSaves();
    setSaves(all);
  };

  const handleDeleteSave = async (id: string) => {
    await deleteLocalSave(id);
    const all = await getAllLocalSaves();
    setSaves(all);
  };

  const handleUpdateControllerProfile = (updated: ControllerProfile) => {
    setControllerProfiles((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p))
    );
  };

  const selectedGameTitleForHeader = useMemo(() => {
    if (activeSection === 'graphics') {
      return games.find((g) => g.id === selectedGraphicsGameId)?.title;
    }
    if (activeSection === 'mods' && modsFilterGameId !== 'all') {
      return games.find((g) => g.id === modsFilterGameId)?.title;
    }
    return undefined;
  }, [activeSection, games, selectedGraphicsGameId, modsFilterGameId]);

  return (
    <div className="min-h-screen flex bg-[#0B0F17] text-slate-100">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        hardware={activeHardware}
        gameCount={games.length}
        activeModsCount={mods.filter((m) => m.enabled).length}
        savesCount={saves.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopHeader
          activeSection={activeSection}
          selectedGameTitle={selectedGameTitleForHeader}
          onOpenConverter={() => setConverterOpen(true)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="flex-1 px-4 sm:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {activeSection === 'library' && (
            <LibraryConverterView
              games={games}
              mods={mods}
              saves={saves}
              onOpenConverter={() => setConverterOpen(true)}
              onOpenInstaller={(game) => setInstallerGame(game)}
              onSelectGameForGraphics={(gameId) => {
                setSelectedGraphicsGameId(gameId);
                setActiveSection('graphics');
              }}
              onSelectGameForMods={(gameId) => {
                setModsFilterGameId(gameId);
                setActiveSection('mods');
              }}
              onSelectGameForDecompile={(gameId) => {
                setDecompileGameId(gameId);
                setActiveSection('decompile');
              }}
              onUpdateGameCover={handleUpdateGameCover}
              onDeleteGame={handleDeleteGame}
              onAttachGameRom={handleAttachGameRom}
              onMarkGamePlayed={handleMarkGamePlayed}
            />
          )}

          {activeSection === 'decompile' && (
            <DecompilerPortView
              games={games}
              preselectedGameId={decompileGameId}
              hardware={activeHardware}
              uniforms={uniforms}
              controllerProfile={
                controllerProfiles.find((p) => p.id === activeControllerId) ||
                controllerProfiles[0]
              }
              onRegisterDecompiledGame={(newPortGame) => {
                setGames((prev) => [newPortGame, ...prev]);
                setSelectedGraphicsGameId(newPortGame.id);
              }}
              onOpenInstaller={(game) => setInstallerGame(game)}
            />
          )}

          {activeSection === 'graphics' && (
            <GraphicsOptimizerView
              games={games}
              selectedGameId={selectedGraphicsGameId}
              onSelectGameId={setSelectedGraphicsGameId}
              detectedHardware={detectedHardware}
              activeHardware={activeHardware}
              onSelectHardware={setActiveHardware}
              onUpdateGraphics={handleUpdateGraphics}
              uniforms={uniforms}
              enabledShaders={enabledShaders}
            />
          )}

          {activeSection === 'mods' && (
            <ModsShadersView
              games={games}
              mods={mods}
              filterGameId={modsFilterGameId}
              onChangeFilterGameId={setModsFilterGameId}
              onToggleMod={handleToggleMod}
              onMovePriority={handleMoveModPriority}
              onDeleteMod={handleDeleteMod}
              onAddMod={handleAddMod}
              onResolveConflictGroup={handleResolveConflictGroup}
              uniforms={uniforms}
              onUpdateUniforms={setUniforms}
            />
          )}

          {activeSection === 'saves' && (
            <SavesSyncView
              games={games}
              saves={saves}
              onSaveRecord={handleSaveRecord}
              onSaveMany={handleSaveMany}
              onDeleteSave={handleDeleteSave}
            />
          )}

          {activeSection === 'controllers' && (
            <ControllersLatencyView
              games={games}
              profiles={controllerProfiles}
              activeProfileId={activeControllerId}
              onSelectProfile={setActiveControllerId}
              onUpdateProfile={handleUpdateControllerProfile}
            />
          )}
        </main>
      </div>

      <ConverterModal
        isOpen={converterOpen}
        onClose={() => setConverterOpen(false)}
        hardware={activeHardware}
        mods={mods}
        uniforms={uniforms}
        saves={saves}
        controllerProfile={
          controllerProfiles.find((p) => p.id === activeControllerId) ||
          controllerProfiles[0]
        }
        onCompleteConversion={handleCompleteConversion}
        onOpenInstaller={(game) => setInstallerGame(game)}
      />

      <InstallerModal
        game={installerGame}
        onClose={() => setInstallerGame(null)}
        mods={mods}
        uniforms={uniforms}
        saves={saves}
        controllerProfile={
          controllerProfiles.find((p) => p.id === activeControllerId) ||
          controllerProfiles[0]
        }
      />
    </div>
  );
}
