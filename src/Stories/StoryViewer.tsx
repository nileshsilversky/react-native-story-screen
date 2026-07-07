// StoryViewer.tsx

import React, { FC, useState, useRef, useCallback, useEffect } from 'react';
import {
  View,
  FlatList,
  StyleSheet,
  Dimensions,
  TouchableWithoutFeedback,
  GestureResponderEvent,
  ViewToken,
  StatusBar,
  Text,
  TouchableOpacity,
  Animated,
  Image,
} from 'react-native';
import StoryMediaItem from './StoryMediaItem';
import { preloadAhead, preloadStoryGroup } from './storyCacheManager';
import { storiesDetail, storiesPayload } from '../modal/response.type';
import ProgressiveImage from '../components/ProgressiveImage';
import PrimaryButton from '../components/PrimaryButton';
import { timeAgoDisplay } from '../modal/moment.extensions';


const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const LONG_PRESS_DELAY = 150;
const GROUP_TRANSITION_MIN_SCALE = 0.92;
const GROUP_TRANSITION_MIN_OPACITY = 0.6;
const IMAGE_DURATION = 5000;

// ─── Helpers ──────────────────────────────────────────────────────────────────

export const getInitialStoryPosition = (
  stories: storiesPayload[],
): { groupIndex: number; mediaIndex: number } => {
  const groupIndex = stories.findIndex(
    group => !group.is_read || group.story_medias.some(media => !media.is_read),
  );

  if (groupIndex === -1) {
    return { groupIndex: 0, mediaIndex: 0 };
  }

  const mediaIndex = stories[groupIndex].story_medias.findIndex(
    media => !media.is_read,
  );

  return { groupIndex, mediaIndex: mediaIndex === -1 ? 0 : mediaIndex };
};

// ─── Interfaces ───────────────────────────────────────────────────────────────

interface StoryViewerProps {
  stories: storiesPayload[];
  initialStoryIndex?: number;
  initialMediaIndex?: number;
  onClose?: () => void;
}

interface ProgressBarProps {
  resetKey: number;
  totalSegments: number;
  activeIndex: number;
  videoProgress: number;
  imageDuration: number;
  isPaused: boolean;
}

interface StoryGroupScreenProps {
  story: storiesPayload;
  index: number;
  isActive: boolean;
  scrollX: Animated.Value;
  initialMediaIndex?: number;
  onAllMediaEnd: () => void;
  onFirstMediaStart: () => void;
  onPress: (data: storiesDetail) => void;
}

// ─── Progress bars ────────────────────────────────────────────────────────────

const ProgressBars: FC<ProgressBarProps> = ({
  resetKey,
  totalSegments,
  activeIndex,
  videoProgress,
  imageDuration,
  isPaused,
}) => {
  const progress = useRef(new Animated.Value(0)).current;
  const animationRef = useRef<Animated.CompositeAnimation | null>(null);
  // Tracks how far the animation had progressed (0–1) when it was paused,
  // so we can resume from that point rather than restarting from 0.
  const pausedProgressRef = useRef(0);
  // Tracks the last resetKey/activeIndex we handled so we can detect a
  // genuine slide-change vs a pause/resume within the same slide.
  const lastResetKeyRef = useRef(resetKey);
  const lastActiveIndexRef = useRef(activeIndex);

  // ── Single unified effect — handles reset + play + pause/resume ──────────
  // Using one effect eliminates the race condition where the reset effect
  // zeroed pausedProgressRef AFTER the play effect had already read it,
  // causing the first frame of every new slide to show no animation.
  useEffect(() => {
    const isNewSlide =
      resetKey !== lastResetKeyRef.current ||
      activeIndex !== lastActiveIndexRef.current;

    lastResetKeyRef.current = resetKey;
    lastActiveIndexRef.current = activeIndex;

    // Always stop any running animation first.
    animationRef.current?.stop();

    if (isNewSlide) {
      // Hard reset for a new slide — start from 0, discard any saved pause.
      progress.setValue(0);
      pausedProgressRef.current = 0;
    }

    // Video slides: driven externally via videoProgress prop, nothing to do.
    if (videoProgress > 0) return;

    if (isPaused) {
      // Snapshot current position so we can resume from here later.
      // @ts-ignore – _value is internal but reliable on both platforms.
      pausedProgressRef.current = progress._value ?? pausedProgressRef.current;
      return;
    }

    // Play (or resume) from saved position.
    const startFrom = isNewSlide ? 0 : pausedProgressRef.current;
    const remaining = (1 - startFrom) * imageDuration;
    if (remaining <= 0) return;

    progress.setValue(startFrom);

    animationRef.current = Animated.timing(progress, {
      toValue: 1,
      duration: remaining,
      useNativeDriver: false,
    });
    animationRef.current.start(({ finished }) => {
      if (finished) pausedProgressRef.current = 0;
    });

    return () => animationRef.current?.stop();
  }, [activeIndex, resetKey, isPaused, videoProgress, imageDuration, progress]);

  return (
    <View style={progressStyles.container}>
      {Array.from({ length: totalSegments }).map((_, i) => {
        const isCompleted = i < activeIndex;
        const isActiveSegment = i === activeIndex;

        let width: any = '0%';
        if (isCompleted) {
          width = '100%';
        } else if (isActiveSegment) {
          width =
            videoProgress > 0
              ? `${videoProgress * 100}%`
              : progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['0%', '100%'],
                });
        }

        return (
          <View
            key={`${resetKey}-${activeIndex}-${i}`}
            style={progressStyles.track}
          >
            <Animated.View style={[progressStyles.fill, { width }]} />
          </View>
        );
      })}
    </View>
  );
};

