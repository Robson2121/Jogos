import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, Gamepad2 } from 'lucide-react';
import { ControllerProfile, GameTitle, ResponseCurveType } from '../types/app';
import { GamepadTesterPanel } from './GamepadTesterPanel';

interface ControllersLatencyViewProps {
  games?: GameTitle[];
  profiles: ControllerProfile[];
  activeProfileId: string;
  onSelectProfile: (id: string) => void;
  onUpdateProfile: (profile: ControllerProfile) => void;
}

interface LiveGamepadState {
  connected: boolean;
  id: string;
  axes: [number, number, number, number];
  buttons: boolean[];
  triggers: [number, number];
  measuredIntervalMs: number;
}

function applyCurveValue(
  raw: number,
  deadzoneInner: number,
  deadzoneOuter: number,
  curve: ResponseCurveType
): number {
  const abs = Math.abs(raw);
  if (abs <= deadzoneInner) return 0;
  const clamped = Math.min(abs, deadzoneOuter);
  const norm = (clamped - deadzoneInner) / Math.max(0.01, deadzoneOuter - deadzoneInner);

  let shaped = norm;
  if (curve === 'dynamic') {
    shaped = Math.pow(norm, 1.35);
  } else if (curve === 'precision') {
    shaped = Math.pow(norm, 1.85);
  } else if (curve === 'aggressive') {
    shaped = Math.pow(norm, 0.72);
  }
  return Math.sign(raw) * Number(shaped.toFixed(3));
}

