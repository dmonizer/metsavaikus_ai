import type { SoundDefinition } from '../../soundscape/types';

/*
 * ============================================================================
 * SoundDefinition Reference & Examples (see src/soundscape/types.ts)
 * ============================================================================
 *
 * Shared input formats:
 *   DurationInput : number (ms) | string ('250ms' | '3s' | '5m' | '1h')
 *   DistanceInput : number (m)  | string ('15m' | '1.5km')
 *   RangeInput    : number | [min, max]
 *   ClockDomain   : 'simulation' | 'real'
 *   BusId         : 'master' | 'environment' | 'environment.ambience'
 *                 | 'environment.weather' | 'environment.weather.rain'
 *                 | 'environment.weather.wind' | 'environment.weather.thunder'
 *                 | 'environment.water' | 'environment.wildlife'
 *                 | 'environment.wildlife.birds' | 'environment.wildlife.mammals'
 *                 | 'environment.wildlife.insects' | 'player' | 'player.movement'
 *                 | 'player.breathing' | 'player.vocalisation' | 'player.equipment'
 *                 | 'objects' | 'weapons' | 'music' | 'ui'
 *   FeatureType   : 'river' | 'bog' | 'water' | 'road' | 'village' | 'campfire' | 'shelter'
 *   WeatherType   : 'clear' | 'mist' | 'cloudy' | 'rain' | 'light_rain' | 'storm'
 *   BiomeId       : 'village' | 'abandoned' | 'island' | 'swamp' | 'road'
 *                 | 'thicket' | 'forest' | 'meadow' | 'marsh'
 *   SurfaceMaterial: 'forest_floor' | 'grass' | 'gravel' | 'soil' | 'mud' | 'wood'
 *                 | 'wooden_boardwalk' | 'wooden_floor' | 'decrepit_wooden_floor'
 *                 | 'stone' | 'concrete' | 'metal' | 'glass' | 'snow' | 'ice' | 'water'
 *   GaitType      : 'walk' | 'run' | 'sprint' | 'crouch' | 'wade' | 'swim' | 'jump' | 'land' | 'slide'
 *
 * ----------------------------------------------------------------------------
 * Plain-English Glossary: What Each Option Actually Means
 * ----------------------------------------------------------------------------
 *
 * CLOCKS (`clock`)
 *   'simulation' : Uses in-game world clock (speeds up during sleep/time-scale, pauses when sim is paused).
 *   'real'       : Uses real wall-clock time in seconds/ms (best for UI, impacts, cooldowns).
 *
 * TRIGGER TYPES (`trigger.type`)
 *   'event'        : Fires only when the game emits a specific event (e.g. 'water.impact.stone', 'player.jump').
 *   'continuous'   : Always-on bed/layer (like forest ambience or rain); starts when conditions are true, stops when false.
 *   'state_driven' : Like 'continuous', but controlled by live player/material state (footsteps, wading, swimming, breathing).
 *   'stochastic'   : Random wildlife/nature one-shots checked on an interval or rate with a probability roll (e.g. occasional owl/splash).
 *   'scheduled'    : Plans a target count of occurrences (`occurrencesPerWindow`) spread across a time window (e.g. 2–4 cuckoos per morning).
 *   'repeating'    : Repeats on a timer (`interval`) while conditions remain true.
 *
 * ASSET SELECTION (`playback.selection`) - how a clip is picked when `assets` has multiple entries:
 *   'weighted'    : Random roll biased by each asset's `weight` (weight 2 plays ~2x as often as weight 1). Repeats can happen back-to-back.
 *   'random'      : Pure uniform coin-flip across all assets (ignores weights; can play the same clip twice in a row).
 *   'sequential'  : Plays in strict order 0 -> 1 -> 2 -> 0 -> 1...
 *   'shuffle_bag' : Like drawing cards from a shuffled deck — plays EVERY clip once in random order before reshuffling,
 *                   so you get variety without hearing the same clip 3 times in a row while another never plays.
 *   avoidConsecutiveRepetition : Extra guard that tries not to pick the exact same clip twice in a row (even across reshuffles).
 *
 * CONCURRENCY POLICY (`playback.concurrencyPolicy`) - what happens if a sound hits `maxInstances` (or its bus cap):
 *   'allow'                   : Ignore the cap and layer the new sound on top anyway.
 *   'reject_new'              : Drop/ignore the new sound; keep existing ones playing.
 *   'restart'                 : Cut off the existing instance and start the new one from 0:00 (good for UI clicks / rapid re-triggers).
 *   'replace_oldest'          : Stop the oldest playing instance so the newest one can play (good for splashes/impacts).
 *   'replace_quietest'        : Stop the quietest playing instance (only if its priority <= new priority) to make room.
 *   'replace_lowest_priority' : Stop the lowest-priority playing instance (only if strictly lower priority than the new sound).
 *   'queue'                   : Wait until a slot frees up and play it then, unless it waited longer than `maxQueueAgeMs`.
 *   'virtualise'              : Track the sound silently in the engine (keeps its timer/phase alive without using an audio voice)
 *                               and resume audible playback if a voice slot opens later.
 *
 * CONDITION LOSS (`playback.onConditionLost`) - what happens to a playing sound when `conditions` become false:
 *   'finish'           : Let the current clip play out naturally to the end, then don't restart it.
 *   'fade_out'         : Smoothly fade volume to 0 over `fadeOutMs`, then stop.
 *   'crossfade'        : Fade out over `crossfadeMs` while transitioning to another layer (e.g. day -> night ambience).
 *   'pause'            : Freeze playback where it is so it can resume seamlessly if conditions return (`preserveOffsetOnResume`).
 *   'stop_immediately' : Hard cut right away (0 ms).
 *
 * SPATIAL MODES (`spatial.mode`) - where the sound comes from in 3D space:
 *   'non_spatial'       : Pure stereo / in-your-head (music, UI, global ambience beds — no 3D panning or distance fade).
 *   'world'             : Fixed 3D point in the world (a splash, campfire, or stone clack at exact x/y/z coordinates).
 *   'listener_relative' : Positioned at a fixed offset relative to your ears/head.
 *   'player_attached'   : Moves with the player (footsteps, clothing rustle, breathing, falls).
 *   'moving_entity'     : Tracks a moving world object/entity over time.
 *   'linear_feature'    : Positioned along the nearest point of a line feature like a stream or road (`onFeature`).
 *   'area' / 'volume'   : Spread across a 2D area or 3D volume (e.g. bog basin or forest canopy).
 *   'generated_point'   : Engine picks a random 3D point around the player within `spawnDistanceM` & `elevationOffsetM` (e.g. distant bird).
 *
 * SPATIAL ACOUSTICS & DISTANCE FIELDS (`spatial.*`)
 *   attenuation            : How volume drops with distance:
 *                              'none'             = same volume at any distance.
 *                              'inverse_distance' = realistic natural falloff (drops fast near you, lingers quietly far away).
 *                              'linear'           = straight-line fade from full volume at `referenceDistanceM` to 0 at `maximumDistanceM`.
 *   referenceDistanceM     : Distance (meters) inside which the sound stays at full 100% volume before fading out.
 *   maximumDistanceM       : Distance (meters) beyond which the sound is culled / inaudible.
 *   rolloffFactor          : Steepness multiplier for distance falloff (1.0 = normal, >1 = fades faster, <1 = carries farther).
 *   occlusion              : If true, walls/roofs/structures between the sound and you muffle it (lower volume & treble).
 *   environmentalAcoustics : If true, being inside a hut/tent applies indoor muffled filtering, roof attenuation, and room reverb.
 *   doppler                : Pitch-shift as a fast sound moves toward/away from you (like a passing siren).
 *                            Note: parsed by config, but currently unsupported / no-op in WebAudioHybridBackend.
 *   spawnDistanceM         : [min, max] distance from the player when placing a random world sound (e.g. ['15m', '60m']).
 *   elevationOffsetM       : Vertical height offset in meters above ground/water (e.g. [4, 14] puts bird calls up in treetops).
 *   onFeature              : Anchors spawned position onto the nearest matching map feature ('water', 'river', 'bog', 'campfire', etc.).
 *   attachTo               : Binds the sound to a named runtime emitter (e.g. 'campfire').
 *
 * CONDITIONS TIMING (`conditions.*`)
 *   durationMs   : Debounce / sustain time — condition must stay TRUE continuously for this long before triggering.
 *   hysteresisMs : Anti-flicker hold — once true, stays considered true for this long after turning false (stops rapid on/off jitter).
 *
 * SCHEDULE & LIMITS (`schedule.*`, `limits.*`)
 *   interval              : [min, max] time between attempts or repeats.
 *   ratePerMinute         : Average random attempts per minute (alternative to fixed `interval`).
 *   probabilityPerAttempt : 0..1 chance each attempt actually plays (0.35 = plays 35% of the time).
 *   occurrencesPerWindow  : [min, max] total times a 'scheduled' sound plans to fire inside its active time window.
 *   windowProbability     : 0..1 chance the sound participates at all in a given time window (e.g. 0.5 = some mornings silent).
 *   minInterval           : Hard minimum gap between two plays of this sound (never fires faster than this).
 *   cooldown              : Lockout duration after playing before the sound can trigger again.
 *   quotaScope            : Where the occurrence counter is tracked ('global', 'biome', 'region', 'player', 'emitter', 'entity').
 *   quotaPeriod           : When the occurrence counter resets ('day', 'night', 'window', 'rolling', 'all_time').
 *   quotaGroup            : Shared bucket name so several different sounds share one combined quota limit.
 *   missedOccurrence      : If a scheduled time passed while conditions were false: 'skip' drops it, 'play_latest' catches up once.
 *
 * OTHER FIELDS
 *   extends / $remove         : Copy all fields from another sound id, override what you change, and optionally delete parent keys.
 *   isLongGaitLoop / gaitRole : Marks a continuous footstep/swim recording so the engine crossfades it smoothly with player movement.
 *   embeddedThunderSuppressed : Silences thunder baked into a rain recording when separate dynamic thunder is already handling it.
 *
 * ----------------------------------------------------------------------------
 * Example 1: Full kitchen-sink reference showing EVERY field & option
 * ----------------------------------------------------------------------------
 * {
 *   id: 'example_full_sound',              // REQUIRED (string, unique across SOUNDSCAPE_SOUNDS)
 *   extends: 'base_sound_id',              // OPTIONAL (string: inherit & deep-merge another SoundDefinition id)
 *   $remove: ['schedule', 'limits'],       // OPTIONAL (string[]: top-level keys to delete from parent when using extends)
 *   bus: 'environment.wildlife.birds',     // REQUIRED (BusId from buses.ts; inherits if omitted when using extends)
 *
 *   trigger: {                             // REQUIRED
 *     type: 'stochastic',                  // REQUIRED: 'event' | 'scheduled' | 'stochastic' | 'continuous' | 'repeating' | 'state_driven'
 *     event: 'water.impact.stone',         // OPTIONAL (string: single event name; used when type === 'event')
 *     events: ['water.impact.stone', 'water.impact.wood'], // OPTIONAL (string[]: multiple event names; used when type === 'event')
 *   },
 *
 *   assets: [                              // REQUIRED (PlaybackAssetRef[]; assetId must exist in assets.ts)
 *     { assetId: 'distant-water-splash', weight: 0.7 }, // assetId: REQUIRED (string), weight: OPTIONAL (number, default 1)
 *     { assetId: 'proc_water_plunge_splash', weight: 0.3 },
 *   ],
 *
 *   playback: {                            // REQUIRED (object; all inner fields are OPTIONAL)
 *     volume: [0.35, 0.75],                // OPTIONAL (RangeInput, 0..1+ gain)
 *     pitch: [0.92, 1.08],                 // OPTIONAL (RangeInput, playbackRate / pitch multiplier)
 *     speed: [0.95, 1.05],                 // OPTIONAL (RangeInput, playback speed multiplier)
 *     loop: {                              // OPTIONAL (repeat / looping policy)
 *       count: 'infinite',                 //   OPTIONAL (number | 'infinite'; omit or 1 for one-shot)
 *       pause: ['2s', '6s'],               //   OPTIONAL ([DurationInput, DurationInput] gap between repeats)
 *       preserveOffsetOnResume: true,      //   OPTIONAL (boolean: resume long loop from previous offset)
 *     },
 *     fadeInMs: 400,                       // OPTIONAL (DurationInput)
 *     fadeOutMs: '1.2s',                   // OPTIONAL (DurationInput)
 *     crossfadeMs: 600,                    // OPTIONAL (DurationInput)
 *     onConditionLost: 'fade_out',         // OPTIONAL: 'finish' | 'fade_out' | 'crossfade' | 'pause' | 'stop_immediately'
 *     priority: 50,                        // OPTIONAL (number, higher wins under concurrency limits)
 *     maxInstances: 3,                     // OPTIONAL (number, max concurrent voices for this sound)
 *     concurrencyPolicy: 'replace_oldest', // OPTIONAL: 'allow' | 'reject_new' | 'restart' | 'replace_oldest'
 *                                          //         | 'replace_quietest' | 'replace_lowest_priority' | 'queue' | 'virtualise'
 *     selection: 'shuffle_bag',            // OPTIONAL: 'weighted' | 'random' | 'sequential' | 'shuffle_bag'
 *     avoidConsecutiveRepetition: true,    // OPTIONAL (boolean)
 *     maxQueueAgeMs: '200ms',              // OPTIONAL (DurationInput, used with concurrencyPolicy: 'queue')
 *     isLongGaitLoop: false,               // OPTIONAL (boolean: marks long continuous footstep/gait loops)
 *   },
 *
 *   spatial: {                             // REQUIRED
 *     mode: 'world',                       // REQUIRED: 'non_spatial' | 'world' | 'listener_relative' | 'player_attached'
 *                                          //         | 'moving_entity' | 'linear_feature' | 'area' | 'volume' | 'generated_point'
 *     attenuation: 'inverse_distance',     // OPTIONAL: 'none' | 'inverse_distance' | 'linear'
 *     referenceDistanceM: '5m',            // OPTIONAL (DistanceInput)
 *     maximumDistanceM: 90,                // OPTIONAL (DistanceInput)
 *     rolloffFactor: 1.0,                  // OPTIONAL (number)
 *     occlusion: true,                     // OPTIONAL (boolean: shelter/wall ray occlusion)
 *     environmentalAcoustics: true,        // OPTIONAL (boolean: interior/tent roof/wall filtering & reverb)
 *     doppler: false,                      // OPTIONAL (boolean)
 *     spawnDistanceM: ['12m', '45m'],      // OPTIONAL ([DistanceInput, DistanceInput] for stochastic/generated world spawns)
 *     elevationOffsetM: [2, 12],           // OPTIONAL (RangeInput: vertical spawn offset in meters, e.g. tree canopy)
 *     onFeature: 'water',                  // OPTIONAL (FeatureType: anchor generated point onto nearest feature)
 *     attachTo: 'campfire',                // OPTIONAL (string: named runtime emitter anchor)
 *   },
 *
 *   conditions: {                          // OPTIONAL (ConditionNode; supports recursive all / any / not)
 *     all: [                               // OPTIONAL (ConditionNode[]: every child must match)
 *       { 'weather.type': { in: ['clear', 'cloudy', 'light_rain'] } },
 *       { 'weather.windSpeed': { between: [0, 0.8] } },
 *       { 'astronomy.is_night': false },
 *       { 'listener.underwater': false },
 *       { 'listener.biome': { not_in: ['village'] } },
 *       { 'listener.distanceToFeature': { type: 'water', lte: '40m' } }, // DistanceToFeatureCondition: gt | gte | lt | lte
 *       { 'player.activity': { ne: 'sleeping' } },
 *       { any: [{ 'structure.enclosure': { lt: 0.5 } }, { 'structure.has_roof': false }] }, // OPTIONAL (ConditionNode[])
 *       { not: { 'weather.type': 'storm' } },                                               // OPTIONAL (ConditionNode)
 *     ],
 *     time: {                              // OPTIONAL (TimeConditionDef: 'HH:MM' 24h strings, may cross midnight)
 *       from: '04:30',                     //   OPTIONAL ('HH:MM')
 *       to: '21:00',                       //   OPTIONAL ('HH:MM')
 *       windows: [['04:30', '09:00'], { from: '18:00', to: '21:00' }], // OPTIONAL (Array<[from, to] | { from, to }>)
 *     },
 *     custom: {                            // OPTIONAL ({ name: string, params?: Record<string, unknown> })
 *       name: 'myCustomEvaluator',
 *       params: { threshold: 0.5 },
 *     },
 *     durationMs: '2s',                    // OPTIONAL (DurationInput: condition must stay true for this long)
 *     hysteresisMs: '1s',                  // OPTIONAL (DurationInput: hold true briefly after becoming false)
 *     // Comparison operators for any context path lookup:
 *     //   literal value (exact eq) OR { eq, ne, gt, gte, lt, lte, in, not_in, between: [min, max], within: DurationInput }
 *   },
 *
 *   schedule: {                            // OPTIONAL (ScheduleDef: used with 'stochastic' | 'scheduled' | 'repeating')
 *     occurrencesPerWindow: [1, 3],        // OPTIONAL ([min, max] scheduled occurrences per active window)
 *     interval: ['2m', '8m'],              // OPTIONAL ([DurationInput, DurationInput] between attempts/repeats)
 *     ratePerMinute: 0.4,                  // OPTIONAL (number, Poisson-like attempt rate per minute)
 *     probabilityPerAttempt: 0.5,          // OPTIONAL (number 0..1)
 *     initialDelay: '10s',                 // OPTIONAL (DurationInput)
 *     clock: 'simulation',                 // OPTIONAL (ClockDomain: 'simulation' | 'real')
 *     quotaScope: 'biome',                 // OPTIONAL: 'global' | 'player' | 'region' | 'biome' | 'emitter' | 'entity'
 *     quotaPeriod: 'day',                  // OPTIONAL: 'day' | 'night' | 'window' | 'rolling' | 'all_time'
 *     quotaGroup: 'morning_birds',         // OPTIONAL (string: shared quota bucket across multiple sounds)
 *     minInterval: '90s',                  // OPTIONAL (DurationInput)
 *     maxOccurrences: 4,                   // OPTIONAL (number)
 *     missedOccurrence: 'skip',            // OPTIONAL: 'skip' | 'play_latest'
 *     windowProbability: 0.75,             // OPTIONAL (number 0..1: chance the sound is active in a given window)
 *   },
 *
 *   limits: {                              // OPTIONAL (LimitsDef: rate-limiting & quotas for any trigger type)
 *     quotaPeriod: 'rolling',              // OPTIONAL: 'day' | 'night' | 'window' | 'rolling' | 'all_time'
 *     quotaGroup: 'splash_group',          // OPTIONAL (string)
 *     maxOccurrences: 10,                  // OPTIONAL (number)
 *     minInterval: '120ms',                // OPTIONAL (DurationInput)
 *     cooldown: '500ms',                   // OPTIONAL (DurationInput)
 *     scope: 'global',                     // OPTIONAL (QuotaScope)
 *     clock: 'real',                       // OPTIONAL (ClockDomain)
 *   },
 *
 *   tags: ['wildlife', 'birds', 'day'],    // OPTIONAL (string[]: used by disturbances, exceptions, diagnostics)
 *   gaitRole: {                            // OPTIONAL (links a state_driven loop to player gait/surface matching)
 *     surface: 'forest_floor',             //   OPTIONAL (SurfaceMaterial)
 *     gait: 'walk',                        //   OPTIONAL (GaitType)
 *   },
 *   embeddedThunderSuppressed: false,      // OPTIONAL (boolean: suppress embedded thunder tail in storm rain loops)
 * }
 *
 * ----------------------------------------------------------------------------
 * Example 2: Minimal event-driven object impact sound (e.g. stone into water)
 * ----------------------------------------------------------------------------
 * {
 *   id: 'example_stone_plop',
 *   bus: 'objects',
 *   trigger: { type: 'event', event: 'water.impact.stone' },
 *   assets: [{ assetId: 'proc_water_plunge_splash' }],
 *   playback: { volume: [0.45, 0.8], pitch: [1.0, 1.2], priority: 66, maxInstances: 4 },
 *   spatial: { mode: 'world', attenuation: 'inverse_distance', referenceDistanceM: 3.5, maximumDistanceM: 65 },
 *   tags: ['impact', 'water', 'stone'],
 * }
 *
 * ----------------------------------------------------------------------------
 * Example 3: Inherited variant using `extends` and `$remove`
 * ----------------------------------------------------------------------------
 * {
 *   id: 'example_quiet_variant',
 *   extends: 'example_stone_plop',
 *   $remove: ['limits'],
 *   bus: 'objects',
 *   trigger: { type: 'event', event: 'water.impact.object' },
 *   assets: [{ assetId: 'distant-water-splash' }],
 *   playback: { volume: [0.25, 0.45] },
 *   spatial: { mode: 'world', maximumDistanceM: 40 },
 * }
 */

