# Media credits

- `image/hero-cybercab-*.jpg|webp` (homepage hero) and `image/og-cybercab.jpg` (social share image):
  "Front of the Tesla Cybercab" by Steve Jurvetson,
  https://commons.wikimedia.org/wiki/File:Front_of_the_Tesla_Cybercab.jpg
  (author: https://www.flickr.com/people/44124348109@N01).
  License: CC BY 2.0, https://creativecommons.org/licenses/by/2.0/.
  Changes: cropped (16:9 and 1200x630) and resized. Temporary. Replace with RoboRide's own photos when available.
  RoboRide LLC is not affiliated with Tesla, Inc.

The earlier hero video (`robotaxi-hero.mp4`) was removed because RoboRide does not have the rights to use it.

## Fonts

Sora and Inter are self-hosted in `fonts/` (latin subset variable woff2, from Google Fonts via Fontsource). Both are licensed under the SIL Open Font License 1.1 (see `fonts/OFL-Sora.txt`, `fonts/OFL-Inter.txt`): https://openfontlicense.org

## Three.js

`vendor/viewroom.js` bundles Three.js r180 (© Ricardo Cabello and contributors, MIT License, https://github.com/mrdoob/three.js/blob/master/LICENSE). The Cybercab on `viewroom.html` is an original procedural model built for this site. Its proportions and moving panels are approximations based on visual references including the [Tesla Cybercab responder guide](https://www.dps.texas.gov/sites/default/files/documents/highwaypatrol/cav/plans/tesla_cybercab_robotaxi.pdf), pages 5, 52 and 55. See vendor/three-LICENSE.txt.

The interior, lettering, lights and door details also use [Auto Zurich close-ups](https://topelectricsuv.com/news/tesla/tesla-cybercab-up-close/) and [Singapore cabin and rear views](https://eevee.sg/first-drives/tesla-cybercab.html) as visual references. All 3D geometry and textures are generated locally. The dashboard uses an illustrative RoboRide interface.

The production cabin details follow Tesla’s [Cybercab overview](https://www.tesla.com/robotaxi/riderguides/cybercab/en_us/GUID-669E83C2-E7DE-40F4-9DBD-C9A32E7F6DFF.html), [window controls](https://www.tesla.com/robotaxi/riderguides/cybercab/en_us/GUID-6F69AA03-D383-4449-8333-940EBF01056D.html) and the [door lever illustration](https://www.dps.texas.gov/sites/default/files/documents/highwaypatrol/cav/plans/tesla_cybercab_robotaxi.pdf#page=51). The 21-inch display uses an estimated 16∶10 aspect ratio. The camera housings and front end also reference [MotorTrend photos](https://www.motortrend.com/news/tesla-cybercab-first-look-no-steering-wheel-no-brake-pedal-no-problem) and [production design updates](https://www.teslarati.com/production-ready-tesla-cybercab-hits-showroom-floor-in-san-jose/).

## React

`vendor/react.production.min.js` and `vendor/react-dom.production.min.js` (React 18.3.1, © Meta Platforms, Inc.) are self-hosted copies, MIT License (https://github.com/facebook/react/blob/main/LICENSE).
