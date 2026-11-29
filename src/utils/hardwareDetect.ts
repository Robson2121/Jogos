import {
  ConsolePlatform,
  GraphicsConfig,
  HardwareProfile,
  RomInspectionResult,
} from '../types/app';

export function detectBrowserHardware(): HardwareProfile {
  const cpuCores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency
    ? navigator.hardwareConcurrency
    : 8;

  const navWithMemory = navigator as Navigator & { deviceMemory?: number };
  const systemRamGb = typeof navWithMemory.deviceMemory === 'number'
    ? navWithMemory.deviceMemory
    : 16;

  let gpuName = 'GPU Compatível com Vulkan / WebGL 2';
  let maxTextureSize = 16384;

  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);

    if (gl) {
      maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 16384;
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugInfo) {
        const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
        if (typeof renderer === 'string' && renderer.trim().length > 0) {
          gpuName = renderer
            .replace(/^ANGLE\s*\([^,]+,\s*/i, '')
            .replace(/\s*Direct3D[^)]*\)$/i, '')
            .replace(/\)$/, '')
            .trim();
        }
      }
    }
  } catch {
    // Fallback cleanly if WebGL context cannot be created
  }

  const lowerGpu = gpuName.toLowerCase();
  let estimatedVram = 8;
  if (lowerGpu.includes('4090') || lowerGpu.includes('7900')) {
    estimatedVram = 24;
  } else if (lowerGpu.includes('4080') || lowerGpu.includes('4070') || lowerGpu.includes('7800')) {
    estimatedVram = 12;
  } else if (lowerGpu.includes('3060') || lowerGpu.includes('4060') || lowerGpu.includes('6700')) {
    estimatedVram = 8;
  } else if (lowerGpu.includes('apple m') || lowerGpu.includes('uhd') || lowerGpu.includes('iris') || lowerGpu.includes('radeon graphics')) {
    estimatedVram = Math.max(4, Math.min(12, Math.round(systemRamGb * 0.5)));
  }

  return {
    id: 'detected-local',
    label: 'Hardware Detectado (Este PC)',
    gpuName,
    cpuCores,
    systemRamGb,
    vramGb: estimatedVram,
    displayRefreshHz: 144,
    maxTextureSize,
    isDetected: true,
  };
}

export function calculateMetrics(
  config: Omit<GraphicsConfig, 'estimatedVramGb' | 'estimatedFrameTimeMs'>,
  consolePlatform: ConsolePlatform,
  hardware: HardwareProfile
): { estimatedVramGb: number; estimatedFrameTimeMs: number } {
  const consoleBaseVram: Record<ConsolePlatform, number> = {
    'Atari 2600 / 7800': 0.12,
    'NES / Famicom': 0.15,
    'Master System / Game Gear': 0.16,
    'Mega Drive / Genesis': 0.2,
    'Super Nintendo': 0.22,
    'PC Engine': 0.18,
    'Neo Geo': 0.3,
    'Game Boy / GBA': 0.2,
    'Nintendo DS': 0.35,
    'PlayStation 1': 0.45,
    'Sega Saturn': 0.55,
    'Nintendo 64': 0.48,
    'Dreamcast': 0.75,
    'PSP / Vita': 0.7,
    'PlayStation 2': 0.9,
    'GameCube / Wii': 1.1,
    'Xbox 360': 1.8,
    'PlayStation 3': 2.2,
    'Nintendo Switch': 2.6,
  };

  const baseVram = consoleBaseVram[consolePlatform] ?? 1.4;
  const resMultiplier = Math.pow(config.resolutionScale, 1.32);
  const texBonus =
    config.textureQuality === 'Ultra' ? 1.15 : config.textureQuality === 'Alto' ? 0.55 : 0.2;
  const aaBonus =
    config.antiAliasing === 'MSAA 4x' ? 0.65 : config.antiAliasing === 'TAA' ? 0.35 : 0.15;

  const estimatedVramGb = Number(
    Math.min(hardware.vramGb + 2, baseVram * resMultiplier + texBonus + aaBonus).toFixed(2)
  );

  // Compute realistic frame time budget relative to hardware VRAM/cores
  const gpuPowerIndex = Math.max(0.45, Math.min(2.4, hardware.vramGb / 8));
  const upscaleRelief =
    config.upscaler === 'NVIDIA DLSS' || config.upscaler === 'AMD FSR 3'
      ? 0.72
      : config.upscaler === 'Intel XeSS'
      ? 0.78
      : 1.0;

  const shadowWeight =
    config.shadowQuality === 'Ultra' ? 1.35 : config.shadowQuality === 'Alto' ? 1.1 : 0.9;
  const aaWeight =
    config.antiAliasing === 'MSAA 4x'
      ? 1.4
      : config.antiAliasing === 'TAA'
      ? 1.12
      : config.antiAliasing === 'SMAA'
      ? 1.06
      : 1.0;

  const rawMs =
    ((3.8 * Math.pow(config.resolutionScale, 1.18) * shadowWeight * aaWeight * upscaleRelief) /
      gpuPowerIndex) +
    (config.lowLatencyMode ? 0.2 : 1.4);

  const minTargetMs = 1000 / config.targetFps;
  const estimatedFrameTimeMs = Number(Math.max(minTargetMs * 0.78, rawMs).toFixed(1));

  return { estimatedVramGb, estimatedFrameTimeMs };
}

