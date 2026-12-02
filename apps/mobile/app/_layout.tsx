import React, { Component, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { Stack, useRouter, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';

import { ThemeProvider, useTheme } from '../src/theme/ThemeProvider';
import { useSettingsStore } from '../src/store/settings';
import { useRemindersStore } from '../src/store/reminders';
import { initNotifications, syncAutoDigestNotification } from '../src/services/notifications';
import { useAppFonts } from '../src/hooks/use-fonts';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

class RootErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error captured so the app renders a recovery screen instead of crashing.
  }

  render() {
    if (this.state.error) {
      return (
        <View style={errStyles.wrap}>
          <Text style={errStyles.title}>Something went wrong</Text>
          <Text style={errStyles.msg}>{this.state.error.message || 'Unexpected app error'}</Text>
          <Pressable
            onPress={() => this.setState({ error: null })}
            style={errStyles.btn}
          >
            <Text style={errStyles.btnText}>Reload App</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function RootLayout() {
  const themePreference = useSettingsStore((s) => s.theme);
  const fontsReady = useAppFonts();

  useEffect(() => {
    initNotifications();
    useRemindersStore.getState().pruneExpired();
    void syncAutoDigestNotification();
  }, []);

  useEffect(() => {
    if (fontsReady) {
      void SplashScreen.hideAsync().catch(() => undefined);
    }
  }, [fontsReady]);

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <ThemeProvider preference={themePreference}>
          <RootErrorBoundary>
            <AppStack />
          </RootErrorBoundary>
        </ThemeProvider>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
}

function AppStack() {
  const theme = useTheme();
  const router = useRouter();

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const url = response.notification.request.content.data?.url;
      if (typeof url === 'string' && url.length > 0) {
        router.push(url as Href);
      }
    });
    return () => sub.remove();
  }, [router]);

  return (
    <>
      <StatusBar style={theme.dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: 'transparent' },
          animation: 'slide_from_right',
        }}
      >
        <Stack.Screen name="index" options={{ animation: 'fade' }} />
        <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="search" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="settings/index" options={{ presentation: 'card' }} />
        <Stack.Screen name="settings/language" options={{ presentation: 'card' }} />
        <Stack.Screen name="settings/about" options={{ presentation: 'card' }} />
        <Stack.Screen name="settings/terms" options={{ presentation: 'card' }} />
        <Stack.Screen name="settings/privacy" options={{ presentation: 'card' }} />
      </Stack>
    </>
  );
}

const errStyles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: '#0A1611',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  msg: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 13,
    textAlign: 'center',
  },
  btn: {
    marginTop: 6,
    backgroundColor: '#3FC98F',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  btnText: {
    color: '#06120D',
    fontWeight: '700',
    fontSize: 14,
  },
});
