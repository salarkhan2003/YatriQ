import React, { useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import appLogo from '../assets/logo.png';
import { BusLoader, BusTicketAnimation } from '../src/components/ui/Lottie';
import { useSafeTop } from '../src/components/ui/Screen';
import { useOnboardingStore } from '../src/store/onboarding';
import { useLocation } from '../src/hooks/use-location';
import { ensureNotificationPermission } from '../src/services/notifications';
import { useHaptics } from '../src/hooks/use-haptics';

interface Slide {
  eyebrow: string;
  title: string;
  body: string;
  visual: 'map' | 'eta' | 'ready';
}

const SLIDES: Slide[] = [
  {
    eyebrow: 'LIVE TRANSIT MAP',
    title: 'Every bus & bus stand, live',
    body: 'Track active APSRTC buses across Andhra Pradesh, browse real bus stands by city, and follow routes on one calm map.',
    visual: 'map',
  },
  {
    eyebrow: 'HONEST ETAS & ALERTS',
    title: 'Real ETAs & arrival bells',
    body: 'See live speed, next stops, and destination ETAs — and set one-tap reminders before your bus reaches the stop.',
    visual: 'eta',
  },
  {
    eyebrow: 'READY TO RIDE',
    title: 'Your daily commute, simplified',
    body: 'Save your Home & Work bus stands, plan today or tomorrow journeys, and enable nearby stops whenever you are ready.',
    visual: 'ready',
  },
];

/**
 * Light-themed, 3-screen onboarding featuring the Yatriq app logo in the header
 * and ending with a prominent "Get Started" CTA.
 */
export default function Onboarding() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const topPad = useSafeTop(10);
  const haptics = useHaptics();
  const location = useLocation();
  const complete = useOnboardingStore((s) => s.complete);
  const markLocationAsked = useOnboardingStore((s) => s.markLocationAsked);

  const [step, setStep] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const total = SLIDES.length; // 3 screens total
  const isFinal = step === total - 1;
  const slide = SLIDES[step]!;

  const goNext = () => {
    haptics.tap();
    if (step < total - 1) setStep((s) => s + 1);
  };

  const finishOnboarding = async (requestPerms: boolean) => {
    if (finishing) return;
    setFinishing(true);
    try {
      markLocationAsked();
      if (requestPerms) {
        await location.request();
        await ensureNotificationPermission();
      }
      haptics.success();
      complete();
      router.replace('/(tabs)');
    } finally {
      setFinishing(false);
    }
  };

  return (
    <View style={styles.fill}>
      <StatusBar style="dark" />
      <LinearGradient
        colors={['#FFFFFF', '#F3FAF6', '#E4F4EC']}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={styles.fill}
      >
        <View pointerEvents="none" style={styles.glowTop} />
        <View pointerEvents="none" style={styles.glowBottom} />

        {/* Header: app logo + progress + skip */}
        <View style={[styles.header, { paddingTop: topPad }]}>
          <View style={styles.brandWrap}>
            <Image source={appLogo} style={styles.brandLogo} />
            <Text style={styles.brand}>YATRIQ</Text>
          </View>
          <ProgressDots count={total} active={step} />
          {!isFinal ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip onboarding"
              onPress={() => {
                haptics.tap();
                void finishOnboarding(false);
              }}
              hitSlop={10}
              style={({ pressed }) => [styles.skipPill, pressed && { opacity: 0.7 }]}
            >
              <Text style={styles.skipPillText}>Skip</Text>
            </Pressable>
          ) : (
            <View style={{ width: 52 }} />
          )}
        </View>

        {/* Main visual + copy */}
        <Animated.View key={step} style={styles.body} entering={FadeInUp.duration(260)}>
          <SlideVisual kind={slide.visual} />

          <View style={styles.copyBlock}>
            <View style={styles.eyebrowPill}>
              <Text style={styles.eyebrowText}>{slide.eyebrow}</Text>
            </View>
            <Text style={styles.title}>{slide.title}</Text>
            <Text style={styles.copy}>{slide.body}</Text>
          </View>
        </Animated.View>

        {/* Footer CTA */}
        <View style={[styles.footer, { paddingBottom: insets.bottom + 24 }]}>
          {isFinal ? (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Get Started"
                onPress={() => void finishOnboarding(true)}
                disabled={finishing}
                style={({ pressed }) => [
                  styles.getStartedShadow,
                  pressed && { opacity: 0.92, transform: [{ scale: 0.985 }] },
                ]}
              >
                <LinearGradient
                  colors={['#25B57B', '#13885A']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.getStartedBtn}
                >
                  {finishing ? (
                    <View style={styles.ctaLoadingRow}>
                      <BusLoader size={28} inline />
                      <Text style={[styles.getStartedText, styles.ctaLoadingText]}>Starting…</Text>
                    </View>
                  ) : (
                    <>
                      <Text style={styles.getStartedText}>Get Started</Text>
                      <View style={styles.ctaArrow}>
                        <Ionicons name="arrow-forward" size={18} color="#13885A" />
                      </View>
                    </>
                  )}
                </LinearGradient>
              </Pressable>

              <Pressable
                onPress={() => void finishOnboarding(false)}
                disabled={finishing}
                hitSlop={10}
                style={({ pressed }) => [styles.secondaryLink, pressed && { opacity: 0.7 }]}
              >
                <Text style={styles.secondaryLinkText}>Continue without location</Text>
              </Pressable>
            </>
          ) : (
            <View style={styles.navRow}>
              {step > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Previous slide"
                  onPress={() => {
                    haptics.tap();
                    setStep((s) => Math.max(0, s - 1));
                  }}
                  style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.75 }]}
                >
                  <Ionicons name="arrow-back" size={20} color="#0F261C" />
                </Pressable>
              ) : (
                <View style={styles.stepTag}>
                  <Text style={styles.stepTagText}>1 of 3</Text>
                </View>
              )}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Continue"
                onPress={goNext}
                style={({ pressed }) => [
                  styles.continueBtn,
                  pressed && { opacity: 0.9, transform: [{ scale: 0.985 }] },
                ]}
              >
                <Text style={styles.continueText}>Continue</Text>
                <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
              </Pressable>
            </View>
          )}
        </View>
      </LinearGradient>
    </View>
  );
}

