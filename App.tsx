/**
 * Sample React Native App
 * https://github.com/facebook/react-native
 *
 * @format
 */

import {
  FlatList,
  Modal,
  StatusBar,
  StyleSheet,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { storiesPayload } from './src/modal/response.type';
import StoriesSection from './src/components/StoriesSection';
import { useState } from 'react';
import StoryViewer from './src/Stories/StoryViewer';
import { dummyStories } from './src/modal/storiesData';

function App() {
  const isDarkMode = useColorScheme() === 'dark';
  const [visible, setVisible] = useState(false);
  const [initialStoryIndex, setinitialStoryIndex] = useState(0);
  const [initialMediaIndex, setinitialMediaIndex] = useState(0);
  const [stories] = useState<storiesPayload[]>(dummyStories);
  return (
    <SafeAreaProvider>
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
      <View style={styles.container}>
        <FlatList
          data={stories}
          keyExtractor={(subItem, i) =>
            subItem.id ? subItem.id.toString() : i.toString()
          }
          renderItem={({
            item: subItem,
            index,
          }: {
            item: storiesPayload;
            index: number;
          }) => (
            <StoriesSection
              onPress={() => {
                const mediaIndex = stories[index].story_medias.findIndex(
                  media => !media.is_read,
                );
                setinitialStoryIndex(index);
                setinitialMediaIndex(mediaIndex === -1 ? 0 : mediaIndex);
                setVisible(true);
              }}
              storiesDetail={subItem}
              size={70}
            />
          )}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            paddingLeft: 20,
            paddingRight: 20,
            gap: 0,
          }}
        />
        <Modal visible={visible} animationType="fade" statusBarTranslucent>
          <StoryViewer
            stories={stories}
            initialStoryIndex={initialStoryIndex}
            initialMediaIndex={initialMediaIndex}
            onClose={() => {
              setVisible(false);
            }}
          />
        </Modal>
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    marginTop:70,
  },
});

export default App;
