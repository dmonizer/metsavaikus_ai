# Performance implementation ledger

Baseline revision is `6fa67d6`. All timings are local unless explicitly attributed to the supplied captures. See [the findings](perf_findings.md) for baseline performance and outstanding experiments. Each implementation commit carries its own ledger entry.

Before changes, the Chrome SwiftShader shelter fixture produced vegetation luminance sums of 103530 / 0 / 103530 before pitching, while pitched and after packing. Rain sums were 48750 / 0 / 48750 outside, covered and restored. The shadow fixture measured 1447901 with light leakage and 0 with the shadow enabled.

## 1. Spatial shelter queries

Rain and vegetation fetch a 16 m cell's candidate row interval before the exact containment loop. Empty cells require one lookup. Rain also rejects low-alpha fragments before testing cover. The 75 × 75 RG float grid costs 45,000 bytes per world. Out-of-grid queries use the full footprint list.

Chrome SwiftShader reproduced all eight baseline luminance sums exactly, including tent removal and restored rain. Two restart cycles returned geometry and texture counts to the warm baseline. Type check, production build, 198 existing tests and the added rotated-corner/reindex regression passed. Hardware GPU time remains unmeasured.

## 2. Road distance

The implementation rejects distant segment bounding boxes, then evaluates contenders with the original projection, trail weighting, distance and tie behavior. This also accommodates callers supplying their own blueprints. The squared-distance prototype in the findings was an earlier experiment.

Run `node --import tsx scripts/bench-world-streaming.mjs` for 30 measured seed-2026 iterations following six warmups. Local before/after medians in milliseconds were 33.51 → 16.21 per 40,000 road queries, 17.89 → 11.95 per detailed terrain fill, and 7.97 → 5.12 per grass bake. The road checksum matched exactly. The combined SHA-256 of sampled terrain positions, normals, colors and grass matrices/colors matched at `11720fd75810c83007b39170f0935f2c8d864657a574eca22b68b50e7e8600e3`. Type check, build and all 199 tests passed.

## 3. Grass tile allocation and sampling

Each synchronous baker layer reuses double-precision sample coordinates, random values, Halton terms, and temporary matrix/color arrays. Cached tiles own their final shuffled buffers. This removes 2,060 sample-object allocations and 156,560 bytes of temporary matrix/color allocation per bake after initialization. The geometry hash matched entry 2 exactly.

Isolated sample generation for 50 tiles (all four layers, 30 timed batches) fell from 19.64 to 11.21 ms median. Whole-tile results varied. Three paired 60-tile runs with an 8 MiB V8 semi-space reported 63–64 GC events before and 61–62 after, with overlapping total GC times. Default-heap experiments also varied with nursery sizing. A reduction in browser GC pauses remains unverified. Type check, production build and 199 tests passed.

## 4. Bound terrain height modifiers

Village clearings and swamp islands affect height only inside their individual radii. Axis checks eliminate distant features before evaluating their Euclidean distance. The original radial falloff still runs for every potential contributor, including overlapping clearings and islands. This benefits all terrain-height consumers, including the four normal taps outside the WASM noise kernel.

Streaming benchmark medians immediately before/after were 11.22 → 7.74 ms per detailed terrain fill and 5.34 → 4.03 ms per uncached grass tile. The combined output hash and road checksum matched entry 2. Type check, build and 199 tests passed.

## 5. Mirror pass visibility

Added a main-camera frustum test against the full horizontal water disc. The padded test includes the complete rendered perimeter. It runs even above the lake, where a spherical bound frequently intersects a sky-facing camera. A rejected view invalidates the cached mirror so re-entry refreshes it on software GL.

Extended the Chrome rendering fixture with fixed lake, sky and shoreline cameras. Before the change all three requested a mirror pass. Afterward the sky-facing view skipped the pass, and both the downward view and the partial-disc view still rendered a reflection. Luminance sums stayed at 5721701 for the downward image and 6946816 for the sky image. Shelter and shadow checks, type check, production build and 199 tests passed. This saves a scene render only on qualifying frames.

## 6. Terrain shoreline shading

The color and roughness paths share one depth sample and the computed swash and draining-film masks. Wet color and wet roughness retain their separate response thresholds. A repeatable Chrome fixture renders actual seeded terrain with a fixed depth gradient, oblique light, two wind strengths and two wave phases. Full 128 × 128 RGBA hashes from SwiftShader matched before and after at 51735210 and 4235587217 respectively. Shader compilation, rendering checks, type check, build and 199 tests passed. The driver-dependent speedup remains unmeasured.

## 7. Water disc initialization

Removed the per-vertex depth attribute and its terrain sampling. The fragment shader consumed only the smoothed depth texture. At high detail this removes 14,641 height evaluations and 58,564 bytes of attribute storage per world creation. The disc indices, positions, normals, depth map, and reflection sampling are preserved. This improves setup cost. It has no expected steady-state FPS benefit. Both water luminance sums and both terrain image hashes matched entry 6. Type check, build, rendering checks and 199 tests passed.

## Outstanding measurements

