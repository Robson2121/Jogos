import {
  ConsolePlatform,
  GameTitle,
  PhysicalInputCode,
  PlatformMappingKey,
} from '../types/app';

export interface PlatformControlDef {
  id: string;
  label: string;
  shortLabel: string;
  defaultInput: PhysicalInputCode;
  secondaryDefault?: PhysicalInputCode;
  category: 'face' | 'dpad' | 'stick' | 'shoulder' | 'system' | 'motion';
}

export interface PlatformControllerSpec {
  key: PlatformMappingKey;
  title: string;
  subtitle: string;
  accentColor: string;
  controls: PlatformControlDef[];
}

export const PLATFORM_CONTROLLER_SPECS: Record<
  PlatformMappingKey,
  PlatformControllerSpec
> = {
  wii_sideways: {
    key: 'wii_sideways',
    title: 'Wii Remote (Horizontal / Sideways)',
    subtitle: 'Ideal para New Super Mario Bros. Wii, DKC Returns e jogos 2D',
    accentColor: '#38BDF8',
    controls: [
      { id: 'dpad_up', label: 'D-Pad Cima', shortLabel: '↑', defaultInput: 'btn_12', secondaryDefault: 'lstick_up', category: 'dpad' },
      { id: 'dpad_down', label: 'D-Pad Baixo', shortLabel: '↓', defaultInput: 'btn_13', secondaryDefault: 'lstick_down', category: 'dpad' },
      { id: 'dpad_left', label: 'D-Pad Esquerda', shortLabel: '←', defaultInput: 'btn_14', secondaryDefault: 'lstick_left', category: 'dpad' },
      { id: 'dpad_right', label: 'D-Pad Direita', shortLabel: '→', defaultInput: 'btn_15', secondaryDefault: 'lstick_right', category: 'dpad' },
      { id: 'btn_2', label: 'Botão 2 (Pular)', shortLabel: '2', defaultInput: 'btn_0', category: 'face' },
      { id: 'btn_1', label: 'Botão 1 (Correr / Fogo)', shortLabel: '1', defaultInput: 'btn_2', category: 'face' },
      { id: 'btn_a', label: 'Botão A (Bolha / Ação)', shortLabel: 'A', defaultInput: 'btn_1', category: 'face' },
      { id: 'btn_b', label: 'Gatilho B (Mapa / Trás)', shortLabel: 'B', defaultInput: 'btn_7', category: 'shoulder' },
      { id: 'shake', label: 'Sacudir (Giro / Spin Jump)', shortLabel: 'Shake', defaultInput: 'btn_5', secondaryDefault: 'btn_3', category: 'motion' },
      { id: 'tilt_left', label: 'Inclinar Esquerda', shortLabel: 'Tilt ←', defaultInput: 'rstick_left', category: 'motion' },
      { id: 'tilt_right', label: 'Inclinar Direita', shortLabel: 'Tilt →', defaultInput: 'rstick_right', category: 'motion' },
      { id: 'minus', label: 'Botão − (Menos)', shortLabel: '−', defaultInput: 'btn_8', category: 'system' },
      { id: 'home', label: 'Botão Home', shortLabel: '⌂', defaultInput: 'btn_16', category: 'system' },
      { id: 'plus', label: 'Botão + (Mais / Pause)', shortLabel: '+', defaultInput: 'btn_9', category: 'system' },
    ],
  },
  wii_nunchuk: {
    key: 'wii_nunchuk',
    title: 'Wii Remote + Nunchuk',
    subtitle: 'Jogos 3D de Wii com analógico Nunchuk, mira IR e movimento',
    accentColor: '#38BDF8',
    controls: [
      { id: 'nunchuk_up', label: 'Stick Nunchuk Cima', shortLabel: 'N↑', defaultInput: 'lstick_up', category: 'stick' },
      { id: 'nunchuk_down', label: 'Stick Nunchuk Baixo', shortLabel: 'N↓', defaultInput: 'lstick_down', category: 'stick' },
      { id: 'nunchuk_left', label: 'Stick Nunchuk Esq.', shortLabel: 'N←', defaultInput: 'lstick_left', category: 'stick' },
      { id: 'nunchuk_right', label: 'Stick Nunchuk Dir.', shortLabel: 'N→', defaultInput: 'lstick_right', category: 'stick' },
      { id: 'nunchuk_c', label: 'Nunchuk C', shortLabel: 'C', defaultInput: 'btn_4', category: 'shoulder' },
      { id: 'nunchuk_z', label: 'Nunchuk Z', shortLabel: 'Z', defaultInput: 'btn_6', category: 'shoulder' },
      { id: 'btn_a', label: 'Wii A (Confirmar)', shortLabel: 'A', defaultInput: 'btn_0', category: 'face' },
      { id: 'btn_b', label: 'Wii B (Gatilho)', shortLabel: 'B', defaultInput: 'btn_7', category: 'shoulder' },
      { id: 'btn_1', label: 'Wii 1', shortLabel: '1', defaultInput: 'btn_2', category: 'face' },
      { id: 'btn_2', label: 'Wii 2', shortLabel: '2', defaultInput: 'btn_1', category: 'face' },
      { id: 'shake', label: 'Sacudir Wii Remote', shortLabel: 'Shake', defaultInput: 'btn_5', secondaryDefault: 'btn_3', category: 'motion' },
      { id: 'ir_up', label: 'Mira IR Cima', shortLabel: 'IR↑', defaultInput: 'rstick_up', category: 'motion' },
      { id: 'ir_down', label: 'Mira IR Baixo', shortLabel: 'IR↓', defaultInput: 'rstick_down', category: 'motion' },
      { id: 'ir_left', label: 'Mira IR Esq.', shortLabel: 'IR←', defaultInput: 'rstick_left', category: 'motion' },
      { id: 'ir_right', label: 'Mira IR Dir.', shortLabel: 'IR→', defaultInput: 'rstick_right', category: 'motion' },
      { id: 'dpad_up', label: 'D-Pad Cima', shortLabel: '↑', defaultInput: 'btn_12', category: 'dpad' },
      { id: 'dpad_down', label: 'D-Pad Baixo', shortLabel: '↓', defaultInput: 'btn_13', category: 'dpad' },
      { id: 'dpad_left', label: 'D-Pad Esq.', shortLabel: '←', defaultInput: 'btn_14', category: 'dpad' },
      { id: 'dpad_right', label: 'D-Pad Dir.', shortLabel: '→', defaultInput: 'btn_15', category: 'dpad' },
      { id: 'minus', label: 'Botão −', shortLabel: '−', defaultInput: 'btn_8', category: 'system' },
      { id: 'plus', label: 'Botão +', shortLabel: '+', defaultInput: 'btn_9', category: 'system' },
    ],
  },
  gamecube: {
    key: 'gamecube',
    title: 'Controle GameCube',
    subtitle: 'Layout assimétrico clássico A/B/X/Y + C-Stick + Z',
    accentColor: '#818CF8',
    controls: [
      { id: 'btn_a', label: 'Botão A (Verde)', shortLabel: 'A', defaultInput: 'btn_0', category: 'face' },
      { id: 'btn_b', label: 'Botão B (Vermelho)', shortLabel: 'B', defaultInput: 'btn_1', category: 'face' },
      { id: 'btn_x', label: 'Botão X', shortLabel: 'X', defaultInput: 'btn_2', category: 'face' },
      { id: 'btn_y', label: 'Botão Y', shortLabel: 'Y', defaultInput: 'btn_3', category: 'face' },
      { id: 'btn_z', label: 'Botão Z (Roxo)', shortLabel: 'Z', defaultInput: 'btn_5', category: 'shoulder' },
      { id: 'trig_l', label: 'Gatilho L', shortLabel: 'L', defaultInput: 'btn_6', category: 'shoulder' },
      { id: 'trig_r', label: 'Gatilho R', shortLabel: 'R', defaultInput: 'btn_7', category: 'shoulder' },
      { id: 'start', label: 'Start / Pause', shortLabel: 'START', defaultInput: 'btn_9', category: 'system' },
      { id: 'stick_up', label: 'Control Stick Cima', shortLabel: 'S↑', defaultInput: 'lstick_up', category: 'stick' },
      { id: 'stick_down', label: 'Control Stick Baixo', shortLabel: 'S↓', defaultInput: 'lstick_down', category: 'stick' },
      { id: 'stick_left', label: 'Control Stick Esq.', shortLabel: 'S←', defaultInput: 'lstick_left', category: 'stick' },
      { id: 'stick_right', label: 'Control Stick Dir.', shortLabel: 'S→', defaultInput: 'lstick_right', category: 'stick' },
      { id: 'cstick_up', label: 'C-Stick Cima', shortLabel: 'C↑', defaultInput: 'rstick_up', category: 'stick' },
      { id: 'cstick_down', label: 'C-Stick Baixo', shortLabel: 'C↓', defaultInput: 'rstick_down', category: 'stick' },
      { id: 'cstick_left', label: 'C-Stick Esq.', shortLabel: 'C←', defaultInput: 'rstick_left', category: 'stick' },
      { id: 'cstick_right', label: 'C-Stick Dir.', shortLabel: 'C→', defaultInput: 'rstick_right', category: 'stick' },
      { id: 'dpad_up', label: 'D-Pad Cima', shortLabel: '↑', defaultInput: 'btn_12', category: 'dpad' },
      { id: 'dpad_down', label: 'D-Pad Baixo', shortLabel: '↓', defaultInput: 'btn_13', category: 'dpad' },
      { id: 'dpad_left', label: 'D-Pad Esq.', shortLabel: '←', defaultInput: 'btn_14', category: 'dpad' },
      { id: 'dpad_right', label: 'D-Pad Dir.', shortLabel: '→', defaultInput: 'btn_15', category: 'dpad' },
    ],
  },
  playstation: {
    key: 'playstation',
    title: 'DualShock / DualSense (PS1 · PS2 · PS3)',
    subtitle: 'DuckStation, PCSX2 e RPCS3 com resposta 1:1',
    accentColor: '#60A5FA',
    controls: [
      { id: 'cross', label: 'Cruz (✕)', shortLabel: '✕', defaultInput: 'btn_0', category: 'face' },
      { id: 'circle', label: 'Círculo (○)', shortLabel: '○', defaultInput: 'btn_1', category: 'face' },
      { id: 'square', label: 'Quadrado (□)', shortLabel: '□', defaultInput: 'btn_2', category: 'face' },
      { id: 'triangle', label: 'Triângulo (△)', shortLabel: '△', defaultInput: 'btn_3', category: 'face' },
      { id: 'l1', label: 'L1', shortLabel: 'L1', defaultInput: 'btn_4', category: 'shoulder' },
      { id: 'r1', label: 'R1', shortLabel: 'R1', defaultInput: 'btn_5', category: 'shoulder' },
      { id: 'l2', label: 'L2', shortLabel: 'L2', defaultInput: 'btn_6', category: 'shoulder' },
      { id: 'r2', label: 'R2', shortLabel: 'R2', defaultInput: 'btn_7', category: 'shoulder' },
      { id: 'select', label: 'Select', shortLabel: 'SEL', defaultInput: 'btn_8', category: 'system' },
      { id: 'start', label: 'Start', shortLabel: 'STA', defaultInput: 'btn_9', category: 'system' },
      { id: 'l3', label: 'L3', shortLabel: 'L3', defaultInput: 'btn_10', category: 'stick' },
      { id: 'r3', label: 'R3', shortLabel: 'R3', defaultInput: 'btn_11', category: 'stick' },
      { id: 'dpad_up', label: 'D-Pad Cima', shortLabel: '↑', defaultInput: 'btn_12', category: 'dpad' },
      { id: 'dpad_down', label: 'D-Pad Baixo', shortLabel: '↓', defaultInput: 'btn_13', category: 'dpad' },
      { id: 'dpad_left', label: 'D-Pad Esq.', shortLabel: '←', defaultInput: 'btn_14', category: 'dpad' },
      { id: 'dpad_right', label: 'D-Pad Dir.', shortLabel: '→', defaultInput: 'btn_15', category: 'dpad' },
      { id: 'lstick_up', label: 'Analógico Esq. Cima', shortLabel: 'L↑', defaultInput: 'lstick_up', category: 'stick' },
      { id: 'lstick_down', label: 'Analógico Esq. Baixo', shortLabel: 'L↓', defaultInput: 'lstick_down', category: 'stick' },
      { id: 'lstick_left', label: 'Analógico Esq. Esq.', shortLabel: 'L←', defaultInput: 'lstick_left', category: 'stick' },
      { id: 'lstick_right', label: 'Analógico Esq. Dir.', shortLabel: 'L→', defaultInput: 'lstick_right', category: 'stick' },
    ],
  },
  snes: {
    key: 'snes',
    title: 'Super Nintendo / NES / GBA',
    subtitle: 'Controle clássico 16-bit com D-Pad + 4 botões + L/R',
    accentColor: '#A855F7',
    controls: [
      { id: 'btn_b', label: 'Botão B (Baixo)', shortLabel: 'B', defaultInput: 'btn_0', category: 'face' },
      { id: 'btn_a', label: 'Botão A (Direita)', shortLabel: 'A', defaultInput: 'btn_1', category: 'face' },
      { id: 'btn_y', label: 'Botão Y (Esquerda)', shortLabel: 'Y', defaultInput: 'btn_2', category: 'face' },
      { id: 'btn_x', label: 'Botão X (Topo)', shortLabel: 'X', defaultInput: 'btn_3', category: 'face' },
      { id: 'btn_l', label: 'Ombro L', shortLabel: 'L', defaultInput: 'btn_4', category: 'shoulder' },
      { id: 'btn_r', label: 'Ombro R', shortLabel: 'R', defaultInput: 'btn_5', category: 'shoulder' },
      { id: 'select', label: 'Select', shortLabel: 'SEL', defaultInput: 'btn_8', category: 'system' },
      { id: 'start', label: 'Start', shortLabel: 'STA', defaultInput: 'btn_9', category: 'system' },
      { id: 'dpad_up', label: 'D-Pad Cima', shortLabel: '↑', defaultInput: 'btn_12', secondaryDefault: 'lstick_up', category: 'dpad' },
      { id: 'dpad_down', label: 'D-Pad Baixo', shortLabel: '↓', defaultInput: 'btn_13', secondaryDefault: 'lstick_down', category: 'dpad' },
      { id: 'dpad_left', label: 'D-Pad Esq.', shortLabel: '←', defaultInput: 'btn_14', secondaryDefault: 'lstick_left', category: 'dpad' },
      { id: 'dpad_right', label: 'D-Pad Dir.', shortLabel: '→', defaultInput: 'btn_15', secondaryDefault: 'lstick_right', category: 'dpad' },
    ],
  },
  n64: {
    key: 'n64',
    title: 'Nintendo 64',
    subtitle: 'Controle 3 pontas com Stick Central, Gatilho Z e Botões C',
    accentColor: '#F59E0B',
    controls: [
      { id: 'btn_a', label: 'Botão A (Azul)', shortLabel: 'A', defaultInput: 'btn_0', category: 'face' },
      { id: 'btn_b', label: 'Botão B (Verde)', shortLabel: 'B', defaultInput: 'btn_2', category: 'face' },
      { id: 'btn_z', label: 'Gatilho Z', shortLabel: 'Z', defaultInput: 'btn_6', category: 'shoulder' },
      { id: 'btn_l', label: 'Ombro L', shortLabel: 'L', defaultInput: 'btn_4', category: 'shoulder' },
      { id: 'btn_r', label: 'Ombro R', shortLabel: 'R', defaultInput: 'btn_5', category: 'shoulder' },
      { id: 'start', label: 'Start (Vermelho)', shortLabel: 'S', defaultInput: 'btn_9', category: 'system' },
      { id: 'c_up', label: 'C-Up (Amarelo ↑)', shortLabel: 'C↑', defaultInput: 'rstick_up', category: 'face' },
      { id: 'c_down', label: 'C-Down (Amarelo ↓)', shortLabel: 'C↓', defaultInput: 'rstick_down', category: 'face' },
      { id: 'c_left', label: 'C-Left (Amarelo ←)', shortLabel: 'C←', defaultInput: 'rstick_left', category: 'face' },
      { id: 'c_right', label: 'C-Right (Amarelo →)', shortLabel: 'C→', defaultInput: 'rstick_right', category: 'face' },
      { id: 'stick_up', label: 'Analógico Cima', shortLabel: '↑', defaultInput: 'lstick_up', category: 'stick' },
      { id: 'stick_down', label: 'Analógico Baixo', shortLabel: '↓', defaultInput: 'lstick_down', category: 'stick' },
      { id: 'stick_left', label: 'Analógico Esq.', shortLabel: '←', defaultInput: 'lstick_left', category: 'stick' },
      { id: 'stick_right', label: 'Analógico Dir.', shortLabel: '→', defaultInput: 'lstick_right', category: 'stick' },
    ],
  },
  megadrive: {
    key: 'megadrive',
    title: 'Mega Drive / Saturn / Arcade 6 Botões',
    subtitle: 'Layout Sega 6 botões (A/B/C + X/Y/Z)',
    accentColor: '#EF4444',
    controls: [
      { id: 'btn_a', label: 'Botão A', shortLabel: 'A', defaultInput: 'btn_2', category: 'face' },
      { id: 'btn_b', label: 'Botão B', shortLabel: 'B', defaultInput: 'btn_0', category: 'face' },
      { id: 'btn_c', label: 'Botão C', shortLabel: 'C', defaultInput: 'btn_1', category: 'face' },
      { id: 'btn_x', label: 'Botão X', shortLabel: 'X', defaultInput: 'btn_4', category: 'face' },
      { id: 'btn_y', label: 'Botão Y', shortLabel: 'Y', defaultInput: 'btn_3', category: 'face' },
      { id: 'btn_z', label: 'Botão Z', shortLabel: 'Z', defaultInput: 'btn_5', category: 'face' },
      { id: 'start', label: 'Start', shortLabel: 'START', defaultInput: 'btn_9', category: 'system' },
      { id: 'mode', label: 'Mode', shortLabel: 'MODE', defaultInput: 'btn_8', category: 'system' },
      { id: 'dpad_up', label: 'D-Pad Cima', shortLabel: '↑', defaultInput: 'btn_12', secondaryDefault: 'lstick_up', category: 'dpad' },
      { id: 'dpad_down', label: 'D-Pad Baixo', shortLabel: '↓', defaultInput: 'btn_13', secondaryDefault: 'lstick_down', category: 'dpad' },
      { id: 'dpad_left', label: 'D-Pad Esq.', shortLabel: '←', defaultInput: 'btn_14', secondaryDefault: 'lstick_left', category: 'dpad' },
      { id: 'dpad_right', label: 'D-Pad Dir.', shortLabel: '→', defaultInput: 'btn_15', secondaryDefault: 'lstick_right', category: 'dpad' },
    ],
  },
  psp: {
    key: 'psp',
    title: 'PSP / PS Vita',
    subtitle: 'PPSSPP portátil com Nub analógico, L/R e botões PlayStation',
    accentColor: '#38BDF8',
    controls: [
      { id: 'cross', label: 'Cruz (✕)', shortLabel: '✕', defaultInput: 'btn_0', category: 'face' },
      { id: 'circle', label: 'Círculo (○)', shortLabel: '○', defaultInput: 'btn_1', category: 'face' },
      { id: 'square', label: 'Quadrado (□)', shortLabel: '□', defaultInput: 'btn_2', category: 'face' },
      { id: 'triangle', label: 'Triângulo (△)', shortLabel: '△', defaultInput: 'btn_3', category: 'face' },
      { id: 'l', label: 'Gatilho L', shortLabel: 'L', defaultInput: 'btn_4', category: 'shoulder' },
      { id: 'r', label: 'Gatilho R', shortLabel: 'R', defaultInput: 'btn_5', category: 'shoulder' },
      { id: 'select', label: 'Select', shortLabel: 'SEL', defaultInput: 'btn_8', category: 'system' },
      { id: 'start', label: 'Start', shortLabel: 'STA', defaultInput: 'btn_9', category: 'system' },
      { id: 'dpad_up', label: 'D-Pad Cima', shortLabel: '↑', defaultInput: 'btn_12', category: 'dpad' },
      { id: 'dpad_down', label: 'D-Pad Baixo', shortLabel: '↓', defaultInput: 'btn_13', category: 'dpad' },
      { id: 'dpad_left', label: 'D-Pad Esq.', shortLabel: '←', defaultInput: 'btn_14', category: 'dpad' },
      { id: 'dpad_right', label: 'D-Pad Dir.', shortLabel: '→', defaultInput: 'btn_15', category: 'dpad' },
      { id: 'nub_up', label: 'Nub Cima', shortLabel: 'N↑', defaultInput: 'lstick_up', category: 'stick' },
      { id: 'nub_down', label: 'Nub Baixo', shortLabel: 'N↓', defaultInput: 'lstick_down', category: 'stick' },
      { id: 'nub_left', label: 'Nub Esq.', shortLabel: 'N←', defaultInput: 'lstick_left', category: 'stick' },
      { id: 'nub_right', label: 'Nub Dir.', shortLabel: 'N→', defaultInput: 'lstick_right', category: 'stick' },
    ],
  },
  dreamcast: {
    key: 'dreamcast',
    title: 'Sega Dreamcast',
    subtitle: 'Flycast com A/B/X/Y, gatilhos L/R e analógico único',
    accentColor: '#F97316',
    controls: [
      { id: 'btn_a', label: 'Botão A', shortLabel: 'A', defaultInput: 'btn_0', category: 'face' },
      { id: 'btn_b', label: 'Botão B', shortLabel: 'B', defaultInput: 'btn_1', category: 'face' },
      { id: 'btn_x', label: 'Botão X', shortLabel: 'X', defaultInput: 'btn_2', category: 'face' },
      { id: 'btn_y', label: 'Botão Y', shortLabel: 'Y', defaultInput: 'btn_3', category: 'face' },
      { id: 'trig_l', label: 'Gatilho L', shortLabel: 'L', defaultInput: 'btn_6', category: 'shoulder' },
      { id: 'trig_r', label: 'Gatilho R', shortLabel: 'R', defaultInput: 'btn_7', category: 'shoulder' },
      { id: 'start', label: 'Start', shortLabel: 'START', defaultInput: 'btn_9', category: 'system' },
      { id: 'dpad_up', label: 'D-Pad Cima', shortLabel: '↑', defaultInput: 'btn_12', category: 'dpad' },
      { id: 'dpad_down', label: 'D-Pad Baixo', shortLabel: '↓', defaultInput: 'btn_13', category: 'dpad' },
      { id: 'dpad_left', label: 'D-Pad Esq.', shortLabel: '←', defaultInput: 'btn_14', category: 'dpad' },
      { id: 'dpad_right', label: 'D-Pad Dir.', shortLabel: '→', defaultInput: 'btn_15', category: 'dpad' },
      { id: 'stick_up', label: 'Analógico Cima', shortLabel: 'A↑', defaultInput: 'lstick_up', category: 'stick' },
      { id: 'stick_down', label: 'Analógico Baixo', shortLabel: 'A↓', defaultInput: 'lstick_down', category: 'stick' },
      { id: 'stick_left', label: 'Analógico Esq.', shortLabel: 'A←', defaultInput: 'lstick_left', category: 'stick' },
      { id: 'stick_right', label: 'Analógico Dir.', shortLabel: 'A→', defaultInput: 'lstick_right', category: 'stick' },
    ],
  },
  nds: {
    key: 'nds',
    title: 'Nintendo DS',
    subtitle: 'melonDS portátil com tela dupla, D-Pad e A/B/X/Y',
    accentColor: '#94A3B8',
    controls: [
      { id: 'btn_b', label: 'Botão B (Baixo)', shortLabel: 'B', defaultInput: 'btn_0', category: 'face' },
      { id: 'btn_a', label: 'Botão A (Direita)', shortLabel: 'A', defaultInput: 'btn_1', category: 'face' },
      { id: 'btn_y', label: 'Botão Y (Esquerda)', shortLabel: 'Y', defaultInput: 'btn_2', category: 'face' },
      { id: 'btn_x', label: 'Botão X (Topo)', shortLabel: 'X', defaultInput: 'btn_3', category: 'face' },
      { id: 'btn_l', label: 'Ombro L', shortLabel: 'L', defaultInput: 'btn_4', category: 'shoulder' },
      { id: 'btn_r', label: 'Ombro R', shortLabel: 'R', defaultInput: 'btn_5', category: 'shoulder' },
      { id: 'select', label: 'Select', shortLabel: 'SEL', defaultInput: 'btn_8', category: 'system' },
      { id: 'start', label: 'Start', shortLabel: 'STA', defaultInput: 'btn_9', category: 'system' },
      { id: 'dpad_up', label: 'D-Pad Cima', shortLabel: '↑', defaultInput: 'btn_12', secondaryDefault: 'lstick_up', category: 'dpad' },
      { id: 'dpad_down', label: 'D-Pad Baixo', shortLabel: '↓', defaultInput: 'btn_13', secondaryDefault: 'lstick_down', category: 'dpad' },
      { id: 'dpad_left', label: 'D-Pad Esq.', shortLabel: '←', defaultInput: 'btn_14', secondaryDefault: 'lstick_left', category: 'dpad' },
      { id: 'dpad_right', label: 'D-Pad Dir.', shortLabel: '→', defaultInput: 'btn_15', secondaryDefault: 'lstick_right', category: 'dpad' },
    ],
  },
  switch: {
    key: 'switch',
    title: 'Nintendo Switch Pro',
    subtitle: 'Layout Nintendo (B/A/Y/X) com ZL/ZR, −/+ e dois analógicos',
    accentColor: '#EF4444',
    controls: [
      { id: 'btn_b', label: 'Botão B (Baixo)', shortLabel: 'B', defaultInput: 'btn_0', category: 'face' },
      { id: 'btn_a', label: 'Botão A (Direita)', shortLabel: 'A', defaultInput: 'btn_1', category: 'face' },
      { id: 'btn_y', label: 'Botão Y (Esquerda)', shortLabel: 'Y', defaultInput: 'btn_2', category: 'face' },
      { id: 'btn_x', label: 'Botão X (Topo)', shortLabel: 'X', defaultInput: 'btn_3', category: 'face' },
      { id: 'l', label: 'L', shortLabel: 'L', defaultInput: 'btn_4', category: 'shoulder' },
      { id: 'r', label: 'R', shortLabel: 'R', defaultInput: 'btn_5', category: 'shoulder' },
      { id: 'zl', label: 'ZL', shortLabel: 'ZL', defaultInput: 'btn_6', category: 'shoulder' },
      { id: 'zr', label: 'ZR', shortLabel: 'ZR', defaultInput: 'btn_7', category: 'shoulder' },
      { id: 'minus', label: 'Menos (−)', shortLabel: '−', defaultInput: 'btn_8', category: 'system' },
      { id: 'plus', label: 'Mais (+)', shortLabel: '+', defaultInput: 'btn_9', category: 'system' },
      { id: 'dpad_up', label: 'D-Pad Cima', shortLabel: '↑', defaultInput: 'btn_12', category: 'dpad' },
      { id: 'dpad_down', label: 'D-Pad Baixo', shortLabel: '↓', defaultInput: 'btn_13', category: 'dpad' },
      { id: 'dpad_left', label: 'D-Pad Esq.', shortLabel: '←', defaultInput: 'btn_14', category: 'dpad' },
      { id: 'dpad_right', label: 'D-Pad Dir.', shortLabel: '→', defaultInput: 'btn_15', category: 'dpad' },
      { id: 'lstick_up', label: 'Stick Esq. Cima', shortLabel: 'L↑', defaultInput: 'lstick_up', category: 'stick' },
      { id: 'lstick_down', label: 'Stick Esq. Baixo', shortLabel: 'L↓', defaultInput: 'lstick_down', category: 'stick' },
      { id: 'lstick_left', label: 'Stick Esq. Esq.', shortLabel: 'L←', defaultInput: 'lstick_left', category: 'stick' },
      { id: 'lstick_right', label: 'Stick Esq. Dir.', shortLabel: 'L→', defaultInput: 'lstick_right', category: 'stick' },
    ],
  },
  xbox360: {
    key: 'xbox360',
    title: 'Xbox 360 (Xenia HID)',
    subtitle: 'XInput nativo com A/B/X/Y, LB/RB e LT/RT',
    accentColor: '#22C55E',
    controls: [
      { id: 'btn_a', label: 'Botão A', shortLabel: 'A', defaultInput: 'btn_0', category: 'face' },
      { id: 'btn_b', label: 'Botão B', shortLabel: 'B', defaultInput: 'btn_1', category: 'face' },
      { id: 'btn_x', label: 'Botão X', shortLabel: 'X', defaultInput: 'btn_2', category: 'face' },
      { id: 'btn_y', label: 'Botão Y', shortLabel: 'Y', defaultInput: 'btn_3', category: 'face' },
      { id: 'lb', label: 'LB', shortLabel: 'LB', defaultInput: 'btn_4', category: 'shoulder' },
      { id: 'rb', label: 'RB', shortLabel: 'RB', defaultInput: 'btn_5', category: 'shoulder' },
      { id: 'lt', label: 'LT', shortLabel: 'LT', defaultInput: 'btn_6', category: 'shoulder' },
      { id: 'rt', label: 'RT', shortLabel: 'RT', defaultInput: 'btn_7', category: 'shoulder' },
      { id: 'back', label: 'Back', shortLabel: 'BACK', defaultInput: 'btn_8', category: 'system' },
      { id: 'start', label: 'Start', shortLabel: 'STA', defaultInput: 'btn_9', category: 'system' },
      { id: 'dpad_up', label: 'D-Pad Cima', shortLabel: '↑', defaultInput: 'btn_12', category: 'dpad' },
      { id: 'dpad_down', label: 'D-Pad Baixo', shortLabel: '↓', defaultInput: 'btn_13', category: 'dpad' },
      { id: 'dpad_left', label: 'D-Pad Esq.', shortLabel: '←', defaultInput: 'btn_14', category: 'dpad' },
      { id: 'dpad_right', label: 'D-Pad Dir.', shortLabel: '→', defaultInput: 'btn_15', category: 'dpad' },
      { id: 'lstick_up', label: 'Stick Esq. Cima', shortLabel: 'L↑', defaultInput: 'lstick_up', category: 'stick' },
      { id: 'lstick_down', label: 'Stick Esq. Baixo', shortLabel: 'L↓', defaultInput: 'lstick_down', category: 'stick' },
      { id: 'lstick_left', label: 'Stick Esq. Esq.', shortLabel: 'L←', defaultInput: 'lstick_left', category: 'stick' },
      { id: 'lstick_right', label: 'Stick Esq. Dir.', shortLabel: 'L→', defaultInput: 'lstick_right', category: 'stick' },
    ],
  },
};

