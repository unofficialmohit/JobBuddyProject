/**
 * The colours to choose from besides green, in the order of the Theme screen. Each has the same steps as a phone's
 * palette (`STEPS` in tones.ts), light to dark and about as light as each other, so every one of them is readable. One
 * step is also the colour of the app's icon (`paletteLook` in look.ts): android/app/src/main/res/values/palettes.xml.
 */
export const palettes = {
  teal: '#f1fdff #d6f7fc #a1ecf7 #31c4d7 #00aec0 #0297a7 #018392 #026e7a #01515a #00393f #012126',
  sky: '#f8fdfe #e1f4fb #bde8f7 #65d0f4 #3dadcf #1d97b9 #0284a3 #026e89 #015368 #013948 #01222c',
  mint: '#f8fdfb #e2f5ed #c5f1df #7ee9c3 #46b591 #2a9f7c #028c6a #017558 #015842 #003d2c #00251a',
  lime: '#fafdf7 #e9f5df #d6f0bd #a7e954 #7db138 #689b1a #588801 #497101 #365501 #243b00 #142400',
  olive: '#f7fee3 #edf4da #d9e6ad #aabc55 #95a63e #809125 #6f7e03 #5c6902 #444e02 #2f3601 #1b2000',
  yellow: '#fdfcf7 #f5f1dd #f3eabd #f6d73c #b59e2c #9f8804 #8b7702 #746300 #574a00 #3c3201 #251e00',
  gold: '#fffaf1 #fcefd7 #f8dda7 #e1ab23 #c99600 #ae8208 #987105 #7f5e03 #5e4503 #432f00 #281b00',
  peach: '#fefbf8 #fbede3 #fcddc7 #f9c197 #cd8e5e #b67949 #a36737 #8d5321 #6c3d13 #4b290c #2f1805',
  orange: '#fefaf8 #feeee5 #ffd8c4 #ff9a63 #f57c33 #dd6612 #c35703 #a34804 #7a3402 #572301 #361300',
  brown: '#fefbfa #f7eee9 #f0dbcf #d5aa90 #be947b #a87f67 #956d55 #805942 #61422f #432d1f #291a11',
  red: '#fefaf9 #feedec #fed6d4 #ff9693 #ff7072 #e9575c #d3434a #bb2a37 #97001f #6c0113 #440009',
  pink: '#fefafb #ffecf4 #ffd4e7 #fe90c6 #f96bb6 #e155a1 #cb408e #b3277a #8f025d #660141 #400027',
  magenta: '#fffafe #ffe8fb #ffcdf8 #fa7eee #e167d6 #c950bf #b53cac #9e2296 #791373 #550c50 #350532',
  purple: '#fdfaff #f7edfe #efd7ff #d99aff #c97ef4 #b369dd #a056c9 #8b41b2 #6f2194 #550176 #35014b',
  indigo: '#fafafe #eff0fe #dbddfe #ababff #9592fe #8179f5 #7066e1 #5e51c9 #4733aa #34158f #210066',
  blue: '#f8fbfe #e6f2ff #c9e2fe #73b8ff #42a2fc #278ce5 #037ad0 #0465af #014b83 #00345e #001e3b',
  gray: '#f8fbff #e8f2fd #d7e1eb #abb4bf #969fa9 #818a94 #6f7881 #5c646d #424a53 #2c333b #171e26',
} as const;

export type PaletteName = keyof typeof palettes;
export const paletteNames = Object.keys(palettes) as PaletteName[];

/** Too light for white words. Buttons, icon and splash show the fourth step itself, with dark words and logo on it. */
const bright: PaletteName[] = ['sky', 'mint', 'lime', 'yellow', 'peach'];
export const isBright = (name: PaletteName) => bright.includes(name);