const RETRO_PIXEL_CONSOLES: ConsolePlatform[] = [
  'Atari 2600 / 7800',
  'NES / Famicom',
  'Master System / Game Gear',
  'Mega Drive / Genesis',
  'Super Nintendo',
  'PC Engine',
  'Neo Geo',
  'Game Boy / GBA',
];

const CLASSIC_3D_CONSOLES: ConsolePlatform[] = [
  'Nintendo DS',
  'PlayStation 1',
  'Sega Saturn',
  'Nintendo 64',
  'Dreamcast',
  'PlayStation 2',
  'GameCube / Wii',
  'PSP / Vita',
];

export function computeAutoOptimizedConfig(
  consolePlatform: ConsolePlatform,
  hardware: HardwareProfile
): GraphicsConfig {
  const gpuLower = hardware.gpuName.toLowerCase();
  const hasNvidia = gpuLower.includes('nvidia') || gpuLower.includes('rtx') || gpuLower.includes('gtx');
  const hasIntel = gpuLower.includes('intel') || gpuLower.includes('arc');

  const isRetro2D = RETRO_PIXEL_CONSOLES.includes(consolePlatform);
  const isClassic3D = CLASSIC_3D_CONSOLES.includes(consolePlatform);
  const isHighEnd = hardware.vramGb >= 12 && hardware.cpuCores >= 8;
  const isMidRange = hardware.vramGb >= 8 && hardware.cpuCores >= 6;

  let resolutionScale = 2;
  let targetFps: 60 | 120 | 144 = 60;
  let antiAliasing: GraphicsConfig['antiAliasing'] = 'SMAA';
  let anisotropic: GraphicsConfig['anisotropic'] = 8;
  let textureQuality: GraphicsConfig['textureQuality'] = 'Alto';
  let shadowQuality: GraphicsConfig['shadowQuality'] = 'Alto';
  let upscaler: GraphicsConfig['upscaler'] = hasNvidia
    ? 'NVIDIA DLSS'
    : hasIntel
    ? 'Intel XeSS'
    : 'AMD FSR 3';

  if (isRetro2D) {
    // Integer scaling and crisp native pixels for 8-bit/16-bit/handheld classics
    resolutionScale = 4;
    targetFps = hardware.displayRefreshHz >= 120 ? 120 : 60;
    antiAliasing = 'Desligado';
    anisotropic = 4;
    textureQuality = 'Ultra';
    shadowQuality = 'Médio';
    upscaler = 'Nativo';
  } else if (isHighEnd) {
    resolutionScale = isClassic3D ? 4 : 3;
    targetFps = hardware.displayRefreshHz >= 144 ? 144 : 120;
    antiAliasing = resolutionScale >= 3 ? 'SMAA' : 'MSAA 4x';
    anisotropic = 16;
    textureQuality = 'Ultra';
    shadowQuality = 'Ultra';
    if (isClassic3D) {
      upscaler = 'Nativo';
    }
  } else if (isMidRange) {
    resolutionScale = isClassic3D ? 3 : 2;
    targetFps = 120;
    antiAliasing = isClassic3D ? 'MSAA 4x' : 'TAA';
    anisotropic = 16;
    textureQuality = 'Ultra';
    shadowQuality = 'Alto';
  } else {
    resolutionScale = isClassic3D ? 2 : 1.5;
    targetFps = 60;
    antiAliasing = 'FXAA';
    anisotropic = 4;
    textureQuality = 'Médio';
    shadowQuality = 'Médio';
    upscaler = 'AMD FSR 3';
  }

  const baseConfig: Omit<GraphicsConfig, 'estimatedVramGb' | 'estimatedFrameTimeMs'> = {
    resolutionScale,
    targetFps,
    upscaler,
    antiAliasing,
    anisotropic,
    asyncShaders: true,
    lowLatencyMode: true,
    vsyncMode: 'Desligado (VRR)',
    textureQuality,
    shadowQuality,
  };

  const metrics = calculateMetrics(baseConfig, consolePlatform, hardware);
  return { ...baseConfig, ...metrics };
}

