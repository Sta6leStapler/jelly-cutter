import { JellyColor } from '../core/types';

export interface JellyTheme {
  readonly label: string;
  readonly fill: string;
  readonly light: string;
  readonly dark: string;
  readonly cheek: string;
  readonly warpFill: string;
  readonly warpStroke: string;
}

export const JELLY_THEMES: Record<JellyColor, JellyTheme> = {
  pink: {
    label: 'ピンク',
    fill: '#FF6B9D',
    light: '#FFB3CE',
    dark: '#C9386B',
    cheek: '#FF3D7F',
    warpFill: 'rgba(255, 107, 157, 0.26)',
    warpStroke: '#FF4F8B',
  },
  cyan: {
    label: 'みずいろ',
    fill: '#38BDF8',
    light: '#A5E3FF',
    dark: '#0284C7',
    cheek: '#FF8FB3',
    warpFill: 'rgba(56, 189, 248, 0.26)',
    warpStroke: '#0EA5E9',
  },
  lime: {
    label: 'きみどり',
    fill: '#7ED957',
    light: '#C6F5A8',
    dark: '#3D9920',
    cheek: '#FF94A8',
    warpFill: 'rgba(126, 217, 87, 0.26)',
    warpStroke: '#52B82E',
  },
  amber: {
    label: 'オレンジ',
    fill: '#FFB703',
    light: '#FFE28A',
    dark: '#D47B00',
    cheek: '#FF6B6B',
    warpFill: 'rgba(255, 183, 3, 0.26)',
    warpStroke: '#F59E0B',
  },
  violet: {
    label: 'むらさき',
    fill: '#A78BFA',
    light: '#DDD0FF',
    dark: '#6D42D9',
    cheek: '#FF85B3',
    warpFill: 'rgba(167, 139, 250, 0.26)',
    warpStroke: '#8B5CF6',
  },
};

export const BOARD_COLORS = {
  bg: '#FFF6EB',
  floorA: '#FFFBF5',
  floorB: '#F6EDE0',
  floorBorder: '#EADBC8',
  wallTop: '#545873',
  wallSide: '#393C52',
  wallHighlight: '#6C7191',
  valleyDeep: '#232742',
  valleyAbyss: '#1A1D33',
  valleyRim: '#3E446B',
  valleyStripe: 'rgba(129, 140, 248, 0.14)',
  anyWarpFill: 'rgba(139, 92, 246, 0.18)',
  anyWarpStroke: '#7C3AED',
  playerBody: '#FFFDF9',
  playerOutline: '#383B53',
  playerAccent: '#FF6B6B',
  playerCheek: '#FFA3B5',
} as const;
