// Valid Lottie 5.7.4 JSON generator for the tiny header Fitness Mascot character.
// Cycle: 340 frames @ 30fps (11.33s)
// 1. Walk 2 steps (0-28) -> 2. Jumping jacks (28-64) -> 3. Walk 2 steps (64-92)
// -> 4. Skipping rope (92-130) -> 5. Walk 2 steps (130-158) -> 6. Dumbbell curls (158-194)
// -> 7. Walk 2 steps (194-222) -> 8. Side stretch (222-256) -> 9. Walk 2 steps (256-284)
// -> 10. Yoga tree pose (284-314) -> 11. Exit walk 2 steps (314-340)

export const FITNESS_MASCOT_TOTAL_FRAMES = 340;
export const FITNESS_MASCOT_FPS = 30;

type Color4 = [number, number, number, number];

const rgba = (hex: string, alpha = 1): Color4 => {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, alpha];
};

// Palette matched to DVG Doctors teal, turquoise, white & subtle orange accents
const C = {
  white: rgba('#FFFFFF'),
  tealDeep: rgba('#074F5E'),
  tealMid: rgba('#0A939E'),
  turquoise: rgba('#1AD4C4'),
  aquaBright: rgba('#7AF5EA'),
  orange: rgba('#FF8C42'),
  orangeSoft: rgba('#FFB380'),
  skin: rgba('#FFE0C4'),
  cheek: rgba('#FF9E75', 0.85),
  eye: rgba('#063B47'),
  hair: rgba('#084856'),
  shadow: rgba('#043844', 0.32),
};

const staticProp = <T,>(k: T) => ({ a: 0, k });

type ScalarStop = [number, number];
type VecStop = [number, number, number];

function animScalar(stops: ScalarStop[]) {
  return {
    a: 1,
    k: stops.map(([t, v], idx) =>
      idx === stops.length - 1
        ? { t, s: [v] }
        : { t, s: [v], i: { x: [0.42], y: [1] }, o: { x: [0.58], y: [0] } }
    ),
  };
}

function animVec(stops: VecStop[], z = 0) {
  return {
    a: 1,
    k: stops.map(([t, x, y], idx) =>
      idx === stops.length - 1
        ? { t, s: [x, y, z] }
        : { t, s: [x, y, z], i: { x: 0.42, y: 1 }, o: { x: 0.58, y: 0 } }
    ),
  };
}

const baseGroupTransform = () => ({
  ty: 'tr',
  p: staticProp([0, 0]),
  a: staticProp([0, 0]),
  s: staticProp([100, 100]),
  r: staticProp(0),
  o: staticProp(100),
});

const fillShape = (c: Color4) => ({
  ty: 'fl',
  c: staticProp(c),
  o: staticProp(100),
  r: 1,
  nm: 'Fill',
});

const strokeShape = (c: Color4, w: number) => ({
  ty: 'st',
  c: staticProp(c),
  o: staticProp(100),
  w: staticProp(w),
  lc: 2,
  lj: 2,
  nm: 'Stroke',
});

const rectShape = (x: number, y: number, w: number, h: number, r = 0) => ({
  ty: 'rc',
  d: 1,
  s: staticProp([w, h]),
  p: staticProp([x, y]),
  r: staticProp(r),
  nm: 'Rect',
});

const ellipseShape = (x: number, y: number, w: number, h: number) => ({
  ty: 'el',
  d: 1,
  s: staticProp([w, h]),
  p: staticProp([x, y]),
  nm: 'Ellipse',
});

const pathShape = (
  vertices: Array<[number, number]>,
  closed = false,
  inTangents?: Array<[number, number]>,
  outTangents?: Array<[number, number]>
) => ({
  ty: 'sh',
  d: 1,
  ks: staticProp({
    i: inTangents || vertices.map(() => [0, 0]),
    o: outTangents || vertices.map(() => [0, 0]),
    v: vertices,
    c: closed,
  }),
  nm: 'Path',
});

