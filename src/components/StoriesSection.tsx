import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import React, { memo, useRef } from 'react';
import ProgressiveImage from './ProgressiveImage';
import Svg, { Path, Circle } from 'react-native-svg'; // ← Path instead of G
import { storiesPayload } from '../modal/response.type';

type Props = {
  storiesDetail?: storiesPayload;
  onPress?: () => void;
  size: number;
  BackgroundViewStyle?: ViewStyle;
};

// ─── Helpers (outside component to avoid re-creation) ────────────────────────

/** Convert polar degrees → cartesian XY */
const polarToCartesian = (
  cx: number,
  cy: number,
  r: number,
  angleDeg: number,
) => {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
};

/** SVG arc path for one segment */
const describeArc = (
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
): string => {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
};

// ─── Segmented Ring ───────────────────────────────────────────────────────────

const SegmentedRing: React.FC<{
  size: number;
  storyCount: number;
  viewedCount: number;
  activeColor: string;
  inactiveColor: string;
  gapDegrees: number;
  storiesDetail?: storiesPayload;
}> = ({
  size,
  storyCount,
  viewedCount,
  activeColor,
  inactiveColor,
  gapDegrees,
  storiesDetail,
}) => {
  const strokeWidth = size * 0.045;
  const radius = (size - strokeWidth) / 2;
  const center = size / 2;

  // ── Single story: plain full circle ──────────────────────────────────────
  if (storyCount <= 1) {
    return (
      <Svg width={size} height={size}>
        <Circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={viewedCount >= 1 ? inactiveColor : activeColor}
          strokeWidth={strokeWidth}
        />
      </Svg>
    );
  }

  // ── Multiple stories: Path-based arcs (gap = angular offset, not dasharray) ─
  const totalArcDegrees = 360 - storyCount * gapDegrees;
  const arcDegrees = totalArcDegrees / storyCount;

  const segments = Array.from({ length: storyCount }, (_, i) => {
    // centre each gap symmetrically → start half a gap after the previous end
    const startAngle = i * (arcDegrees + gapDegrees) + gapDegrees / 2;
    const endAngle = startAngle + arcDegrees;
    return {
      d: describeArc(center, center, radius, startAngle, endAngle),
      viewed: storiesDetail?.story_medias[i].is_read,
    };
  });

  return (
    <Svg width={size} height={size}>
      {segments.map((seg, i) => (
        <Path
          key={i}
          d={seg.d}
          stroke={seg.viewed ? inactiveColor : activeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          fill="none"
        />
      ))}
    </Svg>
  );
};

// ─── StoriesSection ───────────────────────────────────────────────────────────

const StoriesSection = ({ onPress, storiesDetail, size }: Props) => {
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const imageSize = size * 0.78;
  const imageOffset = (size - imageSize) / 2;

  const handlePressOut = () => {
    Animated.spring(scaleAnim, {
      toValue: 1,
      friction: 3,
      useNativeDriver: true,
    }).start();
    onPress?.();
  };

  return (
    <View style={styles.avatarWrapper}>
      <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
        {/* SVG Ring */}
        <View style={{ width: size, height: size }}>
          <SegmentedRing
            size={size}
            storyCount={storiesDetail?.story_medias?.length ?? 5}
            viewedCount={1}
            activeColor="#09BE51"
            inactiveColor="#CCCCCC"
            gapDegrees={15}
            storiesDetail={storiesDetail}
          />

          {/* Profile Image */}
          <Pressable
            onPress={handlePressOut}
            style={[
              styles.imageContainer,
              {
                width: imageSize,
                height: imageSize,
                borderRadius: imageSize / 2,
                top: imageOffset,
                left: imageOffset,
              },
            ]}
          >
            <ProgressiveImage
              thumbImageUri={storiesDetail?.cover_image ?? ''}
              containerStyle={{
                borderRadius: imageSize / 2,
                width: '100%',
                height: '100%',
              }}
            />
          </Pressable>
        </View>

        <Text style={styles.username} numberOfLines={1}>
          {storiesDetail?.title ?? ''}
        </Text>
      </Animated.View>
    </View>
  );
};

export default memo(StoriesSection);

const styles = StyleSheet.create({
  avatarWrapper: {
    alignItems: 'center',
    marginHorizontal: 8,
  },
  imageContainer: {
    position: 'absolute',
    overflow: 'hidden',
    backgroundColor: 'white',
  },
  username: {
    marginTop: 6,
    fontSize: 10,
    color: 'black',
    textAlign: 'center',
    maxWidth: 72,
  },
  storiesContainerStyle: {
    width: '100%',
    height: '100%',
  },
});