The target GPU was unavailable locally. The CPU harness and SwiftShader image fixtures establish output parity on the sampled inputs. Hardware frame-time percentiles, per-pass GPU time, upload bandwidth and shader first-use stalls still need a repeatable hardware capture. The production terrain worker is recorded below. Partial instance uploads, shader prewarming and narrower shadow invalidation remain open experiments.

## Boardwalk visibility correction

The long deck batch used an 18 m structure sphere at the bog center, while sleepers used native instance culling. A fixed camera on the southeast leg of seed 2026 reproduced the missing deck when facing SE. Both batches now use the trail's full bounds for fog distance and native per-camera instance culling. The Chrome rendering fixture checks deck pixels in both directions from the same spot.

## 8. Terrain chunk worker

The terrain manager prewarms the spawn area on one module worker, then predicts nearby requests across all viewing directions. Adjacent detail bands overlap by 24 m. Replanning replaces queued work as the camera or quality distances move. The worker uses the live seeded terrain builder, including freshwater shaping, shoreline stitching, four normal samples per vertex, colors, UVs and splats. Index buffers and the bounded geometry cache stay with the renderer. A visible cache miss builds the exact requested mesh immediately. Worker startup or runtime failure falls back to the same builder locally. Startup now pays for the surrounding warm cache before enabling entry.

Across two seeds, the before/after SHA-256 of 24 meshes (all five attributes, indices and bounding spheres) matched `cf66a75f5aa5ff2c4ce3faefd5751cb2bb9b7fe65b378febd8cd8b76ec008fa7`. Chrome independently compared 18 real worker responses with uncached game builds byte for byte, including stream and bog-pool geometry at all three LODs. The browser check also covered camera turns after prewarming, zero synchronous mesh builds across those views, and disposal with work in flight. Performance reports expose the worker subtotal as `tWorkerBuild` within `tBuild`.

A production-game walk on seed 7013 used Chrome on a GTX 1650 Max-Q, fixed quality tier 2, clear weather and a 96 m route over 16 seconds. The worker delivered 46 additional meshes during the walk. Across 555 animation-frame intervals, p95 was 50.0 ms and the maximum was 83.5 ms. This is a single full-game hardware capture. A separate headless run forced worker creation to fail and verified the same route completed in fallback mode.

## 9. Four-leg production walking replay

Run `npm run perf:run` for an unattended hardware capture at Ultra. The runner clicks through the ready title and the default rucksack before starting the walks. The road and forest legs cover streaming, drawing, sound and simulation from different locations. The mist and rain legs traverse the same bog shore under the same wind and starting light. The replay records actual mirror passes, with separate asynchronous GPU measurements for the mirror and main view. The [replay guide](perf-replay.md) lists the scene-specific CSVs, summaries and comparison command.

During verification the first runner wrote horizontal positions alongside normal locomotion. Recorded consecutive positions confirmed the reported forward/back motion, including a 0.79 m reverse step in the forest. The final controller supplies speed and bounded steering during physics substeps. Each leg checks the observed positions against its scheduled track and rejects a backward step over 10 cm. Earlier position-driven captures have a different protocol version.

The first validated protocol-v3 run used Chrome 156.0.8078.79 and an NVIDIA GTX 1650 Max-Q at 1280 × 720, pixel ratio 1 and Ultra. The 100-second traversal recorded 4,864 frames. Every scene recorded zero backward displacement between successive frames. Maximum deviation from the scheduled track was 1.60 m in the forest. This is an instrumented baseline from a working tree that included separate soundscape changes.

| Scene | Frames | Average FPS | Frame p95 | Reflection passes | Valid mirror GPU samples | Mirror GPU p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Village road, clear | 924 | 37.0 | 36.7 ms | 924 | 922 | 6.02 ms |
| Forest, rain | 1,238 | 49.5 | 28.7 ms | 0 | 0 | — |
| Bog shore, mist | 1,366 | 54.7 | 25.0 ms | 1,366 | 1,364 | 2.87 ms |
| Bog shore, rain | 1,336 | 53.5 | 27.0 ms | 1,336 | 1,333 | 3.06 ms |

The run directory is `perf-runs/2026-11-28T09-08-25.863Z-FxReAG`. Each scene has 29 independently readable sections. For this baseline, use `reflection-gpu bog-shore-rain` as the last two arguments to `perf:compare` to inspect mirror GPU timings. Pending GPU queries at the end of a leg are excluded.

## 10. Rust terrain noise grid

The first Rust slice replaces the lattice hash, smooth noise and batched fBm grid. Seeded terrain shaping, normal samples and mesh density keep their existing implementations. On Node 22, alternating against the handwritten kernel from `95e7220`, p50 noise-grid time in microseconds changed from 7.54 to 5.79 (7×7), 26.44 to 19.48 (13×13), 94.41 to 69.78 (25×25), and 367.77 to 282.91 (49×49). Each result is the median of 30 warm batches. These are isolated grid timings.

All 128 grid outputs and 512 culling results in the kernel benchmark matched the original bytes. A separate comparison of 24 entire meshes across seeds 2026 and 7013, four locations per seed and all three LODs matched every position, normal, color, UV and splat byte. Combined attribute SHA-256 was `4992797c434d7630001b97582bfb821e8b382b0956e84c9dd3b87f3af2abe8cb`.

