// StoryMediaItem.tsx

import React, { useEffect, useRef, useState, useCallback, FC } from 'react';
import {
  View,
  StyleSheet,
  ActivityIndicator,
  Dimensions,
  Platform,
} from 'react-native';
import FastImage from 'react-native-fast-image';
import Video, { OnLoadData, OnProgressData } from 'react-native-video';
import { getVideoURI, cacheVideo } from './storyCacheManager';
import { storiesDetail } from '../modal/response.type';
;

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

interface StoryMediaItemProps {
  media: storiesDetail;
  isActive: boolean;
  isPaused: boolean;
  onVideoProgress?: (currentTime: number, duration: number) => void;
  onMediaEnd?: () => void;
  imageDuration?: number;
  onMediaReady?: () => void;
}

const StoryMediaItem: FC<StoryMediaItemProps> = ({
  media,
  isActive,
  isPaused,
  onVideoProgress,
  onMediaEnd,
  imageDuration = 5000,
  onMediaReady,
}) => {
  const videoRef = useRef<InstanceType<Video>>(null);
  const imageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [videoURI, setVideoURI] = useState<string>(media.media);
  const [videoDuration, setVideoDuration] = useState<number>(0);

  // ── Loader state driven by a ref so parent re-renders (isActive/isPaused
  //    changing many times per swipe) never accidentally hide it mid-load ────
  const hasLoadedOnceRef = useRef(false);
  const [isLoading, setIsLoading] = useState(!hasLoadedOnceRef.current);

  const showLoader = useCallback(() => {
    if (!hasLoadedOnceRef.current) setIsLoading(true);
  }, []);

  const hideLoader = useCallback(() => {
    setIsLoading(false);
  }, []);

  // ── Video: resolve URI ─────────────────────────────────────────────────────
  useEffect(() => {
    if (media.type !== 'video') return;
    let cancelled = false;

    (async () => {
      const uri = await getVideoURI(media.media);
      if (!cancelled) setVideoURI(uri);

      cacheVideo(media.media)
        .then(path => {
          if (cancelled) return;
          const localUri =
            Platform.OS === 'android' ? `file://${path}` : path;
          setVideoURI(localUri);
        })
        .catch(() => {});
    })();

    return () => {
      cancelled = true;
    };
  }, [media.media, media.type]);

  // ── Video: seek to 0 on re-activation ─────────────────────────────────────
  const wasActiveRef = useRef(false);
  useEffect(() => {
    if (media.type !== 'video') return;
    if (isActive && !wasActiveRef.current && videoDuration > 0) {
      videoRef.current?.seek(0);
      onVideoProgress?.(0, videoDuration);
    }
    wasActiveRef.current = isActive;
  }, [isActive, media.type, onVideoProgress, videoDuration]);

  // ── Image: auto-advance timer ──────────────────────────────────────────────
  useEffect(() => {
    if (media.type !== 'image') return;

    if (!isActive || isPaused) {
      if (imageTimerRef.current) {
        clearTimeout(imageTimerRef.current);
        imageTimerRef.current = null;
      }
      return;
    }

    imageTimerRef.current = setTimeout(() => onMediaEnd?.(), imageDuration);
    return () => {
      if (imageTimerRef.current) {
        clearTimeout(imageTimerRef.current);
        imageTimerRef.current = null;
      }
    };
  }, [isActive, isPaused, media.type, imageDuration, onMediaEnd]);

  // ── Video handlers ─────────────────────────────────────────────────────────
  const handleVideoLoad = useCallback(
    (data: OnLoadData) => {
      hasLoadedOnceRef.current = true;
      hideLoader();
      setVideoDuration(data.duration);
    },
    [hideLoader],
  );

  const handleVideoProgress = useCallback(
    (data: OnProgressData) => {
      onVideoProgress?.(data.currentTime, videoDuration);
    },
    [videoDuration, onVideoProgress],
  );

  const handleVideoEnd = useCallback(() => onMediaEnd?.(), [onMediaEnd]);

  // ── Render: Video ──────────────────────────────────────────────────────────
  if (media.type === 'video') {
    return (
      <View style={styles.container}>
        {isLoading && (
          <View style={styles.loaderOverlay}>
            <ActivityIndicator size="large" color="#fff" />
          </View>
        )}
        <Video
          ref={videoRef}
          source={{ uri: videoURI }}
          style={styles.media}
          resizeMode="cover"
          paused={!isActive || isPaused}
          repeat={false}
          controls={false}
          fullscreen={false}
          onLoad={handleVideoLoad}
          onProgress={handleVideoProgress}
          onEnd={handleVideoEnd}
          onReadyForDisplay={() => {
            hasLoadedOnceRef.current = true;
            hideLoader();
            onMediaReady?.();
          }}
          onError={() => hideLoader()}
          progressUpdateInterval={250}
          ignoreSilentSwitch="ignore"
          playInBackground={false}
          playWhenInactive={false}
        />
      </View>
    );
  }

  // ── Render: Image ──────────────────────────────────────────────────────────
  return (
    <View style={styles.container}>
      {isLoading && (
        <View style={styles.loaderOverlay}>
          <ActivityIndicator size="large" color="#fff" />
        </View>
      )}
      <FastImage
        style={styles.media}
        source={{
          uri: media.media,
          priority: isActive
            ? FastImage.priority.high
            : FastImage.priority.low,
          cache: FastImage.cacheControl.immutable,
        }}
        resizeMode={FastImage.resizeMode.cover}
        onLoadStart={showLoader}
        onLoad={() => {
          hasLoadedOnceRef.current = true;
          hideLoader();
          onMediaReady?.();
        }}
        onError={() => hideLoader()}
      />
    </View>
  );
};

export default StoryMediaItem;

const styles = StyleSheet.create({
  container: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
    backgroundColor: '#000',
  },
  media: { width: '100%', height: '100%' },
  loaderOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
});