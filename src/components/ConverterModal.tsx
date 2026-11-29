import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileCode2,
  FolderOpen,
  ImagePlus,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  ConsolePlatform,
  ControllerProfile,
  GameTitle,
  HardwareProfile,
  ModShaderItem,
  RomInspectionResult,
  SaveRecord,
  ShaderUniforms,
} from '../types/app';
import {
  computeAutoOptimizedConfig,
  inspectPs3FolderFiles,
  inspectRomFile,
} from '../utils/hardwareDetect';
import { resolveOriginalGameCover } from '../utils/coverArt';
import {
  applyEngineResolutionToGame,
  EngineResolutionResult,
  resolveOrReverseEngineerGameEngine,
} from '../utils/engineResolver';
import { putStoredRomFile } from '../utils/indexedDbRoms';
import { formatBytes } from '../utils/indexedDbSaves';
import {
  buildNativeInstallerArchive,
  GeneratedInstallerResult,
  InstallerTargetOs,
  sanitizeWindowsFileName,
} from '../utils/installerBuilder';
import { GameCover } from './GameCover';

interface ConverterModalProps {
  isOpen: boolean;
  onClose: () => void;
  hardware: HardwareProfile;
  mods: ModShaderItem[];
  uniforms: ShaderUniforms;
  saves: SaveRecord[];
  controllerProfile: ControllerProfile;
  onCompleteConversion: (game: GameTitle) => void;
  onOpenInstaller: (game: GameTitle) => void;
}

