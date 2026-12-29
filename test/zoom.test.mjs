import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import ts from "typescript";

/**
 * The real client/zoom.tsx against a stub React Native and just enough of React's hooks to hold one mounted component: `cells` keeps
 * its state and refs between renders, and a state change marks it `dirty` so `mount` renders it again.
 */
let cells = [];
let cursor = 0;
let dirty = false;
const react = {
  useState(initial) {
    const cell = cursor++;
    if (!(cell in cells)) cells[cell] = initial;
    return [cells[cell], (next) => ((cells[cell] = next), (dirty = true))];
  },
  useRef: (initial) => (cells[cursor++] ??= { current: initial }),
};
const WINDOW = { width: 400, height: 800 };
const reactNative = { View: "View", StyleSheet: { absoluteFill: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 } }, useWindowDimensions: () => WINDOW };
const require = createRequire(import.meta.url);
const code = ts.transpileModule(readFileSync(new URL("../client/zoom.tsx", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const zoom = { exports: {} };
new Function("exports", "require", "module", code)(zoom.exports, (id) => (id === "react" ? react : id === "react-native" ? reactNative : require(id)), zoom);
const { hold, pinch, ZoomArea, FITTED } = zoom.exports;

// A 1344 × 1008 image in a 400 × 800 viewer with an 80pt top row and a 56pt strip below: fitted at a quarter (336 × 252), and the
// area between the chrome is 400 × 664 with its centre at 200, 412.
const SIZE = { width: 1344, height: 1008 };
const IMAGE = { width: 336, height: 252 };
const AREA = { width: 400, height: 664 };
const CENTRE = [200, 412];

/** ZoomArea mounted under a stand-in for the viewer, which keeps `zoomed` and hands back what a touch reports. */
function mount(given = {}) {
  cells = [];
  const calls = { closed: 0, zoomed: [] };
  const props = {
    zoomed: false,
    size: SIZE,
    fitted: 0.25,
    top: 80,
    bottom: 56,
    children: "image",
    onClose: () => calls.closed++,
    onZoomed: (z) => (calls.zoomed.push(z), (props.zoomed = z), (dirty = true)),
    ...given,
  };
  let root;
  const render = () => {
    do {
      dirty = false;
      cursor = 0;
      root = ZoomArea(props);
    } while (dirty);
  };
  render();
  const touch = (name, ...fingers) => {
    root.props[name]({ nativeEvent: { touches: fingers.map(([pageX, pageY]) => ({ pageX, pageY })) } });
    if (dirty) render();
  };
  return {
    calls,
    props,
    root: () => root,
    touch,
    tap: (finger) => (touch("onResponderGrant", finger), touch("onResponderStart", finger), touch("onResponderRelease")),
    set: (changes) => (Object.assign(props, changes), render()),
    layout: (width, height) => (root.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height } } }), render()),
    /** The image's wrapper: where it is laid out and how it is transformed. */
    style: () => root.props.children.props.style,
    shown: () => {
      const [{ translateX: x }, { translateY: y }, { scale }] = root.props.children.props.style.transform;
      return { x, y, scale };
    },
  };
}

test("hold: fitted to the maximum, no gap where the image is larger than the area, centred where it is smaller", () => {
  // Fitted, the image is inside the area both ways: it doesn't move.
  assert.deepEqual(hold({ zoom: 1, x: 40, y: -40 }, IMAGE, AREA, 4), FITTED);
  assert.deepEqual(hold({ zoom: 0.3, x: 0, y: 0 }, IMAGE, AREA, 4), FITTED);
  assert.deepEqual(hold({ zoom: 9, x: 0, y: 0 }, IMAGE, AREA, 4), { zoom: 4, x: 0, y: 0 });
  // Twice fitted is 672 × 504: 136 to spare each side across, none down (504 is under the area's 664).
  assert.deepEqual(hold({ zoom: 2, x: 500, y: 90 }, IMAGE, AREA, 4), { zoom: 2, x: 136, y: 0 });
  assert.deepEqual(hold({ zoom: 2, x: -500, y: -90 }, IMAGE, AREA, 4), { zoom: 2, x: -136, y: 0 });
  assert.deepEqual(hold({ zoom: 2, x: 100, y: 0 }, IMAGE, AREA, 4), { zoom: 2, x: 100, y: 0 });
  // Four times is 1344 × 1008: 472 across and 172 down. At the limit the image's edge is on the area's edge.
  const held = hold({ zoom: 4, x: 9999, y: 9999 }, IMAGE, AREA, 4);
  assert.deepEqual(held, { zoom: 4, x: 472, y: 172 });
  assert.equal(held.x - (IMAGE.width * 4) / 2, -AREA.width / 2);
  assert.equal(held.y - (IMAGE.height * 4) / 2, -AREA.height / 2);
});