export async function sha256FromBuffer(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return '00000000000000000000000000000000';
}

export async function inspectRomFile(file: File): Promise<RomInspectionResult> {
  const headerSlice = await file.slice(0, Math.min(file.size, 65536)).arrayBuffer();
  const bytes = new Uint8Array(headerSlice);
  const magicBytes = Array.from(bytes.slice(0, 8))
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(' ');

  const hashSample = await file.slice(0, Math.min(file.size, 1024 * 1024)).arrayBuffer();
  const sha256 = await sha256FromBuffer(hashSample);

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  let detectedConsole: ConsolePlatform = 'PlayStation 2';
  let detectedFormat = ext ? ext.toUpperCase() : 'BIN';

  // Magic header check for iNES ("NES\x1A"), PS3 .SFB (".SFB"), PS3 PARAM.SFO ("\x00PSF")
  let ps3TitleId: string | undefined;
  let ps3FolderName: string | undefined;
  let isPs3DiscFolder = false;
  let sfoTitle: string | undefined;

  const isSfbMagic = bytes[0] === 0x2e && bytes[1] === 0x53 && bytes[2] === 0x46 && bytes[3] === 0x42;
  const isSfoMagic = bytes[0] === 0x00 && bytes[1] === 0x50 && bytes[2] === 0x53 && bytes[3] === 0x46;

  if (bytes[0] === 0x4e && bytes[1] === 0x45 && bytes[2] === 0x53 && bytes[3] === 0x1a) {
    detectedConsole = 'NES / Famicom';
    detectedFormat = 'NES (iNES)';
  } else if (isSfbMagic || ext === 'sfb') {
    detectedConsole = 'PlayStation 3';
    detectedFormat = 'PS3 Disc (.SFB)';
    isPs3DiscFolder = true;
    ps3TitleId = extractPs3TitleIdFromSfb(bytes);
  } else if (isSfoMagic || ext === 'sfo') {
    detectedConsole = 'PlayStation 3';
    detectedFormat = 'PS3 PARAM.SFO';
    isPs3DiscFolder = true;
    const parsed = parsePs3ParamSfo(bytes);
    sfoTitle = parsed.title;
    ps3TitleId = parsed.titleId;
  } else if (ext === 'a26' || ext === 'a78') {
    detectedConsole = 'Atari 2600 / 7800';
  } else if (ext === 'nes' || ext === 'fds' || ext === 'unf') {
    detectedConsole = 'NES / Famicom';
  } else if (ext === 'sms' || ext === 'gg') {
    detectedConsole = 'Master System / Game Gear';
  } else if (ext === 'md' || ext === 'gen' || ext === 'smd' || ext === '32x') {
    detectedConsole = 'Mega Drive / Genesis';
  } else if (ext === 'sfc' || ext === 'smc') {
    detectedConsole = 'Super Nintendo';
  } else if (ext === 'pce') {
    detectedConsole = 'PC Engine';
  } else if (ext === 'neo') {
    detectedConsole = 'Neo Geo';
  } else if (ext === 'gb' || ext === 'gbc' || ext === 'gba') {
    detectedConsole = 'Game Boy / GBA';
  } else if (ext === 'nds' || ext === 'dsi') {
    detectedConsole = 'Nintendo DS';
  } else if (ext === 'cue' || ext === 'pbp') {
    detectedConsole = 'PlayStation 1';
  } else if (ext === 'cdi' || ext === 'gdi') {
    detectedConsole = 'Dreamcast';
  } else if (ext === 'nsp' || ext === 'xci') {
    detectedConsole = 'Nintendo Switch';
  } else if (ext === 'rvz' || ext === 'gcm' || ext === 'wbfs' || ext === 'dol') {
    detectedConsole = 'GameCube / Wii';
  } else if (ext === 'pkg' || ext === 'eboot') {
    detectedConsole = 'PlayStation 3';
  } else if (ext === 'xex' || ext === 'god') {
    detectedConsole = 'Xbox 360';
  } else if (ext === 'cso' || ext === 'vpk') {
    detectedConsole = 'PSP / Vita';
  } else if (ext === 'z64' || ext === 'n64' || ext === 'v64') {
    detectedConsole = 'Nintendo 64';
  } else if (ext === 'bin' && file.name.toUpperCase() === 'EBOOT.BIN') {
    detectedConsole = 'PlayStation 3';
    detectedFormat = 'PS3 EBOOT.BIN';
    isPs3DiscFolder = true;
  } else if (ext === 'bin' && file.size < 16 * 1024 * 1024) {
    detectedConsole = 'Mega Drive / Genesis';
  } else if (ext === 'iso' || ext === 'chd' || ext === 'elf') {
    if (file.size < 750 * 1024 * 1024) {
      detectedConsole = 'PlayStation 1';
    } else if (file.size > 4.9e9) {
      detectedConsole = 'PlayStation 3';
    } else {
      detectedConsole = 'PlayStation 2';
    }
  }

  const relParts = (file.webkitRelativePath || '').split('/').filter(Boolean);
  if (relParts.length >= 2) {
    ps3FolderName = relParts[0];
  }

  let suggestedTitle =
    sfoTitle ||
    file.name
      .replace(/\.[^/.]+$/, '')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/^\d{3,5}\s*[-–—.]\s*(?=[A-Za-z])/g, '')
      .replace(/[_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() ||
    'Título Importado';

  if (
    isPs3DiscFolder &&
    !sfoTitle &&
    /^(ps3\s*disc|param|eboot)$/i.test(suggestedTitle)
  ) {
    if (ps3FolderName) {
      const cleanedFolder = ps3FolderName
        .replace(/\([^)]*\)/g, ' ')
        .replace(/\[[^\]]*\]/g, ' ')
        .replace(/[_]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleanedFolder) suggestedTitle = cleanedFolder;
    } else if (ps3TitleId) {
      suggestedTitle = `PS3 ${ps3TitleId}`;
    }
  }

  return {
    fileName: file.name,
    sizeBytes: file.size,
    sha256,
    detectedConsole,
    detectedFormat: ps3TitleId ? `${detectedFormat} · ${ps3TitleId}` : detectedFormat,
    headerMagicHex: magicBytes || '00 00 00 00',
    suggestedTitle,
    ps3TitleId,
    ps3FolderName,
    isPs3DiscFolder,
  };
}