function ProgressDots({ count, active }: { count: number; active: number }) {
  const items = useMemo(() => Array.from({ length: count }, (_, i) => i), [count]);
  return (
    <View style={styles.dots}>
      {items.map((i) => (
        <Animated.View
          key={i}
          entering={FadeInDown.delay(90 * i).duration(240)}
          style={[styles.dot, i === active && styles.dotActive]}
        />
      ))}
    </View>
  );
}

function SlideVisual({ kind }: { kind: 'map' | 'eta' | 'ready' }) {
  if (kind === 'map') {
    return (
      <LinearGradient
        colors={['#FFFFFF', '#F3FAF6']}
        style={styles.visualCard}
      >
        <View style={styles.visualHeaderRow}>
          <View style={styles.liveChip}>
            <View style={styles.liveDot} />
            <Text style={styles.liveChipText}>LIVE GPS FEED</Text>
          </View>
          <Text style={styles.visualMeta}>APSRTC Network</Text>
        </View>

        <BusTicketAnimation width={230} />

        <View style={styles.miniPillRow}>
          <MiniPill icon="bus" label="Live Buses" />
          <MiniPill icon="location" label="Bus Stands" />
          <MiniPill icon="search" label="City Search" />
        </View>
      </LinearGradient>
    );
  }

  if (kind === 'eta') {
    return (
      <LinearGradient
        colors={['#FFFFFF', '#F3FAF6']}
        style={styles.visualCard}
      >
        <View style={styles.etaMockCard}>
          <View style={styles.etaBadge}>
            <Text style={styles.etaBadgeText}>9012</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.etaTitle}>Vijayawada → Visakhapatnam</Text>
            <Text style={styles.etaSub}>Next stop: Pnbs Bus Stand</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={styles.etaClock}>ETA 16:20</Text>
            <Text style={styles.etaSoon}>in 8 min</Text>
          </View>
        </View>

        <View style={styles.routeTimeline}>
          <View style={styles.timelineDotDone} />
          <View style={styles.timelineLine} />
          <View style={styles.timelineDotActive} />
          <View style={styles.timelineLineMuted} />
          <View style={styles.timelineDotPending} />
        </View>

        <View style={styles.reminderPreview}>
          <View style={styles.bellCircle}>
            <Ionicons name="notifications" size={16} color="#FFFFFF" />
          </View>
          <Text style={styles.reminderPreviewText}>
            Arrival reminder set · 5 min before stop
          </Text>
        </View>
      </LinearGradient>
    );
  }

  return (
    <LinearGradient
      colors={['#FFFFFF', '#F3FAF6']}
      style={styles.visualCard}
    >
      <View style={styles.readyGrid}>
        <ReadyFeature
          icon="trail-sign"
          tint="#13885A"
          title="Journey Planner"
          sub="Live, today & tomorrow"
        />
        <ReadyFeature
          icon="bookmark"
          tint="#D98218"
          title="Saved Hubs"
          sub="Pnbs, Guntur Bs, Mgbs"
        />
        <ReadyFeature
          icon="locate"
          tint="#2088C9"
          title="Nearby Stops"
          sub="Foreground GPS only"
        />
        <ReadyFeature
          icon="notifications"
          tint="#7C4DFF"
          title="Smart Alerts"
          sub="Timely boarding bells"
        />
      </View>
    </LinearGradient>
  );
}

function MiniPill({ icon, label }: { icon: keyof typeof Ionicons.glyphMap; label: string }) {
  return (
    <View style={styles.miniPill}>
      <Ionicons name={icon} size={13} color="#13885A" />
      <Text style={styles.miniPillText}>{label}</Text>
    </View>
  );
}

