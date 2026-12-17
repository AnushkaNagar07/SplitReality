import type { PastelAccent } from '@shared/types';

export const CROSSROADS_PALETTE = {
  warmOffWhite: '#FAF7F2',
  pastelPink: '#FADADD',
  warmPeach: '#FDE4CF',
  softCream: '#F1F0EA',
  mintAqua: '#BEE3DB',
  periwinkleBlue: '#D0DDFB',
  entrySand: '#EED8C4',
  plumInk: '#241427',
  plumMuted: '#4F3752',
  mauveMist: '#8B6F8E',
} as const;

export interface PathColorSpec {
  name: string;
  roadHex: string;
  edgeHex: string;
  glowHex: string;
  badgeBg: string;
  badgeBorder: string;
}

const PATH_SPECS = {
  pink: {
    name: 'Pastel Pink',
    roadHex: '#FADADD',
    edgeHex: '#DFB7BE',
    glowHex: '#FCE8EA',
    badgeBg: 'rgba(250, 218, 221, 0.74)',
    badgeBorder: 'rgba(213, 152, 162, 0.58)',
  },
  peach: {
    name: 'Warm Peach',
    roadHex: '#FDE4CF',
    edgeHex: '#DFBFA2',
    glowHex: '#FEF1E5',
    badgeBg: 'rgba(253, 228, 207, 0.76)',
    badgeBorder: 'rgba(214, 174, 136, 0.58)',
  },
  cream: {
    name: 'Soft Cream',
    roadHex: '#F1F0EA',
    edgeHex: '#CECBBF',
    glowHex: '#FAF7F2',
    badgeBg: 'rgba(241, 240, 234, 0.80)',
    badgeBorder: 'rgba(182, 176, 163, 0.58)',
  },
  mint: {
    name: 'Mint Aqua',
    roadHex: '#BEE3DB',
    edgeHex: '#9AC5BB',
    glowHex: '#D8F1EB',
    badgeBg: 'rgba(190, 227, 219, 0.74)',
    badgeBorder: 'rgba(124, 177, 166, 0.58)',
  },
  periwinkle: {
    name: 'Periwinkle Blue',
    roadHex: '#D0DDFB',
    edgeHex: '#AABBE2',
    glowHex: '#E4EDFD',
    badgeBg: 'rgba(208, 221, 251, 0.76)',
    badgeBorder: 'rgba(136, 157, 212, 0.58)',
  },
} satisfies Record<string, PathColorSpec>;

export const CROSSROADS_PATH_COLORS: PathColorSpec[] = [
  PATH_SPECS.pink,
  PATH_SPECS.peach,
  PATH_SPECS.cream,
  PATH_SPECS.mint,
  PATH_SPECS.periwinkle,
];

/**
 * Returns the ordered pastel road palette:
 * - For 4 realities (matching the reference crossroads): Pink, Peach, Mint, Periwinkle.
 * - For 5 realities: Pink, Peach, Soft Cream, Mint, Periwinkle.
 */
export function getPathColorSpec(index: number, totalCount = 4): PathColorSpec {
  if (totalCount === 4) {
    const fourOrder = [PATH_SPECS.pink, PATH_SPECS.peach, PATH_SPECS.mint, PATH_SPECS.periwinkle];
    return fourOrder[((index % 4) + 4) % 4];
  }
  return CROSSROADS_PATH_COLORS[
    ((index % CROSSROADS_PATH_COLORS.length) + CROSSROADS_PATH_COLORS.length) %
      CROSSROADS_PATH_COLORS.length
  ];
}

export interface RealityVisualTheme {
  roadHex: string;
  roadEdgeHex: string;
  glowHex: string;
  roomBackdropHex: string;
  roomSecondaryHex: string;
  badgeBg: string;
  badgeBorder: string;
}