export const SOUNDSCAPE_SOUNDS: SoundDefinition[] = [
  // =========================================================================
  // 1. Biome Ambience Layers
  // =========================================================================
  {
    id: 'forest_day_ambience',
    bus: 'environment.ambience',
    trigger: { type: 'continuous' },
    assets: [{ assetId: 'forest-day-ambience' }],
    playback: {
      volume: 0.24,
      loop: { count: 'infinite' },
      fadeInMs: 2500,
      fadeOutMs: 2500,
      onConditionLost: 'fade_out',
      priority: 15,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: { mode: 'non_spatial', environmentalAcoustics: true },
    conditions: {
      all: [
        { 'astronomy.is_night': false },
        { 'listener.underwater': false },
        { 'weather.type': { not_in: ['storm'] } },
      ],
    },
    tags: ['ambience', 'forest', 'day'],
  },
  {
    id: 'forest_night_ambience',
    bus: 'environment.ambience',
    trigger: { type: 'continuous' },
    assets: [{ assetId: 'forest-night-ambience' }],
    playback: {
      volume: 0.22,
      loop: { count: 'infinite' },
      fadeInMs: 2800,
      fadeOutMs: 2800,
      onConditionLost: 'fade_out',
      priority: 15,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: { mode: 'non_spatial', environmentalAcoustics: true },
    conditions: {
      all: [
        { 'astronomy.is_night': true },
        { 'listener.underwater': false },
      ],
    },
    tags: ['ambience', 'forest', 'night'],
  },
  {
    id: 'marsh_ambience',
    bus: 'environment.ambience',
    trigger: { type: 'continuous' },
    assets: [
      { assetId: 'marsh-ambience' },
      { assetId: 'marsh-ambience-01' },
      { assetId: 'marsh-ambience-02' },
    ],
    playback: {
      volume: 0.25,
      loop: { count: 'infinite' },
      fadeInMs: 2400,
      fadeOutMs: 2400,
      onConditionLost: 'fade_out',
      priority: 15,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: { mode: 'non_spatial', environmentalAcoustics: true },
    conditions: {
      all: [
        { 'listener.underwater': false },
        { 'listener.biome': { in: ['swamp', 'marsh', 'island'] } },
      ],
    },
    tags: ['ambience', 'marsh'],
  },
  {
    id: 'indoor_room_tone',
    bus: 'environment.ambience',
    trigger: { type: 'continuous' },
    assets: [{ assetId: 'proc_room_tone' }],
    playback: {
      volume: 0.14,
      loop: { count: 'infinite' },
      fadeInMs: 900,
      fadeOutMs: 900,
      onConditionLost: 'fade_out',
      priority: 18,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: { mode: 'non_spatial', environmentalAcoustics: false },
    conditions: {
      all: [
        { 'structure.enclosure': { gte: 0.45 } },
        { 'listener.underwater': false },
      ],
    },
    tags: ['indoor', 'room_tone'],
  },

  // =========================================================================
  // 2. Weather & Water Layers
  // =========================================================================
  {
    id: 'wind_open',
    bus: 'environment.weather.wind',
    trigger: { type: 'continuous' },
    assets: [{ assetId: 'wind-open-loop' }],
    playback: {
      volume: 0.22,
      loop: { count: 'infinite' },
      fadeInMs: 1200,
      fadeOutMs: 1200,
      onConditionLost: 'fade_out',
      priority: 25,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: { mode: 'non_spatial', environmentalAcoustics: true },
    conditions: {
      all: [
        { 'weather.windSpeed': { gte: 0.05 } },
        { 'listener.underwater': false },
      ],
    },
    tags: ['weather', 'wind'],
  },
  {
    id: 'wind_forest_trees',
    bus: 'environment.weather.wind',
    trigger: { type: 'continuous' },
    assets: [{ assetId: 'wind-forest-trees-loop' }],
    playback: {
      volume: 0.28,
      loop: { count: 'infinite' },
      fadeInMs: 1400,
      fadeOutMs: 1400,
      onConditionLost: 'fade_out',
      priority: 26,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: { mode: 'non_spatial', environmentalAcoustics: true },
    conditions: {
      all: [
        { 'weather.windSpeed': { gte: 0.35 } },
        { 'listener.biome': { in: ['forest', 'thicket', 'abandoned'] } },
        { 'listener.underwater': false },
      ],
    },
    tags: ['weather', 'wind', 'trees'],
  },
  {
    id: 'rain_clean_loop',
    bus: 'environment.weather.rain',
    trigger: { type: 'continuous' },
    assets: [{ assetId: 'rain-clean-loop' }],
    playback: {
      volume: 0.36,
      loop: { count: 'infinite' },
      fadeInMs: 1000,
      fadeOutMs: 1200,
      onConditionLost: 'fade_out',
      priority: 40,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: { mode: 'non_spatial', environmentalAcoustics: true },
    conditions: {
      all: [
        { 'weather.precipitation': 'rain' },
        { 'settings.use_embedded_thunder': false },
        { 'listener.underwater': false },
      ],
    },
    tags: ['weather', 'rain'],
  },
  {
    id: 'rain_embedded_thunder_loop',
    bus: 'environment.weather.rain',
    trigger: { type: 'continuous' },
    assets: [{ assetId: 'rain_and_thunder_bg_mp3' }],
    playback: {
      volume: 0.34,
      loop: { count: 'infinite' },
      fadeInMs: 1200,
      fadeOutMs: 1400,
      onConditionLost: 'fade_out',
      priority: 40,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: { mode: 'non_spatial', environmentalAcoustics: true },
    conditions: {
      all: [
        { 'weather.precipitation': 'rain' },
        { 'settings.use_embedded_thunder': true },
        { 'listener.underwater': false },
      ],
    },
    tags: ['weather', 'rain', 'embedded_thunder'],
  },
  {
    id: 'rain_roof_loop',
    bus: 'environment.weather.rain',
    trigger: { type: 'continuous' },
    assets: [{ assetId: 'proc_rain_roof' }],
    playback: {
      volume: 0.34,
      loop: { count: 'infinite' },
      fadeInMs: 700,
      fadeOutMs: 900,
      onConditionLost: 'fade_out',
      priority: 45,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: {
      mode: 'non_spatial',
      environmentalAcoustics: false,
    },
    conditions: {
      all: [
        { 'weather.precipitation': 'rain' },
        { 'structure.has_roof': true },
        { 'structure.quality': { not_in: ['tent', 'outdoor'] } },
        { 'listener.underwater': false },
      ],
    },
    tags: ['weather', 'rain', 'roof'],
  },
  {
    id: 'rain_tent_loop',
    bus: 'environment.weather.rain',
    trigger: { type: 'continuous' },
    assets: [{ assetId: 'rain-on-tent-loop' }],
    playback: {
      volume: 0.42,
      loop: { count: 'infinite' },
      fadeInMs: 550,
      fadeOutMs: 750,
      onConditionLost: 'fade_out',
      priority: 46,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: {
      mode: 'non_spatial',
      environmentalAcoustics: false,
    },
    conditions: {
      all: [
        { 'weather.precipitation': 'rain' },
        { 'structure.quality': 'tent' },
        { 'listener.underwater': false },
      ],
    },
    tags: ['weather', 'rain', 'tent'],
  },
  {
    id: 'thunder_clap',
    bus: 'environment.weather.thunder',
    trigger: { type: 'event', event: 'weather.thunder' },
    assets: [
      { assetId: 'thunder_clap_close_mp3' },
      { assetId: 'thunder_clap_close_02_mp3' },
      { assetId: 'thunder_clap_close_03_mp3' },
      { assetId: 'thunder_clap_close_04_mp3' },
    ],
    playback: {
      volume: [0.75, 1.0],
      pitch: [0.92, 1.06],
      fadeInMs: 20,
      fadeOutMs: 600,
      priority: 90,
      maxInstances: 2,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: {
      mode: 'generated_point',
      attenuation: 'inverse_distance',
      referenceDistanceM: 120,
      maximumDistanceM: 1500,
      rolloffFactor: 0.65,
      spawnDistanceM: ['80m', '450m'],
      elevationOffsetM: [40, 120],
      occlusion: false,
      environmentalAcoustics: true,
    },
    embeddedThunderSuppressed: true,
    limits: {
      minInterval: '3s',
      scope: 'global',
      clock: 'simulation',
    },
    tags: ['weather', 'thunder'],
  },
  {
    id: 'roof_water_trickling',
    bus: 'environment.water',
    trigger: { type: 'continuous' },
    assets: [{ assetId: 'roof-water-trickling-loop' }],
    playback: {
      volume: 0.24,
      loop: { count: 'infinite' },
      fadeInMs: 1200,
      fadeOutMs: 1600,
      onConditionLost: 'fade_out',
      priority: 30,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 4,
      maximumDistanceM: 32,
      rolloffFactor: 1.2,
      attachTo: 'structure.roof_drainage_point',
      occlusion: true,
      environmentalAcoustics: true,
    },
    conditions: {
      all: [
        { 'weather.precipitation': { ne: 'rain' } },
        { 'weather_history.last_rain': { within: '1h' } },
        { 'weather_history.accumulated_rain_mm': { gte: 1 } },
        { 'source.structure.has_roof': true },
        { 'source.distance_to_feature': { type: 'shelter', lte: '30m' } },
        { 'listener.underwater': false },
      ],
    },
    tags: ['water', 'drip', 'post_rain'],
  },

  // =========================================================================
  // 3. Scheduled & Stochastic Wildlife Rules
  // =========================================================================
  {
    id: 'forest_birds_chirp',
    bus: 'environment.wildlife.birds',
    trigger: { type: 'stochastic' },
    assets: [
      { assetId: 'songbird-chirp-01' },
      { assetId: 'songbird-chirp-02' },
      { assetId: 'songbird-chirp-03' },
      { assetId: 'songbird-chirp-04' },
      { assetId: 'songbird-chirp-05' },
      { assetId: 'songbird-chirp-06' },
      { assetId: 'songbird-chirp-07' },
      { assetId: 'songbird-chirp-08' },
      { assetId: 'songbird-chirp-09' },
    ],
    playback: {
      volume: [0.22, 0.42],
      pitch: [0.92, 1.1],
      fadeInMs: 40,
      fadeOutMs: 120,
      priority: 22,
      maxInstances: 4,
      concurrencyPolicy: 'reject_new',
    },
    spatial: {
      mode: 'generated_point',
      attenuation: 'inverse_distance',
      referenceDistanceM: 7,
      maximumDistanceM: 48,
      spawnDistanceM: ['8m', '26m'],
      elevationOffsetM: [3, 11],
      occlusion: true,
      environmentalAcoustics: true,
    },
    conditions: {
      all: [
        { 'astronomy.is_night': false },
        { 'weather.type': { in: ['clear', 'cloudy', 'mist', 'light_rain'] } },
        { 'listener.underwater': false },
      ],
    },
    schedule: {
      interval: ['3s', '11s'],
      probabilityPerAttempt: 0.72,
      clock: 'simulation',
    },
    tags: ['wildlife', 'birds', 'songbird'],
  },
  {
    id: 'field_crickets',
    bus: 'environment.wildlife.insects',
    trigger: { type: 'stochastic' },
    assets: [{ assetId: 'proc_cricket' }],
    playback: {
      volume: [0.18, 0.34],
      pitch: [0.95, 1.06],
      fadeInMs: 40,
      fadeOutMs: 150,
      priority: 18,
      maxInstances: 4,
      concurrencyPolicy: 'reject_new',
    },
    spatial: {
      mode: 'generated_point',
      attenuation: 'inverse_distance',
      referenceDistanceM: 5,
      maximumDistanceM: 32,
      spawnDistanceM: ['4m', '16m'],
      elevationOffsetM: [-0.8, 0.2],
      occlusion: true,
      environmentalAcoustics: true,
    },
    conditions: {
      all: [
        {
          any: [
            { time: { from: '19:00', to: '04:30' } },
            { time: { from: '13:30', to: '17:30' } },
          ],
        },
        { 'weather.type': { in: ['clear', 'cloudy', 'mist'] } },
        { 'listener.underwater': false },
      ],
    },
    schedule: {
      interval: ['2s', '8s'],
      probabilityPerAttempt: 0.78,
      clock: 'simulation',
    },
    tags: ['wildlife', 'insects', 'crickets'],
  },
  {
    id: 'bog_mosquitoes',
    bus: 'environment.wildlife.insects',
    trigger: { type: 'stochastic' },
    assets: [{ assetId: 'proc_insect_buzz' }],
    playback: {
      volume: [0.16, 0.3],
      pitch: [0.94, 1.08],
      fadeInMs: 80,
      fadeOutMs: 160,
      priority: 18,
      maxInstances: 2,
      concurrencyPolicy: 'reject_new',
    },
    spatial: {
      mode: 'generated_point',
      attenuation: 'inverse_distance',
      referenceDistanceM: 2.2,
      maximumDistanceM: 14,
      spawnDistanceM: ['1.5m', '4.2m'],
      elevationOffsetM: [-0.2, 0.6],
      occlusion: true,
      environmentalAcoustics: true,
    },
    conditions: {
      all: [
        { time: { from: '08:00', to: '22:30' } },
        { 'listener.biome': { in: ['swamp', 'marsh', 'island', 'thicket'] } },
        { 'weather.type': { in: ['clear', 'cloudy', 'mist'] } },
        { 'listener.underwater': false },
      ],
    },
    schedule: {
      interval: ['5s', '16s'],
      probabilityPerAttempt: 0.65,
      clock: 'simulation',
    },
    tags: ['wildlife', 'insects', 'mosquito'],
  },
  {
    id: 'woodpecker_drumming_close',
    bus: 'environment.wildlife.birds',
    trigger: { type: 'scheduled' },
    assets: [{ assetId: 'woodpecker_close_mp3' }],
    playback: {
      volume: [0.55, 0.85],
      pitch: [0.96, 1.04],
      fadeInMs: 30,
      fadeOutMs: 250,
      priority: 52,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: {
      mode: 'generated_point',
      attenuation: 'inverse_distance',
      referenceDistanceM: 12,
      maximumDistanceM: 160,
      spawnDistanceM: ['15m', '45m'],
      elevationOffsetM: [4, 12],
      occlusion: true,
      environmentalAcoustics: true,
    },
    conditions: {
      all: [
        { time: { windows: [['05:00', '08:00'], ['16:00', '19:00']] } },
        { 'weather.type': { in: ['clear', 'cloudy', 'mist'] } },
        { 'listener.biome': { in: ['forest', 'thicket', 'island', 'abandoned'] } },
        { 'listener.underwater': false },
      ],
    },
    schedule: {
      occurrencesPerWindow: [0, 3],
      quotaPeriod: 'window',
      quotaGroup: 'woodpecker_drumming',
      quotaScope: 'global',
      minInterval: '6m',
      clock: 'simulation',
      missedOccurrence: 'skip',
    },
    tags: ['wildlife', 'birds', 'woodpecker'],
  },
  {
    id: 'woodpecker_drumming_distant',
    extends: 'woodpecker_drumming_close',
    bus: 'environment.wildlife.birds',
    trigger: { type: 'scheduled' },
    assets: [{ assetId: 'woodpecker_distant_mp3' }],
    playback: {
      volume: [0.32, 0.58],
      pitch: [0.97, 1.03],
      fadeInMs: 40,
      fadeOutMs: 300,
      priority: 48,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: {
      mode: 'generated_point',
      attenuation: 'inverse_distance',
      referenceDistanceM: 25,
      maximumDistanceM: 320,
      spawnDistanceM: ['60m', '180m'],
      elevationOffsetM: [5, 14],
      occlusion: true,
      environmentalAcoustics: true,
    },
  },
  {
    id: 'nighttime_bird_escape',
    bus: 'environment.wildlife.birds',
    trigger: { type: 'event', event: 'wildlife.bird.escape' },
    assets: [{ assetId: 'bird_escaping_flight_mp3' }],
    playback: {
      volume: [0.5, 0.78],
      pitch: [0.95, 1.05],
      fadeInMs: 15,
      fadeOutMs: 250,
      priority: 62,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: {
      mode: 'generated_point',
      attenuation: 'inverse_distance',
      referenceDistanceM: 6,
      maximumDistanceM: 75,
      spawnDistanceM: ['5m', '20m'],
      elevationOffsetM: [2, 8],
      occlusion: true,
      environmentalAcoustics: true,
    },
    conditions: {
      all: [
        { 'astronomy.is_night': true },
        { 'listener.underwater': false },
      ],
    },
    limits: {
      quotaPeriod: 'night',
      maxOccurrences: 2,
      minInterval: '1h',
      scope: 'global',
      clock: 'simulation',
    },
    tags: ['wildlife', 'birds', 'startled'],
  },
  {
    id: 'bird_escaping_flight_gunshot',
    bus: 'environment.wildlife.birds',
    trigger: { type: 'event', event: 'wildlife.bird.startled_gunshot' },
    assets: [{ assetId: 'bird_escaping_flight_mp3' }],
    playback: {
      volume: [0.65, 0.92],
      pitch: [0.95, 1.06],
      fadeInMs: 10,
      fadeOutMs: 250,
      priority: 72,
      maxInstances: 3,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: {
      mode: 'generated_point',
      attenuation: 'inverse_distance',
      referenceDistanceM: 8,
      maximumDistanceM: 120,
      spawnDistanceM: ['12m', '48m'],
      elevationOffsetM: [3, 12],
      occlusion: true,
      environmentalAcoustics: true,
    },
    conditions: {
      'listener.underwater': false,
    },
    tags: ['wildlife', 'birds', 'startled', 'gunshot_reaction'],
  },
  {
    id: 'wolf_howl',
    bus: 'environment.wildlife.mammals',
    trigger: { type: 'scheduled' },
    assets: [{ assetId: 'wolf_howl_mp3' }],
    playback: {
      volume: [0.45, 0.78],
      pitch: [0.97, 1.03],
      fadeInMs: 120,
      fadeOutMs: 600,
      priority: 65,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: {
      mode: 'generated_point',
      attenuation: 'inverse_distance',
      referenceDistanceM: 85,
      maximumDistanceM: 900,
      spawnDistanceM: ['110m', '280m'],
      elevationOffsetM: [0, 3],
      occlusion: true,
      environmentalAcoustics: true,
    },
    conditions: {
      all: [
        { time: { from: '23:00', to: '04:00' } },
        { 'weather.type': { in: ['clear', 'mist'] } },
        { 'astronomy.moon_above_horizon': true },
        { 'listener.underwater': false },
      ],
    },
    schedule: {
      occurrencesPerWindow: [1, 2],
      quotaPeriod: 'window',
      quotaScope: 'global',
      minInterval: '1h',
      clock: 'simulation',
      missedOccurrence: 'skip',
    },
    tags: ['wildlife', 'mammals', 'nocturnal'],
  },
  {
    id: 'tawny_owl_hooting',
    bus: 'environment.wildlife.birds',
    trigger: { type: 'stochastic' },
    assets: [{ assetId: 'tawny_owl_mp3' }],
    playback: {
      volume: [0.3, 0.6],
      pitch: [0.96, 1.04],
      fadeInMs: 120,
      fadeOutMs: 500,
      priority: 48,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: {
      mode: 'generated_point',
      attenuation: 'inverse_distance',
      referenceDistanceM: 18,
      maximumDistanceM: 260,
      spawnDistanceM: ['30m', '120m'],
      elevationOffsetM: [6, 15],
      occlusion: true,
      environmentalAcoustics: true,
    },
    conditions: {
      all: [
        { 'astronomy.is_night': true },
        { 'weather.type': { in: ['clear', 'cloudy', 'mist'] } },
        { 'listener.biome': { in: ['forest', 'thicket', 'abandoned', 'island'] } },
        { 'listener.underwater': false },
      ],
    },
    schedule: {
      interval: ['3m', '12m'],
      probabilityPerAttempt: 0.45,
      minInterval: '2m',
      clock: 'simulation',
    },
    tags: ['wildlife', 'birds', 'nocturnal'],
  },
  {
    id: 'red_fox_screech',
    bus: 'environment.wildlife.mammals',
    trigger: { type: 'stochastic' },
    assets: [
      { assetId: 'red_fox_screech_mp3' },
      { assetId: 'red_fox_screech_02_mp3' },
    ],
    playback: {
      volume: [0.25, 0.52],
      pitch: [0.97, 1.04],
      fadeInMs: 50,
      fadeOutMs: 300,
      priority: 46,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: {
      mode: 'generated_point',
      attenuation: 'inverse_distance',
      referenceDistanceM: 22,
      maximumDistanceM: 280,
      spawnDistanceM: ['45m', '160m'],
      elevationOffsetM: [0, 1],
      occlusion: true,
      environmentalAcoustics: true,
    },
    conditions: {
      all: [
        { time: { windows: [['21:00', '23:59'], ['00:00', '05:00']] } },
        { 'weather.type': { in: ['clear', 'cloudy', 'mist'] } },
        { 'listener.underwater': false },
      ],
    },
    schedule: {
      interval: ['8m', '24m'],
      probabilityPerAttempt: 0.35,
      minInterval: '6m',
      clock: 'simulation',
    },
    tags: ['wildlife', 'mammals', 'nocturnal'],
  },
  {
    id: 'occasional_waterside_splash',
    bus: 'environment.water',
    trigger: { type: 'stochastic' },
    assets: [{ assetId: 'distant-water-splash' }],
    playback: {
      volume: [0.28, 0.55],
      pitch: [0.9, 1.12],
      fadeInMs: 25,
      fadeOutMs: 350,
      priority: 35,
      maxInstances: 2,
      concurrencyPolicy: 'reject_new',
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 10,
      maximumDistanceM: 150,
      onFeature: 'water',
      spawnDistanceM: ['10m', '100m'],
      occlusion: true,
      environmentalAcoustics: true,
    },
    conditions: {
      all: [
        { 'listener.distance_to_feature': { type: 'water', lte: '100m' } },
        { 'listener.biome': { in: ['forest', 'meadow', 'marsh', 'swamp', 'island'] } },
        { 'player.activity': { in: ['walking', 'stationary', 'crouching', 'idle'] } },
        { 'weather.type': { in: ['clear', 'cloudy', 'light_rain', 'mist'] } },
        { 'listener.underwater': false },
      ],
    },
    schedule: {
      interval: ['5m', '30m'],
      probabilityPerAttempt: 0.4,
      clock: 'simulation',
    },
    tags: ['water', 'splash'],
  },
  {
    id: 'distant_water_splash',
    extends: 'occasional_waterside_splash',
    bus: 'environment.water',
    trigger: { type: 'event', event: 'water.splash' },
    assets: [{ assetId: 'distant-water-splash' }],
    playback: {
      volume: [0.35, 0.6],
      pitch: [0.92, 1.1],
      fadeInMs: 20,
      fadeOutMs: 260,
      priority: 36,
      maxInstances: 3,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 10,
      maximumDistanceM: 150,
      onFeature: 'water',
      spawnDistanceM: ['10m', '100m'],
      occlusion: true,
      environmentalAcoustics: true,
    },
  },

  // =========================================================================
  // 4. Player Movement, Gait Loops & Physiology
  // =========================================================================
  {
    id: 'forest_floor_walk',
    bus: 'player.movement',
    trigger: { type: 'state_driven' },
    assets: [{ assetId: 'footsteps_moss_twigs_mp3' }],
    playback: {
      volume: 0.46,
      pitch: 1.0,
      loop: { count: 'infinite', preserveOffsetOnResume: true },
      fadeInMs: 120,
      fadeOutMs: 160,
      onConditionLost: 'pause',
      priority: 75,
      maxInstances: 1,
      concurrencyPolicy: 'allow',
      isLongGaitLoop: true,
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    gaitRole: { surface: 'forest_floor', gait: 'walk' },
    tags: ['footsteps', 'gait_loop'],
  },
  {
    id: 'gravel_walk_loop',
    bus: 'player.movement',
    trigger: { type: 'state_driven' },
    assets: [{ assetId: 'walking_gravel_mp3' }],
    playback: {
      volume: 0.48,
      pitch: 1.0,
      loop: { count: 'infinite', preserveOffsetOnResume: true },
      fadeInMs: 120,
      fadeOutMs: 160,
      onConditionLost: 'pause',
      priority: 75,
      maxInstances: 1,
      concurrencyPolicy: 'allow',
      isLongGaitLoop: true,
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    gaitRole: { surface: 'gravel', gait: 'walk' },
    tags: ['footsteps', 'gait_loop'],
  },
  {
    id: 'water_wade_loop',
    bus: 'player.movement',
    trigger: { type: 'state_driven' },
    assets: [{ assetId: 'walking_water_mp3' }],
    playback: {
      volume: 0.56,
      pitch: 1.0,
      loop: { count: 'infinite', preserveOffsetOnResume: true },
      fadeInMs: 140,
      fadeOutMs: 200,
      onConditionLost: 'pause',
      priority: 78,
      maxInstances: 1,
      concurrencyPolicy: 'allow',
      isLongGaitLoop: true,
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    gaitRole: { surface: 'water', gait: 'wade' },
    tags: ['footsteps', 'gait_loop', 'water'],
  },
  {
    id: 'water_swim_loop',
    bus: 'player.movement',
    trigger: { type: 'state_driven' },
    assets: [{ assetId: 'proc_water_swim_loop' }],
    playback: {
      volume: 0.62,
      pitch: 1.0,
      loop: { count: 'infinite', preserveOffsetOnResume: true },
      fadeInMs: 140,
      fadeOutMs: 160,
      onConditionLost: 'pause',
      priority: 79,
      maxInstances: 1,
      concurrencyPolicy: 'allow',
      isLongGaitLoop: true,
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    gaitRole: { surface: 'water', gait: 'swim' },
    tags: ['footsteps', 'gait_loop', 'water', 'swim'],
  },
  {
    id: 'swamp_mud_wade',
    bus: 'player.movement',
    trigger: { type: 'event', event: 'material.step.mud' },
    assets: [{ assetId: 'proc_swamp_mud_wade' }],
    playback: {
      volume: 0.56,
      pitch: [0.88, 1.12],
      fadeInMs: 12,
      fadeOutMs: 90,
      priority: 76,
      maxInstances: 3,
      concurrencyPolicy: 'queue',
      maxQueueAgeMs: 160,
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    tags: ['footsteps', 'mud', 'swamp'],
  },
  {
    id: 'wooden_floor_walk',
    bus: 'player.movement',
    trigger: { type: 'event', event: 'material.step.wooden_floor' },
    assets: [
      { assetId: 'wooden-floor-step-01' },
      { assetId: 'wooden-floor-step-02' },
      { assetId: 'wooden-floor-step-03' },
      { assetId: 'wooden-floor-step-04' },
    ],
    playback: {
      volume: 0.52,
      pitch: [0.92, 1.08],
      fadeInMs: 10,
      fadeOutMs: 60,
      priority: 76,
      maxInstances: 3,
      concurrencyPolicy: 'queue',
      maxQueueAgeMs: 140,
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    tags: ['footsteps', 'wood'],
  },
  {
    id: 'grass_walk_step',
    bus: 'player.movement',
    trigger: { type: 'event', event: 'material.step.grass' },
    assets: [
      { assetId: 'grass-step-01' },
      { assetId: 'grass-step-02' },
      { assetId: 'grass-step-03' },
      { assetId: 'grass-step-04' },
      { assetId: 'grass-step-05' },
    ],
    playback: {
      volume: 0.44,
      pitch: [0.92, 1.1],
      fadeInMs: 10,
      fadeOutMs: 60,
      priority: 72,
      maxInstances: 3,
      concurrencyPolicy: 'queue',
      maxQueueAgeMs: 140,
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    tags: ['footsteps', 'grass'],
  },
  {
    id: 'floorboard_creak',
    bus: 'objects',
    trigger: { type: 'event', event: 'player.step.creak' },
    assets: [{ assetId: 'proc_floorboard_creak' }],
    playback: {
      volume: [0.24, 0.45],
      pitch: [0.88, 1.12],
      fadeInMs: 15,
      fadeOutMs: 180,
      priority: 55,
      maxInstances: 2,
      concurrencyPolicy: 'reject_new',
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 2,
      maximumDistanceM: 18,
      occlusion: true,
      environmentalAcoustics: true,
    },
    tags: ['creak', 'interior', 'wood'],
  },
  {
    id: 'breathing_rest',
    bus: 'player.breathing',
    trigger: { type: 'continuous' },
    assets: [{ assetId: 'breathing-rest-loop' }],
    playback: {
      volume: 0.14,
      loop: { count: 'infinite' },
      fadeInMs: 600,
      fadeOutMs: 600,
      onConditionLost: 'fade_out',
      priority: 50,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    conditions: {
      all: [
        { 'player.exertion': { lte: 0.42 } },
        { 'player.activity': { in: ['idle', 'stationary', 'crouching', 'sleeping'] } },
      ],
    },
    tags: ['breathing'],
  },
  {
    id: 'breathing_walk',
    bus: 'player.breathing',
    trigger: { type: 'continuous' },
    assets: [{ assetId: 'breathing-walk-loop' }],
    playback: {
      volume: 0.2,
      loop: { count: 'infinite' },
      fadeInMs: 500,
      fadeOutMs: 500,
      onConditionLost: 'fade_out',
      priority: 52,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    conditions: {
      all: [
        { 'player.exertion': { lte: 0.42 } },
        { 'player.activity': { in: ['walking', 'wading'] } },
      ],
    },
    tags: ['breathing'],
  },
  {
    id: 'breathing_exerted',
    bus: 'player.breathing',
    trigger: { type: 'continuous' },
    assets: [{ assetId: 'breathing-exerted-loop' }],
    playback: {
      volume: 0.3,
      loop: { count: 'infinite' },
      fadeInMs: 450,
      fadeOutMs: 700,
      onConditionLost: 'fade_out',
      priority: 56,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    conditions: {
      any: [
        { 'player.exertion': { between: [0.42, 0.82] } },
        { 'player.activity': { in: ['running', 'sprinting', 'swimming'] } },
      ],
    },
    tags: ['breathing'],
  },
  {
    id: 'breathing_exhausted',
    bus: 'player.breathing',
    trigger: { type: 'continuous' },
    assets: [{ assetId: 'proc_breathing_exhausted' }],
    playback: {
      volume: 0.4,
      loop: { count: 'infinite' },
      fadeInMs: 350,
      fadeOutMs: 900,
      onConditionLost: 'fade_out',
      priority: 60,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    conditions: {
      any: [
        { 'player.stamina': { lt: 18 } },
        { 'player.tiredness': { gt: 85 } },
        { 'player.exertion': { gt: 0.82 } },
      ],
    },
    tags: ['breathing'],
  },
  {
    id: 'clothing_rustle',
    bus: 'player.equipment',
    trigger: { type: 'event', events: ['player.jump', 'player.land', 'player.equipment.rustle'] },
    assets: [{ assetId: 'proc_clothing_rustle' }],
    playback: {
      volume: [0.25, 0.4],
      pitch: [0.92, 1.08],
      fadeInMs: 10,
      fadeOutMs: 60,
      priority: 58,
      maxInstances: 2,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    tags: ['equipment', 'rustle'],
  },
  {
    id: 'player_fall_water',
    bus: 'player.movement',
    trigger: { type: 'event', event: 'material.fall.water' },
    assets: [{ assetId: 'proc_water_plunge_splash' }],
    playback: {
      volume: 0.78,
      pitch: [0.92, 1.08],
      fadeInMs: 6,
      fadeOutMs: 220,
      priority: 86,
      maxInstances: 2,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    tags: ['fall', 'water', 'splash'],
  },
  {
    id: 'player_fall_water_heavy',
    bus: 'player.movement',
    trigger: { type: 'event', event: 'material.fall.water_heavy' },
    assets: [
      { assetId: 'proc_water_plunge_splash' },
      { assetId: 'distant-water-splash' },
    ],
    playback: {
      volume: 0.94,
      pitch: [0.85, 0.98],
      fadeInMs: 4,
      fadeOutMs: 280,
      priority: 88,
      maxInstances: 2,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    tags: ['fall', 'water', 'splash', 'heavy'],
  },
  {
    id: 'player_fall_mud',
    bus: 'player.movement',
    trigger: { type: 'event', event: 'material.fall.mud' },
    assets: [{ assetId: 'proc_fall_land_mud' }],
    playback: {
      volume: 0.68,
      pitch: [0.9, 1.08],
      fadeInMs: 6,
      fadeOutMs: 120,
      priority: 82,
      maxInstances: 2,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    tags: ['fall', 'mud', 'swamp'],
  },
  {
    id: 'player_fall_wood',
    bus: 'player.movement',
    trigger: { type: 'event', event: 'material.fall.wood' },
    assets: [{ assetId: 'proc_fall_land_wood' }],
    playback: {
      volume: 0.68,
      pitch: [0.92, 1.06],
      fadeInMs: 5,
      fadeOutMs: 100,
      priority: 82,
      maxInstances: 2,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    tags: ['fall', 'wood'],
  },
  {
    id: 'player_fall_stone',
    bus: 'player.movement',
    trigger: { type: 'event', event: 'material.fall.stone' },
    assets: [{ assetId: 'proc_fall_land_stone' }],
    playback: {
      volume: 0.66,
      pitch: [0.92, 1.08],
      fadeInMs: 5,
      fadeOutMs: 90,
      priority: 82,
      maxInstances: 2,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    tags: ['fall', 'stone', 'gravel'],
  },
  {
    id: 'player_fall_forest',
    bus: 'player.movement',
    trigger: { type: 'event', event: 'material.fall.forest' },
    assets: [{ assetId: 'proc_fall_land_soft' }],
    playback: {
      volume: 0.62,
      pitch: [0.92, 1.08],
      fadeInMs: 6,
      fadeOutMs: 100,
      priority: 80,
      maxInstances: 2,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: { mode: 'player_attached', environmentalAcoustics: false },
    tags: ['fall', 'forest_floor'],
  },

  // =========================================================================
  // 5. Objects, Doors, Impacts, Breakage, Campfire, Weapon & UI
  // =========================================================================
  {
    id: 'wood_impact_solid',
    bus: 'objects',
    trigger: { type: 'event', event: 'object.impact.solid_wood' },
    assets: [{ assetId: 'wood-impact-solid-01' }],
    playback: {
      volume: [0.45, 0.72],
      pitch: [0.9, 1.08],
      fadeInMs: 5,
      fadeOutMs: 80,
      priority: 64,
      maxInstances: 4,
      concurrencyPolicy: 'queue',
      maxQueueAgeMs: 160,
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 3,
      maximumDistanceM: 45,
      occlusion: true,
      environmentalAcoustics: true,
    },
    tags: ['impact', 'wood'],
  },
  {
    id: 'crate_impact_hollow',
    bus: 'objects',
    trigger: { type: 'event', event: 'object.impact.hollow_wood' },
    assets: [{ assetId: 'proc_hollow_crate_impact' }],
    playback: {
      volume: [0.5, 0.76],
      pitch: [0.92, 1.08],
      fadeInMs: 5,
      fadeOutMs: 90,
      priority: 65,
      maxInstances: 3,
      concurrencyPolicy: 'queue',
      maxQueueAgeMs: 160,
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 3.5,
      maximumDistanceM: 50,
      occlusion: true,
      environmentalAcoustics: true,
    },
    tags: ['impact', 'wood', 'crate'],
  },
  {
    id: 'stone_impact_solid',
    bus: 'objects',
    trigger: { type: 'event', event: 'object.impact.stone' },
    assets: [{ assetId: 'proc_stone_impact' }],
    playback: {
      volume: [0.45, 0.72],
      pitch: [0.9, 1.1],
      fadeInMs: 5,
      fadeOutMs: 80,
      priority: 64,
      maxInstances: 4,
      concurrencyPolicy: 'queue',
      maxQueueAgeMs: 160,
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 3.5,
      maximumDistanceM: 55,
      occlusion: true,
      environmentalAcoustics: true,
    },
    tags: ['impact', 'stone'],
  },
  {
    id: 'metal_impact_solid',
    bus: 'objects',
    trigger: { type: 'event', event: 'object.impact.metal' },
    assets: [{ assetId: 'proc_metal_impact' }],
    playback: {
      volume: [0.5, 0.78],
      pitch: [0.92, 1.08],
      fadeInMs: 5,
      fadeOutMs: 140,
      priority: 66,
      maxInstances: 3,
      concurrencyPolicy: 'queue',
      maxQueueAgeMs: 160,
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 4,
      maximumDistanceM: 65,
      occlusion: true,
      environmentalAcoustics: true,
    },
    tags: ['impact', 'metal'],
  },
  {
    id: 'stone_water_impact',
    bus: 'objects',
    trigger: { type: 'event', event: 'water.impact.stone' },
    assets: [
      { assetId: 'proc_water_plunge_splash', weight: 0.65 },
      { assetId: 'distant-water-splash', weight: 0.35 },
    ],
    playback: {
      volume: [0.46, 0.82],
      pitch: [1.02, 1.24],
      fadeInMs: 5,
      fadeOutMs: 220,
      priority: 66,
      maxInstances: 4,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 3.5,
      maximumDistanceM: 65,
      occlusion: true,
      environmentalAcoustics: true,
    },
    tags: ['impact', 'water', 'stone', 'splash'],
  },
  {
    id: 'wood_water_impact',
    bus: 'objects',
    trigger: { type: 'event', event: 'water.impact.wood' },
    assets: [
      { assetId: 'proc_water_plunge_splash', weight: 0.55 },
      { assetId: 'distant-water-splash', weight: 0.45 },
    ],
    playback: {
      volume: [0.42, 0.78],
      pitch: [0.82, 0.98],
      fadeInMs: 6,
      fadeOutMs: 240,
      priority: 65,
      maxInstances: 4,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 3.5,
      maximumDistanceM: 60,
      occlusion: true,
      environmentalAcoustics: true,
    },
    tags: ['impact', 'water', 'wood', 'splash'],
  },
  {
    id: 'metal_water_impact',
    bus: 'objects',
    trigger: { type: 'event', event: 'water.impact.metal' },
    assets: [
      { assetId: 'proc_water_plunge_splash', weight: 0.7 },
      { assetId: 'distant-water-splash', weight: 0.3 },
    ],
    playback: {
      volume: [0.5, 0.85],
      pitch: [0.76, 0.92],
      fadeInMs: 5,
      fadeOutMs: 250,
      priority: 66,
      maxInstances: 3,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 4,
      maximumDistanceM: 65,
      occlusion: true,
      environmentalAcoustics: true,
    },
    tags: ['impact', 'water', 'metal', 'splash'],
  },
  {
    id: 'object_water_impact',
    bus: 'objects',
    trigger: { type: 'event', event: 'water.impact.object' },
    assets: [
      { assetId: 'proc_water_plunge_splash', weight: 0.6 },
      { assetId: 'distant-water-splash', weight: 0.4 },
    ],
    playback: {
      volume: [0.4, 0.74],
      pitch: [0.9, 1.12],
      fadeInMs: 6,
      fadeOutMs: 220,
      priority: 64,
      maxInstances: 4,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 3.5,
      maximumDistanceM: 55,
      occlusion: true,
      environmentalAcoustics: true,
    },
    tags: ['impact', 'water', 'splash'],
  },
  {
    id: 'wood_break',
    bus: 'objects',
    trigger: { type: 'event', event: 'object.break.wood' },
    assets: [{ assetId: 'two_wood_cracks_mp3' }],
    playback: {
      volume: [0.7, 0.95],
      pitch: [0.95, 1.05],
      fadeInMs: 5,
      fadeOutMs: 180,
      priority: 76,
      maxInstances: 3,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 6,
      maximumDistanceM: 95,
      occlusion: true,
      environmentalAcoustics: true,
    },
    tags: ['break', 'wood'],
  },
  {
    id: 'crate_smash_break',
    bus: 'objects',
    trigger: { type: 'event', event: 'object.break.crate' },
    assets: [
      { assetId: 'wooden_crate_smash_mp3' },
      { assetId: 'crate_breaking_01_mp3' },
    ],
    playback: {
      volume: [0.75, 0.98],
      pitch: [0.95, 1.05],
      fadeInMs: 5,
      fadeOutMs: 200,
      priority: 78,
      maxInstances: 2,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 6,
      maximumDistanceM: 100,
      occlusion: true,
      environmentalAcoustics: true,
    },
    tags: ['break', 'crate', 'wood'],
  },
  {
    id: 'intact_door_open',
    bus: 'objects',
    trigger: { type: 'event', event: 'object.door.open.intact' },
    assets: [{ assetId: 'proc_intact_door' }],
    playback: {
      volume: 0.62,
      pitch: [0.96, 1.04],
      fadeInMs: 10,
      fadeOutMs: 90,
      priority: 68,
      maxInstances: 2,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 3,
      maximumDistanceM: 28,
      occlusion: true,
      environmentalAcoustics: true,
    },
    tags: ['door', 'intact'],
  },
  {
    id: 'intact_door_close',
    extends: 'intact_door_open',
    bus: 'objects',
    trigger: { type: 'event', event: 'object.door.close.intact' },
    assets: [{ assetId: 'proc_intact_door' }],
    playback: {
      volume: 0.68,
      pitch: 0.88,
      fadeInMs: 10,
      fadeOutMs: 90,
      priority: 68,
      maxInstances: 2,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 3,
      maximumDistanceM: 28,
      occlusion: true,
      environmentalAcoustics: true,
    },
  },
  {
    id: 'decrepid_door_creak',
    bus: 'objects',
    trigger: { type: 'event', event: 'object.door.creak' },
    assets: [{ assetId: 'decrepid_door_creak_mp3' }],
    playback: {
      volume: [0.68, 0.88],
      pitch: [0.95, 1.05],
      fadeInMs: 20,
      fadeOutMs: 180,
      priority: 72,
      maxInstances: 2,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 4,
      maximumDistanceM: 42,
      occlusion: true,
      environmentalAcoustics: true,
    },
    tags: ['door', 'decrepit'],
  },
  {
    id: 'campfire_crackle',
    bus: 'objects',
    trigger: { type: 'continuous' },
    assets: [{ assetId: 'campfire_loop' }],
    playback: {
      volume: 0.36,
      loop: { count: 'infinite' },
      fadeInMs: 650,
      fadeOutMs: 850,
      onConditionLost: 'fade_out',
      priority: 44,
      maxInstances: 1,
      concurrencyPolicy: 'reject_new',
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 2.5,
      maximumDistanceM: 24,
      attachTo: 'player.nearest_campfire',
      occlusion: true,
      environmentalAcoustics: true,
    },
    conditions: {
      all: [
        { 'player.near_campfire': true },
        { 'listener.underwater': false },
      ],
    },
    tags: ['fire', 'campfire'],
  },
  {
    id: 'gunshot_shot',
    bus: 'weapons',
    trigger: { type: 'event', event: 'player.weapon.fire' },
    assets: [{ assetId: 'proc_gunshot_crack' }],
    playback: {
      volume: 0.88,
      pitch: [0.96, 1.04],
      fadeInMs: 2,
      fadeOutMs: 220,
      priority: 95,
      maxInstances: 3,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: {
      mode: 'world',
      attenuation: 'inverse_distance',
      referenceDistanceM: 25,
      maximumDistanceM: 600,
      occlusion: true,
      environmentalAcoustics: true,
    },
    tags: ['weapon', 'gunshot'],
  },
  {
    id: 'ui_click',
    bus: 'ui',
    trigger: { type: 'event', event: 'ui.click' },
    assets: [{ assetId: 'proc_ui_click' }],
    playback: {
      volume: 0.35,
      fadeInMs: 2,
      fadeOutMs: 40,
      priority: 80,
      maxInstances: 3,
      concurrencyPolicy: 'replace_oldest',
    },
    spatial: { mode: 'non_spatial', environmentalAcoustics: false },
    tags: ['ui'],
  },
];