// ─── Single story group screen ────────────────────────────────────────────────

const StoryGroupScreen: FC<StoryGroupScreenProps> = ({
  story,
  index,
  isActive,
  scrollX,
  initialMediaIndex = 0,
  onAllMediaEnd,
  onFirstMediaStart,
  onPress,
}) => {
  const [mediaIndex, setMediaIndex] = useState(initialMediaIndex);
  const [isPaused, setIsPaused] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [isMediaReady, setIsMediaReady] = useState(false);
  const [activationCount, setActivationCount] = useState(0);

  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevIsActiveRef = useRef(false);
  const loadedIndicesRef = useRef<Set<number>>(new Set());

  const inputRange = [
    (index - 1) * SCREEN_WIDTH,
    index * SCREEN_WIDTH,
    (index + 1) * SCREEN_WIDTH,
  ];

  const scale = scrollX.interpolate({
    inputRange,
    outputRange: [GROUP_TRANSITION_MIN_SCALE, 1, GROUP_TRANSITION_MIN_SCALE],
    extrapolate: 'clamp',
  });

  const opacity = scrollX.interpolate({
    inputRange,
    outputRange: [
      GROUP_TRANSITION_MIN_OPACITY,
      1,
      GROUP_TRANSITION_MIN_OPACITY,
    ],
    extrapolate: 'clamp',
  });

  // ── Activation ────────────────────────────────────────────────────────────
  useEffect(() => {
    const wasActive = prevIsActiveRef.current;
    prevIsActiveRef.current = isActive;

    if (isActive && !wasActive) {
      setMediaIndex(initialMediaIndex);
      setVideoProgress(0);
      setIsPaused(false);
      setActivationCount(c => c + 1);
      setIsMediaReady(loadedIndicesRef.current.has(initialMediaIndex));
    }
  }, [isActive]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Slide change ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!isActive) return;
    setIsMediaReady(loadedIndicesRef.current.has(mediaIndex));
  }, [mediaIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentMedia: storiesDetail = story.story_medias[mediaIndex];
  const isVideo = currentMedia?.type === 'video';

  const goNext = useCallback(() => {
    setVideoProgress(0);
    if (mediaIndex < story.story_medias.length - 1) {
      setMediaIndex(prev => prev + 1);
    } else {
      onAllMediaEnd();
    }
  }, [mediaIndex, story.story_medias.length, onAllMediaEnd]);

  const goPrev = useCallback(() => {
    setVideoProgress(0);
    if (mediaIndex === 0) {
      onFirstMediaStart();
    } else {
      setMediaIndex(prev => Math.max(0, prev - 1));
    }
  }, [mediaIndex, onFirstMediaStart]);

  const handleTouchStart = useCallback(() => {
    longPressTimer.current = setTimeout(
      () => setIsPaused(true),
      LONG_PRESS_DELAY,
    );
  }, []);

  const handleTouchEnd = useCallback(() => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    setIsPaused(false);
  }, []);

  const handleTap = useCallback(
    (e: GestureResponderEvent) => {
      if (isPaused) return;
      e.nativeEvent.locationX < SCREEN_WIDTH * 0.35 ? goPrev() : goNext();
    },
    [isPaused, goPrev, goNext],
  );

  const handleVideoProgress = useCallback(
    (currentTime: number, duration: number) => {
      if (duration > 0) setVideoProgress(currentTime / duration);
    },
    [],
  );

  useEffect(() => {
    if (!isActive || !isMediaReady) return;
    // Call read stories api
  }, [activationCount, currentMedia.id, isActive, isMediaReady]);

  if (!currentMedia) return null;

  return (
    <Animated.View
      style={[styles.storyContainer, { opacity, transform: [{ scale }] }]}
    >
      <View style={styles.storyContainerInner}>
        <View key={currentMedia.id} style={StyleSheet.absoluteFill}>
          <StoryMediaItem
            media={currentMedia}
            isActive={isActive}
            isPaused={isPaused || !isMediaReady}
            onVideoProgress={handleVideoProgress}
            onMediaReady={() => {
              loadedIndicesRef.current.add(mediaIndex);
              setIsMediaReady(true);
            }}
            onMediaEnd={goNext}
            imageDuration={IMAGE_DURATION}
          />
        </View>

        {/* UI overlay: progress bars + header */}
        <View
          style={[styles.uiOverlay, { opacity: isActive ? 1 : 0 }]}
          pointerEvents="none"
        >
          <ProgressBars
            resetKey={activationCount}
            totalSegments={story.story_medias.length}
            activeIndex={mediaIndex}
            videoProgress={isVideo ? videoProgress : 0}
            imageDuration={IMAGE_DURATION}
            isPaused={isPaused || !isMediaReady}
          />
          <View style={styles.viewHeader}>
            <ProgressiveImage
              thumbImageUri={story.cover_image}
              containerStyle={styles.image}
            />
            <View style={styles.viewTitle}>
              <Text style={styles.storyTitle} numberOfLines={1}>
                {story.title}
              </Text>
              <Text style={styles.storyTime} numberOfLines={1}>
                {timeAgoDisplay(story.created_at)}
              </Text>
            </View>
          </View>
        </View>

        {/* CTA button */}
        {currentMedia.button_text && (
          <View style={styles.ctaContainer} pointerEvents="box-none">
            <PrimaryButton
              text={currentMedia.button_text}
              containerstyle={{ width: '100%' }}
              onPress={() => onPress?.(currentMedia)}
            />
          </View>
        )}

        {/* Full-screen tap zone */}
        <TouchableWithoutFeedback
          onPress={handleTap}
          onPressIn={handleTouchStart}
          onPressOut={handleTouchEnd}
          delayLongPress={LONG_PRESS_DELAY}
        >
          <View style={StyleSheet.absoluteFill} />
        </TouchableWithoutFeedback>
      </View>
    </Animated.View>
  );
};