const ACCENT_THEME_MAP: Record<PastelAccent, RealityVisualTheme> = {
  blush: {
    roadHex: '#FADADD',
    roadEdgeHex: '#E8B8C0',
    glowHex: '#F9C5CE',
    roomBackdropHex: '#FDF2F4',
    roomSecondaryHex: '#FADADD',
    badgeBg: 'rgba(250, 218, 221, 0.55)',
    badgeBorder: 'rgba(229, 152, 166, 0.5)',
  },
  powder: {
    roadHex: '#BEE3DB',
    roadEdgeHex: '#93C4BA',
    glowHex: '#B6E0D7',
    roomBackdropHex: '#F1F8F6',
    roomSecondaryHex: '#BEE3DB',
    badgeBg: 'rgba(190, 227, 219, 0.55)',
    badgeBorder: 'rgba(110, 169, 180, 0.5)',
  },
  mint: {
    roadHex: '#D6EDE6',
    roadEdgeHex: '#A2C9BE',
    glowHex: '#BEE3DB',
    roomBackdropHex: '#F2F8F5',
    roomSecondaryHex: '#D6EDE6',
    badgeBg: 'rgba(214, 237, 230, 0.6)',
    badgeBorder: 'rgba(118, 166, 151, 0.5)',
  },
  periwinkle: {
    roadHex: '#D0DDFB',
    roadEdgeHex: '#A3B6E8',
    glowHex: '#C5D5FA',
    roomBackdropHex: '#F2F5FD',
    roomSecondaryHex: '#D0DDFB',
    badgeBg: 'rgba(208, 221, 251, 0.6)',
    badgeBorder: 'rgba(127, 148, 216, 0.5)',
  },
  rose: {
    roadHex: '#FAD2E1',
    roadEdgeHex: '#DFA7BD',
    glowHex: '#F7C4D8',
    roomBackdropHex: '#FDF1F6',
    roomSecondaryHex: '#FAD2E1',
    badgeBg: 'rgba(250, 210, 225, 0.6)',
    badgeBorder: 'rgba(206, 123, 157, 0.5)',
  },
  lavender: {
    roadHex: '#E8E0EE',
    roadEdgeHex: '#C5B4D1',
    glowHex: '#DED3E8',
    roomBackdropHex: '#F6F3F9',
    roomSecondaryHex: '#E8E0EE',
    badgeBg: 'rgba(232, 224, 238, 0.65)',
    badgeBorder: 'rgba(145, 118, 150, 0.5)',
  },
};

export function getRealityVisualTheme(accent: PastelAccent | undefined): RealityVisualTheme {
  if (!accent || !(accent in ACCENT_THEME_MAP)) {
    return ACCENT_THEME_MAP.periwinkle;
  }
  return ACCENT_THEME_MAP[accent];
}

export interface RoomAtmosphereSpec {
  pathNumber: number;
  pathLabel: string;
  atmosphereName: string;
  dotHex: string;
  bubbleBg: string;
  bubbleBorder: string;
  hourglassColor: string;
  branchLinkColor: string;
  objectPosition: string;
  imageFilter: string;
  skyWash: string;
  horizonGlow: string;
  fallbackHex: string;
}

