// Each style pairs:
//  - `forge`: a SANA-Streaming *edit instruction* that repaints the blockout's opening frame
//    into a reference image (scene-transform recipe: name what changes, name what stays fixed).
//  - `prompt`: the EdenLive *scene description* that keeps the world on-style as you move
//    (describe what is visible; say what the capsule stands for).
//  - `morphs`: live `set_prompt` swaps that keep the world's history, so the look changes
//    gradually without restarting.

export interface StyleMorph {
  label: string;
  prompt: string;
}

export interface WorldStyle {
  id: string;
  name: string;
  tagline: string;
  accent: string;
  forge: string;
  prompt: string;
  morphs: StyleMorph[];
}

const KEEP =
  "Preserve the exact camera angle, perspective, framing and the position, size and silhouette of every object: the orange capsule figure in the centre, the path, the houses, the trees, the bridge, the lamps and the distant tower. Seamless temporal consistency across all frames, no jarring frames.";

const LAYOUT =
  "A dirt high street runs straight ahead past cottages on both sides, over a small wooden bridge across a stream, toward a tall round stone tower with a pointed roof. Pine and leafy trees, iron street lamps and rolling hills surround the village.";

const HERO = (who: string) =>
  `The orange capsule represents ${who}, seen from behind at the capsule's position and scale as they walk. Keep the scene layout and camera movement. No text or HUD.`;