// Helper to append an exact 2-step walk cycle across [t0 .. t0+duration]
function pushWalkSteps(
  t0: number,
  dur: number,
  out: {
    bodyP: VecStop[];
    bodyR: ScalarStop[];
    torsoR: ScalarStop[];
    lLegU: ScalarStop[];
    lLegL: ScalarStop[];
    rLegU: ScalarStop[];
    rLegL: ScalarStop[];
    lArmU: ScalarStop[];
    lArmL: ScalarStop[];
    rArmU: ScalarStop[];
    rArmL: ScalarStop[];
  }
) {
  const s1Mid = Math.round(t0 + dur * 0.25); // Step 1 peak (Right leg forward)
  const sMid = Math.round(t0 + dur * 0.5); // Passing stance
  const s2Mid = Math.round(t0 + dur * 0.75); // Step 2 peak (Left leg forward)
  const tEnd = t0 + dur;

  out.bodyP.push([t0, 50, 66], [s1Mid, 50, 63.5], [sMid, 50, 66], [s2Mid, 50, 63.5], [tEnd, 50, 66]);
  out.bodyR.push([t0, 3], [s1Mid, 5], [sMid, 3], [s2Mid, 5], [tEnd, 0]);
  out.torsoR.push([t0, 0], [tEnd, 0]);

  out.rLegU.push([t0, 0], [s1Mid, -28], [sMid, 0], [s2Mid, 24], [tEnd, 0]);
  out.rLegL.push([t0, 0], [s1Mid, 12], [sMid, 0], [s2Mid, 24], [tEnd, 0]);

  out.lLegU.push([t0, 0], [s1Mid, 24], [sMid, 0], [s2Mid, -28], [tEnd, 0]);
  out.lLegL.push([t0, 0], [s1Mid, 24], [sMid, 0], [s2Mid, 12], [tEnd, 0]);

  out.lArmU.push([t0, 10], [s1Mid, -28], [sMid, 10], [s2Mid, 26], [tEnd, 8]);
  out.lArmL.push([t0, -18], [s1Mid, -32], [sMid, -18], [s2Mid, -16], [tEnd, -12]);

  out.rArmU.push([t0, -10], [s1Mid, 26], [sMid, -10], [s2Mid, -28], [tEnd, -8]);
  out.rArmL.push([t0, -18], [s1Mid, -16], [sMid, -18], [s2Mid, -32], [tEnd, -12]);
}