## 11. Rust terrain chunk culling

The culler now lives beside the noise kernel in the compiled Rust module. The hand-assembled module is gone. The culler retains the original float32 plane tests and squared LOD thresholds. Its 121-slot game adapter, including both input copies and the LOD output copy, measured 0.780 µs p50 and 0.836 µs p95 against 1.028 µs and 1.364 µs for the original implementation in alternating batches. The combined noise and culling digest stayed `a1944629caef3b9b51535b2eab13c5d873be1c7be68b6549725763137d63dc27`. Tangent spheres and exact LOD and maximum-range boundaries also have explicit regression coverage.

### Production replay after both Rust ports

All three runs used the same four routes, GTX 1650 Max-Q, Chrome 156, 1280 × 720 Ultra, loadout and local soundscape changes. WASM was active throughout. The original build was repeated after the Rust run because the candidate was slower than the saved baseline in all four scenes. The two original runs have identical production bundle fingerprints. All three runs recorded zero synchronous terrain builds and zero backward steps.

| Scene | Original baseline FPS / frame p95 | Rust FPS / frame p95 | Original repeat FPS / frame p95 |
| --- | ---: | ---: | ---: |
| Village road, clear | 37.0 / 36.7 ms | 33.1 / 45.4 ms | 28.8 / 48.0 ms |
| Forest, rain | 49.5 / 28.7 ms | 44.4 / 33.1 ms | 42.5 / 34.9 ms |
| Bog shore, mist | 54.7 / 25.0 ms | 45.6 / 33.8 ms | 46.7 / 34.0 ms |
| Bog shore, rain | 53.5 / 27.0 ms | 49.1 / 30.4 ms | 49.2 / 31.5 ms |

Rust's frame p95 fell between the original runs in every scene. Its main-thread terrain update measured 0.2 ms p95 throughout. Worker build p95 against the fresh original control was 40.3 vs 55.0 ms on the road, 56.9 vs 50.8 ms in the forest, and 52.9 vs 60.4 ms at the misty bog. The warm rainy bog built no new chunks. The alternating kernel benchmark measured a speedup. Run-to-run variation leaves the whole-game FPS effect unresolved.

Local run IDs in execution order are `2026-11-28T09-08-25.863Z-FxReAG` (original), `2026-11-28T09-26-07.697Z-VShG0z` (Rust, revision `78611c5`), and `2026-11-28T09-30-49.779Z-50uQ1Z` (original repeat, revision `95e7220`). All are under `perf-runs/`.

An exploratory Node comparison of twelve seed-7013 whole chunks measured 107.63 ms original vs 121.04 ms Rust with two separate JavaScript adapter implementations and six warmup batches. Repeating with the same adapter for both WASM binaries and twelve warmup batches measured 29.77 vs 28.96 ms across 36 measured pairs. The whole-chunk result is sensitive to the host and warmup. Use the isolated kernel comparison for attribution.

## 12. Indexed tree geometry

Birch, pine, bog pine, spruce, lone spruce and sapling trunk and crown meshes now share identical vertices within each finished geometry. Each index references a complete position, normal, UV and color record. The tree materials do not use vertex IDs. A regression test expands all 28 indexed meshes and compares every attribute byte, triangle order and material group to the original builders. A second test exercises a deliberate hash collision and signed zero.

| All tree templates combined | Original | Indexed |
| --- | ---: | ---: |
| Triangles | 4,956 | 4,956 |
| Stored vertices | 14,868 | 6,348 |
| Attribute and index bytes | 654,192 | 309,048 |

The 345,144 bytes saved are for the shared tree templates. Instancing reuses those buffers across the forest. Indexing gives the GPU the opportunity to reuse a transformed vertex within a draw. The extent of that reuse depends on the driver and triangle order.

### Construction and fixed-camera draws

In a fresh Node process, building the original 28 meshes took 77.86 ms on first use. Indexing them added 25.35 ms. After six warmups, the original build took 11.88 ms median and indexing added 2.06 ms across 18 measured sets. A separate process observed 39.88 ms for the first index pass and 4.11 ms warm.

A fixed-camera Chrome fixture drew all 28 meshes at 96 instances each, 475,776 triangles per render, using a Lambert material and the production wind shader at fixed time. The 512 × 384 RGBA images matched in every pixel, with 83,868 pixels distinct from the background. On the GTX 1650 Max-Q, eight renders per GPU timer, eight warmup pairs and 64 measured pairs with alternating draw order gave **0.523 ms original and 0.285 ms indexed** per render at the median. The indexed version was faster in 62 of 64 paired batches. A second batched run measured 0.553 → 0.285 ms, again with zero differing pixels. A single-render-per-timer pilot was noisier, with medians of 1.79 and 1.35 ms. This fixture isolates tree drawing and excludes textures, terrain, shadows and water.

The local indexed run directory also contains `tree-gpu-batches.json`, `tree-gpu-single.json` and `tree-construction.log`.

### Production Ultra replay

The two full production walks ran in fresh Chrome 156 profiles at 1280 × 720, seed 7013, on the GTX 1650 Max-Q. Both used the Rust terrain backend and the same local sound assets. All routes passed the position checks with zero backward steps.

