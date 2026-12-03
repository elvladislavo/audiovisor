# Characters

Short names to use when asking for a scene ("put **Sailor** in the gym with **Fur-hat girl**"). Each entry lists where
the model lives, so it can be reused instead of rebuilt.

## The MC (main character)

| Name | Look | Model / where |
|---|---|---|
| **MC** | Tall curly mullet, short beard and moustache, black shades. Base outfit: long camel double-breasted coat, white shirt, red patterned tie, black trousers with one white side stripe, red croc shoes | toon: `stickman-moto/stickman.js` · low-poly: `mc-lowpoly/lowpoly-mc.js` · high-poly: `mc-highpoly/highpoly-mc.js` |
| **MC website** | MC in the photo costume (website / summit look) | `stickman-website/costume.js` (also `stickman-summit/costume.js`) |
| **MC tracksuit** | MC in a black three-stripe tracksuit, white shirt, big red tie | `stickman-wasted` |
| **MC face** | The MC with his real face from the selfie (IMG_5075): photo face with the beard and smile, no shades, photo curls with loose curl clumps, ears, neck, raised collar, lapels, pocket square, thumbs, crepe soles | `dream-pop-lowpoly/mc-face.js` |
| **MC ragdoll** | MC rebuilt as a Newton physics body (11 joints, ~70 kg), any costume | `physics/stickman.py` · demo `stickman-newton` |

## People from photos (low-poly, photo textures)

| Name | Look | Model / where |
|---|---|---|
| **Locker girl** | Dark hair in a bun, light top, dark trousers, boots; from the locker-room photos | `girl-lockers-lowpoly` |
| **Fur-hat girl** | Big grey fur trapper hat with ear flaps, brown shearling coat to the knees (fur collar and cuffs), jeans, white slides. Has a Newton workout rig | `girl-gym-lowpoly` · physics `physics/sim_gym.py` · detailed version (fur brim, flap ties, toggles, hem trim): `dream-pop-lowpoly/girl-furhat.js` |
| **Pool guy** | Blond-brown mop of hair, face from the badge photo (flat), navy knit sweater, beige trousers, watch | `pool-hug-lowpoly` |
| **Sailor** | From the postcard: curly brown mullet, black beard, blue eyes, cheeky grin with tongue, striped crop top, dark neckerchief, white shorts, huge arms, white sneakers | `pool-hug-lowpoly` |
| **Scarf guy** | Dark hair, sweatshirt, holds the white LEGIA WARSZAWA scarf (red–white–green bands, black fringe) | `legia-scarf-lowpoly` |
| **CYMRU dancer** | Curly hair, CYMRU shirt, tattooed forearm; dances, finger guns | `cymru-dance-lowpoly` |
| **Shop girl** | The girl by the fridge in the corner shop (the cat turns into her); built on the MC rig with new clothes | `mullet-chef-3d` |
| **Cashier** | The cashier at the till ("Dziękuję!"); also the MC rig with new clothes | `mullet-chef-3d` |

## Animals

| Name | Look | Model / where |
|---|---|---|
| **Tabby** | The "thinking" tabby kitten, paw to the chin. Has a Newton ragdoll (body, head, tail, paw) | `kitten-dream-lowpoly` · falls in `dream-pop-lowpoly` |
| **Dream kitten** | The cream kitten with the pink bow, in the thought cloud. Has a Newton ragdoll | `kitten-dream-lowpoly` · falls in `dream-pop-lowpoly` |
| **Meow kitten** | Ginger kitten in a hoodie, meowing (mouth opens) | `meow-kitten-lowpoly` |
| **Trike kitten** | Tabby-and-white kitten on a tricycle, peace sign | `trike-kitten-lowpoly` |
| **Shop cat** | The cat that walks into the corner shop and turns into the shop girl | `mullet-chef-3d` |

## Extras

| Name | Look | Model / where |
|---|---|---|
| **Thugs** | Masked alley thugs, each tagged with a web-design problem in Polish | `stickman-fight`, `stickman-fight-30` |
| **Boss** | "Przestarzały design", the big thug guarding the trophy | `stickman-fight-30` |
| **Bugs** | Little garden creatures with code-bug tags | `stickman-garden` |