export function resolvePlatformKeyForGame(game?: GameTitle): PlatformMappingKey {
  if (!game) return 'wii_sideways';
  const hint = `${game.title} ${game.originalFormat} ${game.sourceFileName || ''}`.toLowerCase();
  const c: ConsolePlatform = game.console;

  if (c === 'GameCube / Wii') {
    const isGameCube =
      /(gamecube|gekko|dol|gcm|gcz)/.test(hint) && !/(wii|wbfs|rvz|broadway)/.test(hint);
    if (isGameCube) return 'gamecube';
    const isSideways =
      /(new[\s._-]*super[\s._-]*mario|super[\s._-]*mario[\s._-]*bros|mario[\s._-]*kart|donkey[\s._-]*kong|kirby|paper[\s._-]*mario|wario[\s._-]*land|mega[\s._-]*man|sonic|rayman|rhythm[\s._-]*heaven|muramasa|punch[\s._-]*out|klonoa)/i.test(
        hint
      );
    return isSideways ? 'wii_sideways' : 'wii_nunchuk';
  }
  if (c === 'PlayStation 1' || c === 'PlayStation 2' || c === 'PlayStation 3') {
    return 'playstation';
  }
  if (c === 'Nintendo 64') return 'n64';
  if (c === 'Mega Drive / Genesis' || c === 'Sega Saturn' || c === 'Master System / Game Gear' || c === 'Neo Geo' || c === 'Atari 2600 / 7800') {
    return 'megadrive';
  }
  if (c === 'PSP / Vita') return 'psp';
  if (c === 'Dreamcast') return 'dreamcast';
  if (c === 'Nintendo DS') return 'nds';
  if (c === 'Nintendo Switch') return 'switch';
  if (c === 'Xbox 360') return 'xbox360';
  return 'snes';
}

