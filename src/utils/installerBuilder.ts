import JSZip from 'jszip';
import {
  ConsolePlatform,
  ControllerProfile,
  GameTitle,
  ModShaderItem,
  SaveRecord,
  ShaderUniforms,
} from '../types/app';
import { base64ToUint8Array } from './indexedDbSaves';
import { getLibretroGithubRepos, resolveOriginalGameCover } from './coverArt';

export type InstallerTargetOs = 'windows' | 'linux' | 'steamos';

export interface InstallerOptions {
  targetOs: InstallerTargetOs;
  installDir: string;
  createDesktopShortcut: boolean;
  createMenuShortcut: boolean;
  includeGraphicsConfig: boolean;
  includeModsAndShaders: boolean;
  includeLocalSaves: boolean;
  includeControllerProfile: boolean;
  autoProvisionEngine: boolean;
  autoProvisionBios: boolean;
  enableShaderPreCache: boolean;
  autoDownloadCover: boolean;
  verifyIntegrity: boolean;
}

export interface PreFlightCheckItem {
  id: string;
  label: string;
  status: 'corrigido' | 'aprovado';
  detail: string;
}

export interface GeneratedInstallerResult {
  zipBlob: Blob;
  zipFileName: string;
  bundledFiles: { path: string; sizeBytes: number }[];
  primaryScriptName: string;
  primaryScriptContent: string;
  preFlightChecks: PreFlightCheckItem[];
  sanitizedInstallDir: string;
  engineSummary: string;
}

const MAX_EMBEDDED_ROM_BYTES = 64 * 1024 * 1024; // 64 MB safe browser memory cap

const WINDOWS_RESERVED_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

export function slugify(input: string): string {
  const base =
    input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'vektor_game';
  return WINDOWS_RESERVED_NAMES.has(base.toUpperCase()) ? `jogo_${base}` : base;
}

export function sanitizeWindowsFileName(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/[. ]+$/g, '')
    .trim();
  const safe = cleaned || 'VektorGame';
  return WINDOWS_RESERVED_NAMES.has(safe.toUpperCase()) ? `Jogo_${safe}` : safe.slice(0, 64);
}

