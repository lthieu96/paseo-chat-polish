import type { RpcInput } from "@getpaseo/plugin";
import type { readImage } from "../shared/image";

type Read = (input: RpcInput<typeof readImage>) => Promise<{ dataUrl: string }>;
type Variant = NonNullable<RpcInput<typeof readImage>["variant"]>;
const MAX_BYTES = 24 * 1024 * 1024;
const MAX_ENTRIES = 24;
const MAX_REQUESTS = 3;
const cache = new Map<string, { uri: string; bytes: number }>();
const pending = new Map<string, Promise<string>>();
const waiting: Array<() => void> = [];
let bytes = 0;
let active = 0;
let generation = 0;

async function request(read: Read, input: RpcInput<typeof readImage>) {
  if (active < MAX_REQUESTS) active++;
  else await new Promise<void>((resolve) => waiting.push(resolve));
  try {
    return await read(input);
  } finally {
    // Hand the occupied slot directly to the next request so newcomers cannot jump the queue.
    const next = waiting.shift();
    if (next) next();
    else active--;
  }
}

export function clearImageCache() {
  generation++;
  cache.clear();
  bytes = 0;
}

/** Share in-flight reads, bound retained strings by bytes, and load originals only for the viewer. */
export function loadImage(url: string, variant: Variant, read: Read): Promise<string> {
  // blob: too, for the sources of images Paseo draws itself. file: URLs and paths go to the server, which can read them.
  if (/^(https?:|data:|blob:)/.test(url)) return Promise.resolve(url);
  const key = `${variant}:${url}`;
  const cached = cache.get(key);
  if (cached) {
    cache.delete(key);
    cache.set(key, cached);
    return Promise.resolve(cached.uri);
  }
  const existing = pending.get(key);
  if (existing) return existing;
  const epoch = generation;
  const promise = request(read, { path: url, variant }).then(({ dataUrl: uri }) => {
    const size = uri.length * 2; // Conservatively budget UTF-16 strings, regardless of engine compression.
    if (epoch === generation && size <= MAX_BYTES) {
      cache.set(key, { uri, bytes: size });
      bytes += size;
      while (bytes > MAX_BYTES || cache.size > MAX_ENTRIES) {
        const oldest = cache.keys().next().value!;
        bytes -= cache.get(oldest)!.bytes;
        cache.delete(oldest);
      }
    }
    return uri;
  }).finally(() => pending.delete(key));
  pending.set(key, promise);
  return promise;
}

/** How many pixels a PNG or JPEG data: URL holds, from the file's header, so without decoding it; undefined for anything else. */
export function pixels(url: string): number | undefined {
  const [head, data = ""] = url.split(";base64,", 2) as [string, string?];
  if (!/^data:image\/(png|jpeg)$/.test(head)) return undefined;
  // shortcut: a JPEG whose header is past the first 192 KB (long metadata) counts as unknown; read on in steps if that turns up.
  let bytes: string;
  try {
    bytes = atob(data.slice(0, 1 << 18));
  } catch {
    return undefined;
  }
  const int = (at: number, length: number) => [...bytes.slice(at, at + length)].reduce((n, c) => n * 256 + c.charCodeAt(0), 0);
  if (bytes.startsWith("\x89PNG")) return int(16, 4) * int(20, 4) || undefined;
  // A JPEG is a row of segments, each a marker and its length; the size is in the frame header, SOF0 to SOF15 (C4, C8 and CC are something else).
  for (let at = 2; at + 9 <= bytes.length && int(at, 1) === 0xff; at += 2 + int(at + 2, 2)) {
    const marker = int(at + 1, 1);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return int(at + 5, 2) * int(at + 7, 2) || undefined;
  }
  return undefined;
}