export function ControllersLatencyView({
  games = [],
  profiles,
  activeProfileId,
  onSelectProfile,
  onUpdateProfile,
}: ControllersLatencyViewProps) {
  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) || profiles[0];

  const [gamepadState, setGamepadState] = useState<LiveGamepadState>({
    connected: false,
    id: 'Nenhum controle físico detectado via USB / Bluetooth',
    axes: [0, 0, 0, 0],
    buttons: Array(16).fill(false),
    triggers: [0, 0],
    measuredIntervalMs: 0,
  });

  // Virtual stick & button testing when no hardware gamepad is connected
  const [virtualAxes, setVirtualAxes] = useState<[number, number]>([0, 0]);
  const [virtualPressed, setVirtualPressed] = useState<number | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const lastFrameRef = useRef<number>(performance.now());

  useEffect(() => {
    let rafId = 0;

    const poll = (now: number) => {
      const dt = now - lastFrameRef.current;
      lastFrameRef.current = now;

      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = Array.from(pads).find((p): p is Gamepad => Boolean(p && p.connected));

      if (pad) {
        setGamepadState({
          connected: true,
          id: pad.id,
          axes: [
            Number((pad.axes[0] ?? 0).toFixed(3)),
            Number((pad.axes[1] ?? 0).toFixed(3)),
            Number((pad.axes[2] ?? 0).toFixed(3)),
            Number((pad.axes[3] ?? 0).toFixed(3)),
          ],
          buttons: pad.buttons.slice(0, 16).map((b) => b.pressed),
          triggers: [
            Number((pad.buttons[6]?.value ?? 0).toFixed(2)),
            Number((pad.buttons[7]?.value ?? 0).toFixed(2)),
          ],
          measuredIntervalMs: Number(dt.toFixed(1)),
        });
      } else {
        setGamepadState((prev) =>
          prev.connected
            ? {
                connected: false,
                id: 'Nenhum controle físico detectado via USB / Bluetooth',
                axes: [0, 0, 0, 0],
                buttons: Array(16).fill(false),
                triggers: [0, 0],
                measuredIntervalMs: 0,
              }
            : prev
        );
      }

      rafId = requestAnimationFrame(poll);
    };

    rafId = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const rawStickX = gamepadState.connected ? gamepadState.axes[0] : virtualAxes[0];
  const rawStickY = gamepadState.connected ? gamepadState.axes[1] : virtualAxes[1];

  const calibratedX = applyCurveValue(
    rawStickX,
    activeProfile.deadzoneInner,
    activeProfile.deadzoneOuter,
    activeProfile.responseCurve
  );
  const calibratedY = applyCurveValue(
    rawStickY,
    activeProfile.deadzoneInner,
    activeProfile.deadzoneOuter,
    activeProfile.responseCurve
  );

  // Build SVG path for response curve
  const curveSvgPath = useMemo(() => {
    const points: string[] = [];
    for (let i = 0; i <= 40; i++) {
      const raw = i / 40;
      const out = applyCurveValue(
        raw,
        activeProfile.deadzoneInner,
        activeProfile.deadzoneOuter,
        activeProfile.responseCurve
      );
      const x = 12 + raw * 196;
      const y = 148 - out * 136;
      points.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
    }
    return points.join(' ');
  }, [
    activeProfile.deadzoneInner,
    activeProfile.deadzoneOuter,
    activeProfile.responseCurve,
  ]);

  const theoreticalDelayMs = (1000 / activeProfile.pollingRateHz).toFixed(1);

  const faceLabels = activeProfile.swapNintendoFaceButtons
    ? ['B → A', 'A → B', 'Y → X', 'X → Y']
    : ['A / Cruz', 'B / Círculo', 'X / Quadrado', 'Y / Triângulo'];

  const exportProfile = () => {
    const blob = new Blob([JSON.stringify(activeProfile, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProfile.id}_input_profile.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveProfileFlash = () => {
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Top Controller Status & Profile Bar */}
      <section className="rounded-xl border border-white/8 bg-[#121824] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Gamepad2
            className={`h-5 w-5 mt-0.5 shrink-0 ${
              gamepadState.connected ? 'text-emerald-400' : 'text-slate-400'
            }`}
            aria-hidden="true"
          />
          <div className="space-y-1">
            <div className="text-sm font-medium text-slate-100">
              {gamepadState.connected
                ? 'Controle Físico Ativo (Web Gamepad API)'
                : 'Modo de Calibração Interativa'}
            </div>
            <div className="text-xs text-slate-400 font-mono">
              {gamepadState.id}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={activeProfile.id}
            onChange={(e) => onSelectProfile(e.target.value)}
            aria-label="Selecionar perfil de controle"
            className="rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
          >
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={exportProfile}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0E131E] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/5 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>Exportar Perfil</span>
          </button>

          <button
            type="button"
            onClick={handleSaveProfileFlash}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 whitespace-nowrap"
          >
            {savedNotice ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Perfil Salvo</span>
              </>
            ) : (
              <span>Aplicar Perfil</span>
            )}
          </button>
        </div>
      </section>

      {/* Interactive Real-Time Gamepad Tester & Console Platform Remapper */}
      <GamepadTesterPanel
        games={games}
        activeProfile={activeProfile}
        onUpdateProfile={onUpdateProfile}
      />

      {/* Main 2-Column Workbench */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Live Stick / Button Telemetry & Response Curve */}
        <div className="xl:col-span-6 space-y-6">
          <section className="rounded-xl border border-white/8 bg-[#121824] p-5 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-slate-100">
                Monitor de Entrada e Zona Morta
              </h2>
              <span className="font-mono text-xs tabular-nums text-blue-400">
                Polling: {activeProfile.pollingRateHz} Hz ({theoreticalDelayMs} ms)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
              {/* Interactive Stick Calibration Circle */}
              <div className="flex flex-col items-center space-y-3">
                <div
                  className="relative h-44 w-44 rounded-full border border-white/15 bg-[#0B0F17] cursor-crosshair select-none touch-none"
                  onPointerMove={(e) => {
                    if (e.buttons !== 1 && e.pointerType === 'mouse') return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
                    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
                    const mag = Math.hypot(nx, ny);
                    const clampedX = mag > 1 ? nx / mag : nx;
                    const clampedY = mag > 1 ? ny / mag : ny;
                    setVirtualAxes([
                      Number(clampedX.toFixed(3)),
                      Number(clampedY.toFixed(3)),
                    ]);
                  }}
                  onPointerUp={() => setVirtualAxes([0, 0])}
                >
                  {/* Outer deadzone ring */}
                  <div
                    className="pointer-events-none absolute rounded-full border border-dashed border-slate-600/70 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
                    style={{
                      width: `${activeProfile.deadzoneOuter * 100}%`,
                      height: `${activeProfile.deadzoneOuter * 100}%`,
                    }}
                  />
                  {/* Inner deadzone circle */}
                  <div
                    className="pointer-events-none absolute rounded-full bg-amber-500/15 border border-amber-500/40 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
                    style={{
                      width: `${Math.max(6, activeProfile.deadzoneInner * 100)}%`,
                      height: `${Math.max(6, activeProfile.deadzoneInner * 100)}%`,
                    }}
                  />
                  {/* Crosshair axes */}
                  <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/8" />
                  <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/8" />

                  {/* Raw dot */}
                  <div
                    className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-400"
                    style={{
                      left: `${(rawStickX * 0.5 + 0.5) * 100}%`,
                      top: `${(rawStickY * 0.5 + 0.5) * 100}%`,
                    }}
                  />
                  {/* Calibrated output dot */}
                  <div
                    className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue-500 ring-2 ring-blue-300/40"
                    style={{
                      left: `${(calibratedX * 0.5 + 0.5) * 100}%`,
                      top: `${(calibratedY * 0.5 + 0.5) * 100}%`,
                    }}
                  />
                </div>
                <div className="text-center text-[11px] text-slate-400 font-mono tabular-nums">
                  Bruto ({rawStickX.toFixed(2)}, {rawStickY.toFixed(2)}) → Saída ({calibratedX.toFixed(2)}, {calibratedY.toFixed(2)})
                </div>
              </div>

              {/* Live SVG Response Curve */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-300">
                  Curva de Resposta Analógica
                </div>
                <svg
                  viewBox="0 0 220 160"
                  className="w-full rounded-lg border border-white/8 bg-[#0B0F17]"
                  role="img"
                  aria-label="Gráfico da curva de resposta do analógico"
                >
                  <line x1="12" y1="148" x2="208" y2="148" stroke="#334155" strokeWidth="1" />
                  <line x1="12" y1="12" x2="12" y2="148" stroke="#334155" strokeWidth="1" />
                  <line
                    x1="12"
                    y1="148"
                    x2="208"
                    y2="12"
                    stroke="#1E293B"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />
                  <path
                    d={curveSvgPath}
                    fill="none"
                    stroke="#3B82F6"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  {/* Current input magnitude marker */}
                  <circle
                    cx={12 + Math.min(1, Math.hypot(rawStickX, rawStickY)) * 196}
                    cy={148 - Math.min(1, Math.hypot(calibratedX, calibratedY)) * 136}
                    r="4"
                    fill="#60A5FA"
                  />
                </svg>
                <p className="text-[11px] text-slate-500">
                  {gamepadState.connected
                    ? 'Mova o analógico esquerdo do seu controle para verificar a resposta.'
                    : 'Clique e arraste dentro do círculo ao lado para testar a curva de resposta.'}
                </p>
              </div>
            </div>

            {/* Interactive Face Buttons & Triggers */}
            <div className="pt-4 border-t border-white/8 space-y-3">
              <div className="text-xs font-medium text-slate-300">
                Mapeamento de Botões Frontais e Gatilhos
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {faceLabels.map((label, idx) => {
                  const isDown = gamepadState.connected
                    ? gamepadState.buttons[idx]
                    : virtualPressed === idx;
                  return (
                    <button
                      key={label}
                      type="button"
                      onPointerDown={() => setVirtualPressed(idx)}
                      onPointerUp={() => setVirtualPressed(null)}
                      onPointerLeave={() => setVirtualPressed(null)}
                      className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                        isDown
                          ? 'border-blue-400 bg-blue-600 text-white'
                          : 'border-white/10 bg-[#0B0F17] text-slate-300 hover:bg-white/5'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-4 pt-1">
                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-1 font-mono tabular-nums">
                    <span>Gatilho L2 / LT</span>
                    <span>{Math.round(gamepadState.triggers[0] * 100)}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#0B0F17] overflow-hidden">
                    <div
                      className="h-full bg-blue-500 transition-all duration-75"
                      style={{ width: `${gamepadState.triggers[0] * 100}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-1 font-mono tabular-nums">
                    <span>Gatilho R2 / RT</span>
                    <span>{Math.round(gamepadState.triggers[1] * 100)}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#0B0F17] overflow-hidden">
                    <div
                      className="h-full bg-blue-500 transition-all duration-75"
                      style={{ width: `${gamepadState.triggers[1] * 100}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Right: Low-Latency & Peripheral Compatibility Settings */}
        <section className="xl:col-span-6 rounded-xl border border-white/8 bg-[#121824] p-5 space-y-5">
          <h2 className="font-display text-base font-semibold text-slate-100">
            Configurações de Baixa Latência e Compatibilidade
          </h2>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="poll-rate" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Taxa de Polling USB / Bluetooth
                </label>
                <select
                  id="poll-rate"
                  value={activeProfile.pollingRateHz}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...activeProfile,
                      pollingRateHz: Number(e.target.value) as ControllerProfile['pollingRateHz'],
                    })
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value={250}>250 Hz (4.0 ms — Economia Bateria)</option>
                  <option value={500}>500 Hz (2.0 ms — Equilibrado)</option>
                  <option value={1000}>1000 Hz (1.0 ms — Baixa Latência)</option>
                  <option value={2000}>2000 Hz (0.5 ms — Ultra Responsivo)</option>
                </select>
              </div>

              <div>
                <label htmlFor="resp-curve" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Curva de Resposta
                </label>
                <select
                  id="resp-curve"
                  value={activeProfile.responseCurve}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...activeProfile,
                      responseCurve: e.target.value as ResponseCurveType,
                    })
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="linear">Linear (1:1 Bruto)</option>
                  <option value="dynamic">Dinâmica (Curva Suave S)</option>
                  <option value="precision">Precisão (Micro-ajustes)</option>
                  <option value="aggressive">Agressiva (Resposta Rápida)</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="dz-inner" className="font-medium text-slate-300">
                  Zona Morta Interna (Anti-Drift)
                </label>
                <span className="font-mono tabular-nums text-blue-400">
                  {Math.round(activeProfile.deadzoneInner * 100)}%
                </span>
              </div>
              <input
                id="dz-inner"
                type="range"
                min={0}
                max={0.3}
                step={0.01}
                value={activeProfile.deadzoneInner}
                onChange={(e) =>
                  onUpdateProfile({
                    ...activeProfile,
                    deadzoneInner: Number(e.target.value),
                  })
                }
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="dz-outer" className="font-medium text-slate-300">
                  Limite Externo do Analógico
                </label>
                <span className="font-mono tabular-nums text-blue-400">
                  {Math.round(activeProfile.deadzoneOuter * 100)}%
                </span>
              </div>
              <input
                id="dz-outer"
                type="range"
                min={0.75}
                max={1}
                step={0.01}
                value={activeProfile.deadzoneOuter}
                onChange={(e) =>
                  onUpdateProfile({
                    ...activeProfile,
                    deadzoneOuter: Number(e.target.value),
                  })
                }
                className="w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="rumble-slider" className="font-medium text-slate-300">
                  Intensidade de Vibração / Hápticos
                </label>
                <span className="font-mono tabular-nums text-slate-400">
                  {activeProfile.rumbleIntensity}%
                </span>
              </div>
              <input
                id="rumble-slider"
                type="range"
                min={0}
                max={100}
                step={5}
                value={activeProfile.rumbleIntensity}
                onChange={(e) =>
                  onUpdateProfile({
                    ...activeProfile,
                    rumbleIntensity: Number(e.target.value),
                  })
                }
                className="w-full"
              />
            </div>

            <div className="pt-3 border-t border-white/8 space-y-3">
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="text-xs font-medium text-slate-200">
                    Modo Raw HID / DirectInput Bypass
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Lê pacotes diretamente de controles DualSense, 8BitDo, Gulikit e periféricos terceiros.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={activeProfile.rawHidBypass}
                  onChange={(e) =>
                    onUpdateProfile({ ...activeProfile, rawHidBypass: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-blue-600"
                />
              </label>

              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="text-xs font-medium text-slate-200">
                    Giroscópio para Mira Fina (Motion Aim)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Converte sensores IMU do controle em entrada de alta precisão sem atraso.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={activeProfile.gyroAimEnabled}
                  onChange={(e) =>
                    onUpdateProfile({ ...activeProfile, gyroAimEnabled: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-blue-600"
                />
              </label>

              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <div className="text-xs font-medium text-slate-200">
                    Converter Layout Nintendo (A/B e X/Y) para Padrão PC
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Mantém a posição física dos botões consistente em títulos multiplataforma.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={activeProfile.swapNintendoFaceButtons}
                  onChange={(e) =>
                    onUpdateProfile({
                      ...activeProfile,
                      swapNintendoFaceButtons: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded accent-blue-600"
                />
              </label>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