function buildTrackData() {
  const k = {
    bodyP: [] as VecStop[],
    bodyR: [] as ScalarStop[],
    torsoR: [] as ScalarStop[],
    lLegU: [] as ScalarStop[],
    lLegL: [] as ScalarStop[],
    rLegU: [] as ScalarStop[],
    rLegL: [] as ScalarStop[],
    lArmU: [] as ScalarStop[],
    lArmL: [] as ScalarStop[],
    rArmU: [] as ScalarStop[],
    rArmL: [] as ScalarStop[],
    shadowS: [] as VecStop[],
    ropeS: [] as VecStop[],
  };

  // 1. Walk 2 steps (0 .. 28)
  pushWalkSteps(0, 28, k);
  k.shadowS.push([0, 100, 100], [28, 100, 100]);

  // 2. Jumping Jacks (28 .. 64) - 2 energetic jacks (clamped jump height to prevent top clipping)
  k.bodyP.push([32, 50, 68], [38, 50, 59], [45, 50, 68], [51, 50, 59], [58, 50, 68], [64, 50, 66]);
  k.bodyR.push([28, 0], [64, 0]);
  k.torsoR.push([28, 0], [64, 0]);
  k.lLegU.push([32, 4], [38, 28], [45, 4], [51, 28], [58, 4], [64, 0]);
  k.lLegL.push([32, 0], [64, 0]);
  k.rLegU.push([32, -4], [38, -28], [45, -4], [51, -28], [58, -4], [64, 0]);
  k.rLegL.push([32, 0], [64, 0]);
  k.lArmU.push([32, 12], [38, 150], [45, 12], [51, 150], [58, 12], [64, 8]);
  k.lArmL.push([32, 10], [38, 14], [45, 10], [51, 14], [58, 10], [64, -12]);
  k.rArmU.push([32, -12], [38, -150], [45, -12], [51, -150], [58, -12], [64, -8]);
  k.rArmL.push([32, -10], [38, -14], [45, -10], [51, -14], [58, -10], [64, -12]);
  k.shadowS.push([32, 105, 100], [38, 74, 86], [45, 105, 100], [51, 74, 86], [58, 105, 100], [64, 100, 100]);

  // 3. Walk 2 steps (64 .. 92)
  pushWalkSteps(64, 28, k);
  k.shadowS.push([92, 100, 100]);

  // 4. Skipping Rope (92 .. 130) - 3 rhythmic hops with spinning rope
  k.bodyP.push(
    [95, 50, 68],
    [101, 50, 60],
    [107, 50, 68],
    [113, 50, 60],
    [119, 50, 68],
    [125, 50, 60],
    [130, 50, 66]
  );
  k.bodyR.push([92, 0], [130, 0]);
  k.torsoR.push([92, 0], [130, 0]);
  k.lLegU.push([95, 10], [101, -10], [107, 10], [113, -10], [119, 10], [125, -10], [130, 0]);
  k.lLegL.push([95, 18], [101, 32], [107, 18], [113, 32], [119, 18], [125, 32], [130, 0]);
  k.rLegU.push([95, 10], [101, -10], [107, 10], [113, -10], [119, 10], [125, -10], [130, 0]);
  k.rLegL.push([95, 18], [101, 32], [107, 18], [113, 32], [119, 18], [125, 32], [130, 0]);
  k.lArmU.push([94, 46], [101, 36], [107, 52], [113, 36], [119, 52], [125, 36], [130, 8]);
  k.lArmL.push([94, -42], [101, -60], [107, -38], [113, -60], [119, -38], [125, -60], [130, -12]);
  k.rArmU.push([94, -46], [101, -36], [107, -52], [113, -36], [119, -52], [125, -36], [130, -8]);
  k.rArmL.push([94, 42], [101, 60], [107, 38], [113, 60], [119, 38], [125, 60], [130, -12]);
  k.shadowS.push([95, 105, 100], [101, 76, 88], [107, 105, 100], [113, 76, 88], [119, 105, 100], [125, 76, 88], [130, 100, 100]);
  k.ropeS.push(
    [92, 100, 100],
    [96, 104, -108],
    [101, 100, 100],
    [107, 104, -108],
    [113, 100, 100],
    [119, 104, -108],
    [125, 100, 100],
    [130, 100, -100]
  );

  // 5. Walk 2 steps (130 .. 158)
  pushWalkSteps(130, 28, k);
  k.shadowS.push([158, 100, 100]);

  // 6. Dumbbell Lifting (158 .. 194) - 2 crisp bicep curls
  k.bodyP.push([160, 50, 66], [167, 50, 64.5], [175, 50, 66], [182, 50, 64.5], [190, 50, 66], [194, 50, 66]);
  k.bodyR.push([158, 0], [194, 0]);
  k.torsoR.push([158, 0], [194, 0]);
  k.lLegU.push([160, 10], [190, 10], [194, 0]);
  k.lLegL.push([160, 0], [194, 0]);
  k.rLegU.push([160, -10], [190, -10], [194, 0]);
  k.rLegL.push([160, 0], [194, 0]);
  k.lArmU.push([160, 20], [167, 26], [175, 20], [182, 26], [190, 20], [194, 8]);
  k.lArmL.push([160, 8], [167, 118], [175, 8], [182, 118], [190, 8], [194, -12]);
  k.rArmU.push([160, -20], [167, -26], [175, -20], [182, -26], [190, -20], [194, -8]);
  k.rArmL.push([160, -8], [167, -118], [175, -8], [182, -118], [190, -8], [194, -12]);
  k.shadowS.push([194, 100, 100]);

  // 7. Walk 2 steps (194 .. 222)
  pushWalkSteps(194, 28, k);
  k.shadowS.push([222, 100, 100]);

  // 8. Side Stretching (222 .. 256) - Left overhead bend -> Right overhead bend
  k.bodyP.push([222, 50, 66], [231, 50, 66.5], [239, 50, 66], [247, 50, 66.5], [256, 50, 66]);
  k.bodyR.push([222, 0], [256, 0]);
  k.torsoR.push([222, 0], [231, -16], [239, 0], [247, 16], [256, 0]);
  k.lLegU.push([224, 12], [253, 12], [256, 0]);
  k.lLegL.push([224, 0], [256, 0]);
  k.rLegU.push([224, -12], [253, -12], [256, 0]);
  k.rLegL.push([224, 0], [256, 0]);
  k.lArmU.push([224, 20], [231, 152], [239, 24], [247, 36], [256, 8]);
  k.lArmL.push([224, -20], [231, -40], [239, -30], [247, -75], [256, -12]);
  k.rArmU.push([224, -24], [231, -36], [239, -24], [247, -152], [256, -8]);
  k.rArmL.push([224, 30], [231, 75], [239, 30], [247, 40], [256, -12]);
  k.shadowS.push([256, 100, 100]);

  // 9. Walk 2 steps (256 .. 284)
  pushWalkSteps(256, 28, k);
  k.shadowS.push([284, 100, 100]);

  // 10. Yoga Pose - Tree Pose (284 .. 314)
  k.bodyP.push([284, 50, 66], [290, 50, 64.5], [308, 50, 64.5], [314, 50, 66]);
  k.bodyR.push([284, 0], [314, 0]);
  k.torsoR.push([284, 0], [314, 0]);
  k.lLegU.push([284, 0], [290, 0], [308, 0], [314, 0]);
  k.lLegL.push([284, 0], [314, 0]);
  k.rLegU.push([284, 0], [290, -68], [308, -68], [314, 0]);
  k.rLegL.push([284, 0], [290, 126], [308, 126], [314, 0]);
  k.lArmU.push([284, 12], [290, 138], [308, 138], [314, 8]);
  k.lArmL.push([284, 0], [290, 56], [308, 56], [314, -12]);
  k.rArmU.push([284, -12], [290, -138], [308, -138], [314, -8]);
  k.rArmL.push([284, 0], [290, -56], [308, -56], [314, -12]);
  k.shadowS.push([284, 100, 100], [290, 82, 95], [308, 82, 95], [314, 100, 100]);

  // 11. Continue walking 2 steps cleanly out right edge (314 .. 340)
  pushWalkSteps(314, 26, k);
  k.shadowS.push([340, 100, 100]);

  return k;
}