// ─── Main StoryViewer ─────────────────────────────────────────────────────────

const StoryViewer: FC<StoryViewerProps> = ({
  stories,
  initialStoryIndex = 0,
  initialMediaIndex = 0,
  onClose,
}) => {
  const flatListRef = useRef<FlatList>(null);
  const [activeStoryIndex, setActiveStoryIndex] = useState(initialStoryIndex);

  const scrollX = useRef(
    new Animated.Value(initialStoryIndex * SCREEN_WIDTH),
  ).current;

  const handleScroll = useRef(
    Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
      useNativeDriver: true,
    }),
  ).current;

  useEffect(() => {
    preloadStoryGroup(stories[initialStoryIndex]);
    preloadAhead(stories, initialStoryIndex, 2);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleViewableChange = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      if (viewableItems.length > 0) {
        const newIndex = viewableItems[0].index ?? 0;
        setActiveStoryIndex(newIndex);
        preloadAhead(stories, newIndex, 2);
      }
    },
    [stories],
  );

  const viewabilityConfig = useRef({
    viewAreaCoveragePercentThreshold: 80,
  }).current;

  const goToNextStory = useCallback(
    (currentIndex: number) => {
      if (currentIndex < stories.length - 1) {
        flatListRef.current?.scrollToIndex({
          index: currentIndex + 1,
          animated: true,
        });
      } else {
        onClose?.();
      }
    },
    [stories.length, onClose],
  );

  const goToPrevStory = useCallback(
    (currentIndex: number) => {
      if (currentIndex > 0) {
        flatListRef.current?.scrollToIndex({
          index: currentIndex - 1,
          animated: true,
        });
      } else {
        onClose?.();
      }
    },
    [onClose],
  );

  const renderStory = useCallback(
    ({ item, index }: { item: storiesPayload; index: number }) => (
      <StoryGroupScreen
        key={String(item.id)}
        story={item}
        index={index}
        isActive={index === activeStoryIndex}
        scrollX={scrollX}
        initialMediaIndex={index === initialStoryIndex ? initialMediaIndex : 0}
        onAllMediaEnd={() => goToNextStory(index)}
        onFirstMediaStart={() => goToPrevStory(index)}
        onPress={(detail: storiesDetail) => {
          onClose?.();
          console.log(detail)
         //Handle Stories redirection
        }}
      />
    ),
    [
      activeStoryIndex,
      initialStoryIndex,
      initialMediaIndex,
      goToNextStory,
      goToPrevStory,
      onClose,
      scrollX,
    ],
  );

  return (
    <View style={styles.root}>
      <StatusBar hidden />
      <Animated.FlatList
        ref={flatListRef}
        data={stories}
        renderItem={renderStory}
        keyExtractor={item => String(item.id)}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={initialStoryIndex}
        getItemLayout={(_, index) => ({
          length: SCREEN_WIDTH,
          offset: SCREEN_WIDTH * index,
          index,
        })}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        onViewableItemsChanged={handleViewableChange}
        viewabilityConfig={viewabilityConfig}
        removeClippedSubviews
        maxToRenderPerBatch={3}
        windowSize={5}
        initialNumToRender={2}
      />
      <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
        <Image
          source={require('../assets/icons/ic_close.png')}
          style={styles.closeIcon}
          tintColor={'white'}
        />
      </TouchableOpacity>
    </View>
  );
};

