/*
    AudioSphere.js - application bootstrap.

    The visualizer itself lives in scripts/app/App.js; this module creates the
    app and hands the start gate (scripts/app/StartGate.js) the #audio-hint
    node, so every visit - first or later - enters through the same source
    picker: one press, no window listeners. The page ships no other start menu,
    so nothing stale can show while this module loads.

    Copyright © 2021 Anthony Stellato
*/

import { App } from './app/App.js';
import { StartGate } from './app/StartGate.js';
import { hasMicrophone, hasTabAudioCapture, hasWebGL2 } from './Utils.js';

const app = new App();
const hint = document.getElementById('audio-hint');

// Without WebGL2 no source can start (three's renderer needs it), so say so
// instead of offering buttons that would only fail.
if (!hasWebGL2()) {
    app.showWebGL2Error();
} else {
    new StartGate({
        app,
        root: hint,
        storage: localStorage,
        canMic: hasMicrophone(),
        canTab: hasTabAudioCapture(),
    }).mount();
}

export { App };