| Scene | Average FPS, original → indexed | Frame interval p95, ms | Main GPU p95, ms | Mirror GPU p95, ms |
| --- | ---: | ---: | ---: | ---: |
| Village road, clear | 20.3 → 28.0 | 87.6 → 51.7 | 21.28 → 10.40 | 9.96 → 7.27 |
| Forest, rain | 41.8 → 40.1 | 34.7 → 36.1 | 11.88 → 12.70 | — |
| Bog shore, mist | 46.5 → 43.2 | 32.0 → 37.1 | 5.58 → 6.28 | 3.72 → 4.14 |
| Bog shore, rain | 44.3 → 46.6 | 35.8 → 33.7 | 5.72 → 5.45 | 4.30 → 3.21 |

Verification jobs overlapped the original road leg. An earlier unindexed run recorded 33.1 FPS on the road, 44.4 in the forest and 49.1 at the rainy bog. The road comparison is confounded, and the walks do not establish a general FPS gain. The forest main GPU median was 8.94 → 8.85 ms. The rainy bog mirror median was 1.74 → 1.72 ms across 1,104 and 1,162 valid samples.

Navigation to the enabled title button and ready world canvas took 26.53 s original and 29.08 s indexed. Each figure is a single end-to-end observation that includes loading assets and preparing the world. Compare `titleReadyMs` in the run manifests. Local run IDs are `2026-11-28T10-01-15.121Z-BHCYaR` (unindexed) and `2026-11-28T10-05-42.956Z-vvCyx8` (indexed). The earlier unindexed run is `2026-11-28T09-26-07.697Z-VShG0z`.

## 13. Stream segment lookup

Terrain height, water and vegetation sampling project positions onto stream centerlines, then interpolate the nearest channel's width, bed depth, surface height and flow. The generated blueprint now places each segment in its overlapping 16 m cells, padded by the larger endpoint half-width plus the full 4.5 m bank margin. Candidates retain path order so ties pick the original winner. Blueprints without an index use the linear scan.

Seed 7013 contains three streams with 75 segments in total. Their 125 local cells hold 236 segment references. Queries inside the stream bounds examine an average of 1.89 segments per cell when cells are weighted equally. The previous scan examined 21–28 segments depending on the stream.

Run `node --import tsx scripts/bench-stream-sampling.mjs` to alternate indexed and linear lookups on seed 7013. The benchmark samples across both banks and hashes positions, normals, colors, UVs and splat weights for full-detail stream terrain.

Six warmup pairs followed by 20 measured pairs, alternating execution order in Node 22, yielded the following medians. Full-chunk timings include mesh allocation, terrain evaluation, normals, UVs, splats and stitching.

| Seed 7013 batch | Linear scan | Indexed |
| --- | ---: | ---: |
| 6,318 stream samples | 37.45 ms | 8.79 ms |
| Six complete LOD 0 chunks | 628.15 ms | 284.82 ms |

A separate comparison against the parent revision matched 150 complete terrain meshes byte for byte across seeds 7013 and 2026, all three LODs and both WASM and JavaScript compute. Mesh SHA-256 was `4529e805b463fa3f5ea8b546336e09e71b6229d1174e59f9373bea53c25a0911`. All 30 streamside grass tiles also matched, including every layer’s matrices, colors, culling bounds and the tile sphere. Grass SHA-256 was `033cc695b213a64b05cc8a57d18f87ebfb3f5b2d3d553c1ca51b5c3f8934f46a`.

### Unattended Ultra replay

Control `2026-11-28T10-29-19.681Z-4X57xX` and indexed `2026-11-28T10-33-30.480Z-fajmtN` completed all four walks with matching protocols, default inventory, Chrome 156 and GTX 1650 Max-Q. Both used the same local soundscape changes. The control's production bundle also matches the earlier manually entered indexed-tree baseline. One earlier unattended control (`2026-11-28T10-25-59.311Z-TdeDx2`) failed the 4 m forest route check at 4.60 m and is excluded.

| Scene | Average FPS, control → indexed | Frame interval p95, ms | Worker build p95, ms |
| --- | ---: | ---: | ---: |
| Village road, clear | 16.8 → 15.4 | 85.8 → 87.1 | 85.3 → 110.7 |
| Forest, rain | 21.3 → 22.4 | 67.1 → 61.8 | 71.4 → 52.5 |
| Bog shore, mist | 24.6 → 23.5 | 63.5 → 62.3 | 88.5 → 77.8 |
| Bog shore, rain | 25.2 → 26.0 | 59.0 → 57.0 | No worker builds |

Filtering each scene's `terrain-worker.csv` to chunks intersecting stream bounds and matching coordinate and LOD across runs gives 20 shared keys in the forest. Their median worker time fell from **9.05 to 4.20 ms**. Three such keys on the road measured 1.90 → 1.00 ms. Neither bog leg built a stream-area chunk. The paired walks show mixed frame rates, including a slower road leg.

## 14. Grass tile prefetch

