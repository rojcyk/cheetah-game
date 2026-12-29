# Acacia

An original, low-poly exploration game built with strict TypeScript and Three.js. A young cowgirl and her female cheetah start by a waterhole at golden hour. Ride the trail, explore on foot, or watch how the animals react as the light changes.

## Run locally

Use Node.js 22.13 or newer and a browser with WebGL 2 and hardware acceleration.

```sh
npm ci
npm run dev
```

Open the local address Vite prints. The game builds its models and scenery procedurally and uses no remote assets.

## Install on a phone

Open the deployed game over HTTPS. On iPhone or iPad, use **Safari → Share → Add to Home Screen**, turn on **Open as Web App** when offered, and tap **Add**. On Android, open **Pause → Install** or use the browser's install menu.

Launch the installed game once while online so the browser can cache the world, controls, music and sound effects. Subsequent launches work offline while the browser retains the site data.

Acacia checks for updates on launch, on returning to the app, on reconnecting and every ten minutes while visible. At startup, **Updating Acacia** and **Loading** share one scene and progress bar. When an update is ready during startup, the new game opens without a page refresh. Slow downloads and updates found during play wait for the next launch so you can keep exploring.

To host the game, run `npm run build` and serve the contents of `dist/` at an HTTPS origin or a subdirectory with a trailing slash. Serve `sw.js` as JavaScript and allow it to revalidate. For local testing, use `npm run preview` and open its localhost address. Development mode skips the service worker to keep live edits visible.

## Play

| Input | Action |
| --- | --- |
| W / S | Move forward / slow down and back up |
| A / D | Steer left / right, including while stationary |
| Shift or double-tap W | Toggle sprint on foot or while riding |
| Space | Jump while riding |
| E | Dismount or hop back on when the cheetah is close |
| C | Set up camp on foot, sit by the fire or stand up |
| Q | Talk to Nia, heal a sick animal, free one at a gate, leave a cave, or enter and leave the tent when seated |
| Z | Sleep until morning inside the tent |
| Mouse drag and scroll | Orbit the camera and change the zoom on desktop |
| I | Open or close the character wardrobe |
| P | Raise or lower the field camera |
| Enter or click the view | Take a photo with the camera open |
| J | Open the safari journal |
| M | Toggle the full map. You can also click or tap the minimap to open it. Drag to pan, select dry land to set a waypoint, select again to clear it |
| T | Advance to the next lighting preset |
| R | Cycle through breeze, rain, storm and strong wind |
| H | Temporarily hide or restore the interface |
| F twice | Release your companion while standing on the savanna |
| Esc | Pause, adjust graphics, interface or sound, or resume |

Open **Pause → General → World** to change the time or weather and resume playing. On supported devices, you can switch to fullscreen under **Pause → General → Display**. **Pause → Controls** groups keyboard and mouse controls by activity. The camera follows your heading on foot and in the saddle. The arrow keys work like WASD. On desktop, drag to look around without changing direction. The camera returns behind you as you move.

The lower-right pictures show the available actions. On desktop, click a picture or press its letter. The rescue heart appears above the animal when it is close enough to help.

On a touchscreen, push the left stick forward or back and steer it left or right. The camera keeps you centred even when an animal follows you. You can still drag the full map to explore. The runner toggles sprint, the upward arrow jumps, and the boots dismount. Tap the cheetah portrait to mount again. The pause menu also lets you change the time.

While riding, click the runner beside the boots to toggle sprint. The runner turns gold when sprint is on. On touchscreens it also appears on foot. Release the movement keys or stick to stop. Sprint stays selected until you toggle it off. On foot and in the saddle, you can climb rock ledges without jumping. When you approach a tree or animal, movement bends around it where there's room. Steer toward the side you want to pass on.

Stop on dry ground for a while to see the cheetah stretch, yawn or groom a paw. In the saddle the rider sometimes leans down to hug her. You can move away at any time. Watch the cheetah tuck her front paws as she jumps, then reach forward and bend her legs to absorb the landing.

