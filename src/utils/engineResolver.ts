import {
  ConsolePlatform,
  ControllerProfile,
  GameTitle,
  ShaderUniforms,
} from '../types/app';
import {
  analyzeAndDecompileToPcPort,
  buildDecompiledPcPortArchive,
  DecompilationAnalysis,
  DecompileConfig,
  GeneratedPcPortArchive,
} from './decompilerEngine';
import { getEngineSpecForConsole } from './installerBuilder';

export type EngineResolutionSource = 'online_resolved' | 'reverse_engineered_cpp';

export interface EngineResolutionResult {
  source: EngineResolutionSource;
  engineName: string;
  resolvedDownloadUrl?: string;
  releaseTag?: string;
  assetFileName?: string;
  assetSizeBytes?: number;
  summaryMessage: string;
  decompilationAnalysis: DecompilationAnalysis;
  cppPortArchive: GeneratedPcPortArchive;
}

const DIRECT_OFFICIAL_ENGINE_URLS: Partial<Record<ConsolePlatform, string>> = {
  'PlayStation 1': 'https://github.com/stenzek/duckstation/releases/download/latest/duckstation-windows-x64-release.zip',
  'PlayStation 2': 'https://github.com/PCSX2/pcsx2/releases/latest',
  'PlayStation 3': 'https://github.com/RPCS3/rpcs3-binaries-win/releases/latest',
  'GameCube / Wii': 'https://dolphin-emu.org/download/',
  'Nintendo Switch': 'https://git.ryujinx.app/projects/Ryubing/releases',
  'Xbox 360': 'https://github.com/xenia-canary/xenia-canary-releases/releases/latest/download/xenia_canary_windows_.zip',
  'Nintendo DS': 'https://github.com/melonDS-emu/melonDS/releases/latest',
  'Dreamcast': 'https://github.com/flyinghead/flycast/releases/latest',
  'Game Boy / GBA': 'https://github.com/mgba-emu/mgba/releases/latest',
  'Super Nintendo': 'https://github.com/ares-emulator/ares/releases/latest/download/ares-windows-x64.zip',
  'NES / Famicom': 'https://github.com/SourMesen/Mesen2/releases/latest',
};

async function tryResolveDolphinOnlineRelease(): Promise<{
  downloadUrl: string;
  releaseTag: string;
  assetFileName: string;
} | null> {
  // 1. Official Scoop Games bucket manifest (CORS-enabled JSON pointing to official dl.dolphin-emu.org x64 .7z)
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      'https://raw.githubusercontent.com/ScoopInstaller/Games/master/bucket/dolphin.json',
      { signal: controller.signal }
    );
    window.clearTimeout(timeout);
    if (res.ok) {
      const data = (await res.json()) as {
        version?: string;
        architecture?: { '64bit'?: { url?: string } };
      };
      const url = data.architecture?.['64bit']?.url;
      if (url && /^https:\/\/dl\.dolphin-emu\.org\/.+\.(7z|zip)$/i.test(url)) {
        const fileName = url.split('/').pop() || `dolphin-${data.version || 'x64'}.7z`;
        return {
          downloadUrl: url,
          releaseTag: data.version || 'latest',
          assetFileName: fileName,
        };
      }
    }
  } catch {
    // Segue para API oficial de update do Dolphin
  }

  // 2. Dolphin official update endpoint (beta / stable JSON)
  for (const channel of ['beta', 'stable'] as const) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 4500);
      const res = await fetch(`https://dolphin-emu.org/update/latest/${channel}`, {
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (res.ok) {
        const data = (await res.json()) as {
          shortrev?: string;
          artifacts?: { system?: string; url?: string }[];
        };
        const winArtifact = data.artifacts?.find((a) =>
          /windows\s*x64/i.test(a.system || '')
        );
        const url =
          winArtifact?.url ||
          (data.shortrev
            ? `https://dl.dolphin-emu.org/releases/${data.shortrev}/dolphin-${data.shortrev}-x64.7z`
            : '');
        if (url) {
          return {
            downloadUrl: url,
            releaseTag: data.shortrev || channel,
            assetFileName: url.split('/').pop() || 'dolphin-x64.7z',
          };
        }
      }
    } catch {
      // Ignora bloqueio CORS no navegador; PowerShell resolverá na instalação
    }
  }

  return null;
}

