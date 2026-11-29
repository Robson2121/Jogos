import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Binary,
  CheckCircle2,
  Code2,
  Cpu,
  Download,
  FileCode2,
  HardDrive,
  Layers,
  Play,
  Plus,
  Terminal,
  Upload,
} from 'lucide-react';
import {
  ConsolePlatform,
  ControllerProfile,
  GameTitle,
  HardwareProfile,
  ShaderUniforms,
} from '../types/app';
import { resolveOriginalGameCover } from '../utils/coverArt';
import {
  analyzeAndDecompileToPcPort,
  buildDecompiledPcPortArchive,
  DecompilationAnalysis,
  DecompileConfig,
  DecompileMode,
  PortAspectRatio,
  PortGraphicsBackend,
} from '../utils/decompilerEngine';
import { computeAutoOptimizedConfig, inspectRomFile } from '../utils/hardwareDetect';
import { getStoredRomFile, putStoredRomFile } from '../utils/indexedDbRoms';
import { formatBytes } from '../utils/indexedDbSaves';
import { sanitizeWindowsFileName, slugify } from '../utils/installerBuilder';

interface DecompilerPortViewProps {
  games: GameTitle[];
  preselectedGameId?: string | null;
  hardware: HardwareProfile;
  uniforms: ShaderUniforms;
  controllerProfile: ControllerProfile;
  onRegisterDecompiledGame: (game: GameTitle) => void;
  onOpenInstaller: (game: GameTitle) => void;
}

type InspectorTab = 'cpp' | 'disasm' | 'hal' | 'cmake';

const CONSOLE_CHOICES: ConsolePlatform[] = [
  'Nintendo 64',
  'PlayStation 1',
  'PlayStation 2',
  'Super Nintendo',
  'NES / Famicom',
  'Game Boy / GBA',
  'Nintendo DS',
  'Mega Drive / Genesis',
  'Dreamcast',
  'Sega Saturn',
  'GameCube / Wii',
  'PSP / Vita',
  'PlayStation 3',
  'Xbox 360',
  'Nintendo Switch',
];