Following a trail gives the mounted cheetah up to 20% more speed, reaching 6.24 m/s normally or 18 m/s at a sprint. The speed bonus builds as you follow the path and fades as you leave. Only boosted sprints add golden streaks at the edges of the screen and widen the view further. The system's reduced motion setting turns off both effects.

Under **Pause → General → Interface**, choose whether to display the minimap, controls, top buttons, compass, map name, time and weather, heart balance, and FPS. The optional FPS counter appears beside the weather and averages rendered frames over about three quarters of a second. If you hide the top buttons, press **Esc** or press and hold the scenery to reopen settings. **Show all** restores every section. When all sections are visible, it changes to **Hide all**. The game saves these preferences in local storage when available.

Under **Pause → Graphics**, use **Render distance** to see between 80 and 200 metres across the savanna in clear weather. Longer distances reveal more trees, rocks and lakes and can lower the frame rate. Rain and dust still shorten visibility. The presets use 100 m for **Performance**, 130 m for **Balanced** and 200 m for **Quality**.

You can also adjust render scale, grass density, anti-aliasing, shadows, water reflections, ambient occlusion and bloom with sun rays. **Balanced** starts with anti-aliasing off and Low shadows on touch-first phones and tablets. Desktop uses 2× anti-aliasing when supported and High shadows. Only supported anti-aliasing levels appear. If a preset or saved setting requests an unavailable level, the game uses the next lower supported level or Off.

Changes apply immediately and save in local storage when available. **Restore defaults** returns graphics to the device’s Balanced preset.

With **Adaptive resolution** on, the game lowers the render scale during sustained slowdowns and restores it in stages once the frame rate recovers. On touchscreens it also temporarily caps high-resolution shadows at 1024 pixels while the render scale is reduced. The interface stays at the screen's native resolution. The FPS switch only controls the readout.

A full day takes 24 minutes of play. The map has no fixed edge. The radar turns with your view, while north stays at the top of the full map. Use **Center on rider** to return from a distant part of the map.

The gold dot marks your destination on the minimap, compass and full map. It stays at the edge when your destination is out of view. In a cave it guides you to the stranded animal, then to the exit. Your savanna waypoint returns when you leave.

You can ride or walk all the way across a lake. The cheetah lifts her head in deep water. Each step sends ripples across the surface and landing a jump kicks up a larger splash. Wild herds stick to the shore.

## Wardrobe and trading

Press **I** or tap the rider beside the camera to see the girl on her cheetah. Drag to turn them. The three pairs of arrows change her hat, outfit and cheetah coat. Each pair becomes available when you own a second option in that category. Changes save automatically.

Choose **Find Nia** or select the green bag on the map to follow the travelling merchant. Nia starts about 100 metres north of the opening clearing, beyond the ancient baobab. She walks south along the lake trail, turns east at the crossroads and retraces her steps. Approach on foot or in the saddle and she will wait. Press **Q** or tap the bag above her to talk. She continues her journey when you leave.

Each rescue earns one heart. Try on items for free and choose **Buy & wear** to spend hearts. Nia sells seven hats and seven outfits for 10–50 hearts each.

Six animal hats are hidden on the mesas and spires around the starting clearing. Look for a lion cub, elephant, giraffe, zebra, rhino and cheetah cub. Start with the taller spire to the east or the striped mesa northwest of the first lake. You can climb them in any order. Five other hats and two outfits are hidden over 200 metres from the clearing. Follow the clue in your wardrobe and walk or ride up to the sparkling garment to collect it for free.

Including your starting gear, there are nineteen hats and ten outfits. The two alternate cheetah coats are reserved for future achievements.

