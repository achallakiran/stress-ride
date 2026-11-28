# Vehicle feel on broken roads (design reference, not implemented yet)

Goal: speed, bumps and ditches should be felt through the vehicle, not just seen.

## Layers

1. **Surface query.** The world's voxel top surface gives ground height per cell; each cell also has a surface tag
   (asphalt, patch, cracked, dirt, footpath tile, drain slab, open drain, water). Tags carry grip, roughness, drag.
   Potholes and ditches are real height dips, so what you see is what the wheels hit.
2. **Core motion (arcade, fixed 60 Hz step).** Speed from throttle through an engine curve (strong low, tapering high),
   minus drag (about v squared), rolling resistance by surface, and brake. Steering rate falls with speed. The bike's
   visual lean follows speed times steering. Traffic slows you through space and nudges, not a speed cap.
3. **Suspension layer (the jiggle).** Each wheel samples ground height at its contact point and drives a
   spring-damper (underdamped, damping ratio about 0.3 to 0.5). Body height, pitch and roll come from front/rear
   (and left/right) wheel displacement. A step edge adds a vertical kick proportional to speed times step height.
   The visual body and rider lag the physics body (secondary motion), and wheels are separate parts so they follow the ground.
4. **Roughness vibration.** Continuous high-frequency shake = surface roughness times speed, applied as micro body
   shake, handlebar wobble and a little camera shake. Use position-seeded deterministic noise so a road feels the same each pass.
5. **Ditches and drains.** Shallow pothole (1 voxel, 8 cm): jolt plus modest speed loss. Open drain or missing slab
   (about 3 voxels): wheel drop, speed scrub, steering yank; a bike hit side-on can stall or fall. Crawling out is slow.
6. **Feedback.** Camera shake and FOV, tyre/suspension audio, dust and mud particles, mobile haptics, honks.
7. **NPCs share the sampler.** They bump and slow on the same surface; only the cheap visual spring needs to run for distant ones.

## Starting values to tune by feel (guesses, not measured)

| surface | roughness | grip | note |
|---|---|---|---|
| fresh asphalt | 0.10 | 1.0 | smooth |
| patched | 0.35 | 0.95 | small steps |
| cracked | 0.50 | 0.9 | rattle |
| pothole edge | impulse | 0.85 | kick scaled by speed times depth |
| dirt/shoulder | 0.90 | 0.7 | dust |
| footpath tile | 0.40 | 0.9 | only via ramps |

Open questions: bike fall rules, whether cars and bikes share suspension parameters, how hard the speed penalty should bite.