test("pinch: the spot between the fingers stays on the same part of the image", () => {
  // The part of the fitted image under a point, for a view.
  const under = (view, p) => ({ x: (p.x - view.x) / view.zoom, y: (p.y - view.y) / view.zoom });
  const same = (a, b) => assert.ok(Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9, `${JSON.stringify(a)} is not ${JSON.stringify(b)}`);
  const before = { zoom: 3, x: 30, y: 10 };
  const from = { x: -50, y: -112 };
  // Spreading in place.
  let after = pinch(before, from, from, 4 / 3, IMAGE, AREA, 4);
  assert.equal(after.zoom, 4);
  assert.notDeepEqual({ x: after.x, y: after.y }, { x: 30, y: 10 });
  same(under(after, from), under(before, from));
  // Spreading while the fingers travel.
  const to = { x: -20, y: -100 };
  after = pinch(before, from, to, 4 / 3, IMAGE, AREA, 4);
  same(under(after, to), under(before, from));
  // One finger: the image follows it.
  assert.deepEqual(pinch({ zoom: 4, x: 0, y: 0 }, { x: 10, y: 10 }, { x: 70, y: -30 }, 1, IMAGE, AREA, 4), { zoom: 4, x: 60, y: -40 });
});

test("pinch: stops at fitted and at the maximum, and one finger stops at the limits", () => {
  const centre = { x: 0, y: 0 };
  assert.deepEqual(pinch({ zoom: 2, x: 100, y: 0 }, centre, centre, 0.01, IMAGE, AREA, 4), FITTED);
  assert.equal(pinch({ zoom: 2, x: 0, y: 0 }, centre, centre, 100, IMAGE, AREA, 4).zoom, 4);
  // The zoom button's size is the maximum where it is past 4 times fitted.
  assert.equal(pinch({ zoom: 2, x: 0, y: 0 }, centre, centre, 100, IMAGE, AREA, 8).zoom, 8);
  assert.deepEqual(pinch({ zoom: 4, x: 0, y: 0 }, centre, { x: 3000, y: -3000 }, 1, IMAGE, AREA, 4), { zoom: 4, x: 472, y: -172 });
  // Fitted, one finger moves nothing.
  assert.deepEqual(pinch(FITTED, centre, { x: 80, y: 80 }, 1, IMAGE, AREA, 4), FITTED);
});

test("the area takes every touch, lays the image out by its centre, and moves it before scaling it", () => {
  const area = mount();
  const { props } = area.root();
  assert.equal(props.onStartShouldSetResponderCapture(), true);
  assert.equal(props.onResponderTerminationRequest(), false);
  assert.deepEqual(props.style, reactNative.StyleSheet.absoluteFill);
  assert.equal(area.root().props.children.props.children, "image");
  // 1344 × 1008 centred on 200, 412; fitted, a quarter of that.
  assert.equal(area.style().left, -472);
  assert.equal(area.style().top, -92);
  // Its own size, so the scale turns about the image's centre and not the centre of a screen-wide box.
  assert.deepEqual([area.style().width, area.style().height], [1344, 1008]);
  assert.deepEqual(area.style().transform, [{ translateX: 0 }, { translateY: 0 }, { scale: 0.25 }]);
});

test("a tap on the image toggles fitted and zoomed and reports it; a wobble is still a tap", () => {
  const area = mount();
  area.tap(CENTRE);
  assert.deepEqual(area.calls.zoomed, [true]);
  // The zoom button's size: the image as it is laid out.
  assert.deepEqual(area.shown(), { x: 0, y: 0, scale: 1 });
  area.touch("onResponderGrant", [300, 500]);
  area.touch("onResponderMove", [305, 506]);
  area.touch("onResponderMove", [296, 497]);
  area.touch("onResponderRelease");
  assert.deepEqual(area.calls.zoomed, [true, false]);
  assert.deepEqual(area.shown(), { x: 0, y: 0, scale: 0.25 });
  assert.equal(area.calls.closed, 0);
});

