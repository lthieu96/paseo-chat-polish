// The phone image viewer's zoom: two fingers zoom, one moves, a tap toggles or closes. React Native core only, since a plugin
// can't import a gesture library.
import { useRef, useState, type ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View, type GestureResponderEvent } from "react-native";

export type Size = { width: number; height: number };
type Point = { x: number; y: number };
/** How the image is shown: `zoom` times its fitted size, its centre `x`, `y` from the centre of the area. */
export type Zoom = { zoom: number; x: number; y: number };
export const FITTED: Zoom = { zoom: 1, x: 0, y: 0 };
// A finger wobbles on the glass during a tap: within this many points of where it landed it hasn't moved.
const TAP_SLOP = 10;

/**
 * `view` inside the limits: no smaller than fitted and no larger than `max` times it; where the image is larger than the area no gap
 * opens between their edges, and where it is smaller it stays centred.
 */
export function hold({ zoom, x, y }: Zoom, fitted: Size, area: Size, max: number): Zoom {
  const z = Math.min(max, Math.max(1, zoom));
  const within = (c: number, image: number, room: number) => {
    const spare = (image * z - room) / 2;
    return spare > 0 ? Math.min(spare, Math.max(-spare, c)) : 0;
  };
  return { zoom: z, x: within(x, fitted.width, area.width), y: within(y, fitted.height, area.height) };
}

/**
 * `view` after the fingers went from `from` to `to` (the spot between them, from the centre of the area) and `by` times as far apart:
 * the part of the image under that spot stays under it, as far as the limits allow. One finger is the same with `by` 1.
 */
export function pinch(view: Zoom, from: Point, to: Point, by: number, fitted: Size, area: Size, max: number): Zoom {
  const zoom = Math.min(max, Math.max(1, view.zoom * by));
  const k = zoom / view.zoom;
  return hold({ zoom, x: to.x - (from.x - view.x) * k, y: to.y - (from.y - view.y) * k }, fitted, area, max);
}

/**
 * Fills the viewer and shows `children` (the image, laid out `size` large) between the `top` and `bottom` chrome, zoomed and moved by
 * touch. `fitted` is the scale that fits them; 1 when there is nothing to zoom (no image yet), and then any tap closes.
 */
export function ZoomArea({ zoomed, onZoomed, onClose, size, fitted, top, bottom, children }: { zoomed: boolean; onZoomed(zoomed: boolean): void; onClose(): void; size: Size; fitted: number; top: number; bottom: number; children: ReactNode }) {
  const win = useWindowDimensions();
  // Its own size once laid out: the modal's, which can differ from the window's on Android.
  const [box, setBox] = useState<Size>();
  const [state, setState] = useState({ zoomed: false, view: FITTED });
  const touch = useRef<{ view: Zoom; from: Point; at: Point & { n: number; d: number }; tap: boolean } | undefined>(undefined);
  const { width, height } = box ?? win;
  const area = { width, height: height - top - bottom };
  const image = { width: size.width * fitted, height: size.height * fitted };
  const zoomedIn = { zoom: 1 / fitted, x: 0, y: 0 };
  // A pinch goes to 4 times fitted, or to the zoom button's size where that is larger.
  const max = fitted < 1 ? Math.max(4, zoomedIn.zoom) : 1;
  // `zoomed` changed outside (the zoom button, a step to another image; a touch here reports its own): that size, centred.
  if (state.zoomed !== zoomed) setState({ zoomed, view: zoomed ? zoomedIn : FITTED });
  // Held on every render, so turning the phone or resizing the window can't leave the image outside the limits.
  const view = hold(state.view, image, area, max);
  const show = (next: Zoom) => {
    setState({ zoomed: next.zoom > 1, view: next });
    onZoomed(next.zoom > 1);
  };
  // Where the fingers are from the centre of the area (the spot between the first two), how many, and how far apart.
  const spot = ({ nativeEvent: { touches } }: GestureResponderEvent) => {
    const [a, b = a] = touches;
    return a && b ? { n: touches.length, x: (a.pageX + b.pageX) / 2 - width / 2, y: (a.pageY + b.pageY) / 2 - top - area.height / 2, d: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) } : undefined;
  };
  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={(e) => setBox(e.nativeEvent.layout)}
      // Capture: the image inside is a button for screen readers, and would otherwise take the touches that start on it.
      onStartShouldSetResponderCapture={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        const at = spot(e);
        touch.current = at && { view, from: at, at, tap: at.n === 1 };
      }}
      // A second finger makes it a pinch even if neither finger moves.
      onResponderStart={(e) => {
        if (touch.current && e.nativeEvent.touches.length > 1) touch.current.tap = false;
      }}
      onResponderMove={(e) => {
        const t = touch.current;
        const at = spot(e);
        if (!t || !at) return;
        if (t.tap && at.n === 1 && Math.hypot(at.x - t.from.x, at.y - t.from.y) <= TAP_SLOP) return;
        // The first real movement, and a finger more or fewer than a moment ago, only set where to measure from, so the image doesn't jump.
        if (!t.tap && at.n === t.at.n) show((t.view = pinch(t.view, t.at, at, at.n > 1 && t.at.d ? at.d / t.at.d : 1, image, area, max)));
        t.tap = false;
        t.at = at;
      }}
      onResponderRelease={() => {
        const t = touch.current;
        touch.current = undefined;
        if (!t?.tap) return;
        const onImage = fitted < 1 && Math.abs(t.from.x - view.x) <= (image.width * view.zoom) / 2 && Math.abs(t.from.y - view.y) <= (image.height * view.zoom) / 2;
        if (onImage) show(view.zoom > 1 ? FITTED : zoomedIn);
        else onClose();
      }}
      onResponderTerminate={() => {
        touch.current = undefined;
      }}
    >
      {/* Laid out once at `size` and only transformed after that: changing an image's layout size reloads it on iOS, and scaling a fitted-size one up blurs it.
          Sized itself: left to its content it stops at the screen's width, and the scale would turn about the wrong centre. */}
      <View style={{ position: "absolute", left: (width - size.width) / 2, top: top + (area.height - size.height) / 2, width: size.width, height: size.height, transform: [{ translateX: view.x }, { translateY: view.y }, { scale: fitted * view.zoom }] }}>{children}</View>
    </View>
  );
}
