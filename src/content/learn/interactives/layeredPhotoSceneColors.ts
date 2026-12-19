/** Colors for the exposure scene. Ground runs from the front grass back to the mountains. */
export const layeredPhotoSceneColors = {
  sky: {
    top: '#609BC0',
    middle: '#DDAE9B',
    horizon: '#F4C18F',
    haze: '#F3CBA0',
  },
  cloud: '#F4DCC5',
  cloudShade: '#E8CDB6',
  cloudLight: '#F8E8D6',
  sun: '#FFE4A8',
  sunCore: '#FFFDF8',

  ground: {
    foreground: '#354E3F',
    near: '#496451',
    mid: '#547C76',
    distant: '#4D8197',
    far: '#9BAEAD',
  },
  groundShade: {
    foreground: '#2E4538',
    near: '#3F5848',
    mid: '#4A706A',
    distant: '#42748A',
    far: '#8EA3A2',
  },
  groundLight: {
    near: '#54725C',
    mid: '#5E8880',
    distant: '#5A8DA0',
    far: '#A8B8B6',
  },

  nearBushes: '#294C3F',
  nearBushesShade: '#203B35',
  nearBushesLight: '#345A4A',

  waterfallCliff: '#3A4038',
  waterfallCliffLip: '#4C5348',
  waterfallCliffShade: '#2A302C',
  lakeRock: '#5A6156',
  lakeRockShade: '#3A4038',
  lakeRockLight: '#747C70',
  waterfallSheet: {
    edge: '#83B8C5',
    bright: '#E8F7F7',
    mid: '#A9D4DC',
    foam: '#F5FCFA',
    deep: '#79AEBB',
  },
  waterfallPool: {
    top: '#A9D5D8',
    bottom: '#527F86',
  },
  waterfallPoolShadow: '#263F42',
  waterfallPoolRipple: '#D8F0E9',
  waterfallRibbonShade: '#78AEBB',
  waterfallRibbonBright: '#F4FBF8',
  waterfallStreak: '#FFFFFF',
  waterfallStreakSoft: '#DDF4F2',
  waterfallSplash: '#F3FBF7',
  waterfallSplashSoft: '#E8F7F4',
  waterfallSplashDot: '#F4FBF8',

  distantTrunks: '#34596A',
  distantTrees: '#356B78',
  distantTreesShade: '#2E5C68',

  midTree: '#496A63',
  midTreeShade: '#44615b',
  midTreeLight: '#54786E',
  midTrunk: '#72583D',

  cottageWall: '#263B43',
  cottageRoof: '#87634A',
  cottageRoofShade: '#74543E',
  cottageShadow: '#1C2C32',

  birds: '#263D49',

  person: '#1D3038',
  personShadow: '#172B2860',

  focusMark: '#ffffff',
  focusMarkLocked: '#00ff00',
  focusMarkFailed: '#ff3b30',
  focusMarkShadow: 'rgb(20 35 35 / 0.75)',
} as const;
