import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  Gamepad2,
  Maximize2,
  PackageCheck,
  Play,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { ConsolePlatform, GameTitle } from '../types/app';
import { getStoredRomFile, putStoredRomFile } from '../utils/indexedDbRoms';
import { slugify } from '../utils/installerBuilder';

interface GamePlayerModalProps {
  game: GameTitle | null;
  onClose: () => void;
  onOpenInstaller: (game: GameTitle) => void;
  onAttachRomFile?: (gameId: string, file: File) => void;
  onMarkPlayed?: (gameId: string) => void;
}

function getEmulatorJsSystem(consolePlatform: ConsolePlatform, fileName?: string): string | null {
  const lower = (fileName || '').toLowerCase();
  switch (consolePlatform) {
    case 'Atari 2600 / 7800':
      return lower.endsWith('.a78') ? 'atari7800' : 'atari2600';
    case 'NES / Famicom':
      return 'nes';
    case 'Master System / Game Gear':
      return lower.endsWith('.gg') ? 'segaGG' : 'segaMS';
    case 'Mega Drive / Genesis':
      return 'segaMD';
    case 'Super Nintendo':
      return 'snes';
    case 'PC Engine':
      return 'pce';
    case 'Neo Geo':
      return 'arcade';
    case 'Game Boy / GBA':
      return lower.endsWith('.gb') || lower.endsWith('.gbc') ? 'gb' : 'gba';
    case 'Nintendo DS':
      return 'nds';
    case 'Nintendo 64':
      return 'n64';
    case 'PlayStation 1':
      return 'psx';
    case 'Sega Saturn':
      return 'segaSaturn';
    case 'PSP / Vita':
      return 'psp';
    default:
      return null;
  }
}