async function tryResolveRyujinxOnlineRelease(): Promise<{
  downloadUrl: string;
  releaseTag: string;
  assetFileName: string;
  assetSizeBytes?: number;
} | null> {
  for (const endpoint of [
    'https://git.ryujinx.app/api/v1/repos/ryubing/ryujinx/releases?limit=5',
    'https://git.ryujinx.app/api/v1/repos/ryubing/canary/releases?limit=5',
  ]) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 5000);
      const res = await fetch(endpoint, { signal: controller.signal });
      window.clearTimeout(timeout);
      if (res.ok) {
        const releases = (await res.json()) as {
          tag_name?: string;
          assets?: { name: string; browser_download_url: string; size?: number }[];
        }[];
        for (const rel of releases || []) {
          const match = (rel.assets || []).find((a) =>
            /win_x64\.(zip|7z)$/i.test(a.name)
          );
          if (match) {
            return {
              downloadUrl: match.browser_download_url,
              releaseTag: rel.tag_name || 'latest',
              assetFileName: match.name,
              assetSizeBytes: match.size,
            };
          }
        }
      }
    } catch {
      // CORS/rede pode falhar no navegador; PowerShell consulta git.ryujinx.app diretamente
    }
  }
  return null;
}

async function tryResolveScoopManifest(
  manifestUrl: string
): Promise<{
  downloadUrl: string;
  releaseTag: string;
  assetFileName: string;
} | null> {
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4500);
    const res = await fetch(manifestUrl, { signal: controller.signal });
    window.clearTimeout(timeout);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      version?: string;
      url?: string | string[];
      architecture?: { '64bit'?: { url?: string | string[] } };
    };
    const rawUrl = data.architecture?.['64bit']?.url ?? data.url;
    const firstUrl = Array.isArray(rawUrl) ? rawUrl[0] : rawUrl;
    const url = typeof firstUrl === 'string' ? firstUrl.split('#')[0] : '';
    if (url && /^https?:\/\/.+\.(zip|7z)(\?.*)?$/i.test(url)) {
      const cleanPath = url.split('?')[0];
      return {
        downloadUrl: url,
        releaseTag: data.version || 'latest',
        assetFileName: cleanPath.split('/').pop() || 'engine.zip',
      };
    }
  } catch {
    // Segue para próxima fonte
  }
  return null;
}

async function tryResolveOnlineEngineRelease(
  consolePlatform: ConsolePlatform
): Promise<{
  downloadUrl: string;
  releaseTag: string;
  assetFileName: string;
  assetSizeBytes?: number;
} | null> {
  const spec = getEngineSpecForConsole(consolePlatform);

  if (consolePlatform === 'GameCube / Wii') {
    const dolphinHit = await tryResolveDolphinOnlineRelease();
    if (dolphinHit) return dolphinHit;
  }

  if (consolePlatform === 'Nintendo Switch') {
    const ryuHit = await tryResolveRyujinxOnlineRelease();
    if (ryuHit) return ryuHit;
  }

  if (spec.scoopManifest) {
    const scoopHit = await tryResolveScoopManifest(spec.scoopManifest);
    if (scoopHit) return scoopHit;
  }

  if (spec.githubRepo) {
    for (const apiPath of ['releases/latest', 'releases?per_page=5']) {
      try {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 5000);
        const res = await fetch(
          `https://api.github.com/repos/${spec.githubRepo}/${apiPath}`,
          {
            headers: { Accept: 'application/vnd.github+json' },
            signal: controller.signal,
          }
        );
        window.clearTimeout(timeout);

        if (res.ok) {
          const payload = (await res.json()) as
            | {
                tag_name?: string;
                assets?: { name: string; browser_download_url: string; size?: number }[];
              }
            | {
                tag_name?: string;
                assets?: { name: string; browser_download_url: string; size?: number }[];
              }[];
          const releases = Array.isArray(payload) ? payload : [payload];
          const regex = spec.assetPattern
            ? new RegExp(spec.assetPattern, 'i')
            : /win.*(x64|64).*\.(zip|7z)$/i;
          const excludeRe = /(symbols|pdb|dsym|arm64|installer)/i;

          for (const data of releases) {
            const safeAssets = (data.assets || []).filter((a) => !excludeRe.test(a.name));
            const match =
              safeAssets.find((a) => regex.test(a.name)) ||
              safeAssets.find((a) => /win.*(64|x64).*\.(zip|7z)$/i.test(a.name));
            if (match) {
              return {
                downloadUrl: match.browser_download_url,
                releaseTag: data.tag_name || 'latest',
                assetFileName: match.name,
                assetSizeBytes: match.size,
              };
            }
          }
        }
      } catch {
        // GitHub API indisponível / bloqueada / offline — segue para fallback
      }
    }
  }

  if (spec.directUrls && spec.directUrls.length > 0) {
    const direct = spec.directUrls[0];
    return {
      downloadUrl: direct,
      releaseTag: 'latest',
      assetFileName: direct.split('/').pop() || 'engine_package.zip',
    };
  }

  // Apenas consoles cujo runtime principal é o RetroArch usam URL do core Libretro aqui;
  // consoles com executável próprio (Dolphin, PCSX2, DuckStation, etc.) nunca devem ser mascarados por um .dll.zip.
  const isRetroArchPrimary = spec.runtimeNames[0] === 'retroarch.exe';
  if (isRetroArchPrimary && spec.libretroCore) {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 4500);
      const coreUrl = `https://buildbot.libretro.com/nightly/windows/x86_64/latest/${spec.libretroCore}.zip`;
      const probe = await fetch(coreUrl, { method: 'HEAD', signal: controller.signal });
      window.clearTimeout(timeout);
      if (probe.ok) {
        return {
          downloadUrl: coreUrl,
          releaseTag: 'libretro-latest',
          assetFileName: `${spec.libretroCore}.zip`,
        };
      }
    } catch {
      // Ignora erro CORS/rede e cai no fallback de engenharia reversa em C++
    }
  }

  void DIRECT_OFFICIAL_ENGINE_URLS;
  return null;
}