export function DecompilerPortView({
  games,
  preselectedGameId,
  hardware,
  uniforms,
  controllerProfile,
  onRegisterDecompiledGame,
  onOpenInstaller,
}: DecompilerPortViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sourceMode, setSourceMode] = useState<'library' | 'upload'>('library');
  const [selectedGameId, setSelectedGameId] = useState<string>(
    () => preselectedGameId || games[0]?.id || ''
  );
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [customTitle, setCustomTitle] = useState('');
  const [customConsole, setCustomConsole] = useState<ConsolePlatform>('Nintendo 64');

  const [config, setConfig] = useState<DecompileConfig>({
    mode: 'static_recomp',
    backend: 'dx12_win32',
    targetFps: 120,
    aspectRatio: '16:9',
    unlockFramerate: true,
    widescreenFix: true,
    highResTextures: true,
    nativeMouseKeyboard: true,
    extractAssets: true,
    generateSymbolMap: true,
  });

  const [isDecompiling, setIsDecompiling] = useState(false);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [analysis, setAnalysis] = useState<DecompilationAnalysis | null>(null);
  const [activeTab, setActiveTab] = useState<InspectorTab>('cpp');
  const [selectedFuncIdx, setSelectedFuncIdx] = useState(0);
  const [cppFilePreview, setCppFilePreview] = useState<'func' | 'main' | 'recomp' | 'hal'>('func');
  const [registeredMessage, setRegisteredMessage] = useState<string | null>(null);

  useEffect(() => {
    if (preselectedGameId) {
      setSelectedGameId(preselectedGameId);
      setSourceMode('library');
    }
  }, [preselectedGameId]);

  const selectedLibraryGame = useMemo(
    () => games.find((g) => g.id === selectedGameId) || games[0] || null,
    [games, selectedGameId]
  );

  const handleFileUpload = async (file: File | null) => {
    if (!file) return;
    setUploadedFile(file);
    setSourceMode('upload');
    setRegisteredMessage(null);
    const inspected = await inspectRomFile(file);
    setCustomTitle(inspected.suggestedTitle);
    setCustomConsole(inspected.detectedConsole);
  };

  const runDecompilation = async () => {
    setIsDecompiling(true);
    setRegisteredMessage(null);
    try {
      let targetTitle = customTitle.trim();
      let targetConsole = customConsole;
      let targetFile: File | null = uploadedFile;

      if (sourceMode === 'library' && selectedLibraryGame) {
        targetTitle = selectedLibraryGame.title;
        targetConsole = selectedLibraryGame.console;
        targetFile =
          selectedLibraryGame.sourceFile ||
          (await getStoredRomFile(selectedLibraryGame.id));
      } else if (!targetTitle) {
        targetTitle = `Porte ${targetConsole}`;
      }

      const result = await analyzeAndDecompileToPcPort(
        targetTitle,
        targetConsole,
        targetFile,
        config,
        uniforms
      );
      setAnalysis(result);
      setSelectedFuncIdx(0);
      setCppFilePreview('func');
    } finally {
      setIsDecompiling(false);
    }
  };

  const handleDownloadCppPortZip = async () => {
    if (!analysis) return;
    setIsExportingZip(true);
    try {
      const archive = await buildDecompiledPcPortArchive(
        analysis,
        config,
        uniforms,
        controllerProfile
      );
      const url = URL.createObjectURL(archive.zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = archive.zipFileName;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleAddPortToLibrary = async (openInstallerAfter: boolean) => {
    if (!analysis) return;
    const optimized = computeAutoOptimizedConfig(analysis.console, hardware);
    optimized.targetFps = config.targetFps;
    const slug = slugify(analysis.title);
    const backendLabel =
      config.backend === 'dx12_win32'
        ? 'DirectX 12'
        : config.backend === 'vulkan_sdl2'
        ? 'Vulkan 1.3'
        : 'OpenGL 4.6';

    const existingCover =
      sourceMode === 'library' && selectedLibraryGame
        ? selectedLibraryGame.coverImage
        : await resolveOriginalGameCover(analysis.title, analysis.console);

    const activeFile =
      sourceMode === 'upload'
        ? uploadedFile
        : selectedLibraryGame?.sourceFile ||
          (selectedLibraryGame ? await getStoredRomFile(selectedLibraryGame.id) : null);

    const newGame: GameTitle = {
      id: `port-${Date.now()}`,
      title: `${analysis.title} (Porte PC)`,
      console: analysis.console,
      originalFormat: `Decompilado C++20 · ${analysis.architectureLabel.split(' ')[0]}`,
      nativeTarget: `Windows x64 · ${backendLabel} (Sem Emulador)`,
      sizeGb: Number(Math.max(0.02, analysis.sourceSizeBytes / (1024 * 1024 * 1024)).toFixed(2)),
      buildStatus: 'Otimizado',
      coverImage:
        existingCover || '/src/assets/images/game_cover_chronos_1795598557012.jpg',
      detectedHash: analysis.sha256.slice(0, 24),
      executableName: `${slug}_native_x64.exe`,
      lastPlayed: 'Porte C++20 Recém-Gerado',
      graphicsConfig: optimized,
      sourceFileName: activeFile?.name || analysis.sourceFileName,
      sourceFile: activeFile ?? undefined,
      isDecompiledPort: true,
    };

    if (activeFile) {
      try {
        await putStoredRomFile(newGame.id, activeFile);
      } catch {
        // Ignore IDB cap
      }
    }

    onRegisterDecompiledGame(newGame);
    setRegisteredMessage(
      `Porte nativo "${newGame.title}" adicionado à lista de jogos convertidos!`
    );
    if (openInstallerAfter) {
      onOpenInstaller(newGame);
    }
  };

  const activeFunc = analysis?.functions[selectedFuncIdx] || analysis?.functions[0] || null;

  return (
    <div className="space-y-6">
      {/* Intro & Capabilities Banner */}
      <section className="rounded-xl border border-white/8 bg-[#121824] p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-400">
              <Binary className="h-4 w-4" aria-hidden="true" />
              <span>Recompilação Estática AOT & Decompilação Simbólica → C++20</span>
            </div>
            <h2 className="font-display text-xl font-semibold text-slate-100">
              Decompilador para Porte Nativo PC (x86_64)
            </h2>
            <p className="text-xs text-slate-400 max-w-3xl leading-relaxed">
              Analisa o binário da ROM/ISO, decodifica instruções da CPU original (MIPS, 65C816,
              ARM, PowerPC, SH-4) para código C++20 estruturado com camada HAL nativa (DirectX 12 /
              Vulkan / SDL2), Widescreen {config.aspectRatio} e {config.targetFps} FPS destravados —
              pronto para compilar um <span className="font-mono text-slate-200">.exe</span> nativo
              via CMake.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={runDecompilation}
              disabled={isDecompiling}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>
                {isDecompiling ? 'Decompilando Binário...' : 'Decompilar para Porte PC'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Source & Pipeline Configuration Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Source Selection */}
        <section className="lg:col-span-5 rounded-xl border border-white/8 bg-[#121824] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-white/8 pb-3">
            <h3 className="font-display text-sm font-semibold text-slate-100">
              1. Origem do Binário do Console
            </h3>
            <div className="flex rounded-lg bg-[#0B0F17] p-0.5 border border-white/8 text-[11px]">
              <button
                type="button"
                onClick={() => setSourceMode('library')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  sourceMode === 'library'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Da Biblioteca
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('upload')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  sourceMode === 'upload'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Arquivo ROM/ISO
              </button>
            </div>
          </div>

          {sourceMode === 'library' ? (
            <div className="space-y-3">
              <label
                htmlFor="decomp-game-select"
                className="block text-xs font-medium text-slate-300"
              >
                Selecione um jogo já listado
              </label>
              <select
                id="decomp-game-select"
                value={selectedLibraryGame?.id || ''}
                onChange={(e) => {
                  setSelectedGameId(e.target.value);
                  setRegisteredMessage(null);
                }}
                className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title} ({g.console})
                  </option>
                ))}
              </select>

              {selectedLibraryGame && (
                <div className="rounded-lg border border-white/8 bg-[#0B0F17] p-3.5 text-xs space-y-1">
                  <div className="font-medium text-slate-100">{selectedLibraryGame.title}</div>
                  <div className="text-slate-400">
                    {selectedLibraryGame.console} · {selectedLibraryGame.originalFormat}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">
                    Hash: {selectedLibraryGame.detectedHash}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files?.[0] || null)}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full rounded-lg border border-dashed border-white/20 bg-[#0B0F17] p-4 text-center hover:border-blue-500/60 transition-colors space-y-1.5"
              >
                <Upload className="mx-auto h-5 w-5 text-blue-400" aria-hidden="true" />
                <div className="text-xs font-medium text-slate-200">
                  {uploadedFile
                    ? `${uploadedFile.name} (${formatBytes(uploadedFile.size)})`
                    : 'Selecionar ROM / ELF / DOL / Z64 / SFC / ISO'}
                </div>
                <div className="text-[11px] text-slate-500">
                  O cabeçalho e os opcodes reais do arquivo serão decodificados para C++20
                </div>
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Nome do Porte PC
                  </label>
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Ex: Zelda Ocarina Native"
                    className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Arquitetura / Console
                  </label>
                  <select
                    value={customConsole}
                    onChange={(e) => setCustomConsole(e.target.value as ConsolePlatform)}
                    className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    {CONSOLE_CHOICES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Right: PC Port Architecture Options */}
        <section className="lg:col-span-7 rounded-xl border border-white/8 bg-[#121824] p-5 space-y-4">
          <h3 className="font-display text-sm font-semibold text-slate-100 border-b border-white/8 pb-3">
            2. Parâmetros de Decompilação e Porte Nativo PC
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Estratégia de Lifting
              </label>
              <select
                value={config.mode}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, mode: e.target.value as DecompileMode }))
                }
                className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="static_recomp">
                  Recompilação Estática → C++20 (N64Recomp / Snes2C)
                </option>
                <option value="symbolic_c20">
                  Decompilação Simbólica Estruturada (C Idiomático)
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Camada Gráfica HAL Nativa
              </label>
              <select
                value={config.backend}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    backend: e.target.value as PortGraphicsBackend,
                  }))
                }
                className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="dx12_win32">DirectX 12 + Win32 + XInput (Windows x64)</option>
                <option value="vulkan_sdl2">Vulkan 1.3 + SDL2 (Win / Linux / SteamOS)</option>
                <option value="opengl_imgui">OpenGL 4.6 + ImGui Debug Overlay</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Alvo de Taxa de Quadros (Delta-Time)
              </label>
              <select
                value={config.targetFps}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    targetFps: Number(e.target.value) as 60 | 120 | 144 | 240,
                  }))
                }
                className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value={60}>60 FPS (Interpolado)</option>
                <option value={120}>120 FPS (Alta Fluidez)</option>
                <option value={144}>144 FPS (Monitor Gamer)</option>
                <option value={240}>240 FPS (Competitivo)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Matriz de Proporção de Tela
              </label>
              <select
                value={config.aspectRatio}
                onChange={(e) =>
                  setConfig((prev) => ({
                    ...prev,
                    aspectRatio: e.target.value as PortAspectRatio,
                  }))
                }
                className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="16:9">16:9 Widescreen Nativo (Sem Esticar)</option>
                <option value="21:9">21:9 Ultrawide PC</option>
                <option value="4:3_native">4:3 Original Fiel</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-white/8 text-xs">
            {[
              {
                key: 'unlockFramerate' as const,
                label: 'Destravar FPS via Delta-Time no loop C++',
              },
              {
                key: 'widescreenFix' as const,
                label: 'Patch automático de matriz Frustum / Widescreen',
              },
              {
                key: 'highResTextures' as const,
                label: 'Hooks de Texturas HD + Shaders CAS/ACES',
              },
              {
                key: 'nativeMouseKeyboard' as const,
                label: 'Suporte nativo Mouse/Teclado + XInput Raw',
              },
              {
                key: 'extractAssets' as const,
                label: 'Separar segmentos .rodata / texturas / PCM',
              },
              {
                key: 'generateSymbolMap' as const,
                label: 'Exportar mapa de símbolos (functions.sym)',
              },
            ].map((item) => (
              <label key={item.key} className="flex items-center gap-2.5 cursor-pointer py-1">
                <input
                  type="checkbox"
                  checked={config[item.key]}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, [item.key]: e.target.checked }))
                  }
                  className="h-4 w-4 rounded accent-blue-600"
                />
                <span className="text-slate-300">{item.label}</span>
              </label>
            ))}
          </div>
        </section>
      </div>

      {/* Analysis Output */}
      {analysis && (
        <div className="space-y-6">
          {/* Metrics Strip */}
          <section className="grid grid-cols-2 lg:grid-cols-4 rounded-xl border border-white/8 bg-[#121824] divide-y lg:divide-y-0 lg:divide-x divide-white/8">
            <div className="p-4">
              <div className="text-[11px] text-slate-400">Arquitetura & Endianness</div>
              <div className="mt-1 text-xs font-semibold text-slate-100 truncate">
                {analysis.architectureLabel}
              </div>
              <div className="mt-0.5 text-[11px] font-mono text-blue-400">
                {analysis.endianness} · Entry {analysis.entryPoint}
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] text-slate-400">SDK & Cabeçalho</div>
              <div className="mt-1 text-xs font-semibold text-slate-100 truncate">
                {analysis.detectedSdk}
              </div>
              <div className="mt-0.5 text-[11px] font-mono text-slate-500 truncate">
                Magic: {analysis.headerMagic.slice(0, 23)}
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] text-slate-400">Funções Recompiladas</div>
              <div className="mt-1 font-display text-lg font-semibold tabular-nums text-emerald-400">
                {analysis.functionsCount} sub-rotinas
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {analysis.liftedLinesCount} linhas C++20 inspecionadas
              </div>
            </div>
            <div className="p-4">
              <div className="text-[11px] text-slate-400">Origem dos Bytes</div>
              <div className="mt-1 text-xs font-semibold text-slate-100 truncate">
                {analysis.analyzedFromRealFile ? 'Arquivo Binário Real' : 'Perfil Simbólico'}
              </div>
              <div className="mt-0.5 text-[11px] font-mono text-slate-500 truncate">
                SHA: {analysis.sha256.slice(0, 18)}...
              </div>
            </div>
          </section>

          {/* Actions Bar */}
          <section className="rounded-xl border border-emerald-500/25 bg-[#121824] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-100 truncate">
                  Porte Nativo C++20 de {analysis.title} pronto para compilação e biblioteca
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {registeredMessage ||
                    `Alvo: ${sanitizeWindowsFileName(analysis.title)}_native_x64.exe (CMakeLists.txt + build_pc_port.bat)`}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadCppPortZip}
                disabled={isExportingZip}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isExportingZip ? 'Empacotando C++...' : 'Baixar Projeto C++20 (.ZIP)'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleAddPortToLibrary(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/35 bg-blue-600/15 px-3.5 py-2 text-xs font-medium text-blue-300 hover:bg-blue-600/25 transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Salvar na Lista de Jogos</span>
              </button>

              <button
                type="button"
                onClick={() => handleAddPortToLibrary(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
              >
                <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Gerar Instalador PC</span>
              </button>
            </div>
          </section>

          {/* Code & Binary Inspector */}
          <section className="rounded-xl border border-white/8 bg-[#121824] overflow-hidden">
            <div className="flex items-center gap-1 border-b border-white/8 bg-[#0E131E] px-4 py-2 overflow-x-auto">
              {(
                [
                  { id: 'cpp', label: 'Código C++20 Gerado', icon: Code2 },
                  { id: 'disasm', label: 'Disassembly → C++ (Opcodes)', icon: Cpu },
                  { id: 'hal', label: 'Segmentos & HAL Nativo PC', icon: Layers },
                  { id: 'cmake', label: 'CMakeLists.txt & Build', icon: Terminal },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      activeTab === tab.id
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-5">
              {activeTab === 'cpp' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'func', label: 'Função Selecionada' },
                          { id: 'main', label: 'src/main.cpp' },
                          { id: 'recomp', label: 'src/cpu_recomp.cpp' },
                          { id: 'hal', label: 'src/hal_graphics.cpp' },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setCppFilePreview(f.id)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-mono transition-colors ${
                            cppFilePreview === f.id
                              ? 'bg-white/10 text-blue-300 border border-blue-500/30'
                              : 'bg-[#0B0F17] text-slate-400 border border-white/8 hover:text-slate-200'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {cppFilePreview === 'func' && (
                      <div className="flex flex-wrap gap-1.5">
                        {analysis.functions.map((fn, idx) => (
                          <button
                            key={fn.name}
                            type="button"
                            onClick={() => setSelectedFuncIdx(idx)}
                            className={`rounded-md px-2.5 py-1 text-[11px] font-mono ${
                              selectedFuncIdx === idx
                                ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40'
                                : 'bg-[#0B0F17] text-slate-400 border border-white/8'
                            }`}
                          >
                            {fn.role} ({fn.entryAddress})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <pre className="rounded-lg border border-white/8 bg-[#0B0F17] p-4 font-mono text-[11px] text-slate-200 overflow-x-auto max-h-[380px] leading-relaxed">
                    {cppFilePreview === 'func'
                      ? activeFunc?.cBody
                      : cppFilePreview === 'main'
                      ? analysis.mainCppPreview
                      : cppFilePreview === 'recomp'
                      ? analysis.cpuRecompPreview
                      : analysis.halGraphicsPreview}
                  </pre>
                </div>
              )}

              {activeTab === 'disasm' && activeFunc && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-slate-400">
                      Mapeamento direto de instruções reais decodificadas para C++20 em{' '}
                      <span className="font-mono text-slate-200">{activeFunc.name}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {analysis.functions.map((fn, idx) => (
                        <button
                          key={fn.name}
                          type="button"
                          onClick={() => setSelectedFuncIdx(idx)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-mono ${
                            selectedFuncIdx === idx
                              ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40'
                              : 'bg-[#0B0F17] text-slate-400 border border-white/8'
                          }`}
                        >
                          {fn.role}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-white/8 bg-[#0B0F17]">
                    <table className="w-full text-left font-mono text-[11px]">
                      <thead>
                        <tr className="border-b border-white/8 text-slate-400">
                          <th className="py-2 px-3">Endereço</th>
                          <th className="py-2 px-3">Opcode</th>
                          <th className="py-2 px-3">Assembly Original</th>
                          <th className="py-2 px-3">Código C++20 Levantado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {activeFunc.instructions.map((ins, i) => (
                          <tr key={`${ins.address}-${i}`} className="hover:bg-white/[0.02]">
                            <td className="py-1.5 px-3 text-slate-500">{ins.address}</td>
                            <td className="py-1.5 px-3 text-amber-300/90">{ins.rawHex}</td>
                            <td className="py-1.5 px-3 text-blue-300">
                              {ins.mnemonic} {ins.operands}
                            </td>
                            <td className="py-1.5 px-3 text-emerald-300">{ins.liftedC}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === 'hal' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-slate-200">
                      Segmentos de Memória Extraídos
                    </div>
                    <div className="space-y-2">
                      {analysis.segments.map((seg) => (
                        <div
                          key={seg.name}
                          className="rounded-lg border border-white/8 bg-[#0B0F17] p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono font-medium text-slate-100">
                              {seg.name}
                            </span>
                            <span className="font-mono text-[11px] text-blue-400">
                              {seg.virtualStart} · {seg.sizeLabel} ({seg.permissions})
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">{seg.description}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-slate-200">
                      Substituição Hardware Console → HAL Nativo PC
                    </div>
                    <div className="space-y-2">
                      {analysis.hardwareHooks.map((hook) => (
                        <div
                          key={hook.consoleHw}
                          className="rounded-lg border border-white/8 bg-[#0B0F17] p-3 space-y-1"
                        >
                          <div className="text-xs font-medium text-slate-200">
                            {hook.consoleHw}
                          </div>
                          <div className="font-mono text-[11px] text-emerald-400">
                            → {hook.pcHal}
                          </div>
                          <div className="text-[11px] text-slate-500">{hook.status}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'cmake' && (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <FileCode2 className="h-4 w-4 text-blue-400" aria-hidden="true" />
                    <span>
                      Arquivo <span className="font-mono text-slate-200">CMakeLists.txt</span>{' '}
                      incluído no ZIP junto de <span className="font-mono text-slate-200">build_pc_port.bat</span> e{' '}
                      <span className="font-mono text-slate-200">build_pc_port.sh</span>
                    </span>
                  </div>
                  <pre className="rounded-lg border border-white/8 bg-[#0B0F17] p-4 font-mono text-[11px] text-slate-200 overflow-x-auto max-h-[380px] leading-relaxed">
                    {analysis.cmakePreview}
                  </pre>
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
