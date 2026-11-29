import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileArchive,
  FolderOpen,
  PackageCheck,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import {
  ControllerProfile,
  GameTitle,
  ModShaderItem,
  SaveRecord,
  ShaderUniforms,
} from '../types/app';
import {
  buildNativeInstallerArchive,
  GeneratedInstallerResult,
  getBiosSpecForConsole,
  getEngineSpecForConsole,
  InstallerTargetOs,
  sanitizeWindowsFileName,
} from '../utils/installerBuilder';
import { resolveOrReverseEngineerGameEngine } from '../utils/engineResolver';
import { getStoredRomFile } from '../utils/indexedDbRoms';
import { formatBytes } from '../utils/indexedDbSaves';

interface InstallerModalProps {
  game: GameTitle | null;
  onClose: () => void;
  mods: ModShaderItem[];
  uniforms: ShaderUniforms;
  saves: SaveRecord[];
  controllerProfile: ControllerProfile;
}

function defaultInstallPath(os: InstallerTargetOs, title: string): string {
  const folder = sanitizeWindowsFileName(title);
  if (os === 'windows') {
    return `C:\\Games\\VektorNative\\${folder}`;
  }
  if (os === 'steamos') {
    return `/home/deck/Games/VektorNative/${folder}`;
  }
  return `~/Games/VektorNative/${folder}`;
}