const CONSOLE_ARCHITECTURES: {
  console: ConsolePlatform;
  era: 'retro' | 'classic3d' | 'modern';
  format: string;
  isa: string;
  sampleFile: string;
  sampleSizeGb: number;
  cover: string;
}[] = [
  {
    console: 'Super Nintendo',
    era: 'retro',
    format: 'SFC · Ricoh 5A22 (65C816)',
    isa: '65C816 → x86_64 Estático',
    sampleFile: 'chrono_odyssey_snes.sfc',
    sampleSizeGb: 0.004,
    cover: '/src/assets/images/game_cover_aether_1795598556838.jpg',
  },
  {
    console: 'Mega Drive / Genesis',
    era: 'retro',
    format: 'MD · Motorola 68000',
    isa: 'M68K + Z80 → x86_64 Estático',
    sampleFile: 'iron_horizon_md.md',
    sampleSizeGb: 0.003,
    cover: '/src/assets/images/game_cover_solaris_1795598557051.jpg',
  },
  {
    console: 'NES / Famicom',
    era: 'retro',
    format: 'NES · Ricoh 2A03 (6502)',
    isa: 'MOS 6502 → x86_64 Estático',
    sampleFile: 'citadel_quest_nes.nes',
    sampleSizeGb: 0.001,
    cover: '/src/assets/images/game_cover_chronos_1795598557012.jpg',
  },
  {
    console: 'Game Boy / GBA',
    era: 'retro',
    format: 'GBA · ARM7TDMI',
    isa: 'ARM7 / LR35902 → x86_64',
    sampleFile: 'sky_drifter_gba.gba',
    sampleSizeGb: 0.016,
    cover: '/src/assets/images/game_cover_aether_1795598556838.jpg',
  },
  {
    console: 'Nintendo DS',
    era: 'classic3d',
    format: 'NDS · Dual ARM946E-S / ARM7',
    isa: 'ARM9 + ARM7 → x86_64 Dual-Screen',
    sampleFile: 'phantom_hour_nds.nds',
    sampleSizeGb: 0.128,
    cover: '/src/assets/images/game_cover_aether_1795598556838.jpg',
  },
  {
    console: 'Neo Geo',
    era: 'retro',
    format: 'NEO · M68K + YM2610',
    isa: 'M68K Arcade → x86_64',
    sampleFile: 'blazing_metal_neogeo.neo',
    sampleSizeGb: 0.064,
    cover: '/src/assets/images/game_cover_solaris_1795598557051.jpg',
  },
  {
    console: 'Atari 2600 / 7800',
    era: 'retro',
    format: 'A26 · MOS 6507 / TIA',
    isa: 'MOS 6507 → x86_64 Estático',
    sampleFile: 'solar_patrol_2600.a26',
    sampleSizeGb: 0.001,
    cover: '/src/assets/images/game_cover_valkyrie_1795598556782.jpg',
  },
  {
    console: 'Master System / Game Gear',
    era: 'retro',
    format: 'SMS · Zilog Z80',
    isa: 'Z80 → x86_64 Estático',
    sampleFile: 'alex_chronicles_sms.sms',
    sampleSizeGb: 0.001,
    cover: '/src/assets/images/game_cover_aether_1795598556838.jpg',
  },
  {
    console: 'PC Engine',
    era: 'retro',
    format: 'PCE · HuC6280',
    isa: 'HuC6280 → x86_64 Estático',
    sampleFile: 'star_soldier_pce.pce',
    sampleSizeGb: 0.002,
    cover: '/src/assets/images/game_cover_valkyrie_1795598556782.jpg',
  },
  {
    console: 'PlayStation 1',
    era: 'classic3d',
    format: 'CUE/BIN · MIPS R3000A',
    isa: 'MIPS R3000A → x86_64 + PGXP',
    sampleFile: 'ashen_knight_ps1.cue',
    sampleSizeGb: 0.65,
    cover: '/src/assets/images/game_cover_chronos_1795598557012.jpg',
  },
  {
    console: 'Sega Saturn',
    era: 'classic3d',
    format: 'CHD · Dual Hitachi SH-2',
    isa: 'Dual SH-2 → x86_64 Multi-Core',
    sampleFile: 'valkyrie_panzer_saturn.chd',
    sampleSizeGb: 0.58,
    cover: '/src/assets/images/game_cover_solaris_1795598557051.jpg',
  },
  {
    console: 'Nintendo 64',
    era: 'classic3d',
    format: 'Z64 · MIPS VR4300',
    isa: 'MIPS64 → x86_64 Estático',
    sampleFile: 'star_citadel_64.z64',
    sampleSizeGb: 0.06,
    cover: '/src/assets/images/game_cover_chronos_1795598557012.jpg',
  },
  {
    console: 'Dreamcast',
    era: 'classic3d',
    format: 'GDI · Hitachi SH-4',
    isa: 'SH-4 + PowerVR2 → Vulkan 1.3',
    sampleFile: 'coastal_gt_dreamcast.gdi',
    sampleSizeGb: 1.08,
    cover: '/src/assets/images/game_cover_valkyrie_1795598556782.jpg',
  },
  {
    console: 'PlayStation 2',
    era: 'classic3d',
    format: 'ISO · ELF MIPS R5900',
    isa: 'MIPS R5900 → x86_64',
    sampleFile: 'shadow_kingdom_ps2.iso',
    sampleSizeGb: 4.12,
    cover: '/src/assets/images/game_cover_chronos_1795598557012.jpg',
  },
  {
    console: 'GameCube / Wii',
    era: 'classic3d',
    format: 'RVZ · PowerPC Broadway',
    isa: 'PowerPC → x86_64',
    sampleFile: 'ocean_blade_wii.rvz',
    sampleSizeGb: 3.18,
    cover: '/src/assets/images/game_cover_aether_1795598556838.jpg',
  },
  {
    console: 'PSP / Vita',
    era: 'classic3d',
    format: 'CSO · ARM Cortex-A9',
    isa: 'ARMv7 → x86_64',
    sampleFile: 'vanguard_portable.cso',
    sampleSizeGb: 1.45,
    cover: '/src/assets/images/game_cover_solaris_1795598557051.jpg',
  },
  {
    console: 'PlayStation 3',
    era: 'modern',
    format: 'PKG · Cell PPU/SPU',
    isa: 'Cell BE → x86_64 AVX2',
    sampleFile: 'veloce_touring_ps3.pkg',
    sampleSizeGb: 12.6,
    cover: '/src/assets/images/game_cover_valkyrie_1795598556782.jpg',
  },
  {
    console: 'Xbox 360',
    era: 'modern',
    format: 'XEX · PowerPC Xenon',
    isa: 'PowerPC → x86_64',
    sampleFile: 'titan_sector_360.xex',
    sampleSizeGb: 7.4,
    cover: '/src/assets/images/game_cover_solaris_1795598557051.jpg',
  },
  {
    console: 'Nintendo Switch',
    era: 'modern',
    format: 'NSP · ARM64 Maxwell',
    isa: 'ARM64 → x86_64 Nativo',
    sampleFile: 'skyward_odyssey.nsp',
    sampleSizeGb: 6.85,
    cover: '/src/assets/images/game_cover_aether_1795598556838.jpg',
  },
];

