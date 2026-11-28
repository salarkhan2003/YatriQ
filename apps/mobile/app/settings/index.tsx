import React, { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { Screen } from '../../src/components/ui/Screen';
import { useTheme, type ThemePreference } from '../../src/theme/ThemeProvider';
import {
  LANGUAGES,
  useSettingsStore,
  type DistanceUnit,
  type MapStyleMode,
  type PollCadenceSec,
  type ReminderLeadMin,
} from '../../src/store/settings';
import { useFavoritesStore } from '../../src/store/favorites';
import { useRemindersStore } from '../../src/store/reminders';
import { useOnboardingStore } from '../../src/store/onboarding';
import {
  cancelAllReminders,
  ensureNotificationPermission,
  getNotificationPermissionStatus,
  sendTestNotification,
  syncAutoDigestNotification,
} from '../../src/services/notifications';
import { useHaptics } from '../../src/hooks/use-haptics';
import { getTransitSource, type FeedStatus } from '../../src/services/transit/source';
import { activeBaseUrl, resetActiveBaseUrl } from '../../src/services/http';

const THEME_OPTIONS: { id: ThemePreference; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'system', label: 'Auto', icon: 'contrast-outline' },
  { id: 'dark', label: 'Dark', icon: 'moon-outline' },
  { id: 'light', label: 'Light', icon: 'sunny-outline' },
];

const MAP_OPTIONS: { id: MapStyleMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'standard', label: 'Map', icon: 'map-outline' },
  { id: 'hybrid', label: 'Hybrid', icon: 'layers-outline' },
  { id: 'satellite', label: 'Satellite', icon: 'earth-outline' },
];

const CADENCE_OPTIONS: PollCadenceSec[] = [8, 12, 20, 30];
const LEAD_OPTIONS: ReminderLeadMin[] = [3, 5, 10, 15];

const UNIT_OPTIONS: { id: DistanceUnit; label: string }[] = [
  { id: 'metric', label: 'Metric (km / km/h)' },
  { id: 'imperial', label: 'Imperial (mi / mph)' },
];