const TRACK = buildTrackData();

function buildDumbbellShapes(cx: number, cy: number) {
  return [
    {
      ty: 'gr',
      nm: 'Dumbbell',
      it: [
        rectShape(cx, cy, 13, 2.4, 1),
        fillShape(C.white),
        rectShape(cx - 5.2, cy, 3.4, 7.6, 1.4),
        fillShape(C.orange),
        rectShape(cx + 5.2, cy, 3.4, 7.6, 1.4),
        fillShape(C.tealDeep),
        baseGroupTransform(),
      ],
    },
  ];
}

function buildLegLowerShapes(x: number, y: number, facingOffset: number) {
  return [
    {
      ty: 'gr',
      nm: 'LowerLeg',
      it: [
        pathShape([
          [x, y],
          [x, y + 9],
        ]),
        strokeShape(C.skin, 6.2),
        // Cute sneaker body
        rectShape(x + facingOffset, y + 10.5, 10.5, 5, 2.4),
        fillShape(C.orange),
        // White shoe sole
        rectShape(x + facingOffset, y + 12.6, 11, 2.1, 1),
        fillShape(C.white),
        baseGroupTransform(),
      ],
    },
  ];
}

function buildArmLowerShapes(x: number, y: number) {
  return [
    {
      ty: 'gr',
      nm: 'LowerArm',
      it: [
        pathShape([
          [x, y],
          [x, y + 7.5],
        ]),
        strokeShape(C.skin, 5.4),
        // Sporty orange wristband
        rectShape(x, y + 4.8, 6.2, 2.5, 1.1),
        fillShape(C.orange),
        // Cute rounded hand
        ellipseShape(x, y + 8.4, 5.8, 5.8),
        fillShape(C.skin),
        baseGroupTransform(),
      ],
    },
  ];
}

