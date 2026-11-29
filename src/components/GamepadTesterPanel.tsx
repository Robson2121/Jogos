import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Gamepad2,
  MousePointerClick,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  ControllerProfile,
  GameTitle,
  PhysicalInputCode,
  PlatformMappingKey,
} from '../types/app';
import {
  detectPadBrand,
  formatPhysicalInputLabel,
  PLATFORM_CONTROLLER_SPECS,
  PlatformControlDef,
  resolvePlatformKeyForGame,
} from '../utils/platformControllerMaps';

interface GamepadTesterPanelProps {
  games: GameTitle[];
  activeProfile: ControllerProfile;
  onUpdateProfile: (profile: ControllerProfile) => void;
}

interface SnapshotPad {
  connected: boolean;
  index: number;
  id: string;
  axes: number[];
  pressedCodes: Set<PhysicalInputCode>;
  rawPressedIndices: number[];
  lStick: [number, number];
  rStick: [number, number];
  triggers: [number, number];
}

const EMPTY_SNAPSHOT: SnapshotPad = {
  connected: false,
  index: 0,
  id: 'Nenhum controle físico conectado (use um controle USB/Bluetooth ou clique nos botões abaixo)',
  axes: [0, 0, 0, 0],
  pressedCodes: new Set<PhysicalInputCode>(),
  rawPressedIndices: [],
  lStick: [0, 0],
  rStick: [0, 0],
  triggers: [0, 0],
};

function decodeHatAxisToDpad(hatVal: number, out: Set<PhysicalInputCode>) {
  // Padrão DirectInput/Chrome Gamepad API para POV Hat em axes[9]:
  // -1.0 = Up, -0.71 = UpRight, -0.43 = Right, -0.14 = DownRight,
  // 0.14 = Down, 0.43 = DownLeft, 0.71 = Left, 1.0 = UpLeft, > 1.1 = Centro
  if (!Number.isFinite(hatVal) || hatVal > 1.08 || hatVal < -1.08) return;
  if (hatVal <= -0.65 || hatVal >= 0.9) out.add('btn_12'); // Up
  if (hatVal >= -0.8 && hatVal <= -0.05) out.add('btn_15'); // Right
  if (hatVal >= -0.22 && hatVal <= 0.5) out.add('btn_13'); // Down
  if (hatVal >= 0.35 && hatVal <= 1.05) out.add('btn_14'); // Left
}