export default function SettingsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();

  const themePref = useSettingsStore((s) => s.theme);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const language = useSettingsStore((s) => s.language);
  const hapticsEnabled = useSettingsStore((s) => s.hapticsEnabled);
  const setHapticsEnabled = useSettingsStore((s) => s.setHapticsEnabled);
  const notificationsEnabled = useSettingsStore((s) => s.notificationsEnabled);
  const setNotificationsEnabled = useSettingsStore((s) => s.setNotificationsEnabled);
  const autoDigestEnabled = useSettingsStore((s) => s.autoDigestEnabled);
  const setAutoDigestEnabled = useSettingsStore((s) => s.setAutoDigestEnabled);
  const reminderLeadMin = useSettingsStore((s) => s.reminderLeadMin);
  const setReminderLeadMin = useSettingsStore((s) => s.setReminderLeadMin);
  const pollIntervalSec = useSettingsStore((s) => s.pollIntervalSec);
  const setPollIntervalSec = useSettingsStore((s) => s.setPollIntervalSec);
  const distanceUnit = useSettingsStore((s) => s.distanceUnit);
  const setDistanceUnit = useSettingsStore((s) => s.setDistanceUnit);
  const mapType = useSettingsStore((s) => s.mapType);
  const setMapType = useSettingsStore((s) => s.setMapType);
  const showStopsOnMap = useSettingsStore((s) => s.showStopsOnMap);
  const setShowStopsOnMap = useSettingsStore((s) => s.setShowStopsOnMap);
  const showStaleBuses = useSettingsStore((s) => s.showStaleBuses);
  const setShowStaleBuses = useSettingsStore((s) => s.setShowStaleBuses);
  const homeStop = useSettingsStore((s) => s.homeStop);
  const workStop = useSettingsStore((s) => s.workStop);
  const apiBaseUrlOverride = useSettingsStore((s) => s.apiBaseUrlOverride);
  const setHomeStop = useSettingsStore((s) => s.setHomeStop);
  const setWorkStop = useSettingsStore((s) => s.setWorkStop);
  const setApiBaseUrlOverride = useSettingsStore((s) => s.setApiBaseUrlOverride);
  const resetDefaults = useSettingsStore((s) => s.resetDefaults);

  const clearRecents = useFavoritesStore((s) => s.clearRecents);
  const clearSaved = useFavoritesStore((s) => s.clearSaved);
  const recents = useFavoritesStore((s) => s.recents);
  const saved = useFavoritesStore((s) => s.saved);
  const reminders = useRemindersStore((s) => s.reminders);
  const resetOnboarding = useOnboardingStore((s) => s.reset);

  const [feed, setFeed] = useState<FeedStatus | null>(null);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [pinging, setPinging] = useState(false);
  const [notifPerm, setNotifPerm] = useState<'granted' | 'denied' | 'undetermined'>('undetermined');
  const [testSent, setTestSent] = useState<string | null>(null);
  const [resetModalVisible, setResetModalVisible] = useState(false);
  const [resettingApp, setResettingApp] = useState(false);
  const [serverDraft, setServerDraft] = useState(apiBaseUrlOverride ?? '');

  useEffect(() => {
    setServerDraft(apiBaseUrlOverride ?? '');
  }, [apiBaseUrlOverride]);

  const languageName = LANGUAGES.find((l) => l.code === language)?.name ?? 'English';

  const testConnection = async () => {
    setPinging(true);
    const t0 = Date.now();
    try {
      const res = await getTransitSource().feedStatus();
      setFeed(res);
      setPingMs(res ? Date.now() - t0 : null);
    } finally {
      setPinging(false);
    }
  };

  useEffect(() => {
    void testConnection();
    void getNotificationPermissionStatus().then(setNotifPerm);
  }, []);

  const handleNotificationToggle = async (enabled: boolean) => {
    if (!enabled) {
      setNotificationsEnabled(false);
      await syncAutoDigestNotification();
      return;
    }
    const granted = await ensureNotificationPermission();
    setNotifPerm(granted ? 'granted' : 'denied');
    if (granted) {
      haptics.success();
      await syncAutoDigestNotification(true);
    } else if (notifPerm === 'denied') {
      void Linking.openSettings();
    }
  };

  const handleAutoDigestToggle = async (enabled: boolean) => {
    if (!enabled) {
      haptics.tap();
      setAutoDigestEnabled(false);
      await syncAutoDigestNotification();
      return;
    }
    const granted = await ensureNotificationPermission();
    setNotifPerm(granted ? 'granted' : 'denied');
    if (granted) {
      haptics.success();
      setAutoDigestEnabled(true);
      await syncAutoDigestNotification(true);
    } else if (notifPerm === 'denied') {
      void Linking.openSettings();
    }
  };

  const confirmResetApp = async () => {
    if (resettingApp) return;
    setResettingApp(true);
    haptics.success();
    await cancelAllReminders();
    clearSaved();
    clearRecents();
    resetDefaults();
    resetOnboarding();
    await AsyncStorage.clear().catch(() => undefined);
    setResetModalVisible(false);
    setResettingApp(false);
    router.dismissAll();
    router.replace('/onboarding');
  };

  const handleTestNotification = async () => {
    haptics.tap();
    const ok = await sendTestNotification();
    setNotifPerm(ok ? 'granted' : 'denied');
    setTestSent(ok ? 'Notification sent — check your status bar.' : 'Permission denied. Enable notifications in OS Settings.');
    setTimeout(() => setTestSent(null), 4000);
  };

  return (
    <Screen scroll contentContainerStyle={{ paddingBottom: insets.bottom + 36 }}>
      <View style={[styles.header, { paddingTop: 4 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.circle, { backgroundColor: theme.colors.surfaceElevated }, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
        </Pressable>
        <Text style={[theme.typography.title, { color: theme.colors.text }]}>Settings</Text>
      </View>

      <Animated.View entering={FadeInDown.duration(300)}>
        <GroupLabel theme={theme}>Appearance</GroupLabel>
        <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <View style={[styles.segmentRow, { backgroundColor: theme.colors.surfacePressed, borderRadius: 15 }]}>
            {THEME_OPTIONS.map((opt) => (
              <Pressable
                key={opt.id}
                onPress={() => {
                  haptics.select();
                  setTheme(opt.id);
                }}
                style={({ pressed }) => [
                  styles.segment,
                  themePref === opt.id && {
                    backgroundColor: theme.colors.mint,
                    shadowColor: theme.colors.mint,
                    shadowOpacity: 0.35,
                    shadowRadius: 8,
                    shadowOffset: { width: 0, height: 3 },
                    elevation: 4,
                  },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Ionicons
                  name={opt.icon}
                  size={16}
                  color={themePref === opt.id ? theme.colors.onMint : theme.colors.textMuted}
                />
                <Text
                  style={[
                    theme.typography.label,
                    { color: themePref === opt.id ? theme.colors.onMint : theme.colors.textMuted },
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <GroupLabel theme={theme}>Notifications & Arrival Reminders</GroupLabel>
        <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, gap: 14 }]}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>Bus arrival reminders</Text>
              <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
                OS status: {notifPerm === 'granted' ? 'Allowed' : notifPerm === 'denied' ? 'Blocked in OS Settings' : 'Tap to allow'}
              </Text>
            </View>
            <Switch
              value={notificationsEnabled && notifPerm === 'granted'}
              onValueChange={(v) => void handleNotificationToggle(v)}
              trackColor={{ true: theme.colors.mint, false: theme.colors.surfacePressed }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={[styles.divider, { backgroundColor: theme.colors.border, marginHorizontal: 0 }]} />

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>2-hourly commute alerts</Text>
              <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
                Sends 1 helpful transit check-in reminder every 2 hours
              </Text>
            </View>
            <Switch
              value={notificationsEnabled && autoDigestEnabled && notifPerm === 'granted'}
              onValueChange={(v) => void handleAutoDigestToggle(v)}
              trackColor={{ true: theme.colors.mint, false: theme.colors.surfacePressed }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={[styles.divider, { backgroundColor: theme.colors.border, marginHorizontal: 0 }]} />

          <View>
            <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>Remind me before arrival</Text>
            <Text style={[theme.typography.label, { color: theme.colors.textMuted, marginBottom: 8 }]}>
              How early to notify you before your bus ETA.
            </Text>
            <View style={styles.pillRow}>
              {LEAD_OPTIONS.map((min) => {
                const active = reminderLeadMin === min;
                return (
                  <Pressable
                    key={min}
                    onPress={() => {
                      haptics.select();
                      setReminderLeadMin(min);
                    }}
                    style={[
                      styles.choicePill,
                      {
                        flex: 1,
                        backgroundColor: active ? theme.colors.mint : theme.colors.surfacePressed,
                        borderColor: active ? theme.colors.mint : theme.colors.border,
                      },
                    ]}
                  >
                    <Text style={[theme.typography.label, { color: active ? theme.colors.onMint : theme.colors.textSecondary }]}>
                      {min}m
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={() => void handleTestNotification()}
              style={[styles.actionPill, { backgroundColor: theme.colors.mintSoft, flex: 1 }]}
            >
              <Ionicons name="notifications-outline" size={15} color={theme.colors.mint} />
              <Text style={[theme.typography.label, { color: theme.colors.mint }]}>Send test alert</Text>
            </Pressable>
            {reminders.length > 0 ? (
              <Pressable
                onPress={() => {
                  haptics.tap();
                  void cancelAllReminders();
                }}
                style={[styles.actionPill, { backgroundColor: theme.colors.surfacePressed }]}
              >
                <Text style={[theme.typography.label, { color: theme.colors.textSecondary }]}>
                  Clear ({reminders.length})
                </Text>
              </Pressable>
            ) : null}
          </View>

          {testSent ? (
            <Text style={[theme.typography.label, { color: theme.colors.mint }]}>{testSent}</Text>
          ) : null}
        </View>

        <GroupLabel theme={theme}>Map & Live Tracking</GroupLabel>
        <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, gap: 14 }]}>
          <View>
            <Text style={[theme.typography.label, { color: theme.colors.textSecondary, marginBottom: 8 }]}>
              Default map style
            </Text>
            <View style={[styles.segmentRow, { backgroundColor: theme.colors.surfacePressed, borderRadius: 15 }]}>
              {MAP_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.id}
                  onPress={() => {
                    haptics.select();
                    setMapType(opt.id);
                  }}
                  style={[
                    styles.segment,
                    mapType === opt.id && { backgroundColor: theme.colors.mint },
                  ]}
                >
                  <Ionicons
                    name={opt.icon}
                    size={15}
                    color={mapType === opt.id ? theme.colors.onMint : theme.colors.textMuted}
                  />
                  <Text
                    style={[
                      theme.typography.label,
                      { color: mapType === opt.id ? theme.colors.onMint : theme.colors.textMuted },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.colors.border, marginHorizontal: 0 }]} />

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>Show stop points on map</Text>
              <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
                Display bus stands and stop pins across the map.
              </Text>
            </View>
            <Switch
              value={showStopsOnMap}
              onValueChange={(v) => {
                haptics.select();
                setShowStopsOnMap(v);
              }}
              trackColor={{ true: theme.colors.mint, false: theme.colors.surfacePressed }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={[styles.divider, { backgroundColor: theme.colors.border, marginHorizontal: 0 }]} />

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>Show buses with older GPS</Text>
              <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
                Keep buses whose last GPS update was over 90 seconds ago.
              </Text>
            </View>
            <Switch
              value={showStaleBuses}
              onValueChange={(v) => {
                haptics.select();
                setShowStaleBuses(v);
              }}
              trackColor={{ true: theme.colors.mint, false: theme.colors.surfacePressed }}
              thumbColor="#FFFFFF"
            />
          </View>

          <View style={[styles.divider, { backgroundColor: theme.colors.border, marginHorizontal: 0 }]} />

          <View>
            <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>Live refresh cadence</Text>
            <Text style={[theme.typography.label, { color: theme.colors.textMuted, marginBottom: 8 }]}>
              How often map positions and ETAs refresh automatically.
            </Text>
            <View style={styles.pillRow}>
              {CADENCE_OPTIONS.map((sec) => {
                const active = pollIntervalSec === sec;
                return (
                  <Pressable
                    key={sec}
                    onPress={() => {
                      haptics.select();
                      setPollIntervalSec(sec);
                    }}
                    style={[
                      styles.choicePill,
                      {
                        flex: 1,
                        backgroundColor: active ? theme.colors.mint : theme.colors.surfacePressed,
                        borderColor: active ? theme.colors.mint : theme.colors.border,
                      },
                    ]}
                  >
                    <Text style={[theme.typography.label, { color: active ? theme.colors.onMint : theme.colors.textSecondary }]}>
                      {sec}s
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.colors.border, marginHorizontal: 0 }]} />

          <View>
            <Text style={[theme.typography.label, { color: theme.colors.textSecondary, marginBottom: 8 }]}>
              Distance & speed units
            </Text>
            <View style={styles.pillRow}>
              {UNIT_OPTIONS.map((u) => {
                const active = distanceUnit === u.id;
                return (
                  <Pressable
                    key={u.id}
                    onPress={() => {
                      haptics.select();
                      setDistanceUnit(u.id);
                    }}
                    style={[
                      styles.choicePill,
                      {
                        flex: 1,
                        backgroundColor: active ? theme.colors.mint : theme.colors.surfacePressed,
                        borderColor: active ? theme.colors.mint : theme.colors.border,
                      },
                    ]}
                  >
                    <Text style={[theme.typography.label, { color: active ? theme.colors.onMint : theme.colors.textSecondary }]} numberOfLines={1}>
                      {u.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        <GroupLabel theme={theme}>Feedback & Language</GroupLabel>
        <View style={[styles.card, { padding: 0, overflow: 'hidden', backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <View style={[styles.switchRow, { paddingHorizontal: 16, paddingVertical: 14 }]}>
            <View style={{ flex: 1 }}>
              <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>Haptic feedback</Text>
              <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>
                Subtle vibration on taps and selection.
              </Text>
            </View>
            <Switch
              value={hapticsEnabled}
              onValueChange={(v) => {
                setHapticsEnabled(v);
                if (v) void haptics.success();
              }}
              trackColor={{ true: theme.colors.mint, false: theme.colors.surfacePressed }}
              thumbColor="#FFFFFF"
            />
          </View>
          <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
          <MenuRow
            theme={theme}
            icon="language-outline"
            label="Language"
            value={languageName}
            onPress={() => router.push('/settings/language')}
          />
        </View>

        <GroupLabel theme={theme}>Live network & diagnostics</GroupLabel>
        <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border, gap: 12 }]}>
          <View style={styles.statusRow}>
            <View style={[styles.statusDot, { backgroundColor: feed?.realtime.fresh === false ? theme.colors.amber : feed ? theme.colors.mint : theme.colors.coral }]} />
            <View style={{ flex: 1 }}>
              <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>
                {feed
                  ? feed.realtime.fresh === false
                    ? 'Live data · delayed'
                    : 'Live data · streaming'
                  : 'Waiting for API…'}
              </Text>
              <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={2}>
                {feed
                  ? `${feed.realtime.vehicles} buses · ${feed.realtime.tripUpdates} trip updates${pingMs != null ? ` · ${pingMs} ms` : ''}`
                  : `Endpoint: ${activeBaseUrl() ?? 'Not connected yet'}`}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                haptics.tap();
                void testConnection();
              }}
              style={[styles.testBtn, { backgroundColor: theme.colors.mintSoft }]}
            >
              <Text style={[theme.typography.micro, { color: theme.colors.mint }]}>
                {pinging ? 'Testing…' : 'Test API'}
              </Text>
            </Pressable>
          </View>
          <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]} numberOfLines={1}>
            Active server: {activeBaseUrl() ?? 'Probing candidates'}
          </Text>

          <View style={[styles.divider, { backgroundColor: theme.colors.border, marginHorizontal: 0 }]} />

          <View style={{ gap: 8 }}>
            <Text style={[theme.typography.label, { color: theme.colors.textSecondary }]}>
              Custom backend URL (for LAN / cloud server)
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput
                value={serverDraft}
                onChangeText={setServerDraft}
                placeholder="http://10.62.152.68:8000"
                placeholderTextColor={theme.colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                style={[
                  theme.typography.label,
                  {
                    flex: 1,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: theme.colors.border,
                    backgroundColor: theme.colors.surfaceElevated,
                    color: theme.colors.text,
                    borderRadius: 12,
                    paddingHorizontal: 12,
                    paddingVertical: 9,
                  },
                ]}
              />
              <Pressable
                onPress={() => {
                  haptics.select();
                  setApiBaseUrlOverride(serverDraft);
                  resetActiveBaseUrl();
                  void testConnection();
                }}
                style={[styles.testBtn, { backgroundColor: theme.colors.mint, paddingHorizontal: 14, paddingVertical: 10 }]}
              >
                <Text style={[theme.typography.micro, { color: theme.colors.onMint, fontWeight: '700' }]}>
                  Save
                </Text>
              </Pressable>
            </View>
          </View>
        </View>

        <GroupLabel theme={theme}>Legal & Policies</GroupLabel>
        <View style={[styles.card, { padding: 0, overflow: 'hidden', backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <MenuRow
            theme={theme}
            icon="document-text-outline"
            label="Terms & Conditions"
            onPress={() => router.push('/settings/terms')}
          />
          <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
          <MenuRow
            theme={theme}
            icon="shield-checkmark-outline"
            label="Privacy Policy"
            onPress={() => router.push('/settings/privacy')}
          />
          <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
          <MenuRow
            theme={theme}
            icon="information-circle-outline"
            label="About the data & licence"
            onPress={() => router.push('/settings/about')}
          />
        </View>

        <GroupLabel theme={theme}>Data & storage</GroupLabel>
        <View style={[styles.card, { padding: 0, overflow: 'hidden', backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <MenuRow
            theme={theme}
            icon="time-outline"
            label="Clear recent journeys"
            value={recents.length > 0 ? `${recents.length} stored` : 'Empty'}
            onPress={() => {
              haptics.tap();
              clearRecents();
            }}
          />
          <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
          <MenuRow
            theme={theme}
            icon="home-outline"
            label="Clear Home & Work stops"
            value={homeStop || workStop ? 'Configured' : 'Not set'}
            onPress={() => {
              haptics.tap();
              setHomeStop(null);
              setWorkStop(null);
            }}
          />
          <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
          <MenuRow
            theme={theme}
            icon="bookmark-outline"
            label="Saved bookmarks"
            value={`${saved.length} items`}
            onPress={() => router.push('/(tabs)/saved')}
          />
          <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reset onboarding and app data"
            onPress={() => {
              haptics.tap();
              setResetModalVisible(true);
            }}
            style={({ pressed }) => [styles.menuRow, pressed && { opacity: 0.8 }]}
          >
            <Ionicons name="refresh-circle-outline" size={19} color={theme.colors.coral} />
            <Text style={[theme.typography.subheading, { color: theme.colors.coral, flex: 1 }]}>
              Reset onboarding & app data
            </Text>
            <Ionicons name="chevron-forward" size={15} color={theme.colors.coral} />
          </Pressable>
        </View>
      </Animated.View>

      <Text style={[theme.typography.micro, styles.version, { color: theme.colors.textMuted }]}>
        Yatriq 0.1.0
      </Text>

      {/* Custom Reset Onboarding & App Data Confirmation Modal */}
      <Modal
        visible={resetModalVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => !resettingApp && setResetModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => !resettingApp && setResetModalVisible(false)}
          />
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                ...theme.shadow.sheet,
              },
            ]}
          >
            <View style={styles.modalIconRing}>
              <Ionicons name="refresh" size={24} color={theme.colors.coral} />
            </View>
            <Text style={[theme.typography.heading, { color: theme.colors.text, textAlign: 'center' }]}>
              Reset onboarding & app data?
            </Text>
            <Text
              style={[
                theme.typography.body,
                { color: theme.colors.textSecondary, textAlign: 'center' },
              ]}
            >
              This returns Yatriq to a fresh start and takes you back to the first welcome screen.
            </Text>

            <View
              style={[
                styles.modalScopeBox,
                { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border },
              ]}
            >
              <Text style={[theme.typography.micro, { color: theme.colors.textMuted, letterSpacing: 0.8 }]}>
                WHAT WILL BE CLEARED
              </Text>
              {[
                'Saved stops, routes & Home/Work shortcuts',
                'Recent trip searches & scheduled bus reminders',
                'App preferences & onboarding completion state',
              ].map((item) => (
                <View key={item} style={styles.modalBulletRow}>
                  <Ionicons name="ellipse" size={6} color={theme.colors.coral} />
                  <Text style={[theme.typography.label, { color: theme.colors.textSecondary, flex: 1 }]}>
                    {item}
                  </Text>
                </View>
              ))}
            </View>

            <View style={styles.modalActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Keep my data"
                disabled={resettingApp}
                onPress={() => {
                  haptics.tap();
                  setResetModalVisible(false);
                }}
                style={({ pressed }) => [
                  styles.modalBtnSecondary,
                  { backgroundColor: theme.colors.surfacePressed, borderColor: theme.colors.border },
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>
                  Keep Data
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Reset and restart onboarding"
                disabled={resettingApp}
                onPress={() => void confirmResetApp()}
                style={({ pressed }) => [
                  styles.modalBtnDanger,
                  { backgroundColor: theme.colors.coral },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Ionicons name="refresh-outline" size={16} color="#FFFFFF" />
                <Text style={[theme.typography.subheading, { color: '#FFFFFF', fontWeight: '700' }]}>
                  {resettingApp ? 'Resetting…' : 'Reset & Restart'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function GroupLabel({ theme, children }: { theme: ReturnType<typeof useTheme>; children: React.ReactNode }) {
  return (
    <Text style={[theme.typography.micro, styles.groupLabel, { color: theme.colors.textMuted }]}>{children}</Text>
  );
}

function MenuRow({
  theme,
  icon,
  label,
  value,
  onPress,
}: {
  theme: ReturnType<typeof useTheme>;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value?: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.menuRow, pressed && { opacity: 0.8 }]}
    >
      <Ionicons name={icon} size={18} color={theme.colors.mint} />
      <Text style={[theme.typography.subheading, { color: theme.colors.text, flex: 1 }]}>{label}</Text>
      {value ? <Text style={[theme.typography.label, { color: theme.colors.textMuted }]}>{value}</Text> : null}
      <Ionicons name="chevron-forward" size={15} color={theme.colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingBottom: 16 },
  circle: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  groupLabel: {
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    paddingHorizontal: 20,
    marginBottom: 8,
    marginTop: 18,
  },
  card: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    marginHorizontal: 20,
    padding: 14,
    marginBottom: 4,
  },
  segmentRow: { flexDirection: 'row', gap: 4, padding: 4 },
  segment: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
    paddingVertical: 11,
    borderRadius: 12,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  pillRow: { flexDirection: 'row', gap: 8 },
  choicePill: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusDot: { width: 9, height: 9, borderRadius: 5 },
  testBtn: { borderRadius: 12, paddingHorizontal: 11, paddingVertical: 7 },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: 16 },
  version: { textAlign: 'center', marginTop: 14 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 12, 9, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 22,
    gap: 12,
    alignItems: 'center',
  },
  modalIconRing: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: 'rgba(224, 79, 95, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  modalScopeBox: {
    width: '100%',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 7,
    marginTop: 2,
  },
  modalBulletRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 6,
  },
  modalBtnSecondary: {
    flex: 1,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnDanger: {
    flex: 1.25,
    flexDirection: 'row',
    gap: 6,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