export function GamePlayerModal({
  game,
  onClose,
  onOpenInstaller,
  onAttachRomFile,
  onMarkPlayed,
}: GamePlayerModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [romFile, setRomFile] = useState<File | null>(null);
  const [isLoadingRom, setIsLoadingRom] = useState(false);
  const [romBlobUrl, setRomBlobUrl] = useState<string | null>(null);
  const [playerKey, setPlayerKey] = useState(0);
  const [pcLaunchHint, setPcLaunchHint] = useState<string | null>(null);

  useEffect(() => {
    if (!game) {
      setRomFile(null);
      setPcLaunchHint(null);
      return;
    }

    let active = true;
    setPcLaunchHint(null);

    if (game.sourceFile) {
      setRomFile(game.sourceFile);
      setIsLoadingRom(false);
    } else {
      setIsLoadingRom(true);
      getStoredRomFile(game.id)
        .then((stored) => {
          if (active) {
            setRomFile(stored);
          }
        })
        .finally(() => {
          if (active) setIsLoadingRom(false);
        });
    }

    return () => {
      active = false;
    };
  }, [game]);

  useEffect(() => {
    if (!romFile) {
      setRomBlobUrl(null);
      return;
    }
    const url = URL.createObjectURL(romFile);
    setRomBlobUrl(url);
    if (game && onMarkPlayed) {
      onMarkPlayed(game.id);
    }
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [romFile]);

  const ejsSystem = useMemo(() => {
    if (!game) return null;
    return getEmulatorJsSystem(game.console, romFile?.name || game.sourceFileName);
  }, [game, romFile]);

  const playerHtml = useMemo(() => {
    if (!game || !romBlobUrl || !ejsSystem) return '';
    const safeName = game.title.replace(/['"<>\\]/g, '');
    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <style>
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: #070A10;
      overflow: hidden;
      font-family: system-ui, -apple-system, sans-serif;
    }
    #game {
      width: 100%;
      height: 100%;
    }
  </style>
</head>
<body>
  <div id="game"></div>
  <script>
    window.EJS_player = "#game";
    window.EJS_core = "${ejsSystem}";
    window.EJS_gameUrl = "${romBlobUrl}";
    window.EJS_gameName = "${safeName}";
    window.EJS_pathtodata = "https://cdn.emulatorjs.org/stable/data/";
    window.EJS_color = "#2563EB";
    window.EJS_startOnLoaded = true;
    window.EJS_disableDatabases = true;
    window.EJS_CacheLimit = 0;
  </script>
  <script src="https://cdn.emulatorjs.org/stable/data/loader.js"></script>
</body>
</html>`;
  }, [game, romBlobUrl, ejsSystem, playerKey]);

  if (!game) return null;

  const slug = slugify(game.title);
  const canPlayInBrowser = Boolean(ejsSystem && romBlobUrl);

  const handleSelectLocalRom = async (file: File | null) => {
    if (!file) return;
    setRomFile(file);
    await putStoredRomFile(game.id, file);
    if (onAttachRomFile) {
      onAttachRomFile(game.id, file);
    }
    setPlayerKey((k) => k + 1);
  };

  const handleNativePcLaunch = () => {
    if (onMarkPlayed) {
      onMarkPlayed(game.id);
    }
    const link = document.createElement('a');
    link.href = `vektornative://launch/${slug}`;
    link.click();
    setPcLaunchHint(
      `Solicitação enviada para abrir ${game.executableName} no Windows. Se ainda não instalou neste PC, clique em "Instalador PC (.ZIP)" abaixo.`
    );
  };

  const handleFullscreen = () => {
    const el = iframeRef.current;
    if (el && el.requestFullscreen) {
      el.requestFullscreen().catch(() => {});
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 sm:p-6 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-modal-title"
    >
      <div className="w-full max-w-5xl rounded-xl border border-white/10 bg-[#121824] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-white/8 bg-[#0E131E]">
          <div className="flex items-center gap-3 min-w-0">
            <Gamepad2 className="h-5 w-5 text-blue-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2
                id="player-modal-title"
                className="font-display text-sm sm:text-base font-semibold text-slate-100 truncate"
              >
                {game.title}
              </h2>
              <div className="text-[11px] text-slate-400 truncate">
                {game.console} · {game.graphicsConfig.resolutionScale}x ·{' '}
                {game.graphicsConfig.targetFps} FPS ·{' '}
                <span className="font-mono text-slate-300">{game.executableName}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canPlayInBrowser && (
              <>
                <button
                  type="button"
                  onClick={() => setPlayerKey((k) => k + 1)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#121824] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5"
                  title="Reiniciar jogo"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Reiniciar</span>
                </button>
                <button
                  type="button"
                  onClick={handleFullscreen}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#121824] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5"
                  title="Tela cheia"
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Tela Cheia</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-slate-400 hover:bg-white/5 hover:text-slate-100"
              aria-label="Fechar janela de execução"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Interactive Screen or Fallback */}
        <div className="flex-1 bg-[#070A10] flex items-center justify-center min-h-[380px] sm:min-h-[480px] relative">
          {canPlayInBrowser ? (
            <iframe
              key={`${game.id}-${playerKey}`}
              ref={iframeRef}
              srcDoc={playerHtml}
              title={`Executando ${game.title}`}
              className="w-full h-[460px] sm:h-[540px] border-0 bg-[#070A10]"
              allow="autoplay; fullscreen; gamepad"
            />
          ) : (
            <div className="max-w-lg p-6 text-center space-y-4">
              {isLoadingRom ? (
                <p className="text-xs text-slate-300">
                  Carregando arquivo do jogo armazenado no navegador...
                </p>
              ) : ejsSystem ? (
                <>
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-600/15 text-blue-400">
                    <Play className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="font-display text-base font-semibold text-slate-100">
                      Pronto para Executar {game.title}
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Selecione o arquivo ROM/ISO de{' '}
                      <strong className="text-slate-200">{game.console}</strong> para
                      jogar diretamente aqui no navegador, ou execute o binário já
                      instalado no seu Windows.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      onChange={(e) => handleSelectLocalRom(e.target.files?.[0] || null)}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      <span>Selecionar ROM e Jogar Aqui</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleNativePcLaunch}
                      className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#121824] px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-white/5 transition-colors"
                    >
                      <ExternalLink className="h-4 w-4 text-blue-400" aria-hidden="true" />
                      <span>Abrir .EXE Instalado no PC</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-600/15 text-blue-400">
                    <Gamepad2 className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="font-display text-base font-semibold text-slate-100">
                      Execução Nativa x64 — {game.console}
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Jogos de <strong className="text-slate-200">{game.console}</strong>{' '}
                      utilizam recompilação nativa com Vulkan / DirectX 12 e pré-cache de
                      shaders no PC. Abra diretamente o executável instalado no Windows ou
                      gere o instalador completo.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={handleNativePcLaunch}
                      className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      <span>Executar {game.executableName} no Windows</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const target = game;
                        onClose();
                        onOpenInstaller(target);
                      }}
                      className="inline-flex items-center gap-2 rounded-lg border border-blue-500/30 bg-blue-600/15 px-4 py-2.5 text-xs font-medium text-blue-300 hover:bg-blue-600/25 transition-colors"
                    >
                      <PackageCheck className="h-4 w-4" aria-hidden="true" />
                      <span>Gerar / Baixar Instalador PC</span>
                    </button>
                  </div>
                </>
              )}

              {pcLaunchHint && (
                <div className="rounded-lg border border-blue-500/25 bg-blue-500/10 p-3 text-[11px] text-blue-200">
                  {pcLaunchHint}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Controls Bar */}
        <div className="px-5 py-3 border-t border-white/8 bg-[#0E131E] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-slate-400">
            {romFile
              ? `Arquivo ativo: ${romFile.name} (${(romFile.size / (1024 * 1024)).toFixed(2)} MB)`
              : 'Use teclado, mouse ou controle USB/Bluetooth (GamePad API).'}
          </div>
          <div className="flex items-center gap-2">
            {canPlayInBrowser && (
              <button
                type="button"
                onClick={handleNativePcLaunch}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#121824] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/5"
              >
                <ExternalLink className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
                <span>Abrir no PC (.exe)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const target = game;
                onClose();
                onOpenInstaller(target);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-600/15 px-3 py-1.5 text-xs font-medium text-blue-300 hover:bg-blue-600/25"
            >
              <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Instalador PC (.ZIP)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