export const FITNESS_MASCOT_LOTTIE = {
  v: '5.7.4',
  fr: FITNESS_MASCOT_FPS,
  ip: 0,
  op: FITNESS_MASCOT_TOTAL_FRAMES,
  w: 100,
  h: 100,
  nm: 'DVGFitnessMascot',
  ddd: 0,
  assets: [],
  layers: [
    // Layer 15: Head (topmost facial layer, parented to Torso 8)
    {
      ddd: 0,
      ind: 15,
      parent: 8,
      ty: 4,
      nm: 'Head',
      sr: 1,
      ks: {
        o: staticProp(100),
        r: staticProp(0),
        p: staticProp([50, 44, 0]),
        a: staticProp([50, 44, 0]),
        s: staticProp([100, 100, 100]),
      },
      ip: 0,
      op: FITNESS_MASCOT_TOTAL_FRAMES,
      st: 0,
      shapes: [
        {
          ty: 'gr',
          nm: 'HeadGroup',
          it: [
            // Back hair cap
            ellipseShape(49.5, 25.5, 31, 25),
            fillShape(C.hair),
            // Cute hair curl tuft on top
            ellipseShape(54, 13.5, 10, 7.5),
            fillShape(C.hair),
            // Face sphere
            ellipseShape(50.5, 28, 28, 27),
            fillShape(C.skin),
            // Sporty turquoise sweatband
            rectShape(50.5, 19.5, 28.5, 5.2, 2.6),
            fillShape(C.turquoise),
            // Subtle orange headband badge
            rectShape(57, 19.5, 5.5, 4.8, 1.8),
            fillShape(C.orange),
            // Friendly dark-teal eyes (shifted slightly right for cheerful forward look)
            ellipseShape(48, 28.2, 3.3, 4.1),
            fillShape(C.eye),
            ellipseShape(56.8, 28.2, 3.3, 4.1),
            fillShape(C.eye),
            // Eye glints
            ellipseShape(48.8, 27.2, 1.2, 1.2),
            fillShape(C.white),
            ellipseShape(57.6, 27.2, 1.2, 1.2),
            fillShape(C.white),
            // Rosy cheeks
            ellipseShape(43.8, 32, 4.6, 2.8),
            fillShape(C.cheek),
            ellipseShape(60.5, 32, 4.6, 2.8),
            fillShape(C.cheek),
            // Happy smile
            pathShape(
              [
                [48.5, 33.4],
                [52.6, 35.8],
                [56.8, 33.2],
              ],
              false,
              [
                [0, 0],
                [-1.5, 0],
                [0, 0],
              ],
              [
                [0, 0],
                [1.5, 0],
                [0, 0],
              ]
            ),
            strokeShape(C.eye, 2.1),
            baseGroupTransform(),
          ],
        },
      ],
    },

    // Layer 14: Right Dumbbell (visible 158..194, parented to RightForearm 13)
    {
      ddd: 0,
      ind: 14,
      parent: 13,
      ty: 4,
      nm: 'RightDumbbell',
      sr: 1,
      ks: {
        o: staticProp(100),
        r: staticProp(0),
        p: staticProp([59, 64.5, 0]),
        a: staticProp([59, 64.5, 0]),
        s: staticProp([100, 100, 100]),
      },
      ip: 158,
      op: 194,
      st: 0,
      shapes: buildDumbbellShapes(59, 64.5),
    },

    // Layer 13: Right Forearm (parented to RightUpperArm 12)
    {
      ddd: 0,
      ind: 13,
      parent: 12,
      ty: 4,
      nm: 'RightForearm',
      sr: 1,
      ks: {
        o: staticProp(100),
        r: animScalar(TRACK.rArmL),
        p: staticProp([59, 56, 0]),
        a: staticProp([59, 56, 0]),
        s: staticProp([100, 100, 100]),
      },
      ip: 0,
      op: FITNESS_MASCOT_TOTAL_FRAMES,
      st: 0,
      shapes: buildArmLowerShapes(59, 56),
    },

    // Layer 12: Right Upper Arm (parented to Torso 8)
    {
      ddd: 0,
      ind: 12,
      parent: 8,
      ty: 4,
      nm: 'RightUpperArm',
      sr: 1,
      ks: {
        o: staticProp(100),
        r: animScalar(TRACK.rArmU),
        p: staticProp([59, 48, 0]),
        a: staticProp([59, 48, 0]),
        s: staticProp([100, 100, 100]),
      },
      ip: 0,
      op: FITNESS_MASCOT_TOTAL_FRAMES,
      st: 0,
      shapes: [
        {
          ty: 'gr',
          nm: 'UpperArm',
          it: [
            pathShape([
              [59, 48],
              [59, 56],
            ]),
            strokeShape(C.turquoise, 6.2),
            baseGroupTransform(),
          ],
        },
      ],
    },

    // Layer 8: Torso (parented to BodyRoot 3)
    {
      ddd: 0,
      ind: 8,
      parent: 3,
      ty: 4,
      nm: 'Torso',
      sr: 1,
      ks: {
        o: staticProp(100),
        r: animScalar(TRACK.torsoR),
        p: staticProp([50, 66, 0]),
        a: staticProp([50, 66, 0]),
        s: staticProp([100, 100, 100]),
      },
      ip: 0,
      op: FITNESS_MASCOT_TOTAL_FRAMES,
      st: 0,
      shapes: [
        {
          ty: 'gr',
          nm: 'TorsoGroup',
          it: [
            // Sporty turquoise jersey
            rectShape(50, 54, 21, 21, 7),
            fillShape(C.turquoise),
            // White chest stripe
            rectShape(50.5, 53, 18, 4.2, 2),
            fillShape(C.white),
            // Subtle orange medical/vitality dot badge on chest
            ellipseShape(54, 53, 3.8, 3.8),
            fillShape(C.orange),
            // Athletic dark-teal shorts
            rectShape(50, 64.5, 20.5, 8.5, 3.6),
            fillShape(C.tealDeep),
            baseGroupTransform(),
          ],
        },
      ],
    },

    // Layer 7: Right Lower Leg (parented to RightUpperLeg 6)
    {
      ddd: 0,
      ind: 7,
      parent: 6,
      ty: 4,
      nm: 'RightLowerLeg',
      sr: 1,
      ks: {
        o: staticProp(100),
        r: animScalar(TRACK.rLegL),
        p: staticProp([54, 76, 0]),
        a: staticProp([54, 76, 0]),
        s: staticProp([100, 100, 100]),
      },
      ip: 0,
      op: FITNESS_MASCOT_TOTAL_FRAMES,
      st: 0,
      shapes: buildLegLowerShapes(54, 76, 2),
    },

    // Layer 6: Right Upper Leg (parented to BodyRoot 3)
    {
      ddd: 0,
      ind: 6,
      parent: 3,
      ty: 4,
      nm: 'RightUpperLeg',
      sr: 1,
      ks: {
        o: staticProp(100),
        r: animScalar(TRACK.rLegU),
        p: staticProp([54, 66, 0]),
        a: staticProp([54, 66, 0]),
        s: staticProp([100, 100, 100]),
      },
      ip: 0,
      op: FITNESS_MASCOT_TOTAL_FRAMES,
      st: 0,
      shapes: [
        {
          ty: 'gr',
          nm: 'UpperLeg',
          it: [
            pathShape([
              [54, 66],
              [54, 76],
            ]),
            strokeShape(C.tealDeep, 7.2),
            baseGroupTransform(),
          ],
        },
      ],
    },

    // Layer 5: Left Lower Leg (parented to LeftUpperLeg 4)
    {
      ddd: 0,
      ind: 5,
      parent: 4,
      ty: 4,
      nm: 'LeftLowerLeg',
      sr: 1,
      ks: {
        o: staticProp(100),
        r: animScalar(TRACK.lLegL),
        p: staticProp([46, 76, 0]),
        a: staticProp([46, 76, 0]),
        s: staticProp([100, 100, 100]),
      },
      ip: 0,
      op: FITNESS_MASCOT_TOTAL_FRAMES,
      st: 0,
      shapes: buildLegLowerShapes(46, 76, 1.5),
    },

    // Layer 4: Left Upper Leg (parented to BodyRoot 3)
    {
      ddd: 0,
      ind: 4,
      parent: 3,
      ty: 4,
      nm: 'LeftUpperLeg',
      sr: 1,
      ks: {
        o: staticProp(100),
        r: animScalar(TRACK.lLegU),
        p: staticProp([46, 66, 0]),
        a: staticProp([46, 66, 0]),
        s: staticProp([100, 100, 100]),
      },
      ip: 0,
      op: FITNESS_MASCOT_TOTAL_FRAMES,
      st: 0,
      shapes: [
        {
          ty: 'gr',
          nm: 'UpperLeg',
          it: [
            pathShape([
              [46, 66],
              [46, 76],
            ]),
            strokeShape(C.tealDeep, 7.2),
            baseGroupTransform(),
          ],
        },
      ],
    },

    // Layer 11: Left Dumbbell (visible 158..194, parented to LeftForearm 10)
    {
      ddd: 0,
      ind: 11,
      parent: 10,
      ty: 4,
      nm: 'LeftDumbbell',
      sr: 1,
      ks: {
        o: staticProp(100),
        r: staticProp(0),
        p: staticProp([41, 64.5, 0]),
        a: staticProp([41, 64.5, 0]),
        s: staticProp([100, 100, 100]),
      },
      ip: 158,
      op: 194,
      st: 0,
      shapes: buildDumbbellShapes(41, 64.5),
    },

    // Layer 10: Left Forearm (parented to LeftUpperArm 9)
    {
      ddd: 0,
      ind: 10,
      parent: 9,
      ty: 4,
      nm: 'LeftForearm',
      sr: 1,
      ks: {
        o: staticProp(100),
        r: animScalar(TRACK.lArmL),
        p: staticProp([41, 56, 0]),
        a: staticProp([41, 56, 0]),
        s: staticProp([100, 100, 100]),
      },
      ip: 0,
      op: FITNESS_MASCOT_TOTAL_FRAMES,
      st: 0,
      shapes: buildArmLowerShapes(41, 56),
    },

    // Layer 9: Left Upper Arm (parented to Torso 8)
    {
      ddd: 0,
      ind: 9,
      parent: 8,
      ty: 4,
      nm: 'LeftUpperArm',
      sr: 1,
      ks: {
        o: staticProp(100),
        r: animScalar(TRACK.lArmU),
        p: staticProp([41, 48, 0]),
        a: staticProp([41, 48, 0]),
        s: staticProp([100, 100, 100]),
      },
      ip: 0,
      op: FITNESS_MASCOT_TOTAL_FRAMES,
      st: 0,
      shapes: [
        {
          ty: 'gr',
          nm: 'UpperArm',
          it: [
            pathShape([
              [41, 48],
              [41, 56],
            ]),
            strokeShape(C.tealMid, 6.2),
            baseGroupTransform(),
          ],
        },
      ],
    },

    // Layer 3: BodyRoot (carries bounce, jumps & subtle forward walk lean)
    {
      ddd: 0,
      ind: 3,
      ty: 4,
      nm: 'BodyRoot',
      sr: 1,
      ks: {
        o: staticProp(100),
        r: animScalar(TRACK.bodyR),
        p: animVec(TRACK.bodyP),
        a: staticProp([50, 66, 0]),
        s: staticProp([100, 100, 100]),
      },
      ip: 0,
      op: FITNESS_MASCOT_TOTAL_FRAMES,
      st: 0,
      shapes: [],
    },

    // Layer 2: Animated Skipping Rope (visible frames 92..130, loops smoothly over head & under feet)
    {
      ddd: 0,
      ind: 2,
      parent: 3,
      ty: 4,
      nm: 'SkippingRope',
      sr: 1,
      ks: {
        o: staticProp(100),
        r: staticProp(0),
        p: staticProp([50, 50, 0]),
        a: staticProp([50, 50, 0]),
        s: animVec(TRACK.ropeS, 100),
      },
      ip: 92,
      op: 130,
      st: 0,
      shapes: [
        {
          ty: 'gr',
          nm: 'RopeLoop',
          it: [
            pathShape(
              [
                [26, 50],
                [50, 91],
                [74, 50],
              ],
              false,
              [
                [0, 0],
                [-14, 0],
                [0, 22],
              ],
              [
                [0, 22],
                [14, 0],
                [0, 0],
              ]
            ),
            strokeShape(C.aquaBright, 2.4),
            // Tiny orange handle grips
            ellipseShape(26, 50, 4.2, 4.2),
            fillShape(C.orange),
            ellipseShape(74, 50, 4.2, 4.2),
            fillShape(C.orange),
            baseGroupTransform(),
          ],
        },
      ],
    },

    // Layer 1: Soft Ground Shadow (scales smaller when character jumps)
    {
      ddd: 0,
      ind: 1,
      ty: 4,
      nm: 'GroundShadow',
      sr: 1,
      ks: {
        o: staticProp(100),
        r: staticProp(0),
        p: staticProp([50, 92, 0]),
        a: staticProp([50, 92, 0]),
        s: animVec(TRACK.shadowS, 100),
      },
      ip: 0,
      op: FITNESS_MASCOT_TOTAL_FRAMES,
      st: 0,
      shapes: [
        {
          ty: 'gr',
          nm: 'ShadowEllipse',
          it: [ellipseShape(50, 92, 30, 5.2), fillShape(C.shadow), baseGroupTransform()],
        },
      ],
    },
  ],
};