test("a tap beside the image, or anywhere while there is no image, closes", () => {
  const area = mount();
  // The fitted image spans 32..368 across and 286..538 down.
  area.tap([20, 412]);
  area.tap([200, 600]);
  assert.equal(area.calls.closed, 2);
  area.tap([40, 290]);
  assert.equal(area.calls.closed, 2);
  assert.deepEqual(area.calls.zoomed, [true]);

  // The loading or failed placeholder: nothing to zoom.
  const empty = mount({ size: { width: 300, height: 200 }, fitted: 1 });
  empty.tap(CENTRE);
  assert.equal(empty.calls.closed, 1);
  assert.deepEqual(empty.calls.zoomed, []);
  assert.deepEqual(empty.shown(), { x: 0, y: 0, scale: 1 });
});

test("two fingers zoom about the spot between them and report zoomed; back at fitted they report fitted", () => {
  const area = mount();
  area.touch("onResponderGrant", [100, 300]);
  // The second finger lands: nothing moves yet.
  area.touch("onResponderStart", [100, 300], [200, 300]);
  area.touch("onResponderMove", [100, 300], [200, 300]);
  assert.deepEqual(area.shown(), { x: 0, y: 0, scale: 0.25 });
  assert.deepEqual(area.calls.zoomed, []);
  // Twice as far apart around 150, 300, which is 50 left of the centre and 112 above it.
  area.touch("onResponderMove", [50, 300], [250, 300]);
  assert.deepEqual(area.shown(), { x: 50, y: 0, scale: 0.5 });
  assert.equal(area.props.zoomed, true);
  // And again: the part of the image under that spot (100 left and 224 above the image's centre at this size) is still under it.
  area.touch("onResponderMove", [-50, 300], [350, 300]);
  assert.deepEqual(area.shown(), { x: 150, y: 112, scale: 1 });
  assert.equal((-50 - area.shown().x) / 4, (-50 - 50) / 2);
  // No further than the maximum.
  area.touch("onResponderMove", [-500, 300], [800, 300]);
  assert.equal(area.shown().scale, 1);
  // Lifting both isn't a tap.
  area.touch("onResponderRelease");
  assert.equal(area.props.zoomed, true);
  assert.equal(area.calls.closed, 0);

  // Pinched all the way back: fitted, centred, and reported.
  area.touch("onResponderGrant", [100, 412], [300, 412]);
  area.touch("onResponderMove", [100, 412], [300, 412]);
  area.touch("onResponderMove", [195, 412], [205, 412]);
  area.touch("onResponderRelease");
  assert.deepEqual(area.shown(), { x: 0, y: 0, scale: 0.25 });
  assert.equal(area.props.zoomed, false);
  assert.equal(area.calls.zoomed.at(-1), false);
});

test("a pinch goes to 4 times fitted, or to the zoom button's size where that is larger", () => {
  // Zoomed is twice fitted here (an image shown whole), so 4 times fitted is twice the laid out size.
  const small = mount({ size: { width: 600, height: 400 }, fitted: 0.5 });
  small.touch("onResponderGrant", [190, 412], [210, 412]);
  small.touch("onResponderMove", [190, 412], [210, 412]);
  small.touch("onResponderMove", [0, 412], [400, 412]);
  assert.equal(small.shown().scale, 2);
  // Zoomed is 8 times fitted here (a large image at actual size).
  const large = mount({ size: { width: 2688, height: 2016 }, fitted: 0.125 });
  large.touch("onResponderGrant", [190, 412], [210, 412]);
  large.touch("onResponderMove", [190, 412], [210, 412]);
  large.touch("onResponderMove", [0, 412], [400, 412]);
  assert.equal(large.shown().scale, 1);
});