The instrumented synchronous control on 29 November (`2026-11-29T12-48-33.741Z-x0SSW1`) recorded 56 tile bakes on the village road, 60 in the rainy forest, 54 at the misty bog and zero on the warm rainy bog. Across the 22 vegetation updates above 50 ms, the synchronous baker accounted for 1,981 of 2,068 ms. Selection and instance packing peaked at 2.4 ms in that run.

A dedicated worker uses the same seeded baker and permanent shelter footprints as the synchronous path. It transfers the matrices and colors for blades, short grass, moss and tall undergrowth. The world prewarms grass alongside terrain before enabling entry. During play the main thread keeps the existing distance, frustum, ring density, selection order and upload rules. It can build a missing tile immediately within the existing per-update budget.

The first worker attempt (`2026-11-29T12-51-27.483Z-chvsyn`) was interrupted before saving a scene. A subsequent attempt (`2026-11-29T12-55-32.732Z-bQejUm`) failed the village route check after advancing about four metres. The replay formerly stored its forward input in the keyboard state cleared on window blur. The matched runs below drive forward directly from the replay input at each physics step. The control passed with a deliberately dispatched blur during the village walk. The original route tolerance and hidden-tab check apply to both runs.

### Matched Ultra walks

The synchronous control is `2026-11-29T12-57-44.512Z-r1TboB`. The worker candidate is `2026-11-29T13-00-36.243Z-WRaOYc`. Both completed all four seed-7013 routes on the GTX 1650 Max-Q, Chrome 156, at 1280 × 720 and pixel ratio 1 in the same desktop session.

| Scene | Frames over 50 ms, control → worker | Worst vegetation update, ms | Average FPS | Worker tiles accepted |
| --- | ---: | ---: | ---: | ---: |
| Village road, clear | 14 → 3 | 98.9 → 38.6 | 48.2 → 47.5 | 57 |
| Forest, rain | 6 → 0 | 89.4 → 7.1 | 58.3 → 59.2 | 88 |
| Bog shore, mist | 6 → 0 | 74.8 → 7.1 | 59.0 → 59.7 | 66 |
| Bog shore, rain | 1 → 0 | 1.5 → 1.5 | 59.7 → 59.9 | 0 |

Over 100 measured seconds, 20 control vegetation updates exceeded 50 ms. None did in the candidate. The control baked 170 tiles during the measured walks. The worker accepted 211 tiles, including the extra ring, with zero synchronous bakes and zero deferred admitted tiles on all four legs. Startup to title readiness was 20.3 s vs 21.8 s for this pair. The earlier 55.2 s control was in a different desktop session. The clearest measured improvement is in long frames on cold traversals.

The browser fixture compared all four layers and the tile sphere for ten worker outputs across two seeds, including permanent and temporary footprints, bog and empty tiles. With worker creation deliberately denied, the synchronous path produced byte-identical packed matrices and colors for all 7,628 active grass instances at the same spawn and quality settings. The fixture also retired a worker with a tile in flight and verified the shared queue against 18 terrain meshes.

## 15. Shared scene transforms for the mirror and main view

The replay probe times the root scene's `updateMatrixWorld` calls separately for the mirror and main view. In the Ultra village-road control each of the 630 measured frames performed both walks. The second walk cost 0.75 ms on average and 1.1 ms at p95. The mirror draw already incorporates simulation changes for the current frame. The main draw can reuse those matrices until the next simulation update. Each camera still performs its own culling, shading and draw submission. Frames without a mirror pass use the normal scene update.

The instrumented control is `2026-11-29T13-14-29.129Z-D3BSJF`. The candidate is `2026-11-29T13-17-18.140Z-2udzcE`. Both completed the four seed-7013 Ultra walks on the GTX 1650 Max-Q at 1280 × 720. Every measured village and bog frame rendered a reflection. The forest performed one main scene walk and zero mirror passes on both builds.

| Scene | Total render wall time p95, control → shared | Main render wall time p95 | Average FPS |
| --- | ---: | ---: | ---: |
| Village road, clear | 9.6 → 10.7 ms | 4.6 → 4.7 ms | 25.2 → 20.8 |
| Forest, rain | 4.6 → 4.8 ms | 4.6 → 4.8 ms | 43.1 → 38.1 |
| Bog shore, mist | 6.0 → 4.4 ms | 2.9 → 1.6 ms | 37.0 → 36.7 |
| Bog shore, rain | 5.7 → 4.5 ms | 2.8 → 1.6 ms | 37.0 → 35.3 |

The village-road median total render time fell from 6.3 to 5.6 ms. Its p95 rose in the separate candidate run, and the forest also ran more slowly despite retaining the same update path. These full runs show no overall FPS gain.

To control for differences between runs, a temporary benchmark build alternated the policies on successive reflected frames in blocks of four (shared, original, original, shared). It used the same scene, weather, cameras, production shaders and replay controller. For each reflected frame, `mainMatrixWalks` in `renderer.csv` identifies the path. The run is `2026-11-29T13-20-08.326Z-gLOBml`.