export default StoryViewer;

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  storyContainer: { width: SCREEN_WIDTH, height: SCREEN_HEIGHT },
  storyContainerInner: { flex: 1, backgroundColor: '#000' },
  viewHeader: {
    flex: 1,
    alignItems: 'center',
    flexDirection: 'row',
    marginTop: 5,
    gap: 5,
  },
  viewTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  image: {
    height: 40,
    width: 40,
    borderRadius: 20,
    backgroundColor: 'white',
  },
  uiOverlay: {
    position: 'absolute',
    top: 20,
    left: 0,
    right: 0,
    paddingTop: 48,
    paddingHorizontal: 12,
    zIndex: 20,
  },
  storyTitle: { color: 'white', fontSize: 14 },
  storyTime: { color:  'white', fontSize: 12 },
  ctaContainer: {
    position: 'absolute',
    bottom: 60,
    left: 24,
    right: 24,
    alignItems: 'center',
    zIndex: 30,
  },
  ctaButton: {
    backgroundColor: '#fff',
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 24,
  },
  ctaText: { color: '#000', fontWeight: '700', fontSize: 15 },
  closeBtn: {
    position: 'absolute',
    top: 80,
    right: 10,
    zIndex: 50,
    borderRadius: 20,
    width: 25,
    height: 25,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  closeIcon: { height: '100%', width: '100%' },
});

const progressStyles = StyleSheet.create({
  container: { flexDirection: 'row', gap: 4 },
  track: {
    flex: 1,
    height: 2.5,
    backgroundColor: 'rgba(255,255,255,0.4)',
    borderRadius: 2,
    overflow: 'hidden',
  },
  fill: { height: '100%', backgroundColor: '#fff', borderRadius: 2 },
});