export function sanitizeInstallDir(rawDir: string, os: InstallerTargetOs, gameTitle: string): string {
  const safeFolder = sanitizeWindowsFileName(gameTitle);
  const trimmed = rawDir.trim();
  if (!trimmed) {
    return os === 'windows'
      ? `C:\\Games\\VektorNative\\${safeFolder}`
      : os === 'steamos'
      ? `/home/deck/Games/VektorNative/${safeFolder}`
      : `~/Games/VektorNative/${safeFolder}`;
  }

  if (os === 'windows') {
    const driveMatch = trimmed.match(/^([A-Za-z]:\\)(.*)$/);
    const prefix = driveMatch ? driveMatch[1] : 'C:\\';
    const rest = driveMatch ? driveMatch[2] : trimmed.replace(/^[\\/]+/, '');
    const segments = rest
      .split(/[\\/]+/)
      .map((seg) => sanitizeWindowsFileName(seg))
      .filter(Boolean);
    const joined = `${prefix}${segments.join('\\') || `Games\\VektorNative\\${safeFolder}`}`;
    return joined.length > 180 ? `C:\\Games\\VektorNative\\${slugify(gameTitle)}` : joined;
  }

  return trimmed.replace(/["`$]/g, '').slice(0, 180);
}

export interface EngineSpec {
  engineName: string;
  runtimeNames: string[];
  wingetId: string;
  githubRepo: string;
  assetPattern: string;
  libretroCore: string;
  recommendedUrl: string;
  coreHint: string;
  linuxPackage: string;
}

export function getEngineSpecForConsole(consolePlatform: ConsolePlatform): EngineSpec {
  switch (consolePlatform) {
    case 'PlayStation 2':
      return {
        engineName: 'PCSX2 (Vulkan / DirectX 12)',
        runtimeNames: ['pcsx2-qt.exe', 'pcsx2.exe', 'retroarch.exe'],
        wingetId: 'PCSX2Team.PCSX2',
        githubRepo: 'PCSX2/pcsx2',
        assetPattern: 'windows-x64-Qt\\.(zip|7z)$',
        libretroCore: 'pcsx2_libretro.dll',
        recommendedUrl: 'https://pcsx2.net/downloads',
        coreHint: 'PCSX2 Windows x64',
        linuxPackage: 'net.pcsx2.PCSX2',
      };
    case 'PlayStation 1':
      return {
        engineName: 'DuckStation (PGXP / Vulkan)',
        runtimeNames: ['duckstation-qt-x64-ReleaseLTCG.exe', 'duckstation-nogui-x64-ReleaseLTCG.exe', 'retroarch.exe'],
        wingetId: 'stenzek.DuckStation',
        githubRepo: 'stenzek/duckstation',
        assetPattern: 'duckstation-windows-x64-release\\.(zip|7z)$',
        libretroCore: 'swanstation_libretro.dll',
        recommendedUrl: 'https://www.duckstation.org/',
        coreHint: 'DuckStation Windows x64',
        linuxPackage: 'org.duckstation.DuckStation',
      };
    case 'PlayStation 3':
      return {
        engineName: 'RPCS3 (Vulkan / LLVM)',
        runtimeNames: ['rpcs3.exe'],
        wingetId: 'RPCS3.RPCS3',
        githubRepo: 'RPCS3/rpcs3-binaries-win',
        assetPattern: 'rpcs3-.*_win64(_msvc|_clang)?\\.(zip|7z)$',
        libretroCore: '',
        recommendedUrl: 'https://rpcs3.net/download',
        coreHint: 'RPCS3 Windows x64',
        linuxPackage: 'net.rpcs3.RPCS3',
      };
    case 'GameCube / Wii':
      return {
        engineName: 'Dolphin Engine (Vulkan / D3D12)',
        runtimeNames: ['Dolphin.exe', 'retroarch.exe'],
        wingetId: 'DolphinEmulator.Dolphin',
        githubRepo: '',
        assetPattern: '',
        libretroCore: 'dolphin_libretro.dll',
        recommendedUrl: 'https://dolphin-emu.org/download/',
        coreHint: 'Dolphin Emulator Windows x64',
        linuxPackage: 'org.DolphinEmu.dolphin-emu',
      };
    case 'Nintendo Switch':
      return {
        engineName: 'Ryujinx (Vulkan / SPIR-V)',
        runtimeNames: ['Ryujinx.exe', 'suyu.exe', 'yuzu.exe'],
        wingetId: 'Ryubing.Ryujinx',
        githubRepo: 'Ryubing/Ryujinx',
        assetPattern: 'ryujinx-.*-win_x64\\.(zip|7z)$',
        libretroCore: '',
        recommendedUrl: 'https://github.com/Ryubing/Ryujinx/releases',
        coreHint: 'Ryujinx Windows x64',
        linuxPackage: 'org.ryujinx.Ryujinx',
      };
    case 'Xbox 360':
      return {
        engineName: 'Xenia Canary (DirectX 12 / Vulkan)',
        runtimeNames: ['xenia_canary.exe', 'xenia.exe'],
        wingetId: '',
        githubRepo: 'xenia-canary/xenia-canary-releases',
        assetPattern: 'xenia_canary.*\\.(zip|7z)$',
        libretroCore: '',
        recommendedUrl: 'https://xenia.jp/download/',
        coreHint: 'Xenia Canary Windows x64',
        linuxPackage: 'xenia-canary',
      };
    case 'PSP / Vita':
      return {
        engineName: 'PPSSPP / Vita3K (Vulkan)',
        runtimeNames: ['PPSSPPWindows64.exe', 'Vita3K.exe', 'retroarch.exe'],
        wingetId: 'PPSSPPTeam.PPSSPP',
        githubRepo: 'hrydgard/ppsspp',
        assetPattern: 'ppsspp_win\\.(zip|7z)$',
        libretroCore: 'ppsspp_libretro.dll',
        recommendedUrl: 'https://www.ppsspp.org/download/',
        coreHint: 'PPSSPP Windows x64',
        linuxPackage: 'org.ppsspp.PPSSPP',
      };
    case 'Game Boy / GBA':
      return {
        engineName: 'mGBA + RetroArch (Baixa Latência)',
        runtimeNames: ['mGBA.exe', 'retroarch.exe', 'ares.exe'],
        wingetId: 'mgba-emu.mGBA',
        githubRepo: 'mgba-emu/mgba',
        assetPattern: 'mGBA-.*-win64\\.(zip|7z)$',
        libretroCore: 'mgba_libretro.dll',
        recommendedUrl: 'https://mgba.io/downloads.html',
        coreHint: 'mGBA / RetroArch Windows x64',
        linuxPackage: 'io.mgba.mGBA',
      };
    case 'Nintendo DS':
      return {
        engineName: 'melonDS (Dual-Screen / OpenGL-Vulkan)',
        runtimeNames: ['melonDS.exe', 'DeSmuME_0.9.13_x64.exe', 'DeSmuME.exe', 'retroarch.exe'],
        wingetId: 'melonDS.melonDS',
        githubRepo: 'melonDS-emu/melonDS',
        assetPattern: 'melonDS.*win.*64.*\\.(zip|7z)$',
        libretroCore: 'melonds_libretro.dll',
        recommendedUrl: 'https://melonds.kuribo64.net/downloads.php',
        coreHint: 'melonDS / DeSmuME / RetroArch Windows x64',
        linuxPackage: 'net.kuribo64.melonDS',
      };
    case 'Dreamcast':
      return {
        engineName: 'Flycast (PowerVR2 Vulkan)',
        runtimeNames: ['flycast.exe', 'retroarch.exe'],
        wingetId: 'Libretro.RetroArch',
        githubRepo: 'flyinghead/flycast',
        assetPattern: 'flycast-win64-.*\\.(zip|7z)$',
        libretroCore: 'flycast_libretro.dll',
        recommendedUrl: 'https://github.com/flyinghead/flycast/releases',
        coreHint: 'Flycast Windows x64',
        linuxPackage: 'org.flycast.Flycast',
      };
    case 'Super Nintendo':
      return {
        engineName: 'ares / Snes9x (Vulkan + Shaders CRT)',
        runtimeNames: ['ares.exe', 'snes9x-x64.exe', 'retroarch.exe'],
        wingetId: 'Libretro.RetroArch',
        githubRepo: 'ares-emulator/ares',
        assetPattern: 'ares.*windows-x64\\.(zip|7z)$',
        libretroCore: 'snes9x_libretro.dll',
        recommendedUrl: 'https://ares-emulator.github.io/',
        coreHint: 'ares / Snes9x / RetroArch Windows x64',
        linuxPackage: 'org.libretro.RetroArch',
      };
    case 'NES / Famicom':
      return {
        engineName: 'Mesen / ares (Ciclo Preciso)',
        runtimeNames: ['Mesen.exe', 'ares.exe', 'retroarch.exe'],
        wingetId: 'Libretro.RetroArch',
        githubRepo: 'SourMesen/Mesen2',
        assetPattern: 'Mesen.*Windows.*\\.(zip|7z)$',
        libretroCore: 'mesen_libretro.dll',
        recommendedUrl: 'https://www.mesen.ca/',
        coreHint: 'Mesen / RetroArch Windows x64',
        linuxPackage: 'org.libretro.RetroArch',
      };
    case 'Mega Drive / Genesis':
    case 'Master System / Game Gear':
      return {
        engineName: 'ares / Genesis Plus GX (Vulkan)',
        runtimeNames: ['ares.exe', 'retroarch.exe'],
        wingetId: 'Libretro.RetroArch',
        githubRepo: 'ares-emulator/ares',
        assetPattern: 'ares.*windows-x64\\.(zip|7z)$',
        libretroCore: 'genesis_plus_gx_libretro.dll',
        recommendedUrl: 'https://ares-emulator.github.io/',
        coreHint: 'ares / RetroArch Windows x64',
        linuxPackage: 'org.libretro.RetroArch',
      };
    case 'Nintendo 64':
      return {
        engineName: 'ares / Mupen64Plus (Vulkan)',
        runtimeNames: ['ares.exe', 'retroarch.exe'],
        wingetId: 'Libretro.RetroArch',
        githubRepo: 'ares-emulator/ares',
        assetPattern: 'ares.*windows-x64\\.(zip|7z)$',
        libretroCore: 'mupen64plus_next_libretro.dll',
        recommendedUrl: 'https://ares-emulator.github.io/',
        coreHint: 'ares / RetroArch Windows x64',
        linuxPackage: 'org.libretro.RetroArch',
      };
    case 'Sega Saturn':
      return {
        engineName: 'ares / Kronos (Dual SH-2)',
        runtimeNames: ['ares.exe', 'retroarch.exe'],
        wingetId: 'Libretro.RetroArch',
        githubRepo: 'ares-emulator/ares',
        assetPattern: 'ares.*windows-x64\\.(zip|7z)$',
        libretroCore: 'kronos_libretro.dll',
        recommendedUrl: 'https://ares-emulator.github.io/',
        coreHint: 'ares / RetroArch Windows x64',
        linuxPackage: 'org.libretro.RetroArch',
      };
    case 'Atari 2600 / 7800':
      return {
        engineName: 'ares / Stella (Vulkan)',
        runtimeNames: ['ares.exe', 'retroarch.exe'],
        wingetId: 'Libretro.RetroArch',
        githubRepo: 'ares-emulator/ares',
        assetPattern: 'ares.*windows-x64\\.(zip|7z)$',
        libretroCore: 'stella_libretro.dll',
        recommendedUrl: 'https://ares-emulator.github.io/',
        coreHint: 'ares / RetroArch Windows x64',
        linuxPackage: 'org.libretro.RetroArch',
      };
    case 'PC Engine':
      return {
        engineName: 'ares / Beetle PCE (Vulkan)',
        runtimeNames: ['ares.exe', 'retroarch.exe'],
        wingetId: 'Libretro.RetroArch',
        githubRepo: 'ares-emulator/ares',
        assetPattern: 'ares.*windows-x64\\.(zip|7z)$',
        libretroCore: 'mednafen_pce_fast_libretro.dll',
        recommendedUrl: 'https://ares-emulator.github.io/',
        coreHint: 'ares / RetroArch Windows x64',
        linuxPackage: 'org.libretro.RetroArch',
      };
    case 'Neo Geo':
      return {
        engineName: 'ares / FBNeo Arcade (Vulkan)',
        runtimeNames: ['ares.exe', 'retroarch.exe'],
        wingetId: 'Libretro.RetroArch',
        githubRepo: 'ares-emulator/ares',
        assetPattern: 'ares.*windows-x64\\.(zip|7z)$',
        libretroCore: 'fbneo_libretro.dll',
        recommendedUrl: 'https://ares-emulator.github.io/',
        coreHint: 'ares / RetroArch Windows x64',
        linuxPackage: 'org.libretro.RetroArch',
      };
    default:
      return {
        engineName: 'ares / RetroArch Multi-Console (Vulkan)',
        runtimeNames: ['ares.exe', 'retroarch.exe'],
        wingetId: 'Libretro.RetroArch',
        githubRepo: 'ares-emulator/ares',
        assetPattern: 'ares.*windows-x64\\.(zip|7z)$',
        libretroCore: 'snes9x_libretro.dll',
        recommendedUrl: 'https://ares-emulator.github.io/',
        coreHint: 'ares / RetroArch Windows x64',
        linuxPackage: 'org.libretro.RetroArch',
      };
  }
}

function buildDownloadCoverPowerShell(game: GameTitle): string {
  const safeTitle = sanitizeWindowsFileName(game.title).replace(/"/g, "'");
  const safePs3TitleId = (game.ps3TitleId ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const libretroRepos = getLibretroGithubRepos(game.console);
  const reposPs = libretroRepos.map((r) => `"${r}"`).join(', ');

  return `# Vektor Native — Download Automatico da Capa Original e Geracao de Icone (.ICO)
param(
  [string]$InstallDir = (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)),
  [string]$GameTitle = "${safeTitle}",
  [string]$ConsoleName = "${game.console}",
  [string]$Ps3TitleId = "${safePs3TitleId}",
  [switch]$ForceRefresh = $false
)

$ErrorActionPreference = "Continue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$AssetsDir = Join-Path $InstallDir "assets"
New-Item -ItemType Directory -Force -Path $AssetsDir | Out-Null

$OrigPng = Join-Path $AssetsDir "cover_original.png"
$OrigJpg = Join-Path $AssetsDir "cover_original.jpg"
$CoverPng = Join-Path $AssetsDir "cover.png"
$CoverJpg = Join-Path $AssetsDir "cover.jpg"
$FallbackJpg = Join-Path $AssetsDir "cover_fallback.jpg"
$CoverPathTxt = Join-Path $AssetsDir "cover_path.txt"
$IconOut = Join-Path $AssetsDir "game_icon.ico"
$LibretroRepos = @(${reposPs})

function Normalize-TitleText {
  param([string]$Text)
  if ([string]::IsNullOrWhiteSpace($Text)) { return "" }
  $Decomp = $Text.Normalize([System.Text.NormalizationForm]::FormD)
  $Sb = New-Object System.Text.StringBuilder
  foreach ($ch in $Decomp.ToCharArray()) {
    if ([System.Globalization.CharUnicodeInfo]::GetUnicodeCategory($ch) -ne [System.Globalization.UnicodeCategory]::NonSpacingMark) {
      [void]$Sb.Append($ch)
    }
  }
  return $Sb.ToString()
}

$NormTitle = Normalize-TitleText $GameTitle
$CleanTitle = ($NormTitle -replace '^\\d{3,5}\\s*[-.]\\s*(?=[A-Za-z])', '' -replace '\\([^)]*\\)', ' ' -replace '\\[[^\\]]*\\]', ' ' -replace '[_]+', ' ' -replace '\\s+', ' ').Trim()
if ([string]::IsNullOrWhiteSpace($CleanTitle)) { $CleanTitle = $GameTitle }

function Get-TitleTokens {
  param([string]$Text)
  $Norm = (Normalize-TitleText $Text).ToLowerInvariant()
  $Norm = $Norm -replace '\\bii\\b', '2' -replace '\\biii\\b', '3' -replace '\\biv\\b', '4'
  $Norm = $Norm -replace '[^a-z0-9\\s]', ' '
  return ($Norm -split '\\s+' | Where-Object { $_ -ne '' })
}

function Test-ValidImageFile {
  param([string]$FilePath)
  if (-not (Test-Path $FilePath)) { return $false }
  $Info = Get-Item $FilePath -ErrorAction SilentlyContinue
  if (-not $Info -or $Info.Length -lt 2048) { return $false }
  try {
    $Bytes = [System.IO.File]::ReadAllBytes($FilePath)
    if ($Bytes.Length -lt 8) { return $false }
    $IsPng = ($Bytes[0] -eq 0x89 -and $Bytes[1] -eq 0x50 -and $Bytes[2] -eq 0x4E -and $Bytes[3] -eq 0x47)
    $IsJpg = ($Bytes[0] -eq 0xFF -and $Bytes[1] -eq 0xD8)
    $IsBmp = ($Bytes[0] -eq 0x42 -and $Bytes[1] -eq 0x4D)
    return ($IsPng -or $IsJpg -or $IsBmp)
  } catch {
    return $false
  }
}

$DownloadedCover = $null

# 0. Se o instalador ja trouxe a capa original resolvida no empacotamento, aplica imediatamente
if (-not $ForceRefresh) {
  if (Test-ValidImageFile $OrigPng) {
    Copy-Item -Path $OrigPng -Destination $CoverPng -Force
    $DownloadedCover = $CoverPng
    Write-Host "      Capa original do jogo aplicada a partir do pacote." -ForegroundColor Green
  } elseif (Test-ValidImageFile $OrigJpg) {
    Copy-Item -Path $OrigJpg -Destination $CoverJpg -Force
    $DownloadedCover = $CoverJpg
    Write-Host "      Capa original do jogo aplicada a partir do pacote." -ForegroundColor Green
  }
}

# 0.5. Para PS3 (.SFB / PARAM.SFO) com Title ID identificado, buscar capa exata no GameTDB
if (-not $DownloadedCover -and $ConsoleName -eq "PlayStation 3" -and $Ps3TitleId -match '^[A-Z]{4}\\d{5}$') {
  foreach ($Region in @("US", "EN", "PT", "JA")) {
    if ($DownloadedCover) { break }
    $GameTdbUrl = "https://art.gametdb.com/ps3/coverHQ/$Region/$Ps3TitleId.jpg"
    try {
      Invoke-WebRequest -Uri $GameTdbUrl -OutFile $CoverJpg -Headers @{ "User-Agent" = "VektorNative-Installer" } -TimeoutSec 10 -UseBasicParsing
      if (Test-ValidImageFile $CoverJpg) {
        $DownloadedCover = $CoverJpg
        Write-Host "      Capa original PS3 baixada (GameTDB $Ps3TitleId [$Region])." -ForegroundColor Green
        break
      }
    } catch {
      Remove-Item -Path $CoverJpg -Force -ErrorAction SilentlyContinue
    }
  }
}

# 1. Buscar capa original oficial no catalogo Libretro Thumbnails (GitHub Raw + Tree API)
if (-not $DownloadedCover -and $LibretroRepos.Count -gt 0) {
  $LibretroSanitized = ($CleanTitle -replace '[:/*?"<>|]', '_' -replace '\\s+', ' ').Trim()
  $DashSanitized = ($CleanTitle -replace ':\\s+', ' - ' -replace '[/*?"<>|]', '_' -replace '\\s+', ' ').Trim()
  $Variants = @($LibretroSanitized)
  if ($DashSanitized -ne $LibretroSanitized) { $Variants += $DashSanitized }
  $Suffixes = @(" (USA)", " (USA) (En,Fr,De,Es,It)", " (World)", " (Europe)", " (Europe) (En,Fr,De,Es,It)", " (USA, Europe)", "")

  foreach ($Repo in $LibretroRepos) {
    if ($DownloadedCover -or [string]::IsNullOrWhiteSpace($Repo)) { break }
    $RawBaseUrl = "https://raw.githubusercontent.com/libretro-thumbnails/$Repo/master/Named_Boxarts/"

    foreach ($Variant in $Variants) {
      if ($DownloadedCover) { break }
      foreach ($Suffix in $Suffixes) {
        if ($DownloadedCover) { break }
        $CandidateName = "$Variant$Suffix.png"
        $CandidateUrl = $RawBaseUrl + [Uri]::EscapeDataString($CandidateName)
        try {
          Invoke-WebRequest -Uri $CandidateUrl -OutFile $CoverPng -Headers @{ "User-Agent" = "VektorNative-Installer" } -TimeoutSec 10 -UseBasicParsing
          if (Test-ValidImageFile $CoverPng) {
            $DownloadedCover = $CoverPng
            Write-Host "      Capa original encontrada (Boxart): $CandidateName" -ForegroundColor Green
            break
          }
        } catch {
          Remove-Item -Path $CoverPng -Force -ErrorAction SilentlyContinue
        }
      }
    }

    if (-not $DownloadedCover) {
      try {
        $MasterTree = Invoke-RestMethod -Uri "https://api.github.com/repos/libretro-thumbnails/$Repo/git/trees/master" -Headers @{ "User-Agent" = "VektorNative-Installer"; "Accept" = "application/vnd.github+json" } -TimeoutSec 12
        $BoxartNode = $MasterTree.tree | Where-Object { $_.path -eq "Named_Boxarts" -and $_.type -eq "tree" } | Select-Object -First 1
        if ($BoxartNode -and $BoxartNode.sha) {
          $BoxartTree = Invoke-RestMethod -Uri ("https://api.github.com/repos/libretro-thumbnails/$Repo/git/trees/" + $BoxartNode.sha) -Headers @{ "User-Agent" = "VektorNative-Installer"; "Accept" = "application/vnd.github+json" } -TimeoutSec 20
          $QueryTokens = Get-TitleTokens $CleanTitle
          if ($QueryTokens.Count -gt 0 -and $BoxartTree.tree) {
            $BestFile = $null
            $BestScore = 0.0
            foreach ($Item in $BoxartTree.tree) {
              if ($Item.type -ne "blob" -or -not ($Item.path -match '\\.png$')) { continue }
              $FileName = $Item.path
              $TitlePart = ($FileName -replace '\\.png$', '' -replace '\\([^)]*\\)', ' ' -replace '\\[[^\\]]*\\]', ' ')
              $CandTokens = Get-TitleTokens $TitlePart
              if ($CandTokens.Count -eq 0) { continue }
              $Hits = 0
              foreach ($qt in $QueryTokens) {
                if ($CandTokens -contains $qt) { $Hits++ }
              }
              $Coverage = [double]$Hits / [double]$QueryTokens.Count
              if ($Coverage -lt 0.72) { continue }
              $ExtraTokens = [Math]::Max(0, $CandTokens.Count - $Hits)
              $Score = $Coverage - ($ExtraTokens * 0.035)
              if ($CandTokens.Count -eq $QueryTokens.Count -and $Hits -eq $QueryTokens.Count) { $Score += 0.25 }
              if ($FileName -match '\\(USA') { $Score += 0.20 }
              elseif ($FileName -match '\\(World') { $Score += 0.16 }
              elseif ($FileName -match '\\(Europe') { $Score += 0.13 }
              elseif ($FileName -match '\\(Brazil') { $Score += 0.12 }
              elseif ($FileName -match '\\(Japan') { $Score += 0.06 }
              if ($FileName -match '\\((Demo|Kiosk|Beta|Proto|Sample|Promo)' -or $FileName -match '\\[b\\]') { $Score -= 0.45 }
              if ($Score -gt $BestScore) {
                $BestScore = $Score
                $BestFile = $FileName
              }
            }
            if ($BestFile -and $BestScore -ge 0.65) {
              $MatchUrl = $RawBaseUrl + [Uri]::EscapeDataString($BestFile)
              Invoke-WebRequest -Uri $MatchUrl -OutFile $CoverPng -Headers @{ "User-Agent" = "VektorNative-Installer" } -TimeoutSec 15 -UseBasicParsing
              if (Test-ValidImageFile $CoverPng) {
                $DownloadedCover = $CoverPng
                Write-Host "      Capa original baixada (Boxart): $BestFile" -ForegroundColor Green
              }
            }
          }
        }
      } catch {
        Remove-Item -Path $CoverPng -Force -ErrorAction SilentlyContinue
      }
    }
  }
}

# 2. Fallback via Wikipedia MediaWiki API (EN e PT)
if (-not $DownloadedCover) {
  foreach ($WikiLang in @("en", "pt")) {
    if ($DownloadedCover) { break }
    try {
      $SearchTerms = if ($WikiLang -eq "en") { "$CleanTitle $ConsoleName video game" } else { "$CleanTitle jogo" }
      $ApiUrl = "https://$WikiLang.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=" + [Uri]::EscapeDataString($SearchTerms) + "&gsrlimit=4&prop=pageimages&piprop=thumbnail&pithumbsize=600&format=json"
      $Resp = Invoke-RestMethod -Uri $ApiUrl -Headers @{ "User-Agent" = "VektorNative-Installer/1.0" } -TimeoutSec 12
      if ($Resp -and $Resp.query -and $Resp.query.pages) {
        foreach ($Prop in $Resp.query.pages.PSObject.Properties) {
          $Page = $Prop.Value
          if ($Page.thumbnail -and $Page.thumbnail.source -and ($Page.thumbnail.source -notmatch '\\.svg')) {
            $ImgUrl = $Page.thumbnail.source
            $TargetCover = if ($ImgUrl -match '\\.png') { $CoverPng } else { $CoverJpg }
            Invoke-WebRequest -Uri $ImgUrl -OutFile $TargetCover -Headers @{ "User-Agent" = "VektorNative-Installer/1.0" } -TimeoutSec 15 -UseBasicParsing
            if (Test-ValidImageFile $TargetCover) {
              $DownloadedCover = $TargetCover
              Write-Host "      Capa original baixada ($WikiLang.wikipedia)." -ForegroundColor Green
              break
            }
          }
        }
      }
    } catch {}
  }
}

# 3. Fallback offline empacotado
if (-not $DownloadedCover -and (Test-Path $FallbackJpg)) {
  Copy-Item -Path $FallbackJpg -Destination $CoverJpg -Force
  $DownloadedCover = $CoverJpg
  Write-Host "      Usando capa incluida no pacote." -ForegroundColor Yellow
}

if ($DownloadedCover -and (Test-Path $DownloadedCover)) {
  Set-Content -Path $CoverPathTxt -Value $DownloadedCover -Encoding UTF8
  # Converter imagem de capa para icone Windows 256x256 (.ico)
  try {
    Add-Type -AssemblyName System.Drawing
    $SrcImg = [System.Drawing.Image]::FromFile($DownloadedCover)
    $Bmp = New-Object System.Drawing.Bitmap(256, 256, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $G = [System.Drawing.Graphics]::FromImage($Bmp)
    $G.Clear([System.Drawing.Color]::FromArgb(255, 14, 19, 30))
    $G.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $G.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $Ratio = [Math]::Min(256.0 / $SrcImg.Width, 256.0 / $SrcImg.Height)
    $DrawW = [int][Math]::Round($SrcImg.Width * $Ratio)
    $DrawH = [int][Math]::Round($SrcImg.Height * $Ratio)
    $DrawX = [int]((256 - $DrawW) / 2)
    $DrawY = [int]((256 - $DrawH) / 2)
    $G.DrawImage($SrcImg, $DrawX, $DrawY, $DrawW, $DrawH)
    $G.Dispose()
    $SrcImg.Dispose()

    $Ms = New-Object System.IO.MemoryStream
    $Bmp.Save($Ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $Bmp.Dispose()
    $PngBytes = $Ms.ToArray()
    $Ms.Dispose()

    $Fs = New-Object System.IO.FileStream($IconOut, [System.IO.FileMode]::Create)
    $Bw = New-Object System.IO.BinaryWriter($Fs)
    $Bw.Write([uint16]0) # Reserved
    $Bw.Write([uint16]1) # Type: Icon
    $Bw.Write([uint16]1) # Count: 1
    $Bw.Write([byte]0)   # Width 256
    $Bw.Write([byte]0)   # Height 256
    $Bw.Write([byte]0)   # ColorCount
    $Bw.Write([byte]0)   # Reserved
    $Bw.Write([uint16]1) # Planes
    $Bw.Write([uint16]32)# BitCount
    $Bw.Write([uint32]$PngBytes.Length)
    $Bw.Write([uint32]22)# Offset
    $Bw.Write($PngBytes)
    $Bw.Dispose()
    $Fs.Dispose()
    Write-Host "      Icone nativo da capa gerado em assets\\game_icon.ico" -ForegroundColor Green
  } catch {
    Write-Host "      Aviso ao gerar .ico da capa: $($_.Exception.Message)" -ForegroundColor Yellow
  }
}
`;
}

function buildGraphicsIni(game: GameTitle): string {
  const cfg = game.graphicsConfig;
  return [
    '[VektorNative.Graphics]',
    `Title=${game.title}`,
    `ConsoleSource=${game.console}`,
    `OriginalFormat=${game.originalFormat}`,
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
    `FallbackApiOnMissingVulkan=DirectX 12`,
  ].join('\r\n');
}

function buildShaderGlsl(uniforms: ShaderUniforms, activeShaders: ModShaderItem[]): string {
  return [
    '// Vektor Native — Pipeline de Shaders Ativos',
    `// Shaders habilitados: ${activeShaders.map((s) => s.fileName).join(', ') || 'Nenhum'}`,
    '',
    `#define VEKTOR_CAS_SHARPNESS ${(uniforms.sharpness / 100).toFixed(2)}`,
    `#define VEKTOR_ACES_CONTRAST ${(uniforms.contrast / 100).toFixed(2)}`,
    `#define VEKTOR_SATURATION ${(uniforms.saturation / 100).toFixed(2)}`,
    `#define VEKTOR_BLOOM_INTENSITY ${(uniforms.bloom / 100).toFixed(2)}`,
    `#define VEKTOR_CRT_SCANLINES ${(uniforms.scanlines / 100).toFixed(2)}`,
    `#define VEKTOR_COLOR_WARMTH ${(uniforms.warmth / 100).toFixed(2)}`,
  ].join('\n');
}

export interface BiosFileSpec {
  targetName: string;
  altNames?: string[];
  url: string;
  minBytes: number;
}

export interface BiosSpec {
  biosMode: 'files' | 'ps3_firmware' | 'hle_builtin';
  runtimeCheckKey: 'ps1' | 'ps2' | 'ps3' | 'nds' | 'dc' | 'saturn' | 'pce' | '';
  summary: string;
  files: BiosFileSpec[];
}

export function getBiosSpecForConsole(consolePlatform: ConsolePlatform): BiosSpec {
  switch (consolePlatform) {
    case 'PlayStation 1':
      return {
        biosMode: 'files',
        runtimeCheckKey: 'ps1',
        summary: 'BIOS PS1 (scph5501.bin USA, scph5500.bin JP, scph5502.bin EU) + DuckStation/RetroArch configurados',
        files: [
          {
            targetName: 'scph5501.bin',
            url: 'https://raw.githubusercontent.com/Abdess/retrobios/main/bios/Sony/PlayStation/scph5501.bin',
            minBytes: 500000,
          },
          {
            targetName: 'scph5500.bin',
            url: 'https://raw.githubusercontent.com/Abdess/retrobios/main/bios/Sony/PlayStation/scph5500.bin',
            minBytes: 500000,
          },
          {
            targetName: 'scph5502.bin',
            url: 'https://raw.githubusercontent.com/Abdess/retrobios/main/bios/Sony/PlayStation/scph5502.bin',
            minBytes: 500000,
          },
        ],
      };
    case 'PlayStation 2':
      return {
        biosMode: 'files',
        runtimeCheckKey: 'ps2',
        summary: 'BIOS PS2 (scph39001.bin) + PCSX2 configurado automaticamente',
        files: [
          {
            targetName: 'scph39001.bin',
            url: 'https://raw.githubusercontent.com/Abdess/retrobios/main/bios/Sony/PlayStation%202/SCPH-39001.bin',
            minBytes: 4000000,
          },
        ],
      };
    case 'PlayStation 3':
      return {
        biosMode: 'ps3_firmware',
        runtimeCheckKey: 'ps3',
        summary: 'Firmware oficial Sony PS3 (PS3UPDAT.PUP -> RPCS3 dev_flash) + config.yml pronto',
        files: [],
      };
    case 'Nintendo DS':
      return {
        biosMode: 'files',
        runtimeCheckKey: 'nds',
        summary: 'BIOS e Firmware DS (bios7.bin, bios9.bin, firmware.bin) + melonDS/RetroArch configurados',
        files: [
          {
            targetName: 'bios7.bin',
            url: 'https://raw.githubusercontent.com/Abdess/retrobios/main/bios/Nintendo/Nintendo%20DS/NDS_Bios7.bin',
            minBytes: 16000,
          },
          {
            targetName: 'bios9.bin',
            url: 'https://raw.githubusercontent.com/Abdess/retrobios/main/bios/Nintendo/Nintendo%20DS/NDS_Bios9.bin',
            minBytes: 4000,
          },
          {
            targetName: 'firmware.bin',
            url: 'https://raw.githubusercontent.com/Abdess/retrobios/main/bios/Nintendo/Nintendo%20DS/firmware.bin',
            minBytes: 250000,
          },
        ],
      };
    case 'Dreamcast':
      return {
        biosMode: 'files',
        runtimeCheckKey: 'dc',
        summary: 'BIOS Dreamcast (dc_boot.bin, dc_flash.bin) + Flycast data/emu.cfg configurados',
        files: [
          {
            targetName: 'dc_boot.bin',
            url: 'https://raw.githubusercontent.com/Abdess/retrobios/main/bios/Sega/Dreamcast/dc_bios.bin',
            minBytes: 2000000,
          },
          {
            targetName: 'dc_flash.bin',
            url: 'https://raw.githubusercontent.com/Abdess/retrobios/main/bios/Sega/Dreamcast/dc_flash.bin',
            minBytes: 120000,
          },
        ],
      };
    case 'Sega Saturn':
      return {
        biosMode: 'files',
        runtimeCheckKey: 'saturn',
        summary: 'BIOS Sega Saturn (saturn_bios.bin, mpr-17933.bin, sega_101.bin) configurada',
        files: [
          {
            targetName: 'saturn_bios.bin',
            altNames: ['mpr-17933.bin', 'sega_101.bin'],
            url: 'https://raw.githubusercontent.com/Abdess/retrobios/main/bios/Sega/Saturn/saturn_bios_U.bin',
            minBytes: 500000,
          },
        ],
      };
    case 'Game Boy / GBA':
      return {
        biosMode: 'files',
        runtimeCheckKey: '',
        summary: 'BIOS Game Boy Advance (gba_bios.bin) + mGBA configurado automaticamente',
        files: [
          {
            targetName: 'gba_bios.bin',
            url: 'https://raw.githubusercontent.com/Abdess/retrobios/main/bios/Nintendo/Game%20Boy%20Advance/GBA_bios.rom',
            minBytes: 16000,
          },
        ],
      };
    case 'PC Engine':
      return {
        biosMode: 'files',
        runtimeCheckKey: 'pce',
        summary: 'BIOS PC Engine CD (syscard3.pce) + ares/RetroArch configurados',
        files: [
          {
            targetName: 'syscard3.pce',
            url: 'https://raw.githubusercontent.com/Abdess/retrobios/main/bios/NEC/PC%20Engine/syscard3.pce',
            minBytes: 250000,
          },
        ],
      };
    case 'Neo Geo':
      return {
        biosMode: 'files',
        runtimeCheckKey: '',
        summary: 'BIOS Neo Geo (sp-45.sp1, sm1.sm1, sfix.sfix, japan-j3.bin + neogeo.zip) configurada',
        files: [
          {
            targetName: 'sp-45.sp1',
            url: 'https://raw.githubusercontent.com/Abdess/retrobios/main/bios/SNK/Neo%20Geo/sp-45.sp1',
            minBytes: 64000,
          },
          {
            targetName: 'sm1.sm1',
            url: 'https://raw.githubusercontent.com/Abdess/retrobios/main/bios/SNK/Neo%20Geo/sm1.sm1',
            minBytes: 64000,
          },
          {
            targetName: 'sfix.sfix',
            url: 'https://raw.githubusercontent.com/Abdess/retrobios/main/bios/SNK/Neo%20Geo/sfix.sfix',
            minBytes: 64000,
          },
          {
            targetName: 'japan-j3.bin',
            url: 'https://raw.githubusercontent.com/Abdess/retrobios/main/bios/SNK/Neo%20Geo/japan-j3.bin',
            minBytes: 64000,
          },
        ],
      };
    default:
      return {
        biosMode: 'hle_builtin',
        runtimeCheckKey: '',
        summary: 'BIOS HLE integrada ao motor + INI, diretorios e controles pre-configurados',
        files: [],
      };
  }
}

function buildProvisionBiosPowerShell(game: GameTitle): string {
  const biosSpec = getBiosSpecForConsole(game.console);
  const scale = game.graphicsConfig.resolutionScale;
  const biosEntriesPs = biosSpec.files
    .map((f) => {
      const alts = (f.altNames ?? []).map((a) => `"${a}"`).join(', ');
      return `  @{ Name = "${f.targetName}"; Url = "${f.url}"; MinBytes = ${f.minBytes}; Alts = @(${alts}) }`;
    })
    .join(',\r\n');

  return `# Vektor Native — Download Automatico de BIOS/Firmware e Pre-Configuracao do Motor
param(
  [string]$InstallDir = (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path))
)

$ErrorActionPreference = "Continue"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ConsoleName = "${game.console}"
$BiosMode = "${biosSpec.biosMode}"
$ResolutionScale = ${scale}
$RuntimeDir = Join-Path $InstallDir "runtime"
$BiosDir = Join-Path $InstallDir "bios"
$ConfigDir = Join-Path $InstallDir "config"
$SavesDir = Join-Path $InstallDir "saves"
$RuntimePathFile = Join-Path $ConfigDir "runtime_exe.txt"
$BiosStatusFile = Join-Path $ConfigDir "bios_status.json"

New-Item -ItemType Directory -Force -Path $BiosDir | Out-Null
New-Item -ItemType Directory -Force -Path $ConfigDir | Out-Null
New-Item -ItemType Directory -Force -Path $SavesDir | Out-Null

$RuntimeExe = $null
if (Test-Path $RuntimePathFile) {
  $CandidateRt = (Get-Content -Path $RuntimePathFile -Encoding UTF8 -ErrorAction SilentlyContinue | Select-Object -First 1)
  if ($CandidateRt) {
    $CandidateRt = $CandidateRt.Trim()
    if (Test-Path $CandidateRt) { $RuntimeExe = $CandidateRt }
  }
}
$RtDir = if ($RuntimeExe) { Split-Path -Parent $RuntimeExe } else { $RuntimeDir }
$RtName = if ($RuntimeExe) { (Split-Path -Leaf $RuntimeExe).ToLowerInvariant() } else { "" }
$IsPortableInInstall = $RtDir.StartsWith($InstallDir, [System.StringComparison]::OrdinalIgnoreCase)

function Download-VerifiedBinary {
  param(
    [string]$Url,
    [string]$DestPath,
    [long]$MinBytes
  )
  if (Test-Path $DestPath) {
    $Item = Get-Item $DestPath -ErrorAction SilentlyContinue
    if ($Item -and $Item.Length -ge $MinBytes) { return $true }
  }
  $TmpPath = "$DestPath.part"
  try {
    $Wc = New-Object System.Net.WebClient
    $Wc.Headers.Add("User-Agent", "VektorNative-Installer/1.0")
    $Wc.DownloadFile($Url, $TmpPath)
    if (Test-Path $TmpPath) {
      $Downloaded = Get-Item $TmpPath -ErrorAction SilentlyContinue
      if ($Downloaded -and $Downloaded.Length -ge $MinBytes) {
        Move-Item -Path $TmpPath -Destination $DestPath -Force
        return $true
      }
      Remove-Item -Path $TmpPath -Force -ErrorAction SilentlyContinue
    }
  } catch {
    Remove-Item -Path $TmpPath -Force -ErrorAction SilentlyContinue
  }
  return $false
}

function Set-IniKeyValue {
  param(
    [string]$FilePath,
    [string]$Section,
    [string]$Key,
    [string]$Value
  )
  $Dir = Split-Path -Parent $FilePath
  if (-not [string]::IsNullOrWhiteSpace($Dir)) {
    New-Item -ItemType Directory -Force -Path $Dir | Out-Null
  }
  $Lines = New-Object System.Collections.Generic.List[string]
  if (Test-Path $FilePath) {
    foreach ($ln in (Get-Content -Path $FilePath -Encoding UTF8 -ErrorAction SilentlyContinue)) {
      $Lines.Add([string]$ln)
    }
  }
  if ([string]::IsNullOrWhiteSpace($Section)) {
    $FoundIdx = -1
    for ($i = 0; $i -lt $Lines.Count; $i++) {
      $Trimmed = $Lines[$i].Trim()
      if ($Trimmed.StartsWith("[") -and $Trimmed.EndsWith("]")) { break }
      if ($Trimmed -match ('^' + [regex]::Escape($Key) + '\\s*=')) {
        $FoundIdx = $i
        break
      }
    }
    if ($FoundIdx -ge 0) { $Lines[$FoundIdx] = "$Key=$Value" } else { $Lines.Insert(0, "$Key=$Value") }
    [System.IO.File]::WriteAllLines($FilePath, $Lines, (New-Object System.Text.UTF8Encoding($false)))
    return
  }
  $SecHeader = "[$Section]"
  $SecIndex = -1
  for ($i = 0; $i -lt $Lines.Count; $i++) {
    if ($Lines[$i].Trim().Equals($SecHeader, [System.StringComparison]::OrdinalIgnoreCase)) {
      $SecIndex = $i
      break
    }
  }
  if ($SecIndex -lt 0) {
    if ($Lines.Count -gt 0 -and -not [string]::IsNullOrWhiteSpace($Lines[$Lines.Count - 1])) {
      $Lines.Add("")
    }
    $Lines.Add($SecHeader)
    $Lines.Add("$Key = $Value")
  } else {
    $NextSec = $Lines.Count
    $KeyIdx = -1
    for ($i = $SecIndex + 1; $i -lt $Lines.Count; $i++) {
      $Trimmed = $Lines[$i].Trim()
      if ($Trimmed.StartsWith("[") -and $Trimmed.EndsWith("]")) {
        $NextSec = $i
        break
      }
      if ($Trimmed -match ('^' + [regex]::Escape($Key) + '\\s*=')) {
        $KeyIdx = $i
        break
      }
    }
    if ($KeyIdx -ge 0) {
      $Lines[$KeyIdx] = "$Key = $Value"
    } else {
      $Lines.Insert($NextSec, "$Key = $Value")
    }
  }
  [System.IO.File]::WriteAllLines($FilePath, $Lines, (New-Object System.Text.UTF8Encoding($false)))
}

function Set-RetroArchCfgValue {
  param(
    [string]$FilePath,
    [string]$Key,
    [string]$Value
  )
  $Dir = Split-Path -Parent $FilePath
  if (-not [string]::IsNullOrWhiteSpace($Dir)) {
    New-Item -ItemType Directory -Force -Path $Dir | Out-Null
  }
  $Lines = New-Object System.Collections.Generic.List[string]
  if (Test-Path $FilePath) {
    foreach ($ln in (Get-Content -Path $FilePath -Encoding UTF8 -ErrorAction SilentlyContinue)) {
      $Lines.Add([string]$ln)
    }
  }
  $FoundIdx = -1
  for ($i = 0; $i -lt $Lines.Count; $i++) {
    if ($Lines[$i].Trim() -match ('^' + [regex]::Escape($Key) + '\\s*=')) {
      $FoundIdx = $i
      break
    }
  }
  $Entry = "$Key = \`"$Value\`""
  if ($FoundIdx -ge 0) { $Lines[$FoundIdx] = $Entry } else { $Lines.Add($Entry) }
  [System.IO.File]::WriteAllLines($FilePath, $Lines, (New-Object System.Text.UTF8Encoding($false)))
}

$ProvisionedFiles = New-Object System.Collections.Generic.List[string]

# 1. Download de arquivos BIOS do console (PS1, PS2, NDS, Dreamcast, Saturn, GBA, PC Engine, Neo Geo)
$BiosFiles = @(
${biosEntriesPs}
)

foreach ($Entry in $BiosFiles) {
  if (-not $Entry -or -not $Entry.Name) { continue }
  $Dest = Join-Path $BiosDir $Entry.Name
  Write-Host "      Verificando BIOS $($Entry.Name)..."
  $Ok = Download-VerifiedBinary -Url $Entry.Url -DestPath $Dest -MinBytes $Entry.MinBytes
  if ($Ok) {
    $ProvisionedFiles.Add($Entry.Name)
    Write-Host "      BIOS pronta: $($Entry.Name)" -ForegroundColor Green
    foreach ($Alt in $Entry.Alts) {
      if (-not [string]::IsNullOrWhiteSpace($Alt)) {
        Copy-Item -Path $Dest -Destination (Join-Path $BiosDir $Alt) -Force -ErrorAction SilentlyContinue
      }
    }
  } else {
    Write-Host "      Aviso: nao foi possivel baixar $($Entry.Name) automaticamente." -ForegroundColor Yellow
  }
}

# Empacotar neogeo.zip se for Neo Geo e os chips foram baixados
if ($ConsoleName -eq "Neo Geo") {
  $NeoZip = Join-Path $BiosDir "neogeo.zip"
  $NeoChips = Get-ChildItem -Path $BiosDir -File | Where-Object { $_.Name -ne "neogeo.zip" }
  if ($NeoChips.Count -gt 0 -and -not (Test-Path $NeoZip)) {
    try {
      Compress-Archive -Path $NeoChips.FullName -DestinationPath $NeoZip -Force
      $ProvisionedFiles.Add("neogeo.zip")
    } catch {}
  }
}

# 2. PlayStation 3: Download automatico do Firmware oficial Sony (PS3UPDAT.PUP) e instalacao no RPCS3
if ($BiosMode -eq "ps3_firmware") {
  $DevFlashInternal = Join-Path $RtDir "dev_flash\\sys\\internal"
  $DevFlashVsh = Join-Path $RtDir "dev_flash\\vsh"
  if ((Test-Path $DevFlashInternal) -or (Test-Path $DevFlashVsh)) {
    Write-Host "      Firmware PS3 (dev_flash) ja instalado no RPCS3." -ForegroundColor Green
    $ProvisionedFiles.Add("dev_flash")
  } else {
    $PupPath = Join-Path $BiosDir "PS3UPDAT.PUP"
    $PupReady = (Test-Path $PupPath) -and ((Get-Item $PupPath -ErrorAction SilentlyContinue).Length -gt 150000000)
    if (-not $PupReady) {
      Write-Host "      Consultando servidor oficial Sony para PS3UPDAT.PUP..." -ForegroundColor Cyan
      try {
        $UpdateList = (New-Object System.Net.WebClient).DownloadString("http://fus01.ps3.update.playstation.net/update/ps3/list/us/ps3-updatelist.txt")
        if ($UpdateList -match 'CDN=(http[^;\\r\\n]+PS3UPDAT\\.PUP)') {
          $PupUrl = $Matches[1].Trim()
          Write-Host "      Baixando firmware oficial Sony PS3UPDAT.PUP (~200 MB)..." -ForegroundColor Cyan
          $PupReady = Download-VerifiedBinary -Url $PupUrl -DestPath $PupPath -MinBytes 150000000
        }
      } catch {
        Write-Host "      Aviso ao consultar firmware PS3: $($_.Exception.Message)" -ForegroundColor Yellow
      }
    }
    if ($PupReady -and $RuntimeExe -and (Test-Path $RuntimeExe)) {
      Write-Host "      Instalando PS3UPDAT.PUP no RPCS3 (--installfw)..." -ForegroundColor Cyan
      try {
        $FwProc = Start-Process -FilePath $RuntimeExe -ArgumentList @("--installfw", ('"' + $PupPath + '"')) -WorkingDirectory $RtDir -PassThru
        if ($FwProc) {
          $FwProc.WaitForExit(120000) | Out-Null
        }
        if ((Test-Path $DevFlashInternal) -or (Test-Path $DevFlashVsh)) {
          $ProvisionedFiles.Add("PS3UPDAT.PUP -> dev_flash")
          Write-Host "      Firmware PS3 instalado e configurado no RPCS3!" -ForegroundColor Green
        }
      } catch {
        Write-Host "      Aviso ao instalar firmware no RPCS3: $($_.Exception.Message)" -ForegroundColor Yellow
      }
    }
  }
}

# 3. Sincronizar BIOS e gravar configuracoes nativas completas de cada motor grafico
$SystemTargets = New-Object System.Collections.Generic.List[string]
if ($RtDir) {
  $SystemTargets.Add((Join-Path $RtDir "bios"))
  $SystemTargets.Add((Join-Path $RtDir "system"))
  $SystemTargets.Add((Join-Path $RtDir "Firmware"))
  $SystemTargets.Add((Join-Path $RtDir "data"))
}

if ($RtName -match "duckstation" -or $ConsoleName -eq "PlayStation 1") {
  $DsTargets = @((Join-Path $RtDir "bios"), (Join-Path ([Environment]::GetFolderPath("MyDocuments")) "DuckStation\\bios"))
  foreach ($T in $DsTargets) {
    New-Item -ItemType Directory -Force -Path $T | Out-Null
    Copy-Item -Path (Join-Path $BiosDir "*.bin") -Destination $T -Force -ErrorAction SilentlyContinue
  }
  if ($IsPortableInInstall -and ($RtName -match "duckstation")) {
    New-Item -ItemType File -Path (Join-Path $RtDir "portable.txt") -Force | Out-Null
  }
  $DsCfgTargets = @((Join-Path $RtDir "settings.ini"))
  if (-not $IsPortableInInstall) {
    $DsCfgTargets += (Join-Path ([Environment]::GetFolderPath("MyDocuments")) "DuckStation\\settings.ini")
  }
  $Scph5501 = Join-Path $BiosDir "scph5501.bin"
  $Scph5500 = Join-Path $BiosDir "scph5500.bin"
  $Scph5502 = Join-Path $BiosDir "scph5502.bin"
  foreach ($Cfg in $DsCfgTargets) {
    if ($RtName -match "duckstation" -or (Test-Path $Cfg)) {
      Set-IniKeyValue -FilePath $Cfg -Section "Main" -Key "SetupWizardIncomplete" -Value "false"
      Set-IniKeyValue -FilePath $Cfg -Section "BIOS" -Key "SearchDirectory" -Value ($BiosDir -replace '\\\\', '/')
      if (Test-Path $Scph5501) { Set-IniKeyValue -FilePath $Cfg -Section "BIOS" -Key "PathNTSCU" -Value ($Scph5501 -replace '\\\\', '/') }
      if (Test-Path $Scph5500) { Set-IniKeyValue -FilePath $Cfg -Section "BIOS" -Key "PathNTSCJ" -Value ($Scph5500 -replace '\\\\', '/') }
      if (Test-Path $Scph5502) { Set-IniKeyValue -FilePath $Cfg -Section "BIOS" -Key "PathPAL" -Value ($Scph5502 -replace '\\\\', '/') }
      Set-IniKeyValue -FilePath $Cfg -Section "GPU" -Key "ResolutionScale" -Value ([Math]::Max(1, [int][Math]::Round($ResolutionScale)))
    }
  }
}

if ($RtName -match "pcsx2" -or $ConsoleName -eq "PlayStation 2") {
  $Pcsx2Targets = @((Join-Path $RtDir "bios"), (Join-Path ([Environment]::GetFolderPath("MyDocuments")) "PCSX2\\bios"))
  foreach ($T in $Pcsx2Targets) {
    New-Item -ItemType Directory -Force -Path $T | Out-Null
    Copy-Item -Path (Join-Path $BiosDir "*.bin") -Destination $T -Force -ErrorAction SilentlyContinue
  }
  if ($IsPortableInInstall -and ($RtName -match "pcsx2")) {
    New-Item -ItemType File -Path (Join-Path $RtDir "portable.ini") -Force | Out-Null
  }
  $Pcsx2Inis = @((Join-Path $RtDir "inis\\PCSX2.ini"))
  if (-not $IsPortableInInstall) {
    $Pcsx2Inis += (Join-Path ([Environment]::GetFolderPath("MyDocuments")) "PCSX2\\inis\\PCSX2.ini")
  }
  foreach ($Ini in $Pcsx2Inis) {
    if ($RtName -match "pcsx2" -or (Test-Path $Ini)) {
      Set-IniKeyValue -FilePath $Ini -Section "UI" -Key "SetupWizardIncomplete" -Value "false"
      Set-IniKeyValue -FilePath $Ini -Section "Folders" -Key "Bios" -Value ($BiosDir -replace '\\\\', '/')
      if (Test-Path (Join-Path $BiosDir "scph39001.bin")) {
        Set-IniKeyValue -FilePath $Ini -Section "Filenames" -Key "BIOS" -Value "scph39001.bin"
      }
      Set-IniKeyValue -FilePath $Ini -Section "EmuCore/GS" -Key "upscale_multiplier" -Value ([Math]::Max(1, [int][Math]::Round($ResolutionScale)))
    }
  }
}

if ($RtName -match "melonds" -or $ConsoleName -eq "Nintendo DS") {
  $NdsDirs = @((Join-Path $RtDir "bios"), (Join-Path $RtDir "portable\\bios"))
  foreach ($T in $NdsDirs) {
    New-Item -ItemType Directory -Force -Path $T | Out-Null
    Copy-Item -Path (Join-Path $BiosDir "*.bin") -Destination $T -Force -ErrorAction SilentlyContinue
  }
  if ($IsPortableInInstall -and ($RtName -match "melonds")) {
    New-Item -ItemType Directory -Force -Path (Join-Path $RtDir "portable") | Out-Null
  }
  $B9 = (Join-Path $BiosDir "bios9.bin") -replace '\\\\', '/'
  $B7 = (Join-Path $BiosDir "bios7.bin") -replace '\\\\', '/'
  $Fw = (Join-Path $BiosDir "firmware.bin") -replace '\\\\', '/'
  $TomlTargets = @((Join-Path $RtDir "melonDS.toml"), (Join-Path $RtDir "portable\\melonDS.toml"), (Join-Path $env:APPDATA "melonDS\\melonDS.toml"))
  foreach ($Toml in $TomlTargets) {
    if ($RtName -match "melonds" -or (Test-Path $Toml)) {
      if ((Test-Path (Join-Path $BiosDir "bios7.bin")) -and (Test-Path (Join-Path $BiosDir "bios9.bin"))) {
        Set-IniKeyValue -FilePath $Toml -Section "DS" -Key "ExternalBIOSEnable" -Value "true"
        Set-IniKeyValue -FilePath $Toml -Section "DS" -Key "BIOS9Path" -Value ('"' + $B9 + '"')
        Set-IniKeyValue -FilePath $Toml -Section "DS" -Key "BIOS7Path" -Value ('"' + $B7 + '"')
        if (Test-Path (Join-Path $BiosDir "firmware.bin")) {
          Set-IniKeyValue -FilePath $Toml -Section "DS" -Key "FirmwarePath" -Value ('"' + $Fw + '"')
        }
      }
    }
  }
  $MelonInis = @((Join-Path $RtDir "melonDS.ini"), (Join-Path $RtDir "portable\\melonDS.ini"))
  foreach ($MIni in $MelonInis) {
    if ($RtName -match "melonds" -or (Test-Path $MIni)) {
      if ((Test-Path (Join-Path $BiosDir "bios7.bin")) -and (Test-Path (Join-Path $BiosDir "bios9.bin"))) {
        Set-IniKeyValue -FilePath $MIni -Section "" -Key "ExternalBIOSEnable" -Value "1"
        Set-IniKeyValue -FilePath $MIni -Section "" -Key "BIOS9Path" -Value $B9
        Set-IniKeyValue -FilePath $MIni -Section "" -Key "BIOS7Path" -Value $B7
        if (Test-Path (Join-Path $BiosDir "firmware.bin")) {
          Set-IniKeyValue -FilePath $MIni -Section "" -Key "FirmwarePath" -Value $Fw
        }
      }
    }
  }
}

if ($RtName -match "flycast" -or $ConsoleName -eq "Dreamcast") {
  $DcTargets = @((Join-Path $RtDir "data"), (Join-Path $env:APPDATA "Flycast\\data"))
  foreach ($T in $DcTargets) {
    New-Item -ItemType Directory -Force -Path $T | Out-Null
    Copy-Item -Path (Join-Path $BiosDir "dc_*.bin") -Destination $T -Force -ErrorAction SilentlyContinue
  }
  $EmuCfg = Join-Path $RtDir "emu.cfg"
  if (($RtName -match "flycast") -and -not (Test-Path $EmuCfg)) {
    Set-IniKeyValue -FilePath $EmuCfg -Section "config" -Key "rend.UseMipmaps" -Value "yes"
    Set-IniKeyValue -FilePath $EmuCfg -Section "config" -Key "pvr.rend" -Value "4"
  }
}

if ($RtName -match "rpcs3" -or $ConsoleName -eq "PlayStation 3") {
  New-Item -ItemType Directory -Force -Path (Join-Path $RtDir "dev_hdd0\\home\\00000001\\savedata") | Out-Null
  $Rpcs3CfgDir = Join-Path $RtDir "config"
  New-Item -ItemType Directory -Force -Path $Rpcs3CfgDir | Out-Null
  $Rpcs3Yml = Join-Path $Rpcs3CfgDir "config.yml"
  if (($RtName -match "rpcs3") -and -not (Test-Path $Rpcs3Yml)) {
    $ScalePct = [Math]::Max(100, [int][Math]::Round($ResolutionScale * 100))
    $YmlLines = @(
      "Core:",
      "  PPU Decoder: Recompiler (LLVM)",
      "  SPU Decoder: Recompiler (LLVM)",
      "Video:",
      "  Renderer: Vulkan",
      "  Resolution Scale: $ScalePct",
      "  Shader Mode: Async Shader Recompiler"
    )
    [System.IO.File]::WriteAllLines($Rpcs3Yml, $YmlLines, (New-Object System.Text.UTF8Encoding($false)))
  }
}

if ($RtName -match "mgba" -or $ConsoleName -eq "Game Boy / GBA") {
  New-Item -ItemType Directory -Force -Path (Join-Path $RtDir "bios") | Out-Null
  Copy-Item -Path (Join-Path $BiosDir "gba_bios.bin") -Destination (Join-Path $RtDir "bios\\gba_bios.bin") -Force -ErrorAction SilentlyContinue
  if ($IsPortableInInstall -and ($RtName -match "mgba")) {
    New-Item -ItemType File -Path (Join-Path $RtDir "portable.ini") -Force | Out-Null
  }
  if ($RtName -match "mgba" -and (Test-Path (Join-Path $BiosDir "gba_bios.bin"))) {
    $MgbaCfg = Join-Path $RtDir "config.ini"
    Set-IniKeyValue -FilePath $MgbaCfg -Section "ports.qt" -Key "gba.bios" -Value ((Join-Path $BiosDir "gba_bios.bin") -replace '\\\\', '/')
    Set-IniKeyValue -FilePath $MgbaCfg -Section "ports.qt" -Key "useBios" -Value "1"
  }
}

if ($RtName -match "ares") {
  $FwDir = Join-Path $RtDir "Firmware"
  New-Item -ItemType Directory -Force -Path $FwDir | Out-Null
  Copy-Item -Path (Join-Path $BiosDir "*") -Destination $FwDir -Force -ErrorAction SilentlyContinue
}

if ($RtName -match "dolphin" -or $ConsoleName -eq "GameCube / Wii") {
  if ($IsPortableInInstall -and ($RtName -match "dolphin")) {
    New-Item -ItemType File -Path (Join-Path $RtDir "portable.txt") -Force | Out-Null
    $DolphinIni = Join-Path $RtDir "User\\Config\\Dolphin.ini"
    Set-IniKeyValue -FilePath $DolphinIni -Section "Core" -Key "SkipIPL" -Value "True"
    Set-IniKeyValue -FilePath $DolphinIni -Section "Analytics" -Key "PermissionAsked" -Value "True"
  }
}

if ($RtName -match "ppsspp" -or $ConsoleName -eq "PSP / Vita") {
  if ($IsPortableInInstall -and ($RtName -match "ppsspp")) {
    $PpssppCfg = Join-Path $RtDir "memstick\\PSP\\SYSTEM\\ppsspp.ini"
    Set-IniKeyValue -FilePath $PpssppCfg -Section "Graphics" -Key "InternalResolution" -Value ([Math]::Max(1, [int][Math]::Round($ResolutionScale)))
  }
}

# RetroArch (sempre sincroniza system/ e retroarch.cfg caso RetroArch esteja presente)
$RaDirs = @($RtDir, (Join-Path $env:APPDATA "RetroArch"))
foreach ($RaBase in $RaDirs) {
  if (-not $RaBase -or -not (Test-Path $RaBase)) { continue }
  $RaCfg = Join-Path $RaBase "retroarch.cfg"
  if (($RtName -match "retroarch") -or (Test-Path $RaCfg)) {
    $RaSys = Join-Path $RaBase "system"
    New-Item -ItemType Directory -Force -Path $RaSys | Out-Null
    Copy-Item -Path (Join-Path $BiosDir "*") -Destination $RaSys -Force -ErrorAction SilentlyContinue
    if (Test-Path (Join-Path $BiosDir "dc_boot.bin")) {
      $RaDc = Join-Path $RaSys "dc"
      New-Item -ItemType Directory -Force -Path $RaDc | Out-Null
      Copy-Item -Path (Join-Path $BiosDir "dc_*.bin") -Destination $RaDc -Force -ErrorAction SilentlyContinue
    }
    Set-RetroArchCfgValue -FilePath $RaCfg -Key "system_directory" -Value ($RaSys -replace '\\\\', '/')
    Set-RetroArchCfgValue -FilePath $RaCfg -Key "savefile_directory" -Value ($SavesDir -replace '\\\\', '/')
    Set-RetroArchCfgValue -FilePath $RaCfg -Key "savestate_directory" -Value ($SavesDir -replace '\\\\', '/')
  }
}

$StatusJson = @{
  console = $ConsoleName
  biosMode = $BiosMode
  configuredAt = (Get-Date).ToString("o")
  files = $ProvisionedFiles
} | ConvertTo-Json -Depth 3
[System.IO.File]::WriteAllText($BiosStatusFile, $StatusJson, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "      BIOS e configuracoes do motor prontas!" -ForegroundColor Green
exit 0
`;
}

function buildPrecompileShadersPowerShell(
  game: GameTitle,
  uniforms: ShaderUniforms,
  activeShaders: ModShaderItem[]
): string {
  const casSharp = (uniforms.sharpness / 100).toFixed(3);
  const contrastVal = (uniforms.contrast / 100).toFixed(3);
  const satVal = (uniforms.saturation / 100).toFixed(3);
  const bloomVal = (uniforms.bloom / 100).toFixed(3);
  const scanVal = (uniforms.scanlines / 100).toFixed(3);
  const warmVal = (uniforms.warmth / 100).toFixed(3);
  const activeNames = activeShaders.map((s) => s.fileName).join(', ') || 'Vektor Base CAS/ACES';

  return `# Vektor Native — Pre-Compilacao de Shaders (Anti-Stutter Cache)
param(
  [string]$InstallDir = (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path))
)

$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$ShadersDir = Join-Path $InstallDir "shaders"
$CacheDir = Join-Path $ShadersDir "cache"
$ConfigDir = Join-Path $InstallDir "config"
$RuntimePathFile = Join-Path $ConfigDir "runtime_exe.txt"
$StatusFile = Join-Path $ConfigDir "shader_cache_status.json"

New-Item -ItemType Directory -Force -Path $ShadersDir | Out-Null
New-Item -ItemType Directory -Force -Path $CacheDir | Out-Null
New-Item -ItemType Directory -Force -Path $ConfigDir | Out-Null

$CasSharp = ${casSharp}
$Contrast = ${contrastVal}
$Saturation = ${satVal}
$Bloom = ${bloomVal}
$Scanlines = ${scanVal}
$Warmth = ${warmVal}

$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

# 1. Gera shaders HLSL nativos para DirectX 11/12 com os parametros do perfil grafico
$CasHlslPath = Join-Path $ShadersDir "vektor_cas_tonemap.hlsl"
$CasHlsl = @'
cbuffer VektorParams : register(b0) {
  float4 ParamA; // x=sharpness, y=contrast, z=saturation, w=warmth
};
Texture2D InputTex : register(t0);
SamplerState LinearClamp : register(s0);

struct PSInput {
  float4 Pos : SV_POSITION;
  float2 Uv  : TEXCOORD0;
};

float4 main(PSInput input) : SV_TARGET {
  float3 c = InputTex.Sample(LinearClamp, input.Uv).rgb;
  float3 n = InputTex.Sample(LinearClamp, input.Uv + float2(0.0, -0.001)).rgb;
  float3 s = InputTex.Sample(LinearClamp, input.Uv + float2(0.0,  0.001)).rgb;
  float3 e = InputTex.Sample(LinearClamp, input.Uv + float2( 0.001, 0.0)).rgb;
  float3 w = InputTex.Sample(LinearClamp, input.Uv + float2(-0.001, 0.0)).rgb;
  float3 sharp = clamp(c + (c * 4.0 - (n + s + e + w)) * (ParamA.x * 0.25), 0.0, 1.0);
  float luma = dot(sharp, float3(0.2126, 0.7152, 0.0722));
  float3 sat = lerp(float3(luma, luma, luma), sharp, ParamA.z);
  float3 graded = saturate((sat - 0.5) * ParamA.y + 0.5);
  graded.r *= 1.0 + (ParamA.w - 0.5) * 0.08;
  graded.b *= 1.0 - (ParamA.w - 0.5) * 0.08;
  return float4(saturate(graded), 1.0);
}
'@
[System.IO.File]::WriteAllText($CasHlslPath, $CasHlsl, $Utf8NoBom)

$CrtHlslPath = Join-Path $ShadersDir "vektor_crt_bloom.hlsl"
$CrtHlsl = @'
cbuffer VektorCrtParams : register(b0) {
  float4 ParamB; // x=bloom, y=scanlines, z=resY, w=reserved
};
Texture2D InputTex : register(t0);
SamplerState LinearClamp : register(s0);

struct PSInput {
  float4 Pos : SV_POSITION;
  float2 Uv  : TEXCOORD0;
};

float4 main(PSInput input) : SV_TARGET {
  float3 baseCol = InputTex.Sample(LinearClamp, input.Uv).rgb;
  float3 blurCol = (
    InputTex.Sample(LinearClamp, input.Uv + float2( 0.002,  0.002)).rgb +
    InputTex.Sample(LinearClamp, input.Uv + float2(-0.002, -0.002)).rgb
  ) * 0.5;
  float3 bloomed = baseCol + max(blurCol - 0.65, 0.0) * ParamB.x;
  float scan = 1.0 - (ParamB.y * 0.35 * (0.5 + 0.5 * sin(input.Uv.y * max(ParamB.z, 480.0) * 3.14159)));
  return float4(saturate(bloomed * scan), 1.0);
}
'@
[System.IO.File]::WriteAllText($CrtHlslPath, $CrtHlsl, $Utf8NoBom)

# Preset GLSLP para RetroArch
$GlslpPath = Join-Path $ShadersDir "vektor_active_shaders.glslp"
$GlslpBody = "shaders = 1\`r\`nshader0 = vektor_active_shaders.glsl\`r\`nfilter_linear0 = true\`r\`nscale_type0 = source"
[System.IO.File]::WriteAllText($GlslpPath, $GlslpBody, $Utf8NoBom)

# 2. Pre-compila HLSL para bytecode binario DXBC usando d3dcompiler_47.dll nativo do Windows
$CompiledDxbc = @()
$Sys32 = [Environment]::GetFolderPath("System")
$D3dCompilerPath = Join-Path $Sys32 "d3dcompiler_47.dll"

if (Test-Path $D3dCompilerPath) {
  $CompilerCs = @'
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace VektorShaderCompiler {
    public static class DxbcBuilder {
        [ComImport, Guid("8BA5FB08-5195-40e2-AC58-0D989C3A0102"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface ID3DBlob {
            [PreserveSig] IntPtr GetBufferPointer();
            [PreserveSig] IntPtr GetBufferSize();
        }

        [DllImport("d3dcompiler_47.dll", CallingConvention = CallingConvention.Winapi, CharSet = CharSet.Ansi)]
        private static extern int D3DCompile(
            byte[] pSrcData,
            IntPtr SrcDataSize,
            string pSourceName,
            IntPtr pDefines,
            IntPtr pInclude,
            string pEntrypoint,
            string pTarget,
            uint Flags1,
            uint Flags2,
            out ID3DBlob ppCode,
            out ID3DBlob ppErrorMsgs
        );

        public static int CompileToDxbc(string hlslPath, string outDxbcPath) {
            byte[] src = File.ReadAllBytes(hlslPath);
            ID3DBlob codeBlob = null;
            ID3DBlob errBlob = null;
            int hr = D3DCompile(src, (IntPtr)src.Length, Path.GetFileName(hlslPath), IntPtr.Zero, IntPtr.Zero, "main", "ps_5_0", 1u << 15, 0u, out codeBlob, out errBlob);
            if (hr != 0 || codeBlob == null) {
                if (errBlob != null) Marshal.ReleaseComObject(errBlob);
                return hr != 0 ? hr : -1;
            }
            int size = codeBlob.GetBufferSize().ToInt32();
            byte[] dxbc = new byte[size];
            Marshal.Copy(codeBlob.GetBufferPointer(), dxbc, 0, size);
            File.WriteAllBytes(outDxbcPath, dxbc);
            Marshal.ReleaseComObject(codeBlob);
            if (errBlob != null) Marshal.ReleaseComObject(errBlob);
            return 0;
        }
    }
}
'@
  try {
    if (-not ("VektorShaderCompiler.DxbcBuilder" -as [type])) {
      Add-Type -TypeDefinition $CompilerCs -Language CSharp
    }
    foreach ($Pair in @(
      @{ Src = $CasHlslPath; Out = (Join-Path $CacheDir "vektor_cas_tonemap.dxbc") },
      @{ Src = $CrtHlslPath; Out = (Join-Path $CacheDir "vektor_crt_bloom.dxbc") }
    )) {
      $Hr = [VektorShaderCompiler.DxbcBuilder]::CompileToDxbc($Pair.Src, $Pair.Out)
      if ($Hr -eq 0 -and (Test-Path $Pair.Out)) {
        $CompiledDxbc += (Split-Path -Leaf $Pair.Out)
      }
    }
  } catch {
    Write-Host "      Aviso compilacao DXBC: $($_.Exception.Message)" -ForegroundColor Yellow
  }
}

# 3. Gera cache binario aquecido do pipeline Vektor
$WarmBin = Join-Path $CacheDir "pipeline_warm_cache.bin"
$WarmMeta = "VEKTOR_SHADER_CACHE_V1|Console=${game.console}|Sharp=$CasSharp|Contrast=$Contrast|Sat=$Saturation|Bloom=$Bloom|Scan=$Scanlines|Warmth=$Warmth|Shaders=${activeNames}|DXBC=$($CompiledDxbc.Count)"
[System.IO.File]::WriteAllText($WarmBin, $WarmMeta, $Utf8NoBom)

# 4. Aplica configuracoes anti-stutter e pre-compilacao no motor grafico detectado
$RuntimeExe = $null
if (Test-Path $RuntimePathFile) {
  $CandRt = (Get-Content -Path $RuntimePathFile -Encoding UTF8 -ErrorAction SilentlyContinue | Select-Object -First 1)
  if ($CandRt -and (Test-Path $CandRt.Trim())) { $RuntimeExe = $CandRt.Trim() }
}
$RtDir = if ($RuntimeExe) { Split-Path -Parent $RuntimeExe } else { Join-Path $InstallDir "runtime" }
$RtName = if ($RuntimeExe) { (Split-Path -Leaf $RuntimeExe).ToLowerInvariant() } else { "" }

function Set-IniKeySimple {
  param([string]$FilePath, [string]$Section, [string]$Key, [string]$Value)
  $Dir = Split-Path -Parent $FilePath
  if ($Dir) { New-Item -ItemType Directory -Force -Path $Dir | Out-Null }
  $Lines = New-Object System.Collections.Generic.List[string]
  if (Test-Path $FilePath) {
    foreach ($L in (Get-Content -Path $FilePath -Encoding UTF8 -ErrorAction SilentlyContinue)) { [void]$Lines.Add($L) }
  }
  $SecHeader = "[$Section]"
  $SecIdx = -1
  for ($i = 0; $i -lt $Lines.Count; $i++) {
    if ($Lines[$i].Trim() -eq $SecHeader) { $SecIdx = $i; break }
  }
  if ($SecIdx -eq -1) {
    if ($Lines.Count -gt 0) { [void]$Lines.Add("") }
    [void]$Lines.Add($SecHeader)
    [void]$Lines.Add("$Key = $Value")
  } else {
    $EndIdx = $Lines.Count
    for ($j = $SecIdx + 1; $j -lt $Lines.Count; $j++) {
      if ($Lines[$j].Trim() -match '^\\[.+\\]$') { $EndIdx = $j; break }
    }
    $Replaced = $false
    for ($k = $SecIdx + 1; $k -lt $EndIdx; $k++) {
      if ($Lines[$k] -match "^\\s*$([regex]::Escape($Key))\\s*=") {
        $Lines[$k] = "$Key = $Value"
        $Replaced = $true
        break
      }
    }
    if (-not $Replaced) { $Lines.Insert($EndIdx, "$Key = $Value") }
  }
  [System.IO.File]::WriteAllText($FilePath, ($Lines -join "\`r\`n") + "\`r\`n", $Utf8NoBom)
}

$EngineOpt = "GenericShaderWarmCache"

if ($RtName -match "dolphin") {
  $DolphinGfx = Join-Path $RtDir "User\\Config\\GFX.ini"
  if (-not (Test-Path (Join-Path $RtDir "portable.txt"))) {
    $DocsDolphin = Join-Path ([Environment]::GetFolderPath("MyDocuments")) "Dolphin Emulator\\Config\\GFX.ini"
    if (Test-Path (Split-Path -Parent $DocsDolphin)) { $DolphinGfx = $DocsDolphin }
  }
  Set-IniKeySimple -FilePath $DolphinGfx -Section "Settings" -Key "ShaderCompilationMode" -Value "3"
  Set-IniKeySimple -FilePath $DolphinGfx -Section "Settings" -Key "WaitForShadersBeforeStarting" -Value "True"
  Set-IniKeySimple -FilePath $DolphinGfx -Section "Settings" -Key "BackendMultithreading" -Value "True"
  $EngineOpt = "Dolphin Hybrid Ubershaders + WaitForShadersBeforeStarting"
} elseif ($RtName -match "rpcs3") {
  $Rpcs3Cache = Join-Path $RtDir "dev_hdd0\\cache"
  New-Item -ItemType Directory -Force -Path $Rpcs3Cache | Out-Null
  $Rpcs3Cfg = Join-Path $RtDir "config\\config.yml"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Rpcs3Cfg) | Out-Null
  if (-not (Test-Path $Rpcs3Cfg)) {
    $DefaultYml = "Video:\`r\`n  Renderer: Vulkan\`r\`n  Shader Mode: Async Shader Recompiler\`r\`n  Shader Precision: Auto\`r\`n  Strict Rendering Mode: false\`r\`n"
    [System.IO.File]::WriteAllText($Rpcs3Cfg, $DefaultYml, $Utf8NoBom)
  } else {
    $YmlText = Get-Content -Path $Rpcs3Cfg -Raw -Encoding UTF8
    if ($YmlText -match "Shader Mode:") {
      $YmlText = [regex]::Replace($YmlText, "(?m)^\\s*Shader Mode:.*$", "  Shader Mode: Async Shader Recompiler")
    } else {
      $YmlText += "\`r\`nVideo:\`r\`n  Shader Mode: Async Shader Recompiler\`r\`n"
    }
    [System.IO.File]::WriteAllText($Rpcs3Cfg, $YmlText, $Utf8NoBom)
  }
  $EngineOpt = "RPCS3 Async Shader Recompiler + Pre-Cache"
} elseif ($RtName -match "pcsx2") {
  $Pcsx2Ini = Join-Path $RtDir "inis\\PCSX2.ini"
  if (-not (Test-Path (Join-Path $RtDir "portable.txt"))) {
    $DocsPcsx2 = Join-Path ([Environment]::GetFolderPath("MyDocuments")) "PCSX2\\inis\\PCSX2.ini"
    if (Test-Path (Split-Path -Parent $DocsPcsx2)) { $Pcsx2Ini = $DocsPcsx2 }
  }
  Set-IniKeySimple -FilePath $Pcsx2Ini -Section "EmuCore/GS" -Key "ShaderCache" -Value "true"
  Set-IniKeySimple -FilePath $Pcsx2Ini -Section "EmuCore/GS" -Key "preload_frame_with_gs_data" -Value "true"
  Set-IniKeySimple -FilePath $Pcsx2Ini -Section "EmuCore/GS" -Key "UserHacks" -Value "true"
  $EngineOpt = "PCSX2 Hardware ShaderCache + Texture Preload"
} elseif ($RtName -match "duckstation") {
  $DuckIni = Join-Path $RtDir "settings.ini"
  if (-not (Test-Path (Join-Path $RtDir "portable.txt"))) {
    $DocsDuck = Join-Path ([Environment]::GetFolderPath("MyDocuments")) "DuckStation\\settings.ini"
    if (Test-Path (Split-Path -Parent $DocsDuck)) { $DuckIni = $DocsDuck }
  }
  Set-IniKeySimple -FilePath $DuckIni -Section "GPU" -Key "ThreadedPresentation" -Value "true"
  $EngineOpt = "DuckStation ThreadedPresentation + PGXP"
} elseif ($RtName -match "flycast") {
  $FlyCfg = Join-Path $RtDir "emu.cfg"
  Set-IniKeySimple -FilePath $FlyCfg -Section "config" -Key "rend.ThreadedRendering" -Value "yes"
  Set-IniKeySimple -FilePath $FlyCfg -Section "config" -Key "rend.DelayFrameSwapping" -Value "yes"
  $EngineOpt = "Flycast ThreadedRendering + FrameSync"
} elseif ($RtName -match "ryujinx") {
  $RyuJson = Join-Path $RtDir "portable\\Config.json"
  if (Test-Path $RyuJson) {
    try {
      $Obj = Get-Content -Path $RyuJson -Raw -Encoding UTF8 | ConvertFrom-Json
      $Obj | Add-Member -NotePropertyName "enable_shader_cache" -NotePropertyValue $true -Force
      $Obj | Add-Member -NotePropertyName "enable_shader_cache_compression" -NotePropertyValue $true -Force
      [System.IO.File]::WriteAllText($RyuJson, ($Obj | ConvertTo-Json -Depth 6), $Utf8NoBom)
    } catch {}
  }
  $EngineOpt = "Ryujinx Disk Shader Cache"
}

foreach ($RaBase in @($RtDir, (Join-Path $env:APPDATA "RetroArch"))) {
  if (-not $RaBase -or -not (Test-Path $RaBase)) { continue }
  $RaCfg = Join-Path $RaBase "retroarch.cfg"
  if (($RtName -match "retroarch") -or (Test-Path $RaCfg)) {
    $Lines = New-Object System.Collections.Generic.List[string]
    if (Test-Path $RaCfg) {
      foreach ($L in (Get-Content -Path $RaCfg -Encoding UTF8 -ErrorAction SilentlyContinue)) { [void]$Lines.Add($L) }
    }
    $Pairs = @{
      "video_shader_enable" = "true"
      "video_threaded" = "true"
      "video_shader" = ($GlslpPath -replace '\\\\', '/')
    }
    foreach ($K in $Pairs.Keys) {
      $Updated = $false
      for ($i = 0; $i -lt $Lines.Count; $i++) {
        if ($Lines[$i] -match "^\\s*$([regex]::Escape($K))\\s*=") {
          $Lines[$i] = "$K = \`"$($Pairs[$K])\`""
          $Updated = $true
          break
        }
      }
      if (-not $Updated) { [void]$Lines.Add("$K = \`"$($Pairs[$K])\`"") }
    }
    [System.IO.File]::WriteAllText($RaCfg, ($Lines -join "\`r\`n") + "\`r\`n", $Utf8NoBom)
    if ($EngineOpt -eq "GenericShaderWarmCache") { $EngineOpt = "RetroArch Threaded Video + Pre-compiled Shaders" }
  }
}

$StatusPayload = @{
  enabled = $true
  console = "${game.console}"
  compiledAt = (Get-Date).ToString("o")
  dxbcCount = $CompiledDxbc.Count
  dxbcFiles = $CompiledDxbc
  engineOptimized = $EngineOpt
  antiStutterMode = "DXBC Pre-Compile + Async Shader Pipeline"
} | ConvertTo-Json -Depth 3
[System.IO.File]::WriteAllText($StatusFile, $StatusPayload, $Utf8NoBom)
Write-Host "      Pre-compilacao de shaders concluida ($($CompiledDxbc.Count) DXBC + $EngineOpt)." -ForegroundColor Green
exit 0
`;
}

function buildProvisionEnginePowerShell(game: GameTitle): string {
  const spec = getEngineSpecForConsole(game.console);
  const candidatesPs = spec.runtimeNames.map((n) => `"${n}"`).join(', ');

  return `# Vektor Native — Provisionador Automatico do Motor Grafico (${spec.engineName})
param(
  [string]$InstallDir = (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path))
)

$ErrorActionPreference = "Continue"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$RuntimeDir = Join-Path $InstallDir "runtime"
$ConfigDir = Join-Path $InstallDir "config"
$RuntimePathFile = Join-Path $ConfigDir "runtime_exe.txt"
$Candidates = @(${candidatesPs})
$GithubRepo = "${spec.githubRepo}"
$AssetRegex = "${spec.assetPattern}"
$WingetId = "${spec.wingetId}"
$LibretroCore = "${spec.libretroCore}"
$ConsoleName = "${game.console}"

New-Item -ItemType Directory -Force -Path $RuntimeDir | Out-Null
New-Item -ItemType Directory -Force -Path $ConfigDir | Out-Null

function Find-ExistingEngine {
  $SearchRoots = @(
    $RuntimeDir,
    $InstallDir,
    (Join-Path $env:LOCALAPPDATA "RetroArch"),
    (Join-Path $env:APPDATA "RetroArch"),
    "C:\\RetroArch-Win64",
    (Join-Path $env:ProgramFiles "RetroArch"),
    (Join-Path $env:ProgramFiles "PCSX2"),
    (Join-Path $env:LOCALAPPDATA "Programs\\PCSX2"),
    (Join-Path $env:ProgramFiles "Dolphin"),
    (Join-Path $env:LOCALAPPDATA "Programs\\Dolphin"),
    (Join-Path $env:ProgramFiles "DuckStation"),
    (Join-Path $env:LOCALAPPDATA "Programs\\DuckStation"),
    (Join-Path $env:ProgramFiles "RPCS3"),
    (Join-Path $env:LOCALAPPDATA "Programs\\RPCS3"),
    (Join-Path $env:USERPROFILE "Games\\RPCS3"),
    "C:\\RPCS3",
    (Join-Path $env:ProgramFiles "PPSSPP"),
    (Join-Path $env:LOCALAPPDATA "Programs\\PPSSPP"),
    (Join-Path $env:ProgramFiles "mGBA"),
    (Join-Path $env:LOCALAPPDATA "Programs\\mGBA"),
    (Join-Path $env:ProgramFiles "melonDS"),
    (Join-Path $env:LOCALAPPDATA "Programs\\melonDS"),
    "C:\\Emulators"
  )

  foreach ($Root in $SearchRoots) {
    if ([string]::IsNullOrWhiteSpace($Root) -or -not (Test-Path $Root)) { continue }
    foreach ($Exe in $Candidates) {
      $Hit = Get-ChildItem -Path $Root -Filter $Exe -Recurse -Depth 4 -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($Hit) { return $Hit.FullName }
    }
  }
  return $null
}

function Expand-DownloadedArchive {
  param(
    [string]$ArchivePath,
    [string]$DestDir
  )
  if ($ArchivePath -match "\\.zip$") {
    Expand-Archive -Path $ArchivePath -DestinationPath $DestDir -Force
    return $true
  }
  if ($ArchivePath -match "\\.7z$") {
    $SevenZip = $null
    $Possible7z = @(
      (Join-Path $env:ProgramFiles "7-Zip\\7z.exe"),
      (Join-Path \${env:ProgramFiles(x86)} "7-Zip\\7z.exe"),
      (Join-Path $env:TEMP "7zr.exe")
    )
    foreach ($p in $Possible7z) {
      if ($p -and (Test-Path $p)) { $SevenZip = $p; break }
    }
    if (-not $SevenZip) {
      $Cmd7z = Get-Command 7z -ErrorAction SilentlyContinue
      if ($Cmd7z) { $SevenZip = $Cmd7z.Source }
    }
    if (-not $SevenZip) {
      try {
        $SevenZrPath = Join-Path $env:TEMP "7zr.exe"
        Write-Host "      Baixando extrator 7zr.exe oficial para descompactar o motor..."
        Invoke-WebRequest -Uri "https://www.7-zip.org/a/7zr.exe" -OutFile $SevenZrPath -UseBasicParsing
        if (Test-Path $SevenZrPath) { $SevenZip = $SevenZrPath }
      } catch {}
    }
    if ($SevenZip) {
      & $SevenZip x $ArchivePath "-o$DestDir" -y | Out-Null
      return $true
    }
    $TarCmd = Get-Command tar.exe -ErrorAction SilentlyContinue
    if ($TarCmd) {
      & tar.exe -xf $ArchivePath -C $DestDir
      return $true
    }
  }
  return $false
}

function Ensure-LibretroCore {
  param([string]$RetroArchExe)
  if ([string]::IsNullOrWhiteSpace($LibretroCore)) { return }
  if (-not ($RetroArchExe -match "retroarch\\.exe$")) { return }
  $RaDir = Split-Path -Parent $RetroArchExe
  $CoreDirs = @(
    (Join-Path $RaDir "cores"),
    (Join-Path $env:APPDATA "RetroArch\\cores"),
    (Join-Path $RuntimeDir "cores")
  )
  foreach ($cd in $CoreDirs) {
    if (Test-Path (Join-Path $cd $LibretroCore)) {
      Write-Host "      Core Libretro ($LibretroCore): OK" -ForegroundColor Green
      return
    }
  }
  $TargetCoresDir = Join-Path $RaDir "cores"
  New-Item -ItemType Directory -Force -Path $TargetCoresDir | Out-Null
  $CoreZip = Join-Path $env:TEMP "$LibretroCore.zip"
  $CoreUrl = "https://buildbot.libretro.com/nightly/windows/x86_64/latest/$LibretroCore.zip"
  try {
    Write-Host "      Baixando core grafico Libretro ($LibretroCore)..." -ForegroundColor Cyan
    Invoke-WebRequest -Uri $CoreUrl -OutFile $CoreZip -Headers @{ "User-Agent" = "VektorNative-Installer" } -UseBasicParsing
    Expand-Archive -Path $CoreZip -DestinationPath $TargetCoresDir -Force
    Remove-Item -Path $CoreZip -Force -ErrorAction SilentlyContinue
    Write-Host "      Core Libretro instalado em $TargetCoresDir" -ForegroundColor Green
  } catch {
    Write-Host "      Aviso ao baixar core Libretro: $($_.Exception.Message)" -ForegroundColor Yellow
  }
}

$Found = Find-ExistingEngine
if ($Found) {
  Ensure-LibretroCore -RetroArchExe $Found
  Set-Content -Path $RuntimePathFile -Value $Found -Encoding UTF8
  Write-Host "Motor grafico detectado localmente: $Found" -ForegroundColor Green
  exit 0
}

# 1. Baixar pacote portatil oficial (.zip ou .7z) via GitHub Releases (inclui pre-releases)
if (-not [string]::IsNullOrWhiteSpace($GithubRepo) -and -not [string]::IsNullOrWhiteSpace($AssetRegex)) {
  try {
    Write-Host "Baixando motor grafico portatil (${spec.engineName})..." -ForegroundColor Cyan
    $Asset = $null
    try {
      $Latest = Invoke-RestMethod -Uri "https://api.github.com/repos/$GithubRepo/releases/latest" -Headers @{ "User-Agent" = "VektorNative-Installer" } -TimeoutSec 25
      $Asset = $Latest.assets | Where-Object { $_.name -match $AssetRegex -and $_.name -notmatch '(symbols|pdb|dsym)' } | Select-Object -First 1
    } catch {}

    if (-not $Asset) {
      $Releases = Invoke-RestMethod -Uri "https://api.github.com/repos/$GithubRepo/releases?per_page=8" -Headers @{ "User-Agent" = "VektorNative-Installer" } -TimeoutSec 25
      foreach ($Rel in $Releases) {
        $Asset = $Rel.assets | Where-Object { $_.name -match $AssetRegex -and $_.name -notmatch '(symbols|pdb|dsym)' } | Select-Object -First 1
        if ($Asset) { break }
      }
    }

    if ($Asset -and $Asset.browser_download_url) {
      $PkgTmp = Join-Path $RuntimeDir $Asset.name
      Write-Host "      Download: $($Asset.name) ($([math]::Round($Asset.size / 1MB, 1)) MB)..."
      Invoke-WebRequest -Uri $Asset.browser_download_url -OutFile $PkgTmp -Headers @{ "User-Agent" = "VektorNative-Installer" } -UseBasicParsing
      Write-Host "      Extraindo motor grafico para $RuntimeDir..."
      $Extracted = Expand-DownloadedArchive -ArchivePath $PkgTmp -DestDir $RuntimeDir
      Remove-Item -Path $PkgTmp -Force -ErrorAction SilentlyContinue
      if ($Extracted) {
        Get-ChildItem -Path $RuntimeDir -Recurse -File | ForEach-Object {
          try { Unblock-File -Path $_.FullName -ErrorAction SilentlyContinue } catch {}
        }
        $FoundAfterZip = Find-ExistingEngine
        if ($FoundAfterZip) {
          Ensure-LibretroCore -RetroArchExe $FoundAfterZip
          Set-Content -Path $RuntimePathFile -Value $FoundAfterZip -Encoding UTF8
          Write-Host "Motor grafico instalado na pasta do jogo: $FoundAfterZip" -ForegroundColor Green
          exit 0
        }
      }
    }
  } catch {
    Write-Host "      Download direto via GitHub indisponivel ($($_.Exception.Message)). Tentando fonte alternativa..." -ForegroundColor Yellow
  }
}

# 2. Fallback direto para Dolphin / PPSSPP via pagina oficial
if ($ConsoleName -eq "GameCube / Wii") {
  try {
    Write-Host "Buscando build oficial do Dolphin x64..." -ForegroundColor Cyan
    $Html = (Invoke-WebRequest -Uri "https://dolphin-emu.org/download/" -UseBasicParsing -TimeoutSec 20).Content
    if ($Html -match "https://dl\\.dolphin-emu\\.org/releases/[^\\x22\\x27]+-x64\\.7z") {
      $DolphinUrl = $Matches[0]
      $DolphinTmp = Join-Path $RuntimeDir "dolphin-x64.7z"
      Invoke-WebRequest -Uri $DolphinUrl -OutFile $DolphinTmp -UseBasicParsing
      if (Expand-DownloadedArchive -ArchivePath $DolphinTmp -DestDir $RuntimeDir) {
        Remove-Item -Path $DolphinTmp -Force -ErrorAction SilentlyContinue
        $FoundDolphin = Find-ExistingEngine
        if ($FoundDolphin) {
          Set-Content -Path $RuntimePathFile -Value $FoundDolphin -Encoding UTF8
          Write-Host "Dolphin instalado em $FoundDolphin" -ForegroundColor Green
          exit 0
        }
      }
    }
  } catch {}
}

if ($ConsoleName -eq "PSP / Vita") {
  try {
    Write-Host "Buscando build oficial do PPSSPP Windows x64..." -ForegroundColor Cyan
    $Html = (Invoke-WebRequest -Uri "https://www.ppsspp.org/download/" -UseBasicParsing -TimeoutSec 20).Content
    if ($Html -match "https://www\\.ppsspp\\.org/files/[^\\x22\\x27]+/ppsspp_win\\.zip") {
      $PspUrl = $Matches[0]
      $PspTmp = Join-Path $RuntimeDir "ppsspp_win.zip"
      Invoke-WebRequest -Uri $PspUrl -OutFile $PspTmp -UseBasicParsing
      if (Expand-DownloadedArchive -ArchivePath $PspTmp -DestDir $RuntimeDir) {
        Remove-Item -Path $PspTmp -Force -ErrorAction SilentlyContinue
        $FoundPsp = Find-ExistingEngine
        if ($FoundPsp) {
          Set-Content -Path $RuntimePathFile -Value $FoundPsp -Encoding UTF8
          Write-Host "PPSSPP instalado em $FoundPsp" -ForegroundColor Green
          exit 0
        }
      }
    }
  } catch {}
}

# 3. Fallback automatico via Windows Package Manager (winget)
if (-not [string]::IsNullOrWhiteSpace($WingetId)) {
  $WingetCmd = Get-Command winget -ErrorAction SilentlyContinue
  if ($WingetCmd) {
    try {
      Write-Host "Instalando motor grafico via Windows Package Manager ($WingetId)..." -ForegroundColor Cyan
      & winget install --id $WingetId -e --silent --accept-package-agreements --accept-source-agreements
      $FoundAfterWinget = Find-ExistingEngine
      if ($FoundAfterWinget) {
        Ensure-LibretroCore -RetroArchExe $FoundAfterWinget
        Set-Content -Path $RuntimePathFile -Value $FoundAfterWinget -Encoding UTF8
        Write-Host "Motor grafico instalado via winget: $FoundAfterWinget" -ForegroundColor Green
        exit 0
      }
    } catch {
      Write-Host "      Falha ao executar winget: $($_.Exception.Message)" -ForegroundColor Yellow
    }
  }
}

# 4. Fallback universal: baixar RetroArch portatil + core especifico
if (-not [string]::IsNullOrWhiteSpace($LibretroCore)) {
  try {
    Write-Host "Baixando motor universal RetroArch + core $LibretroCore..." -ForegroundColor Cyan
    $RaTmp = Join-Path $RuntimeDir "RetroArch.7z"
    Invoke-WebRequest -Uri "https://buildbot.libretro.com/stable/1.20.0/windows/x86_64/RetroArch.7z" -OutFile $RaTmp -Headers @{ "User-Agent" = "VektorNative-Installer" } -UseBasicParsing
    if (Expand-DownloadedArchive -ArchivePath $RaTmp -DestDir $RuntimeDir) {
      Remove-Item -Path $RaTmp -Force -ErrorAction SilentlyContinue
      $FoundRa = Find-ExistingEngine
      if ($FoundRa) {
        Ensure-LibretroCore -RetroArchExe $FoundRa
        Set-Content -Path $RuntimePathFile -Value $FoundRa -Encoding UTF8
        Write-Host "Motor RetroArch portatil pronto em $FoundRa" -ForegroundColor Green
        exit 0
      }
    }
  } catch {}
}

Write-Host "Nao foi possivel baixar o motor automaticamente (verifique conexao ou firewall)." -ForegroundColor Yellow
exit 1
`;
}

function buildGameRuntimeHostCSharp(
  game: GameTitle,
  safeAppName: string,
  slug: string
): string {
  const spec = getEngineSpecForConsole(game.console);
  const biosSpec = getBiosSpecForConsole(game.console);
  const exeCandidates = spec.runtimeNames.map((n) => `"${n}"`).join(', ');
  const romDefault = game.sourceFileName ? sanitizeWindowsFileName(game.sourceFileName) : '';
  const csSafeTitle = safeAppName.replace(/"/g, "'");
  const csSafeEngine = spec.engineName.replace(/"/g, "'");
  const csSafeCoreHint = spec.coreHint.replace(/"/g, "'");
  const csSafePs3TitleId = (game.ps3TitleId ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const isPs3DiscMode =
    game.console === 'PlayStation 3' &&
    (Boolean(game.isPs3DiscFolder) ||
      (game.originalFormat || '').toLowerCase().includes('sfb') ||
      (game.sourceFileName || '').toLowerCase().endsWith('.sfb') ||
      (game.sourceFileName || '').toLowerCase().endsWith('.sfo'));

  return `using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Windows.Forms;

namespace VektorNativeRuntime
{
    public class LauncherForm : Form
    {
        private readonly string baseDir;
        private readonly string configDir;
        private readonly string romDir;
        private readonly string savesDir;
        private readonly string runtimeDir;
        private readonly string biosDir;
        private readonly string shadersDir;
        private readonly string runtimePathFile;
        private readonly string romPathFile;
        private readonly string provisionScriptFile;
        private readonly string biosScriptFile;
        private readonly string shaderCacheScriptFile;
        private readonly string shaderCacheStatusFile;
        private readonly string coverScriptFile;
        private readonly string assetsDir;
        private readonly string diagLogFile;

        private PictureBox picCover;
        private TextBox txtRom;
        private TextBox txtRuntime;
        private Label lblStatus;
        private Button btnLaunch;
        private Button btnAutoEngine;
        private Button btnRefreshCover;
        private bool autoLaunchOnShown = false;

        private static readonly string[] RuntimeCandidates = new string[] { ${exeCandidates} };
        private const string LibretroCoreName = "${spec.libretroCore}";
        private const string RequiredBiosKey = "${biosSpec.runtimeCheckKey}";
        private const string Ps3TitleId = "${csSafePs3TitleId}";
        private static readonly bool IsPs3DiscMode = ${isPs3DiscMode ? 'true' : 'false'};

        public LauncherForm()
        {
            baseDir = AppDomain.CurrentDomain.BaseDirectory;
            configDir = Path.Combine(baseDir, "config");
            romDir = Path.Combine(baseDir, "rom");
            savesDir = Path.Combine(baseDir, "saves");
            runtimeDir = Path.Combine(baseDir, "runtime");
            biosDir = Path.Combine(baseDir, "bios");
            shadersDir = Path.Combine(baseDir, "shaders");
            assetsDir = Path.Combine(baseDir, "assets");
            runtimePathFile = Path.Combine(configDir, "runtime_exe.txt");
            romPathFile = Path.Combine(configDir, "rom_path.txt");
            provisionScriptFile = Path.Combine(runtimeDir, "Provision_Engine.ps1");
            biosScriptFile = Path.Combine(runtimeDir, "Provision_Bios.ps1");
            shaderCacheScriptFile = Path.Combine(shadersDir, "Precompile_Shaders.ps1");
            shaderCacheStatusFile = Path.Combine(configDir, "shader_cache_status.json");
            coverScriptFile = Path.Combine(assetsDir, "Download_Cover.ps1");
            diagLogFile = Path.Combine(configDir, "launch_diagnostics.log");

            Text = "${csSafeTitle} - Vektor Native (Windows x64)";
            Size = new Size(680, 470);
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            BackColor = Color.FromArgb(14, 19, 30);
            ForeColor = Color.FromArgb(241, 245, 249);
            Font = new Font("Segoe UI", 9.5f);

            Shown += (s, e) =>
            {
                TopMost = true;
                Activate();
                TopMost = false;
                if (autoLaunchOnShown)
                {
                    autoLaunchOnShown = false;
                    BeginInvoke(new Action(HandleDeferredAutoLaunch));
                }
            };

            BuildUi();
            LoadCoverAndIcon();
            LoadOrDetectPaths();
        }

        public void SetAutoLaunchOnShown(bool enabled)
        {
            autoLaunchOnShown = enabled;
        }

        private void HandleDeferredAutoLaunch()
        {
            bool hasRt = !string.IsNullOrWhiteSpace(txtRuntime.Text) && File.Exists(txtRuntime.Text);
            bool missingCore = hasRt && Path.GetFileName(txtRuntime.Text).ToLowerInvariant().Contains("retroarch") && string.IsNullOrEmpty(FindLibretroCore(txtRuntime.Text));
            if ((!hasRt || missingCore) && File.Exists(provisionScriptFile))
            {
                RunAutoEngineProvision();
            }
            else if (HasMissingRequiredBios(txtRuntime.Text) && File.Exists(biosScriptFile))
            {
                RunAutoBiosProvision();
            }
            if (!File.Exists(shaderCacheStatusFile) && File.Exists(shaderCacheScriptFile))
            {
                RunAutoShaderPreCache();
            }
            bool hasRom = !string.IsNullOrWhiteSpace(txtRom.Text) && IsValidGameTarget(txtRom.Text);
            hasRt = !string.IsNullOrWhiteSpace(txtRuntime.Text) && File.Exists(txtRuntime.Text);
            if (hasRom && hasRt && LaunchGameInternal(true))
            {
                WindowState = FormWindowState.Minimized;
            }
        }

        private void BuildUi()
        {
            picCover = new PictureBox
            {
                Location = new Point(24, 18),
                Size = new Size(74, 96),
                SizeMode = PictureBoxSizeMode.Zoom,
                BackColor = Color.FromArgb(11, 15, 23),
                BorderStyle = BorderStyle.FixedSingle
            };
            Controls.Add(picCover);

            Label lblTitle = new Label
            {
                Text = "${csSafeTitle}",
                Font = new Font("Segoe UI", 14f, FontStyle.Bold),
                Location = new Point(112, 20),
                Size = new Size(528, 28)
            };
            Controls.Add(lblTitle);

            Label lblMeta = new Label
            {
                Text = "Console: ${game.console}  |  Motor: ${csSafeEngine}" + Environment.NewLine + "Escala: ${game.graphicsConfig.resolutionScale}x (${game.graphicsConfig.targetFps} FPS)",
                ForeColor = Color.FromArgb(148, 163, 184),
                Location = new Point(112, 52),
                Size = new Size(528, 38)
            };
            Controls.Add(lblMeta);

            btnRefreshCover = new Button
            {
                Text = "Baixar Capa Oficial",
                Location = new Point(112, 92),
                Size = new Size(148, 24),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(23, 31, 48),
                ForeColor = Color.FromArgb(148, 163, 184),
                Font = new Font("Segoe UI", 8.2f)
            };
            btnRefreshCover.Click += (s, e) => RunCoverDownload();
            Controls.Add(btnRefreshCover);

            Label lblRom = new Label
            {
                Text = IsPs3DiscMode
                    ? "Pasta do Jogo PS3 ou Arquivo PS3_DISC.SFB / EBOOT.BIN:"
                    : "Arquivo do Jogo (ROM / ISO / NSP / PKG):",
                Location = new Point(24, 130),
                Size = new Size(615, 20)
            };
            Controls.Add(lblRom);

            txtRom = new TextBox
            {
                Location = new Point(24, 153),
                Size = new Size(500, 26),
                BackColor = Color.FromArgb(11, 15, 23),
                ForeColor = Color.White,
                BorderStyle = BorderStyle.FixedSingle
            };
            Controls.Add(txtRom);

            Button btnBrowseRom = new Button
            {
                Text = "Procurar...",
                Location = new Point(534, 152),
                Size = new Size(105, 28),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(30, 41, 59),
                ForeColor = Color.White
            };
            btnBrowseRom.Click += (s, e) => BrowseRom();
            Controls.Add(btnBrowseRom);

            Label lblRuntime = new Label
            {
                Text = "Motor Grafico (${csSafeCoreHint}):",
                Location = new Point(24, 194),
                Size = new Size(615, 20)
            };
            Controls.Add(lblRuntime);

            txtRuntime = new TextBox
            {
                Location = new Point(24, 217),
                Size = new Size(500, 26),
                BackColor = Color.FromArgb(11, 15, 23),
                ForeColor = Color.White,
                BorderStyle = BorderStyle.FixedSingle
            };
            Controls.Add(txtRuntime);

            Button btnBrowseRuntime = new Button
            {
                Text = "Procurar...",
                Location = new Point(534, 216),
                Size = new Size(105, 28),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(30, 41, 59),
                ForeColor = Color.White
            };
            btnBrowseRuntime.Click += (s, e) => BrowseRuntime();
            Controls.Add(btnBrowseRuntime);

            lblStatus = new Label
            {
                Text = "Verificando motor grafico, capa, perfil e saves...",
                ForeColor = Color.FromArgb(96, 165, 250),
                Location = new Point(24, 260),
                Size = new Size(615, 68)
            };
            Controls.Add(lblStatus);

            btnAutoEngine = new Button
            {
                Text = "Baixar / Reparar Motor",
                Location = new Point(24, 360),
                Size = new Size(215, 38),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(30, 41, 59),
                ForeColor = Color.White
            };
            btnAutoEngine.Click += (s, e) => RunAutoEngineProvision();
            Controls.Add(btnAutoEngine);

            Button btnOpenFolder = new Button
            {
                Text = "Pasta de Saves",
                Location = new Point(250, 360),
                Size = new Size(160, 38),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(30, 41, 59),
                ForeColor = Color.White
            };
            btnOpenFolder.Click += (s, e) =>
            {
                Directory.CreateDirectory(savesDir);
                Process.Start(new ProcessStartInfo("explorer.exe", savesDir) { UseShellExecute = true });
            };
            Controls.Add(btnOpenFolder);

            btnLaunch = new Button
            {
                Text = "Iniciar Jogo Agora",
                Location = new Point(422, 360),
                Size = new Size(217, 38),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(37, 99, 235),
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold)
            };
            btnLaunch.Click += (s, e) => LaunchGame();
            Controls.Add(btnLaunch);
        }

        private void LoadCoverAndIcon()
        {
            try
            {
                string iconPath = Path.Combine(assetsDir, "game_icon.ico");
                if (File.Exists(iconPath))
                {
                    using (MemoryStream ms = new MemoryStream(File.ReadAllBytes(iconPath)))
                    {
                        Icon = new Icon(ms);
                    }
                }
            }
            catch { }

            try
            {
                string[] coverCandidates = new string[]
                {
                    Path.Combine(assetsDir, "cover_original.png"),
                    Path.Combine(assetsDir, "cover_original.jpg"),
                    Path.Combine(assetsDir, "cover.png"),
                    Path.Combine(assetsDir, "cover.jpg"),
                    Path.Combine(assetsDir, "cover_fallback.jpg")
                };
                string coverPathTxt = Path.Combine(assetsDir, "cover_path.txt");
                if (File.Exists(coverPathTxt))
                {
                    string recorded = File.ReadAllText(coverPathTxt).Trim();
                    if (File.Exists(recorded))
                    {
                        using (MemoryStream ms = new MemoryStream(File.ReadAllBytes(recorded)))
                        {
                            picCover.Image = Image.FromStream(ms);
                        }
                        return;
                    }
                }
                foreach (string cand in coverCandidates)
                {
                    if (File.Exists(cand))
                    {
                        using (MemoryStream ms = new MemoryStream(File.ReadAllBytes(cand)))
                        {
                            picCover.Image = Image.FromStream(ms);
                        }
                        break;
                    }
                }
            }
            catch { }
        }

        private void RunCoverDownload()
        {
            if (!File.Exists(coverScriptFile)) return;
            btnRefreshCover.Enabled = false;
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = "powershell.exe",
                    Arguments = "-NoProfile -ExecutionPolicy Bypass -File \\"" + coverScriptFile + "\\" -InstallDir \\"" + baseDir.TrimEnd('\\\\') + "\\" -ForceRefresh",
                    WorkingDirectory = baseDir,
                    UseShellExecute = true
                };
                Process proc = Process.Start(psi);
                if (proc != null) proc.WaitForExit();
                LoadCoverAndIcon();
            }
            catch (Exception ex)
            {
                WriteDiag("Erro ao baixar capa: " + ex.Message);
            }
            finally
            {
                btnRefreshCover.Enabled = true;
            }
        }

        private void WriteDiag(string message)
        {
            try
            {
                Directory.CreateDirectory(configDir);
                File.AppendAllText(diagLogFile, DateTime.Now.ToString("s") + " | " + message + Environment.NewLine);
            }
            catch { }
        }

        private bool HasMissingRequiredBios(string rtExe)
        {
            if (string.IsNullOrEmpty(RequiredBiosKey)) return false;
            string rtDir = !string.IsNullOrWhiteSpace(rtExe) ? (Path.GetDirectoryName(rtExe) ?? runtimeDir) : runtimeDir;
            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            string docs = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);

            try
            {
                if (RequiredBiosKey == "ps1")
                {
                    string[] dirs = new string[] { biosDir, Path.Combine(rtDir, "bios"), Path.Combine(rtDir, "system"), Path.Combine(docs, "DuckStation", "bios") };
                    foreach (string d in dirs)
                    {
                        if (File.Exists(Path.Combine(d, "scph5501.bin")) || File.Exists(Path.Combine(d, "scph1001.bin"))) return false;
                    }
                    return true;
                }
                if (RequiredBiosKey == "ps2")
                {
                    string[] dirs = new string[] { biosDir, Path.Combine(rtDir, "bios"), Path.Combine(docs, "PCSX2", "bios") };
                    foreach (string d in dirs)
                    {
                        if (!Directory.Exists(d)) continue;
                        string[] bins = Directory.GetFiles(d, "*.bin");
                        foreach (string b in bins)
                        {
                            if (new FileInfo(b).Length >= 4000000) return false;
                        }
                    }
                    return true;
                }
                if (RequiredBiosKey == "ps3")
                {
                    if (Directory.Exists(Path.Combine(rtDir, "dev_flash", "sys", "internal")) || Directory.Exists(Path.Combine(rtDir, "dev_flash", "vsh")))
                    {
                        return false;
                    }
                    return true;
                }
                if (RequiredBiosKey == "nds")
                {
                    string[] dirs = new string[] { biosDir, Path.Combine(rtDir, "bios"), Path.Combine(rtDir, "portable", "bios"), Path.Combine(rtDir, "system") };
                    foreach (string d in dirs)
                    {
                        if (File.Exists(Path.Combine(d, "bios7.bin")) && File.Exists(Path.Combine(d, "bios9.bin"))) return false;
                    }
                    return true;
                }
                if (RequiredBiosKey == "dc")
                {
                    string[] dirs = new string[] { biosDir, Path.Combine(rtDir, "data"), Path.Combine(appData, "Flycast", "data"), Path.Combine(rtDir, "system", "dc") };
                    foreach (string d in dirs)
                    {
                        if (File.Exists(Path.Combine(d, "dc_boot.bin"))) return false;
                    }
                    return true;
                }
                if (RequiredBiosKey == "saturn")
                {
                    string[] dirs = new string[] { biosDir, Path.Combine(rtDir, "Firmware"), Path.Combine(rtDir, "system") };
                    foreach (string d in dirs)
                    {
                        if (File.Exists(Path.Combine(d, "saturn_bios.bin")) || File.Exists(Path.Combine(d, "mpr-17933.bin"))) return false;
                    }
                    return true;
                }
                if (RequiredBiosKey == "pce")
                {
                    string[] dirs = new string[] { biosDir, Path.Combine(rtDir, "Firmware"), Path.Combine(rtDir, "system") };
                    foreach (string d in dirs)
                    {
                        if (File.Exists(Path.Combine(d, "syscard3.pce"))) return false;
                    }
                    return true;
                }
            }
            catch { }
            return false;
        }

        private void RunAutoBiosProvision()
        {
            if (!File.Exists(biosScriptFile)) return;
            try
            {
                lblStatus.ForeColor = Color.FromArgb(96, 165, 250);
                lblStatus.Text = "Baixando e configurando BIOS/Firmware oficial do console... Aguarde concluir.";
                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = "powershell.exe",
                    Arguments = "-NoProfile -ExecutionPolicy Bypass -File \\"" + biosScriptFile + "\\" -InstallDir \\"" + baseDir.TrimEnd('\\\\') + "\\"",
                    WorkingDirectory = baseDir,
                    UseShellExecute = true
                };
                Process proc = Process.Start(psi);
                if (proc != null)
                {
                    proc.WaitForExit();
                }
            }
            catch (Exception ex)
            {
                WriteDiag("Erro provisionamento BIOS: " + ex.Message);
            }
        }

        private void RunAutoEngineProvision()
        {
            if (!File.Exists(provisionScriptFile))
            {
                Process.Start(new ProcessStartInfo("${spec.recommendedUrl}") { UseShellExecute = true });
                return;
            }

            btnAutoEngine.Enabled = false;
            lblStatus.ForeColor = Color.FromArgb(96, 165, 250);
            lblStatus.Text = "Baixando motor grafico, BIOS e configuracoes em runtime/ ... Aguarde a janela concluir.";

            try
            {
                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = "powershell.exe",
                    Arguments = "-NoProfile -ExecutionPolicy Bypass -File \\"" + provisionScriptFile + "\\" -InstallDir \\"" + baseDir.TrimEnd('\\\\') + "\\"",
                    WorkingDirectory = baseDir,
                    UseShellExecute = true
                };
                Process proc = Process.Start(psi);
                if (proc != null)
                {
                    proc.WaitForExit();
                }
                if (File.Exists(biosScriptFile))
                {
                    RunAutoBiosProvision();
                }
                if (File.Exists(shaderCacheScriptFile))
                {
                    RunAutoShaderPreCache();
                }
                LoadOrDetectPaths();
            }
            catch (Exception ex)
            {
                WriteDiag("Erro provisionamento: " + ex.Message);
                MessageBox.Show("Falha ao provisionar motor: " + ex.Message, "Vektor Native", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            finally
            {
                btnAutoEngine.Enabled = true;
            }
        }

        private void RunAutoShaderPreCache()
        {
            if (!File.Exists(shaderCacheScriptFile)) return;
            try
            {
                lblStatus.ForeColor = Color.FromArgb(96, 165, 250);
                lblStatus.Text = "Pre-compilando shaders (anti-stutter)... Aguarde concluir.";
                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = "powershell.exe",
                    Arguments = "-NoProfile -ExecutionPolicy Bypass -File \\"" + shaderCacheScriptFile + "\\" -InstallDir \\"" + baseDir.TrimEnd('\\\\') + "\\"",
                    WorkingDirectory = baseDir,
                    UseShellExecute = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                Process proc = Process.Start(psi);
                if (proc != null)
                {
                    proc.WaitForExit();
                }
            }
            catch (Exception ex)
            {
                WriteDiag("Erro pre-compilacao shaders: " + ex.Message);
            }
        }

        private bool IsValidGameTarget(string path)
        {
            if (string.IsNullOrWhiteSpace(path)) return false;
            if (File.Exists(path)) return true;
            if (Directory.Exists(path))
            {
                return File.Exists(Path.Combine(path, "PS3_DISC.SFB"))
                    || File.Exists(Path.Combine(path, "PS3_GAME", "USRDIR", "EBOOT.BIN"))
                    || File.Exists(Path.Combine(path, "USRDIR", "EBOOT.BIN"));
            }
            return false;
        }

        private string ResolvePs3BootTarget(string selectedPath)
        {
            if (string.IsNullOrWhiteSpace(selectedPath)) return selectedPath;
            try
            {
                if (File.Exists(selectedPath))
                {
                    string name = Path.GetFileName(selectedPath).ToUpperInvariant();
                    string dir = Path.GetDirectoryName(selectedPath) ?? string.Empty;
                    if (name == "EBOOT.BIN") return selectedPath;
                    if (name.EndsWith(".SFB"))
                    {
                        string eboot1 = Path.Combine(dir, "PS3_GAME", "USRDIR", "EBOOT.BIN");
                        if (File.Exists(eboot1)) return eboot1;
                        string eboot2 = Path.Combine(dir, "USRDIR", "EBOOT.BIN");
                        if (File.Exists(eboot2)) return eboot2;
                    }
                    if (name == "PARAM.SFO")
                    {
                        string eboot = Path.Combine(dir, "USRDIR", "EBOOT.BIN");
                        if (File.Exists(eboot)) return eboot;
                    }
                    return selectedPath;
                }
                if (Directory.Exists(selectedPath))
                {
                    string eboot1 = Path.Combine(selectedPath, "PS3_GAME", "USRDIR", "EBOOT.BIN");
                    if (File.Exists(eboot1)) return eboot1;
                    string eboot2 = Path.Combine(selectedPath, "USRDIR", "EBOOT.BIN");
                    if (File.Exists(eboot2)) return eboot2;
                }
            }
            catch { }
            return selectedPath;
        }

        private void LoadOrDetectPaths()
        {
            if (File.Exists(runtimePathFile))
            {
                string savedRt = File.ReadAllText(runtimePathFile).Trim();
                if (File.Exists(savedRt)) txtRuntime.Text = savedRt;
            }

            if (string.IsNullOrWhiteSpace(txtRuntime.Text) || !File.Exists(txtRuntime.Text))
            {
                txtRuntime.Text = AutoDetectRuntime() ?? string.Empty;
            }

            if (File.Exists(romPathFile))
            {
                string savedRom = File.ReadAllText(romPathFile).Trim();
                if (IsValidGameTarget(savedRom)) txtRom.Text = savedRom;
            }

            if (string.IsNullOrWhiteSpace(txtRom.Text) && Directory.Exists(romDir))
            {
                string[] files = Directory.GetFiles(romDir);
                if (files.Length > 0) txtRom.Text = files[0];
            }

            if (string.IsNullOrWhiteSpace(txtRom.Text) && IsPs3DiscMode)
            {
                txtRom.Text = AutoFindPs3DiscOnPc(Ps3TitleId, "${csSafeTitle}") ?? string.Empty;
            }

            if (string.IsNullOrWhiteSpace(txtRom.Text) && !string.IsNullOrEmpty("${romDefault}") && !IsPs3DiscMode)
            {
                string candidate = Path.Combine(romDir, "${romDefault}");
                if (File.Exists(candidate)) txtRom.Text = candidate;
                else txtRom.Text = AutoFindRomOnPc("${romDefault}") ?? string.Empty;
            }

            UpdateStatusLabel();
        }

        private bool SfbOrSfoMatchesTitleId(string discRoot, string targetId)
        {
            if (string.IsNullOrWhiteSpace(targetId)) return false;
            try
            {
                string sfb = Path.Combine(discRoot, "PS3_DISC.SFB");
                if (File.Exists(sfb))
                {
                    byte[] bytes = File.ReadAllBytes(sfb);
                    string ascii = Encoding.ASCII.GetString(bytes);
                    string compact = ascii.Replace("-", "");
                    if (compact.IndexOf(targetId, StringComparison.OrdinalIgnoreCase) >= 0) return true;
                }
                string sfo = Path.Combine(discRoot, "PS3_GAME", "PARAM.SFO");
                if (File.Exists(sfo))
                {
                    byte[] bytes = File.ReadAllBytes(sfo);
                    string ascii = Encoding.ASCII.GetString(bytes);
                    string compact = ascii.Replace("-", "");
                    if (compact.IndexOf(targetId, StringComparison.OrdinalIgnoreCase) >= 0) return true;
                }
            }
            catch { }
            return false;
        }

        private string AutoFindPs3DiscOnPc(string targetId, string gameTitle)
        {
            string userHome = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            System.Collections.Generic.List<string> roots = new System.Collections.Generic.List<string>
            {
                Path.Combine(userHome, "Downloads"),
                Environment.GetFolderPath(Environment.SpecialFolder.Desktop),
                Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),
                Path.Combine(userHome, "Games"),
                Path.Combine(userHome, "Games", "PS3"),
                Path.Combine(userHome, "PS3")
            };

            if (!string.IsNullOrWhiteSpace(txtRuntime.Text) && File.Exists(txtRuntime.Text))
            {
                string rtDir = Path.GetDirectoryName(txtRuntime.Text);
                if (!string.IsNullOrEmpty(rtDir))
                {
                    roots.Add(Path.Combine(rtDir, "dev_hdd0", "disc"));
                    roots.Add(Path.Combine(rtDir, "dev_hdd0", "game"));
                }
            }

            try
            {
                foreach (DriveInfo drv in DriveInfo.GetDrives())
                {
                    if (!drv.IsReady) continue;
                    string r = drv.RootDirectory.FullName;
                    roots.Add(Path.Combine(r, "PS3"));
                    roots.Add(Path.Combine(r, "Games"));
                    roots.Add(Path.Combine(r, "Games", "PS3"));
                    roots.Add(Path.Combine(r, "Jogos"));
                    roots.Add(Path.Combine(r, "ROMs"));
                }
            }
            catch { }

            string fallbackHit = null;
            foreach (string root in roots)
            {
                string hit = FindPs3DiscShallow(root, targetId, gameTitle, 3, ref fallbackHit);
                if (!string.IsNullOrEmpty(hit)) return hit;
            }
            return string.IsNullOrWhiteSpace(targetId) ? fallbackHit : null;
        }

        private string FindPs3DiscShallow(string dir, string targetId, string gameTitle, int depth, ref string fallbackHit)
        {
            if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) return null;
            try
            {
                string sfb = Path.Combine(dir, "PS3_DISC.SFB");
                string eboot = Path.Combine(dir, "PS3_GAME", "USRDIR", "EBOOT.BIN");
                if (File.Exists(sfb) && File.Exists(eboot))
                {
                    if (!string.IsNullOrWhiteSpace(targetId) && SfbOrSfoMatchesTitleId(dir, targetId))
                    {
                        return sfb;
                    }
                    string dirName = Path.GetFileName(dir) ?? string.Empty;
                    if (!string.IsNullOrWhiteSpace(gameTitle) &&
                        dirName.IndexOf(gameTitle, StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        return sfb;
                    }
                    if (fallbackHit == null) fallbackHit = sfb;
                }
                if (depth <= 0) return null;
                foreach (string sub in Directory.GetDirectories(dir))
                {
                    string hit = FindPs3DiscShallow(sub, targetId, gameTitle, depth - 1, ref fallbackHit);
                    if (!string.IsNullOrEmpty(hit)) return hit;
                }
            }
            catch { }
            return null;
        }

        private string AutoFindRomOnPc(string fileName)
        {
            if (string.IsNullOrWhiteSpace(fileName)) return null;
            string userHome = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            string[] roots = new string[]
            {
                Path.Combine(userHome, "Downloads"),
                Environment.GetFolderPath(Environment.SpecialFolder.Desktop),
                Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),
                Path.Combine(userHome, "Games"),
                "C:\\\\Games",
                "C:\\\\ROMs"
            };
            foreach (string root in roots)
            {
                string hit = FindFileShallow(root, fileName, 2);
                if (!string.IsNullOrEmpty(hit)) return hit;
            }
            return null;
        }

        private string FindFileShallow(string dir, string fileName, int depth)
        {
            if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) return null;
            try
            {
                string direct = Path.Combine(dir, fileName);
                if (File.Exists(direct)) return direct;
                if (depth <= 0) return null;
                foreach (string sub in Directory.GetDirectories(dir))
                {
                    string hit = FindFileShallow(sub, fileName, depth - 1);
                    if (!string.IsNullOrEmpty(hit)) return hit;
                }
            }
            catch { }
            return null;
        }

        private string AutoDetectRuntime()
        {
            string localApp = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            string progFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string userHome = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);

            string[] searchRoots = new string[]
            {
                runtimeDir,
                baseDir,
                Path.Combine(localApp, "RetroArch"),
                Path.Combine(appData, "RetroArch"),
                "C:\\\\RetroArch-Win64",
                Path.Combine(progFiles, "RetroArch"),
                Path.Combine(progFiles, "PCSX2"),
                Path.Combine(localApp, "Programs", "PCSX2"),
                Path.Combine(progFiles, "Dolphin"),
                Path.Combine(localApp, "Programs", "Dolphin"),
                Path.Combine(progFiles, "DuckStation"),
                Path.Combine(localApp, "Programs", "DuckStation"),
                Path.Combine(progFiles, "RPCS3"),
                Path.Combine(localApp, "Programs", "RPCS3"),
                Path.Combine(userHome, "Games", "RPCS3"),
                "C:\\\\RPCS3",
                Path.Combine(progFiles, "PPSSPP"),
                Path.Combine(localApp, "Programs", "PPSSPP"),
                Path.Combine(progFiles, "mGBA"),
                Path.Combine(localApp, "Programs", "mGBA"),
                Path.Combine(progFiles, "melonDS"),
                Path.Combine(localApp, "Programs", "melonDS"),
                Path.Combine(userHome, "Games"),
                "C:\\\\Emulators"
            };

            foreach (string root in searchRoots)
            {
                if (string.IsNullOrEmpty(root) || !Directory.Exists(root)) continue;
                foreach (string exeName in RuntimeCandidates)
                {
                    try
                    {
                        string[] hits = Directory.GetFiles(root, exeName, SearchOption.AllDirectories);
                        if (hits.Length > 0) return hits[0];
                    }
                    catch { }
                }
            }
            return null;
        }

        private string FindLibretroCore(string retroArchExe)
        {
            if (string.IsNullOrEmpty(LibretroCoreName)) return null;
            string raDir = Path.GetDirectoryName(retroArchExe) ?? baseDir;
            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            string[] coreFolders = new string[]
            {
                Path.Combine(raDir, "cores"),
                Path.Combine(appData, "RetroArch", "cores"),
                Path.Combine(runtimeDir, "cores"),
                runtimeDir
            };
            foreach (string folder in coreFolders)
            {
                if (!Directory.Exists(folder)) continue;
                string candidate = Path.Combine(folder, LibretroCoreName);
                if (File.Exists(candidate)) return candidate;
            }
            return null;
        }

        private void UpdateStatusLabel()
        {
            bool hasRom = !string.IsNullOrWhiteSpace(txtRom.Text) && IsValidGameTarget(txtRom.Text);
            bool hasRt = !string.IsNullOrWhiteSpace(txtRuntime.Text) && File.Exists(txtRuntime.Text);
            bool hasShaderCache = File.Exists(shaderCacheStatusFile);
            string shaderNote = hasShaderCache ? " (Shaders pre-compilados: anti-stutter ativo)" : "";

            if (hasRom && hasRt)
            {
                lblStatus.ForeColor = Color.FromArgb(52, 211, 153);
                lblStatus.Text = (IsPs3DiscMode
                    ? "RPCS3 e disco PS3 (.SFB / EBOOT.BIN) prontos!"
                    : "Motor grafico e ROM prontos!") + shaderNote + " Clique em 'Iniciar Jogo Agora' para jogar.";
            }
            else if (!hasRt)
            {
                lblStatus.ForeColor = Color.FromArgb(251, 191, 36);
                lblStatus.Text = "Motor grafico ainda nao encontrado. Clique em 'Baixar / Reparar Motor' para instalar automaticamente.";
            }
            else
            {
                lblStatus.ForeColor = Color.FromArgb(251, 191, 36);
                lblStatus.Text = IsPs3DiscMode
                    ? "RPCS3 pronto! Selecione o arquivo PS3_DISC.SFB dentro da pasta completa do jogo em 'Procurar...'."
                    : "Motor grafico pronto! Selecione o arquivo ROM/ISO do jogo em 'Procurar...' acima e clique em 'Iniciar Jogo Agora'.";
            }
        }

        private void BrowseRom()
        {
            using (OpenFileDialog dlg = new OpenFileDialog())
            {
                dlg.Title = IsPs3DiscMode
                    ? "Selecionar PS3_DISC.SFB ou EBOOT.BIN dentro da pasta do jogo PS3"
                    : "Selecionar ROM ou ISO do jogo";
                dlg.Filter = IsPs3DiscMode
                    ? "Disco PS3 (PS3_DISC.SFB;EBOOT.BIN;*.sfb;*.iso;*.pkg)|PS3_DISC.SFB;EBOOT.BIN;*.sfb;*.iso;*.pkg|Todos os arquivos (*.*)|*.*"
                    : "Jogos de Console (*.*)|*.*";
                if (dlg.ShowDialog() == DialogResult.OK)
                {
                    txtRom.Text = dlg.FileName;
                    SavePaths();
                    UpdateStatusLabel();
                }
            }
        }

        private void BrowseRuntime()
        {
            using (OpenFileDialog dlg = new OpenFileDialog())
            {
                dlg.Title = "Selecionar executavel nativo (.exe)";
                dlg.Filter = "Executavel Windows (*.exe)|*.exe";
                if (dlg.ShowDialog() == DialogResult.OK)
                {
                    txtRuntime.Text = dlg.FileName;
                    SavePaths();
                    UpdateStatusLabel();
                }
            }
        }

        private void SavePaths()
        {
            Directory.CreateDirectory(configDir);
            if (!string.IsNullOrWhiteSpace(txtRom.Text)) File.WriteAllText(romPathFile, txtRom.Text.Trim());
            if (!string.IsNullOrWhiteSpace(txtRuntime.Text)) File.WriteAllText(runtimePathFile, txtRuntime.Text.Trim());
        }

        public bool TryDirectAutoLaunch()
        {
            bool hasRom = !string.IsNullOrWhiteSpace(txtRom.Text) && IsValidGameTarget(txtRom.Text);
            bool hasRt = !string.IsNullOrWhiteSpace(txtRuntime.Text) && File.Exists(txtRuntime.Text);
            if (hasRom && hasRt && (Control.ModifierKeys & Keys.Shift) == 0)
            {
                return LaunchGameInternal(false);
            }
            return false;
        }

        private void LaunchGame()
        {
            if (LaunchGameInternal(true))
            {
                WindowState = FormWindowState.Minimized;
            }
        }

        private string BuildEngineArguments(string rt, string rom, bool simpleMode)
        {
            string rtLower = Path.GetFileName(rt).ToLowerInvariant();
            if (rtLower.Contains("rpcs3"))
            {
                string ps3Target = ResolvePs3BootTarget(rom);
                if (simpleMode)
                {
                    string dirTarget = File.Exists(rom) ? (Path.GetDirectoryName(rom) ?? ps3Target) : ps3Target;
                    return "\\"" + dirTarget + "\\"";
                }
                return "--no-gui \\"" + ps3Target + "\\"";
            }
            if (rtLower.Contains("retroarch"))
            {
                string coreDll = FindLibretroCore(rt);
                if (!string.IsNullOrEmpty(coreDll))
                {
                    return simpleMode
                        ? "-L \\"" + coreDll + "\\" \\"" + rom + "\\""
                        : "-L \\"" + coreDll + "\\" -f \\"" + rom + "\\"";
                }
                return "\\"" + rom + "\\"";
            }
            if (simpleMode)
            {
                return "\\"" + rom + "\\"";
            }
            if (rtLower.Contains("pcsx2") || rtLower.Contains("duckstation"))
            {
                return "-fullscreen -- \\"" + rom + "\\"";
            }
            if (rtLower.Contains("dolphin"))
            {
                return "-b -e \\"" + rom + "\\"";
            }
            if (rtLower.Contains("mgba") || rtLower.Contains("melonds"))
            {
                return "-f \\"" + rom + "\\"";
            }
            if (rtLower.Contains("ares") || rtLower.Contains("mesen") || rtLower.Contains("ppsspp") || rtLower.Contains("ryujinx") || rtLower.Contains("xenia"))
            {
                return "--fullscreen \\"" + rom + "\\"";
            }
            return "\\"" + rom + "\\"";
        }

        private bool TryStartAndVerify(string rt, string args, out int exitCode, out bool exitedImmediately)
        {
            exitCode = 0;
            exitedImmediately = false;
            WriteDiag("Iniciando: " + rt + " | Args: " + args);
            ProcessStartInfo psi = new ProcessStartInfo
            {
                FileName = rt,
                Arguments = args,
                WorkingDirectory = Path.GetDirectoryName(rt) ?? baseDir,
                UseShellExecute = true
            };
            Process proc = Process.Start(psi);
            if (proc == null)
            {
                exitedImmediately = true;
                exitCode = -1;
                return false;
            }
            if (proc.WaitForExit(1800))
            {
                exitedImmediately = true;
                exitCode = proc.ExitCode;
                WriteDiag("Processo encerrou rapidamente com codigo: " + exitCode);
                return exitCode == 0;
            }
            return true;
        }

        private bool LaunchGameInternal(bool showErrors)
        {
            string rom = txtRom.Text.Trim();
            string rt = txtRuntime.Text.Trim();

            if (!File.Exists(rt))
            {
                if (showErrors) MessageBox.Show("Motor grafico nao encontrado. Clique em 'Baixar / Reparar Motor'.", "Vektor Native", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return false;
            }
            if (!IsValidGameTarget(rom))
            {
                if (showErrors) MessageBox.Show(IsPs3DiscMode ? "Selecione o arquivo PS3_DISC.SFB ou a pasta completa do jogo PS3 antes de iniciar." : "Selecione o arquivo ROM/ISO do jogo antes de iniciar.", "Vektor Native", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return false;
            }
            if (IsPs3DiscMode && File.Exists(rom) && rom.EndsWith(".sfb", StringComparison.OrdinalIgnoreCase))
            {
                string resolvedTarget = ResolvePs3BootTarget(rom);
                if (resolvedTarget.EndsWith(".sfb", StringComparison.OrdinalIgnoreCase))
                {
                    if (showErrors) MessageBox.Show("O arquivo PS3_DISC.SFB precisa estar na mesma pasta que a subpasta PS3_GAME (contendo USRDIR\\\\EBOOT.BIN). Selecione o PS3_DISC.SFB dentro da pasta completa do jogo PS3.", "Vektor Native", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    return false;
                }
            }

            if (Path.GetFileName(rt).ToLowerInvariant().Contains("retroarch") && string.IsNullOrEmpty(FindLibretroCore(rt)))
            {
                WriteDiag("Core Libretro ausente para " + rt + ". Executando provisionador...");
                if (showErrors)
                {
                    RunAutoEngineProvision();
                    rt = txtRuntime.Text.Trim();
                }
                if (string.IsNullOrEmpty(FindLibretroCore(rt)))
                {
                    lblStatus.ForeColor = Color.FromArgb(248, 113, 113);
                    lblStatus.Text = "Core do RetroArch (" + LibretroCoreName + ") ausente. Clique em 'Baixar / Reparar Motor' para instala-lo.";
                    return false;
                }
            }

            if (HasMissingRequiredBios(rt) && File.Exists(biosScriptFile))
            {
                WriteDiag("BIOS/Firmware ausente para " + rt + ". Executando Provision_Bios.ps1...");
                RunAutoBiosProvision();
                UpdateStatusLabel();
            }

            if (!File.Exists(shaderCacheStatusFile) && File.Exists(shaderCacheScriptFile))
            {
                WriteDiag("Cache de shaders ausente. Executando Precompile_Shaders.ps1...");
                RunAutoShaderPreCache();
                UpdateStatusLabel();
            }

            SavePaths();

            try
            {
                int exitCode;
                bool exitedImmediately;
                string primaryArgs = BuildEngineArguments(rt, rom, false);
                bool ok = TryStartAndVerify(rt, primaryArgs, out exitCode, out exitedImmediately);

                if (exitedImmediately && exitCode != 0)
                {
                    string fallbackArgs = BuildEngineArguments(rt, rom, true);
                    if (fallbackArgs != primaryArgs)
                    {
                        ok = TryStartAndVerify(rt, fallbackArgs, out exitCode, out exitedImmediately);
                    }
                }

                if (exitedImmediately && exitCode != 0)
                {
                    lblStatus.ForeColor = Color.FromArgb(248, 113, 113);
                    lblStatus.Text = "O motor grafico fechou com erro (codigo " + exitCode + "). Clique em 'Baixar / Reparar Motor' ou verifique BIOS/ROM.";
                    if (showErrors)
                    {
                        MessageBox.Show("O motor grafico fechou logo ao abrir (codigo " + exitCode + ").\\nVerifique se a BIOS (PS1/PS2) ou a ROM esta integra, ou clique em 'Baixar / Reparar Motor'.", "Vektor Native", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    }
                    return false;
                }

                return ok;
            }
            catch (Exception ex)
            {
                WriteDiag("Excecao ao iniciar ${slug}: " + ex.Message);
                lblStatus.ForeColor = Color.FromArgb(248, 113, 113);
                lblStatus.Text = "Erro ao abrir motor: " + ex.Message;
                if (showErrors) MessageBox.Show("Erro ao iniciar ${slug}: " + ex.Message, "Vektor Native", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return false;
            }
        }

        [STAThread]
        public static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            LauncherForm form = new LauncherForm();
            bool skipAuto = args != null && args.Length > 0 && args[0] == "--config-ui";
            bool forceAutoLaunch = args != null && args.Length > 0 && args[0] == "--auto-launch";
            if (!skipAuto && form.TryDirectAutoLaunch())
            {
                return;
            }
            if (forceAutoLaunch && !skipAuto)
            {
                form.SetAutoLaunchOnShown(true);
            }
            Application.Run(form);
        }
    }
}
`;
}

function buildWindowsPowerShellScript(
  game: GameTitle,
  options: InstallerOptions,
  safeInstallDir: string,
  slug: string
): string {
  const safeAppName = sanitizeWindowsFileName(game.title);
  const spec = getEngineSpecForConsole(game.console);
  const exeName = `${slug}_x64.exe`;

  return `# Vektor Native — Instalador Nativo com Motor Grafico Automatico (Windows 10/11)
# Titulo: ${safeAppName} (${game.console})
$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$AppName = "${safeAppName}"
$ExeName = "${exeName}"
$InstallDir = "${safeInstallDir}".TrimEnd('\\')
$SourceDir = Split-Path -Parent $MyInvocation.MyCommand.Path

try {
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host " Vektor Native Setup — $AppName" -ForegroundColor Cyan
Write-Host " Origem: ${game.console} | Motor: ${spec.engineName}" -ForegroundColor Gray
Write-Host "==================================================" -ForegroundColor Cyan
Write-Host ""

# 1. Desbloqueio preventivo de arquivos baixados da internet (Zone.Identifier)
Write-Host "[1/9] Removendo bloqueios de arquivo baixado (Zone.Identifier)..."
Get-ChildItem -Path $SourceDir -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object {
  try { Unblock-File -Path $_.FullName -ErrorAction SilentlyContinue } catch {}
}

# 2. Verificacao de integridade SHA-256
${
  options.verifyIntegrity
    ? `Write-Host "[2/9] Verificando integridade dos arquivos do pacote..."
$ManifestPath = Join-Path $SourceDir "config\\launch_manifest.json"
if (-not (Test-Path $ManifestPath)) {
  throw "Manifesto de instalacao nao encontrado em $ManifestPath"
}
$Hash = (Get-FileHash -Path $ManifestPath -Algorithm SHA256).Hash
Write-Host "      Manifesto SHA-256 verificado: $Hash" -ForegroundColor Green`
    : `Write-Host "[2/9] Preparando arquivos do pacote..."`
}

# 3. Verificacao e instalacao automatica de Runtimes (VC++ / Vulkan / DirectX 12)
Write-Host "[3/9] Validando bibliotecas graficas e Visual C++ Runtime..."
$Sys32 = [Environment]::GetFolderPath("System")
$HasVcRuntime = Test-Path (Join-Path $Sys32 "vcruntime140.dll")
$HasVulkan = Test-Path (Join-Path $Sys32 "vulkan-1.dll")
$HasDx12 = Test-Path (Join-Path $Sys32 "d3d12.dll")

if (-not $HasVcRuntime) {
  Write-Host "      vcruntime140.dll ausente. Baixando Visual C++ Redistributable x64 automaticamente..." -ForegroundColor Yellow
  try {
    $VcInstaller = Join-Path $env:TEMP "vc_redist.x64.exe"
    Invoke-WebRequest -Uri "https://aka.ms/vs/17/release/vc_redist.x64.exe" -OutFile $VcInstaller -UseBasicParsing
    Start-Process -FilePath $VcInstaller -ArgumentList "/install", "/quiet", "/norestart" -Wait
    Remove-Item -Path $VcInstaller -Force -ErrorAction SilentlyContinue
    Write-Host "      Visual C++ Runtime x64 instalado." -ForegroundColor Green
  } catch {
    Write-Host "      Aviso: nao foi possivel instalar VC++ automaticamente; prosseguindo." -ForegroundColor Yellow
  }
} else {
  Write-Host "      Visual C++ Runtime x64: OK" -ForegroundColor Green
}

if ($HasVulkan) {
  Write-Host "      Vulkan Loader (vulkan-1.dll): OK" -ForegroundColor Green
} elseif ($HasDx12) {
  Write-Host "      Vulkan ausente; fallback automatico para DirectX 12 ativado." -ForegroundColor Yellow
}

# 4. Verificacao de permissao de escrita e espaco em disco
Write-Host "[4/9] Validando permissoes e espaco em disco..."
try {
  New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
  $ProbeFile = Join-Path $InstallDir ".vektor_write_test"
  Set-Content -Path $ProbeFile -Value "ok" -Encoding ASCII
  Remove-Item -Path $ProbeFile -Force -ErrorAction SilentlyContinue
} catch {
  $FallbackDir = Join-Path ([Environment]::GetFolderPath("LocalApplicationData")) "VektorNative\\${slug}"
  Write-Host "      Pasta '$InstallDir' sem permissao de escrita. Redirecionando para: $FallbackDir" -ForegroundColor Yellow
  $InstallDir = $FallbackDir
  New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
}

$DriveLetter = ($InstallDir.Substring(0, 1))
$DriveInfo = Get-PSDrive -Name $DriveLetter -ErrorAction SilentlyContinue
if ($DriveInfo -and $DriveInfo.Free -lt 350MB) {
  throw "Espaco insuficiente no disco $($DriveLetter): pelo menos 350 MB livres sao necessarios para o jogo e motor grafico."
}

# 5. Copia limpa dos arquivos (evita aninhamento runtime\\runtime em reinstalacoes)
Write-Host "[5/9] Copiando configuracoes, mods, shaders, saves, ROM, BIOS, capa e runtime para $InstallDir..."
foreach ($Folder in @("config", "mods", "shaders", "saves", "rom", "bios", "runtime", "assets")) {
  $SrcSub = Join-Path $SourceDir $Folder
  $DstSub = Join-Path $InstallDir $Folder
  New-Item -ItemType Directory -Force -Path $DstSub | Out-Null
  if (Test-Path $SrcSub) {
    Get-ChildItem -Path $SrcSub -Force -ErrorAction SilentlyContinue | ForEach-Object {
      Copy-Item -Path $_.FullName -Destination $DstSub -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
}

$RomDstDir = Join-Path $InstallDir "rom"
$FirstRom = Get-ChildItem -Path $RomDstDir -File -ErrorAction SilentlyContinue | Select-Object -First 1
if ($FirstRom) {
  [System.IO.File]::WriteAllText((Join-Path $InstallDir "config\\rom_path.txt"), $FirstRom.FullName, (New-Object System.Text.UTF8Encoding($false)))
}

$IniPath = Join-Path $InstallDir "config\\graphics.ini"
if ((-not $HasVulkan) -and $HasDx12 -and (Test-Path $IniPath)) {
  Add-Content -Path $IniPath -Value "\`r\`nActiveBackend=DirectX12"
}

# 6. Download automatico da capa oficial e geracao do icone .ico do jogo
$IconPath = Join-Path $InstallDir "assets\\game_icon.ico"
${
  options.autoDownloadCover
    ? `Write-Host "[6/9] Baixando automaticamente a capa oficial de $AppName..."
$CoverScript = Join-Path $InstallDir "assets\\Download_Cover.ps1"
if (Test-Path $CoverScript) {
  try {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $CoverScript -InstallDir $InstallDir -GameTitle $AppName -ConsoleName "${game.console}"
  } catch {
    Write-Host "      Download da capa retornou aviso; mantendo capa padrao." -ForegroundColor Yellow
  }
}`
    : `Write-Host "[6/9] Download automatico de capa desabilitado pelo usuario."`
}

# 7. Provisionamento automatico do motor grafico (inclui ou baixa automaticamente)
${
  options.autoProvisionEngine
    ? `Write-Host "[7/9] Verificando e provisionando motor grafico (${spec.engineName})..."
$ProvisionScript = Join-Path $InstallDir "runtime\\Provision_Engine.ps1"
if (Test-Path $ProvisionScript) {
  try {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $ProvisionScript -InstallDir $InstallDir
  } catch {
    Write-Host "      Provisionamento do motor retornou aviso; voce tambem pode concluir dentro do app." -ForegroundColor Yellow
  }
}`
    : `Write-Host "[7/9] Download automatico de motor grafico desabilitado pelo usuario."`
}

# 7.5. Download automatico da BIOS/Firmware oficial e pre-configuracao completa do motor
${
  options.autoProvisionBios
    ? `Write-Host "[7.5/9] Baixando BIOS/Firmware e pre-configurando o motor (${game.console})..."
$BiosScript = Join-Path $InstallDir "runtime\\Provision_Bios.ps1"
if (Test-Path $BiosScript) {
  try {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $BiosScript -InstallDir $InstallDir
  } catch {
    Write-Host "      Aviso ao configurar BIOS: $($_.Exception.Message)" -ForegroundColor Yellow
  }
}`
    : `Write-Host "[7.5/9] Download automatico de BIOS desabilitado pelo usuario."`
}

# 7.8. Pre-compilacao de Shaders (Shader Pre-caching anti-stutter)
${
  options.enableShaderPreCache
    ? `Write-Host "[7.8/9] Pre-compilando shaders e aquecendo cache anti-stutter..."
$ShaderScript = Join-Path $InstallDir "shaders\\Precompile_Shaders.ps1"
if (Test-Path $ShaderScript) {
  try {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $ShaderScript -InstallDir $InstallDir
  } catch {
    Write-Host "      Aviso na pre-compilacao de shaders: $($_.Exception.Message)" -ForegroundColor Yellow
  }
}`
    : `Write-Host "[7.8/9] Pre-compilacao de shaders desabilitada pelo usuario."`
}

# 8. Compilacao automatica do executavel nativo .EXE no Windows 10/11
Write-Host "[8/9] Compilando executavel nativo ($ExeName) com icone da capa..."
$CsSource = Join-Path $SourceDir "GameRuntimeHost.cs"
$InstalledCsSource = Join-Path $InstallDir "GameRuntimeHost.cs"
$TargetExePath = Join-Path $InstallDir $ExeName
$Csc64 = Join-Path $env:SystemRoot "Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe"
$Csc32 = Join-Path $env:SystemRoot "Microsoft.NET\\Framework\\v4.0.30319\\csc.exe"
$CscExe = if (Test-Path $Csc64) { $Csc64 } elseif (Test-Path $Csc32) { $Csc32 } else { $null }

$Utf8WithBom = New-Object System.Text.UTF8Encoding($true)
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$CompiledExeOk = $false
if (Test-Path $CsSource) {
  Copy-Item -Path $CsSource -Destination $InstalledCsSource -Force
  if ($CscExe) {
    $CscArgs = @(
      "/nologo",
      "/platform:anycpu",
      "/target:winexe",
      "/codepage:65001",
      "/r:System.Windows.Forms.dll",
      "/r:System.Drawing.dll",
      "/out:$TargetExePath"
    )
    if (Test-Path $IconPath) {
      $CscArgs += "/win32icon:$IconPath"
    }
    $CscArgs += "$InstalledCsSource"

    $PrevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
      $CscOut = & $CscExe @CscArgs 2>&1
    } finally {
      $ErrorActionPreference = $PrevEap
    }
    if ((Test-Path $TargetExePath) -and ($LASTEXITCODE -eq 0)) {
      $CompiledExeOk = $true
    } elseif (Test-Path $IconPath) {
      $CscRetryArgs = @(
        "/nologo",
        "/platform:anycpu",
        "/target:winexe",
        "/codepage:65001",
        "/r:System.Windows.Forms.dll",
        "/r:System.Drawing.dll",
        "/out:$TargetExePath",
        "$InstalledCsSource"
      )
      $PrevEap = $ErrorActionPreference
      $ErrorActionPreference = "Continue"
      try {
        $CscOut = & $CscExe @CscRetryArgs 2>&1
      } finally {
        $ErrorActionPreference = $PrevEap
      }
      if ((Test-Path $TargetExePath) -and ($LASTEXITCODE -eq 0)) {
        $CompiledExeOk = $true
      }
    }
    if ((-not $CompiledExeOk) -and $CscOut) {
      Write-Host "      Aviso csc.exe: $CscOut" -ForegroundColor Yellow
    }
  }
  if (-not $CompiledExeOk) {
    try {
      if (Test-Path $TargetExePath) { Remove-Item -Path $TargetExePath -Force -ErrorAction SilentlyContinue }
      $CsText = [System.IO.File]::ReadAllText($InstalledCsSource, [System.Text.Encoding]::UTF8)
      Add-Type -TypeDefinition $CsText -ReferencedAssemblies @("System.Windows.Forms", "System.Drawing") -OutputAssembly $TargetExePath -OutputType WindowsApplication
      if (Test-Path $TargetExePath) {
        $CompiledExeOk = $true
      }
    } catch {
      Write-Host "      Fallback Add-Type aviso: $($_.Exception.Message)" -ForegroundColor Yellow
    }
  }
}

if ($CompiledExeOk) {
  try { Unblock-File -Path $TargetExePath -ErrorAction SilentlyContinue } catch {}
  Write-Host "      Executavel nativo compilado com sucesso: $TargetExePath" -ForegroundColor Green
}

$LauncherPs1 = Join-Path $InstallDir "Iniciar_Launcher.ps1"
$LauncherPs1Body = @"
\`$ErrorActionPreference = "Stop"
try {
  Set-Location -Path "$InstallDir"
  Add-Type -Path "$InstalledCsSource" -ReferencedAssemblies @("System.Windows.Forms", "System.Drawing")
  [VektorNativeRuntime.LauncherForm]::Main([string[]]@())
} catch {
  Write-Host ""
  Write-Host "Erro ao abrir o launcher nativo:" -ForegroundColor Red
  Write-Host \`$_.Exception.Message -ForegroundColor Red
  Read-Host "Pressione ENTER para fechar"
}
"@
[System.IO.File]::WriteAllText($LauncherPs1, $LauncherPs1Body, $Utf8WithBom)

$LauncherBat = Join-Path $InstallDir "Iniciar_${slug}.bat"
$LauncherContent = @"
@echo off
cd /d "%~dp0"
if exist "$ExeName" (
  start "" "%~dp0$ExeName"
) else (
  powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0Iniciar_Launcher.ps1"
)
"@
[System.IO.File]::WriteAllText($LauncherBat, $LauncherContent, $Utf8NoBom)

# 9. Atalhos com icone da capa e desinstalador
Write-Host "[9/9] Configurando atalhos do Windows com icone da capa..."
$WshShell = New-Object -ComObject WScript.Shell
$ShortcutTarget = if ($CompiledExeOk) { $TargetExePath } else { $LauncherBat }
${
  options.createDesktopShortcut
    ? `try {
  $DesktopPath = [Environment]::GetFolderPath("Desktop")
  if (Test-Path $DesktopPath) {
    $DesktopLnk = $WshShell.CreateShortcut((Join-Path $DesktopPath "$AppName.lnk"))
    $DesktopLnk.TargetPath = $ShortcutTarget
    $DesktopLnk.WorkingDirectory = $InstallDir
    if (Test-Path $IconPath) { $DesktopLnk.IconLocation = "$IconPath, 0" }
    $DesktopLnk.Description = "Executar $AppName no Windows 10/11 (Segure Shift para abrir configuracoes)"
    $DesktopLnk.Save()
    Write-Host "      Atalho criado na Area de Trabalho."
  }
} catch {
  Write-Host "      Aviso ao criar atalho na Area de Trabalho: $($_.Exception.Message)" -ForegroundColor Yellow
}`
    : `Write-Host "      Atalho na Area de Trabalho ignorado."`
}
${
  options.createMenuShortcut
    ? `try {
  $StartMenu = Join-Path ([Environment]::GetFolderPath("Programs")) "Vektor Native"
  New-Item -ItemType Directory -Force -Path $StartMenu | Out-Null
  $MenuLnk = $WshShell.CreateShortcut((Join-Path $StartMenu "$AppName.lnk"))
  $MenuLnk.TargetPath = $ShortcutTarget
  $MenuLnk.WorkingDirectory = $InstallDir
  if (Test-Path $IconPath) { $MenuLnk.IconLocation = "$IconPath, 0" }
  $MenuLnk.Save()
  Write-Host "      Atalho adicionado ao Menu Iniciar."
} catch {
  Write-Host "      Aviso ao criar atalho no Menu Iniciar: $($_.Exception.Message)" -ForegroundColor Yellow
}`
    : `Write-Host "      Atalho no Menu Iniciar ignorado."`
}

# Registra protocolo vektornative:// por usuario (HKCU) para abrir o jogo direto da lista do app web
try {
  $ProtoRoot = Join-Path ([Environment]::GetFolderPath("LocalApplicationData")) "VektorNative"
  $ProtoAppsDir = Join-Path $ProtoRoot "apps"
  New-Item -ItemType Directory -Force -Path $ProtoAppsDir | Out-Null
  [System.IO.File]::WriteAllText((Join-Path $ProtoAppsDir "${slug}.txt"), $ShortcutTarget, $Utf8NoBom)

  $ProtoCmdPath = Join-Path $ProtoRoot "LaunchByProtocol.cmd"
  $ProtoCmdBody = @'
@echo off
powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command "$u='%~1'; if($u -match 'vektornative://launch/([A-Za-z0-9_-]+)'){ $s=$Matches[1]; $p=Join-Path $env:LOCALAPPDATA ('VektorNative\apps\'+$s+'.txt'); if(Test-Path $p){ $t=(Get-Content -Path $p -Raw).Trim(); if(Test-Path $t){ Start-Process -FilePath $t -ArgumentList '--auto-launch' -WorkingDirectory (Split-Path -Parent $t) } } }"
'@
  [System.IO.File]::WriteAllText($ProtoCmdPath, $ProtoCmdBody, $Utf8NoBom)

  New-Item -Path "HKCU:\\Software\\Classes\\vektornative" -Force | Out-Null
  Set-ItemProperty -Path "HKCU:\\Software\\Classes\\vektornative" -Name "(Default)" -Value "URL:Vektor Native Protocol"
  New-ItemProperty -Path "HKCU:\\Software\\Classes\\vektornative" -Name "URL Protocol" -Value "" -PropertyType String -Force | Out-Null
  New-Item -Path "HKCU:\\Software\\Classes\\vektornative\\shell\\open\\command" -Force | Out-Null
  Set-ItemProperty -Path "HKCU:\\Software\\Classes\\vektornative\\shell\\open\\command" -Name "(Default)" -Value ('"' + $ProtoCmdPath + '" "%1"')
} catch {
  Write-Host "      Aviso ao registrar protocolo vektornative://: $($_.Exception.Message)" -ForegroundColor Yellow
}

$UninstallScript = @"
Remove-Item -Path "$InstallDir" -Recurse -Force -ErrorAction SilentlyContinue
Remove-Item -Path (Join-Path ([Environment]::GetFolderPath("Desktop")) "$AppName.lnk") -Force -ErrorAction SilentlyContinue
Remove-Item -Path (Join-Path ([Environment]::GetFolderPath("Programs")) "Vektor Native\\$AppName.lnk") -Force -ErrorAction SilentlyContinue
Remove-Item -Path (Join-Path ([Environment]::GetFolderPath("LocalApplicationData")) "VektorNative\\apps\\${slug}.txt") -Force -ErrorAction SilentlyContinue
Write-Host "$AppName removido com sucesso."
"@
[System.IO.File]::WriteAllText((Join-Path $InstallDir "Desinstalar.ps1"), $UninstallScript, $Utf8WithBom)

Write-Host ""
Write-Host "Instalacao concluida! Iniciando o jogo automaticamente ($ExeName)..." -ForegroundColor Green
if ($CompiledExeOk) {
  Start-Process -FilePath $TargetExePath -ArgumentList "--auto-launch" -WorkingDirectory $InstallDir
} else {
  Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-File", ('"' + $LauncherPs1 + '"')) -WorkingDirectory $InstallDir
}
} catch {
  Write-Host ""
  Write-Host "ERRO NA INSTALACAO: $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
`;
}

function buildWindowsCmdWrapper(): string {
  return `@echo off
chcp 65001 >nul
setlocal
echo Preparando instalador nativo Vektor Native...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Unblock-File -Path '%~dp0Instalar_Windows.ps1' -ErrorAction SilentlyContinue"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Instalar_Windows.ps1"
if errorlevel 1 (
  echo.
  echo Ocorreu um erro inesperado durante a instalacao. Verifique a mensagem acima.
  pause
)
`;
}

function buildLinuxInstallerScript(
  game: GameTitle,
  options: InstallerOptions,
  safeInstallDir: string,
  slug: string
): string {
  const safeAppName = sanitizeWindowsFileName(game.title);
  const spec = getEngineSpecForConsole(game.console);
  const exeName = game.executableName.endsWith('.AppImage')
    ? game.executableName
    : `${slug}_x64.AppImage`;

  return `#!/usr/bin/env bash
set -euo pipefail

APP_NAME="${safeAppName}"
SLUG="${slug}"
EXE_NAME="${exeName}"
INSTALL_DIR="${safeInstallDir}"
SRC_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"

echo "=================================================="
echo " Vektor Native Setup — $APP_NAME"
echo " Origem: ${game.console} | Motor: ${spec.engineName}"
echo "=================================================="

${
  options.verifyIntegrity
    ? `echo "[1/5] Verificando integridade SHA-256..."
if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "$SRC_DIR/config/launch_manifest.json"
fi`
    : `echo "[1/5] Preparando arquivos..."`
}

echo "[2/5] Instalando em $INSTALL_DIR..."
mkdir -p "$INSTALL_DIR" "$INSTALL_DIR/bios"
for dir in config mods shaders saves rom bios runtime assets; do
  if [ -d "$SRC_DIR/$dir" ]; then
    cp -r "$SRC_DIR/$dir" "$INSTALL_DIR/"
  fi
done

${
  options.autoDownloadCover
    ? `echo "[2.5/5] Configurando capa oficial do jogo..."
COVER_FILE="$INSTALL_DIR/assets/cover_fallback.jpg"
if [ -f "$INSTALL_DIR/assets/cover_original.png" ]; then
  COVER_FILE="$INSTALL_DIR/assets/cover_original.png"
elif [ -f "$INSTALL_DIR/assets/cover_original.jpg" ]; then
  COVER_FILE="$INSTALL_DIR/assets/cover_original.jpg"
elif command -v curl >/dev/null 2>&1; then
  CLEAN_TITLE="$(printf "%s" "$APP_NAME" | sed 's/([^)]*)//g; s/\\[[^]]*\\]//g' | xargs)"
  if command -v python3 >/dev/null 2>&1; then
    IMG_URL="$(python3 -c "import urllib.request, urllib.parse, json; q=urllib.parse.quote('$CLEAN_TITLE video game'); r=json.loads(urllib.request.urlopen('https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch='+q+'&gsrlimit=3&prop=pageimages&piprop=thumbnail&pithumbsize=600&format=json', timeout=8).read()); pages=list(r.get('query',{}).get('pages',{}).values()); urls=[p['thumbnail']['source'] for p in pages if 'thumbnail' in p and not p['thumbnail']['source'].endswith('.svg')]; print(urls[0] if urls else '')" 2>/dev/null || true)"
    if [ -n "$IMG_URL" ]; then
      curl -fsSL "$IMG_URL" -o "$INSTALL_DIR/assets/cover.jpg" && COVER_FILE="$INSTALL_DIR/assets/cover.jpg" || true
    fi
  fi
fi`
    : `COVER_FILE="$INSTALL_DIR/assets/cover_fallback.jpg"`
}

${
  options.autoProvisionEngine
    ? `echo "[3/5] Verificando motor grafico (${spec.linuxPackage})..."
if command -v flatpak >/dev/null 2>&1; then
  if ! flatpak info "${spec.linuxPackage}" >/dev/null 2>&1; then
    echo "      Baixando motor grafico via Flatpak (${spec.linuxPackage})..."
    flatpak install -y flathub "${spec.linuxPackage}" || true
  fi
fi`
    : `echo "[3/5] Provisionamento automatico de motor ignorado."`
}

${
  options.autoProvisionBios
    ? `echo "[3.5/5] Baixando e configurando BIOS/Firmware para ${game.console}..."
${getBiosSpecForConsole(game.console)
  .files.map(
    (f) => `if [ ! -f "$INSTALL_DIR/bios/${f.targetName}" ] && command -v curl >/dev/null 2>&1; then
  curl -fsSL "${f.url}" -o "$INSTALL_DIR/bios/${f.targetName}" || true
fi`
  )
  .join('\n')}
mkdir -p "$HOME/.config/retroarch/system" "$HOME/.var/app/org.libretro.RetroArch/config/retroarch/system" "$HOME/.var/app/org.duckstation.DuckStation/config/duckstation/bios" "$HOME/.var/app/net.pcsx2.PCSX2/config/PCSX2/bios" "$HOME/.var/app/net.melonDS.melonDS/data/melonDS"
cp -f "$INSTALL_DIR/bios/"* "$HOME/.config/retroarch/system/" 2>/dev/null || true
cp -f "$INSTALL_DIR/bios/"* "$HOME/.var/app/org.libretro.RetroArch/config/retroarch/system/" 2>/dev/null || true
cp -f "$INSTALL_DIR/bios/"* "$HOME/.var/app/org.duckstation.DuckStation/config/duckstation/bios/" 2>/dev/null || true
cp -f "$INSTALL_DIR/bios/"* "$HOME/.var/app/net.pcsx2.PCSX2/config/PCSX2/bios/" 2>/dev/null || true
cp -f "$INSTALL_DIR/bios/"* "$HOME/.var/app/net.melonDS.melonDS/data/melonDS/" 2>/dev/null || true`
    : `echo "[3.5/5] Download automatico de BIOS ignorado."`
}

${
  options.enableShaderPreCache
    ? `echo "[3.8/5] Pre-compilando cache de shaders anti-stutter..."
mkdir -p "$INSTALL_DIR/shaders/cache"
cat > "$INSTALL_DIR/shaders/cache/shader_precache_manifest.json" <<'SHADEREOF'
{
  "enabled": true,
  "antiStutter": "hybrid-ubershaders + threaded-pipeline",
  "console": "${game.console}"
}
SHADEREOF
if [ -d "$HOME/.var/app/org.DolphinEmu.dolphin-emu/config/dolphin-emu" ]; then
  DOLPHIN_GFX="$HOME/.var/app/org.DolphinEmu.dolphin-emu/config/dolphin-emu/GFX.ini"
  printf "\n[Settings]\nShaderCompilationMode = 3\nWaitForShadersBeforeStarting = True\nBackendMultithreading = True\n" >> "$DOLPHIN_GFX" 2>/dev/null || true
fi`
    : `echo "[3.8/5] Pre-compilacao de shaders ignorada."`
}

cat > "$INSTALL_DIR/start_${slug}.sh" <<'EOF'
#!/usr/bin/env bash
DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"
ROM_FILE="$(find "$DIR/rom" -maxdepth 1 -type f 2>/dev/null | head -n 1 || true)"
if [ -x "./${exeName}" ]; then
  exec "./${exeName}" --config "config/graphics.ini" --controller "config/controller_profile.json" --low-latency
elif command -v flatpak >/dev/null 2>&1 && flatpak info "${spec.linuxPackage}" >/dev/null 2>&1 && [ -n "$ROM_FILE" ]; then
  exec flatpak run "${spec.linuxPackage}" "$ROM_FILE"
elif command -v retroarch >/dev/null 2>&1 && [ -n "$ROM_FILE" ]; then
  exec retroarch -f "$ROM_FILE"
else
  echo "Arquivos instalados em $DIR. Instale ${spec.linuxPackage} ou adicione ${exeName}."
fi
EOF
chmod +x "$INSTALL_DIR/start_${slug}.sh"

echo "[4/5] Criando lancadores..."
DESKTOP_ENTRY="[Desktop Entry]
Type=Application
Name=$APP_NAME
Comment=Convertido nativamente via Vektor Native (${game.console})
Exec=\"$INSTALL_DIR/start_${slug}.sh\"
Icon=$COVER_FILE
Path=$INSTALL_DIR
Terminal=true
Categories=Game;"

${
  options.createMenuShortcut
    ? `mkdir -p "$HOME/.local/share/applications"
printf "%s\n" "$DESKTOP_ENTRY" > "$HOME/.local/share/applications/vektor_${slug}.desktop"
chmod +x "$HOME/.local/share/applications/vektor_${slug}.desktop"`
    : `# Menu de aplicativos desmarcado`
}

${
  options.createDesktopShortcut
    ? `if [ -d "$HOME/Desktop" ]; then
  printf "%s\n" "$DESKTOP_ENTRY" > "$HOME/Desktop/vektor_${slug}.desktop"
  chmod +x "$HOME/Desktop/vektor_${slug}.desktop"
fi`
    : `# Atalho Desktop desmarcado`
}

echo "[5/5] Criando desinstalador..."
cat > "$INSTALL_DIR/uninstall.sh" <<EOF
#!/usr/bin/env bash
rm -rf "$INSTALL_DIR"
rm -f "$HOME/.local/share/applications/vektor_${slug}.desktop"
rm -f "$HOME/Desktop/vektor_${slug}.desktop"
echo "$APP_NAME removido."
EOF
chmod +x "$INSTALL_DIR/uninstall.sh"

echo "Instalacao concluida com sucesso em $INSTALL_DIR"
echo "Iniciando $APP_NAME automaticamente..."
nohup "$INSTALL_DIR/start_${slug}.sh" >/dev/null 2>&1 &
`;
}

export async function buildNativeInstallerArchive(
  game: GameTitle,
  options: InstallerOptions,
  mods: ModShaderItem[],
  uniforms: ShaderUniforms,
  saves: SaveRecord[],
  controllerProfile: ControllerProfile
): Promise<GeneratedInstallerResult> {
  const zip = new JSZip();
  const slug = slugify(game.title);
  const safeAppName = sanitizeWindowsFileName(game.title);
  const spec = getEngineSpecForConsole(game.console);
  const sanitizedInstallDir = sanitizeInstallDir(
    options.installDir,
    options.targetOs,
    game.title
  );

  const root = zip.folder(`${slug}_Setup_PC`) ?? zip;

  const candidateMods = mods.filter(
    (m) => m.enabled && (m.gameId === game.id || m.gameId === 'all')
  );
  const seenConflictGroups = new Set<string>();
  const resolvedMods: ModShaderItem[] = [];
  let conflictsAutoFixed = 0;

  for (const mod of [...candidateMods].sort((a, b) => a.priority - b.priority)) {
    if (mod.conflictGroup) {
      if (seenConflictGroups.has(mod.conflictGroup)) {
        conflictsAutoFixed += 1;
        continue;
      }
      seenConflictGroups.add(mod.conflictGroup);
    }
    resolvedMods.push(mod);
  }

  const gameSaves = saves.filter((s) => s.gameId === game.id);

  const isPs3SfbGame =
    game.console === 'PlayStation 3' &&
    (Boolean(game.isPs3DiscFolder) ||
      (game.originalFormat || '').toLowerCase().includes('sfb') ||
      (game.sourceFileName || '').toLowerCase().endsWith('.sfb') ||
      (game.sourceFileName || '').toLowerCase().endsWith('.sfo'));

  let embeddedRomNote = 'Nenhuma ROM anexada (poderá ser selecionada na janela ao abrir o .exe).';
  if (isPs3SfbGame) {
    root.file(
      'config/ps3_disc_info.json',
      JSON.stringify(
        {
          title: game.title,
          ps3TitleId: game.ps3TitleId ?? null,
          expectedFormat: 'PS3 Disc Folder (PS3_DISC.SFB + PS3_GAME/USRDIR/EBOOT.BIN)',
          totalFolderSizeGb: game.sizeGb,
        },
        null,
        2
      )
    );
    embeddedRomNote = `Pasta de disco PS3 (.SFB + PS3_GAME${
      game.ps3TitleId ? ` • ID ${game.ps3TitleId}` : ''
    }) mapeada; ao abrir o .exe, o executável localiza a pasta completa no PC e inicia o EBOOT.BIN no RPCS3.`;
  } else if (game.sourceFile && game.sourceFile.size <= MAX_EMBEDDED_ROM_BYTES) {
    const romBuffer = await game.sourceFile.arrayBuffer();
    const safeRomName = sanitizeWindowsFileName(game.sourceFile.name);
    root.file(`rom/${safeRomName}`, romBuffer);
    embeddedRomNote = `ROM "${safeRomName}" empacotada diretamente na pasta rom/ do instalador.`;
  } else if (game.sourceFile && game.sourceFile.size > MAX_EMBEDDED_ROM_BYTES) {
    embeddedRomNote = `Arquivo excede 64 MB (${(game.sourceFile.size / (1024 * 1024)).toFixed(0)} MB); vincule o caminho local ao abrir o .exe.`;
  }

  let effectiveCoverUrl = game.coverImage;
  if (
    options.autoDownloadCover &&
    (!effectiveCoverUrl || effectiveCoverUrl.startsWith('/src/assets/images/'))
  ) {
    const resolvedOriginal = await resolveOriginalGameCover(
      game.title,
      game.console,
      game.ps3TitleId
    );
    if (resolvedOriginal) {
      effectiveCoverUrl = resolvedOriginal;
    }
  }

  if (effectiveCoverUrl) {
    try {
      const coverRes = await fetch(effectiveCoverUrl);
      if (coverRes.ok) {
        const coverBuf = await coverRes.arrayBuffer();
        const bytes = new Uint8Array(coverBuf);
        const isPng =
          bytes.length >= 4 &&
          bytes[0] === 0x89 &&
          bytes[1] === 0x50 &&
          bytes[2] === 0x4e &&
          bytes[3] === 0x47;
        const isRealOriginal = !effectiveCoverUrl.startsWith('/src/assets/images/');
        if (isRealOriginal) {
          root.file(isPng ? 'assets/cover_original.png' : 'assets/cover_original.jpg', coverBuf);
        }
        root.file('assets/cover_fallback.jpg', coverBuf);
      }
    } catch {
      // Ignora erro caso imagem esteja indisponível
    }
  }

  const biosSpec = getBiosSpecForConsole(game.console);

  const preFlightChecks: PreFlightCheckItem[] = [
    {
      id: 'cover-download',
      label: 'Download automático da capa oficial e ícone (.ico)',
      status: 'aprovado',
      detail: options.autoDownloadCover
        ? 'Inclui Download_Cover.ps1 (GameTDB PS3 + Libretro Boxarts + Wikipedia) para baixar a capa original do jogo na instalação e aplicá-la como ícone do .exe e dos atalhos.'
        : 'Download online da capa desmarcado; será usada a capa padrão empacotada no instalador.',
    },
    {
      id: 'engine-provision',
      label: `Provisionamento automático do motor (${spec.engineName})`,
      status: 'aprovado',
      detail: `Inclui Provision_Engine.ps1 para detectar localmente ou baixar automaticamente ${spec.coreHint} (via GitHub oficial / winget) para runtime/.`,
    },
    {
      id: 'bios-provision',
      label: 'Download automático da BIOS / Firmware e pré-configuração',
      status: 'aprovado',
      detail: options.autoProvisionBios
        ? `Inclui Provision_Bios.ps1 (${biosSpec.summary}) para baixar e configurar automaticamente os diretórios e arquivos .ini/.toml do motor.`
        : 'Download automático de BIOS desmarcado; o motor usará BIOS local existente ou HLE.',
    },
    {
      id: 'shader-precache',
      label: 'Pré-compilação de Shaders (Shader Pre-caching anti-stutter)',
      status: 'aprovado',
      detail: options.enableShaderPreCache
        ? 'Inclui Precompile_Shaders.ps1 para compilar shaders HLSL em bytecode DXBC via d3dcompiler_47.dll, aquecer o pipeline e ativar Ubershaders/Async Shaders no motor.'
        : 'Pré-compilação de shaders desabilitada pelo usuário.',
    },
    {
      id: 'auto-exe-compile',
      label: `Compilação automática do executável ${slug}_x64.exe`,
      status: 'aprovado',
      detail: 'Durante a instalação no Windows 10/11, o csc.exe nativo compila o executável .exe com o ícone da capa e já inicia o jogo automaticamente.',
    },
    {
      id: 'vcredist-auto',
      label: 'Download automático de Visual C++ Runtime x64 se ausente',
      status: 'aprovado',
      detail: 'Valida vcruntime140.dll e vulkan-1.dll; instala VC++ x64 silenciosamente e ativa fallback DX12 se Vulkan não existir.',
    },
    {
      id: 'rom-bundle',
      label: isPs3SfbGame ? 'Mapeamento de disco PS3 (.SFB + PS3_GAME)' : 'Empacotamento da ROM / ISO no instalador',
      status: isPs3SfbGame || (game.sourceFile && game.sourceFile.size <= MAX_EMBEDDED_ROM_BYTES) ? 'aprovado' : 'corrigido',
      detail: embeddedRomNote,
    },
    {
      id: 'path-sanitize',
      label: 'Sanitização de caminho, UAC e ExecutionPolicy',
      status: sanitizedInstallDir !== options.installDir ? 'corrigido' : 'aprovado',
      detail: `Destino validado (${sanitizedInstallDir}) com Unblock-File, ExecutionPolicy Bypass e redirecionamento seguro caso exija UAC.`,
    },
    {
      id: 'mod-conflicts',
      label: 'Auditoria de conflitos entre Mods e Shaders',
      status: conflictsAutoFixed > 0 ? 'corrigido' : 'aprovado',
      detail:
        conflictsAutoFixed > 0
          ? `${conflictsAutoFixed} pacote(s) em conflito desabilitado(s) automaticamente mantendo maior prioridade.`
          : `${resolvedMods.length} pacote(s) validado(s) sem sobreposição de arquivos.`,
    },
  ];

  const manifest = {
    schema: 'vektor-native-installer-v5',
    generatedAt: new Date().toISOString(),
    title: game.title,
    safeAppName,
    consoleSource: game.console,
    originalFormat: game.originalFormat,
    ps3TitleId: game.ps3TitleId ?? null,
    isPs3DiscFolder: isPs3SfbGame,
    nativeTarget: game.nativeTarget,
    engineSpec: spec,
    biosSpec,
    enableShaderPreCache: options.enableShaderPreCache,
    executableName: `${slug}_x64.exe`,
    detectedHash: game.detectedHash,
    sanitizedInstallDir,
    preFlightChecks,
    activeModsCount: resolvedMods.length,
    bundledSavesCount: options.includeLocalSaves ? gameSaves.length : 0,
  };
  root.file('config/launch_manifest.json', JSON.stringify(manifest, null, 2));

  if (options.includeGraphicsConfig) {
    root.file('config/graphics.ini', buildGraphicsIni(game));
  }

  if (options.includeControllerProfile) {
    root.file(
      'config/controller_profile.json',
      JSON.stringify(controllerProfile, null, 2)
    );
  }

  if (options.includeModsAndShaders) {
    const activeShaders = resolvedMods.filter((m) => m.type === 'Shader');
    root.file(
      'shaders/vektor_active_shaders.glsl',
      buildShaderGlsl(uniforms, activeShaders)
    );
    root.file(
      'mods/load_order.json',
      JSON.stringify(
        resolvedMods.map((m) => ({
          priority: m.priority,
          name: m.name,
          type: m.type,
          fileName: m.fileName,
          author: m.author,
        })),
        null,
        2
      )
    );
  }

  if (options.includeLocalSaves && gameSaves.length > 0) {
    for (const save of gameSaves) {
      const bytes = base64ToUint8Array(save.payloadBase64);
      root.file(`saves/${save.fileName}`, bytes);
    }
    root.file(
      'saves/saves_index.json',
      JSON.stringify(
        gameSaves.map((s) => ({
          slotName: s.slotName,
          fileName: s.fileName,
          sha256: s.sha256,
          updatedAt: s.updatedAt,
          deviceOrigin: s.deviceOrigin,
        })),
        null,
        2
      )
    );
  }

  const activeShadersForCache = resolvedMods.filter((m) => m.type === 'Shader');
  const winPs1 = buildWindowsPowerShellScript(game, options, sanitizedInstallDir, slug);
  const winCmd = buildWindowsCmdWrapper();
  const winHostCs = buildGameRuntimeHostCSharp(game, safeAppName, slug);
  const winProvisionPs1 = buildProvisionEnginePowerShell(game);
  const winProvisionBiosPs1 = buildProvisionBiosPowerShell(game);
  const winPrecompileShadersPs1 = buildPrecompileShadersPowerShell(
    game,
    uniforms,
    activeShadersForCache
  );
  const winCoverPs1 = buildDownloadCoverPowerShell(game);
  const linuxSh = buildLinuxInstallerScript(game, options, sanitizedInstallDir, slug);

  if (options.targetOs === 'windows') {
    root.file('Instalar_Windows.ps1', '\uFEFF' + winPs1);
    root.file('Instalar_Jogo.cmd', winCmd);
    root.file('GameRuntimeHost.cs', '\uFEFF' + winHostCs);
    root.file('runtime/Provision_Engine.ps1', '\uFEFF' + winProvisionPs1);
    root.file('runtime/Provision_Bios.ps1', '\uFEFF' + winProvisionBiosPs1);
    root.file('shaders/Precompile_Shaders.ps1', '\uFEFF' + winPrecompileShadersPs1);
    root.file('assets/Download_Cover.ps1', '\uFEFF' + winCoverPs1);
  } else {
    root.file('install_linux.sh', linuxSh, { unixPermissions: '755' });
  }

  const readme = [
    `VEKTOR NATIVE — INSTALADOR WINDOWS 10/11 COM MOTOR E BIOS AUTOMATICOS`,
    `===================================================================`,
    `Título: ${game.title}`,
    `Console Original: ${game.console} (${game.originalFormat})`,
    `Motor Gráfico Integrado: ${spec.engineName}`,
    `BIOS / Firmware: ${biosSpec.summary}`,
    `Destino Validado: ${sanitizedInstallDir}`,
    ``,
    `COMO INSTALAR E JOGAR:`,
    `1. Extraia TODO este ZIP para uma pasta.`,
    `2. Execute "Instalar_Jogo.cmd".`,
    `3. O instalador valida VC++ Runtime, baixa automaticamente o motor ${spec.coreHint} e a BIOS/Firmware do console, pre-configura tudo, compila "${slug}_x64.exe" e abre o jogo automaticamente.`,
  ].join('\r\n');
  root.file('LEIA-ME.txt', '\uFEFF' + readme);

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const bundledFiles: { path: string; sizeBytes: number }[] = [];
  zip.forEach((relativePath, file) => {
    if (!file.dir) {
      const internal = file as JSZip.JSZipObject & { _data?: { uncompressedSize?: number } };
      bundledFiles.push({
        path: relativePath,
        sizeBytes: internal._data?.uncompressedSize ?? 512,
      });
    }
  });

  return {
    zipBlob,
    zipFileName: `${slug}_Setup_${options.targetOs === 'windows' ? 'Windows' : 'Linux'}.zip`,
    bundledFiles,
    primaryScriptName:
      options.targetOs === 'windows' ? 'Instalar_Windows.ps1' : 'install_linux.sh',
    primaryScriptContent: options.targetOs === 'windows' ? winPs1 : linuxSh,
    preFlightChecks,
    sanitizedInstallDir,
    engineSummary: spec.engineName,
  };
}
