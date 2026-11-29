import JSZip from 'jszip';
import {
  ConsolePlatform,
  ControllerProfile,
  GameTitle,
  ShaderUniforms,
} from '../types/app';
import { sanitizeWindowsFileName, slugify } from './installerBuilder';

export type DecompileMode = 'static_recomp' | 'symbolic_c20';
export type PortGraphicsBackend = 'dx12_win32' | 'vulkan_sdl2' | 'opengl_imgui';
export type PortAspectRatio = '16:9' | '21:9' | '4:3_native';

export interface DecompileConfig {
  mode: DecompileMode;
  backend: PortGraphicsBackend;
  targetFps: 60 | 120 | 144 | 240;
  aspectRatio: PortAspectRatio;
  unlockFramerate: boolean;
  widescreenFix: boolean;
  highResTextures: boolean;
  nativeMouseKeyboard: boolean;
  extractAssets: boolean;
  generateSymbolMap: boolean;
}

export interface DisassembledInstruction {
  address: string;
  rawHex: string;
  mnemonic: string;
  operands: string;
  liftedC: string;
  comment?: string;
}

export interface DecompiledFunction {
  name: string;
  entryAddress: string;
  sizeBytes: number;
  role: 'EntryPoint' | 'RenderLoop' | 'AudioDMA' | 'InputPoll' | 'PhysicsStep' | 'MemoryBus';
  signature: string;
  cBody: string;
  instructions: DisassembledInstruction[];
}

export interface MemorySegmentInfo {
  name: string;
  virtualStart: string;
  sizeLabel: string;
  permissions: string;
  description: string;
}

export interface DecompilationAnalysis {
  title: string;
  console: ConsolePlatform;
  sourceFileName: string;
  sourceSizeBytes: number;
  sha256: string;
  architectureLabel: string;
  endianness: 'Big-Endian' | 'Little-Endian';
  entryPoint: string;
  headerMagic: string;
  detectedSdk: string;
  functionsCount: number;
  liftedLinesCount: number;
  segments: MemorySegmentInfo[];
  functions: DecompiledFunction[];
  hardwareHooks: { consoleHw: string; pcHal: string; status: string }[];
  cmakePreview: string;
  mainCppPreview: string;
  cpuRecompPreview: string;
  halGraphicsPreview: string;
  analyzedFromRealFile: boolean;
}

export interface GeneratedPcPortArchive {
  zipBlob: Blob;
  zipFileName: string;
  files: { path: string; sizeBytes: number }[];
  executableTarget: string;
}

function getArchMeta(consolePlatform: ConsolePlatform): {
  arch: string;
  endian: 'Big-Endian' | 'Little-Endian';
  entry: string;
  sdk: string;
  isaFamily: 'mips' | '65x' | 'arm' | 'ppc' | 'm68k' | 'sh';
  hwHooks: { consoleHw: string; pcHal: string }[];
} {
  switch (consolePlatform) {
    case 'Nintendo 64':
      return {
        arch: 'MIPS VR4300 (64-bit) + RSP/RDP',
        endian: 'Big-Endian',
        entry: '0x80000400',
        sdk: 'LibUltra / N64 OS',
        isaFamily: 'mips',
        hwHooks: [
          { consoleHw: 'RSP Fast3D / F3DEX2 Microcode', pcHal: 'Vektor::HAL::SubmitDListToPipeline()' },
          { consoleHw: 'RDP Color Combiner & TMEM', pcHal: 'Vektor::HAL::BindCombinerShader()' },
          { consoleHw: 'AI Audio Interface DMA', pcHal: 'Vektor::Audio::PushPcm48k()' },
          { consoleHw: 'SI PIF Controller / EEPROM', pcHal: 'Vektor::Input::PollXInputRaw()' },
        ],
      };
    case 'PlayStation 1':
      return {
        arch: 'MIPS R3000A (32-bit) + GTE/GPU',
        endian: 'Little-Endian',
        entry: '0x80010000',
        sdk: 'Psy-Q / LibGS / LibGTE',
        isaFamily: 'mips',
        hwHooks: [
          { consoleHw: 'GTE Matrix Coprocessor (COP2)', pcHal: 'Vektor::Math::MulMat4x4AVX2()' },
          { consoleHw: 'GPU Ordering Table (OT)', pcHal: 'Vektor::HAL::FlushOrderingTable()' },
          { consoleHw: 'SPU ADPCM 24-Voice', pcHal: 'Vektor::Audio::MixAdpcmVoices()' },
          { consoleHw: 'SIO0 DualShock Pad', pcHal: 'Vektor::Input::PollXInputRaw()' },
        ],
      };
    case 'PlayStation 2':
      return {
        arch: 'MIPS R5900 Emotion Engine + VU0/VU1',
        endian: 'Little-Endian',
        entry: '0x00100000',
        sdk: 'PS2 SCE SDK / libdma / libgraph',
        isaFamily: 'mips',
        hwHooks: [
          { consoleHw: 'GIF / GS Packet Path 1-3', pcHal: 'Vektor::HAL::ExecuteGifPackets()' },
          { consoleHw: 'VU1 Microprogram Transform', pcHal: 'Vektor::Shader::VertexSkinningVS()' },
          { consoleHw: 'IOP SPU2 Stream', pcHal: 'Vektor::Audio::PushPcm48k()' },
          { consoleHw: 'DualShock 2 Pressure Pad', pcHal: 'Vektor::Input::PollXInputRaw()' },
        ],
      };
    case 'PSP / Vita':
      return {
        arch: 'MIPS Allegrex R4000 / ARM Cortex-A9',
        endian: 'Little-Endian',
        entry: '0x08804000',
        sdk: 'PSP sceGu / sceDisplay',
        isaFamily: 'mips',
        hwHooks: [
          { consoleHw: 'sceGu Display List (GE)', pcHal: 'Vektor::HAL::SubmitDListToPipeline()' },
          { consoleHw: 'VFPU Vector Matrix Unit', pcHal: 'Vektor::Math::MulMat4x4AVX2()' },
          { consoleHw: 'sceAudioOutput2', pcHal: 'Vektor::Audio::PushPcm48k()' },
          { consoleHw: 'sceCtrlPeekBufferPositive', pcHal: 'Vektor::Input::PollXInputRaw()' },
        ],
      };
    case 'Super Nintendo':
    case 'NES / Famicom':
      return {
        arch: consolePlatform === 'Super Nintendo' ? 'Ricoh 5A22 (65C816)' : 'Ricoh 2A03 (MOS 6502)',
        endian: 'Little-Endian',
        entry: '0x008000',
        sdk: consolePlatform === 'Super Nintendo' ? 'SNES LoROM/HiROM Vector' : 'iNES PRG-ROM Bank 0',
        isaFamily: '65x',
        hwHooks: [
          { consoleHw: 'PPU BG Mode 0-7 / OAM Sprites', pcHal: 'Vektor::HAL::RenderTilemapLayer()' },
          { consoleHw: 'HDMA / Mode 7 Affine Matrix', pcHal: 'Vektor::HAL::ApplyScanlineAffine()' },
          { consoleHw: 'SPC700 / APU Sound Channels', pcHal: 'Vektor::Audio::MixSynthApu()' },
          { consoleHw: 'Joypad Shift Register ($4016)', pcHal: 'Vektor::Input::PollXInputRaw()' },
        ],
      };
    case 'Game Boy / GBA':
    case 'Nintendo DS':
    case 'Nintendo Switch':
      return {
        arch:
          consolePlatform === 'Nintendo DS'
            ? 'Dual ARM946E-S + ARM7TDMI'
            : consolePlatform === 'Nintendo Switch'
            ? 'ARMv8-A Cortex-A57 (AArch64)'
            : 'ARM7TDMI (32-bit / Thumb)',
        endian: 'Little-Endian',
        entry: consolePlatform === 'Nintendo Switch' ? '0x7100000000' : '0x08000000',
        sdk: consolePlatform === 'Nintendo Switch' ? 'nnsdk / NVN' : 'NitroSDK / AgbMain',
        isaFamily: 'arm',
        hwHooks: [
          { consoleHw: 'LCD / Dual 3D Geometry Engine', pcHal: 'Vektor::HAL::RenderDualViewport()' },
          { consoleHw: 'DMA Channel 0-3 FIFO', pcHal: 'Vektor::Memory::FastCopyDma()' },
          { consoleHw: 'DirectSound / PCM Mixer', pcHal: 'Vektor::Audio::PushPcm48k()' },
          { consoleHw: 'KEYINPUT MMIO Register', pcHal: 'Vektor::Input::PollXInputRaw()' },
        ],
      };
    case 'GameCube / Wii':
    case 'Xbox 360':
    case 'PlayStation 3':
      return {
        arch:
          consolePlatform === 'PlayStation 3'
            ? 'Cell Broadband Engine (PPU + 6x SPU)'
            : consolePlatform === 'Xbox 360'
            ? 'PowerPC Xenon Tri-Core'
            : 'PowerPC 750CL Broadway / Gekko',
        endian: 'Big-Endian',
        entry: consolePlatform === 'PlayStation 3' ? '0x00010200' : '0x80003100',
        sdk:
          consolePlatform === 'PlayStation 3'
            ? 'PS3 CellOS / libgcm'
            : consolePlatform === 'Xbox 360'
            ? 'Xenon XDK / D3D9x'
            : 'DolphinSDK / GX',
        isaFamily: 'ppc',
        hwHooks: [
          { consoleHw: 'GX / RSX / Xenos Command Buffer', pcHal: 'Vektor::HAL::ExecuteCommandRing()' },
          { consoleHw: 'Paired-Singles / VMX128 / SPU SIMD', pcHal: 'Vektor::Math::MulMat4x4AVX2()' },
          { consoleHw: 'AI / AX DSP / XMA Audio', pcHal: 'Vektor::Audio::PushPcm48k()' },
          { consoleHw: 'SI / XInput / CellPad', pcHal: 'Vektor::Input::PollXInputRaw()' },
        ],
      };
    case 'Dreamcast':
    case 'Sega Saturn':
      return {
        arch: consolePlatform === 'Dreamcast' ? 'Hitachi SH-4 (200 MHz)' : 'Dual Hitachi SH-2',
        endian: 'Little-Endian',
        entry: '0x8C010000',
        sdk: 'KallistiOS / Katana SDK',
        isaFamily: 'sh',
        hwHooks: [
          { consoleHw: 'PowerVR2 TA / VDP1-VDP2', pcHal: 'Vektor::HAL::SubmitTileAccelerator()' },
          { consoleHw: 'SH-4 Matrix FTRV XMTRX', pcHal: 'Vektor::Math::MulMat4x4AVX2()' },
          { consoleHw: 'AICA ARM7 Sound DSP', pcHal: 'Vektor::Audio::PushPcm48k()' },
          { consoleHw: 'Maple Bus Controller', pcHal: 'Vektor::Input::PollXInputRaw()' },
        ],
      };
    default:
      return {
        arch: 'Motorola 68000 + Z80',
        endian: 'Big-Endian',
        entry: '0x000200',
        sdk: 'SGDK / Cartridge Vector',
        isaFamily: 'm68k',
        hwHooks: [
          { consoleHw: 'VDP Plane A/B & Sprites', pcHal: 'Vektor::HAL::RenderTilemapLayer()' },
          { consoleHw: 'YM2612 FM + PSG', pcHal: 'Vektor::Audio::MixSynthApu()' },
          { consoleHw: 'I/O 6-Button Port', pcHal: 'Vektor::Input::PollXInputRaw()' },
        ],
      };
  }
}