| Alternating run | Measured original / shared frames | Total render p50, original → shared | Total render p95, original → shared |
| --- | ---: | ---: | ---: |
| Village road, clear | 267 / 268 | 6.8 → 6.0 ms | 11.0 → 9.0 ms |
| Bog shore, mist | 466 / 468 | 4.2 → 3.3 ms | 6.1 → 5.1 ms |
| Bog shore, rain | 449 / 449 | 3.9 → 3.1 ms | 5.3 → 4.6 ms |

The browser fixture rendered the production water pass at two fixed positions of a moving shadow caster. Comparing every RGBA byte gave zero differing pixels in the main target and in the mirror target at both positions. Moving the caster changed 1,216 main-view pixels and 958 mirror pixels. Turning off its shadow changed 52 main-view pixels.

## Seed 47683 gravel-road startup

Focused Vite dev-server run group `2026-12-02-road-startup`. A fresh visible Chrome profile entered both menus, moved to the reported road position (−53.76, −279.54), faced yaw 103.3°, pitch −2.29°, and walked straight at 4 m/s for 15.63 seconds. Chrome ran maximized on the primary display with the GTX 1650 Max-Q. Each capture confirmed Ultra, pixel ratio 1.50, a 2560×1321 viewport and a 3840×1981 backbuffer. Reflections, shadows and audio were enabled. These are first-play measurements with a synthetic straight path. They do not measure title readiness or reproduce the original camera turns.

| Run | FPS | Mirror passes / frames | Frames over 50 ms | Longest reflection call |
| --- | ---: | ---: | ---: | ---: |
| `road-max-base`, pre-split 709bb40 | 22.0 | 341/341 | 72 | 269.2 ms |
| `road-max-split`, split 96b9a26 | 21.3 | 330/330 | 98 | 265.0 ms |
| `road-max-fixed`, wet footprint + horizon | 29.1 | 0/450 | 1 | 0.1 ms |

The seed's 427 m shared bog disc straddles the camera frustum across dry ground. The lake disc also intersecting the reported views had its nearest edge 335–384 m away, beyond the standing-water shader's maximum 234 m horizon. The CPU selector now uses that same horizon and a conservative cover of the bog depth texture's potentially wet texels, padded for linear filtering. The measured mirror cost is elapsed submission time and can include driver waits.

Repeating in reverse order with the working checkout's sound configuration gave 21.1 FPS for the split and 28.3 FPS with the fix (`road-local-split` and `road-local-fixed`). Mirror passes fell from 327/327 to 0/439 and frames over 50 ms from 104 to 7. During the first five measured seconds the averages were 20.6 and 27.4 FPS, with worst frames of 259 and 58 ms respectively. The original sub-10 FPS interval was not reproduced in this Chrome run.

## Firefox startup at Ultra and 150%

Run group `2026-12-02-firefox-ultra-150` used fresh Firefox profiles, a maximized 2560×1323 viewport, seed 47683 and real W-key input from spawn on the Vite dev server. Every measured frame reported Ultra and 1.50×, with a 3840×1984 backbuffer. The control and fix used the same local sound configuration and default loadout. Time windows start when input measurement begins. FPS is frame count divided by the summed frame intervals in each window.

| Firefox walk | First 5 s | 5–10 s | 10–15 s |
| --- | ---: | ---: | ---: |
| `ff-ultra-base-profile`, 709bb40, pre-split (old mirror selector and committed sound config) | 9.0 | 11.3 | 11.2 |
| `ff-ultra-main-profile`, 899ce4b, corrected mirror selector | 11.5 | 12.3 | 12.8 |
| `ff-ultra-tree-index`, corrected selector and restored tree indices | 16.9 | 17.3 | 17.9 |
| `ff-ultra-tree-index-repeat`, restored tree indices, reverse-order run | 17.5 | 17.9 | 19.1 |
| `ff-ultra-main-repeat`, 899ce4b, reverse-order run | 17.1 | 18.1 | 18.7 |

The reverse-order pair reduced the first-window difference from 5.4 to 0.4 FPS. The control varied substantially between sessions. These runs establish the missing geometry optimization but do not establish a repeatable FPS gain of the initial magnitude or reproduce the reported recovery to 30 FPS.

The layer extraction in `34101b3` omitted the call to `indexTreeGeometry` for six tree families. The helper and its direct tests survived. Restoring it before layer creation reuses identical vertices across the same triangles. The production-layer regression test fails on the unindexed birch trunk on 899ce4b. The existing per-attribute test checks expansion of every tree geometry against its original bytes.

At a fixed near-spawn road position (−62.72, −277.42), suppressing all wind-animated vegetation draws twice for diagnosis yielded 28.9 and 30.4 FPS. Interleaved full-scene windows ran at 13.0–13.8 FPS. Skipping terrain alone gave 14.0 FPS. Those experiments isolated draw cost and were excluded from the fix. Waiting 12 seconds before walking on the control also left the first six walking seconds around 12 FPS.

## Firefox audio unlock under a shared CPU quota

The submitted Firefox profile for seed 47683 included process CPU counters for the whole browser. Relative to the first gameplay canvas click, they totalled 4.02, 4.03 and 4.02 CPU cores over seconds 0–6, 6–12 and 12–18. The running browser's systemd unit had a 400 ms CPU budget per 100 ms period shared across processes. At seconds 21–23 the total fell to 2.57 cores and the game delivered 39 animation callbacks in two seconds. Media decoder threads appeared in the game and utility processes during the slow window. This profile and the earlier F8 capture came from separate walks. The native profile does not attribute every decoder thread to a specific asset.

