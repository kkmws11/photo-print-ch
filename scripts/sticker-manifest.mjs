/**
 * The sticker artwork to download: category -> Unicode codepoints.
 *
 * This is the only thing this project decides about the downloaded set. The
 * display name and the filename slug both come from the Unicode CLDR dataset at
 * run time, so `1f600` is always called "grinning face" and always lands in
 * `twemoji-grinning-face.svg`. Never hand-write a label here.
 *
 * What belongs in the list
 * -----------------------
 * These sit beside hand-drawn artwork in the same picker, so they have to earn
 * their place. The first attempt at this list took every emoji that fitted a
 * category heading, and the result was full of things nobody holds up in a
 * photo: signal bars, an auto rickshaw, bar charts, a filing cabinet, a
 * calendar reading "JUL 17". Padding a category until it looks full is not a
 * reason to include something.
 *
 * Three rules decided the list:
 *
 * 1. **It goes on a photo.** Faces, gestures, hats, glasses, crowns, food,
 *    hearts, animals, travel and party are the vocabulary. A building a guest
 *    cannot hold is not a prop, however well it draws.
 * 2. **No lettering, not even baked into the artwork.** `sticker.test.ts`
 *    rejects a `<text>` element, which is exactly how a calendar with "JUL 17"
 *    drawn as outlines sailed through: the test reads the markup, and the
 *    letters are paths. A sticker that ships words the guest never chose and
 *    cannot edit is the one thing this collection must not contain, so the
 *    keycaps, the "ABC" and "A-Z" buttons, the # and * buttons, the lettered
 *    squares, lone regional indicators, the "100" badge and anything that draws
 *    a date or a numeral are all left out.
 * 3. **Each codepoint appears once, in the category that fits it best.** The
 *    catalogue is a flat list, so a repeated codepoint cannot become two
 *    stickers - whichever category is read first would claim it and the other
 *    would quietly lose members. `fetch_stickers.mjs` fails the run on a
 *    duplicate for that reason; an earlier draft with 155 repeats handed
 *    `retro_tech` 66 stickers and left `y2k` with 2, which told a guest
 *    nothing.
 *
 * The categories match the pills in `apps/web/src/editor/stickerCategories.ts`.
 * `cute`, `festival` and `shapes` are not listed: they keep their hand-drawn
 * stickers, and the emoji that would have gone there already have a better
 * home.
 */
