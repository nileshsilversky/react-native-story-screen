// storyCacheManager.ts
// Handles preloading and caching for story images and videos

import FastImage from 'react-native-fast-image';
import RNFS from 'react-native-fs';
import { Platform } from 'react-native';
import { storiesPayload } from '../modal/response.type';


const VIDEO_CACHE_DIR = `${RNFS.CachesDirectoryPath}/story_videos`;

// ─── Ensure video cache directory exists ───────────────────────────────────
export async function ensureCacheDir(): Promise<void> {
  const exists = await RNFS.exists(VIDEO_CACHE_DIR);
  if (!exists) await RNFS.mkdir(VIDEO_CACHE_DIR);
}

// ─── Get a stable local cache path for a video URL ─────────────────────────
function getVideoCachePath(url: string): string {
  const filename = url.split('/').pop() ?? `video_${Date.now()}`;
  return `${VIDEO_CACHE_DIR}/${filename}`;
}

// ─── Check if a video is already cached locally ────────────────────────────
export async function isVideoCached(url: string): Promise<boolean> {
  const path = getVideoCachePath(url);
  return RNFS.exists(path);
}

// ─── Get local URI for video (cached or remote fallback) ───────────────────
export async function getVideoURI(url: string): Promise<string> {
  const path = getVideoCachePath(url);
  const cached = await RNFS.exists(path);
  if (cached) {
    return Platform.OS === 'android' ? `file://${path}` : path;
  }
  return url; // fallback to remote while downloading
}

export async function isOnCache(url: string): Promise<boolean> {
  const path = getVideoCachePath(url);
  const cached = await RNFS.exists(path);
  if (cached) {
    return true;
  }
  return false; // fallback to remote while downloading
}

// ─── Download and cache a single video ─────────────────────────────────────
export async function cacheVideo(
  url: string,
  onProgress?: (progress: number) => void,
): Promise<string> {
  await ensureCacheDir();
  const path = getVideoCachePath(url);
  const already = await RNFS.exists(path);
  if (already) return path;

  return new Promise<string>((resolve, reject) => {
    const download = RNFS.downloadFile({
      fromUrl: url,
      toFile: path,
      progressDivider: 10,
      progress: (res: RNFS.DownloadProgressCallbackResult) => {
        if (onProgress && res.contentLength > 0) {
          onProgress(res.bytesWritten / res.contentLength);
        }
      },
    });

    download.promise
      .then((result: RNFS.DownloadResult) => {
        if (result.statusCode === 200) resolve(path);
        else
          reject(new Error(`Download failed with status ${result.statusCode}`));
      })
      .catch(reject);
  });
}

// ─── Preload images using FastImage's built-in disk cache ──────────────────
export function preloadImages(urls: string[]): void {
  const sources = urls.map(uri => ({ uri }));
  FastImage.preload(sources);
}

// ─── Preload all media in a single story group ─────────────────────────────
// Images are preloaded immediately; videos are downloaded in the background.
export async function preloadStoryGroup(story: storiesPayload): Promise<void> {
  const imageUrls = story.story_medias
    .filter(m => m.type === 'image')
    .map(m => m.media);

  const videoUrls = story.story_medias
    .filter(m => m.type === 'video')
    .map(m => m.media);

  if (imageUrls.length > 0) {
    preloadImages(imageUrls);
  }

  // Fire-and-forget video downloads — remote URL is the fallback
  for (const url of videoUrls) {
    cacheVideo(url).catch(() => {});
  }
}

// ─── Preload N stories ahead of the currently active index ─────────────────
export function preloadAhead(
  stories: storiesPayload[],
  currentIndex: number,
  lookahead: number = 2,
): void {
  const nextStories = stories.slice(
    currentIndex + 1,
    currentIndex + 1 + lookahead,
  );
  nextStories.forEach(story => preloadStoryGroup(story));
}

// ─── Clear the entire video cache and FastImage cache ──────────────────────
export async function clearVideoCache(): Promise<void> {
  const exists = await RNFS.exists(VIDEO_CACHE_DIR);
  if (exists) {
    await RNFS.unlink(VIDEO_CACHE_DIR);
    await RNFS.mkdir(VIDEO_CACHE_DIR);
  }
  FastImage.clearDiskCache();
  FastImage.clearMemoryCache();
}

export async function clearAllMediaCache(): Promise<void> {
  // 1. Wipe the video cache directory and recreate it empty
  clearVideoCache();
  // 2. Wipe FastImage's disk cache (all preloaded/fetched images)
  await FastImage.clearDiskCache();

  // 3. Wipe FastImage's in-memory cache (decoded bitmaps held in RAM)
  await FastImage.clearMemoryCache();
}

export interface VideoURIResult {
  uri: string;
  isCached: boolean;
}