To compare frame rates, turn on **Pause → General → Interface → FPS**. Under **Pause → Debug**, **Disable Nia** removes Nia, her shop, her map marker and any route to her. Switch it off in the same session to bring her back where she stopped. **Disable ground items** removes the scattered hats, outfits and sparkles and stops pickup checks. Turn it off to restore uncollected items. Both switches save independently on this device and leave your wardrobe intact.

Under **Pause → Debug**, each press of **Add 50 hearts** gives you 50 spendable hearts without changing your rescue record. **Reset hearts** clears your unspent hearts and keeps your purchases, finds, rescue record and companion. **Complete reset** deletes all Acacia progress and journal photos on this browser, restores default settings and restarts the game. Both resets ask for confirmation. Download any photos you want to keep before a complete reset.

## Photography

Press **P** or tap the camera to look through the lens. You can take photos while walking, riding, sitting by the fire, inside the tent or exploring a cave. Dismount to photograph your cheetah. The world keeps moving, and WASD or the left stick still steers your character.

Drag or swipe to aim independently. Tap the crosshair to look straight ahead again. Scroll, pinch or use **+** and **−** to zoom from 1× to 8×. Centre the subject to focus, then press **Enter**, click the view or tap the shutter. Each picture keeps the orientation of the screen and leaves out the interface.

Lower the camera, then press **J** or tap the book icon beside the camera to browse photos, newest first. The game pauses while you look through the book. Each entry records the date, game time, weather, location and animals visible in the shot. Swipe or use the arrow keys to turn the page. Select a picture to fill the screen. The download button saves a JPEG, and the bin asks for confirmation before deleting a picture.

Photos save automatically to IndexedDB in the current browser or installed app. Download favourites before clearing site data or changing devices. Press **Esc** or tap the close button to go back.

## Camping

Dismount on the savanna and press **C** or tap the tent with a plus sign. Choose open, dry ground away from rocks and trees. Your cheetah walks over to her blanket and settles down. If you have a rescued companion, it finds its own spot nearby and lies down too.

Press **C** again or tap the campfire to hear *Emberlight*. Stand up with the same control or start walking. Use **E** or the cheetah portrait near your cheetah to wake her and ride away. Both animals also get up to follow if you leave on foot.

While seated, press **Q** or tap the tent with an arrow to look out through the tent opening. On desktop you can drag to look around. Press **Q** again or tap the arrow over the fire to return to your seat. The fireside music continues inside. Listen for soft snores after your cheetah has been asleep for a few seconds.

Inside the tent, press **Z** or tap the sleeping moon. The girl closes her eyes for three seconds and wakes up in the tent at 7 AM. With reduced motion enabled, the view fades to black and back.

The tent icon marks camp on both maps. Select it on the full map to set a waypoint. You can have one camp per play session. Setting up elsewhere moves the camp, and a failed attempt leaves your current camp intact.

## Savanna rescues

Listen for a sad call and look for a small broken heart above an animal lying in the grass. Find the same pink symbol on the minimap or select it on the full map to set a waypoint. Healing the animal clears its symbol and waypoint. From the start, ride straight toward the cave and look to the right for the first zebra. Each 144 × 144 metre area has a sick zebra, gazelle, lion or hyena wherever there is enough clear ground.

Walk or ride within about four metres and press **Q** or tap the bandaged heart above the animal. The animal stands up and gives a happy call. Its pink crystal heart dissolves into sparks that fly to the same counter as cave rescues. Each animal can be healed once per session.

The last animal you heal follows you across the savanna, whether you walk or ride. It waits outside while you explore a cave. Healing another animal lets the previous one return to the wild. When you reopen the game, your latest companion starts beside you, and its original rescue spot stays empty.

To say goodbye, dismount and press **F** or tap the paw with an outward arrow. Press **F** again or tap the checkmark within four seconds to confirm. The animal returns to the wild and stops following you, including on your next visit. Your rescue count stays the same.

## Cave rescues

