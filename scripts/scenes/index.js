/*
    scenes/index.js - the visualizer lineup, in order.

    Each definition is lightweight data (id, name, variants) plus a lazy
    `create` factory, so the lineup is known before any heavy scene object
    exists. Phase 2 appends the vizz.fm-style scenes and Butterchurn here.

    Copyright © 2021 Anthony Stellato
*/

import { blobSceneDefinition } from './BlobScene.js';
import { fairyDustSceneDefinition } from './FairyDustScene.js';
import { tunnelSceneDefinition } from './TunnelScene.js';
import { lightFallSceneDefinition } from './LightFallScene.js';
import { particleDanceSceneDefinition } from './ParticleDanceScene.js';
import { butterchurnSceneDefinition } from './ButterchurnScene.js';
import { witnessVaultDefinition } from './WitnessVaultScene.js';
import { sunsetDriveDefinition } from './SunsetDriveScene.js';
import { christmasDefinition } from './ChristmasScene.js';
import { polyworldDefinition } from './PolyworldScene.js';
import { rectGrooveDefinition } from './RectGrooveScene.js';
import { worldsEndDefinition } from './WorldsEndScene.js';

const SCENE_DEFINITIONS = [
    blobSceneDefinition,
    fairyDustSceneDefinition,
    tunnelSceneDefinition,
    lightFallSceneDefinition,
    particleDanceSceneDefinition,
    butterchurnSceneDefinition,
    witnessVaultDefinition,
    sunsetDriveDefinition,
    polyworldDefinition,
    rectGrooveDefinition,
    worldsEndDefinition,
];

// Out of the lineup but kept working: the bench still finds them here. To bring
// one back, move it up into SCENE_DEFINITIONS.
const SHELVED_DEFINITIONS = [
    christmasDefinition,
];

export { SCENE_DEFINITIONS, SHELVED_DEFINITIONS };
