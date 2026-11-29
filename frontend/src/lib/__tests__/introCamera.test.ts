import { test } from "node:test";
import assert from "node:assert/strict";
import { SCENES, cameraKeyframes, focusRange, journeyPath, sceneTime } from "../../components/intro/camera";

const at = (input: number[], values: number[], t: number) => {
  // Linear interpolation, same as Motion's useTransform.
  for (let i = 1; i < input.length; i++) {
    if (t <= input[i]) {
      const k = (t - input[i - 1]) / (input[i] - input[i - 1]);
      return values[i - 1] + k * (values[i] - values[i - 1]);
    }
  }
  return values[values.length - 1];
};

test("keyframe inputs run from 0 to 1 and strictly increase", () => {
  const { input, x, y, s } = cameraKeyframes();
  assert.equal(input[0], 0);
  assert.equal(input[input.length - 1], 1);
  for (let i = 1; i < input.length; i++) assert.ok(input[i] > input[i - 1], `input ${i} not increasing`);
  assert.equal(x.length, input.length);
  assert.equal(y.length, input.length);
  assert.equal(s.length, input.length);
});

test("the camera centres each scene, full size, when scrolled to it", () => {
  const { input, x, y, s } = cameraKeyframes();
  SCENES.forEach((sc, i) => {
    const t = sceneTime(i);
    assert.equal(at(input, x, t), -sc.cx, `${sc.id} x`);
    assert.equal(at(input, y, t), -sc.cy, `${sc.id} y`);
    assert.equal(at(input, s, t), sc.scale, `${sc.id} scale`);
  });
});

test("it zooms out while flying between scenes", () => {
  const { input, s } = cameraKeyframes();
  const mid = (sceneTime(1) + sceneTime(2)) / 2;
  assert.ok(at(input, s, mid) < 0.6);
});

test("the tour visits every direction (zig-zag)", () => {
  const dirs = new Set<string>();
  for (let i = 1; i < SCENES.length - 1; i++) {
    const dx = Math.sign(SCENES[i].cx - SCENES[i - 1].cx);
    const dy = Math.sign(SCENES[i].cy - SCENES[i - 1].cy);
    dirs.add(`${dx},${dy}`);
  }
  for (const d of ["1,1", "1,-1", "-1,1", "-1,0", "-1,-1"]) assert.ok(dirs.has(d), `missing direction ${d}`);
});

test("focus ranges increase and the journey path starts at the hero", () => {
  const r = focusRange(3);
  for (let i = 1; i < r.input.length; i++) assert.ok(r.input[i] > r.input[i - 1]);
  assert.ok(journeyPath().startsWith(`M${SCENES[0].cx} ${SCENES[0].cy}`));
});

test("journey pieces sit in the gaps and draw during each flight", async () => {
  const { journeySegments, SCENE_HALF } = await import("../../components/intro/camera");
  const segs = journeySegments();
  assert.equal(segs.length, SCENES.length - 2, "one piece per gap between content scenes");
  for (const s of segs) {
    assert.ok(s.start < s.end);
    assert.ok(s.w <= 2 * (100 - 2 * SCENE_HALF.x) && s.h <= 2 * (100 - 2 * SCENE_HALF.y), "pieces stay small");
  }
});