function ReadyFeature({
  icon,
  tint,
  title,
  sub,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  title: string;
  sub: string;
}) {
  return (
    <View style={styles.readyItem}>
      <View style={[styles.readyIcon, { backgroundColor: `${tint}18` }]}>
        <Ionicons name={icon} size={18} color={tint} />
      </View>
      <Text style={styles.readyTitle} numberOfLines={1}>{title}</Text>
      <Text style={styles.readySub} numberOfLines={1}>{sub}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  glowTop: {
    position: 'absolute',
    top: -90,
    right: -70,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: 'rgba(42, 168, 118, 0.12)',
  },
  glowBottom: {
    position: 'absolute',
    bottom: -100,
    left: -80,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: 'rgba(63, 201, 143, 0.10)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
  },
  brandWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandLogo: { width: 30, height: 30, borderRadius: 9 },
  brand: { color: '#0B1E16', fontWeight: '800', letterSpacing: 2.8, fontSize: 13 },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(19, 136, 90, 0.20)' },
  dotActive: { width: 22, backgroundColor: '#13885A' },
  skipPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(19, 136, 90, 0.10)',
  },
  skipPillText: { color: '#1F4B38', fontSize: 12, fontWeight: '600' },
  body: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'center',
    gap: 24,
  },
  visualCard: {
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(19, 136, 90, 0.16)',
    padding: 20,
    gap: 16,
    alignItems: 'center',
    shadowColor: '#0D3B28',
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  visualHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    alignSelf: 'stretch',
  },
  liveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(19, 136, 90, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#13885A' },
  liveChipText: { color: '#13885A', fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  visualMeta: { color: '#587568', fontSize: 11, fontWeight: '600' },
  miniPillRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' },
  miniPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(19, 136, 90, 0.22)',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  miniPillText: { color: '#0F261C', fontSize: 11, fontWeight: '600' },
  etaMockCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'stretch',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(19, 136, 90, 0.14)',
    padding: 14,
  },
  etaBadge: {
    borderRadius: 10,
    backgroundColor: '#13885A',
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  etaBadgeText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  etaTitle: { color: '#0B1E16', fontSize: 13, fontWeight: '700' },
  etaSub: { color: '#587568', fontSize: 11, marginTop: 2 },
  etaClock: { color: '#13885A', fontSize: 13, fontWeight: '800' },
  etaSoon: { color: '#1F7A54', fontSize: 11, fontWeight: '600' },
  routeTimeline: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    paddingHorizontal: 14,
  },
  timelineDotDone: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#13885A' },
  timelineLine: { flex: 1, height: 3, backgroundColor: '#25B57B' },
  timelineDotActive: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#25B57B',
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  timelineLineMuted: { flex: 1, height: 3, backgroundColor: '#D6E6DE' },
  timelineDotPending: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#B8CFC4' },
  reminderPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    alignSelf: 'stretch',
    backgroundColor: 'rgba(19, 136, 90, 0.10)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  bellCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#13885A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reminderPreviewText: { color: '#115E3F', fontSize: 12, fontWeight: '600', flex: 1 },
  readyGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    alignSelf: 'stretch',
  },
  readyItem: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(19, 136, 90, 0.12)',
    padding: 13,
    gap: 6,
  },
  readyIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readyTitle: { color: '#0B1E16', fontSize: 13, fontWeight: '700' },
  readySub: { color: '#587568', fontSize: 11 },
  copyBlock: { gap: 10, paddingHorizontal: 4 },
  eyebrowPill: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    backgroundColor: 'rgba(19, 136, 90, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  eyebrowText: { color: '#13885A', fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  title: {
    color: '#0B1E16',
    fontSize: 30,
    lineHeight: 37,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  copy: {
    color: '#466456',
    fontSize: 15,
    lineHeight: 22,
  },
  footer: { paddingHorizontal: 24, gap: 12 },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
    width: 52,
    height: 52,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(19, 136, 90, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTag: {
    paddingHorizontal: 14,
    height: 52,
    borderRadius: 18,
    backgroundColor: 'rgba(19, 136, 90, 0.09)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTagText: { color: '#2F5745', fontSize: 13, fontWeight: '600' },
  continueBtn: {
    flex: 1,
    height: 52,
    borderRadius: 18,
    backgroundColor: '#13885A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#0D3B28',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5,
  },
  continueText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  getStartedShadow: {
    borderRadius: 20,
    shadowColor: '#13885A',
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  getStartedBtn: {
    height: 58,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    overflow: 'hidden',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.35)',
    borderBottomWidth: 3.5,
    borderBottomColor: '#0C5A3B',
  },
  getStartedText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
    flex: 1,
    textAlign: 'center',
    marginLeft: 28,
  },
  ctaArrow: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaLoadingRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    overflow: 'hidden',
  },
  ctaLoadingText: { marginLeft: 0 },
  secondaryLink: { alignSelf: 'center', paddingVertical: 6, paddingHorizontal: 12 },
  secondaryLinkText: { color: '#4F6E5F', fontSize: 13, fontWeight: '600' },
});
