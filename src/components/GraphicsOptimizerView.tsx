import { useState } from 'react';
import { Download, Sparkles, Check } from 'lucide-react';
import { HARDWARE_PRESETS } from '../data/initialData';
import {
  AntiAliasingMode,
  GameTitle,
  GraphicsConfig,
  HardwareProfile,
  QualityTier,
  ShaderUniforms,
  UpscalerMode,
  VsyncMode,
} from '../types/app';
import {
  calculateMetrics,
  computeAutoOptimizedConfig,
} from '../utils/hardwareDetect';
import { ShaderCanvasPreview } from './ShaderCanvasPreview';

interface GraphicsOptimizerViewProps {
  games: GameTitle[];
  selectedGameId: string;
  onSelectGameId: (id: string) => void;
  detectedHardware: HardwareProfile;
  activeHardware: HardwareProfile;
  onSelectHardware: (hw: HardwareProfile) => void;
  onUpdateGraphics: (gameId: string, config: GraphicsConfig) => void;
  uniforms: ShaderUniforms;
  enabledShaders: {
    cas: boolean;
    filmic: boolean;
    bloom: boolean;
    crt: boolean;
  };
}

export function GraphicsOptimizerView({
  games,
  selectedGameId,
  onSelectGameId,
  detectedHardware,
  activeHardware,
  onSelectHardware,
  onUpdateGraphics,
  uniforms,
  enabledShaders,
}: GraphicsOptimizerViewProps) {
  const [justOptimized, setJustOptimized] = useState(false);

  const selectedGame = games.find((g) => g.id === selectedGameId) || games[0];
  const allHardwareOptions = [detectedHardware, ...HARDWARE_PRESETS];

  if (!selectedGame) {
    return (
      <div className="rounded-xl border border-white/8 bg-[#121824] p-8 text-center text-sm text-slate-400">
        Converta ou adicione um título na biblioteca para configurar os gráficos.
      </div>
    );
  }

  const cfg = selectedGame.graphicsConfig;

  const patchConfig = (
    partial: Partial<Omit<GraphicsConfig, 'estimatedVramGb' | 'estimatedFrameTimeMs'>>
  ) => {
    const mergedBase = {
      resolutionScale: partial.resolutionScale ?? cfg.resolutionScale,
      targetFps: partial.targetFps ?? cfg.targetFps,
      upscaler: partial.upscaler ?? cfg.upscaler,
      antiAliasing: partial.antiAliasing ?? cfg.antiAliasing,
      anisotropic: partial.anisotropic ?? cfg.anisotropic,
      asyncShaders: partial.asyncShaders ?? cfg.asyncShaders,
      lowLatencyMode: partial.lowLatencyMode ?? cfg.lowLatencyMode,
      vsyncMode: partial.vsyncMode ?? cfg.vsyncMode,
      textureQuality: partial.textureQuality ?? cfg.textureQuality,
      shadowQuality: partial.shadowQuality ?? cfg.shadowQuality,
    };
    const metrics = calculateMetrics(mergedBase, selectedGame.console, activeHardware);
    onUpdateGraphics(selectedGame.id, { ...mergedBase, ...metrics });
  };

  const handleAutoOptimize = () => {
    const optimized = computeAutoOptimizedConfig(selectedGame.console, activeHardware);
    onUpdateGraphics(selectedGame.id, optimized);
    setJustOptimized(true);
    window.setTimeout(() => setJustOptimized(false), 2200);
  };

  const exportIniFile = () => {
    const iniContent = [
      `[VektorNative.Graphics]`,
      `Title=${selectedGame.title}`,
      `ConsoleSource=${selectedGame.console}`,
      `HardwareProfile=${activeHardware.gpuName}`,
      `ResolutionScale=${cfg.resolutionScale}x`,
      `TargetFPS=${cfg.targetFps}`,
      `Upscaler=${cfg.upscaler}`,
      `AntiAliasing=${cfg.antiAliasing}`,
      `AnisotropicFiltering=${cfg.anisotropic}x`,
      `AsyncShaderCompile=${cfg.asyncShaders}`,
      `LowLatencyFrameQueue=${cfg.lowLatencyMode}`,
      `VSync=${cfg.vsyncMode}`,
      `TextureQuality=${cfg.textureQuality}`,
      `ShadowQuality=${cfg.shadowQuality}`,
    ].join('\n');

    const blob = new Blob([iniContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedGame.id}_graphics.ini`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const vramPercent = Math.min(100, Math.round((cfg.estimatedVramGb / activeHardware.vramGb) * 100));
  const vramOverBudget = cfg.estimatedVramGb > activeHardware.vramGb;

  return (
    <div className="space-y-6">
      {/* Top Selector & Auto-Optimize Bar */}
      <section className="rounded-xl border border-white/8 bg-[#121824] p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
          <div>
            <label htmlFor="opt-game-select" className="block text-xs font-medium text-slate-400 mb-1.5">
              Título Selecionado
            </label>
            <select
              id="opt-game-select"
              value={selectedGame.id}
              onChange={(e) => onSelectGameId(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title} ({g.console})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="opt-hw-select" className="block text-xs font-medium text-slate-400 mb-1.5">
              Perfil de Hardware Alvo
            </label>
            <select
              id="opt-hw-select"
              value={activeHardware.id}
              onChange={(e) => {
                const found = allHardwareOptions.find((h) => h.id === e.target.value);
                if (found) onSelectHardware(found);
              }}
              className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              {allHardwareOptions.map((hw) => (
                <option key={hw.id} value={hw.id}>
                  {hw.label} — {hw.vramGb} GB VRAM
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={exportIniFile}
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#0E131E] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-4 w-4 text-slate-400" aria-hidden="true" />
            <span>Exportar .ini</span>
          </button>
          <button
            type="button"
            onClick={handleAutoOptimize}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
          >
            {justOptimized ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>Otimização Aplicada</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Otimizar Automaticamente</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Live Comparison Canvas + Calculated Performance Strip */}
        <div className="xl:col-span-7 space-y-5">
          <div className="rounded-xl border border-white/8 bg-[#121824] p-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-base font-semibold text-slate-100">
                Comparação de Renderização em Tempo Real
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {activeHardware.gpuName}
              </span>
            </div>

            <ShaderCanvasPreview
              mode="comparison"
              resolutionScale={cfg.resolutionScale}
              upscaler={cfg.upscaler}
              uniforms={uniforms}
              enabledShaders={enabledShaders}
            />
          </div>

          {/* Calculated Hardware Budget Strip */}
          <div className="grid grid-cols-3 rounded-xl border border-white/8 bg-[#121824] divide-x divide-white/8">
            <div className="p-4">
              <div className="text-xs text-slate-400">Uso Estimado de VRAM</div>
              <div
                className={`mt-1 font-mono text-lg font-semibold tabular-nums ${
                  vramOverBudget ? 'text-amber-400' : 'text-slate-100'
                }`}
              >
                {cfg.estimatedVramGb} / {activeHardware.vramGb} GB
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-[#0B0F17] overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    vramOverBudget ? 'bg-amber-500' : 'bg-blue-600'
                  }`}
                  style={{ width: `${vramPercent}%` }}
                />
              </div>
            </div>

            <div className="p-4">
              <div className="text-xs text-slate-400">Frame Time Estimado</div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
                {cfg.estimatedFrameTimeMs} ms
              </div>
              <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                Meta: {(1000 / cfg.targetFps).toFixed(1)} ms ({cfg.targetFps} FPS)
              </div>
            </div>

            <div className="p-4">
              <div className="text-xs text-slate-400">Resolução Interna</div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-100">
                {Math.round(1280 * (cfg.resolutionScale / 2))} × {Math.round(720 * (cfg.resolutionScale / 2))}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Escala {cfg.resolutionScale}x · {cfg.antiAliasing}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Parameter Controls */}
        <div className="xl:col-span-5 rounded-xl border border-white/8 bg-[#121824] p-5 space-y-5">
          <h2 className="font-display text-base font-semibold text-slate-100">
            Parâmetros Gráficos Nativos
          </h2>

          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="res-scale-range" className="font-medium text-slate-300">
                  Escala de Resolução Interna
                </label>
                <span className="font-mono tabular-nums text-blue-400">
                  {cfg.resolutionScale}x ({cfg.resolutionScale >= 3 ? '4K UHD' : cfg.resolutionScale >= 2 ? '1440p QHD' : '1080p'})
                </span>
              </div>
              <input
                id="res-scale-range"
                type="range"
                min={1}
                max={4}
                step={0.5}
                value={cfg.resolutionScale}
                onChange={(e) => patchConfig({ resolutionScale: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="target-fps-select" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Taxa de Quadros Alvo
                </label>
                <select
                  id="target-fps-select"
                  value={cfg.targetFps}
                  onChange={(e) =>
                    patchConfig({ targetFps: Number(e.target.value) as GraphicsConfig['targetFps'] })
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value={30}>30 FPS (Fiel)</option>
                  <option value={60}>60 FPS (Padrão)</option>
                  <option value={120}>120 FPS (Fluido)</option>
                  <option value={144}>144 FPS (Alta Taxa)</option>
                  <option value={240}>240 FPS (Competitivo)</option>
                </select>
              </div>

              <div>
                <label htmlFor="upscaler-select" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Reconstrução / Upscaling
                </label>
                <select
                  id="upscaler-select"
                  value={cfg.upscaler}
                  onChange={(e) => patchConfig({ upscaler: e.target.value as UpscalerMode })}
                  className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="Nativo">Nativo (Sem Upscale)</option>
                  <option value="AMD FSR 3">AMD FSR 3</option>
                  <option value="NVIDIA DLSS">NVIDIA DLSS</option>
                  <option value="Intel XeSS">Intel XeSS</option>
                </select>
              </div>

              <div>
                <label htmlFor="aa-select" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Anti-Aliasing
                </label>
                <select
                  id="aa-select"
                  value={cfg.antiAliasing}
                  onChange={(e) => patchConfig({ antiAliasing: e.target.value as AntiAliasingMode })}
                  className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="Desligado">Desligado</option>
                  <option value="FXAA">FXAA</option>
                  <option value="SMAA">SMAA</option>
                  <option value="TAA">TAA Temporal</option>
                  <option value="MSAA 4x">MSAA 4x</option>
                </select>
              </div>

              <div>
                <label htmlFor="aniso-select" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Filtro Anisotrópico
                </label>
                <select
                  id="aniso-select"
                  value={cfg.anisotropic}
                  onChange={(e) =>
                    patchConfig({ anisotropic: Number(e.target.value) as GraphicsConfig['anisotropic'] })
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value={2}>2x</option>
                  <option value={4}>4x</option>
                  <option value={8}>8x</option>
                  <option value={16}>16x (Máximo)</option>
                </select>
              </div>

              <div>
                <label htmlFor="tex-select" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Cache de Texturas
                </label>
                <select
                  id="tex-select"
                  value={cfg.textureQuality}
                  onChange={(e) => patchConfig({ textureQuality: e.target.value as QualityTier })}
                  className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="Médio">Médio</option>
                  <option value="Alto">Alto</option>
                  <option value="Ultra">Ultra</option>
                </select>
              </div>

              <div>
                <label htmlFor="shadow-select" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Qualidade de Sombras
                </label>
                <select
                  id="shadow-select"
                  value={cfg.shadowQuality}
                  onChange={(e) => patchConfig({ shadowQuality: e.target.value as QualityTier })}
                  className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="Médio">Médio</option>
                  <option value="Alto">Alto</option>
                  <option value="Ultra">Ultra</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="vsync-select" className="block text-xs font-medium text-slate-300 mb-1.5">
                Sincronização de Quadros (VSync / VRR)
              </label>
              <select
                id="vsync-select"
                value={cfg.vsyncMode}
                onChange={(e) => patchConfig({ vsyncMode: e.target.value as VsyncMode })}
                className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="Desligado (VRR)">Desligado (G-Sync / FreeSync VRR)</option>
                <option value="Adaptativo">VSync Adaptativo</option>
                <option value="Triplo Buffer">Triplo Buffer</option>
              </select>
            </div>

            <div className="pt-2 space-y-3 border-t border-white/8">
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="text-xs font-medium text-slate-200">
                    Compilação Assíncrona de Shaders
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Elimina engasgos durante carregamento de novas áreas.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={cfg.asyncShaders}
                  onChange={(e) => patchConfig({ asyncShaders: e.target.checked })}
                  className="h-4 w-4 rounded accent-blue-600"
                />
              </label>

              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="text-xs font-medium text-slate-200">
                    Fila de Renderização Baixa Latência
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Reduz atraso entre entrada do controle e exibição na tela.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={cfg.lowLatencyMode}
                  onChange={(e) => patchConfig({ lowLatencyMode: e.target.checked })}
                  className="h-4 w-4 rounded accent-blue-600"
                />
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
