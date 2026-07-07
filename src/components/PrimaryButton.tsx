import { memo } from 'react';
import {
  Dimensions,
  StyleSheet,
  Text,
  TextInputProps,
  TouchableOpacity,
  ViewProps,
  ViewStyle,
} from 'react-native';
import FastImage, { FastImageProps, Source } from 'react-native-fast-image';

type StyleView = ViewStyle | ViewStyle[];

type ButtonProps = {
  onPress?: () => void;
  text?: string;
  activeOpacity?: number;
  style?: StyleView;
  disabled?: boolean;
  textStyle?: TextInputProps['style'];
  icon?: Source;
  iconStyle?: FastImageProps['style'];
  containerstyle?: ViewProps['style'];
};

const PrimaryButton: React.FC<ButtonProps> = ({
  onPress,
  text,
  style,
  textStyle,
  icon,
  iconStyle,
  activeOpacity,
}) => {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={activeOpacity}
      style={[styles.button, style]}
    >
      {icon && <FastImage source={icon} style={[styles.icon, iconStyle]} />}

      <Text style={[styles.text, textStyle]}>{text}</Text>
    </TouchableOpacity>
  );
};

export default memo(PrimaryButton);

const styles = StyleSheet.create({
  button: {
    height: (56 / 812) * Dimensions.get('window').height,
    maxHeight: 56,
    paddingHorizontal: 20,
    backgroundColor: 'black',
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },

  text: {
    color: 'white',
    fontSize: 18,
    lineHeight: 20,
  },
  icon: {
    height: 28,
    width: 28,
    marginRight: 8,
  },
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  },
});