Follow the gold cave symbols on the minimap or open **M** to see all entrances in the displayed area. Select a symbol to place a waypoint. From a fresh start, hold **W** for about 25 metres to reach the first pair of torches. Walk or ride between the torches to enter automatically. To leave, cross the entrance from inside or press **Q** near the exit.

Each entrance leads to a procedurally generated cave. The main passage runs downhill for about 95 metres and turns twice. Each turn has one short dead end and a different landmark. Look for a root garden, blue quartz, a horned skeleton, orange shelf mushrooms or a waterfall spilling into limestone pools. The corridor lengths, widths, vaults, rock colours and side chambers vary from cave to cave and stay the same on repeat visits. The minimap and **M** map follow the contours of the passages, chambers and rock pillars.

Watch for small lizards darting across the floor and bats circling overhead. They leave the passage open for the rider and the rescued animal.

At the gate, press **Q** or tap the heart above the stranded animal. The animal calls out as the gate opens and runs back up the main passage on its own. A pink crystal heart rises over the gate and dissolves into sparks that fly to the heart beside the weather. The heart balance updates when they arrive. You can hide it with **Pause → General → Interface → Hearts**.

The game saves your lifetime rescue total in local storage as soon as you heal or rescue an animal. Spending hearts leaves this total intact. Cave rescues leave your saved companion unchanged. After a cave rescue, the entrance torches go out and a green check marks the cave on the map for the rest of the session. The torches inside stay lit. If local storage is unavailable, the counter and companion still work for the current session.

## Weather

The ride begins with a gentle breeze. Fair weather fills about three quarters of play time. Rain, strong wind and occasional thunderstorms last 34–68 seconds each, with a longer fair spell between them. Press **R** or tap the weather beside the clock to try the next condition. Automatic changes resume from there.

Gusts move the grass, treetops, clouds and water. The rider's hair lifts at speed and sways with gusts, turns, jumps and landings. During storms, thunder follows each lightning strike after a short delay. As the rain clears, droplets gather under nearby leaves and fall to the ground. The dripping tapers off as the canopy dries. On clear nights, look for the faint band of the Milky Way and occasional shooting stars. Enabling reduced motion on your device turns off lightning flashes and shooting stars.

## Sound

A key press, click or tap enables audio. Use **Mute sound** in **Pause → General → Sound** to toggle all audio. Adjust **Music** and **Effects** independently in the same menu. Effects include environmental sound. The game remembers these settings in the browser when local storage is available.

On the savanna, the first piece begins after 5–10 seconds of active play with audio enabled. *Far Country*, *Little River*, *After Rain*, *Woven Light*, *Paper Sun* and *Blue Hour* each play once per shuffle, with 15–35 seconds of space between pieces. Pausing, opening the map or switching tabs pauses the soundscape.

Crossing the cave entrance starts a 3.2-second crossfade. *Hidden Spring* and *Stone Lanterns* alternate underground. Returning to the savanna resumes the previous piece if it had more than six seconds left. The **Effects** slider controls rescue calls separately from the score.

Nearby animals call from their position in the world. Listen for spotted hyenas cackling on outcrops and the louder roars of active lions. The first ordinary call can come after 4–8 seconds. A sick animal can call sooner to help you find it. Wildlife and birds take turns with 7–14 seconds of quiet between calls. Expect longer gaps when few animals are nearby, since each species waits 23–38 seconds before calling again. After about 12 seconds of sprinting or 24 seconds of trotting, the cheetah gives a short growl once the current call finishes. She needs a break of over 1.5 seconds before a new run counts, with at least 36 seconds between growls.

## Vegetation

Umbrella acacias and baobabs rise above the grass. Look for fan palms by water, pale fever trees in greener areas, and candelabra trees on dry ground. Marulas have a rounded, dense crown. The trees, boulders, grasses and animals fade into view as you approach them.

Grass parts around the running cheetah and springs back behind her. In daylight, butterflies dart around flower patches and small flocks feed on the ground. When the birds take off, listen for a flutter of wings from their direction. The Effects slider controls its volume.

