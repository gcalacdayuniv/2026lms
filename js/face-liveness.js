// js/face-liveness.js
// Face check before every online exam: the student fits their face in an oval, then follows random head-movement instructions
// (nod, turn left, turn right) so a still photo or a paused video does not pass.
// Runs in the browser with face-api (vendor/face-api: a tiny face detector + 68 landmarks, ~1.6 MB, loaded only when an exam starts).
// This proves a live face is moving in front of the camera. It does NOT match the face to a person (no identity check).
// The maths below is plain functions so tools/tests/face-liveness.test.mjs can test it without a browser.

export const OVAL_RX = 0.34, OVAL_RY = 0.34;   // the oval as a share of the picture (same numbers as the screen)
export const KINDS = ['nod', 'left', 'right'];
export const WORDS = {
    nod: { say: 'Nod your head: down, then up', short: 'Nod' },
    left: { say: 'Turn your head to the left', short: 'Left' },
    right: { say: 'Turn your head to the right', short: 'Right' },
};
// How far the head has to move from where it was when the check started (ratios, not degrees).
export const YAW_MOVE = 0.16;      // nose sideways, as a share of the distance between the eyes
export const PITCH_DOWN = 0.07;    // nose down, as a share of the eye-to-chin distance
export const PITCH_BACK = 0.035;   // back up to within this of the start
export const NEED_FRAMES = 2;      // frames in a row that must agree (one noisy frame does not count)

const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const mid = (pts, from, to) => { const p = pts.slice(from, to + 1); return { x: mean(p.map(q => q.x)), y: mean(p.map(q => q.y)) }; };

// Where the head points, from the 68 landmarks. The points must already be mirrored like the screen shows them,
// so a negative yaw is "toward the left of the screen" = the student's left, as in a mirror.
export const poseOf = (pts) => {
    if (!pts || pts.length < 68) return null;
    const a = mid(pts, 36, 41), b = mid(pts, 42, 47), eyes = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const eyeDist = Math.hypot(a.x - b.x, a.y - b.y), nose = pts[30], chin = pts[8];
    const down = chin.y - eyes.y;
    if (!(eyeDist > 1) || !(down > 1)) return null;
    return { yaw: (nose.x - eyes.x) / eyeDist, pitch: (nose.y - eyes.y) / down };
};

// Is a detected face (box centre cx, cy and height h, all as a share of the picture) inside the oval at a sensible size?
export const faceInOval = ({ cx, cy, h }) => {
    const nx = (cx - 0.5) / (OVAL_RX * 0.85), ny = (cy - 0.5) / (OVAL_RY * 0.85);
    return nx * nx + ny * ny <= 1 && h >= 0.28 && h <= 0.75;
};

// Two different instructions in random order. rand() returns 0..1.
export const pickChallenges = (rand = Math.random, n = 2) => {
    const pool = [...KINDS], out = [];
    while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length) % pool.length, 1)[0]);
    return out;
};

// One instruction. feed(pose) gets the pose of every frame; it returns true once the movement was done (held for NEED_FRAMES frames).
// base is the pose the student had at the start ({ yaw, pitch }).
export const makeChallenge = (kind, base) => {
    let run = 0, phase = 0;
    const hit = (ok) => { run = ok ? run + 1 : 0; return run >= NEED_FRAMES; };
    return {
        kind,
        feed: (pose) => {
            if (!pose) { run = 0; return false; }
            const dy = pose.yaw - base.yaw, dp = pose.pitch - base.pitch;
            if (kind === 'left') return hit(dy <= -YAW_MOVE);
            if (kind === 'right') return hit(dy >= YAW_MOVE);
            if (phase === 0) { if (hit(dp >= PITCH_DOWN)) { phase = 1; run = 0; } return false; }   // nod: down first ...
            return hit(Math.abs(dp) <= PITCH_BACK);                                                  // ... then back up
        },
    };
};

// ---- the browser part -------------------------------------------------------------------------------------------
const BASE = new URL('../vendor/face-api/', import.meta.url).href;
let loading = null;
const addScript = (src) => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('The face check could not be loaded. Check your internet connection and try again.'));
    document.head.appendChild(s);
});

// Loads the library and the two small models once (call it early so it is ready when the student gets to the oval).
export const loadFaceModels = () => {
    if (!loading) {
        loading = (async () => {
            if (!window.faceapi) await addScript(BASE + 'face-api.js');
            const fa = window.faceapi;
            try { await fa.tf.setBackend('webgl'); } catch (e) { await fa.tf.setBackend('cpu'); }
            await fa.tf.ready();
            await fa.nets.tinyFaceDetector.loadFromUri(BASE + 'model');
            await fa.nets.faceLandmark68TinyNet.loadFromUri(BASE + 'model');
            // run both models once on a blank picture so the slow first run (shader compile) happens now, not in front of the student
            try {
                const c = document.createElement('canvas'); c.width = c.height = 224;
                c.getContext('2d').fillStyle = '#808080'; c.getContext('2d').fillRect(0, 0, 224, 224);
                await fa.detectAllFaces(c, new fa.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 }));
                await fa.nets.faceLandmark68TinyNet.detectLandmarks(c);
            } catch (e) { /* warm-up only */ }
            return fa;
        })().catch((e) => { loading = null; throw e; });
    }
    return loading;
};

// All faces in the current video frame. The picture is cut like the screen cuts it (a 3:4 box, the video fills it),
// and mirrored, so what the student sees is what is measured.
export const readFaces = async (fa, video, want = 3 / 4) => {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return [];
    let sw = vw, sh = vh;
    if (vw / vh > want) sw = vh * want; else sh = vw / want;
    const ox = (vw - sw) / 2, oy = (vh - sh) / 2;
    const found = await fa.detectAllFaces(video, new fa.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 })).withFaceLandmarks(true);
    return found.map((f) => {
        const b = f.detection.box;
        return {
            cx: 1 - ((b.x + b.width / 2) - ox) / sw, cy: ((b.y + b.height / 2) - oy) / sh, h: b.height / sh,
            pose: poseOf(f.landmarks.positions.map((p) => ({ x: vw - p.x, y: p.y }))),
        };
    });
};
