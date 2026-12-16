import factoriaMapImg from '../assets/images/map_factoria_tactical_1796677996915.jpg';
import selvaMapImg from '../assets/images/map_selva_tactical_1796677997655.jpg';
import vecindarioMapImg from '../assets/images/map_vecindario_tactical_1796677997587.jpg';
import { MapId } from './types';

const decodedImageCache = new Map<MapId, HTMLImageElement>();
const inflightLoads = new Map<MapId, Promise<HTMLImageElement | null>>();

export function getTacticalMapUrl(mapId: MapId): string {
  if (mapId === 'factoria') return factoriaMapImg;
  if (mapId === 'selva') return selvaMapImg;
  return vecindarioMapImg;
}

export function getPreloadedTacticalMapImage(mapId: MapId): HTMLImageElement | null {
  return decodedImageCache.get(mapId) ?? null;
}

/**
 * Loads and decodes the high-res tactical JPG image for `mapId` ahead of gameplay
 * so the GPU/browser never stalls decoding ~900 KB JPGs on frame 1 or when opening the map.
 */
export function preloadTacticalMapImage(mapId: MapId, timeoutMs = 4500): Promise<HTMLImageElement | null> {
  const existing = decodedImageCache.get(mapId);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  const inflight = inflightLoads.get(mapId);
  if (inflight) return inflight;

  const url = getTacticalMapUrl(mapId);
  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    let settled = false;
    const finish = (img: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      inflightLoads.delete(mapId);
      if (img) decodedImageCache.set(mapId, img);
      resolve(img);
    };

    const timer = window.setTimeout(() => finish(null), timeoutMs);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img
          .decode()
          .then(() => finish(img))
          .catch(() => finish(img));
      } else {
        finish(img);
      }
    };
    img.onerror = () => finish(null);
    img.src = url;
  });

  inflightLoads.set(mapId, promise);
  return promise;
}
