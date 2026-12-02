export type FeatureType = 'river' | 'bog' | 'water' | 'road' | 'village' | 'campfire' | 'shelter';
export type BiomeId = 'village' | 'abandoned' | 'island' | 'swamp' | 'road' | 'thicket' | 'forest' | 'meadow' | 'marsh';
export type WeatherType = 'clear' | 'mist' | 'cloudy' | 'rain' | 'light_rain' | 'storm';
export type PlayerActivity = 'idle' | 'stationary' | 'walking' | 'running' | 'sprinting' | 'crouching' | 'wading' | 'swimming' | 'sleeping';
export type GaitType = 'walk' | 'run' | 'sprint' | 'crouch' | 'wade' | 'swim' | 'jump' | 'land' | 'slide';
export type SurfaceMaterial =
  | 'forest_floor'
  | 'grass'
  | 'gravel'
  | 'soil'
  | 'mud'
  | 'wood'
  | 'wooden_boardwalk'
  | 'wooden_floor'
  | 'decrepit_wooden_floor'
  | 'stone'
  | 'concrete'
  | 'metal'
  | 'glass'
  | 'snow'
  | 'ice'
  | 'water';

export type StructuralCondition = 'intact' | 'weathered' | 'sagging' | 'decrepit' | 'ruins';