// Piecewise horizontal progress curve synced directly with the 2-step walks vs stationary exercises
const HORIZONTAL_KEYFRAMES: Array<[number, number]> = [
  [0, 0.0],
  [28, 0.16],   // Walk 2 steps
  [64, 0.16],   // Jumping Jacks (stationary)
  [92, 0.34],   // Walk 2 steps
  [130, 0.34],  // Skipping Rope (stationary)
  [158, 0.52],  // Walk 2 steps
  [194, 0.52],  // Dumbbell Lifting (stationary)
  [222, 0.70],  // Walk 2 steps
  [256, 0.70],  // Side Stretching (stationary)
  [284, 0.88],  // Walk 2 steps
  [314, 0.88],  // Yoga Tree Pose (stationary)
  [340, 1.0],   // Exit walk 2 steps
];

export function getFitnessMascotProgress(frame: number): number {
  const f = ((frame % FITNESS_MASCOT_TOTAL_FRAMES) + FITNESS_MASCOT_TOTAL_FRAMES) % FITNESS_MASCOT_TOTAL_FRAMES;
  for (let i = 0; i < HORIZONTAL_KEYFRAMES.length - 1; i++) {
    const [f0, u0] = HORIZONTAL_KEYFRAMES[i];
    const [f1, u1] = HORIZONTAL_KEYFRAMES[i + 1];
    if (f >= f0 && f <= f1) {
      if (u0 === u1 || f1 === f0) return u0;
      const t = (f - f0) / (f1 - f0);
      return u0 + (u1 - u0) * t;
    }
  }
  return 0;
}