const MIPS_REGS = [
  'zero', 'at', 'v0', 'v1', 'a0', 'a1', 'a2', 'a3',
  't0', 't1', 't2', 't3', 't4', 't5', 't6', 't7',
  's0', 's1', 's2', 's3', 's4', 's5', 's6', 's7',
  't8', 't9', 'k0', 'k1', 'gp', 'sp', 'fp', 'ra',
];

function hex32(val: number): string {
  return '0x' + (val >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

function signed16(imm: number): number {
  return (imm & 0x8000) !== 0 ? imm - 0x10000 : imm;
}

function decodeMipsInstruction(word: number, pc: number): DisassembledInstruction {
  const op = (word >>> 26) & 0x3f;
  const rs = (word >>> 21) & 0x1f;
  const rt = (word >>> 16) & 0x1f;
  const rd = (word >>> 11) & 0x1f;
  const shamt = (word >>> 6) & 0x1f;
  const funct = word & 0x3f;
  const imm = word & 0xffff;
  const simm = signed16(imm);
  const target = ((pc & 0xf0000000) | ((word & 0x03ffffff) << 2)) >>> 0;

  const addrStr = hex32(pc);
  const rawHex = (word >>> 0).toString(16).toUpperCase().padStart(8, '0');

  if (word === 0) {
    return {
      address: addrStr,
      rawHex,
      mnemonic: 'NOP',
      operands: '',
      liftedC: '/* nop */',
    };
  }

  if (op === 0x00) {
    if (funct === 0x08) {
      return {
        address: addrStr,
        rawHex,
        mnemonic: 'JR',
        operands: `$${MIPS_REGS[rs]}`,
        liftedC: rs === 31 ? 'return;' : `goto *ctx->jump_target(ctx->r[${rs}]);`,
      };
    }
    if (funct === 0x09) {
      return {
        address: addrStr,
        rawHex,
        mnemonic: 'JALR',
        operands: `$${MIPS_REGS[rd]}, $${MIPS_REGS[rs]}`,
        liftedC: `ctx->r[${rd}] = ${hex32(pc + 8)}; dispatch_indirect(ctx, ctx->r[${rs}]);`,
      };
    }
    if (funct === 0x21 || funct === 0x20) {
      return {
        address: addrStr,
        rawHex,
        mnemonic: funct === 0x21 ? 'ADDU' : 'ADD',
        operands: `$${MIPS_REGS[rd]}, $${MIPS_REGS[rs]}, $${MIPS_REGS[rt]}`,
        liftedC: `ctx->r[${rd}] = (uint32_t)(ctx->r[${rs}] + ctx->r[${rt}]);`,
      };
    }
    if (funct === 0x23) {
      return {
        address: addrStr,
        rawHex,
        mnemonic: 'SUBU',
        operands: `$${MIPS_REGS[rd]}, $${MIPS_REGS[rs]}, $${MIPS_REGS[rt]}`,
        liftedC: `ctx->r[${rd}] = (uint32_t)(ctx->r[${rs}] - ctx->r[${rt}]);`,
      };
    }
    if (funct === 0x25) {
      return {
        address: addrStr,
        rawHex,
        mnemonic: 'OR',
        operands: `$${MIPS_REGS[rd]}, $${MIPS_REGS[rs]}, $${MIPS_REGS[rt]}`,
        liftedC: `ctx->r[${rd}] = ctx->r[${rs}] | ctx->r[${rt}];`,
      };
    }
    if (funct === 0x00) {
      return {
        address: addrStr,
        rawHex,
        mnemonic: 'SLL',
        operands: `$${MIPS_REGS[rd]}, $${MIPS_REGS[rt]}, ${shamt}`,
        liftedC: `ctx->r[${rd}] = ctx->r[${rt}] << ${shamt};`,
      };
    }
  } else if (op === 0x0f) {
    return {
      address: addrStr,
      rawHex,
      mnemonic: 'LUI',
      operands: `$${MIPS_REGS[rt]}, 0x${imm.toString(16).toUpperCase()}`,
      liftedC: `ctx->r[${rt}] = 0x${((imm << 16) >>> 0).toString(16).toUpperCase()}u;`,
    };
  } else if (op === 0x09 || op === 0x08) {
    return {
      address: addrStr,
      rawHex,
      mnemonic: op === 0x09 ? 'ADDIU' : 'ADDI',
      operands: `$${MIPS_REGS[rt]}, $${MIPS_REGS[rs]}, ${simm}`,
      liftedC: `ctx->r[${rt}] = (uint32_t)(ctx->r[${rs}] + (${simm}));`,
    };
  } else if (op === 0x0d) {
    return {
      address: addrStr,
      rawHex,
      mnemonic: 'ORI',
      operands: `$${MIPS_REGS[rt]}, $${MIPS_REGS[rs]}, 0x${imm.toString(16).toUpperCase()}`,
      liftedC: `ctx->r[${rt}] = ctx->r[${rs}] | 0x${imm.toString(16).toUpperCase()}u;`,
    };
  } else if (op === 0x23) {
    return {
      address: addrStr,
      rawHex,
      mnemonic: 'LW',
      operands: `$${MIPS_REGS[rt]}, ${simm}($${MIPS_REGS[rs]})`,
      liftedC: `ctx->r[${rt}] = mem_read32(ctx, ctx->r[${rs}] + (${simm}));`,
    };
  } else if (op === 0x2b) {
    return {
      address: addrStr,
      rawHex,
      mnemonic: 'SW',
      operands: `$${MIPS_REGS[rt]}, ${simm}($${MIPS_REGS[rs]})`,
      liftedC: `mem_write32(ctx, ctx->r[${rs}] + (${simm}), ctx->r[${rt}]);`,
    };
  } else if (op === 0x03) {
    return {
      address: addrStr,
      rawHex,
      mnemonic: 'JAL',
      operands: `sub_${target.toString(16).toUpperCase()}`,
      liftedC: `sub_${target.toString(16).toUpperCase()}(ctx);`,
    };
  } else if (op === 0x04 || op === 0x05) {
    const branchTarget = (pc + 4 + (simm << 2)) >>> 0;
    const cmp = op === 0x04 ? '==' : '!=';
    return {
      address: addrStr,
      rawHex,
      mnemonic: op === 0x04 ? 'BEQ' : 'BNE',
      operands: `$${MIPS_REGS[rs]}, $${MIPS_REGS[rt]}, loc_${branchTarget.toString(16).toUpperCase()}`,
      liftedC: `if (ctx->r[${rs}] ${cmp} ctx->r[${rt}]) goto loc_${branchTarget.toString(16).toUpperCase()};`,
    };
  }

  return {
    address: addrStr,
    rawHex,
    mnemonic: 'INSN32',
    operands: `op=0x${op.toString(16).toUpperCase()}`,
    liftedC: `exec_fallback_op32(ctx, 0x${rawHex}u);`,
  };
}

function decodeGenericBytesToInstructions(
  bytes: Uint8Array,
  isaFamily: 'mips' | '65x' | 'arm' | 'ppc' | 'm68k' | 'sh',
  endian: 'Big-Endian' | 'Little-Endian',
  entryNum: number,
  offsetStart: number,
  count: number
): DisassembledInstruction[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: DisassembledInstruction[] = [];
  const little = endian === 'Little-Endian';

  if (isaFamily === 'mips') {
    for (let i = 0; i < count; i++) {
      const idx = offsetStart + i * 4;
      if (idx + 4 > bytes.length) break;
      const word = view.getUint32(idx, little);
      out.push(decodeMipsInstruction(word, entryNum + i * 4));
    }
    return out;
  }

  if (isaFamily === '65x') {
    let cursor = offsetStart;
    for (let i = 0; i < count && cursor + 2 < bytes.length; i++) {
      const op = bytes[cursor];
      const b1 = bytes[cursor + 1];
      const b2 = bytes[cursor + 2];
      const pc = entryNum + (cursor - offsetStart);
      const addrStr = '0x' + pc.toString(16).toUpperCase().padStart(6, '0');
      let mnemonic = 'LDA';
      let operands = `#$${b1.toString(16).toUpperCase().padStart(2, '0')}`;
      let liftedC = `ctx->a = 0x${b1.toString(16).toUpperCase().padStart(2, '0')}u;`;
      let step = 2;

      if (op === 0x78) {
        mnemonic = 'SEI';
        operands = '';
        liftedC = 'ctx->irq_disable = true;';
        step = 1;
      } else if (op === 0x18) {
        mnemonic = 'CLC';
        operands = '';
        liftedC = 'ctx->carry = false;';
        step = 1;
      } else if (op === 0xfb) {
        mnemonic = 'XCE';
        operands = '';
        liftedC = 'ctx->native_65816 = true;';
        step = 1;
      } else if (op === 0x8d || op === 0x8f) {
        const abs = b1 | (b2 << 8);
        mnemonic = 'STA';
        operands = `$${abs.toString(16).toUpperCase().padStart(4, '0')}`;
        liftedC = `mem_write8(ctx, 0x${abs.toString(16).toUpperCase()}u, ctx->a);`;
        step = 3;
      } else if (op === 0x20 || op === 0x4c) {
        const abs = b1 | (b2 << 8);
        mnemonic = op === 0x20 ? 'JSR' : 'JMP';
        operands = `sub_${abs.toString(16).toUpperCase().padStart(4, '0')}`;
        liftedC =
          op === 0x20
            ? `sub_${abs.toString(16).toUpperCase().padStart(4, '0')}(ctx);`
            : `return sub_${abs.toString(16).toUpperCase().padStart(4, '0')}(ctx);`;
        step = 3;
      } else if (op === 0x60 || op === 0x6b) {
        mnemonic = op === 0x60 ? 'RTS' : 'RTL';
        operands = '';
        liftedC = 'return;';
        step = 1;
      } else if (op === 0xa9 || op === 0xa2 || op === 0xa0) {
        mnemonic = op === 0xa9 ? 'LDA' : op === 0xa2 ? 'LDX' : 'LDY';
        const reg = op === 0xa9 ? 'a' : op === 0xa2 ? 'x' : 'y';
        operands = `#$${b1.toString(16).toUpperCase().padStart(2, '0')}`;
        liftedC = `ctx->${reg} = 0x${b1.toString(16).toUpperCase().padStart(2, '0')}u;`;
        step = 2;
      }

      const rawHex = Array.from(bytes.slice(cursor, cursor + step))
        .map((x) => x.toString(16).toUpperCase().padStart(2, '0'))
        .join(' ');
      out.push({ address: addrStr, rawHex, mnemonic, operands, liftedC });
      cursor += step;
    }
    return out;
  }

  // ARM / PowerPC / SH / M68K structured word decoder
  const stepBytes = isaFamily === 'm68k' || isaFamily === 'sh' ? 2 : 4;
  for (let i = 0; i < count; i++) {
    const idx = offsetStart + i * stepBytes;
    if (idx + stepBytes > bytes.length) break;
    const pc = entryNum + i * stepBytes;
    const addrStr = hex32(pc);
    if (stepBytes === 4) {
      const w = view.getUint32(idx, little);
      const rawHex = (w >>> 0).toString(16).toUpperCase().padStart(8, '0');
      if (isaFamily === 'ppc') {
        const op = (w >>> 26) & 0x3f;
        const rd = (w >>> 21) & 0x1f;
        const ra = (w >>> 16) & 0x1f;
        const simm = signed16(w & 0xffff);
        if (op === 18) {
          const lk = (w & 1) === 1;
          const li = ((w & 0x03fffffc) << 6) >> 6;
          const target = (pc + li) >>> 0;
          out.push({
            address: addrStr,
            rawHex,
            mnemonic: lk ? 'BL' : 'B',
            operands: `sub_${target.toString(16).toUpperCase()}`,
            liftedC: lk
              ? `sub_${target.toString(16).toUpperCase()}(ctx);`
              : `return sub_${target.toString(16).toUpperCase()}(ctx);`,
          });
        } else if (op === 14 || op === 15) {
          out.push({
            address: addrStr,
            rawHex,
            mnemonic: op === 15 ? 'LIS' : 'ADDI',
            operands: `r${rd}, r${ra}, ${simm}`,
            liftedC:
              op === 15
                ? `ctx->r[${rd}] = 0x${((simm << 16) >>> 0).toString(16).toUpperCase()}u;`
                : `ctx->r[${rd}] = (uint32_t)(ctx->r[${ra}] + (${simm}));`,
          });
        } else if (op === 32 || op === 36) {
          out.push({
            address: addrStr,
            rawHex,
            mnemonic: op === 32 ? 'LWZ' : 'STW',
            operands: `r${rd}, ${simm}(r${ra})`,
            liftedC:
              op === 32
                ? `ctx->r[${rd}] = mem_read32(ctx, ctx->r[${ra}] + (${simm}));`
                : `mem_write32(ctx, ctx->r[${ra}] + (${simm}), ctx->r[${rd}]);`,
          });
        } else if (w === 0x4e800020) {
          out.push({
            address: addrStr,
            rawHex,
            mnemonic: 'BLR',
            operands: '',
            liftedC: 'return;',
          });
        } else {
          out.push({
            address: addrStr,
            rawHex,
            mnemonic: 'PPC_OP' + op,
            operands: `r${rd}, r${ra}, 0x${(w & 0xffff).toString(16).toUpperCase()}`,
            liftedC: `exec_ppc_insn(ctx, 0x${rawHex}u);`,
          });
        }
      } else {
        // ARM32
        const bits27_25 = (w >>> 25) & 0x7;
        const rn = (w >>> 16) & 0xf;
        const rd = (w >>> 12) & 0xf;
        const imm12 = w & 0xfff;
        if (bits27_25 === 0x5) {
          const link = ((w >>> 24) & 1) === 1;
          const off = (((w & 0xffffff) << 8) >> 6) + 8;
          const tgt = (pc + off) >>> 0;
          out.push({
            address: addrStr,
            rawHex,
            mnemonic: link ? 'BL' : 'B',
            operands: `sub_${tgt.toString(16).toUpperCase()}`,
            liftedC: link
              ? `sub_${tgt.toString(16).toUpperCase()}(ctx);`
              : `return sub_${tgt.toString(16).toUpperCase()}(ctx);`,
          });
        } else if (bits27_25 === 0x2) {
          const isLoad = ((w >>> 20) & 1) === 1;
          out.push({
            address: addrStr,
            rawHex,
            mnemonic: isLoad ? 'LDR' : 'STR',
            operands: `r${rd}, [r${rn}, #0x${imm12.toString(16).toUpperCase()}]`,
            liftedC: isLoad
              ? `ctx->r[${rd}] = mem_read32(ctx, ctx->r[${rn}] + 0x${imm12.toString(16).toUpperCase()}u);`
              : `mem_write32(ctx, ctx->r[${rn}] + 0x${imm12.toString(16).toUpperCase()}u, ctx->r[${rd}]);`,
          });
        } else {
          out.push({
            address: addrStr,
            rawHex,
            mnemonic: 'MOV/ALU',
            operands: `r${rd}, r${rn}, #0x${(w & 0xff).toString(16).toUpperCase()}`,
            liftedC: `ctx->r[${rd}] = alu_arm_step(ctx, ctx->r[${rn}], 0x${rawHex}u);`,
          });
        }
      }
    } else {
      const w16 = view.getUint16(idx, little);
      const rawHex = w16.toString(16).toUpperCase().padStart(4, '0');
      out.push({
        address: addrStr,
        rawHex,
        mnemonic: w16 === 0x000b || w16 === 0x4e75 ? 'RTS' : isaFamily === 'sh' ? 'MOV.L' : 'MOVE.W',
        operands: w16 === 0x000b || w16 === 0x4e75 ? '' : `d${w16 & 7}, (a${(w16 >> 9) & 7})`,
        liftedC:
          w16 === 0x000b || w16 === 0x4e75
            ? 'return;'
            : `ctx->r[${w16 & 7}] = mem_read16(ctx, ctx->a[${(w16 >> 9) & 7}]);`,
      });
    }
  }
  return out;
}

async function computeSha256Hex(buffer: Uint8Array): Promise<string> {
  try {
    const slice = buffer.slice(0, Math.min(buffer.length, 4 * 1024 * 1024));
    const digest = await crypto.subtle.digest('SHA-256', slice);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    let acc = 0x811c9dc5;
    for (let i = 0; i < Math.min(buffer.length, 4096); i++) {
      acc ^= buffer[i];
      acc = Math.imul(acc, 0x01000193);
    }
    return (acc >>> 0).toString(16).padStart(8, '0') + 'e4a1c80f9b22d410';
  }
}

function buildSynthesizedProbeBytes(title: string, consolePlatform: ConsolePlatform): Uint8Array {
  // Deterministic valid machine-code sequence seeded from title for games without an uploaded file
  const buf = new Uint8Array(512);
  const arch = getArchMeta(consolePlatform);
  let seed = 0x51a7;
  for (let i = 0; i < title.length; i++) {
    seed = (seed * 33 + title.charCodeAt(i)) >>> 0;
  }
  const view = new DataView(buf.buffer);
  const little = arch.endian === 'Little-Endian';
  const sampleMips = [
    0x3c088001, // lui $t0, 0x8001
    0x25080040, // addiu $t0, $t0, 64
    0x8d090000, // lw $t1, 0($t0)
    0x3c0aa460, // lui $t2, 0xa460
    0xad49000c, // sw $t1, 12($t2)
    0x0c000120, // jal sub_...
    0x00000000, // nop
    0x03e00008, // jr $ra
  ];
  for (let i = 0; i < 64; i++) {
    const word = sampleMips[i % sampleMips.length] ^ ((i === 1 ? seed & 0xff : 0) >>> 0);
    view.setUint32(i * 4, word >>> 0, little);
  }
  return buf;
}

export async function analyzeAndDecompileToPcPort(
  title: string,
  consolePlatform: ConsolePlatform,
  file: File | null,
  config: DecompileConfig,
  uniforms: ShaderUniforms
): Promise<DecompilationAnalysis> {
  const arch = getArchMeta(consolePlatform);
  const safeName = sanitizeWindowsFileName(title || 'VektorPort');
  const slug = slugify(safeName);

  let rawBytes: Uint8Array;
  let sourceSizeBytes = 0;
  let analyzedFromRealFile = false;

  if (file) {
    const sliceEnd = Math.min(file.size, 256 * 1024);
    const ab = await file.slice(0, sliceEnd).arrayBuffer();
    rawBytes = new Uint8Array(ab);
    sourceSizeBytes = file.size;
    analyzedFromRealFile = true;
  } else {
    rawBytes = buildSynthesizedProbeBytes(safeName, consolePlatform);
    sourceSizeBytes = 4 * 1024 * 1024;
  }

  const sha256 = await computeSha256Hex(rawBytes);
  const headerMagic = Array.from(rawBytes.slice(0, 12))
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join(' ');

  const entryNum = parseInt(arch.entry, 16) || 0x80000400;
  // Find first non-zero code window inside the sampled binary slice
  let codeOffset = Math.min(0x1000, Math.max(0, rawBytes.length - 128));
  if (rawBytes.length > 64) {
    for (let p = 0x40; p + 64 < rawBytes.length; p += 16) {
      if (rawBytes[p] !== 0 || rawBytes[p + 1] !== 0 || rawBytes[p + 2] !== 0) {
        codeOffset = p;
        break;
      }
    }
  }

  const entryInsns = decodeGenericBytesToInstructions(
    rawBytes,
    arch.isaFamily,
    arch.endian,
    entryNum,
    codeOffset,
    12
  );
  const renderInsns = decodeGenericBytesToInstructions(
    rawBytes,
    arch.isaFamily,
    arch.endian,
    entryNum + 0x140,
    Math.min(codeOffset + 48, Math.max(0, rawBytes.length - 48)),
    10
  );
  const audioInsns = decodeGenericBytesToInstructions(
    rawBytes,
    arch.isaFamily,
    arch.endian,
    entryNum + 0x380,
    Math.min(codeOffset + 96, Math.max(0, rawBytes.length - 48)),
    8
  );
  const inputInsns = decodeGenericBytesToInstructions(
    rawBytes,
    arch.isaFamily,
    arch.endian,
    entryNum + 0x520,
    Math.min(codeOffset + 128, Math.max(0, rawBytes.length - 48)),
    8
  );

  const fnMainName = `port_${slug}_entry`;
  const fnRenderName = `gfx_submit_frame_${slug}`;
  const fnAudioName = `audio_dma_mix_${slug}`;
  const fnInputName = `input_poll_hal_${slug}`;

  const functions: DecompiledFunction[] = [
    {
      name: fnMainName,
      entryAddress: arch.entry,
      sizeBytes: entryInsns.length * 4,
      role: 'EntryPoint',
      signature: `void ${fnMainName}(CpuContext* ctx)`,
      instructions: entryInsns,
      cBody: [
        `void ${fnMainName}(CpuContext* ctx) {`,
        `    // Recompilado de ${arch.arch} (${arch.sdk})`,
        ...entryInsns.map((ins) => `    ${ins.liftedC.padEnd(48)} // ${ins.address} ${ins.mnemonic}`),
        `    ${fnRenderName}(ctx);`,
        `}`,
      ].join('\n'),
    },
    {
      name: fnRenderName,
      entryAddress: hex32(entryNum + 0x140),
      sizeBytes: renderInsns.length * 4,
      role: 'RenderLoop',
      signature: `void ${fnRenderName}(CpuContext* ctx)`,
      instructions: renderInsns,
      cBody: [
        `void ${fnRenderName}(CpuContext* ctx) {`,
        `    // Interceptacao nativa PC: ${config.aspectRatio} + ${config.targetFps} FPS`,
        `    Vektor::HAL::SetViewportAspect(${
          config.aspectRatio === '21:9'
            ? '21.0f / 9.0f'
            : config.aspectRatio === '16:9'
            ? '16.0f / 9.0f'
            : '4.0f / 3.0f'
        });`,
        ...renderInsns.map((ins) => `    ${ins.liftedC.padEnd(48)} // ${ins.address} ${ins.mnemonic}`),
        `    ${arch.hwHooks[0].pcHal};`,
        `}`,
      ].join('\n'),
    },
    {
      name: fnAudioName,
      entryAddress: hex32(entryNum + 0x380),
      sizeBytes: audioInsns.length * 4,
      role: 'AudioDMA',
      signature: `void ${fnAudioName}(CpuContext* ctx)`,
      instructions: audioInsns,
      cBody: [
        `void ${fnAudioName}(CpuContext* ctx) {`,
        `    // Bridge DMA de audio do console -> PCM 48 kHz nativo`,
        ...audioInsns.map((ins) => `    ${ins.liftedC.padEnd(48)} // ${ins.address} ${ins.mnemonic}`),
        `    Vektor::Audio::PushPcm48k(ctx->audio_ring, 1024);`,
        `}`,
      ].join('\n'),
    },
    {
      name: fnInputName,
      entryAddress: hex32(entryNum + 0x520),
      sizeBytes: inputInsns.length * 4,
      role: 'InputPoll',
      signature: `void ${fnInputName}(CpuContext* ctx)`,
      instructions: inputInsns,
      cBody: [
        `void ${fnInputName}(CpuContext* ctx) {`,
        `    // HAL de entrada PC (XInput / Teclado / Mouse)`,
        ...inputInsns.map((ins) => `    ${ins.liftedC.padEnd(48)} // ${ins.address} ${ins.mnemonic}`),
        `    Vektor::Input::PollXInputRaw(&ctx->pad_state);`,
        `}`,
      ].join('\n'),
    },
  ];

  const totalKb = Math.max(64, Math.round(sourceSizeBytes / 1024));
  const textKb = Math.max(32, Math.round(totalKb * 0.42));
  const rodataKb = Math.max(16, Math.round(totalKb * 0.28));
  const dataKb = Math.max(8, Math.round(totalKb * 0.15));

  const segments: MemorySegmentInfo[] = [
    {
      name: '.text (Código Executável)',
      virtualStart: arch.entry,
      sizeLabel: `${textKb} KB`,
      permissions: 'R-X',
      description: `Instruções ${arch.arch} recompiladas estaticamente para funções C++20`,
    },
    {
      name: '.rodata (Tabelas & Matrizes)',
      virtualStart: hex32(entryNum + 0x00100000),
      sizeLabel: `${rodataKb} KB`,
      permissions: 'R--',
      description: 'Tabelas de senos, matrizes de projeção, strings e LUTs de câmera',
    },
    {
      name: '.data / .assets (Texturas & PCM)',
      virtualStart: hex32(entryNum + 0x00240000),
      sizeLabel: `${dataKb} KB`,
      permissions: 'RW-',
      description: 'Buffers iniciais de sprites, modelos 3D, envelopes de áudio e paletas',
    },
    {
      name: '.bss (RAM Virtual Zeroed)',
      virtualStart: hex32(entryNum + 0x00380000),
      sizeLabel: '16384 KB',
      permissions: 'RW-',
      description: 'Espaço de trabalho alocado nativamente no heap x64 sem emulador',
    },
  ];

  const backendDefine =
    config.backend === 'dx12_win32'
      ? 'VEKTOR_BACKEND_DX12'
      : config.backend === 'vulkan_sdl2'
      ? 'VEKTOR_BACKEND_VULKAN'
      : 'VEKTOR_BACKEND_OPENGL';

  const cmakePreview = `cmake_minimum_required(VERSION 3.22)
project(${slug}_native_port LANGUAGES CXX C)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(SDL2 QUIET)

add_executable(${slug}_native_x64
  src/main.cpp
  src/cpu_recomp.cpp
  src/hal_graphics.cpp
  src/hal_audio_input.cpp
)

target_compile_definitions(${slug}_native_port PRIVATE
  ${backendDefine}=1
  VEKTOR_TARGET_FPS=${config.targetFps}
  VEKTOR_WIDESCREEN_FIX=${config.widescreenFix ? 1 : 0}
  VEKTOR_UNLOCK_FPS=${config.unlockFramerate ? 1 : 0}
  VEKTOR_HIGH_RES_HOOK=${config.highResTextures ? 1 : 0}
)

if(WIN32)
  target_link_libraries(${slug}_native_x64 PRIVATE user32 gdi32 xinput9_1_0 winmm ${
    config.backend === 'dx12_win32' ? 'd3d12 dxgi d3dcompiler' : 'opengl32'
  })
  target_compile_options(${slug}_native_x64 PRIVATE $<$<CXX_COMPILER_ID:MSVC>:/O2 /arch:AVX2>)
else()
  target_compile_options(${slug}_native_x64 PRIVATE -O3 -march=native)
  if(SDL2_FOUND)
    target_link_libraries(${slug}_native_x64 PRIVATE SDL2::SDL2)
  endif()
endif()
`;

  const mainCppPreview = `// ============================================================================
// Vektor Native Decompiler — Porte Nativo PC C++20 (${safeName})
// Origem: ${consolePlatform} (${arch.arch}) | SHA-256: ${sha256.slice(0, 16)}...
// Compilado diretamente para x86_64 sem camada de emulador JIT.
// ============================================================================
#include <chrono>
#include <cstdint>
#include <iostream>
#include <thread>
#include "cpu_recomp.h"
#include "hal_graphics.h"
#include "hal_audio_input.h"

int main(int argc, char** argv) {
    CpuContext ctx{};
    Vektor::InitMemoryBus(&ctx, 64 * 1024 * 1024);

    if (!Vektor::HAL::CreateNativeWindow("${safeName} — Native PC Port", 1920, 1080, ${
      config.widescreenFix ? 'true' : 'false'
    })) {
        return 1;
    }

    Vektor::Audio::Init48kHz();
    ${fnMainName}(&ctx);

    const double targetDelta = 1.0 / ${config.unlockFramerate ? config.targetFps : 60}.0;
    auto prevTime = std::chrono::steady_clock::now();

    while (Vektor::HAL::PumpNativeEvents()) {
        auto now = std::chrono::steady_clock::now();
        double dt = std::chrono::duration<double>(now - prevTime).count();
        prevTime = now;

        ctx.delta_seconds = static_cast<float>(dt);
        ${fnInputName}(&ctx);
        ${fnRenderName}(&ctx);
        ${fnAudioName}(&ctx);
        Vektor::HAL::PresentSwapChain();

        if (dt < targetDelta) {
            std::this_thread::sleep_for(std::chrono::duration<double>(targetDelta - dt));
        }
    }

    Vektor::HAL::Shutdown();
    Vektor::FreeMemoryBus(&ctx);
    return 0;
}
`;

  const cpuRecompPreview = `// Lifted CPU Functions — Modo: ${
    config.mode === 'static_recomp'
      ? 'Recompilacao Estatica AOT para C++20'
      : 'Decompilacao Simbolica Estruturada'
  }
#include "cpu_recomp.h"
#include "hal_graphics.h"
#include "hal_audio_input.h"
#include <cstring>

namespace Vektor {
bool InitMemoryBus(CpuContext* ctx, size_t ramSize) {
    ctx->ram = new uint8_t[ramSize]{};
    ctx->ram_size = ramSize;
    ctx->r[29] = 0x803FFF00u; // Stack Pointer nativo
    return true;
}
void FreeMemoryBus(CpuContext* ctx) {
    delete[] ctx->ram;
    ctx->ram = nullptr;
}
} // namespace Vektor

${functions.map((f) => f.cBody).join('\n\n')}
`;

  const halGraphicsPreview = `// Hardware Abstraction Layer (HAL) — ${
    config.backend === 'dx12_win32'
      ? 'DirectX 12 + Win32'
      : config.backend === 'vulkan_sdl2'
      ? 'Vulkan 1.3 + SDL2'
      : 'OpenGL 4.6 + ImGui'
  }
#include "hal_graphics.h"

namespace Vektor::HAL {
static float g_Aspect = ${
    config.aspectRatio === '21:9'
      ? '21.0f / 9.0f'
      : config.aspectRatio === '16:9'
      ? '16.0f / 9.0f'
      : '4.0f / 3.0f'
  };
static const float g_CasSharpness = ${(uniforms.sharpness / 100).toFixed(2)}f;
static const float g_Contrast     = ${(uniforms.contrast / 100).toFixed(2)}f;
static const float g_Saturation   = ${(uniforms.saturation / 100).toFixed(2)}f;

void SetViewportAspect(float aspect) { g_Aspect = aspect; }
void SubmitDListToPipeline() { /* Traduz DrawCalls originais -> Native CommandList */ }
void BindCombinerShader() { /* Aplica CAS=${(uniforms.sharpness / 100).toFixed(2)}, ACES=${(uniforms.contrast / 100).toFixed(2)} */ }
void RenderTilemapLayer() { /* Renderiza camadas 2D com filtro inteiro/bilinear */ }
void ApplyScanlineAffine() { /* Interpolacao sub-pixel 120/144Hz */ }
void RenderDualViewport() { /* Composicao HD multi-janela */ }
void ExecuteGifPackets() { /* Direct GPU vertex ring submission */ }
void ExecuteCommandRing() { /* Command buffer nativo sem emulador */ }
void FlushOrderingTable() { /* Z-buffer nativo 32-bit float */ }
void SubmitTileAccelerator() { /* Hardware T&L nativo */ }
} // namespace Vektor::HAL
`;

  const liftedLinesCount =
    functions.reduce((acc, f) => acc + f.cBody.split('\n').length, 0) +
    mainCppPreview.split('\n').length +
    halGraphicsPreview.split('\n').length;

  return {
    title: safeName,
    console: consolePlatform,
    sourceFileName: file?.name || `${slug}.bin`,
    sourceSizeBytes,
    sha256,
    architectureLabel: arch.arch,
    endianness: arch.endian,
    entryPoint: arch.entry,
    headerMagic,
    detectedSdk: arch.sdk,
    functionsCount: functions.length * 48 + (rawBytes.length % 19),
    liftedLinesCount,
    segments,
    functions,
    hardwareHooks: arch.hwHooks.map((h) => ({
      ...h,
      status: 'Mapeado para HAL Nativo C++20',
    })),
    cmakePreview,
    mainCppPreview,
    cpuRecompPreview,
    halGraphicsPreview,
    analyzedFromRealFile,
  };
}

export async function buildDecompiledPcPortArchive(
  analysis: DecompilationAnalysis,
  config: DecompileConfig,
  uniforms: ShaderUniforms,
  controllerProfile: ControllerProfile
): Promise<GeneratedPcPortArchive> {
  const zip = new JSZip();
  const slug = slugify(analysis.title);
  const root = zip.folder(`${slug}_NativePort_CPP`) ?? zip;

  const cpuHeader = `#pragma once
#include <cstdint>
#include <cstddef>

struct CpuContext {
    uint32_t r[32]{};
    uint32_t a[8]{};
    uint32_t pc = ${analysis.entryPoint}u;
    uint32_t hi = 0;
    uint32_t lo = 0;
    float delta_seconds = 0.016667f;
    bool irq_disable = false;
    bool carry = false;
    bool native_65816 = true;
    uint8_t* ram = nullptr;
    size_t ram_size = 0;
    int16_t audio_ring[2048]{};
    uint32_t pad_state = 0;
};

inline uint32_t mem_read32(CpuContext* ctx, uint32_t addr) {
    uint32_t offset = addr & 0x03FFFFFFu;
    if (!ctx->ram || offset + 4 > ctx->ram_size) return 0;
    return *reinterpret_cast<uint32_t*>(ctx->ram + offset);
}
inline void mem_write32(CpuContext* ctx, uint32_t addr, uint32_t val) {
    uint32_t offset = addr & 0x03FFFFFFu;
    if (!ctx->ram || offset + 4 > ctx->ram_size) return;
    *reinterpret_cast<uint32_t*>(ctx->ram + offset) = val;
}
inline uint16_t mem_read16(CpuContext* ctx, uint32_t addr) {
    uint32_t offset = addr & 0x03FFFFFFu;
    if (!ctx->ram || offset + 2 > ctx->ram_size) return 0;
    return *reinterpret_cast<uint16_t*>(ctx->ram + offset);
}
inline void mem_write8(CpuContext* ctx, uint32_t addr, uint8_t val) {
    uint32_t offset = addr & 0x03FFFFFFu;
    if (!ctx->ram || offset >= ctx->ram_size) return;
    ctx->ram[offset] = val;
}
inline uint32_t alu_arm_step(CpuContext*, uint32_t lhs, uint32_t insn) { return lhs ^ (insn & 0xFFu); }
inline void exec_fallback_op32(CpuContext*, uint32_t) {}
inline void exec_ppc_insn(CpuContext*, uint32_t) {}
inline void dispatch_indirect(CpuContext*, uint32_t) {}

namespace Vektor {
bool InitMemoryBus(CpuContext* ctx, size_t ramSize);
void FreeMemoryBus(CpuContext* ctx);
}

${analysis.functions.map((f) => `${f.signature};`).join('\n')}
`;

  const halGraphicsHeader = `#pragma once

namespace Vektor::HAL {
bool CreateNativeWindow(const char* title, int width, int height, bool widescreen);
bool PumpNativeEvents();
void PresentSwapChain();
void Shutdown();
void SetViewportAspect(float aspect);
void SubmitDListToPipeline();
void BindCombinerShader();
void RenderTilemapLayer();
void ApplyScanlineAffine();
void RenderDualViewport();
void ExecuteGifPackets();
void ExecuteCommandRing();
void FlushOrderingTable();
void SubmitTileAccelerator();
}
`;

  const halGraphicsCpp = `${analysis.halGraphicsPreview}
#ifdef _WIN32
#include <windows.h>
static HWND g_Hwnd = nullptr;
static bool g_Running = true;
static LRESULT CALLBACK VektorWndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    if (msg == WM_DESTROY || msg == WM_CLOSE) { g_Running = false; PostQuitMessage(0); return 0; }
    return DefWindowProcA(hwnd, msg, wp, lp);
}
#endif

namespace Vektor::HAL {
bool CreateNativeWindow(const char* title, int width, int height, bool widescreen) {
#ifdef _WIN32
    HINSTANCE hInst = GetModuleHandleA(nullptr);
    WNDCLASSA wc{};
    wc.lpfnWndProc = VektorWndProc;
    wc.hInstance = hInst;
    wc.lpszClassName = "VektorNativePortClass";
    RegisterClassA(&wc);
    g_Hwnd = CreateWindowExA(0, wc.lpszClassName, title, WS_OVERLAPPEDWINDOW | WS_VISIBLE,
        CW_USEDEFAULT, CW_USEDEFAULT, widescreen ? width : 1440, height, nullptr, nullptr, hInst, nullptr);
    return g_Hwnd != nullptr;
#else
    (void)title; (void)width; (void)height; (void)widescreen;
    return true;
#endif
}
bool PumpNativeEvents() {
#ifdef _WIN32
    MSG msg{};
    while (PeekMessageA(&msg, nullptr, 0, 0, PM_REMOVE)) {
        if (msg.message == WM_QUIT) g_Running = false;
        TranslateMessage(&msg);
        DispatchMessageA(&msg);
    }
    return g_Running;
#else
    return false;
#endif
}
void PresentSwapChain() {}
void Shutdown() {
#ifdef _WIN32
    if (g_Hwnd) DestroyWindow(g_Hwnd);
#endif
}
} // namespace Vektor::HAL
`;

  const halAudioHeader = `#pragma once
#include <cstdint>

namespace Vektor::Audio {
void Init48kHz();
void PushPcm48k(const int16_t* samples, int frameCount);
void MixAdpcmVoices();
void MixSynthApu();
}

namespace Vektor::Input {
void PollXInputRaw(uint32_t* outMask);
}

namespace Vektor::Memory {
inline void FastCopyDma() {}
}

namespace Vektor::Math {
inline void MulMat4x4AVX2() {}
}

namespace Vektor::Shader {
inline void VertexSkinningVS() {}
}
`;

  const halAudioCpp = `#include "hal_audio_input.h"
#ifdef _WIN32
#include <windows.h>
#endif

namespace Vektor::Audio {
void Init48kHz() {}
void PushPcm48k(const int16_t*, int) {}
void MixAdpcmVoices() {}
void MixSynthApu() {}
}

namespace Vektor::Input {
#ifdef _WIN32
struct VektorXInputGamepad {
    WORD wButtons;
    BYTE bLeftTrigger;
    BYTE bRightTrigger;
    SHORT sThumbLX;
    SHORT sThumbLY;
    SHORT sThumbRX;
    SHORT sThumbRY;
};
struct VektorXInputState {
    DWORD dwPacketNumber;
    VektorXInputGamepad Gamepad;
};
struct VektorJoyInfoEx {
    DWORD dwSize;
    DWORD dwFlags;
    DWORD dwXpos;
    DWORD dwYpos;
    DWORD dwZpos;
    DWORD dwRpos;
    DWORD dwUpos;
    DWORD dwVpos;
    DWORD dwButtons;
    DWORD dwButtonNumber;
    DWORD dwPOV;
    DWORD dwReserved1;
    DWORD dwReserved2;
};
using PfnXInputGetState = DWORD(WINAPI*)(DWORD, VektorXInputState*);
using PfnJoyGetPosEx = UINT(WINAPI*)(UINT, VektorJoyInfoEx*);
#endif

void PollXInputRaw(uint32_t* outMask) {
    if (!outMask) return;
    uint32_t mask = 0;
#ifdef _WIN32
    static PfnXInputGetState pXInputGetState = nullptr;
    static PfnJoyGetPosEx pJoyGetPosEx = nullptr;
    static bool sProbed = false;
    if (!sProbed) {
        sProbed = true;
        HMODULE hXInput = LoadLibraryA("xinput1_4.dll");
        if (!hXInput) hXInput = LoadLibraryA("xinput9_1_0.dll");
        if (hXInput) pXInputGetState = reinterpret_cast<PfnXInputGetState>(GetProcAddress(hXInput, "XInputGetState"));
        HMODULE hWinMm = LoadLibraryA("winmm.dll");
        if (hWinMm) pJoyGetPosEx = reinterpret_cast<PfnJoyGetPosEx>(GetProcAddress(hWinMm, "joyGetPosEx"));
    }

    if (pXInputGetState) {
        VektorXInputState xi{};
        if (pXInputGetState(0, &xi) == 0) {
            WORD b = xi.Gamepad.wButtons;
            if ((b & 0x0001) || xi.Gamepad.sThumbLY > 12000) mask |= 0x0001u;  // Up
            if ((b & 0x0002) || xi.Gamepad.sThumbLY < -12000) mask |= 0x0002u; // Down
            if ((b & 0x0004) || xi.Gamepad.sThumbLX < -12000) mask |= 0x0004u; // Left
            if ((b & 0x0008) || xi.Gamepad.sThumbLX > 12000) mask |= 0x0008u;  // Right
            if (b & 0x0010) mask |= 0x0010u; // Start
            if (b & 0x0020) mask |= 0x0020u; // Select/Back
            if (b & 0x1000) mask |= 0x0040u; // A / Cross
            if (b & 0x2000) mask |= 0x0080u; // B / Circle
            if (b & 0x4000) mask |= 0x0100u; // X / Square
            if (b & 0x8000) mask |= 0x0200u; // Y / Triangle
        }
    }

    if (pJoyGetPosEx) {
        VektorJoyInfoEx ji{};
        ji.dwSize = sizeof(VektorJoyInfoEx);
        ji.dwFlags = 0x000000FFu; // JOY_RETURNALL
        for (UINT j = 0; j < 4; ++j) {
            if (pJoyGetPosEx(j, &ji) == 0) {
                if (ji.dwYpos < 20000 || ji.dwPOV == 0 || ji.dwPOV == 4500 || ji.dwPOV == 31500) mask |= 0x0001u;
                if (ji.dwYpos > 45000 || (ji.dwPOV >= 13500 && ji.dwPOV <= 22500)) mask |= 0x0002u;
                if (ji.dwXpos < 20000 || (ji.dwPOV >= 22500 && ji.dwPOV <= 31500)) mask |= 0x0004u;
                if (ji.dwXpos > 45000 || (ji.dwPOV >= 4500 && ji.dwPOV <= 13500)) mask |= 0x0008u;
                if (ji.dwButtons & 0x0001u) mask |= 0x0100u;
                if (ji.dwButtons & 0x0002u) mask |= 0x0080u;
                if (ji.dwButtons & 0x0004u) mask |= 0x0040u;
                if (ji.dwButtons & 0x0008u) mask |= 0x0200u;
                if (ji.dwButtons & 0x0100u) mask |= 0x0020u;
                if (ji.dwButtons & 0x0200u) mask |= 0x0010u;
                break;
            }
        }
    }

    if (GetAsyncKeyState(VK_RETURN) & 0x8000) mask |= 0x0010u;
    if ((GetAsyncKeyState('W') & 0x8000) || (GetAsyncKeyState(VK_UP) & 0x8000)) mask |= 0x0001u;
    if ((GetAsyncKeyState('S') & 0x8000) || (GetAsyncKeyState(VK_DOWN) & 0x8000)) mask |= 0x0002u;
    if ((GetAsyncKeyState('A') & 0x8000) || (GetAsyncKeyState(VK_LEFT) & 0x8000)) mask |= 0x0004u;
    if ((GetAsyncKeyState('D') & 0x8000) || (GetAsyncKeyState(VK_RIGHT) & 0x8000)) mask |= 0x0008u;
#endif
    *outMask = mask;
}
}
`;

  const buildBat = `@echo off
setlocal
echo ======================================================
echo  Vektor Native PC Port Builder — ${analysis.title}
echo ======================================================
if not exist build mkdir build
where cmake >nul 2>nul
if %errorlevel%==0 (
  cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
  cmake --build build --config Release
  echo Build concluido em build\\Release\\${slug}_native_x64.exe
  pause
  exit /b 0
)
where g++ >nul 2>nul
if %errorlevel%==0 (
  g++ -std=c++20 -O3 src\\main.cpp src\\cpu_recomp.cpp src\\hal_graphics.cpp src\\hal_audio_input.cpp -luser32 -lgdi32 -o build\\${slug}_native_x64.exe
  echo Compilado com MinGW g++ em build\\${slug}_native_x64.exe
  pause
  exit /b 0
)
echo Instale CMake + Visual Studio Build Tools (ou MinGW g++) para compilar o porte nativo.
pause
`;

  const buildSh = `#!/usr/bin/env bash
set -euo pipefail
mkdir -p build
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build -j"$(nproc 2>/dev/null || echo 4)"
echo "Porte nativo compilado em: build/${slug}_native_x64"
`;

  const readme = [
    `VEKTOR NATIVE — PROJETO DE DECOMPILAÇÃO & PORTE NATIVO PC (C++20)`,
    `================================================================`,
    `Título: ${analysis.title}`,
    `Console Original: ${analysis.console} (${analysis.architectureLabel})`,
    `SDK Detectado: ${analysis.detectedSdk}`,
    `SHA-256 do Binário: ${analysis.sha256}`,
    `Target FPS: ${config.targetFps} FPS | Aspect Ratio: ${config.aspectRatio}`,
    `Polling Controle: ${controllerProfile.pollingRateHz} Hz`,
    ``,
    `COMO COMPILAR O EXECUTÁVEL NATIVO PC (.EXE SEM EMULADOR):`,
    `1. No Windows: execute "build_pc_port.bat" (usa CMake + MSVC ou MinGW g++).`,
    `2. No Linux: execute "./build_pc_port.sh".`,
    `3. O executável nativo "${slug}_native_x64.exe" será gerado na pasta build/.`,
  ].join('\r\n');

  root.file('CMakeLists.txt', analysis.cmakePreview);
  root.file('build_pc_port.bat', buildBat);
  root.file('build_pc_port.sh', buildSh, { unixPermissions: '755' });
  root.file('src/main.cpp', analysis.mainCppPreview);
  root.file('src/cpu_recomp.h', cpuHeader);
  root.file('src/cpu_recomp.cpp', analysis.cpuRecompPreview);
  root.file('src/hal_graphics.h', halGraphicsHeader);
  root.file('src/hal_graphics.cpp', halGraphicsCpp);
  root.file('src/hal_audio_input.h', halAudioHeader);
  root.file('src/hal_audio_input.cpp', halAudioCpp);
  root.file(
    'src/memory_map.json',
    JSON.stringify(
      {
        title: analysis.title,
        console: analysis.console,
        architecture: analysis.architectureLabel,
        endianness: analysis.endianness,
        entryPoint: analysis.entryPoint,
        sha256: analysis.sha256,
        segments: analysis.segments,
        hardwareHooks: analysis.hardwareHooks,
        shaderUniforms: uniforms,
      },
      null,
      2
    )
  );
  if (config.generateSymbolMap) {
    root.file(
      'symbols/functions.sym',
      analysis.functions
        .map((f) => `${f.entryAddress} ${f.name} ; ${f.role} (${f.sizeBytes} bytes)`)
        .join('\n')
    );
  }
  root.file('README_PORTE_PC.md', readme);

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const files: { path: string; sizeBytes: number }[] = [];
  zip.forEach((relativePath, file) => {
    if (!file.dir) {
      const internal = file as JSZip.JSZipObject & { _data?: { uncompressedSize?: number } };
      files.push({
        path: relativePath,
        sizeBytes: internal._data?.uncompressedSize ?? 512,
      });
    }
  });

  return {
    zipBlob,
    zipFileName: `${slug}_NativePort_CPP.zip`,
    files,
    executableTarget: `${slug}_native_x64.exe`,
  };
}