export const STYLES: WorldStyle[] = [
  {
    id: "anime",
    name: "Anime Meadow",
    tagline: "Hand-painted anime film village",
    accent: "#7fd3ff",
    forge: `Repaint the entire scene as a hand-painted anime film background on a bright summer afternoon: cream plaster cottages with terracotta and slate-blue roofs, a sunlit cobblestone lane, lush rounded trees and wildflower meadows, a white stone tower, and towering white cumulus clouds in a deep blue sky, with soft cel shading and painterly gouache textures. ${KEEP}`,
    prompt: `A hand-painted anime film village on a bright summer afternoon. ${LAYOUT} Cream plaster cottages with terracotta roofs, a sunlit cobblestone lane, lush rounded trees, wildflower meadows, towering white cumulus clouds in a deep blue sky, soft cel shading and painterly gouache textures. ${HERO("a young traveller with short dark hair, a white shirt, a red scarf and a small satchel")}`,
    morphs: [
      { label: "Sunset", prompt: `The same hand-painted anime village at sunset. ${LAYOUT} The sky glows orange, pink and violet, warm light spills across the cream cottages and terracotta roofs, long soft shadows, lamps glowing. ${HERO("a young traveller with short dark hair, a white shirt, a red scarf and a small satchel")}` },
      { label: "Starry night", prompt: `The same hand-painted anime village on a clear summer night. ${LAYOUT} A vast starry sky and a glowing moon, fireflies over the meadows, warm lantern light in every window and street lamp, cool blue shadows. ${HERO("a young traveller with short dark hair, a white shirt, a red scarf and a small satchel")}` },
    ],
  },
  {
    id: "storybook",
    name: "Storybook",
    tagline: "Hand-painted fairytale village",
    accent: "#f2b84b",
    forge: `Repaint the entire scene as a hand-painted storybook watercolour illustration: thatched cottages with warm plaster walls and timber beams, a soft cobblestone lane, lush painterly trees, a mossy stone tower, and a young traveller in an ochre coat with a leather backpack in place of the orange capsule. Soft golden afternoon light with gentle washes of colour and visible paper texture. ${KEEP}`,
    prompt: `A fairytale village in a hand-painted watercolour storybook style. ${LAYOUT} Thatched roofs, warm plaster walls, timber beams, cobblestones and mossy stone, soft golden afternoon light. ${HERO("a young traveller in an ochre coat with a leather backpack")}`,
    morphs: [
      { label: "Dusk", prompt: `The same fairytale village in a hand-painted watercolour storybook style at dusk. ${LAYOUT} Lanterns glow warm orange in every window and street lamp, a violet and rose sky, long soft shadows. ${HERO("a young traveller in an ochre coat with a leather backpack")}` },
      { label: "Snowfall", prompt: `The same fairytale village in a hand-painted watercolour storybook style under fresh snow. ${LAYOUT} Snow blankets the thatched roofs, trees and lane, gentle snowflakes fall, cool blue light with warm glowing windows. ${HERO("a young traveller in an ochre coat with a leather backpack")}` },
    ],
  },
  {
    id: "neon",
    name: "Neon Rain",
    tagline: "Cyberpunk street at midnight",
    accent: "#ff3fa4",
    forge: `Transform the entire scene into a rain-soaked cyberpunk city street at night: the cottages become compact concrete shopfronts covered in glowing pink and cyan neon signs, the path becomes wet reflective asphalt, the trees become holographic light pylons, the tower becomes a glowing megatower, and a figure in a hooded black techwear jacket with a glowing orange backpack replaces the orange capsule. Heavy rain and neon reflections in puddles. ${KEEP}`,
    prompt: `A rain-soaked cyberpunk city street at midnight, cinematic and realistic. A wet asphalt street runs straight ahead between compact concrete shopfronts covered in pink and cyan neon signs, over a small metal bridge across a dark canal, toward a glowing megatower. Holographic pylons, street lights, heavy rain, neon reflections in puddles. ${HERO("a runner in a hooded black techwear jacket with a glowing orange backpack")}`,
    morphs: [
      { label: "Blackout", prompt: `The same cyberpunk city street during a blackout, cinematic and realistic. The neon signs flicker and die, only red emergency lights and lightning illuminate the wet asphalt, concrete shopfronts and distant megatower. Heavy rain. ${HERO("a runner in a hooded black techwear jacket with a glowing orange backpack")}` },
      { label: "Sunrise", prompt: `The same futuristic city street at sunrise after the rain, cinematic and realistic. Golden light reflects off the wet asphalt, fading neon signs on the concrete shopfronts, steam rising, the megatower glowing in a pastel sky. ${HERO("a runner in a hooded black techwear jacket with a glowing orange backpack")}` },
    ],
  },
  {
    id: "frost",
    name: "Frostheim",
    tagline: "Nordic village in deep winter",
    accent: "#7fd6ff",
    forge: `Transform the entire scene into a photorealistic Nordic village in deep winter: dark timber longhouses with steep snow-covered roofs, a packed-snow path, snow-laden pine trees, an icy frozen stream under a wooden bridge, a weathered stone watchtower, and a traveller in a thick fur cloak with a leather pack in place of the orange capsule. Cold blue daylight, drifting snow and breath-visible air. ${KEEP}`,
    prompt: `A photorealistic Nordic village in deep winter. A packed-snow path runs straight ahead past dark timber longhouses with steep snow-covered roofs, over a wooden bridge across a frozen stream, toward a weathered stone watchtower. Snow-laden pines, iron lamps, white hills, cold blue daylight, drifting snow. ${HERO("a traveller in a thick fur cloak with a leather pack")}`,
    morphs: [
      { label: "Aurora", prompt: `The same Nordic winter village at night under a vivid green and violet aurora, photorealistic. Snow glows under the aurora, warm firelight in the longhouse windows and iron lamps, the stone watchtower silhouetted against the sky. ${HERO("a traveller in a thick fur cloak with a leather pack")}` },
      { label: "Blizzard", prompt: `The same Nordic winter village in a howling blizzard, photorealistic. Thick driving snow, low visibility, the longhouses and watchtower half hidden in white, lamps glowing through the storm. ${HERO("a traveller in a thick fur cloak with a leather pack")}` },
    ],
  },
  {
    id: "ember",
    name: "Emberfall",
    tagline: "Volcanic ruins, rivers of lava",
    accent: "#ff6a2b",
    forge: `Transform the entire scene into an epic volcanic fantasy landscape: the cottages become ruined black basalt shrines, the path becomes cracked obsidian, the trees become charred dead trees with glowing embers, the stream becomes a river of molten lava under a stone bridge, the tower becomes a dark fortress spire, and an armoured knight with a glowing orange cape replaces the orange capsule. Ash in the air and a burning red sky. ${KEEP}`,
    prompt: `An epic volcanic fantasy landscape, cinematic and realistic. A cracked obsidian road runs straight ahead past ruined black basalt shrines, over a stone bridge across a river of molten lava, toward a dark fortress spire. Charred trees with glowing embers, braziers, ash falling, a burning red sky. ${HERO("an armoured knight with a glowing orange cape")}`,
    morphs: [
      { label: "Eruption", prompt: `The same volcanic landscape during a violent eruption, cinematic and realistic. Fountains of lava light the obsidian road, basalt shrines and fortress spire, glowing ash rains down, the sky is choked with black smoke and lightning. ${HERO("an armoured knight with a glowing orange cape")}` },
      { label: "Overgrown", prompt: `The same landscape a thousand years later, reclaimed by jungle, cinematic and realistic. Vines and moss cover the basalt shrines and fortress spire, the lava river has become a clear turquoise stream, sunbeams through mist. ${HERO("an armoured knight with a glowing orange cape")}` },
    ],
  },
];

export const styleById = (id: string) => STYLES.find((s) => s.id === id) ?? STYLES[0];
