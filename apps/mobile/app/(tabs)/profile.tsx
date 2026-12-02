import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp, LinearTransition } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '../../src/components/ui/Screen';
import { SpinningRefreshIcon } from '../../src/components/ui/RefreshButton';
import { useTheme } from '../../src/theme/ThemeProvider';
import { useSettingsStore, LANGUAGES, type SavedPlaceStop } from '../../src/store/settings';
import { useFavoritesStore } from '../../src/store/favorites';
import { useHaptics } from '../../src/hooks/use-haptics';
import { getTransitSource, type FeedStatus } from '../../src/services/transit/source';
import type { TransitStop } from '../../src/models/transit';
import { inferStopCategory } from '../../src/lib/geo';

type PlaceKind = 'home' | 'work';

/**
 * Profile — a rider cockpit with editable identity, live network pulse,
 * saved Home & Work bus stands for 1-tap journey planning, and quick tools.
 */
export default function ProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const haptics = useHaptics();
  const source = useMemo(() => getTransitSource(), []);

  const saved = useFavoritesStore((s) => s.saved);
  const recents = useFavoritesStore((s) => s.recents);
  const clearRecents = useFavoritesStore((s) => s.clearRecents);

  const language = useSettingsStore((s) => s.language);
  const riderName = useSettingsStore((s) => s.riderName);
  const setRiderName = useSettingsStore((s) => s.setRiderName);
  const homeStop = useSettingsStore((s) => s.homeStop);
  const setHomeStop = useSettingsStore((s) => s.setHomeStop);
  const workStop = useSettingsStore((s) => s.workStop);
  const setWorkStop = useSettingsStore((s) => s.setWorkStop);
  const pollIntervalSec = useSettingsStore((s) => s.pollIntervalSec);
  const mapType = useSettingsStore((s) => s.mapType);

  const languageName = LANGUAGES.find((l) => l.code === language)?.name ?? 'English';
  const [feed, setFeed] = useState<FeedStatus | null>(null);
  const [refreshingFeed, setRefreshingFeed] = useState(false);
  const [spinPulse, setSpinPulse] = useState(false);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(riderName);

  const [placePicker, setPlacePicker] = useState<PlaceKind | null>(null);
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeResults, setPlaceResults] = useState<TransitStop[]>([]);

  const loadFeed = useCallback((fromTap = false) => {
    setRefreshingFeed(true);
    if (fromTap) {
      setSpinPulse(true);
      setTimeout(() => setSpinPulse(false), 700);
    }
    void source
      .feedStatus()
      .then(setFeed)
      .finally(() => setRefreshingFeed(false));
  }, [source]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  // Retry feed status automatically while still connecting (e.g. Render cold start).
  useEffect(() => {
    if (feed !== null) return;
    const timer = setInterval(() => {
      loadFeed();
    }, 8000);
    return () => clearInterval(timer);
  }, [feed, loadFeed]);

  useEffect(() => {
    if (!placePicker) {
      setPlaceResults([]);
      return;
    }
    const q = placeQuery.trim();
    if (!q) {
      setPlaceResults([]);
      return;
    }
    const timer = setTimeout(() => {
      void source
        .search(q)
        .then((res) => setPlaceResults(res.stops.slice(0, 15)))
        .catch(() => setPlaceResults([]));
    }, 180);
    return () => clearTimeout(timer);
  }, [placePicker, placeQuery, source]);

  const busesTracked = feed?.realtime.vehicles ?? null;
  const initials = riderName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'Y';

  const pickPlaceStop = (stop: TransitStop) => {
    haptics.success();
    const item: SavedPlaceStop = { id: stop.id, name: stop.name };
    if (placePicker === 'home') setHomeStop(item);
    else if (placePicker === 'work') setWorkStop(item);
    setPlacePicker(null);
    setPlaceQuery('');
  };

  return (
    <Screen scroll contentContainerStyle={{ paddingBottom: insets.bottom + 115 }}>
      <View style={styles.topRow}>
        <Text style={[theme.typography.title, { color: theme.colors.text }]}>Profile</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open settings"
          onPress={() => {
            haptics.tap();
            router.push('/settings');
          }}
          style={({ pressed }) => [
            styles.topIconBtn,
            { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
            pressed && { opacity: 0.75 },
          ]}
        >
          <Ionicons name="settings-outline" size={19} color={theme.colors.text} />
        </Pressable>
      </View>

      {/* Hero: gradient rider card with editable name & live network telemetry */}
      <Animated.View entering={FadeInDown.duration(340)} layout={LinearTransition} style={styles.heroWrap}>
        <LinearGradient
          colors={theme.dark ? ['#123526', '#0B2C1F'] : ['#2AA876', '#1F7A57']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1.1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.heroTop}>
            <View style={styles.avatar}>
              <Text style={styles.avatarGlyph}>{initials}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              {editingName ? (
                <View style={styles.nameEditRow}>
                  <TextInput
                    autoFocus
                    value={nameDraft}
                    onChangeText={setNameDraft}
                    onSubmitEditing={() => {
                      setRiderName(nameDraft);
                      setEditingName(false);
                    }}
                    placeholder="Your name"
                    placeholderTextColor="rgba(255,255,255,0.6)"
                    style={styles.nameInput}
                    maxLength={28}
                  />
                  <Pressable
                    onPress={() => {
                      haptics.success();
                      setRiderName(nameDraft);
                      setEditingName(false);
                    }}
                    style={styles.saveNameBtn}
                  >
                    <Ionicons name="checkmark" size={16} color="#08100C" />
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  onPress={() => {
                    setNameDraft(riderName);
                    setEditingName(true);
                  }}
                  style={styles.nameDisplayRow}
                >
                  <Text style={styles.heroName} numberOfLines={1}>
                    {riderName}
                  </Text>
                  <Ionicons name="pencil" size={13} color="rgba(255,255,255,0.75)" />
                </Pressable>
              )}
              <Text style={styles.heroSub} numberOfLines={1}>
                {saved.length > 0 ? `${saved.length} saved · ${recents.length} recent trips` : 'Live APSRTC commuter cockpit'}
              </Text>
            </View>
            <View style={styles.livePill}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>{feed?.realtime.fresh === false ? 'DELAYED' : 'LIVE'}</Text>
            </View>
          </View>

          <View style={styles.statRow}>
            <Stat value={busesTracked != null ? String(busesTracked) : '—'} label="buses live" />
            <Stat value={feed ? String(feed.realtime.vehiclesMatched) : '—'} label="on trips" />
            <Stat value={feed ? String(feed.realtime.tripUpdates) : '—'} label="eta feeds" />
            <Stat value={String(saved.length)} label="saved" />
          </View>
        </LinearGradient>
      </Animated.View>

      {/* Quick Commute Hubs: Home & Work Bus Stands */}
      <View style={styles.section}>
        <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>
          QUICK COMMUTE STOPS
        </Text>
        <View style={[styles.card, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <CommuteRow
            theme={theme}
            icon="home"
            tint={theme.colors.mint}
            label="Home Bus Stand"
            stop={homeStop}
            onSet={() => {
              haptics.tap();
              setPlaceQuery('');
              setPlacePicker('home');
            }}
            onPlan={() => {
              if (!homeStop) return;
              haptics.tap();
              router.push({ pathname: '/journey', params: { toStopId: homeStop.id, toName: homeStop.name } });
            }}
            onClear={() => setHomeStop(null)}
          />
          <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
          <CommuteRow
            theme={theme}
            icon="briefcase"
            tint={theme.colors.amber}
            label="Work / College Stop"
            stop={workStop}
            onSet={() => {
              haptics.tap();
              setPlaceQuery('');
              setPlacePicker('work');
            }}
            onPlan={() => {
              if (!workStop) return;
              haptics.tap();
              router.push({ pathname: '/journey', params: { toStopId: workStop.id, toName: workStop.name } });
            }}
            onClear={() => setWorkStop(null)}
          />
        </View>
      </View>

      {/* Quick destinations grid */}
      <View style={styles.gridWrap}>
        <Tile
          theme={theme}
          icon="compass-outline"
          tint={theme.colors.mint}
          label="Journey Planner"
          sub="From → To live buses"
          onPress={() => {
            haptics.tap();
            router.push('/journey');
          }}
        />
        <Tile
          theme={theme}
          icon="options-outline"
          tint={theme.colors.sky}
          label="Settings"
          sub={`${mapType} map · ${pollIntervalSec}s`}
          onPress={() => {
            haptics.tap();
            router.push('/settings');
          }}
        />
        <Tile
          theme={theme}
          icon="language-outline"
          tint={theme.colors.violet}
          label="Language"
          sub={languageName}
          onPress={() => {
            haptics.tap();
            router.push('/settings/language');
          }}
        />
        <Tile
          theme={theme}
          icon="bookmark-outline"
          tint={theme.colors.amber}
          label="Saved"
          sub={`${saved.length} bookmarked`}
          onPress={() => {
            haptics.tap();
            router.push('/(tabs)/saved');
          }}
        />
        <Tile
          theme={theme}
          icon="search-outline"
          tint={theme.colors.mint}
          label="City & Hub Search"
          sub="Bus stands & routes"
          onPress={() => {
            haptics.tap();
            router.push('/search');
          }}
        />
        <Tile
          theme={theme}
          icon="information-circle-outline"
          tint={theme.colors.coral}
          label="About Data"
          sub="APSRTC open feed"
          onPress={() => {
            haptics.tap();
            router.push('/settings/about');
          }}
        />
      </View>

      {/* Recent journeys */}
      {recents.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[theme.typography.micro, styles.sectionTitle, { color: theme.colors.textMuted }]}>
              RECENT JOURNEYS
            </Text>
            <Pressable
              onPress={() => {
                haptics.tap();
                clearRecents();
              }}
              hitSlop={8}
            >
              <Text style={[theme.typography.label, { color: theme.colors.mint }]}>Clear</Text>
            </Pressable>
          </View>
          {recents.slice(0, 4).map((j) => (
            <Pressable
              key={j.id}
              onPress={() => {
                haptics.tap();
                router.push(`/route/${j.routeId}`);
              }}
              style={({ pressed }) => [
                styles.recentRow,
                { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
                pressed && { opacity: 0.8 },
              ]}
            >
              <View style={[styles.recentDot, { backgroundColor: theme.colors.mintSoft }]}>
                <Ionicons name="time-outline" size={15} color={theme.colors.mint} />
              </View>
              <Text style={[theme.typography.subheading, { color: theme.colors.text, flex: 1 }]} numberOfLines={1}>
                Route {j.routeId}
              </Text>
              <Ionicons name="chevron-forward" size={15} color={theme.colors.textMuted} />
            </Pressable>
          ))}
        </View>
      )}

      {/* Live network health & manual refresh */}
      <Animated.View
        entering={FadeInUp.duration(300)}
        style={[styles.footCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
      >
        <Ionicons name="pulse-outline" size={18} color={theme.colors.mint} />
        <View style={{ flex: 1 }}>
          <Text style={[theme.typography.subheading, { color: theme.colors.text }]}>
            {feed ? 'Live Transit Pipeline' : 'Connecting…'}
          </Text>
          <Text style={[theme.typography.label, { color: theme.colors.textSecondary }]}>
            {feed
              ? `${feed.realtime.vehicles} active buses · ${feed.realtime.vehiclesMatched} matched · ${feed.realtime.tripUpdates} trip ETAs`
              : 'Checking live telemetry status…'}
          </Text>
        </View>
        <Pressable
          onPress={() => {
            haptics.tap();
            loadFeed(true);
          }}
          style={({ pressed }) => [
            styles.refreshChip,
            { backgroundColor: theme.colors.mintSoft },
            pressed && { opacity: 0.7 },
          ]}
        >
          <SpinningRefreshIcon spinning={refreshingFeed || spinPulse} size={14} color={theme.colors.mint} />
          <Text style={[theme.typography.micro, { color: theme.colors.mint }]}>
            {refreshingFeed || spinPulse ? 'Syncing' : 'Sync'}
          </Text>
        </Pressable>
      </Animated.View>

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16, marginTop: 14 }}>
        <Pressable onPress={() => router.push('/settings/terms')} hitSlop={8}>
          <Text style={[theme.typography.micro, { color: theme.colors.mint }]}>Terms & Conditions</Text>
        </Pressable>
        <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>·</Text>
        <Pressable onPress={() => router.push('/settings/privacy')} hitSlop={8}>
          <Text style={[theme.typography.micro, { color: theme.colors.mint }]}>Privacy Policy</Text>
        </Pressable>
      </View>

      <Text style={[theme.typography.micro, styles.version, { color: theme.colors.textMuted }]}>
        Yatriq 0.1.0 · Real-Time Transit Intelligence
      </Text>

      {/* Modal picker for Home / Work stop */}
      <Modal
        visible={placePicker !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setPlacePicker(null)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: theme.colors.scrim }]}>
          <View
            style={[
              styles.modalSheet,
              {
                backgroundColor: theme.colors.background,
                borderColor: theme.colors.border,
                paddingBottom: insets.bottom + 20,
              },
            ]}
          >
            <View style={styles.modalHead}>
              <Text style={[theme.typography.heading, { color: theme.colors.text, flex: 1 }]}>
                {placePicker === 'home' ? 'Set Home Bus Stand' : 'Set Work / College Stop'}
              </Text>
              <Pressable onPress={() => setPlacePicker(null)} hitSlop={10}>
                <Ionicons name="close" size={22} color={theme.colors.textSecondary} />
              </Pressable>
            </View>
            <View style={[styles.modalSearch, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
              <Ionicons name="search" size={16} color={theme.colors.textMuted} />
              <TextInput
                autoFocus
                value={placeQuery}
                onChangeText={setPlaceQuery}
                placeholder="Search city or bus stand (e.g. Vijayawada, Pnbs)…"
                placeholderTextColor={theme.colors.textMuted}
                style={[theme.typography.body, { flex: 1, color: theme.colors.text }]}
              />
            </View>
            <ScrollView style={{ maxHeight: 320 }} keyboardShouldPersistTaps="handled">
              {placeResults.length === 0 ? (
                <Text style={[theme.typography.label, { color: theme.colors.textMuted, padding: 14 }]}>
                  {placeQuery.trim() ? 'No matching stops found.' : 'Type a city or bus stand name to search real stops.'}
                </Text>
              ) : (
                placeResults.map((s) => {
                  const isHub = inferStopCategory(s.name, s.category) === 'bus_stand';
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => pickPlaceStop(s)}
                      style={({ pressed }) => [styles.modalItem, pressed && { opacity: 0.7 }]}
                    >
                      <Ionicons
                        name={isHub ? 'bus' : 'location-outline'}
                        size={16}
                        color={isHub ? theme.colors.amber : theme.colors.mint}
                      />
                      <Text style={[theme.typography.body, { color: theme.colors.text, flex: 1 }]} numberOfLines={1}>
                        {s.name}
                      </Text>
                      {isHub ? (
                        <Text style={[theme.typography.micro, { color: theme.colors.amber }]}>Bus Stand</Text>
                      ) : null}
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function CommuteRow({
  theme,
  icon,
  tint,
  label,
  stop,
  onSet,
  onPlan,
  onClear,
}: {
  theme: ReturnType<typeof useTheme>;
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  label: string;
  stop: SavedPlaceStop | null;
  onSet: () => void;
  onPlan: () => void;
  onClear: () => void;
}) {
  return (
    <Pressable onPress={stop ? onPlan : onSet} style={({ pressed }) => [styles.commuteRow, pressed && { opacity: 0.78 }]}>
      <View style={[styles.commuteIcon, { backgroundColor: `${tint}22` }]}>
        <Ionicons name={icon} size={17} color={tint} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[theme.typography.micro, { color: theme.colors.textMuted }]}>{label}</Text>
        <Text style={[theme.typography.subheading, { color: stop ? theme.colors.text : theme.colors.textSecondary }]} numberOfLines={1}>
          {stop ? stop.name : 'Tap to set your bus stand'}
        </Text>
      </View>
      {stop ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Pressable onPress={onPlan} style={[styles.commuteAction, { backgroundColor: theme.colors.mintSoft }]}>
            <Text style={[theme.typography.micro, { color: theme.colors.mint }]}>Go</Text>
          </Pressable>
          <Pressable onPress={onClear} hitSlop={8}>
            <Ionicons name="close-circle-outline" size={18} color={theme.colors.textMuted} />
          </Pressable>
        </View>
      ) : (
        <Ionicons name="add-circle-outline" size={20} color={tint} />
      )}
    </Pressable>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Tile({
  theme,
  icon,
  tint,
  label,
  sub,
  onPress,
}: {
  theme: ReturnType<typeof useTheme>;
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  label: string;
  sub: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
        pressed && { transform: [{ scale: 0.97 }], opacity: 0.85 },
      ]}
    >
      <View style={[styles.tileIcon, { backgroundColor: `${tint}22` }]}>
        <Ionicons name={icon} size={19} color={tint} />
      </View>
      <Text style={[theme.typography.subheading, { color: theme.colors.text }]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[theme.typography.label, { color: theme.colors.textMuted }]} numberOfLines={1}>
        {sub}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  topIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroWrap: { marginHorizontal: 20, marginBottom: 20 },
  hero: { borderRadius: 26, padding: 20, gap: 18 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarGlyph: { fontSize: 21, fontWeight: '800', color: '#E9FFF4' },
  nameDisplayRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  nameEditRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  nameInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.5)',
    paddingVertical: 2,
  },
  saveNameBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#A8F0D3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroName: { fontSize: 18, lineHeight: 24, fontWeight: '700', color: '#FFFFFF' },
  heroSub: { fontSize: 13, lineHeight: 18, color: 'rgba(255,255,255,0.78)', marginTop: 2 },
  livePill: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#A8F0D3' },
  liveText: { fontSize: 10, fontWeight: '700', letterSpacing: 1, color: '#A8F0D3' },
  statRow: { flexDirection: 'row', gap: 8 },
  statValue: { fontSize: 19, lineHeight: 24, fontWeight: '800', color: '#FFFFFF' },
  statLabel: { fontSize: 10, letterSpacing: 0.4, color: 'rgba(255,255,255,0.74)', marginTop: 2, textTransform: 'uppercase' },
  section: { paddingHorizontal: 20, marginBottom: 20, gap: 8 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { textTransform: 'uppercase', letterSpacing: 1.2, marginBottom: 2 },
  card: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  commuteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  commuteIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  commuteAction: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: 14 },
  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 20,
    marginBottom: 20,
  },
  tile: {
    width: '47.6%',
    flexGrow: 1,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 15,
    gap: 7,
  },
  tileIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  recentDot: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  footCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 20,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
  },
  refreshChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  version: { textAlign: 'center', marginTop: 14 },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end' },
  modalSheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    gap: 12,
  },
  modalHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  modalSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    height: 46,
  },
  modalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 4,
  },
});