Among the granite shelves, red terraces, domes, ridges and stacks of boulders, look for three rarer landmarks. From the starting clearing, follow the trail north to see an ancient baobab with hanging fruit. Ride east for twin spires or northwest for a broad, striped sandstone mesa. The map shows a drawing of each landmark, and more appear as you explore.

## Wildlife

Look for elephants, buffalo and zebras at waterholes and out on the plains. Giraffes browse near acacias. Gazelles and ostriches favour open grass. Only one herd starts at each waterhole. Buffalo move in groups, while rhinos usually graze alone.

All nine wild species can have young. About one group in ten has a single youngster that keeps close to an adult, even when the herd scatters. Hunters leave the young alone. In a pride or clan with a cub, one adult stays with it on the rocks.

When a group settles, a youngster may dash around its parent for a few seconds. Play stays within 4.8 metres of the adult, with smaller loops for cubs on rocky ledges. Youngsters turn back at obstacles and stop playing as soon as the herd sets off or senses danger.

Lions and hyenas often rest on rocky outcrops. Occasionally one stalks a wild gazelle, zebra or ostrich, then sprints for a few seconds. Chases are more common at night. The hunter slows down and stops well short, even if the other animal can't move. Nobody gets caught or hurt. Sick animals and your companion are never targets.

After a chase the hunter and any patrolling group mates return to their own outcrop. Each picks a free ledge and turns to lie along the rock. They rest for at least 15 seconds before another hunt.

Elephants, gazelles and giraffes go around rocky outcrops. Elephants sometimes reach up to pluck leaves from low acacia and marula branches and curl their trunks to eat. Watch for ripples at the waterline and grazers lifting their heads to chew. A roaring lion braces and opens its jaw in time with its call.

Wild grazers keep their distance from your cheetah and even resting lions and hyenas. They react sooner to a stalking predator. A startled grazer can send the whole herd running, with elephants, buffalo and rhinos retreating more slowly. Carnivores don't scare one another. Your healed companion stays with you.

After a chase the herd pauses to look around. Stragglers trot back to the main group, giving the hunter a wide berth. They slow down as they find space beside their herd mates and resume grazing. If danger returns, the herd scatters again.

Herd members set out at different times for nearby grazing spots. Stragglers catch up. Wildlife and your following cheetah steer around trees and one another. They leave room for larger animals and slow down to let others cross.

## Development

- `npm run check` checks TypeScript and formatting.
- `npm test` runs the simulation tests without a browser.
- `npm run build` type-checks and builds the static site in `dist/`.
- `npm run preview` serves the production build locally.
- `npm run format` formats the source and tests.

The shop loads its illustrations from one sheet so phones can skip rendering every item when opening a tab. After changing a model or the stock order, run `copy((await import('/src/render/shopArt.ts')).shopArt())` in the development browser console and save the decoded WebP data URL as `public/shop.webp`.

The simulation in `src/game/` is independent of the renderer. The world uses metres, with Y up and north along negative Z. Seeded placement and shared terrain functions keep the map, wildlife, collision checks and rendered scenery aligned. The main loop divides long frames into simulation steps no larger than 1/60 second.

The world streams in 72 m regions around the player. A 144 m basin can contain a waterhole. Shared edge samples keep the elevation and lighting continuous. The generator uses independent seeds for the landscape, foliage and herd locations. Returning to a distant region restores its landmarks and herd homes. Animals resume from their initial positions when a region has been unloaded. The game does not simulate or save distant movements.

Terrain reuses 25 plane buffers and 49 ground cover fields. Each field shares grass, flower, aloe and stone geometry with its neighbours. Tree instance buffers and unique outcrop meshes are released as regions leave the window. Spare wildlife rigs are capped per design, and the atlas repaints its oldest canvas after 64 tiles. When checking memory, compare the same location across repeated trips after these caches have warmed up.