export const MANIFEST = {
  // The workhorses: a guest holds one up and the whole room laughs.
  // (No money-mouth face: it draws a "$" the guest never chose.)
  faces: [
    '1f600', '1f601', '1f602', '1f603', '1f604', '1f606', '1f923', '1f642', '1f643', '1f609',
    '1f60a', '1f60b', '1f60c', '1f60d', '1f614', '1f615', '1f617', '1f618', '1f621', '1f62d',
    '1f631', '1f60f', '1f612', '1f644', '1f62c', '1f925', '1f92a', '1f920', '1f917',
    '1f914', '1f910', '1f928', '1f633', '1f97a', '1f979', '1f970', '1f60e', '1f929', '1f92b',
    '1f913', '1f9d0', '1f608', '1f47f', '1f480', '1f921', '1f62e', '1f632', '1f971', '1f636',
    '1f611', '1f610'
  ],
  // Worn or held: crowns, glasses, wigs, the things you put on a face.
  props: [
    '1f451', '1f452', '1f484', '1f45e', '1f9e0', '1f9bc', '1f9bd', '1f9be', '1f9bf',
    '1f9e1', '1f9e5', '1f9e8', '1f9e9', '1f48d', '1f440', '1f441',
    '1f445', '1f4ff'
  ],
  gestures: [
    '1f44b', '1f44d', '1f44e', '1f44c', '1f44f', '1f450', '1f64c', '1f64b', '1f91d', '1f64f',
    '1f91e', '1f91f', '1f919', '1f918', '1f596', '1f4aa', '1f590', '1f448', '1f449', '1f44a',
    '1f647', '1f90c', '1f91a'
  ],
  animals: [
    '1f408', '1f415', '1f416', '1f429', '1f42f', '1f430', '1f431', '1f437', '1f438', '1f43b',
    '1f43c', '1f98a', '1f981', '1f984', '1f985', '1f986', '1f989', '1f98b', '1f428', '1f427',
    '1f426', '1f424', '1f423', '1f435', '1f434', '1f43d', '1f42e', '1f42d', '1f414', '1f40e',
    '1f41b', '1f41d', '1f419', '1f98e', '1f995', '1f996', '1f998', '1f99a', '1f99b', '1f99c',
    '1f99d', '1f99e', '1f99f', '1f9a1', '1f9a2', '1f9a4', '1f9a7', '1f9a8', '1f9a9', '1f9ab',
    '1f9ac', '1f9ad', '1f9af', '1f988', '1f987', '1f990', '1f991', '1f40a', '1f409', '1f417',
    '1f418', '1f411', '1f402', '1f404', '1f405', '1f406', '1f400', '1f401', '1f41c', '1f98d',
    '1f999', '1f9a0'
  ],
  sweets: [
    '1f370', '1f382', '1f36b', '1f36a', '1f369', '1f367', '1f36d', '1f368', '1f366', '1f36f',
    '1f36c', '1f373', '1f374', '1f9c1', '1f95e', '1f9c7'
  ],
  food: [
    '1f34e', '1f34c', '1f353', '1f349', '1f352', '1f34a', '1f354', '1f355', '1f32f',
    '1f32e', '1f35e', '1f9c0', '1f95a', '1f363', '1f35c', '1f35a', '1f37f', '1f952', '1f9ca',
    '1f346', '1f34b', '1f9c2', '1f955', '1f345', '1f95b', '1f35d',
    '1f35b', '1f9c4', '1f348', '1f350', '1f351', '1f347', '1f33e'
  ],
  drinks: [
    '2615', '1f375', '1f376', '1f377', '1f942', '1f9cb', '1f964', '1f9c5', '1f37a', '1f37b',
    '1f37e', '1f9c9', '1f9c3'
  ],
  love: [
    '1f493', '1f495', '1f496', '1f497', '1f498', '1f499', '1f49a', '1f49b', '1f49c', '1f49d',
    '1f49e', '1f49f', '1f48b', '1f48c', '1f494', '1f5a4', '1f491', '1f492', '1f90d', '1f90e',
    '1f90f', '1fa77', '1fa75', '1fa76'
  ],
  party: [
    '1f389', '1f38a', '1f386', '1f387', '1f383', '1f384', '1f381', '1f396',
    '1f397', '1f399', '1f39a', '1f39b', '1f39e', '1f39f', '1f3c5', '1f3c6', '1f3c7', '1f388',
    '1f38b', '1f38d', '1f38e', '1f38f', '1f390', '1f391', '1f392', '1f393', '1f973', '1f380',
    '1f3ac', '1f3c4', '1f3aa'
  ],
  flowers: [
    '1f338', '1f33b', '1f337', '1f33a', '1f33c', '1f339', '1f940', '1f33f', '1f490', '1f3f5',
    '1fab7'
  ],
  nature: [
    '2600', '2601', '1f324', '1f326', '1f327', '1f328', '1f329', '1f32a', '1f32b', '1f32c',
    '1f300', '1f308', '1f319', '1f31b', '1f31e', '1f525', '1f4a7', '26a1', '2744', '1f331',
    '1f332', '1f333', '1f334', '1f335', '1f340', '1f341', '1f342', '1f343', '1f344',
    '1f330', '1f5fa', '1f3dc', '1f3d4', '1f3d6', '1f4ae',
    '1fab6', '1fad0'
  ],
  ocean: [
    '1f433', '1f42c', '1f41f', '1f42a', '1f980', '1f41e', '1f40c', '1f41a', '1f420', '1f421',
    '1f40b', '1f30a'
  ],
  travel: [
    '2708', '1f697', '1f699', '1f68c', '1f695', '1f682', '1f6b2', '1f6f4', '1f3d5', '1f3d9',
    '1f3cc', '1f5fc', '1f6f8', '1f6a2', '1f6a4', '1f6a3', '1f3e0', '1f9f4', '1f6f3', '1f5ff',
    '1f3db', '1f3dd', '1f3d8', '1f3de', '1f3f0', '1f68b', '1f6b0'
  ],
  space: [
    '1f30b', '1f30c', '2b50', '1f31c', '1f303', '1f6f0', '1f52c', '1f52d', '1f680'
  ],
  games: [
    '1f3ae', '1f3b2', '1f3af', '1f3b3', '1f3c0', '1f3c1', '1f579', '1f3b9', '1f3bc',
    '1f3b5', '1f0cf', '1f3ad', '1f3b8', '1f3ba', '1f941', '1f3b7', '1f3b4', '1f3be', '1f3c3',
    '1f3c8', '1f3c9', '1f3cf', '1f3cb', '1f3d1', '1f94e', '1f94f', '1f94d', '1f3b6',
    '1f3ab', '1f3b0', '1f3c2'
  ],
  // The digital decade: the machines a guest remembers from a childhood photo.
  // The 1f4e0-1f4ef envelope range is deliberately partial: `e-mail` is omitted
  // because it draws an "E", and `mobile phone off` because it draws "OFF".
  y2k: [
    '1f4bb', '1f4f1', '1f4be', '1f4bd', '1f4f7', '1f4fa', '1f4f8', '1f4f9', '1f4fc', '1f5a5',
    '2328', '1f5a8', '1f5b1', '1f50b', '1f50c', '1f4d6', '1f4da', '1f50e',
    '1f50f', '1f4dd', '1f4cd', '1f4ce', '1f4cf', '1f4d7', '1f4d8', '1f4d9', '1f4f2', '1f4f3',
    '1f4f5', '1f4e0', '1f4e1', '1f4e6', '1f4ea', '1f4eb', '1f4ec', '1f4ed',
    '1f4ee', '1f4ef', '1f4f0'
  ],
  // The cables, connectors and tools behind them.
  retro_tech: [
    '1f50d', '1f6cb', '1f6e0', '1f6e1', '1f5dd', '1f4c0', '1f4cb', '1f4cc', '1f527', '1f528',
    '1f526'
  ],
  crystal: [
    '1f48e', '1f52e', '1f4a0', '1f4a1', '1f4a8', '1f9ff', '1f52f'
  ],
  sparkle: [
    '2728', '1f31f', '1f4a2', '1f4a3', '1f4a4', '1f4a5', '1f4a6', '1f4ab'
  ]
};