const PIPELINE_STEPS = [
  'Extraindo cabeçalho binário, opcodes e tabela de símbolos',
  'Buscando e baixando automaticamente o motor gráfico do console na internet',
  'Gerando motor gráfico C++20 por engenharia reversa (fallback automático)',
  'Empacotando instalador PC com shaders pré-compilados e BIOS automática',
];

export function ConverterModal({
  isOpen,
  onClose,
  hardware,
  mods,
  uniforms,
  saves,
  controllerProfile,
  onCompleteConversion,
  onOpenInstaller,
}: ConverterModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ps3FolderInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState('');
  const [selectedConsole, setSelectedConsole] = useState<ConsolePlatform>('Super Nintendo');
  const [targetOs, setTargetOs] = useState<'Windows x64' | 'Linux x64' | 'SteamOS'>('Windows x64');
  const [graphicsApi, setGraphicsApi] = useState<'Vulkan 1.3' | 'DirectX 12'>('Vulkan 1.3');
  const [aotMode, setAotMode] = useState<'Estático Completo' | 'Híbrido JIT'>('Estático Completo');
  const [inspection, setInspection] = useState<RomInspectionResult | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isInspecting, setIsInspecting] = useState(false);

  const [resolvedCoverUrl, setResolvedCoverUrl] = useState<string | null>(null);
  const [customCoverDataUrl, setCustomCoverDataUrl] = useState<string | null>(null);
  const [isResolvingCover, setIsResolvingCover] = useState(false);

  const [isConverting, setIsConverting] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [progress, setProgress] = useState(0);
  const [conversionDone, setConversionDone] = useState(false);
  const [convertedGame, setConvertedGame] = useState<GameTitle | null>(null);
  const [autoInstaller, setAutoInstaller] = useState<GeneratedInstallerResult | null>(null);
  const [engineResolution, setEngineResolution] = useState<EngineResolutionResult | null>(null);

  useEffect(() => {
    if (!isOpen || customCoverDataUrl) return;
    const clean = title.trim();
    if (clean.length < 2 && !inspection?.ps3TitleId) {
      setResolvedCoverUrl(null);
      setIsResolvingCover(false);
      return;
    }

    let cancelled = false;
    setIsResolvingCover(true);
    const timer = window.setTimeout(async () => {
      try {
        const url = await resolveOriginalGameCover(
          clean,
          selectedConsole,
          inspection?.ps3TitleId
        );
        if (!cancelled) {
          setResolvedCoverUrl(url || inspection?.ps3IconDataUrl || null);
        }
      } finally {
        if (!cancelled) {
          setIsResolvingCover(false);
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, title, selectedConsole, customCoverDataUrl, inspection?.ps3TitleId, inspection?.ps3IconDataUrl]);

  if (!isOpen) return null;

  const triggerManualCoverSearch = async () => {
    const clean = title.trim();
    if (clean.length < 2 && !inspection?.ps3TitleId) return;
    setCustomCoverDataUrl(null);
    setIsResolvingCover(true);
    try {
      const url = await resolveOriginalGameCover(
        clean,
        selectedConsole,
        inspection?.ps3TitleId
      );
      setResolvedCoverUrl(url || inspection?.ps3IconDataUrl || null);
    } finally {
      setIsResolvingCover(false);
    }
  };

  const handleCustomCoverUpload = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomCoverDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setSelectedFile(file);
    setCustomCoverDataUrl(null);
    setIsInspecting(true);
    try {
      const result = await inspectRomFile(file);
      setInspection(result);
      setSelectedConsole(result.detectedConsole);
      setTitle(result.suggestedTitle);
    } finally {
      setIsInspecting(false);
    }
  };

  const handlePs3FolderChange = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setSelectedFile(null);
    setCustomCoverDataUrl(null);
    setIsInspecting(true);
    try {
      const result = await inspectPs3FolderFiles(files);
      setInspection(result);
      setSelectedConsole('PlayStation 3');
      setTitle(result.suggestedTitle);
    } finally {
      setIsInspecting(false);
    }
  };

  const applySampleSource = (item: (typeof CONSOLE_ARCHITECTURES)[number]) => {
    setSelectedFile(null);
    setSelectedConsole(item.console);
    setTitle(
      item.sampleFile
        .replace(/\.[^/.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .replace(/\b\w/g, (l) => l.toUpperCase())
    );
    setInspection({
      fileName: item.sampleFile,
      sizeBytes: Math.round(item.sampleSizeGb * 1024 * 1024 * 1024),
      sha256: Math.random().toString(16).slice(2, 18) + 'a84c910f22b4',
      detectedConsole: item.console,
      detectedFormat: item.format.split(' · ')[0],
      headerMagicHex: item.era === 'retro' ? '4E 45 53 1A 08 00 01 00' : '7F 45 4C 46 01 01 01 00',
      suggestedTitle: item.console,
    });
  };

  const startConversion = async () => {
    const finalTitle = title.trim() || `Título ${selectedConsole}`;
    setIsConverting(true);
    setConversionDone(false);
    setAutoInstaller(null);
    setEngineResolution(null);
    setCurrentStep(0);
    setProgress(15);

    const archInfo =
      CONSOLE_ARCHITECTURES.find((a) => a.console === selectedConsole) ||
      CONSOLE_ARCHITECTURES[0];

    const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

    try {
      await sleep(250);
      setCurrentStep(1);
      setProgress(40);

      const resolution = await resolveOrReverseEngineerGameEngine(
        finalTitle,
        selectedConsole,
        selectedFile,
        uniforms,
        controllerProfile
      );

      setCurrentStep(2);
      setProgress(70);
      await sleep(250);

      const optimized = computeAutoOptimizedConfig(selectedConsole, hardware);
      const slug = finalTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');

      let finalCover = customCoverDataUrl || resolvedCoverUrl;
      if (!finalCover) {
        finalCover =
          (await resolveOriginalGameCover(
            finalTitle,
            selectedConsole,
            inspection?.ps3TitleId
          )) ||
          inspection?.ps3IconDataUrl ||
          null;
      }

      const isPs3Disc =
        Boolean(inspection?.isPs3DiscFolder) ||
        (selectedConsole === 'PlayStation 3' &&
          Boolean(
            selectedFile?.name.toLowerCase().endsWith('.sfb') ||
              selectedFile?.name.toLowerCase().endsWith('.sfo') ||
              selectedFile?.name.toUpperCase() === 'EBOOT.BIN'
          ));

      const baseGame: GameTitle = {
        id: `game-${Date.now()}`,
        title: finalTitle,
        console: selectedConsole,
        originalFormat: inspection
          ? `${inspection.detectedFormat} · ${archInfo.isa.split(' → ')[0]}`
          : archInfo.format,
        nativeTarget: `${targetOs} · ${graphicsApi}`,
        sizeGb: inspection
          ? Number(Math.max(0.01, inspection.sizeBytes / (1024 * 1024 * 1024)).toFixed(2))
          : archInfo.sampleSizeGb,
        buildStatus: 'Otimizado',
        coverImage: finalCover || archInfo.cover,
        detectedHash: inspection?.sha256.slice(0, 24) || resolution.decompilationAnalysis.sha256.slice(0, 24),
        executableName: `${slug || 'game'}_${targetOs === 'Windows x64' ? 'x64.exe' : 'x64.AppImage'}`,
        lastPlayed: 'Recém-convertido',
        graphicsConfig: optimized,
        sourceFileName: isPs3Disc ? 'PS3_DISC.SFB' : selectedFile?.name,
        sourceFile: isPs3Disc ? undefined : selectedFile ?? undefined,
        ps3TitleId: inspection?.ps3TitleId,
        isPs3DiscFolder: isPs3Disc || undefined,
      };

      const newGame = applyEngineResolutionToGame(baseGame, resolution);

      setCurrentStep(3);
      setProgress(90);

      const installerOs: InstallerTargetOs =
        targetOs === 'Linux x64' ? 'linux' : targetOs === 'SteamOS' ? 'steamos' : 'windows';
      const safeFolder = sanitizeWindowsFileName(newGame.title);
      const defaultDir =
        installerOs === 'windows'
          ? `C:\\Games\\VektorNative\\${safeFolder}`
          : installerOs === 'steamos'
          ? `/home/deck/Games/VektorNative/${safeFolder}`
          : `~/Games/VektorNative/${safeFolder}`;

      const generated = await buildNativeInstallerArchive(
        newGame,
        {
          targetOs: installerOs,
          installDir: defaultDir,
          createDesktopShortcut: true,
          createMenuShortcut: true,
          includeGraphicsConfig: true,
          includeModsAndShaders: true,
          includeLocalSaves: true,
          includeControllerProfile: true,
          autoProvisionEngine: true,
          autoProvisionBios: true,
          enableShaderPreCache: true,
          autoDownloadCover: true,
          verifyIntegrity: true,
          resolvedEngineUrl: resolution.resolvedDownloadUrl,
          resolvedEngineSource: resolution.source,
          reverseEngineCppSources: {
            cmake: resolution.decompilationAnalysis.cmakePreview,
            mainCpp: resolution.decompilationAnalysis.mainCppPreview,
            cpuRecompCpp: resolution.decompilationAnalysis.cpuRecompPreview,
            halGraphicsCpp: resolution.decompilationAnalysis.halGraphicsPreview,
          },
        },
        mods,
        uniforms,
        saves,
        controllerProfile
      );

      if (selectedFile && !isPs3Disc) {
        try {
          await putStoredRomFile(newGame.id, selectedFile);
        } catch {
          // Ignora caso exceda o limite do IndexedDB
        }
      }

      setProgress(100);
      onCompleteConversion(newGame);
      setConvertedGame(newGame);
      setEngineResolution(resolution);
      setAutoInstaller(generated);
      setIsConverting(false);
      setConversionDone(true);
    } catch {
      setIsConverting(false);
    }
  };

  const resetAndClose = () => {
    setTitle('');
    setInspection(null);
    setSelectedFile(null);
    setResolvedCoverUrl(null);
    setCustomCoverDataUrl(null);
    setIsResolvingCover(false);
    setIsConverting(false);
    setConversionDone(false);
    setConvertedGame(null);
    setAutoInstaller(null);
    setEngineResolution(null);
    setProgress(0);
    onClose();
  };

  const downloadAutoInstaller = () => {
    if (!autoInstaller) return;
    const url = URL.createObjectURL(autoInstaller.zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = autoInstaller.zipFileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadReverseCppEngine = () => {
    if (!engineResolution) return;
    const url = URL.createObjectURL(engineResolution.cppPortArchive.zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = engineResolution.cppPortArchive.zipFileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const quickRetroModels = CONSOLE_ARCHITECTURES.filter((c) =>
    ['Super Nintendo', 'Mega Drive / Genesis', 'Nintendo DS', 'PlayStation 1', 'Dreamcast', 'Game Boy / GBA', 'Nintendo 64'].includes(c.console)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="converter-dialog-title"
    >
      <div className="w-full max-w-2xl rounded-xl border border-white/10 bg-[#121824] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/8">
          <h2 id="converter-dialog-title" className="font-display text-lg font-semibold text-slate-100">
            Conversor Nativo de Console para PC
          </h2>
          <button
            type="button"
            onClick={resetAndClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-white/5 hover:text-slate-100"
            aria-label="Fechar conversor"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[82vh] overflow-y-auto">
          {!isConverting && !conversionDone && (
            <>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".nes,.sfc,.smc,.md,.gen,.smd,.32x,.gba,.gbc,.gb,.nds,.dsi,.a26,.a78,.sms,.gg,.pce,.neo,.cue,.cdi,.gdi,.iso,.nsp,.xci,.pkg,.sfb,.sfo,.rvz,.wbfs,.gcm,.wia,.gcz,.ciso,.wad,.tgc,.dol,.xex,.cso,.z64,.n64,.v64,.bin,.img,.pbp,.mdf,.ecm,.chd,.elf"
                  onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                  className="hidden"
                />
                <input
                  ref={ps3FolderInputRef}
                  type="file"
                  {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                  onChange={(e) => handlePs3FolderChange(e.target.files)}
                  className="hidden"
                />
                <div
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const dropped = Array.from(e.dataTransfer.files);
                    const looksLikePs3 = dropped.some((f) => {
                      const up = f.name.toUpperCase();
                      return (
                        up === 'PS3_DISC.SFB' ||
                        up === 'PARAM.SFO' ||
                        up === 'EBOOT.BIN' ||
                        up.endsWith('.SFB') ||
                        up.endsWith('.SFO')
                      );
                    });
                    if (dropped.length > 1 && looksLikePs3) {
                      handlePs3FolderChange(e.dataTransfer.files);
                    } else {
                      const preferred =
                        dropped.find((f) => /\.bin$/i.test(f.name)) ||
                        dropped.find((f) => /\.cue$/i.test(f.name)) ||
                        dropped[0] ||
                        null;
                      handleFileChange(preferred);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      fileInputRef.current?.click();
                    }
                  }}
                  className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#0B0F17] p-6 text-center cursor-pointer hover:border-blue-500/60 transition-colors"
                >
                  <Upload className="h-7 w-7 text-blue-400 mb-2" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-200">
                    {isInspecting
                      ? 'Lendo cabeçalho binário e calculando SHA-256...'
                      : 'Selecionar ROM, ISO ou PS3_DISC.SFB (.BIN, .CUE, .SFC, .NDS, .ISO, .SFB, .PKG)'}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Compatível com consoles antigos e PS3 em pasta (.SFB + PS3_GAME). Inspeção 100% local.
                  </p>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => ps3FolderInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-600/10 px-3 py-1.5 text-xs font-medium text-blue-300 hover:bg-blue-600/20 transition-colors"
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Selecionar Pasta PS3 (.SFB + PS3_GAME)</span>
                  </button>
                  <span className="text-[11px] text-slate-500">
                    Lê automaticamente título, ID (PARAM.SFO) e capa oficial
                  </span>
                </div>

                {inspection && (
                  <div className="mt-3 rounded-lg border border-white/8 bg-[#0E131E] px-4 py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between text-slate-200 font-medium">
                      <span className="flex items-center gap-2 truncate">
                        <FileCode2 className="h-4 w-4 text-blue-400 shrink-0" aria-hidden="true" />
                        <span className="truncate">{inspection.fileName}</span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-400 shrink-0">
                        {formatBytes(inspection.sizeBytes)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-slate-400 font-mono text-[11px]">
                      <span>Magic: {inspection.headerMagicHex}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">SHA-256: {inspection.sha256.slice(0, 20)}...</span>
                    </div>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500">Modelos Clássicos Rápidos:</span>
                  {quickRetroModels.map((item) => (
                    <button
                      key={item.console}
                      type="button"
                      onClick={() => applySampleSource(item)}
                      className="rounded-md border border-white/10 bg-[#0E131E] px-2.5 py-1 text-xs text-slate-300 hover:border-blue-500/40 hover:text-white transition-colors whitespace-nowrap shrink-0"
                    >
                      {item.console}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 flex flex-col sm:flex-row gap-4 items-stretch rounded-xl border border-white/8 bg-[#0E131E] p-3.5">
                  <div className="w-24 h-28 rounded-lg overflow-hidden border border-white/10 bg-[#0B0F17] shrink-0 mx-auto sm:mx-0">
                    <GameCover
                      src={
                        customCoverDataUrl ||
                        resolvedCoverUrl ||
                        (CONSOLE_ARCHITECTURES.find((a) => a.console === selectedConsole)?.cover ?? '')
                      }
                      alt={`Prévia de capa de ${title || selectedConsole}`}
                      title={title || selectedConsole}
                      consoleName={selectedConsole}
                      className="h-full w-full"
                    />
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
                    <div>
                      <label htmlFor="game-title-input" className="block text-xs font-medium text-slate-300 mb-1">
                        Nome do Título no PC (usado para buscar a capa original)
                      </label>
                      <input
                        id="game-title-input"
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Ex: Mario Kart DS, Super Mario World, God of War"
                        className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className={customCoverDataUrl || resolvedCoverUrl ? 'text-emerald-400' : 'text-slate-400'}>
                        {customCoverDataUrl
                          ? 'Capa personalizada selecionada'
                          : isResolvingCover
                          ? 'Buscando capa original oficial...'
                          : resolvedCoverUrl
                          ? 'Capa original encontrada (será incluída no .ZIP e no ícone .EXE)'
                          : 'Digite o nome exato do jogo para carregar a capa original'}
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          ref={coverInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => handleCustomCoverUpload(e.target.files?.[0] ?? null)}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={triggerManualCoverSearch}
                          className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#0B0F17] px-2 py-1 text-slate-300 hover:border-blue-500/40 hover:text-white"
                        >
                          <RefreshCw className={`h-3 w-3 ${isResolvingCover ? 'animate-spin' : ''}`} aria-hidden="true" />
                          <span>Buscar Capa</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => coverInputRef.current?.click()}
                          className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#0B0F17] px-2 py-1 text-slate-300 hover:border-blue-500/40 hover:text-white"
                        >
                          <ImagePlus className="h-3 w-3" aria-hidden="true" />
                          <span>Enviar Capa</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="console-select" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Console de Origem
                  </label>
                  <select
                    id="console-select"
                    value={selectedConsole}
                    onChange={(e) => setSelectedConsole(e.target.value as ConsolePlatform)}
                    className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    {CONSOLE_ARCHITECTURES.map((c) => (
                      <option key={c.console} value={c.console}>
                        {c.console} ({c.isa})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="target-os-select" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Sistema Destino
                  </label>
                  <select
                    id="target-os-select"
                    value={targetOs}
                    onChange={(e) => setTargetOs(e.target.value as typeof targetOs)}
                    className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="Windows x64">Windows 10/11 (x86_64)</option>
                    <option value="Linux x64">Linux Nativo (AppImage x64)</option>
                    <option value="SteamOS">SteamOS / Portátil Handheld</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="graphics-api-select" className="block text-xs font-medium text-slate-300 mb-1.5">
                    API Gráfica Nativa
                  </label>
                  <select
                    id="graphics-api-select"
                    value={graphicsApi}
                    onChange={(e) => setGraphicsApi(e.target.value as typeof graphicsApi)}
                    className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="Vulkan 1.3">Vulkan 1.3 (Menor Latência)</option>
                    <option value="DirectX 12">DirectX 12 Ultimate</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="aot-mode-select" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Modo de Recompilação
                  </label>
                  <select
                    id="aot-mode-select"
                    value={aotMode}
                    onChange={(e) => setAotMode(e.target.value as typeof aotMode)}
                    className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="Estático Completo">Recompilação Estática AOT</option>
                    <option value="Híbrido JIT">Híbrido JIT + Cache Pré-Compilado</option>
                  </select>
                </div>
              </div>
            </>
          )}

          {isConverting && (
            <div className="py-6 space-y-5">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-slate-100">
                  Convertendo e gerando instalador para {targetOs}
                </span>
                <span className="font-mono tabular-nums text-blue-400">{progress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#0B0F17]">
                <div
                  className="h-full bg-blue-600 transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="space-y-2.5 pt-2">
                {PIPELINE_STEPS.map((step, idx) => (
                  <div
                    key={step}
                    className={`flex items-center gap-3 text-xs ${
                      idx <= currentStep ? 'text-slate-200' : 'text-slate-600'
                    }`}
                  >
                    <span className="font-mono tabular-nums text-slate-500">
                      0{idx + 1}.
                    </span>
                    <span>{step}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {conversionDone && autoInstaller && (
            <div className="space-y-5">
              <div className="flex items-start gap-3 rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-4">
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1.5">
                  <h3 className="font-display text-base font-semibold text-emerald-100">
                    Conversão Concluída — Motor Gráfico & Instalador PC Prontos
                  </h3>
                  <p className="text-xs text-emerald-200/80 leading-relaxed">
                    {engineResolution?.summaryMessage}
                  </p>
                  <p className="text-xs text-emerald-200/75 leading-relaxed">
                    O pacote <span className="font-mono">{autoInstaller.zipFileName}</span> ({formatBytes(autoInstaller.zipBlob.size)}) baixa/instala o motor gráfico ({autoInstaller.engineSummary}), compila o fallback C++20 por engenharia reversa automaticamente se estiver sem internet, configura BIOS/shaders e abre <span className="font-mono">{convertedGame?.executableName}</span>.
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-white/8 bg-[#0B0F17] overflow-hidden">
                <div className="px-4 py-2.5 border-b border-white/8 flex items-center gap-2 text-xs font-medium text-slate-200">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>Auditoria Preventiva de Instalação ({autoInstaller.preFlightChecks.length} verificações sem erros)</span>
                </div>
                <div className="divide-y divide-white/8 max-h-48 overflow-y-auto">
                  {autoInstaller.preFlightChecks.map((chk) => (
                    <div key={chk.id} className="px-4 py-2.5 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-200">{chk.label}</span>
                        <span
                          className={`font-mono text-[11px] ${
                            chk.status === 'corrigido' ? 'text-amber-400' : 'text-emerald-400'
                          }`}
                        >
                          {chk.status === 'corrigido' ? 'Fallback Ativo' : 'Aprovado'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">{chk.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 px-6 py-4 border-t border-white/8 bg-[#0E131E]">
          {!isConverting && !conversionDone && (
            <>
              <button
                type="button"
                onClick={resetAndClose}
                className="rounded-lg px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={startConversion}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
              >
                Converter e Baixar Motor
              </button>
            </>
          )}
          {conversionDone && (
            <>
              {convertedGame && (
                <button
                  type="button"
                  onClick={() => {
                    const target = convertedGame;
                    resetAndClose();
                    onOpenInstaller(target);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
                >
                  <PackageCheck className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  <span>Personalizar Destino</span>
                </button>
              )}
              {engineResolution && (
                <button
                  type="button"
                  onClick={downloadReverseCppEngine}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-600/15 px-3.5 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-600/25 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Motor C++ (Eng. Reversa)</span>
                </button>
              )}
              {autoInstaller && (
                <button
                  type="button"
                  onClick={downloadAutoInstaller}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Baixar Instalador + Motor (.ZIP)</span>
                </button>
              )}
              <button
                type="button"
                onClick={resetAndClose}
                className="rounded-lg border border-white/10 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
              >
                Concluir
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
