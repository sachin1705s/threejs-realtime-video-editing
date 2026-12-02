// City looks. Each style carries three texts:
//  - `forge`  SANA edit instruction that repaints the opening frame into EdenLive's reference.
//  - `prompt` EdenLive scene description used while you play.
//  - `filter` SANA edit instruction used when SANA itself is the live renderer.
// plus `morphs`: live prompt swaps (EdenLive `set_prompt`, or SANA `set_prompt`).
//
// SANA prompts follow its "scene transform" recipe: name the medium, rebuild the object
// inventory in it with 2–4 concrete details and the medium's artifacts, then preserve
// composition and motion. One edit per prompt; short beats long.

export interface CityStyle {
  id: string;
  name: string;
  tagline: string;
  accent: string;
  forge: string;
  prompt: string;
  filter: string;
  morphs: { label: string; prompt: string; filter: string }[];
}

const INVENTORY = "the buildings, windows, road, cars, trees, street lamps and the small orange figure";
const PRESERVE =
  "Preserve the original composition, camera, object layout and motion, with seamless temporal consistency and no jarring frames.";
const sana = (medium: string, details: string) =>
  `Re-render the city street as ${medium}: convert ${INVENTORY} into ${details}. ${PRESERVE}`;

const CITY =
  "A wide avenue runs straight ahead between city blocks of buildings with rows of windows, sidewalks, street lamps and trees, cars driving in both lanes, toward a colossal skyscraper at the end of the avenue.";
const HERO = (who: string) =>
  `The orange capsule represents ${who} carrying a cardboard parcel on their back, seen from behind at the capsule's position and scale as they run. Keep the scene layout and camera movement. No text or HUD.`;

