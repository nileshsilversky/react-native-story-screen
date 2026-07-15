# Stories Feature (React Native)

An Instagram/Snapchat-style **Stories** module for React Native: a horizontally-scrollable avatar rail with segmented progress rings, and a full-screen story viewer that supports images, videos, auto-advance, tap-to-navigate, long-press-to-pause, preloading, and local video caching.

---

## Table of Contents

- [Overview](#overview)
- [Folder Structure](#folder-structure)
- [Data Model](#data-model)
- [Components](#components)
  - [StoriesSection](#storiessection)
  - [StoryViewer](#storyviewer)
  - [StoryGroupScreen (internal)](#storygroupscreen-internal)
  - [ProgressBars (internal)](#progressbars-internal)
  - [StoryMediaItem](#storymediaitem)
  - [ProgressiveImage](#progressiveimage)
  - [PrimaryButton](#primarybutton)
- [Caching Strategy (storyCacheManager)](#caching-strategy-storycachemanager)
- [Utilities](#utilities)
- [Usage Example](#usage-example)
- [Dependencies](#dependencies)
- [Known Gaps / TODOs](#known-gaps--todos)

---

## Overview

The module is split into two layers:

1. **Rail layer** — `StoriesSection` renders a single circular avatar with a segmented ring (one arc segment per story item, colored by read/unread state). A list of these is typically rendered horizontally above a feed.
2. **Viewer layer** — `StoryViewer` opens full-screen, paginating horizontally between *story groups* (e.g. one per user/brand). Inside each group, media items (images or videos) auto-advance like a slideshow, with per-segment progress bars, tap zones for prev/next, and long-press to pause.

Media is preloaded ahead of time and videos are cached to disk so playback is instant on repeat views.

## Folder Structure

Based on the relative imports used across files, the expected project layout is:

```
src/
├── assets/
│   └── icons/
│       ├── ic_close.png
│       └── ic_placeholder.png
├── components/
│   ├── PrimaryButton.tsx
│   ├── ProgressiveImage.tsx
│   ├── StoriesSection.tsx
│   ├── StoryMediaItem.tsx
│   ├── StoryViewer.tsx
│   └── storyCacheManager.ts
└── modal/
    ├── response.type.ts
    ├── moment.extensions.ts
    └── storiesData.ts        (mock/dummy data for dev)
```

> Note: some files import from `../modal/...` and others from `../components/...` — keep these two directories consistent with the imports when integrating into a real project.

## Data Model

Defined in `response.type.ts`:

```ts
export interface storiesPayload {
  id: number;
  title: string;
  cover_image: string;
  created_at: string;
  is_read: boolean;
  sequence: number;
  story_medias: storiesDetail[];
  lastPlayedSnapIndex?: number;
  isCompletelyVisible?: boolean;
  isCancelledAbruptly?: boolean;
}

export interface storiesDetail {
  id: number;
  media: string;          // image or video URL
  type: string;            // 'image' | 'video'
  button_text: string;     // CTA label shown on the slide
  redirect_screen: string; // target screen for the CTA
  redirect_id: string;     // id/param passed to the target screen
  is_read: boolean;
  created_at: string;
  url: string;
}
```

`storiesData.ts` provides `dummyStories`, a ready-made array of 6 story groups (mixing images and videos) for local development and Storybook-style testing.

## Components

### StoriesSection

**File:** `StoriesSection.tsx`

Renders one circular avatar in the stories rail:

- Draws a **segmented ring** (`SegmentedRing`) using `react-native-svg` — one arc per `story_medias` item, with a small gap between segments. Falls back to a plain full circle when there's only one story.
- Segment color reflects `story_medias[i].is_read` (`activeColor` for unread, `inactiveColor` for read).
- Shows the group's `cover_image` via `ProgressiveImage` in the center, and the `title` below.
- A small spring animation runs on press release.

```tsx
<StoriesSection
  storiesDetail={story}
  size={72}
  onPress={() => openViewerFor(story)}
/>
```

**Props**

| Prop | Type | Description |
|---|---|---|
| `storiesDetail` | `storiesPayload` | The story group to render |
| `size` | `number` | Diameter of the avatar/ring in px |
| `onPress` | `() => void` | Fired on tap |
| `BackgroundViewStyle` | `ViewStyle` | (declared, currently unused) |

### StoryViewer

**File:** `StoryViewer.tsx`

The full-screen viewer. Wraps a horizontal, paging `Animated.FlatList` of `StoryGroupScreen`s — one per story group — plus a close button.

**Props**

| Prop | Type | Description |
|---|---|---|
| `stories` | `storiesPayload[]` | All story groups to page through |
| `initialStoryIndex` | `number` | Group to open on (default `0`) |
| `initialMediaIndex` | `number` | Media slide to open on within that group (default `0`) |
| `onClose` | `() => void` | Called when the viewer should close (close button, swiping past the first/last group, or CTA tap) |

**Helper:** `getInitialStoryPosition(stories)` scans the array and returns the `{ groupIndex, mediaIndex }` of the first unread story/media, so callers can jump straight to "continue where you left off."

**Navigation model**

- Swiping horizontally moves between **story groups** (native `FlatList` paging).
- Tapping the **left ~35%** of the screen calls `goPrev()` (previous media, or previous group if already on the first media).
- Tapping the **right ~65%** calls `goNext()` (next media, or next group / close if already on the last media of the last group).
- **Long-pressing** (150ms) pauses auto-advance and video playback; releasing resumes.
- `preloadStoryGroup` + `preloadAhead` (2 groups ahead) run on mount and whenever the active group changes, via `onViewableItemsChanged`.
- A CTA button (`button_text` on the current media) is rendered via `PrimaryButton` and closes the viewer on tap (redirection handling is left as a TODO — see below).

### StoryGroupScreen (internal)

Renders a single group's slideshow: current media (image/video via `StoryMediaItem`), the progress bar row, header (avatar + title + relative time via `timeAgoDisplay`), CTA button, and a transparent full-screen tap layer.

- Applies a subtle scale/opacity transform driven by the FlatList's `scrollX`, so adjacent groups shrink slightly during swipe transitions.
- Tracks which media indices have already loaded once (`loadedIndicesRef`) so revisiting a slide doesn't re-show the loader.
- Re-initializes `mediaIndex`/`videoProgress`/pause state whenever the group becomes active (`activationCount` also forces the progress bars to hard-reset).

### ProgressBars (internal)

Renders one thin bar per media item in the active group.

- Bars to the left of `activeIndex` are fully filled; bars to the right are empty.
- The active bar fills via an `Animated.timing` over `imageDuration` for images, or is driven directly by the video's playback progress (`videoProgress` prop, 0–1) for videos.
- Correctly pauses/resumes from the exact point it was interrupted (tracked in `pausedProgressRef`) rather than restarting.

### StoryMediaItem

**File:** `StoryMediaItem.tsx`

Renders a single media slide — image or video — and reports lifecycle events back to the parent.

**Props**

| Prop | Type | Description |
|---|---|---|
| `media` | `storiesDetail` | The media item to render |
| `isActive` | `boolean` | Whether this slide is currently showing |
| `isPaused` | `boolean` | Whether playback/auto-advance is paused |
| `onVideoProgress` | `(currentTime, duration) => void` | Video playback progress |
| `onMediaEnd` | `() => void` | Fired when an image's timer elapses or a video finishes |
| `imageDuration` | `number` | ms an image stays on screen (default `5000`) |
| `onMediaReady` | `() => void` | Fired on first successful load (image `onLoad` / video `onReadyForDisplay`) |

Behavior:

- **Video**: resolves a local cached URI via `getVideoURI`/`cacheVideo` (falls back to the remote URL while downloading), seeks to `0` on re-activation, and is `paused` whenever inactive or explicitly paused.
- **Image**: uses `FastImage` with `priority` set to `high` when active / `low` otherwise, and an immutable disk cache policy. An internal `setTimeout` drives auto-advance (`onMediaEnd`) after `imageDuration`.
- A loading spinner overlay shows until the first successful load (guarded by `hasLoadedOnceRef` so later re-renders don't flicker it back in).

### ProgressiveImage

**File:** `ProgressiveImage.tsx`

A lightweight "placeholder → image" loader built on `FastImage`.

- Shows a local placeholder image until the remote `thumbImageUri` finishes loading, then cross-fades it in (via opacity toggling).
- `originalImageUri` / true progressive (thumb → full-res) loading is declared in the props but not currently wired up — only `thumbImageUri` is rendered.

### PrimaryButton

**File:** `PrimaryButton.tsx`

A simple styled button (black pill, white text, optional leading icon via `FastImage`), used for the story CTA. Wrapped in `React.memo`.

## Caching Strategy (storyCacheManager)

**File:** `storyCacheManager.ts`

| Function | Purpose |
|---|---|
| `ensureCacheDir()` | Creates `<CachesDirectory>/story_videos` if missing |
| `getVideoURI(url)` | Returns the local `file://` path if cached, else the remote URL |
| `isVideoCached(url)` / `isOnCache(url)` | Boolean existence checks (near-duplicate helpers) |
| `cacheVideo(url, onProgress?)` | Downloads a video to disk (no-op if already cached), reports progress via `RNFS.downloadFile` |
| `preloadImages(urls)` | Uses `FastImage.preload` for a batch of image URLs |
| `preloadStoryGroup(story)` | Preloads all images and fire-and-forget downloads all videos in one group |
| `preloadAhead(stories, currentIndex, lookahead=2)` | Preloads the next N groups ahead of the active one |
| `clearVideoCache()` | Wipes and recreates the video cache dir, clears FastImage disk/memory cache |
| `clearAllMediaCache()` | Same as above, plus explicit FastImage disk/memory cache clears |

Videos are keyed by their filename (`url.split('/').pop()`), so two different story videos with the same filename would collide — see [Known Gaps](#known-gaps--todos).

## Utilities

**File:** `moment.extensions.ts` — `timeAgoDisplay(date)` formats an ISO/Date value into a short relative string (`"just now"`, `"5 min ago"`, `"3 hrs ago"`, `"2 days ago"`, `"1 week ago"`) using `moment`.

## Usage Example

```tsx
import React, { useState } from 'react';
import { FlatList } from 'react-native';
import StoriesSection from './components/StoriesSection';
import StoryViewer, { getInitialStoryPosition } from './components/StoryViewer';
import { dummyStories } from './modal/storiesData';

const StoriesRail = () => {
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  return (
    <>
      <FlatList
        horizontal
        data={dummyStories}
        keyExtractor={item => String(item.id)}
        showsHorizontalScrollIndicator={false}
        renderItem={({ item, index }) => (
          <StoriesSection
            storiesDetail={item}
            size={72}
            onPress={() => setViewerIndex(index)}
          />
        )}
      />

      {viewerIndex !== null && (
        <StoryViewer
          stories={dummyStories}
          initialStoryIndex={viewerIndex}
          onClose={() => setViewerIndex(null)}
        />
      )}
    </>
  );
};

export default StoriesRail;
```

To resume at the first unread story instead of always starting at index 0:

```tsx
const { groupIndex, mediaIndex } = getInitialStoryPosition(dummyStories);

<StoryViewer
  stories={dummyStories}
  initialStoryIndex={groupIndex}
  initialMediaIndex={mediaIndex}
  onClose={() => setViewerIndex(null)}
/>;
```

## Dependencies

- `react-native-fast-image` — image loading, priority, and disk/memory caching
- `react-native-fs` — filesystem access for the video cache
- `react-native-video` — video playback
- `react-native-svg` — segmented ring on `StoriesSection`
- `moment` — relative time formatting

Make sure these are installed and linked (autolinked on modern RN) in the host project, and that `ic_close.png` / `ic_placeholder.png` exist at `src/assets/icons/`.

## Known Gaps / TODOs

These are called out directly in the source and worth resolving before shipping:

- **Read/seen tracking**: `StoryViewer`'s `useEffect` that should call the "mark as read" API is a stub (`// Call read stories api`) — story/media `is_read` state is never actually persisted.
- **CTA redirection**: `onPress` in `StoryViewer`'s `renderStory` just closes the viewer and `console.log`s the tapped media — actual navigation to `redirect_screen`/`redirect_id` isn't implemented.
- **Video cache key collisions**: `getVideoCachePath` derives the cache filename from the URL's last path segment only, so two distinct videos sharing a filename (e.g. both named `video.mp4`) would overwrite each other in cache.
- **Duplicate cache-check helpers**: `isVideoCached` and `isOnCache` do the same thing — consolidate to one.
- **`ProgressiveImage`**: `originalLoaded` state and `originalImageUri` prop exist but aren't used — there's no actual thumb-to-full-res upgrade happening yet, only a placeholder-to-thumb transition.
- **Unused props**: `StoriesSection.BackgroundViewStyle` and `ProgressiveImage.imageContainerStyle` are declared but never applied.