export function GamepadTesterPanel({
  games,
  activeProfile,
  onUpdateProfile,
}: GamepadTesterPanelProps) {
  const defaultGame = useMemo(() => {
    const converted = games.find((g) => !['chronos-bastion', 'valkyrie-apex', 'aether-archipelago', 'solaris-protocol'].includes(g.id));
    return converted || games[0];
  }, [games]);

  const [selectedGameId, setSelectedGameId] = useState<string>(
    () => defaultGame?.id || ''
  );
  const selectedGame = useMemo(
    () => games.find((g) => g.id === selectedGameId) || defaultGame,
    [games, selectedGameId, defaultGame]
  );

  const [platformKey, setPlatformKey] = useState<PlatformMappingKey>(() =>
    resolvePlatformKeyForGame(defaultGame)
  );
  const [selectedPadIndex, setSelectedPadIndex] = useState<number>(0);
  const [connectedPads, setConnectedPads] = useState<{ index: number; id: string }[]>([]);
  const [snapshot, setSnapshot] = useState<SnapshotPad>(EMPTY_SNAPSHOT);
  const [virtualPressed, setVirtualPressed] = useState<Set<PhysicalInputCode>>(
    () => new Set()
  );
  const [listeningTargetId, setListeningTargetId] = useState<string | null>(null);
  const [lastRemappedNotice, setLastRemappedNotice] = useState<string | null>(null);

  const prevCaptureReadyRef = useRef<Set<PhysicalInputCode>>(new Set());
  const listeningRef = useRef<string | null>(null);
  listeningRef.current = listeningTargetId;

  const platformSpec = PLATFORM_CONTROLLER_SPECS[platformKey];
  const customMap = activeProfile.customMappings?.[platformKey] || {};

  const getEffectiveInput = (ctrl: PlatformControlDef): PhysicalInputCode => {
    return customMap[ctrl.id] ?? ctrl.defaultInput;
  };

  const applyRemap = (targetId: string, code: PhysicalInputCode) => {
    const prevCustom = activeProfile.customMappings || {};
    const prevPlat = prevCustom[platformKey] || {};
    onUpdateProfile({
      ...activeProfile,
      customMappings: {
        ...prevCustom,
        [platformKey]: {
          ...prevPlat,
          [targetId]: code,
        },
      },
    });
    const targetDef = platformSpec.controls.find((c) => c.id === targetId);
    setListeningTargetId(null);
    setLastRemappedNotice(
      `${targetDef?.label || targetId} → ${formatPhysicalInputLabel(
        code,
        detectPadBrand(snapshot.id)
      )}`
    );
    window.setTimeout(() => setLastRemappedNotice(null), 2600);
  };

  const applyRemapRef = useRef(applyRemap);
  applyRemapRef.current = applyRemap;

  const handleSelectGame = (gameId: string) => {
    setSelectedGameId(gameId);
    const found = games.find((g) => g.id === gameId);
    if (found) {
      setPlatformKey(resolvePlatformKeyForGame(found));
    }
    setListeningTargetId(null);
  };

  const handleResetPlatform = () => {
    const nextCustom = { ...(activeProfile.customMappings || {}) };
    delete nextCustom[platformKey];
    onUpdateProfile({
      ...activeProfile,
      customMappings: nextCustom,
    });
    setListeningTargetId(null);
    setLastRemappedNotice(`Mapeamento padrão de ${platformSpec.title} restaurado.`);
    window.setTimeout(() => setLastRemappedNotice(null), 2200);
  };

  // Cancel listening on Escape
  useEffect(() => {
    if (!listeningTargetId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setListeningTargetId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [listeningTargetId]);

  // High-frequency Gamepad Tester loop
  useEffect(() => {
    let rafId = 0;

    const poll = () => {
      const rawPads = navigator.getGamepads ? navigator.getGamepads() : [];
      const activeList = Array.from(rawPads)
        .filter((p): p is Gamepad => Boolean(p && p.connected))
        .map((p) => ({ index: p.index, id: p.id }));

      setConnectedPads((prev) => {
        if (
          prev.length === activeList.length &&
          prev.every((p, i) => p.index === activeList[i].index && p.id === activeList[i].id)
        ) {
          return prev;
        }
        return activeList;
      });

      const pad =
        Array.from(rawPads).find(
          (p): p is Gamepad => Boolean(p && p.connected && p.index === selectedPadIndex)
        ) ||
        Array.from(rawPads).find((p): p is Gamepad => Boolean(p && p.connected));

      if (pad) {
        const pressedCodes = new Set<PhysicalInputCode>();
        const rawIndices: number[] = [];
        const dz = Math.max(0.18, activeProfile.deadzoneInner + 0.08);

        pad.buttons.forEach((btn, idx) => {
          const isDown = btn.pressed || btn.value > 0.45;
          if (isDown) {
            rawIndices.push(idx);
            if (idx <= 16) {
              pressedCodes.add(`btn_${idx}` as PhysicalInputCode);
            } else {
              pressedCodes.add(`raw_btn_${idx}`);
            }
          }
        });

        const ax0 = pad.axes[0] ?? 0;
        const ax1 = pad.axes[1] ?? 0;
        const ax2 = pad.axes[2] ?? 0;
        const ax3 = pad.axes[3] ?? 0;

        if (ax0 < -dz) pressedCodes.add('lstick_left');
        if (ax0 > dz) pressedCodes.add('lstick_right');
        if (ax1 < -dz) pressedCodes.add('lstick_up');
        if (ax1 > dz) pressedCodes.add('lstick_down');
        if (ax2 < -dz) pressedCodes.add('rstick_left');
        if (ax2 > dz) pressedCodes.add('rstick_right');
        if (ax3 < -dz) pressedCodes.add('rstick_up');
        if (ax3 > dz) pressedCodes.add('rstick_down');

        // Fallback POV Hat em controles DirectInput genéricos (axes[9])
        if (pad.axes.length > 9) {
          decodeHatAxisToDpad(pad.axes[9], pressedCodes);
        }

        // Capture mode for manual remapping (edge-triggered: requires a fresh press > threshold)
        const targetId = listeningRef.current;
        if (targetId) {
          const captureCandidates = new Set<PhysicalInputCode>();
          rawIndices.forEach((idx) => {
            captureCandidates.add(
              (idx <= 16 ? `btn_${idx}` : `raw_btn_${idx}`) as PhysicalInputCode
            );
          });
          if (ax0 < -0.65) captureCandidates.add('lstick_left');
          if (ax0 > 0.65) captureCandidates.add('lstick_right');
          if (ax1 < -0.65) captureCandidates.add('lstick_up');
          if (ax1 > 0.65) captureCandidates.add('lstick_down');
          if (ax2 < -0.65) captureCandidates.add('rstick_left');
          if (ax2 > 0.65) captureCandidates.add('rstick_right');
          if (ax3 < -0.65) captureCandidates.add('rstick_up');
          if (ax3 > 0.65) captureCandidates.add('rstick_down');
          if (pad.axes.length > 9) {
            decodeHatAxisToDpad(pad.axes[9], captureCandidates);
          }

          const fresh = Array.from(captureCandidates).find(
            (c) => !prevCaptureReadyRef.current.has(c)
          );
          prevCaptureReadyRef.current = captureCandidates;
          if (fresh) {
            applyRemapRef.current(targetId, fresh);
          }
        } else {
          prevCaptureReadyRef.current = new Set(pressedCodes);
        }

        setSnapshot({
          connected: true,
          index: pad.index,
          id: pad.id,
          axes: pad.axes.slice(0, 6).map((v) => Number(v.toFixed(2))),
          pressedCodes,
          rawPressedIndices: rawIndices,
          lStick: [Number(ax0.toFixed(3)), Number(ax1.toFixed(3))],
          rStick: [Number(ax2.toFixed(3)), Number(ax3.toFixed(3))],
          triggers: [
            Number((pad.buttons[6]?.value ?? 0).toFixed(2)),
            Number((pad.buttons[7]?.value ?? 0).toFixed(2)),
          ],
        });
      } else {
        setSnapshot((prev) => (prev.connected ? EMPTY_SNAPSHOT : prev));
      }

      rafId = requestAnimationFrame(poll);
    };

    rafId = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(rafId);
  }, [selectedPadIndex, activeProfile.deadzoneInner]);

  const activePhysicalCodes = useMemo(() => {
    const merged = new Set<PhysicalInputCode>(snapshot.pressedCodes);
    virtualPressed.forEach((c) => merged.add(c));
    return merged;
  }, [snapshot.pressedCodes, virtualPressed]);

  const padBrand = detectPadBrand(snapshot.id);

  const isPhysActive = (code: PhysicalInputCode) => activePhysicalCodes.has(code);

  const isPlatformControlActive = (ctrl: PlatformControlDef): boolean => {
    const primary = getEffectiveInput(ctrl);
    if (activePhysicalCodes.has(primary)) return true;
    // Only apply secondary default if user hasn't customized this control
    if (!customMap[ctrl.id] && ctrl.secondaryDefault && activePhysicalCodes.has(ctrl.secondaryDefault)) {
      return true;
    }
    return false;
  };

  const handlePhysicalInteract = (code: PhysicalInputCode, down: boolean) => {
    if (down && listeningTargetId) {
      applyRemap(listeningTargetId, code);
      return;
    }
    setVirtualPressed((prev) => {
      const next = new Set(prev);
      if (down) next.add(code);
      else next.delete(code);
      return next;
    });
  };

  const physicalFaceNames =
    padBrand === 'playstation'
      ? { b0: '✕', b1: '○', b2: '□', b3: '△', l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', sel: 'SHARE', sta: 'OPT' }
      : padBrand === 'nintendo'
      ? { b0: 'B', b1: 'A', b2: 'Y', b3: 'X', l1: 'L', r1: 'R', l2: 'ZL', r2: 'ZR', sel: '−', sta: '+' }
      : { b0: 'A', b1: 'B', b2: 'X', b3: 'Y', l1: 'LB', r1: 'RB', l2: 'LT', r2: 'RT', sel: 'BACK', sta: 'START' };

  const activeLabelsList = Array.from(activePhysicalCodes).map((code) =>
    formatPhysicalInputLabel(code, padBrand)
  );

  // Helper to style clickable SVG buttons on the Original Platform diagram
  const platBtnProps = (controlId: string) => {
    const def = platformSpec.controls.find((c) => c.id === controlId);
    const active = def ? isPlatformControlActive(def) : false;
    const isListening = listeningTargetId === controlId;
    return {
      active,
      isListening,
      onClick: () =>
        setListeningTargetId((curr) => (curr === controlId ? null : controlId)),
      title: def
        ? `${def.label} — Atual: ${formatPhysicalInputLabel(
            getEffectiveInput(def),
            padBrand
          )} (clique para remapear)`
        : controlId,
    };
  };

  const activeColor = '#10B981'; // Emerald for mapped platform button active
  const listeningColor = '#F59E0B'; // Amber for listening
  const physActiveColor = '#3B82F6'; // Blue for physical tester active

  return (
    <section className="rounded-xl border border-white/10 bg-[#121824] p-5 space-y-5">
      {/* Header & Target Game / Platform Picker */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-white/8 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <Gamepad2
              className={`h-5 w-5 ${
                snapshot.connected ? 'text-emerald-400' : 'text-blue-400'
              }`}
              aria-hidden="true"
            />
            <h2 className="font-display text-base font-semibold text-slate-100">
              Gamepad Tester e Remapeamento Visual por Plataforma
            </h2>
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                snapshot.connected
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-slate-800 text-slate-300 border border-white/10'
              }`}
            >
              {snapshot.connected ? 'Controle Conectado' : 'Teste Simulado / Aguardando USB'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            Pressione botões no seu controle para testar em tempo real e clique em qualquer botão do console original à direita para remapear na hora.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {connectedPads.length > 1 && (
            <select
              value={selectedPadIndex}
              onChange={(e) => setSelectedPadIndex(Number(e.target.value))}
              aria-label="Selecionar controle conectado"
              className="rounded-lg border border-white/10 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              {connectedPads.map((p) => (
                <option key={p.index} value={p.index}>
                  Porta #{p.index + 1}: {p.id.slice(0, 26)}
                </option>
              ))}
            </select>
          )}

          {games.length > 0 && (
            <select
              value={selectedGame?.id || ''}
              onChange={(e) => handleSelectGame(e.target.value)}
              aria-label="Selecionar jogo para carregar plataforma original"
              className="rounded-lg border border-white/10 bg-[#0B0F17] px-3 py-1.5 text-xs text-slate-100 focus:border-blue-500 focus:outline-none max-w-[220px]"
            >
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  Jogo: {g.title}
                </option>
              ))}
            </select>
          )}

          <select
            value={platformKey}
            onChange={(e) => {
              setPlatformKey(e.target.value as PlatformMappingKey);
              setListeningTargetId(null);
            }}
            aria-label="Selecionar layout da plataforma original"
            className="rounded-lg border border-blue-500/30 bg-[#0B0F17] px-3 py-1.5 text-xs font-medium text-blue-300 focus:border-blue-500 focus:outline-none"
          >
            {Object.values(PLATFORM_CONTROLLER_SPECS).map((spec) => (
              <option key={spec.key} value={spec.key}>
                {spec.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleResetPlatform}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0E131E] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/5 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Restaurar Padrão</span>
          </button>
        </div>
      </div>

      {/* Listening / Remapped Live Banner */}
      {listeningTargetId && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-amber-200">
            <Sparkles className="h-4 w-4 text-amber-400 animate-pulse shrink-0" aria-hidden="true" />
            <span>
              <strong>Modo de Remapeamento Ativo:</strong> pressione qualquer botão ou mova o analógico do seu controle para atribuir a{' '}
              <strong className="text-white">
                {platformSpec.controls.find((c) => c.id === listeningTargetId)?.label}
              </strong>{' '}
              (ou clique em um botão do controle à esquerda).
            </span>
          </div>
          <button
            type="button"
            onClick={() => setListeningTargetId(null)}
            className="rounded border border-amber-400/40 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20"
          >
            Cancelar (ESC)
          </button>
        </div>
      )}

      {!listeningTargetId && lastRemappedNotice && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
          Mapeamento atualizado em tempo real: <strong>{lastRemappedNotice}</strong>
        </div>
      )}

      {/* Visual Dual-Controller Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-11 gap-4 items-stretch">
        {/* LEFT: Physical PC Controller SVG */}
        <div className="lg:col-span-5 rounded-xl border border-white/8 bg-[#0B0F17] p-4 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-200">
                1. Controle Conectado no PC
              </div>
              <div className="text-[11px] text-slate-400 font-mono truncate max-w-[270px]">
                {snapshot.id}
              </div>
            </div>
            <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-white/5 text-slate-300">
              {padBrand === 'playstation'
                ? 'PS4 / PS5'
                : padBrand === 'xbox'
                ? 'XInput'
                : padBrand === 'nintendo'
                ? 'Nintendo'
                : 'USB / HID'}
            </span>
          </div>

          {/* Physical Gamepad Interactive SVG */}
          <svg
            viewBox="0 0 420 260"
            className="w-full max-h-[250px] select-none"
            role="img"
            aria-label="Diagrama em tempo real do controle físico conectado"
          >
            {/* Triggers L2 / R2 */}
            <g
              className="cursor-pointer"
              onPointerDown={() => handlePhysicalInteract('btn_6', true)}
              onPointerUp={() => handlePhysicalInteract('btn_6', false)}
              onPointerLeave={() => handlePhysicalInteract('btn_6', false)}
            >
              <rect
                x="62"
                y="14"
                width="62"
                height="20"
                rx="6"
                fill={isPhysActive('btn_6') ? physActiveColor : '#161F30'}
                stroke={isPhysActive('btn_6') ? '#93C5FD' : '#334155'}
                strokeWidth="1.5"
              />
              <text x="93" y="28" textAnchor="middle" fill="#E2E8F0" fontSize="10" fontWeight="600">
                {physicalFaceNames.l2} {snapshot.triggers[0] > 0.05 ? `${Math.round(snapshot.triggers[0] * 100)}%` : ''}
              </text>
            </g>

            <g
              className="cursor-pointer"
              onPointerDown={() => handlePhysicalInteract('btn_7', true)}
              onPointerUp={() => handlePhysicalInteract('btn_7', false)}
              onPointerLeave={() => handlePhysicalInteract('btn_7', false)}
            >
              <rect
                x="296"
                y="14"
                width="62"
                height="20"
                rx="6"
                fill={isPhysActive('btn_7') ? physActiveColor : '#161F30'}
                stroke={isPhysActive('btn_7') ? '#93C5FD' : '#334155'}
                strokeWidth="1.5"
              />
              <text x="327" y="28" textAnchor="middle" fill="#E2E8F0" fontSize="10" fontWeight="600">
                {physicalFaceNames.r2} {snapshot.triggers[1] > 0.05 ? `${Math.round(snapshot.triggers[1] * 100)}%` : ''}
              </text>
            </g>

            {/* Bumpers L1 / R1 */}
            <g
              className="cursor-pointer"
              onPointerDown={() => handlePhysicalInteract('btn_4', true)}
              onPointerUp={() => handlePhysicalInteract('btn_4', false)}
              onPointerLeave={() => handlePhysicalInteract('btn_4', false)}
            >
              <rect
                x="56"
                y="40"
                width="74"
                height="18"
                rx="7"
                fill={isPhysActive('btn_4') ? physActiveColor : '#1E293B'}
                stroke={isPhysActive('btn_4') ? '#93C5FD' : '#475569'}
                strokeWidth="1.5"
              />
              <text x="93" y="53" textAnchor="middle" fill="#E2E8F0" fontSize="10" fontWeight="600">
                {physicalFaceNames.l1}
              </text>
            </g>

            <g
              className="cursor-pointer"
              onPointerDown={() => handlePhysicalInteract('btn_5', true)}
              onPointerUp={() => handlePhysicalInteract('btn_5', false)}
              onPointerLeave={() => handlePhysicalInteract('btn_5', false)}
            >
              <rect
                x="290"
                y="40"
                width="74"
                height="18"
                rx="7"
                fill={isPhysActive('btn_5') ? physActiveColor : '#1E293B'}
                stroke={isPhysActive('btn_5') ? '#93C5FD' : '#475569'}
                strokeWidth="1.5"
              />
              <text x="327" y="53" textAnchor="middle" fill="#E2E8F0" fontSize="10" fontWeight="600">
                {physicalFaceNames.r1}
              </text>
            </g>

            {/* Main Controller Body */}
            <path
              d="M 85 62 C 55 62, 34 88, 28 148 C 22 204, 42 238, 68 238 C 92 238, 108 198, 128 182 L 292 182 C 312 198, 328 238, 352 238 C 378 238, 398 204, 392 148 C 386 88, 365 62, 335 62 Z"
              fill="#141C2B"
              stroke="#2C3A52"
              strokeWidth="2"
            />

            {/* D-Pad */}
            <g>
              <rect
                x="84"
                y="90"
                width="24"
                height="24"
                rx="4"
                className="cursor-pointer"
                fill={isPhysActive('btn_12') ? physActiveColor : '#1E293B'}
                stroke={isPhysActive('btn_12') ? '#93C5FD' : '#475569'}
                onPointerDown={() => handlePhysicalInteract('btn_12', true)}
                onPointerUp={() => handlePhysicalInteract('btn_12', false)}
                onPointerLeave={() => handlePhysicalInteract('btn_12', false)}
              />
              <text x="96" y="106" textAnchor="middle" fill="#E2E8F0" fontSize="11" className="pointer-events-none">↑</text>

              <rect
                x="84"
                y="138"
                width="24"
                height="24"
                rx="4"
                className="cursor-pointer"
                fill={isPhysActive('btn_13') ? physActiveColor : '#1E293B'}
                stroke={isPhysActive('btn_13') ? '#93C5FD' : '#475569'}
                onPointerDown={() => handlePhysicalInteract('btn_13', true)}
                onPointerUp={() => handlePhysicalInteract('btn_13', false)}
                onPointerLeave={() => handlePhysicalInteract('btn_13', false)}
              />
              <text x="96" y="154" textAnchor="middle" fill="#E2E8F0" fontSize="11" className="pointer-events-none">↓</text>

              <rect
                x="60"
                y="114"
                width="24"
                height="24"
                rx="4"
                className="cursor-pointer"
                fill={isPhysActive('btn_14') ? physActiveColor : '#1E293B'}
                stroke={isPhysActive('btn_14') ? '#93C5FD' : '#475569'}
                onPointerDown={() => handlePhysicalInteract('btn_14', true)}
                onPointerUp={() => handlePhysicalInteract('btn_14', false)}
                onPointerLeave={() => handlePhysicalInteract('btn_14', false)}
              />
              <text x="72" y="130" textAnchor="middle" fill="#E2E8F0" fontSize="11" className="pointer-events-none">←</text>

              <rect
                x="108"
                y="114"
                width="24"
                height="24"
                rx="4"
                className="cursor-pointer"
                fill={isPhysActive('btn_15') ? physActiveColor : '#1E293B'}
                stroke={isPhysActive('btn_15') ? '#93C5FD' : '#475569'}
                onPointerDown={() => handlePhysicalInteract('btn_15', true)}
                onPointerUp={() => handlePhysicalInteract('btn_15', false)}
                onPointerLeave={() => handlePhysicalInteract('btn_15', false)}
              />
              <text x="120" y="130" textAnchor="middle" fill="#E2E8F0" fontSize="11" className="pointer-events-none">→</text>
              <rect x="84" y="114" width="24" height="24" fill="#182234" />
            </g>

            {/* Select / Home / Start */}
            <g
              className="cursor-pointer"
              onPointerDown={() => handlePhysicalInteract('btn_8', true)}
              onPointerUp={() => handlePhysicalInteract('btn_8', false)}
              onPointerLeave={() => handlePhysicalInteract('btn_8', false)}
            >
              <rect
                x="154"
                y="94"
                width="34"
                height="16"
                rx="6"
                fill={isPhysActive('btn_8') ? physActiveColor : '#1E293B'}
                stroke={isPhysActive('btn_8') ? '#93C5FD' : '#475569'}
              />
              <text x="171" y="105" textAnchor="middle" fill="#CBD5E1" fontSize="8" fontWeight="600">
                {physicalFaceNames.sel}
              </text>
            </g>

            <g
              className="cursor-pointer"
              onPointerDown={() => handlePhysicalInteract('btn_16', true)}
              onPointerUp={() => handlePhysicalInteract('btn_16', false)}
              onPointerLeave={() => handlePhysicalInteract('btn_16', false)}
            >
              <circle
                cx="210"
                cy="118"
                r="12"
                fill={isPhysActive('btn_16') ? physActiveColor : '#1E293B'}
                stroke={isPhysActive('btn_16') ? '#93C5FD' : '#475569'}
                strokeWidth="1.5"
              />
              <text x="210" y="121" textAnchor="middle" fill="#E2E8F0" fontSize="8" fontWeight="700">
                HOME
              </text>
            </g>

            <g
              className="cursor-pointer"
              onPointerDown={() => handlePhysicalInteract('btn_9', true)}
              onPointerUp={() => handlePhysicalInteract('btn_9', false)}
              onPointerLeave={() => handlePhysicalInteract('btn_9', false)}
            >
              <rect
                x="232"
                y="94"
                width="34"
                height="16"
                rx="6"
                fill={isPhysActive('btn_9') ? physActiveColor : '#1E293B'}
                stroke={isPhysActive('btn_9') ? '#93C5FD' : '#475569'}
              />
              <text x="249" y="105" textAnchor="middle" fill="#CBD5E1" fontSize="8" fontWeight="600">
                {physicalFaceNames.sta}
              </text>
            </g>

            {/* Left Stick + L3 */}
            <g
              className="cursor-pointer"
              onPointerDown={() => handlePhysicalInteract('btn_10', true)}
              onPointerUp={() => handlePhysicalInteract('btn_10', false)}
              onPointerLeave={() => handlePhysicalInteract('btn_10', false)}
            >
              <circle
                cx="154"
                cy="158"
                r="24"
                fill="#0D131F"
                stroke={
                  isPhysActive('btn_10') ||
                  isPhysActive('lstick_up') ||
                  isPhysActive('lstick_down') ||
                  isPhysActive('lstick_left') ||
                  isPhysActive('lstick_right')
                    ? physActiveColor
                    : '#334155'
                }
                strokeWidth="2"
              />
              <circle
                cx={154 + snapshot.lStick[0] * 14}
                cy={158 + snapshot.lStick[1] * 14}
                r="11"
                fill={isPhysActive('btn_10') ? physActiveColor : '#253349'}
                stroke="#60A5FA"
                strokeWidth="1.5"
              />
              <text x="154" y="196" textAnchor="middle" fill="#64748B" fontSize="9">
                L-Stick
              </text>
            </g>

            {/* Right Stick + R3 */}
            <g
              className="cursor-pointer"
              onPointerDown={() => handlePhysicalInteract('btn_11', true)}
              onPointerUp={() => handlePhysicalInteract('btn_11', false)}
              onPointerLeave={() => handlePhysicalInteract('btn_11', false)}
            >
              <circle
                cx="266"
                cy="158"
                r="24"
                fill="#0D131F"
                stroke={
                  isPhysActive('btn_11') ||
                  isPhysActive('rstick_up') ||
                  isPhysActive('rstick_down') ||
                  isPhysActive('rstick_left') ||
                  isPhysActive('rstick_right')
                    ? physActiveColor
                    : '#334155'
                }
                strokeWidth="2"
              />
              <circle
                cx={266 + snapshot.rStick[0] * 14}
                cy={158 + snapshot.rStick[1] * 14}
                r="11"
                fill={isPhysActive('btn_11') ? physActiveColor : '#253349'}
                stroke="#60A5FA"
                strokeWidth="1.5"
              />
              <text x="266" y="196" textAnchor="middle" fill="#64748B" fontSize="9">
                R-Stick
              </text>
            </g>

            {/* Face Buttons (Top=btn_3, Right=btn_1, Bottom=btn_0, Left=btn_2) */}
            {[
              { code: 'btn_3' as PhysicalInputCode, cx: 324, cy: 94, label: physicalFaceNames.b3 },
              { code: 'btn_1' as PhysicalInputCode, cx: 350, cy: 120, label: physicalFaceNames.b1 },
              { code: 'btn_0' as PhysicalInputCode, cx: 324, cy: 146, label: physicalFaceNames.b0 },
              { code: 'btn_2' as PhysicalInputCode, cx: 298, cy: 120, label: physicalFaceNames.b2 },
            ].map((b) => (
              <g
                key={b.code}
                className="cursor-pointer"
                onPointerDown={() => handlePhysicalInteract(b.code, true)}
                onPointerUp={() => handlePhysicalInteract(b.code, false)}
                onPointerLeave={() => handlePhysicalInteract(b.code, false)}
              >
                <circle
                  cx={b.cx}
                  cy={b.cy}
                  r="13"
                  fill={isPhysActive(b.code) ? physActiveColor : '#1E293B'}
                  stroke={isPhysActive(b.code) ? '#93C5FD' : '#475569'}
                  strokeWidth="1.5"
                />
                <text
                  x={b.cx}
                  y={b.cy + 4}
                  textAnchor="middle"
                  fill="#F8FAFC"
                  fontSize="11"
                  fontWeight="700"
                  className="pointer-events-none"
                >
                  {b.label}
                </text>
              </g>
            ))}
          </svg>

          {/* Live Pressed Strip */}
          <div className="rounded-lg border border-white/8 bg-[#0E131E] px-3 py-2 min-h-[38px] flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-500 mr-1">Pressionado agora:</span>
            {activeLabelsList.length === 0 ? (
              <span className="text-[11px] text-slate-600">Nenhuma tecla ativa</span>
            ) : (
              activeLabelsList.map((lbl) => (
                <span
                  key={lbl}
                  className="rounded bg-blue-500/20 border border-blue-400/40 px-2 py-0.5 text-[11px] font-medium text-blue-200"
                >
                  {lbl}
                </span>
              ))
            )}
          </div>
        </div>

        {/* CENTER LINK */}
        <div className="hidden lg:flex lg:col-span-1 flex-col items-center justify-center gap-2 text-slate-500">
          <div className="h-12 w-px bg-white/10" />
          <div className="rounded-full border border-white/10 bg-[#0B0F17] p-2">
            <ArrowRight className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          </div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-center">
            Mapeia para
          </span>
          <div className="h-12 w-px bg-white/10" />
        </div>

        {/* RIGHT: Original Platform Visual Representation SVG (Clickable to Remap) */}
        <div className="lg:col-span-5 rounded-xl border border-white/8 bg-[#0B0F17] p-4 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-200">
                2. Plataforma Original: {platformSpec.title}
              </div>
              <div className="text-[11px] text-slate-400">{platformSpec.subtitle}</div>
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded px-2 py-0.5 shrink-0">
              <MousePointerClick className="h-3 w-3" aria-hidden="true" />
              Clique p/ remapear
            </span>
          </div>

          <PlatformVisualSvg
            platformKey={platformKey}
            platBtnProps={platBtnProps}
            activeColor={activeColor}
            listeningColor={listeningColor}
          />

          <div className="rounded-lg border border-white/8 bg-[#0E131E] px-3 py-2 min-h-[38px] flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-slate-500 mr-1">Saída no console:</span>
            {platformSpec.controls.filter(isPlatformControlActive).length === 0 ? (
              <span className="text-[11px] text-slate-600">
                Pressione no controle físico para ver acender no console original
              </span>
            ) : (
              platformSpec.controls
                .filter(isPlatformControlActive)
                .map((c) => (
                  <span
                    key={c.id}
                    className="rounded bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[11px] font-medium text-emerald-200"
                  >
                    {c.label}
                  </span>
                ))
            )}
          </div>
        </div>
      </div>

      {/* Real-time Interactive Remapping Table */}
      <div className="space-y-2.5 pt-2 border-t border-white/8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Tabela de Remapeamento em Tempo Real — {platformSpec.title}
          </h3>
          <span className="text-[11px] text-slate-500">
            Clique em qualquer comando abaixo e pressione o botão desejado no seu controle
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
          {platformSpec.controls.map((ctrl) => {
            const effectiveCode = getEffectiveInput(ctrl);
            const isCustom = Boolean(customMap[ctrl.id]);
            const isListening = listeningTargetId === ctrl.id;
            const isActive = isPlatformControlActive(ctrl);

            return (
              <button
                key={ctrl.id}
                type="button"
                onClick={() =>
                  setListeningTargetId((curr) => (curr === ctrl.id ? null : ctrl.id))
                }
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                  isListening
                    ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                    : isActive
                    ? 'border-emerald-400 bg-emerald-500/15 text-emerald-100'
                    : 'border-white/8 bg-[#0B0F17] text-slate-200 hover:border-white/20 hover:bg-white/5'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate">{ctrl.label}</div>
                  <div className="text-[10px] text-slate-500">
                    {isListening
                      ? 'Pressione no controle...'
                      : isCustom
                      ? 'Personalizado'
                      : 'Padrão automático'}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-mono ${
                    isListening
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : isActive
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : isCustom
                      ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                      : 'bg-white/5 text-slate-300'
                  }`}
                >
                  {isListening
                    ? '...'
                    : formatPhysicalInputLabel(effectiveCode, padBrand)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

interface PlatformBtnState {
  active: boolean;
  isListening: boolean;
  onClick: () => void;
  title: string;
}

function PlatformVisualSvg({
  platformKey,
  platBtnProps,
  activeColor,
  listeningColor,
}: {
  platformKey: PlatformMappingKey;
  platBtnProps: (id: string) => PlatformBtnState;
  activeColor: string;
  listeningColor: string;
}) {
  const fillFor = (s: PlatformBtnState, base = '#1E293B') =>
    s.isListening ? listeningColor : s.active ? activeColor : base;
  const strokeFor = (s: PlatformBtnState, base = '#475569') =>
    s.isListening ? '#FDE68A' : s.active ? '#6EE7B7' : base;

  if (platformKey === 'wii_sideways') {
    const up = platBtnProps('dpad_up');
    const down = platBtnProps('dpad_down');
    const left = platBtnProps('dpad_left');
    const right = platBtnProps('dpad_right');
    const minus = platBtnProps('minus');
    const home = platBtnProps('home');
    const plus = platBtnProps('plus');
    const b1 = platBtnProps('btn_1');
    const b2 = platBtnProps('btn_2');
    const bA = platBtnProps('btn_a');
    const bB = platBtnProps('btn_b');
    const shake = platBtnProps('shake');

    return (
      <svg viewBox="0 0 420 260" className="w-full max-h-[250px] select-none" role="img" aria-label="Wii Remote Horizontal">
        {/* Horizontal Wiimote Body */}
        <rect x="26" y="70" width="368" height="108" rx="22" fill="#182235" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="2" />
        {/* Speaker grill */}
        <circle cx="176" cy="112" r="2" fill="#475569" />
        <circle cx="186" cy="112" r="2" fill="#475569" />
        <circle cx="176" cy="124" r="2" fill="#475569" />
        <circle cx="186" cy="124" r="2" fill="#475569" />
        <circle cx="176" cy="136" r="2" fill="#475569" />
        <circle cx="186" cy="136" r="2" fill="#475569" />

        {/* D-Pad Left */}
        <g className="cursor-pointer" onClick={up.onClick}><title>{up.title}</title>
          <rect x="74" y="88" width="22" height="22" rx="4" fill={fillFor(up)} stroke={strokeFor(up)} />
          <text x="85" y="103" textAnchor="middle" fill="#F8FAFC" fontSize="11">↑</text>
        </g>
        <g className="cursor-pointer" onClick={down.onClick}><title>{down.title}</title>
          <rect x="74" y="136" width="22" height="22" rx="4" fill={fillFor(down)} stroke={strokeFor(down)} />
          <text x="85" y="151" textAnchor="middle" fill="#F8FAFC" fontSize="11">↓</text>
        </g>
        <g className="cursor-pointer" onClick={left.onClick}><title>{left.title}</title>
          <rect x="52" y="112" width="22" height="22" rx="4" fill={fillFor(left)} stroke={strokeFor(left)} />
          <text x="63" y="127" textAnchor="middle" fill="#F8FAFC" fontSize="11">←</text>
        </g>
        <g className="cursor-pointer" onClick={right.onClick}><title>{right.title}</title>
          <rect x="96" y="112" width="22" height="22" rx="4" fill={fillFor(right)} stroke={strokeFor(right)} />
          <text x="107" y="127" textAnchor="middle" fill="#F8FAFC" fontSize="11">→</text>
        </g>

        {/* A & B Trigger */}
        <g className="cursor-pointer" onClick={bA.onClick}><title>{bA.title}</title>
          <circle cx="144" cy="124" r="14" fill={fillFor(bA)} stroke={strokeFor(bA)} strokeWidth="1.5" />
          <text x="144" y="128" textAnchor="middle" fill="#F8FAFC" fontSize="11" fontWeight="700">A</text>
        </g>
        <g className="cursor-pointer" onClick={bB.onClick}><title>{bB.title}</title>
          <rect x="114" y="34" width="62" height="24" rx="7" fill={fillFor(bB)} stroke={strokeFor(bB)} strokeWidth="1.5" />
          <text x="145" y="50" textAnchor="middle" fill="#F8FAFC" fontSize="10" fontWeight="700">Gatilho B</text>
        </g>

        {/* Minus / Home / Plus */}
        <g className="cursor-pointer" onClick={minus.onClick}><title>{minus.title}</title>
          <circle cx="222" cy="100" r="10" fill={fillFor(minus)} stroke={strokeFor(minus)} />
          <text x="222" y="104" textAnchor="middle" fill="#F8FAFC" fontSize="12" fontWeight="700">−</text>
        </g>
        <g className="cursor-pointer" onClick={home.onClick}><title>{home.title}</title>
          <circle cx="222" cy="124" r="10" fill={fillFor(home)} stroke={strokeFor(home)} />
          <text x="222" y="127" textAnchor="middle" fill="#38BDF8" fontSize="9" fontWeight="700">⌂</text>
        </g>
        <g className="cursor-pointer" onClick={plus.onClick}><title>{plus.title}</title>
          <circle cx="222" cy="148" r="10" fill={fillFor(plus)} stroke={strokeFor(plus)} />
          <text x="222" y="152" textAnchor="middle" fill="#F8FAFC" fontSize="12" fontWeight="700">+</text>
        </g>

        {/* Buttons 1 and 2 */}
        <g className="cursor-pointer" onClick={b1.onClick}><title>{b1.title}</title>
          <circle cx="294" cy="124" r="18" fill={fillFor(b1)} stroke={strokeFor(b1)} strokeWidth="2" />
          <text x="294" y="129" textAnchor="middle" fill="#F8FAFC" fontSize="14" fontWeight="700">1</text>
        </g>
        <g className="cursor-pointer" onClick={b2.onClick}><title>{b2.title}</title>
          <circle cx="348" cy="124" r="18" fill={fillFor(b2)} stroke={strokeFor(b2)} strokeWidth="2" />
          <text x="348" y="129" textAnchor="middle" fill="#F8FAFC" fontSize="14" fontWeight="700">2</text>
        </g>

        {/* Shake Pill */}
        <g className="cursor-pointer" onClick={shake.onClick}><title>{shake.title}</title>
          <rect x="242" y="34" width="124" height="24" rx="8" fill={fillFor(shake, '#162033')} stroke={strokeFor(shake, '#38BDF8')} strokeWidth="1.5" />
          <text x="304" y="50" textAnchor="middle" fill="#E0F2FE" fontSize="10" fontWeight="700">
            Sacudir (Giro / Spin)
          </text>
        </g>

        {/* Player LEDs */}
        <rect x="372" y="106" width="5" height="5" rx="1" fill="#38BDF8" />
        <rect x="372" y="116" width="5" height="5" rx="1" fill="#334155" />
        <rect x="372" y="126" width="5" height="5" rx="1" fill="#334155" />
        <rect x="372" y="136" width="5" height="5" rx="1" fill="#334155" />

        <text x="210" y="212" textAnchor="middle" fill="#94A3B8" fontSize="10">
          Modo Sideways Ativo — 2 = Pular • 1 = Correr • Shake = Girar
        </text>
      </svg>
    );
  }

  if (platformKey === 'wii_nunchuk') {
    const stick = platBtnProps('nunchuk_up');
    const cBtn = platBtnProps('nunchuk_c');
    const zBtn = platBtnProps('nunchuk_z');
    const bA = platBtnProps('btn_a');
    const bB = platBtnProps('btn_b');
    const dUp = platBtnProps('dpad_up');
    const minus = platBtnProps('minus');
    const plus = platBtnProps('plus');
    const b1 = platBtnProps('btn_1');
    const b2 = platBtnProps('btn_2');
    const shake = platBtnProps('shake');

    return (
      <svg viewBox="0 0 420 260" className="w-full max-h-[250px] select-none" role="img" aria-label="Wii Remote e Nunchuk">
        {/* Cable */}
        <path d="M 122 225 C 122 252, 290 252, 290 225" fill="none" stroke="#334155" strokeWidth="3" />
        {/* Nunchuk */}
        <rect x="76" y="42" width="92" height="184" rx="34" fill="#182235" stroke="#38BDF8" strokeOpacity="0.4" strokeWidth="2" />
        <g className="cursor-pointer" onClick={stick.onClick}><title>{stick.title}</title>
          <circle cx="122" cy="92" r="24" fill={fillFor(stick, '#0E1524')} stroke={strokeFor(stick)} strokeWidth="2" />
          <text x="122" y="96" textAnchor="middle" fill="#E2E8F0" fontSize="10" fontWeight="700">STICK</text>
        </g>
        <g className="cursor-pointer" onClick={cBtn.onClick}><title>{cBtn.title}</title>
          <ellipse cx="122" cy="144" rx="18" ry="11" fill={fillFor(cBtn)} stroke={strokeFor(cBtn)} />
          <text x="122" y="148" textAnchor="middle" fill="#F8FAFC" fontSize="11" fontWeight="700">C</text>
        </g>
        <g className="cursor-pointer" onClick={zBtn.onClick}><title>{zBtn.title}</title>
          <rect x="98" y="168" width="48" height="22" rx="7" fill={fillFor(zBtn)} stroke={strokeFor(zBtn)} />
          <text x="122" y="183" textAnchor="middle" fill="#F8FAFC" fontSize="11" fontWeight="700">Z</text>
        </g>

        {/* Vertical Wiimote */}
        <rect x="248" y="24" width="84" height="202" rx="16" fill="#182235" stroke="#38BDF8" strokeOpacity="0.45" strokeWidth="2" />
        <g className="cursor-pointer" onClick={dUp.onClick}><title>{dUp.title}</title>
          <rect x="278" y="42" width="24" height="24" rx="4" fill={fillFor(dUp)} stroke={strokeFor(dUp)} />
          <text x="290" y="58" textAnchor="middle" fill="#F8FAFC" fontSize="10">D-Pad</text>
        </g>
        <g className="cursor-pointer" onClick={bA.onClick}><title>{bA.title}</title>
          <circle cx="290" cy="92" r="15" fill={fillFor(bA)} stroke={strokeFor(bA)} strokeWidth="1.5" />
          <text x="290" y="96" textAnchor="middle" fill="#F8FAFC" fontSize="12" fontWeight="700">A</text>
        </g>
        <g className="cursor-pointer" onClick={bB.onClick}><title>{bB.title}</title>
          <rect x="344" y="76" width="52" height="26" rx="7" fill={fillFor(bB)} stroke={strokeFor(bB)} />
          <text x="370" y="93" textAnchor="middle" fill="#F8FAFC" fontSize="10" fontWeight="700">Trás B</text>
        </g>
        <g className="cursor-pointer" onClick={minus.onClick}><title>{minus.title}</title>
          <circle cx="268" cy="126" r="9" fill={fillFor(minus)} stroke={strokeFor(minus)} />
          <text x="268" y="130" textAnchor="middle" fill="#F8FAFC" fontSize="11">−</text>
        </g>
        <g className="cursor-pointer" onClick={plus.onClick}><title>{plus.title}</title>
          <circle cx="312" cy="126" r="9" fill={fillFor(plus)} stroke={strokeFor(plus)} />
          <text x="312" y="130" textAnchor="middle" fill="#F8FAFC" fontSize="11">+</text>
        </g>
        <g className="cursor-pointer" onClick={b1.onClick}><title>{b1.title}</title>
          <circle cx="290" cy="158" r="12" fill={fillFor(b1)} stroke={strokeFor(b1)} />
          <text x="290" y="162" textAnchor="middle" fill="#F8FAFC" fontSize="11" fontWeight="700">1</text>
        </g>
        <g className="cursor-pointer" onClick={b2.onClick}><title>{b2.title}</title>
          <circle cx="290" cy="190" r="12" fill={fillFor(b2)} stroke={strokeFor(b2)} />
          <text x="290" y="194" textAnchor="middle" fill="#F8FAFC" fontSize="11" fontWeight="700">2</text>
        </g>
        <g className="cursor-pointer" onClick={shake.onClick}><title>{shake.title}</title>
          <rect x="344" y="114" width="56" height="24" rx="7" fill={fillFor(shake)} stroke={strokeFor(shake)} />
          <text x="372" y="130" textAnchor="middle" fill="#E0F2FE" fontSize="10" fontWeight="700">Shake</text>
        </g>
      </svg>
    );
  }

  if (platformKey === 'gamecube') {
    const bA = platBtnProps('btn_a');
    const bB = platBtnProps('btn_b');
    const bX = platBtnProps('btn_x');
    const bY = platBtnProps('btn_y');
    const bZ = platBtnProps('btn_z');
    const tL = platBtnProps('trig_l');
    const tR = platBtnProps('trig_r');
    const start = platBtnProps('start');
    const stick = platBtnProps('stick_up');
    const cstick = platBtnProps('cstick_up');
    const dpad = platBtnProps('dpad_up');

    return (
      <svg viewBox="0 0 420 260" className="w-full max-h-[250px] select-none" role="img" aria-label="Controle GameCube">
        <g className="cursor-pointer" onClick={tL.onClick}><title>{tL.title}</title>
          <rect x="58" y="24" width="66" height="20" rx="7" fill={fillFor(tL)} stroke={strokeFor(tL)} />
          <text x="91" y="38" textAnchor="middle" fill="#F8FAFC" fontSize="10" fontWeight="700">L</text>
        </g>
        <g className="cursor-pointer" onClick={bZ.onClick}><title>{bZ.title}</title>
          <rect x="274" y="18" width="44" height="16" rx="5" fill={fillFor(bZ, '#312E81')} stroke={strokeFor(bZ, '#818CF8')} />
          <text x="296" y="30" textAnchor="middle" fill="#F8FAFC" fontSize="9" fontWeight="700">Z</text>
        </g>
        <g className="cursor-pointer" onClick={tR.onClick}><title>{tR.title}</title>
          <rect x="296" y="38" width="66" height="20" rx="7" fill={fillFor(tR)} stroke={strokeFor(tR)} />
          <text x="329" y="52" textAnchor="middle" fill="#F8FAFC" fontSize="10" fontWeight="700">R</text>
        </g>
        <path d="M 78 62 C 44 62, 26 108, 30 164 C 34 218, 56 238, 82 234 C 102 230, 118 184, 140 176 L 280 176 C 302 184, 318 230, 338 234 C 364 238, 386 218, 390 164 C 394 108, 376 62, 342 62 Z" fill="#1E1B4B" stroke="#6366F1" strokeOpacity="0.6" strokeWidth="2" />
        <g className="cursor-pointer" onClick={stick.onClick}><title>{stick.title}</title>
          <circle cx="102" cy="112" r="24" fill={fillFor(stick, '#0F172A')} stroke={strokeFor(stick)} strokeWidth="2" />
          <text x="102" y="116" textAnchor="middle" fill="#CBD5E1" fontSize="9" fontWeight="700">STICK</text>
        </g>
        <g className="cursor-pointer" onClick={dpad.onClick}><title>{dpad.title}</title>
          <rect x="134" y="152" width="32" height="32" rx="6" fill={fillFor(dpad)} stroke={strokeFor(dpad)} />
          <text x="150" y="172" textAnchor="middle" fill="#F8FAFC" fontSize="10">D-Pad</text>
        </g>
        <g className="cursor-pointer" onClick={start.onClick}><title>{start.title}</title>
          <circle cx="210" cy="114" r="12" fill={fillFor(start)} stroke={strokeFor(start)} />
          <text x="210" y="138" textAnchor="middle" fill="#94A3B8" fontSize="8">START</text>
        </g>
        <g className="cursor-pointer" onClick={cstick.onClick}><title>{cstick.title}</title>
          <circle cx="268" cy="166" r="18" fill={fillFor(cstick, '#854D0E')} stroke={strokeFor(cstick, '#FACC15')} strokeWidth="2" />
          <text x="268" y="170" textAnchor="middle" fill="#FEF08A" fontSize="9" fontWeight="700">C</text>
        </g>
        <g className="cursor-pointer" onClick={bA.onClick}><title>{bA.title}</title>
          <circle cx="316" cy="118" r="19" fill={fillFor(bA, '#065F46')} stroke={strokeFor(bA, '#34D399')} strokeWidth="2" />
          <text x="316" y="123" textAnchor="middle" fill="#F8FAFC" fontSize="14" fontWeight="800">A</text>
        </g>
        <g className="cursor-pointer" onClick={bB.onClick}><title>{bB.title}</title>
          <circle cx="282" cy="134" r="11" fill={fillFor(bB, '#7F1D1D')} stroke={strokeFor(bB, '#F87171')} strokeWidth="1.5" />
          <text x="282" y="138" textAnchor="middle" fill="#F8FAFC" fontSize="10" fontWeight="700">B</text>
        </g>
        <g className="cursor-pointer" onClick={bX.onClick}><title>{bX.title}</title>
          <ellipse cx="350" cy="118" rx="9" ry="15" fill={fillFor(bX)} stroke={strokeFor(bX)} />
          <text x="350" y="122" textAnchor="middle" fill="#F8FAFC" fontSize="10" fontWeight="700">X</text>
        </g>
        <g className="cursor-pointer" onClick={bY.onClick}><title>{bY.title}</title>
          <ellipse cx="316" cy="86" rx="15" ry="9" fill={fillFor(bY)} stroke={strokeFor(bY)} />
          <text x="316" y="90" textAnchor="middle" fill="#F8FAFC" fontSize="10" fontWeight="700">Y</text>
        </g>
      </svg>
    );
  }

  if (platformKey === 'snes' || platformKey === 'nds') {
    const bA = platBtnProps('btn_a');
    const bB = platBtnProps('btn_b');
    const bX = platBtnProps('btn_x');
    const bY = platBtnProps('btn_y');
    const bL = platBtnProps('btn_l');
    const bR = platBtnProps('btn_r');
    const sel = platBtnProps('select');
    const sta = platBtnProps('start');
    const dUp = platBtnProps('dpad_up');
    const dDown = platBtnProps('dpad_down');
    const dLeft = platBtnProps('dpad_left');
    const dRight = platBtnProps('dpad_right');

    return (
      <svg viewBox="0 0 420 260" className="w-full max-h-[250px] select-none" role="img" aria-label="Controle Super Nintendo">
        <g className="cursor-pointer" onClick={bL.onClick}><title>{bL.title}</title>
          <rect x="64" y="44" width="76" height="18" rx="8" fill={fillFor(bL)} stroke={strokeFor(bL)} />
          <text x="102" y="57" textAnchor="middle" fill="#F8FAFC" fontSize="10" fontWeight="700">L</text>
        </g>
        <g className="cursor-pointer" onClick={bR.onClick}><title>{bR.title}</title>
          <rect x="280" y="44" width="76" height="18" rx="8" fill={fillFor(bR)} stroke={strokeFor(bR)} />
          <text x="318" y="57" textAnchor="middle" fill="#F8FAFC" fontSize="10" fontWeight="700">R</text>
        </g>
        <rect x="36" y="64" width="348" height="148" rx="74" fill="#1E293B" stroke="#A855F7" strokeOpacity="0.45" strokeWidth="2" />
        <g className="cursor-pointer" onClick={dUp.onClick}><title>{dUp.title}</title><rect x="92" y="96" width="22" height="22" rx="3" fill={fillFor(dUp)} stroke={strokeFor(dUp)} /><text x="103" y="111" textAnchor="middle" fill="#FFF" fontSize="11">↑</text></g>
        <g className="cursor-pointer" onClick={dDown.onClick}><title>{dDown.title}</title><rect x="92" y="142" width="22" height="22" rx="3" fill={fillFor(dDown)} stroke={strokeFor(dDown)} /><text x="103" y="157" textAnchor="middle" fill="#FFF" fontSize="11">↓</text></g>
        <g className="cursor-pointer" onClick={dLeft.onClick}><title>{dLeft.title}</title><rect x="69" y="119" width="22" height="22" rx="3" fill={fillFor(dLeft)} stroke={strokeFor(dLeft)} /><text x="80" y="134" textAnchor="middle" fill="#FFF" fontSize="11">←</text></g>
        <g className="cursor-pointer" onClick={dRight.onClick}><title>{dRight.title}</title><rect x="115" y="119" width="22" height="22" rx="3" fill={fillFor(dRight)} stroke={strokeFor(dRight)} /><text x="126" y="134" textAnchor="middle" fill="#FFF" fontSize="11">→</text></g>
        <g className="cursor-pointer" onClick={sel.onClick}><title>{sel.title}</title>
          <rect x="164" y="140" width="36" height="14" rx="6" transform="rotate(-25 182 147)" fill={fillFor(sel)} stroke={strokeFor(sel)} />
          <text x="182" y="168" textAnchor="middle" fill="#94A3B8" fontSize="8">SELECT</text>
        </g>
        <g className="cursor-pointer" onClick={sta.onClick}><title>{sta.title}</title>
          <rect x="216" y="140" width="36" height="14" rx="6" transform="rotate(-25 234 147)" fill={fillFor(sta)} stroke={strokeFor(sta)} />
          <text x="234" y="168" textAnchor="middle" fill="#94A3B8" fontSize="8">START</text>
        </g>
        {[
          { s: bX, cx: 318, cy: 98, lbl: 'X', col: '#4F46E5' },
          { s: bA, cx: 348, cy: 128, lbl: 'A', col: '#B91C1C' },
          { s: bB, cx: 318, cy: 158, lbl: 'B', col: '#CA8A04' },
          { s: bY, cx: 288, cy: 128, lbl: 'Y', col: '#15803D' },
        ].map((btn) => (
          <g key={btn.lbl} className="cursor-pointer" onClick={btn.s.onClick}><title>{btn.s.title}</title>
            <circle cx={btn.cx} cy={btn.cy} r="15" fill={fillFor(btn.s, btn.col)} stroke={strokeFor(btn.s)} strokeWidth="1.5" />
            <text x={btn.cx} y={btn.cy + 4} textAnchor="middle" fill="#FFF" fontSize="12" fontWeight="700">{btn.lbl}</text>
          </g>
        ))}
      </svg>
    );
  }

  if (platformKey === 'n64') {
    const bA = platBtnProps('btn_a');
    const bB = platBtnProps('btn_b');
    const bZ = platBtnProps('btn_z');
    const bL = platBtnProps('btn_l');
    const bR = platBtnProps('btn_r');
    const start = platBtnProps('start');
    const stick = platBtnProps('stick_up');
    const cU = platBtnProps('c_up');
    const cD = platBtnProps('c_down');
    const cL = platBtnProps('c_left');
    const cR = platBtnProps('c_right');

    return (
      <svg viewBox="0 0 420 260" className="w-full max-h-[250px] select-none" role="img" aria-label="Controle Nintendo 64">
        <g className="cursor-pointer" onClick={bL.onClick}><title>{bL.title}</title><rect x="64" y="28" width="66" height="18" rx="6" fill={fillFor(bL)} stroke={strokeFor(bL)} /><text x="97" y="41" textAnchor="middle" fill="#FFF" fontSize="10">L</text></g>
        <g className="cursor-pointer" onClick={bR.onClick}><title>{bR.title}</title><rect x="290" y="28" width="66" height="18" rx="6" fill={fillFor(bR)} stroke={strokeFor(bR)} /><text x="323" y="41" textAnchor="middle" fill="#FFF" fontSize="10">R</text></g>
        <path d="M 60 52 L 360 52 L 372 178 C 372 214, 340 218, 330 182 L 304 148 L 246 148 L 234 230 C 232 248, 188 248, 186 230 L 174 148 L 116 148 L 90 182 C 80 218, 48 214, 48 178 Z" fill="#1E293B" stroke="#F59E0B" strokeOpacity="0.5" strokeWidth="2" />
        <g className="cursor-pointer" onClick={start.onClick}><title>{start.title}</title><circle cx="210" cy="96" r="13" fill={fillFor(start, '#991B1B')} stroke={strokeFor(start)} /><text x="210" y="100" textAnchor="middle" fill="#FFF" fontSize="9" fontWeight="700">S</text></g>
        <g className="cursor-pointer" onClick={stick.onClick}><title>{stick.title}</title><circle cx="210" cy="166" r="22" fill={fillFor(stick, '#0F172A')} stroke={strokeFor(stick)} strokeWidth="2" /><text x="210" y="170" textAnchor="middle" fill="#CBD5E1" fontSize="9">STICK</text></g>
        <g className="cursor-pointer" onClick={bZ.onClick}><title>{bZ.title}</title><rect x="184" y="202" width="52" height="18" rx="6" fill={fillFor(bZ)} stroke={strokeFor(bZ)} /><text x="210" y="215" textAnchor="middle" fill="#FFF" fontSize="10" fontWeight="700">Z</text></g>
        <g className="cursor-pointer" onClick={bB.onClick}><title>{bB.title}</title><circle cx="282" cy="116" r="14" fill={fillFor(bB, '#166534')} stroke={strokeFor(bB)} /><text x="282" y="120" textAnchor="middle" fill="#FFF" fontSize="12" fontWeight="700">B</text></g>
        <g className="cursor-pointer" onClick={bA.onClick}><title>{bA.title}</title><circle cx="304" cy="142" r="14" fill={fillFor(bA, '#1D4ED8')} stroke={strokeFor(bA)} /><text x="304" y="146" textAnchor="middle" fill="#FFF" fontSize="12" fontWeight="700">A</text></g>
        {[
          { s: cU, cx: 332, cy: 78, lbl: 'C↑' },
          { s: cD, cx: 332, cy: 112, lbl: 'C↓' },
          { s: cL, cx: 314, cy: 95, lbl: 'C←' },
          { s: cR, cx: 350, cy: 95, lbl: 'C→' },
        ].map((c) => (
          <g key={c.lbl} className="cursor-pointer" onClick={c.s.onClick}><title>{c.s.title}</title>
            <circle cx={c.cx} cy={c.cy} r="9" fill={fillFor(c.s, '#A16207')} stroke={strokeFor(c.s, '#FACC15')} />
            <text x={c.cx} y={c.cy + 3} textAnchor="middle" fill="#FEF08A" fontSize="8" fontWeight="700">{c.lbl}</text>
          </g>
        ))}
      </svg>
    );
  }

  // DualShock / PSP / MegaDrive / Dreamcast / Switch / Xbox360 unified clean silhouette with platform-specific face labels
  const isPs = platformKey === 'playstation' || platformKey === 'psp';
  const isMd = platformKey === 'megadrive';
  const faceSpec = isPs
    ? [
        { id: 'triangle', cx: 324, cy: 94, lbl: '△', base: '#065F46' },
        { id: 'circle', cx: 350, cy: 120, lbl: '○', base: '#991B1B' },
        { id: 'cross', cx: 324, cy: 146, lbl: '✕', base: '#1E40AF' },
        { id: 'square', cx: 298, cy: 120, lbl: '□', base: '#86198F' },
      ]
    : isMd
    ? [
        { id: 'btn_y', cx: 324, cy: 94, lbl: 'Y', base: '#1E293B' },
        { id: 'btn_c', cx: 352, cy: 116, lbl: 'C', base: '#1E293B' },
        { id: 'btn_b', cx: 322, cy: 132, lbl: 'B', base: '#1E293B' },
        { id: 'btn_a', cx: 292, cy: 146, lbl: 'A', base: '#1E293B' },
      ]
    : platformKey === 'switch'
    ? [
        { id: 'btn_x', cx: 324, cy: 94, lbl: 'X', base: '#1E293B' },
        { id: 'btn_a', cx: 350, cy: 120, lbl: 'A', base: '#1E293B' },
        { id: 'btn_b', cx: 324, cy: 146, lbl: 'B', base: '#1E293B' },
        { id: 'btn_y', cx: 298, cy: 120, lbl: 'Y', base: '#1E293B' },
      ]
    : [
        { id: 'btn_y', cx: 324, cy: 94, lbl: 'Y', base: '#854D0E' },
        { id: 'btn_b', cx: 350, cy: 120, lbl: 'B', base: '#991B1B' },
        { id: 'btn_a', cx: 324, cy: 146, lbl: 'A', base: '#166534' },
        { id: 'btn_x', cx: 298, cy: 120, lbl: 'X', base: '#1E40AF' },
      ];

  const l1Id = isPs ? 'l1' : platformKey === 'switch' ? 'l' : platformKey === 'xbox360' ? 'lb' : platformKey === 'megadrive' ? 'btn_x' : 'trig_l';
  const r1Id = isPs ? 'r1' : platformKey === 'switch' ? 'r' : platformKey === 'xbox360' ? 'rb' : platformKey === 'megadrive' ? 'btn_z' : 'trig_r';
  const selId = platformKey === 'switch' ? 'minus' : platformKey === 'xbox360' ? 'back' : platformKey === 'megadrive' ? 'mode' : 'select';
  const staId = platformKey === 'switch' ? 'plus' : 'start';

  const sL1 = platBtnProps(l1Id);
  const sR1 = platBtnProps(r1Id);
  const sSel = platBtnProps(selId);
  const sSta = platBtnProps(staId);
  const sUp = platBtnProps('dpad_up');
  const sDown = platBtnProps('dpad_down');
  const sLeft = platBtnProps('dpad_left');
  const sRight = platBtnProps('dpad_right');

  return (
    <svg viewBox="0 0 420 260" className="w-full max-h-[250px] select-none" role="img" aria-label={`Controle ${platformKey}`}>
      <g className="cursor-pointer" onClick={sL1.onClick}><title>{sL1.title}</title>
        <rect x="60" y="38" width="74" height="18" rx="7" fill={fillFor(sL1)} stroke={strokeFor(sL1)} />
        <text x="97" y="51" textAnchor="middle" fill="#FFF" fontSize="10" fontWeight="700">{isPs ? 'L1' : 'L'}</text>
      </g>
      <g className="cursor-pointer" onClick={sR1.onClick}><title>{sR1.title}</title>
        <rect x="286" y="38" width="74" height="18" rx="7" fill={fillFor(sR1)} stroke={strokeFor(sR1)} />
        <text x="323" y="51" textAnchor="middle" fill="#FFF" fontSize="10" fontWeight="700">{isPs ? 'R1' : 'R'}</text>
      </g>
      <path d="M 85 62 C 55 62, 34 88, 28 148 C 22 204, 42 238, 68 238 C 92 238, 108 198, 128 182 L 292 182 C 312 198, 328 238, 352 238 C 378 238, 398 204, 392 148 C 386 88, 365 62, 335 62 Z" fill="#182235" stroke="#334155" strokeWidth="2" />
      <g className="cursor-pointer" onClick={sUp.onClick}><title>{sUp.title}</title><rect x="84" y="90" width="24" height="24" rx="4" fill={fillFor(sUp)} stroke={strokeFor(sUp)} /><text x="96" y="106" textAnchor="middle" fill="#FFF" fontSize="11">↑</text></g>
      <g className="cursor-pointer" onClick={sDown.onClick}><title>{sDown.title}</title><rect x="84" y="138" width="24" height="24" rx="4" fill={fillFor(sDown)} stroke={strokeFor(sDown)} /><text x="96" y="154" textAnchor="middle" fill="#FFF" fontSize="11">↓</text></g>
      <g className="cursor-pointer" onClick={sLeft.onClick}><title>{sLeft.title}</title><rect x="60" y="114" width="24" height="24" rx="4" fill={fillFor(sLeft)} stroke={strokeFor(sLeft)} /><text x="72" y="130" textAnchor="middle" fill="#FFF" fontSize="11">←</text></g>
      <g className="cursor-pointer" onClick={sRight.onClick}><title>{sRight.title}</title><rect x="108" y="114" width="24" height="24" rx="4" fill={fillFor(sRight)} stroke={strokeFor(sRight)} /><text x="120" y="130" textAnchor="middle" fill="#FFF" fontSize="11">→</text></g>
      <g className="cursor-pointer" onClick={sSel.onClick}><title>{sSel.title}</title><rect x="154" y="98" width="38" height="16" rx="6" fill={fillFor(sSel)} stroke={strokeFor(sSel)} /><text x="173" y="109" textAnchor="middle" fill="#E2E8F0" fontSize="8" fontWeight="700">{selId.toUpperCase()}</text></g>
      <g className="cursor-pointer" onClick={sSta.onClick}><title>{sSta.title}</title><rect x="228" y="98" width="38" height="16" rx="6" fill={fillFor(sSta)} stroke={strokeFor(sSta)} /><text x="247" y="109" textAnchor="middle" fill="#E2E8F0" fontSize="8" fontWeight="700">{staId.toUpperCase()}</text></g>
      {faceSpec.map((b) => {
        const st = platBtnProps(b.id);
        return (
          <g key={b.id} className="cursor-pointer" onClick={st.onClick}><title>{st.title}</title>
            <circle cx={b.cx} cy={b.cy} r="14" fill={fillFor(st, b.base)} stroke={strokeFor(st)} strokeWidth="1.5" />
            <text x={b.cx} y={b.cy + 4} textAnchor="middle" fill="#FFF" fontSize="11" fontWeight="700">{b.lbl}</text>
          </g>
        );
      })}
    </svg>
  );
}
