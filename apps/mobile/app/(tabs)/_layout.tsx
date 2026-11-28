import React from 'react';
import { Tabs } from 'expo-router';

import { TabBar } from '../../src/components/navigation/TabBar';

export default function TabsLayout() {
  return (
    <Tabs
      // bottom-tabs invokes this as a function; wrapping in a lambda so TabBar
      // mounts as its own element (with its own fiber + valid hooks).
      tabBar={() => <TabBar />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: 'transparent' },
        popToTopOnBlur: true,
      }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="saved" />
      <Tabs.Screen name="journey" />
      <Tabs.Screen name="alerts" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
