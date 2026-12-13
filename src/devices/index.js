// -----------------------------------------------------------------------------
// Device registry: the single device type of this integration, and the scene
// trigger keys the devices fire (checked against the manifest by the tests).
// -----------------------------------------------------------------------------

import { dynamicPulse } from './dynamicPulse.js';

export const DEVICE_BLUEPRINTS = [dynamicPulse];

export const SCENE_TRIGGER_KEYS = DEVICE_BLUEPRINTS.flatMap((bp) => bp.sceneTriggers ?? []);

/** Discovery payload of every system. */
export function buildDiscoveredDevices(gladys, systems) {
  return systems.map((system) => dynamicPulse.buildDevice(gladys, system));
}