export const CITY_STYLES: CityStyle[] = [
  {
    id: "anime",
    name: "Anime Summer",
    tagline: "Hand-painted anime film town",
    accent: "#7fd3ff",
    forge: sana(
      "a hand-painted anime film background on a bright summer afternoon",
      "soft cel-shaded forms with painterly gouache textures, warm cream and terracotta buildings with green awnings, lush rounded trees, and towering white cumulus clouds in a deep blue sky",
    ),
    prompt: `A hand-painted anime film town on a bright summer afternoon. ${CITY} Soft cel shading, painterly gouache backgrounds, warm cream and terracotta buildings with green awnings and potted plants, lush rounded trees, towering white cumulus clouds in a deep blue sky. ${HERO("a young courier with short dark hair, a white shirt and a red scarf")}`,
    filter: sana(
      "a hand-painted anime film scene on a summer afternoon",
      "soft cel-shaded forms with painterly gouache textures, warm cream buildings, lush rounded trees and big white cumulus clouds",
    ),
    morphs: [
      {
        label: "Sunset",
        prompt: `The same hand-painted anime town at sunset. ${CITY} The sky glows orange, pink and violet, warm light spills across the cream and terracotta buildings, long soft shadows, lamps flickering on. ${HERO("a young courier with short dark hair, a white shirt and a red scarf")}`,
        filter: sana("a hand-painted anime film scene at sunset", "warm orange, pink and violet light with long soft shadows and glowing lamps"),
      },
      {
        label: "Summer rain",
        prompt: `The same hand-painted anime town in a gentle summer rain. ${CITY} Glistening wet streets with puddle reflections, soft grey-blue light, raindrops, sunbeams breaking through clouds. ${HERO("a young courier with short dark hair, a white shirt and a red scarf")}`,
        filter: sana("a hand-painted anime film scene in gentle summer rain", "glistening wet streets with puddle reflections, soft grey-blue light and falling raindrops"),
      },
    ],
  },
  {
    id: "neon",
    name: "Neon Tokyo",
    tagline: "Rain-soaked midnight megacity",
    accent: "#ff3fa4",
    forge: sana(
      "a neon-lit Tokyo street at midnight in the rain",
      "dark towers covered in glowing pink and cyan neon signs, wet black asphalt mirroring the neon, and cars with bright headlights and red tail lights",
    ),
    prompt: `A rain-soaked Tokyo street at midnight, cinematic and photorealistic. ${CITY} Dense towers covered in pink, cyan and amber neon signs, wet black asphalt mirroring the neon, glowing headlights and tail lights, heavy rain. ${HERO("a courier in a black rain jacket")}`,
    filter: sana(
      "a neon-lit Tokyo street at midnight in the rain",
      "dark towers covered in glowing pink and cyan neon signs, wet asphalt mirroring the neon, and cars with bright headlights",
    ),
    morphs: [
      {
        label: "Blackout",
        prompt: `The same Tokyo street during a city-wide blackout, cinematic and photorealistic. ${CITY} Every neon sign is dark, only car headlights, red emergency lights and lightning light the wet street. Heavy rain. ${HERO("a courier in a black rain jacket")}`,
        filter: sana("a Tokyo street during a blackout", "dark unlit towers lit only by car headlights, red emergency lights and lightning flashes"),
      },
      {
        label: "Cherry blossom",
        prompt: `The same Tokyo street at dawn in cherry blossom season, cinematic and photorealistic. ${CITY} Pink blossom trees line the sidewalks, petals drift through soft golden morning light, neon signs fading. ${HERO("a courier in a black rain jacket")}`,
        filter: sana("a Tokyo street at dawn in cherry blossom season", "pink blossom trees, drifting petals and soft golden morning light"),
      },
    ],
  },
  {
    id: "golden",
    name: "Golden Hour",
    tagline: "Sun-drenched modern downtown",
    accent: "#ffb547",
    forge: sana(
      "a photorealistic modern downtown at golden hour",
      "glass and steel office towers with reflective windows, glossy modern cars and yellow taxis, and leafy trees, all lit by a warm low sun with long shadows and lens flare",
    ),
    prompt: `A photorealistic modern downtown at golden hour. ${CITY} Glass and steel office towers and stone apartment blocks, reflective windows, glossy cars and taxis, leafy trees, warm low sun with long shadows. ${HERO("a courier in a red cap and denim jacket")}`,
    filter: sana(
      "a photorealistic modern downtown at golden hour",
      "glass and steel towers with reflective windows, glossy cars and leafy trees under a warm low sun with long shadows",
    ),
    morphs: [
      {
        label: "Thunderstorm",
        prompt: `The same downtown under a violent thunderstorm, photorealistic. ${CITY} Dark clouds, sheets of rain, flooded gutters, lightning reflecting off glass towers. ${HERO("a courier in a red cap and denim jacket")}`,
        filter: sana("a photorealistic downtown in a thunderstorm", "dark storm clouds, sheets of rain, lightning and wet reflective streets"),
      },
      {
        label: "Snow day",
        prompt: `The same downtown on a snowy winter day, photorealistic. ${CITY} Fresh snow on the sidewalks, cars and ledges, snowflakes falling, cold soft light, warm lit windows. ${HERO("a courier in a red cap and a puffer jacket")}`,
        filter: sana("a photorealistic downtown on a snowy day", "fresh snow on every roof, car and sidewalk, falling snowflakes and soft cold light"),
      },
    ],
  },
  {
    id: "overgrown",
    name: "Overgrown",
    tagline: "Abandoned city reclaimed by jungle",
    accent: "#6fdc6a",
    forge: sana(
      "a photorealistic abandoned city reclaimed by jungle",
      "crumbling concrete towers draped in thick vines and moss, cracked asphalt split by grass and ferns, rusted cars covered in plants, and huge lush trees, with sunbeams through humid mist",
    ),
    prompt: `A photorealistic abandoned city reclaimed by jungle. ${CITY} Crumbling concrete towers draped in vines and moss, broken windows, cracked asphalt split by grass and ferns, rusted overgrown cars, huge lush trees, sunbeams through humid mist. ${HERO("a scavenger in a weathered olive jacket")}`,
    filter: sana(
      "a photorealistic abandoned city reclaimed by jungle",
      "crumbling towers draped in vines and moss, cracked overgrown streets and rusted cars covered in plants",
    ),
    morphs: [
      {
        label: "Firefly night",
        prompt: `The same overgrown abandoned city at night, photorealistic. ${CITY} Moonlight through the vines, thousands of glowing fireflies, bioluminescent moss on the crumbling towers. ${HERO("a scavenger in a weathered olive jacket")}`,
        filter: sana("an overgrown abandoned city at night", "moonlit vines, thousands of glowing fireflies and bioluminescent moss"),
      },
      {
        label: "Flooded",
        prompt: `The same overgrown city half-flooded, photorealistic. ${CITY} Shallow turquoise water covers the street, reflecting the vine-covered towers, lily pads and reeds, misty morning light. ${HERO("a scavenger in a weathered olive jacket wading")}`,
        filter: sana("a half-flooded overgrown city", "shallow turquoise water reflecting vine-covered towers, lily pads and morning mist"),
      },
    ],
  },
  {
    id: "toytown",
    name: "Toy Town",
    tagline: "Claymation miniature city",
    accent: "#4fb3ff",
    forge: sana(
      "a handmade claymation miniature",
      "chunky brightly coloured plasticine shapes with painted windows, rounded clay toy cars and fluffy clay trees, with visible fingerprints in the clay, soft studio lighting and a tilt-shift blur",
    ),
    prompt: `A handmade claymation miniature city, tilt-shift photography. ${CITY} Chunky colourful plasticine buildings with painted windows, smooth clay road, cute rounded clay toy cars, fluffy clay trees, soft studio lighting, fingerprints in the clay. ${HERO("a cheerful clay courier figure")}`,
    filter: sana(
      "a handmade claymation miniature",
      "chunky brightly coloured plasticine shapes, rounded clay toy cars and fluffy clay trees under soft studio lighting",
    ),
    morphs: [
      {
        label: "Candy",
        prompt: `The same miniature city made entirely of candy and sweets, tilt-shift photography. ${CITY} Buildings of gingerbread and frosting, gumdrop trees, jelly-bean cars, a chocolate road, glossy sugar highlights. ${HERO("a cheerful candy courier figure")}`,
        filter: sana("a miniature made of candy", "gingerbread and frosting buildings, gumdrop trees, jelly-bean cars and a chocolate road"),
      },
      {
        label: "Paper craft",
        prompt: `The same miniature city made of folded paper and cardboard, tilt-shift photography. ${CITY} Origami buildings with cut-out windows, paper cars, crinkled paper trees, soft warm desk-lamp light. ${HERO("a cheerful paper courier figure")}`,
        filter: sana("a folded paper and cardboard miniature", "origami buildings with cut-out windows, paper cars and crinkled paper trees"),
      },
    ],
  },
];

export const cityStyleById = (id: string) => CITY_STYLES.find((s) => s.id === id) ?? CITY_STYLES[0];