export type PhysicalPadBrand = 'playstation' | 'xbox' | 'nintendo' | 'generic';

export function detectPadBrand(idString: string): PhysicalPadBrand {
  const s = idString.toLowerCase();
  if (/(sony|dualshock|dualsense|ps4|ps5|wireless controller|054c)/.test(s)) {
    return 'playstation';
  }
  if (/(xbox|xinput|microsoft|045e)/.test(s)) {
    return 'xbox';
  }
  if (/(nintendo|switch|pro controller|joy-con|8bitdo|057e)/.test(s)) {
    return 'nintendo';
  }
  return 'generic';
}

export function formatPhysicalInputLabel(
  code: PhysicalInputCode,
  brand: PhysicalPadBrand = 'generic'
): string {
  const standard: Record<string, string> = {
    btn_0: brand === 'playstation' ? '✕ (Cruz)' : brand === 'nintendo' ? 'B' : brand === 'xbox' ? 'A' : 'Botão 0 (✕/A)',
    btn_1: brand === 'playstation' ? '○ (Círculo)' : brand === 'nintendo' ? 'A' : brand === 'xbox' ? 'B' : 'Botão 1 (○/B)',
    btn_2: brand === 'playstation' ? '□ (Quadrado)' : brand === 'nintendo' ? 'Y' : brand === 'xbox' ? 'X' : 'Botão 2 (□/X)',
    btn_3: brand === 'playstation' ? '△ (Triângulo)' : brand === 'nintendo' ? 'X' : brand === 'xbox' ? 'Y' : 'Botão 3 (△/Y)',
    btn_4: brand === 'playstation' ? 'L1' : brand === 'xbox' ? 'LB' : 'L1 / LB',
    btn_5: brand === 'playstation' ? 'R1' : brand === 'xbox' ? 'RB' : 'R1 / RB',
    btn_6: brand === 'playstation' ? 'L2' : brand === 'xbox' ? 'LT' : 'L2 / LT',
    btn_7: brand === 'playstation' ? 'R2' : brand === 'xbox' ? 'RT' : 'R2 / RT',
    btn_8: brand === 'playstation' ? 'Share' : brand === 'xbox' ? 'Back' : 'Select / −',
    btn_9: brand === 'playstation' ? 'Options' : 'Start / +',
    btn_10: 'L3 (Stick Esq.)',
    btn_11: 'R3 (Stick Dir.)',
    btn_12: 'D-Pad ↑',
    btn_13: 'D-Pad ↓',
    btn_14: 'D-Pad ←',
    btn_15: 'D-Pad →',
    btn_16: brand === 'playstation' ? 'Botão PS' : 'Guide / Home',
    lstick_up: 'Analógico Esq. ↑',
    lstick_down: 'Analógico Esq. ↓',
    lstick_left: 'Analógico Esq. ←',
    lstick_right: 'Analógico Esq. →',
    rstick_up: 'Analógico Dir. ↑',
    rstick_down: 'Analógico Dir. ↓',
    rstick_left: 'Analógico Dir. ←',
    rstick_right: 'Analógico Dir. →',
  };
  if (standard[code]) return standard[code];
  if (code.startsWith('raw_btn_')) {
    return `Botão HID #${code.replace('raw_btn_', '')}`;
  }
  if (code.startsWith('raw_axis_')) {
    return `Eixo HID ${code.replace('raw_axis_', '').replace('_', '')}`;
  }
  return code;
}

