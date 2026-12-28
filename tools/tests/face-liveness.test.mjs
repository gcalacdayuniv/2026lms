// Face check maths (js/face-liveness.js): pose from landmarks, the oval, the instructions. Run: node tools/tests/face-liveness.test.mjs
import { poseOf, faceInOval, pickChallenges, makeChallenge, KINDS, YAW_MOVE, PITCH_DOWN } from '../../js/face-liveness.js';
let bad = 0;
const ok = (n, c, d) => { if (!c) { bad++; console.log('FAIL', n, d || ''); } };

// A synthetic 68-point face (mirrored screen coordinates): eyes at y=100, eye distance 60, chin 100 below, nose tip between. yaw / pitch move the nose.
const face = ({ yaw = 0, pitch = 0 } = {}) => {
    const pts = Array.from({ length: 68 }, () => ({ x: 200, y: 200 }));
    for (let i = 36; i <= 41; i++) pts[i] = { x: 170, y: 100 };
    for (let i = 42; i <= 47; i++) pts[i] = { x: 230, y: 100 };
    pts[30] = { x: 200 + yaw * 60, y: 100 + (0.45 + pitch) * 100 };
    pts[8] = { x: 200, y: 200 };
    return pts;
};
const p0 = poseOf(face());
ok('pose of a straight face is about zero yaw', Math.abs(p0.yaw) < 1e-9 && Math.abs(p0.pitch - 0.45) < 1e-9, JSON.stringify(p0));
ok('turning to the left gives a negative yaw', poseOf(face({ yaw: -0.3 })).yaw < -0.29);
ok('a bad landmark list gives no pose', poseOf([]) === null && poseOf(null) === null);

ok('a centred face is in the oval', faceInOval({ cx: 0.5, cy: 0.5, h: 0.5 }));
ok('a face off to the side is not', !faceInOval({ cx: 0.85, cy: 0.5, h: 0.5 }) && !faceInOval({ cx: 0.5, cy: 0.1, h: 0.5 }));
ok('too far away or too close is not', !faceInOval({ cx: 0.5, cy: 0.5, h: 0.15 }) && !faceInOval({ cx: 0.5, cy: 0.5, h: 0.9 }));

const base = poseOf(face());
const run = (kind, poses) => { const c = makeChallenge(kind, base); let done = false; for (const p of poses) done = c.feed(p) || done; return done; };
const P = (o) => poseOf(face(o));
ok('turn left: done after two frames', run('left', [P({ yaw: -0.3 }), P({ yaw: -0.3 })]));
ok('turn left: one frame is not enough', !run('left', [P({ yaw: -0.3 }), P()]));
ok('turn left: turning right does not count', !run('left', [P({ yaw: 0.4 }), P({ yaw: 0.4 }), P({ yaw: 0.4 })]));
ok('turn right: done', run('right', [P({ yaw: YAW_MOVE + 0.05 }), P({ yaw: YAW_MOVE + 0.05 })]));
ok('turn right: a small move is not enough', !run('right', [P({ yaw: 0.05 }), P({ yaw: 0.05 }), P({ yaw: 0.05 })]));
ok('nod: down and back up is done', run('nod', [P({ pitch: PITCH_DOWN + 0.03 }), P({ pitch: PITCH_DOWN + 0.03 }), P(), P()]));
ok('nod: down without coming back is not done', !run('nod', [P({ pitch: 0.12 }), P({ pitch: 0.12 }), P({ pitch: 0.12 }), P({ pitch: 0.12 })]));
ok('nod: staying still is not done', !run('nod', [P(), P(), P(), P()]));
ok('a lost face resets the count', !run('left', [P({ yaw: -0.3 }), null, P({ yaw: -0.3 })]));

let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const seen = new Set();
for (let i = 0; i < 200; i++) { const c = pickChallenges(rnd); ok('two different, known instructions', c.length === 2 && c[0] !== c[1] && c.every(k => KINDS.includes(k)), c.join()); seen.add(c.join()); }
ok('the order and mix vary', seen.size >= 4, [...seen].join('|'));
if (bad) process.exit(1);
console.log('face liveness ok');