export function extractPs3TitleIdFromSfb(bytes: Uint8Array): string | undefined {
  let ascii = '';
  const limit = Math.min(bytes.length, 32768);
  for (let i = 0; i < limit; i++) {
    const b = bytes[i];
    ascii += b >= 32 && b <= 126 ? String.fromCharCode(b) : ' ';
  }
  const match = ascii.match(/\b((?:BLUS|BLES|BCUS|BCES|BLJM|BCJS|BLAS|BCAS|NPUB|NPEB|NPJB|NPUA|NPEA)[-_]?\d{5})\b/);
  return match ? match[1].replace(/[-_]/g, '') : undefined;
}

export function parsePs3ParamSfo(bytes: Uint8Array): { title?: string; titleId?: string } {
  if (bytes.length < 20) return {};
  if (bytes[0] !== 0x00 || bytes[1] !== 0x50 || bytes[2] !== 0x53 || bytes[3] !== 0x46) {
    return {};
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const keyTableStart = view.getUint32(8, true);
  const dataTableStart = view.getUint32(12, true);
  const entriesCount = view.getUint32(16, true);
  const decoder = new TextDecoder('utf-8');

  let title: string | undefined;
  let titleId: string | undefined;

  for (let i = 0; i < entriesCount && 20 + (i + 1) * 16 <= bytes.length; i++) {
    const entryOffset = 20 + i * 16;
    const keyOffset = view.getUint16(entryOffset, true);
    const dataFmt = view.getUint16(entryOffset + 2, true);
    const dataLen = view.getUint32(entryOffset + 4, true);
    const dataOffset = view.getUint32(entryOffset + 12, true);

    const kStart = keyTableStart + keyOffset;
    if (kStart >= bytes.length) continue;
    let kEnd = kStart;
    while (kEnd < bytes.length && bytes[kEnd] !== 0) kEnd++;
    const key = decoder.decode(bytes.subarray(kStart, kEnd));

    if (dataFmt === 0x0204 || dataFmt === 0x0004) {
      const dStart = dataTableStart + dataOffset;
      const dEnd = Math.min(bytes.length, dStart + dataLen);
      if (dStart < dEnd) {
        const val = decoder.decode(bytes.subarray(dStart, dEnd)).replace(/\0+$/, '').trim();
        if (key === 'TITLE' && val) {
          title = val.replace(/\s+/g, ' ').trim();
        } else if (key === 'TITLE_ID' && val) {
          titleId = val.replace(/[-_]/g, '').trim();
        }
      }
    }
  }

  return { title, titleId };
}

export async function inspectPs3FolderFiles(files: File[]): Promise<RomInspectionResult> {
  const sfbFile = files.find((f) => f.name.toUpperCase() === 'PS3_DISC.SFB' || f.name.toLowerCase().endsWith('.sfb'));
  const sfoFile = files.find((f) => f.name.toUpperCase() === 'PARAM.SFO' || f.name.toLowerCase().endsWith('.sfo'));
  const iconFile = files.find((f) => f.name.toUpperCase() === 'ICON0.PNG');
  const ebootFile = files.find((f) => f.name.toUpperCase() === 'EBOOT.BIN');

  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  const rootFolderName = (files[0]?.webkitRelativePath || '').split('/').filter(Boolean)[0] || '';

  let ps3TitleId: string | undefined;
  let sfoTitle: string | undefined;
  let magicHex = '2E 53 46 42';
  let sha256 = '';

  if (sfoFile) {
    const buf = new Uint8Array(await sfoFile.slice(0, Math.min(sfoFile.size, 262144)).arrayBuffer());
    const parsed = parsePs3ParamSfo(buf);
    sfoTitle = parsed.title;
    ps3TitleId = parsed.titleId;
  }

  if (sfbFile) {
    const buf = new Uint8Array(await sfbFile.slice(0, Math.min(sfbFile.size, 65536)).arrayBuffer());
    magicHex = Array.from(buf.slice(0, 8))
      .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
      .join(' ');
    sha256 = await sha256FromBuffer(buf.buffer);
    if (!ps3TitleId) {
      ps3TitleId = extractPs3TitleIdFromSfb(buf);
    }
  } else if (ebootFile) {
    const buf = await ebootFile.slice(0, Math.min(ebootFile.size, 1024 * 1024)).arrayBuffer();
    sha256 = await sha256FromBuffer(buf);
  } else {
    sha256 = await sha256FromBuffer(new TextEncoder().encode(rootFolderName || 'ps3_disc').buffer);
  }

  let ps3IconDataUrl: string | undefined;
  if (iconFile) {
    ps3IconDataUrl = await new Promise<string | undefined>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined);
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(iconFile);
    });
  }

  const cleanedFolder = rootFolderName
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const suggestedTitle =
    sfoTitle || cleanedFolder || (ps3TitleId ? `PS3 ${ps3TitleId}` : 'Jogo PS3 (.SFB)');

  const hasBootFiles = Boolean(sfbFile || ebootFile || sfoFile);
  const formatLabel = hasBootFiles
    ? `PS3 Disc (.SFB${ps3TitleId ? ` · ${ps3TitleId}` : ''})`
    : 'PS3 Folder (.SFB)';

  return {
    fileName: sfbFile?.name || ebootFile?.name || 'PS3_DISC.SFB',
    sizeBytes: totalBytes || 4200000000,
    sha256,
    detectedConsole: 'PlayStation 3',
    detectedFormat: formatLabel,
    headerMagicHex: magicHex,
    suggestedTitle,
    ps3TitleId,
    ps3FolderName: rootFolderName || undefined,
    ps3IconDataUrl,
    isPs3DiscFolder: true,
  };
}