export function physicalInputToDolphinExpr(code: PhysicalInputCode): {
  sdl: string;
  xinput: string;
  raw: string;
} {
  switch (code) {
    case 'btn_0':
      return { sdl: '`South`', xinput: '`Button A`', raw: '`Button 0` | `Button 2`' };
    case 'btn_1':
      return { sdl: '`East`', xinput: '`Button B`', raw: '`Button 1`' };
    case 'btn_2':
      return { sdl: '`West`', xinput: '`Button X`', raw: '`Button 3`' };
    case 'btn_3':
      return { sdl: '`North`', xinput: '`Button Y`', raw: '`Button 0`' };
    case 'btn_4':
      return { sdl: '`Shoulder L`', xinput: '`Shoulder L`', raw: '`Button 4`' };
    case 'btn_5':
      return { sdl: '`Shoulder R`', xinput: '`Shoulder R`', raw: '`Button 5`' };
    case 'btn_6':
      return { sdl: '`Trigger L`', xinput: '`Trigger L`', raw: '`Button 6`' };
    case 'btn_7':
      return { sdl: '`Trigger R`', xinput: '`Trigger R`', raw: '`Button 7`' };
    case 'btn_8':
      return { sdl: '`Back`', xinput: '`Back`', raw: '`Button 8`' };
    case 'btn_9':
      return { sdl: '`Start`', xinput: '`Start`', raw: '`Button 9`' };
    case 'btn_10':
      return { sdl: '`Thumb L`', xinput: '`Thumb L`', raw: '`Button 10`' };
    case 'btn_11':
      return { sdl: '`Thumb R`', xinput: '`Thumb R`', raw: '`Button 11`' };
    case 'btn_12':
      return { sdl: '`Pad N`', xinput: '`Pad N`', raw: '`Hat 0 N`' };
    case 'btn_13':
      return { sdl: '`Pad S`', xinput: '`Pad S`', raw: '`Hat 0 S`' };
    case 'btn_14':
      return { sdl: '`Pad W`', xinput: '`Pad W`', raw: '`Hat 0 W`' };
    case 'btn_15':
      return { sdl: '`Pad E`', xinput: '`Pad E`', raw: '`Hat 0 E`' };
    case 'btn_16':
      return { sdl: '`Guide`', xinput: '`Guide`', raw: '`Button 12`' };
    case 'lstick_up':
      return { sdl: '`Left Y+`', xinput: '`Left Y+`', raw: '`Axis 1-`' };
    case 'lstick_down':
      return { sdl: '`Left Y-`', xinput: '`Left Y-`', raw: '`Axis 1+`' };
    case 'lstick_left':
      return { sdl: '`Left X-`', xinput: '`Left X-`', raw: '`Axis 0-`' };
    case 'lstick_right':
      return { sdl: '`Left X+`', xinput: '`Left X+`', raw: '`Axis 0+`' };
    case 'rstick_up':
      return { sdl: '`Right Y+`', xinput: '`Right Y+`', raw: '`Axis 3-`' };
    case 'rstick_down':
      return { sdl: '`Right Y-`', xinput: '`Right Y-`', raw: '`Axis 3+`' };
    case 'rstick_left':
      return { sdl: '`Right X-`', xinput: '`Right X-`', raw: '`Axis 2-`' };
    case 'rstick_right':
      return { sdl: '`Right X+`', xinput: '`Right X+`', raw: '`Axis 2+`' };
    default: {
      if (code.startsWith('raw_btn_')) {
        const idx = code.replace('raw_btn_', '');
        return { sdl: `\`Button ${idx}\``, xinput: `\`Button ${idx}\``, raw: `\`Button ${idx}\`` };
      }
      if (code.startsWith('raw_axis_')) {
        const rest = code.replace('raw_axis_', '').replace('_', '');
        return { sdl: `\`Axis ${rest}\``, xinput: `\`Axis ${rest}\``, raw: `\`Axis ${rest}\`` };
      }
      return { sdl: '`South`', xinput: '`Button A`', raw: '`Button 0`' };
    }
  }
}

export function physicalInputToSdlName(code: PhysicalInputCode): string {
  const map: Record<string, string> = {
    btn_0: 'A',
    btn_1: 'B',
    btn_2: 'X',
    btn_3: 'Y',
    btn_4: 'LeftShoulder',
    btn_5: 'RightShoulder',
    btn_6: 'LeftTrigger',
    btn_7: 'RightTrigger',
    btn_8: 'Back',
    btn_9: 'Start',
    btn_10: 'LeftStick',
    btn_11: 'RightStick',
    btn_12: 'DPadUp',
    btn_13: 'DPadDown',
    btn_14: 'DPadLeft',
    btn_15: 'DPadRight',
    btn_16: 'Guide',
    lstick_up: '-LeftY',
    lstick_down: '+LeftY',
    lstick_left: '-LeftX',
    lstick_right: '+LeftX',
    rstick_up: '-RightY',
    rstick_down: '+RightY',
    rstick_left: '-RightX',
    rstick_right: '+RightX',
  };
  return map[code] ?? 'A';
}