The renderer defaults to 2× MSAA for the world. Distant terrain draws fewer triangles while keeping every edge vertex to prevent gaps. New terrain beyond the fog is prepared in strips across frames. Grass thins gradually with distance, and lake reflections skip small ground cover.

Trees use the same level of detail for the main view, shadows and reflections. Each batch returns to full detail as the rider approaches or zooms in. The flying flock shares three instanced meshes for bodies, left wings and right wings.

- `src/game/player.ts` owns the rider, companion, gait, jumping and mounting state.
- `src/game/wardrobe.ts` defines the catalogue, ownership, spending and savanna finds. `merchant.ts` follows a route sampled from the trails. `src/render/portrait.ts` draws a separate mounted preview using the playable rigs.
- `src/game/navigation.ts` handles animal steering, yielding and player collisions. `weather.ts` coordinates changes in sky, wind, rain, ground moisture and storm sounds.
- `src/game/terrain.ts` defines elevations, paths, water and trees. `rocks.ts` defines the stone profiles used by both ground sampling and `src/render/outcrops.ts`. `grid.ts` manages the loaded regions for terrain, ground cover and wildlife.
- `src/game/wildlife.ts` defines species and individual behavior. `herds.ts` coordinates group journeys, escape and regrouping. `young.ts` places youngsters and keeps them near their guardians. `pursuit.ts` handles hunts and the trip home. `companion.ts` guides the most recently healed animal. `src/models/animals.ts` builds the rigs and `wildlifeMotion.ts` animates feeding and roaring.
- `src/models/` contains the procedural shapes, coats, articulated rigs and animation. `gallop.ts` samples the stride for the spine and paws. `spine.ts` binds the coat to the moving bones. The rider follows the saddle pose from `cheetah.ts` and uses inverse kinematics to stay in contact with the pommel. `hair.ts` animates the rider's locks with damped springs.
- `src/render/` contains the camera, grass, reflections, sky, lights, particles and post-processing. `fade.ts` controls distance fades across the scene, reflections and shadow passes.
- `src/game/terrain.ts` seeds dry cave entrances. `src/game/passage.ts` builds the cave geometry and torch layout shared by movement, rendering and the atlas. `src/game/dungeon.ts` handles rescues. `src/render/cavern.ts` reuses one interior scene, `galleries.ts` streams the rock and `landmarks.ts` builds the formations at each fork. `src/render/caveLife.ts` animates and batches the rigs in `src/models/caveLife.ts`.
- `src/render/fire.ts` simulates buoyant flame particles and cooling embers in fixed time steps. Nearby torches share a light pool and a single instanced draw. Outside, gusts bend the flames.
- `src/render/frameRate.ts` counts rendered frames. With adaptive resolution enabled, three consecutive 750 ms samples below 56 FPS lower the render scale one step. Sixteen samples above 59 FPS restore a step. Pausing discards the partial sample. Turning adaptation off restores the selected render scale and clears previous slowdowns.
- `src/audio/` controls the Web Audio mix, timing and effects. The browser loads the game audio from `public/audio/`.
- `src/ui/` contains keyboard and touch input, sound controls, the HUD and the two map views. `visibility.ts` manages the saved interface preferences.
- `public/manifest.webmanifest` and `public/icons/` define the installed app. `src/ui/install.ts` handles installation. `vite.config.ts` builds `worker/sw.ts` with a cache version derived from the production files. Include any new asset types in the build's offline file list.
- `.codex/agents/animal_designer.toml` holds the character art direction and rigging brief. `.codex/agents/savanna_composer.toml` holds the audio direction, research links and mixing guidelines. Both use GPT-6.3 Astra with extra-high reasoning.

After changing a rig, shader or camera, check the scene at midday, sunset and night. Ride through a grass tile boundary, jump, dismount, walk around a tree, and mount again. Check both desktop and narrow touch layouts.