export function InstallerModal({
  game,
  onClose,
  mods,
  uniforms,
  saves,
  controllerProfile,
}: InstallerModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [targetOs, setTargetOs] = useState<InstallerTargetOs>('windows');
  const [installDir, setInstallDir] = useState('');
  const [createDesktopShortcut, setCreateDesktopShortcut] = useState(true);
  const [createMenuShortcut, setCreateMenuShortcut] = useState(true);
  const [includeGraphicsConfig, setIncludeGraphicsConfig] = useState(true);
  const [includeModsAndShaders, setIncludeModsAndShaders] = useState(true);
  const [includeLocalSaves, setIncludeLocalSaves] = useState(true);
  const [includeControllerProfile, setIncludeControllerProfile] = useState(true);
  const [autoProvisionEngine, setAutoProvisionEngine] = useState(true);
  const [autoProvisionBios, setAutoProvisionBios] = useState(true);
  const [enableShaderPreCache, setEnableShaderPreCache] = useState(true);
  const [autoDownloadCover, setAutoDownloadCover] = useState(true);
  const [verifyIntegrity, setVerifyIntegrity] = useState(true);

  const [isBuilding, setIsBuilding] = useState(false);
  const [result, setResult] = useState<GeneratedInstallerResult | null>(null);
  const [showScriptPreview, setShowScriptPreview] = useState(false);

  useEffect(() => {
    if (game) {
      const initialOs: InstallerTargetOs = game.nativeTarget.toLowerCase().includes('linux')
        ? 'linux'
        : game.nativeTarget.toLowerCase().includes('steamos')
        ? 'steamos'
        : 'windows';
      setTargetOs(initialOs);
      setInstallDir(defaultInstallPath(initialOs, game.title));
      setStep(1);
      setResult(null);
      setShowScriptPreview(false);
    }
  }, [game]);

  const gameMods = useMemo(() => {
    if (!game) return [];
    return mods.filter(
      (m) => m.enabled && (m.gameId === game.id || m.gameId === 'all')
    );
  }, [game, mods]);

  const gameSaves = useMemo(() => {
    if (!game) return [];
    return saves.filter((s) => s.gameId === game.id);
  }, [game, saves]);

  if (!game) return null;

  const handleOsChange = (nextOs: InstallerTargetOs) => {
    setTargetOs(nextOs);
    setInstallDir(defaultInstallPath(nextOs, game.title));
  };

  const handleBuildInstaller = async () => {
    setIsBuilding(true);
    try {
      const storedFile = game.sourceFile || (await getStoredRomFile(game.id));
      const resolution = autoProvisionEngine
        ? await resolveOrReverseEngineerGameEngine(
            game.title,
            game.console,
            storedFile,
            uniforms,
            controllerProfile
          )
        : null;

      const gameWithRom =
        storedFile && !game.sourceFile ? { ...game, sourceFile: storedFile } : game;

      const generated = await buildNativeInstallerArchive(
        gameWithRom,
        {
          targetOs,
          installDir,
          createDesktopShortcut,
          createMenuShortcut,
          includeGraphicsConfig,
          includeModsAndShaders,
          includeLocalSaves,
          includeControllerProfile,
          autoProvisionEngine,
          autoProvisionBios,
          enableShaderPreCache,
          autoDownloadCover,
          verifyIntegrity,
          resolvedEngineUrl: resolution?.resolvedDownloadUrl,
          resolvedEngineSource: resolution?.source,
          reverseEngineCppSources: resolution
            ? {
                cmake: resolution.decompilationAnalysis.cmakePreview,
                mainCpp: resolution.decompilationAnalysis.mainCppPreview,
                cpuRecompCpp: resolution.decompilationAnalysis.cpuRecompPreview,
                halGraphicsCpp: resolution.decompilationAnalysis.halGraphicsPreview,
              }
            : undefined,
        },
        mods,
        uniforms,
        saves,
        controllerProfile
      );
      setResult(generated);
      setStep(3);
    } finally {
      setIsBuilding(false);
    }
  };

  const triggerZipDownload = () => {
    if (!result) return;
    const url = URL.createObjectURL(result.zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = result.zipFileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const triggerScriptDownload = () => {
    if (!result) return;
    const blob = new Blob([result.primaryScriptContent], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = result.primaryScriptName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="installer-modal-title"
    >
      <div className="w-full max-w-2xl rounded-xl border border-white/10 bg-[#121824] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/8">
          <div className="flex items-center gap-2.5 min-w-0">
            <PackageCheck className="h-5 w-5 text-blue-400 shrink-0" aria-hidden="true" />
            <h2
              id="installer-modal-title"
              className="font-display text-base font-semibold text-slate-100 truncate"
            >
              Assistente de Instalação no PC — {game.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-white/5 hover:text-slate-100"
            aria-label="Fechar assistente de instalação"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Stepper Bar */}
        <div className="grid grid-cols-3 border-b border-white/8 bg-[#0E131E] text-xs">
          {[
            { num: 1, label: '01. Sistema e Verificação' },
            { num: 2, label: '02. Destino e Pacotes' },
            { num: 3, label: '03. Instalador Gerado' },
          ].map((item) => (
            <div
              key={item.num}
              className={`px-4 py-2.5 text-center font-medium border-b-2 transition-colors ${
                step === item.num
                  ? 'border-blue-500 text-blue-400'
                  : step > item.num
                  ? 'border-emerald-500/50 text-slate-300'
                  : 'border-transparent text-slate-500'
              }`}
            >
              {item.label}
            </div>
          ))}
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {step === 1 && (
            <div className="space-y-5">
              <div className="rounded-lg border border-white/8 bg-[#0B0F17] p-4 space-y-2">
                <div className="text-sm font-medium text-slate-100">{game.title}</div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                  <span>{game.console}</span>
                  <span aria-hidden="true">·</span>
                  <span>{game.originalFormat}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{game.sizeGb} GB</span>
                </div>
                <div className="pt-1 text-[11px] font-mono text-slate-500">
                  Motor Gráfico Alvo: {getEngineSpecForConsole(game.console).engineName} · Hash: {game.detectedHash}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-300">
                  Sistema Operacional do Instalador
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      {
                        id: 'windows',
                        title: 'Windows 10 / 11',
                        desc: 'Compila .EXE nativo (.NET) + Atalhos + Auto-Detecção Runtime',
                      },
                      {
                        id: 'linux',
                        title: 'Linux Desktop (x64)',
                        desc: 'Script install.sh + entrada .desktop',
                      },
                      {
                        id: 'steamos',
                        title: 'SteamOS / Handheld',
                        desc: 'Diretório /home/deck + Modo Jogo',
                      },
                    ] as const
                  ).map((os) => (
                    <button
                      key={os.id}
                      type="button"
                      onClick={() => handleOsChange(os.id)}
                      className={`rounded-lg border p-3.5 text-left transition-colors ${
                        targetOs === os.id
                          ? 'border-blue-500 bg-blue-600/10'
                          : 'border-white/10 bg-[#0B0F17] hover:border-white/20'
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-100">{os.title}</div>
                      <div className="mt-1 text-[11px] text-slate-400">{os.desc}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div>
                <label
                  htmlFor="install-dir-input"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Diretório de Instalação no PC (sanitizado contra caracteres inválidos)
                </label>
                <div className="relative">
                  <FolderOpen
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500"
                    aria-hidden="true"
                  />
                  <input
                    id="install-dir-input"
                    type="text"
                    value={installDir}
                    onChange={(e) => setInstallDir(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#0B0F17] pl-9 pr-3 py-2 text-xs font-mono text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-white/8">
                <div className="text-xs font-medium text-slate-300">
                  Componentes Empacotados no Instalador
                </div>

                <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
                  <div>
                    <div className="text-xs text-slate-200">
                      Incluir e baixar motor gráfico automaticamente se ausente
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {getEngineSpecForConsole(game.console).engineName} — detecta no PC ou baixa o runtime portátil e VC++ x64 durante a instalação.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoProvisionEngine}
                    onChange={(e) => setAutoProvisionEngine(e.target.checked)}
                    className="h-4 w-4 rounded accent-blue-600"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
                  <div>
                    <div className="text-xs text-slate-200">
                      Baixar e configurar BIOS / Firmware automaticamente na instalação
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {getBiosSpecForConsole(game.console).summary}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoProvisionBios}
                    onChange={(e) => setAutoProvisionBios(e.target.checked)}
                    className="h-4 w-4 rounded accent-blue-600"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
                  <div>
                    <div className="text-xs text-slate-200">
                      Pré-compilação de Shaders durante a instalação (Anti-Stutter)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Compila shaders HLSL para DXBC (d3dcompiler_47), aquece o cache e ativa Ubershaders / Async Shaders para evitar gagueira.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={enableShaderPreCache}
                    onChange={(e) => setEnableShaderPreCache(e.target.checked)}
                    className="h-4 w-4 rounded accent-blue-600"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
                  <div>
                    <div className="text-xs text-slate-200">
                      Baixar capa oficial do jogo automaticamente na instalação
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Busca a capa oficial online, exibe no launcher e gera o ícone (.ico) para o .exe e atalhos.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={autoDownloadCover}
                    onChange={(e) => setAutoDownloadCover(e.target.checked)}
                    className="h-4 w-4 rounded accent-blue-600"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
                  <div>
                    <div className="text-xs text-slate-200">
                      Perfil Gráfico Otimizado (graphics.ini)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Escala {game.graphicsConfig.resolutionScale}x · {game.graphicsConfig.targetFps} FPS · {game.graphicsConfig.upscaler}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={includeGraphicsConfig}
                    onChange={(e) => setIncludeGraphicsConfig(e.target.checked)}
                    className="h-4 w-4 rounded accent-blue-600"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
                  <div>
                    <div className="text-xs text-slate-200">
                      Mods e Shaders Ativos ({gameMods.length} pacotes)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Conflitos resolvidos automaticamente antes do empacotamento.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={includeModsAndShaders}
                    onChange={(e) => setIncludeModsAndShaders(e.target.checked)}
                    className="h-4 w-4 rounded accent-blue-600"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
                  <div>
                    <div className="text-xs text-slate-200">
                      Saves Locais do Cofre IndexedDB ({gameSaves.length} arquivos)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Copia seus arquivos .sav diretamente para a pasta do jogo.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={includeLocalSaves}
                    onChange={(e) => setIncludeLocalSaves(e.target.checked)}
                    className="h-4 w-4 rounded accent-blue-600"
                  />
                </label>

                <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
                  <div>
                    <div className="text-xs text-slate-200">
                      Perfil de Controle Baixa Latência ({controllerProfile.pollingRateHz} Hz)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {controllerProfile.name}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={includeControllerProfile}
                    onChange={(e) => setIncludeControllerProfile(e.target.checked)}
                    className="h-4 w-4 rounded accent-blue-600"
                  />
                </label>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-white/8">
                <div className="text-xs font-medium text-slate-300">
                  Atalhos e Segurança
                </div>
                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <span className="text-xs text-slate-200">Criar atalho na Área de Trabalho</span>
                  <input
                    type="checkbox"
                    checked={createDesktopShortcut}
                    onChange={(e) => setCreateDesktopShortcut(e.target.checked)}
                    className="h-4 w-4 rounded accent-blue-600"
                  />
                </label>
                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <span className="text-xs text-slate-200">
                    {targetOs === 'windows'
                      ? 'Adicionar ao Menu Iniciar'
                      : 'Registrar no menu de aplicativos (.desktop)'}
                  </span>
                  <input
                    type="checkbox"
                    checked={createMenuShortcut}
                    onChange={(e) => setCreateMenuShortcut(e.target.checked)}
                    className="h-4 w-4 rounded accent-blue-600"
                  />
                </label>
                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <span className="text-xs text-slate-200">
                    Verificar checksum SHA-256 ao instalar
                  </span>
                  <input
                    type="checkbox"
                    checked={verifyIntegrity}
                    onChange={(e) => setVerifyIntegrity(e.target.checked)}
                    className="h-4 w-4 rounded accent-blue-600"
                  />
                </label>
              </div>
            </div>
          )}

          {step === 3 && result && (
            <div className="space-y-5">
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-4 flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-emerald-200">
                    Instalador Blindado Gerado Sem Erros
                  </div>
                  <div className="text-xs text-emerald-300/80">
                    Pacote <span className="font-mono">{result.zipFileName}</span> ({formatBytes(result.zipBlob.size)}) com {result.bundledFiles.length} arquivos.{' '}
                    {targetOs === 'windows'
                      ? `Extraia o ZIP e execute Instalar_Jogo.cmd: ele compila automaticamente o .exe nativo para Windows 10/11, provisiona o motor (${result.engineSummary}) e já abre o jogo.`
                      : `Extraia e execute ./install_linux.sh (${result.engineSummary}).`}
                  </div>
                </div>
              </div>

              {/* Pre-flight Error Prevention Audit */}
              <div className="rounded-lg border border-white/8 bg-[#0B0F17] overflow-hidden">
                <div className="px-4 py-2.5 border-b border-white/8 flex items-center gap-2 text-xs font-medium text-slate-200">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>Correções Preventivas de Instalação Aplicadas ({result.preFlightChecks.length})</span>
                </div>
                <div className="divide-y divide-white/8 max-h-44 overflow-y-auto">
                  {result.preFlightChecks.map((chk) => (
                    <div key={chk.id} className="px-4 py-2.5 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-200">{chk.label}</span>
                        <span
                          className={`font-mono text-[11px] ${
                            chk.status === 'corrigido' ? 'text-amber-400' : 'text-emerald-400'
                          }`}
                        >
                          {chk.status === 'corrigido' ? 'Corrigido' : 'Aprovado'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500">{chk.detail}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-white/8 bg-[#0B0F17] overflow-hidden">
                <div className="px-4 py-2.5 border-b border-white/8 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-300 flex items-center gap-2">
                    <FileArchive className="h-4 w-4 text-blue-400" aria-hidden="true" />
                    Conteúdo do Pacote
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowScriptPreview((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-blue-400 hover:text-blue-300"
                  >
                    <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{showScriptPreview ? 'Ver Lista de Arquivos' : `Ver ${result.primaryScriptName}`}</span>
                  </button>
                </div>

                {!showScriptPreview ? (
                  <div className="max-h-40 overflow-y-auto divide-y divide-white/8 text-xs">
                    {result.bundledFiles.map((f) => (
                      <div
                        key={f.path}
                        className="px-4 py-2 flex items-center justify-between gap-4"
                      >
                        <span className="font-mono text-slate-300 truncate">{f.path}</span>
                        <span className="font-mono tabular-nums text-slate-500 shrink-0">
                          {formatBytes(f.sizeBytes)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <pre className="max-h-48 overflow-auto p-4 font-mono text-[11px] text-slate-300 leading-relaxed">
                    {result.primaryScriptContent}
                  </pre>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-white/8 bg-[#0E131E]">
          <div className="text-xs text-slate-500">
            {step === 3 ? 'Extraia o .ZIP e execute o instalador incluído.' : `Etapa ${step} de 3`}
          </div>

          <div className="flex items-center gap-2">
            {step === 1 && (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg px-4 py-2 text-xs text-slate-300 hover:bg-white/5"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                >
                  Avançar
                </button>
              </>
            )}

            {step === 2 && (
              <>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="rounded-lg px-4 py-2 text-xs text-slate-300 hover:bg-white/5"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  disabled={isBuilding}
                  onClick={handleBuildInstaller}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  {isBuilding ? 'Empacotando Instalador...' : 'Gerar Instalador (.ZIP)'}
                </button>
              </>
            )}

            {step === 3 && result && (
              <>
                <button
                  type="button"
                  onClick={triggerScriptDownload}
                  className="rounded-lg border border-white/10 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/5 whitespace-nowrap"
                >
                  Baixar Apenas Script
                </button>
                <button
                  type="button"
                  onClick={triggerZipDownload}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Baixar Instalador Completo (.ZIP)</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
