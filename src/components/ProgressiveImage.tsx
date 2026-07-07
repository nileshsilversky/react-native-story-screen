import React, { useMemo, useState } from 'react';
import {
  Image,
  ImageResizeMode,
  ImageStyle,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import FastImage, { FastImageProps, ResizeMode } from 'react-native-fast-image';

type Props = {
  containerStyle?: ViewStyle | undefined;
  imageContainerStyle?: ViewStyle;
  imageStyle?: FastImageProps['style'];
  thumbImageUri: string;
  originalImageUri?: string | null;
  placeholderImage?: string | null;
  placeholderStyle?: ImageStyle;
  imageResizeMode?: ResizeMode;
  placeholderResizeMode?: ImageResizeMode;
};

const ProgressiveImage = (props: Props) => {
  const {
    containerStyle,
    imageStyle,
    thumbImageUri,
    placeholderImage = require('../assets/icons/ic_placeholder.png'),
    placeholderStyle,
    imageResizeMode = 'cover',
    placeholderResizeMode = 'contain',
  } = props;
  const [thumbLoaded, setThumbLoaded] = useState(false);
  const [originalLoaded] = useState(false);

  // Handlers for image loading
  const handleThumbLoad = () => setThumbLoaded(true);
  const handleThumbError = () => setThumbLoaded(false);

  const renderPlaceholderImage = useMemo(() => {
    return (
      <Image
        source={placeholderImage}
        resizeMode={placeholderResizeMode}
        style={[styles.placeholderImage, placeholderStyle]}
      />
    );
  }, [placeholderImage, placeholderStyle, placeholderResizeMode]);

  return (
    <View style={[styles.container, containerStyle]}>
      {!thumbLoaded && renderPlaceholderImage}
      {!originalLoaded && (
        <FastImage
          style={[styles.uriImage, imageStyle, !thumbLoaded && styles.opacity0]}
          resizeMode={imageResizeMode}
          source={{ uri: thumbImageUri }}
          onLoad={handleThumbLoad}
          onError={handleThumbError}
        />
      )}
    </View>
  );
};

export default ProgressiveImage;

const styles = StyleSheet.create({
  opacity0: {
    opacity: 0,
  },
  image: {
    height: '70%',
    width: '70%',
  },
  placeholderImage: {
    height: '100%',
    width: '100%',
  },
  uriImage: {
    height: '100%',
    width: '100%',
    position: 'absolute',
  },
  container: {
    height: '100%',
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
});