const ROOM_PATH_ATMOSPHERES: [
  RoomAtmosphereSpec,
  RoomAtmosphereSpec,
  RoomAtmosphereSpec,
  RoomAtmosphereSpec,
] = [
  {
    pathNumber: 1,
    pathLabel: 'PATH 01',
    atmosphereName: 'Dusty rose sunrise',
    dotHex: '#DE8FA3',
    bubbleBg: 'rgba(232, 184, 196, 0.56)',
    bubbleBorder: 'rgba(196, 134, 150, 0.44)',
    hourglassColor: '#A45D71',
    branchLinkColor: '#8C4B5E',
    objectPosition: '14% 54%',
    imageFilter: 'brightness(0.97) contrast(1.04) saturate(1.14) hue-rotate(-14deg)',
    skyWash:
      'linear-gradient(180deg, rgba(232, 184, 196, 0.24) 0%, rgba(250, 218, 221, 0.14) 44%, transparent 100%)',
    horizonGlow:
      'radial-gradient(circle at 20% 46%, rgba(250, 218, 221, 0.5) 0%, rgba(232, 184, 196, 0.22) 28%, transparent 56%)',
    fallbackHex: '#F8EAEE',
  },
  {
    pathNumber: 2,
    pathLabel: 'PATH 02',
    atmosphereName: 'Warm peach sunset',
    dotHex: '#E79F7B',
    bubbleBg: 'rgba(245, 207, 173, 0.64)',
    bubbleBorder: 'rgba(210, 152, 114, 0.44)',
    hourglassColor: '#B36B52',
    branchLinkColor: '#985842',
    objectPosition: '20% 55%',
    imageFilter: 'brightness(0.98) contrast(1.06) saturate(1.22) sepia(0.14) hue-rotate(-5deg)',
    skyWash:
      'linear-gradient(180deg, rgba(245, 207, 173, 0.22) 0%, rgba(253, 228, 207, 0.14) 44%, transparent 100%)',
    horizonGlow:
      'radial-gradient(circle at 24% 46%, rgba(255, 240, 208, 0.52) 0%, rgba(245, 207, 173, 0.26) 28%, transparent 56%)',
    fallbackHex: '#FAF0E6',
  },
  {
    pathNumber: 3,
    pathLabel: 'PATH 03',
    atmosphereName: 'Misty sage-green valley',
    dotHex: '#79BAA9',
    bubbleBg: 'rgba(190, 227, 219, 0.64)',
    bubbleBorder: 'rgba(118, 170, 158, 0.45)',
    hourglassColor: '#4D867A',
    branchLinkColor: '#3E7267',
    objectPosition: '76% 58%',
    imageFilter: 'brightness(0.96) contrast(1.03) saturate(0.92) hue-rotate(24deg)',
    skyWash:
      'linear-gradient(180deg, rgba(190, 227, 219, 0.28) 0%, rgba(181, 191, 152, 0.18) 48%, transparent 100%)',
    horizonGlow:
      'radial-gradient(ellipse 68% 44% at 48% 54%, rgba(226, 242, 236, 0.44) 0%, rgba(190, 227, 219, 0.2) 38%, transparent 66%)',
    fallbackHex: '#EDF5F2',
  },
  {
    pathNumber: 4,
    pathLabel: 'PATH 04',
    atmosphereName: 'Lavender twilight',
    dotHex: '#939FE0',
    bubbleBg: 'rgba(199, 208, 240, 0.66)',
    bubbleBorder: 'rgba(134, 148, 202, 0.46)',
    hourglassColor: '#6570A8',
    branchLinkColor: '#545E92',
    objectPosition: '88% 48%',
    imageFilter: 'brightness(0.84) contrast(1.08) saturate(0.9) hue-rotate(-38deg)',
    skyWash:
      'linear-gradient(180deg, rgba(78, 64, 118, 0.3) 0%, rgba(199, 208, 240, 0.24) 48%, rgba(44, 34, 68, 0.14) 100%)',
    horizonGlow:
      'radial-gradient(ellipse 68% 42% at 62% 38%, rgba(199, 208, 240, 0.42) 0%, rgba(166, 164, 214, 0.22) 38%, transparent 68%)',
    fallbackHex: '#ECEFF9',
  },
];

/**
 * Resolves one of the four Conversation Room landscapes & colour treatments
 * matching the crossroads path order (01 Dusty rose, 02 Warm peach, 03 Sage mint, 04 Lavender twilight).
 */
export function getRoomAtmosphereSpec(
  realityNumber?: number,
  accentTheme?: PastelAccent
): RoomAtmosphereSpec {
  if (typeof realityNumber === 'number' && realityNumber >= 1) {
    return ROOM_PATH_ATMOSPHERES[(realityNumber - 1) % 4];
  }
  switch (accentTheme) {
    case 'blush':
    case 'rose':
      return ROOM_PATH_ATMOSPHERES[0];
    case 'powder':
      return ROOM_PATH_ATMOSPHERES[1];
    case 'mint':
      return ROOM_PATH_ATMOSPHERES[2];
    case 'lavender':
    case 'periwinkle':
    default:
      return ROOM_PATH_ATMOSPHERES[3];
  }
}
