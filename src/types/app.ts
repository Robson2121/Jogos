export type NavSection =
  | 'library'
  | 'decompile'
  | 'graphics'
  | 'mods'
  | 'saves'
  | 'controllers';

export type ConsolePlatform =
  | 'Atari 2600 / 7800'
  | 'NES / Famicom'
  | 'Master System / Game Gear'
  | 'Mega Drive / Genesis'
  | 'Super Nintendo'
  | 'PC Engine'
  | 'Neo Geo'
  | 'Game Boy / GBA'
  | 'Nintendo DS'
  | 'PlayStation 1'
  | 'Sega Saturn'
  | 'Nintendo 64'
  | 'Dreamcast'
  | 'PlayStation 2'
  | 'GameCube / Wii'
  | 'PSP / Vita'
  | 'Xbox 360'
  | 'PlayStation 3'
  | 'Nintendo Switch';

export type UpscalerMode = 'Nativo' | 'AMD FSR 3' | 'NVIDIA DLSS' | 'Intel XeSS';
export type AntiAliasingMode = 'Desligado' | 'FXAA' | 'SMAA' | 'MSAA 4x' | 'TAA';
export type VsyncMode = 'Desligado (VRR)' | 'Adaptativo' | 'Triplo Buffer';
export type QualityTier = 'Médio' | 'Alto' | 'Ultra';

export interface GraphicsConfig {
  resolutionScale: number; // 1, 1.5, 2, 3, 4
  targetFps: 30 | 60 | 120 | 144 | 240;
  upscaler: UpscalerMode;
  antiAliasing: AntiAliasingMode;
  anisotropic: 2 | 4 | 8 | 16;
  asyncShaders: boolean;
  lowLatencyMode: boolean;
  vsyncMode: VsyncMode;
  textureQuality: QualityTier;
  shadowQuality: QualityTier;
  estimatedVramGb: number;
  estimatedFrameTimeMs: number;
}

export interface GameTitle {
  id: string;
  title: string;
  console: ConsolePlatform;
  originalFormat: string;
  nativeTarget: string;
  sizeGb: number;
  buildStatus: 'Pronto no PC' | 'Otimizado' | 'Conversão Pendente';
  coverImage: string;
  detectedHash: string;
  executableName: string;
  lastPlayed: string;
  graphicsConfig: GraphicsConfig;
  sourceFileName?: string;
  sourceFile?: File;
  ps3TitleId?: string;
  isPs3DiscFolder?: boolean;
  isDecompiledPort?: boolean;
}

export interface HardwareProfile {
  id: string;
  label: string;
  gpuName: string;
  cpuCores: number;
  systemRamGb: number;
  vramGb: number;
  displayRefreshHz: number;
  maxTextureSize: number;
  isDetected: boolean;
}

export type ModItemType = 'Texturas HD' | 'Patch FPS/Tela' | 'Shader' | 'Gameplay';

export interface ShaderUniforms {
  sharpness: number; // 0 - 100
  bloom: number; // 0 - 100
  contrast: number; // 80 - 140
  saturation: number; // 70 - 140
  scanlines: number; // 0 - 100
  warmth: number; // -30 - 30
}

export interface ModShaderItem {
  id: string;
  gameId: string;
  name: string;
  type: ModItemType;
  author: string;
  sizeMb: number;
  enabled: boolean;
  priority: number;
  conflictGroup?: string;
  description: string;
  fileName: string;
  shaderKey?: 'cas' | 'filmic' | 'bloom' | 'crt' | 'cel';
}

export type SaveSyncState = 'local' | 'sincronizado' | 'conflito';

export interface SaveRecord {
  id: string;
  gameId: string;
  gameTitle: string;
  console: ConsolePlatform;
  slotName: string;
  fileName: string;
  sizeBytes: number;
  updatedAt: string;
  sha256: string;
  deviceOrigin: string;
  syncState: SaveSyncState;
  notes: string;
  payloadBase64: string;
}

export interface SyncConflict {
  incoming: SaveRecord;
  existing: SaveRecord;
}

export type ResponseCurveType = 'linear' | 'dynamic' | 'precision' | 'aggressive';

export type PlatformMappingKey =
  | 'wii_sideways'
  | 'wii_nunchuk'
  | 'gamecube'
  | 'playstation'
  | 'snes'
  | 'n64'
  | 'megadrive'
  | 'psp'
  | 'switch'
  | 'xbox360'
  | 'dreamcast'
  | 'nds';

export type PhysicalInputCode =
  | 'btn_0'
  | 'btn_1'
  | 'btn_2'
  | 'btn_3'
  | 'btn_4'
  | 'btn_5'
  | 'btn_6'
  | 'btn_7'
  | 'btn_8'
  | 'btn_9'
  | 'btn_10'
  | 'btn_11'
  | 'btn_12'
  | 'btn_13'
  | 'btn_14'
  | 'btn_15'
  | 'btn_16'
  | 'lstick_up'
  | 'lstick_down'
  | 'lstick_left'
  | 'lstick_right'
  | 'rstick_up'
  | 'rstick_down'
  | 'rstick_left'
  | 'rstick_right'
  | `raw_btn_${number}`
  | `raw_axis_${number}_${'+' | '-'}`;

export interface ControllerProfile {
  id: string;
  name: string;
  layout: 'xbox' | 'playstation' | 'nintendo' | 'custom';
  pollingRateHz: 250 | 500 | 1000 | 2000;
  deadzoneInner: number; // 0 - 0.35
  deadzoneOuter: number; // 0.75 - 1.0
  responseCurve: ResponseCurveType;
  rumbleIntensity: number; // 0 - 100
  gyroAimEnabled: boolean;
  rawHidBypass: boolean;
  swapNintendoFaceButtons: boolean;
  swapConfirmCancel: boolean;
  customMappings?: Partial<Record<PlatformMappingKey, Record<string, PhysicalInputCode>>>;
}

export interface RomInspectionResult {
  fileName: string;
  sizeBytes: number;
  sha256: string;
  detectedConsole: ConsolePlatform;
  detectedFormat: string;
  headerMagicHex: string;
  suggestedTitle: string;
  ps3TitleId?: string;
  ps3FolderName?: string;
  ps3IconDataUrl?: string;
  isPs3DiscFolder?: boolean;
}