test("one finger moves a zoomed image as far as its edges, and nothing at fitted", () => {
  const area = mount();
  // Fitted: a drag moves nothing, and isn't a tap either.
  area.touch("onResponderGrant", CENTRE);
  area.touch("onResponderMove", [260, 470]);
  area.touch("onResponderMove", [320, 530]);
  area.touch("onResponderRelease");
  assert.deepEqual(area.shown(), { x: 0, y: 0, scale: 0.25 });
  assert.equal(area.calls.closed, 0);
  assert.equal(area.props.zoomed, false);

  area.tap(CENTRE);
  area.touch("onResponderGrant", CENTRE);
  // Past the wobble: the image follows from here, without jumping by the distance already covered.
  area.touch("onResponderMove", [230, 412]);
  assert.deepEqual(area.shown(), { x: 0, y: 0, scale: 1 });
  area.touch("onResponderMove", [330, 362]);
  assert.deepEqual(area.shown(), { x: 100, y: -50, scale: 1 });
  // To the limit: 472 across and 172 down at this size, however far the finger goes.
  area.touch("onResponderMove", [2000, -2000]);
  assert.deepEqual(area.shown(), { x: 472, y: -172, scale: 1 });
  area.touch("onResponderRelease");
  assert.deepEqual(area.shown(), { x: 472, y: -172, scale: 1 });
  assert.equal(area.props.zoomed, true);
  assert.equal(area.calls.closed, 0);
});

test("a finger more or fewer mid-gesture doesn't make the image jump, and a second finger that never moves isn't a tap", () => {
  const area = mount({ zoomed: true });
  area.touch("onResponderGrant", [100, 412], [300, 412]);
  area.touch("onResponderMove", [100, 412], [300, 412]);
  area.touch("onResponderMove", [120, 412], [320, 412]);
  assert.deepEqual(area.shown(), { x: 20, y: 0, scale: 1 });
  // One finger lifts: the other is far from the spot between them, and the image stays put until it moves.
  area.touch("onResponderMove", [320, 412]);
  assert.deepEqual(area.shown(), { x: 20, y: 0, scale: 1 });
  area.touch("onResponderMove", [330, 422]);
  assert.deepEqual(area.shown(), { x: 30, y: 10, scale: 1 });
  area.touch("onResponderRelease");

  const still = mount();
  still.touch("onResponderGrant", CENTRE);
  still.touch("onResponderStart", CENTRE, [300, 500]);
  still.touch("onResponderRelease");
  assert.deepEqual(still.calls, { closed: 0, zoomed: [] });
});

test("the zoom button and a step to another image set the size from outside, centred", () => {
  const area = mount();
  // The button: zoomed.
  area.set({ zoomed: true });
  assert.deepEqual(area.shown(), { x: 0, y: 0, scale: 1 });
  area.touch("onResponderGrant", CENTRE);
  area.touch("onResponderMove", [230, 412]);
  area.touch("onResponderMove", [330, 512]);
  area.touch("onResponderRelease");
  assert.deepEqual(area.shown(), { x: 100, y: 100, scale: 1 });
  // The next image (the viewer clears `zoomed`): fitted, not where the last one was left.
  area.set({ zoomed: false });
  assert.deepEqual(area.shown(), { x: 0, y: 0, scale: 0.25 });
  // The button again: centred, not back where the drag left it.
  area.set({ zoomed: true });
  assert.deepEqual(area.shown(), { x: 0, y: 0, scale: 1 });
  assert.deepEqual(area.calls.zoomed.filter((z) => !z), []);
});

test("turning the phone keeps a zoomed image inside the new limits", () => {
  const area = mount({ zoomed: true });
  area.layout(400, 800);
  area.touch("onResponderGrant", CENTRE);
  area.touch("onResponderMove", [230, 412]);
  area.touch("onResponderMove", [2000, 2000]);
  area.touch("onResponderRelease");
  assert.deepEqual(area.shown(), { x: 472, y: 172, scale: 1 });
  // Landscape: 800 × 264 between the chrome, so 272 to spare across and 372 down.
  area.layout(800, 400);
  assert.deepEqual(area.shown(), { x: 272, y: 172, scale: 1 });
  assert.equal(area.style().left, -272);
  assert.equal(area.style().top, 80 + (264 - 1008) / 2);
  // And touches are measured from the new centre, 400, 212: a tap there is on the image.
  area.tap([400, 212]);
  assert.equal(area.props.zoomed, false);
  assert.equal(area.calls.closed, 0);
});