Run group `2026-12-02-firefox-cpu-quota` used an isolated Firefox session with the same quota, the current local sound definitions, Ultra at 150%, and forward input from spawn. The window entered fullscreen at gameplay entry and reached 3840×2160. The game captured from the first gameplay frame. An audio probe recorded the start, completion and PCM size of each decode. The two eager preload loops already existed before the split in `709bb40`. The fix serializes background loads and lets active voices bypass the backlog through the same file cache.

| Run | Peak simultaneous decodes | First 2 s FPS | First 6 s FPS | 6–12 s FPS | Worst frame in first 6 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| `forest-capped` | 66 | 8.2 | 13.6 | 18.2 | 259 ms |
| `forest-serial` | 1 | 15.0 | 16.3 | 17.9 | 137 ms |
| `forest-ondemand` | 6 | 13.9 | 16.1 | 17.7 | 154 ms |
| `forest-control-repeat` | 66 | 6.4 | 11.2 | 17.8 | 487 ms |

The first and last runs used the original eager loader. The serial experiment queued every decode in the browser harness. The actual change (forest-ondemand) queued only background preloads. All runs decoded 66 recordings, about 341 MiB of PCM each run. These fresh profiles verify the burst reduction and show its largest effect during startup. The original multi-tab session has yet to be retested with the fix.

## Ground-cover draw culling, Firefox Ultra at 150%

Seed 47683, four-core Firefox quota, actual W-key walk and fullscreen 3840×2160 after entry. In the 6–12 s and 12–18 s walking windows, FPS changed from 18.2 to 18.4 and 18.7 to 19.1. At x ≈ −86 the draw set dropped from 41,413 to 25,938 grass instances, with 1.62 M → 1.23 M foliage triangles. At a fixed road pose, four interleaved reference windows measured 55.32, 57.14, 57.85 and 56.84 ms per frame, and the four culled windows measured 55.09, 55.34, 56.38 and 55.48 ms. These are wall times, including presentation. Fixed-pose comparisons used the same frame loop and retained the seeded selection on both sides.

Twelve hardware Firefox color readbacks (832×480, six posed cameras plus horizontal mirror views, real foliage textures, shadow caster and receiver, fixed wind and sunlight) matched byte for byte. The independent reference used the pre-culling grass packer. The new path reserves about 4.1 MiB of selection buffers at the highest layer capacities. Run group `2026-12-02-vegetation-culling`.

## Per-instance tree LOD culling after grass culling

Same Firefox run group and road. Alternating the tree filter in a single fixed-camera session gave 55.13 ms/frame for grass-only and 54.67 ms/frame with both changes, pooled across four windows per variant. Individual windows overlap. In separate W walks the 6–12 s averages were 18.2 FPS original, 18.4 grass-only and 18.8 combined. The 12–18 s averages were 18.7, 19.1 and 19.1 FPS respectively. The tree-specific frame-time gain is small relative to run variance.

At the first image comparison pose, the separate vegetation and receiver fixture submitted 986,526 triangles originally, 791,383 after grass culling, and 760,117 after both. Twelve interleaved four-render batches per version at 3840×2160, synchronized by pixel readback, gave median wall times of 14.25, 13.38 and 13.38 ms/render. These are isolated render measurements with a cached shadow map. Across the six fixed poses the combined build again matched all original RGBA views including mirror views with regenerated shadows. The regression test also checks the shadow-caster transforms and associated instance colors.

## 16. 4K Ultra Chrome GPU/CPU frame-loop optimizations

Baseline revision `78ff8a5`, implemented across five commits on `main` (`b7b73e5`, `390d0d9`, `ce3236f`, `dce487d`, `a3531d5`), targeting Chrome fullscreen Ultra at 150% resolution scale (`2560×1440` viewport → `3840×2160` backbuffer) on NVIDIA GTX 1650 Max-Q with zero visible graphics quality loss:

1. `b7b73e5`: Indexed all 12 deduplicable understory geometries via `indexTreeGeometry`; moved instanced shelter exclusion and distance/LOD fade culling to the vertex stage (`gl_Position` collapse); added tight freshwater lake reflection footprints, near-plane-clipped screen-space scissoring (`waterReflectionScissor.ts`), horizon-clamped `reflectionCamera.far`, and Snell-distance reflection pass culling for player-centered foliage/mushrooms.
2. `390d0d9`: Added opt-in vertex culling on instanced stream decorations, AABB/frustum visibility and shadow-casting gates on stream batches, dry-land GPU sleep (`setWaterPresent`) for the 512×512 water simulation, CPU-hoisted dapple offset and distance-guarded branches in the terrain shader, and zero-intensity directional shadow skip.
3. `ce3236f`: Replaced 5× per-pixel `vogelDiskSample` trig in `shadowmap_pars_fragment` with a single `cos`/`sin` `mat2` rotation of precomputed Vogel offsets, added back-face directional shadow skip, and tuned foliage card anisotropy (`1` on grass cards, `<= 2` on tree/fern/bush leaf cards while keeping full anisotropy on terrain, roads, bark, stone, moss, and architecture).
4. `dce487d`: Guarded dead/out-of-range point lights and inactive spot lights before shadow/BRDF evaluation (`litShaderOptimizations.ts`), converted ultra-matte normal-mapped moss and bark layers to `MeshLambertMaterial` with an `uEnvScale`-driven energy-conserving diffuse + grazing-Fresnel outdoor sky fill (verified against 1:1 4K side-by-side crops across all four scenes, mean luminance within 0.04–0.39 / 255), set `alpha: false, stencil: false` on `WebGLRenderer`, removed redundant per-frame `dataset.drawCalls`/`dataset.triangles` DOM writes, deferred `renderer.shadowMap.needsUpdate` past the reflection pass, and hid submerged stream pebbles/twigs during planar reflections.
5. `a3531d5`: Added `staticTransforms.ts` to freeze `matrixAutoUpdate`/`matrixWorldAutoUpdate` across static scene subtrees (terrain, instanced foliage, freshwater, boardwalk, wells, static fences, batched building shells, mushrooms, lying stumps, and resting dynamic props), batched lying-stump bark sub-meshes, and added distance/frustum culling for stumps and resting dynamic props.

### 4K Ultra Chrome (`3840×2160`, 10 s walking per scene, VSync ON, GTX 1650 Max-Q)

| Scene | Baseline `78ff8a5` FPS / `totalGpuP50` / `p95` | Final `a3531d5` fullscreen FPS / `totalGpuP50` / `p95` | `cpuTickP50` | `calls` |
| --- | ---: | ---: | ---: | ---: |
| `village-road-clear` | 16.3 / 23.19 / 34.26 ms | **39.2** / **13.11** / **15.14 ms** | 4.3 ms | 120 |
| `forest-rain` | 16.6 / 25.39 / 33.99 ms | **40.5** / **12.86** / **14.94 ms** | 4.0 ms | 121 |
| `bog-shore-mist` | 18.5 / 21.22 / 32.73 ms | **47.4** / **12.30** / **14.20 ms** | 2.3 ms | 27 |
| `bog-shore-rain` | 16.7 / 21.86 / 32.56 ms | **54.0** / **11.65** / **13.40 ms** | 1.9 ms | 26 |

### Official `npm run perf:run` production walking replay (`1280×720`, scale 1, Ultra)

Run ID: `perf-runs/2026-12-03T10-25-10.602Z-RdPVyn` (`titleReadyMs = 18962`). Compared against `perf-runs/2026-11-29T13-29-14.746Z-OinDp5` on `village-road-clear`: `frameTimeMs.p95` dropped `29.9 → 17.5 ms`, `tickCpuMs.p50` `5.8 → 4.0 ms`, `mainGpuMs.p50` `5.64 → 2.75 ms`, `reflectionGpuMs.p50` `3.95 → 1.51 ms`, and `renderGpuMs.p50` `9.68 → 4.14 ms` (`p95` `11.66 → 5.07 ms`).

| Scene (`RdPVyn`) | Frames | Average FPS | Frame p50 / p95 | Tick CPU p50 | Main GPU p50 | Mirror GPU p50 | Render GPU p50 / p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `village-road-clear` | 1,464 | 58.6 | 16.7 / 17.5 ms | 4.0 ms | 2.75 ms | 1.51 ms | 4.14 / 5.07 ms |
| `forest-rain` | 1,479 | 59.2 | 16.7 / 17.4 ms | 4.6 ms | 2.66 ms | 1.58 ms | 4.21 / 5.00 ms |
| `bog-shore-mist` | 1,498 | 60.0 | 16.7 / 17.5 ms | 2.2 ms | 2.00 ms | 1.18 ms | 3.20 / 4.03 ms |
| `bog-shore-rain` | 1,498 | 60.0 | 16.7 / 17.3 ms | 2.0 ms | 1.98 ms | 1.16 ms | 3.15 / 3.92 ms |


## 17. Expanded 4.8 km world

Compared the 1.2 km world at `6bbc76f` (run `2026-12-03T11-35-33.632Z-5SOOFS`) with the 4.8 km world (run `2026-12-03T11-42-33.245Z-ODmWH7`). Both used Chrome, Ultra at 1280 × 720, one fresh browser profile per run, seed 7013, and the same GTX 1650 Max-Q machine. Title readiness was 20,598 ms and 18,899 ms respectively.

| Scene | Mean frame time | p95 frame time |
| --- | ---: | ---: |
| Village road | 18.19 → 19.06 ms | 25.2 → 28.4 ms |
| Forest in rain | 17.21 → 17.05 ms | 19.0 → 20.8 ms |
| Bog shore in mist | 16.68 → 17.24 ms | 18.3 → 20.1 ms |
| Bog shore in rain | 17.61 → 17.93 ms | 27.9 → 21.3 ms |

The forest leg used the same waypoints. The road and bog legs followed equivalent features in the two layouts. This was one complete run per layout. Route differences and normal run-to-run variation limit the conclusions about the cost of the new world size.
