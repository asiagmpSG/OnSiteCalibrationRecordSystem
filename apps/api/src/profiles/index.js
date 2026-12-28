import { dryingOven } from './drying-oven.js';
import { waterBath } from './water-bath.js';
import { furnace } from './furnace.js';
import { vacuumOven } from './vacuum-oven.js';

/** Every calibration setup the app knows, by code. */
export const profiles = {
  [dryingOven.code]: dryingOven,
  [waterBath.code]: waterBath,
  [furnace.code]: furnace,
  [vacuumOven.code]: vacuumOven,
};