export async function resolveOrReverseEngineerGameEngine(
  gameTitle: string,
  consolePlatform: ConsolePlatform,
  sourceFile: File | null,
  uniforms: ShaderUniforms,
  controllerProfile: ControllerProfile
): Promise<EngineResolutionResult> {
  const spec = getEngineSpecForConsole(consolePlatform);

  const onlineHit = await tryResolveOnlineEngineRelease(consolePlatform);

  // Sempre gera também o motor C++20 por engenharia reversa a partir do binário
  // para garantir execução nativa offline caso o download falhe no PC do usuário.
  const decompConfig: DecompileConfig = {
    mode: 'static_recomp',
    backend: 'dx12_win32',
    targetFps: 60,
    aspectRatio: '16:9',
    unlockFramerate: true,
    widescreenFix: true,
    highResTextures: true,
    nativeMouseKeyboard: true,
    extractAssets: true,
    generateSymbolMap: true,
  };

  const decompilationAnalysis = await analyzeAndDecompileToPcPort(
    gameTitle,
    consolePlatform,
    sourceFile,
    decompConfig,
    uniforms
  );

  const cppPortArchive = await buildDecompiledPcPortArchive(
    decompilationAnalysis,
    decompConfig,
    uniforms,
    controllerProfile
  );

  if (onlineHit) {
    return {
      source: 'online_resolved',
      engineName: spec.engineName,
      resolvedDownloadUrl: onlineHit.downloadUrl,
      releaseTag: onlineHit.releaseTag,
      assetFileName: onlineHit.assetFileName,
      assetSizeBytes: onlineHit.assetSizeBytes,
      summaryMessage: `Motor gráfico localizado online (${onlineHit.assetFileName} · ${onlineHit.releaseTag}) + fallback C++20 por engenharia reversa embutido.`,
      decompilationAnalysis,
      cppPortArchive,
    };
  }

  return {
    source: 'reverse_engineered_cpp',
    engineName: `Vektor Reverse C++20 Engine (${decompilationAnalysis.architectureLabel.split(' ')[0]})`,
    summaryMessage: `Motor gráfico externo indisponível na rede para ${consolePlatform}; motor nativo C++20 gerado automaticamente via engenharia reversa (${decompilationAnalysis.functionsCount} sub-rotinas levantadas).`,
    decompilationAnalysis,
    cppPortArchive,
  };
}

export function applyEngineResolutionToGame(
  game: GameTitle,
  resolution: EngineResolutionResult
): GameTitle {
  if (resolution.source === 'reverse_engineered_cpp') {
    return {
      ...game,
      nativeTarget: `${game.nativeTarget} · Motor C++20 (Eng. Reversa)`,
      isDecompiledPort: true,
    };
  }
  return {
    ...game,
    nativeTarget: `${game.nativeTarget} · ${resolution.engineName.split(' (')[0]}`,
  };
}
