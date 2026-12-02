import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import type { FareQuote } from '../../models/transit';
import { formatFareLabel, serviceBadgeColors } from '../../services/transit/source';
import { useTheme } from '../../theme/ThemeProvider';

export function ServiceTypeBadge({
  serviceType,
  compact = false,
}: {
  serviceType?: string | null;
  compact?: boolean;
}) {
  if (!serviceType) return null;
  const tone = serviceBadgeColors(serviceType);
  return (
    <View
      style={[
        styles.typeBadge,
        compact && styles.typeBadgeCompact,
        { backgroundColor: tone.bg, borderColor: tone.fg + '40' },
      ]}
    >
      <Text
        style={[
          compact ? styles.typeTextCompact : styles.typeText,
          { color: tone.fg },
        ]}
        numberOfLines={1}
      >
        {serviceType}
      </Text>
    </View>
  );
}

export function FarePill({
  fare,
  size = 'md',
}: {
  fare: FareQuote | null | undefined;
  size?: 'sm' | 'md';
}) {
  const theme = useTheme();
  const label = formatFareLabel(fare);
  if (!label) return null;
  const isSm = size === 'sm';
  return (
    <View
      style={[
        styles.farePill,
        isSm && styles.farePillSm,
        {
          backgroundColor: theme.colors.mintSoft,
          borderColor: theme.colors.mint + '55',
        },
      ]}
    >
      <Text
        style={[
          isSm ? styles.farePillTextSm : styles.farePillText,
          { color: theme.colors.mint },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

export function FareSummaryCard({
  fare,
  title = 'Estimated APSRTC Fare',
  compact = false,
}: {
  fare: FareQuote | null | undefined;
  title?: string;
  compact?: boolean;
}) {
  const theme = useTheme();
  const label = formatFareLabel(fare);
  if (!fare || !label) return null;

  return (
    <View
      style={[
        styles.card,
        compact && styles.cardCompact,
        {
          backgroundColor: theme.colors.surfaceElevated,
          borderColor: theme.colors.mint + '45',
        },
      ]}
    >
      <View style={styles.cardTop}>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View style={styles.titleRow}>
            <Ionicons name="ticket-outline" size={14} color={theme.colors.mint} />
            <Text style={[theme.typography.micro, { color: theme.colors.textMuted, letterSpacing: 0.6 }]}>
              {title.toUpperCase()}
            </Text>
          </View>
          <View style={styles.badgeRow}>
            <ServiceTypeBadge serviceType={fare.serviceType} />
            <Text style={[theme.typography.label, { color: theme.colors.textSecondary }]}>
              {fare.distanceKm} km
              {fare.isAc ? ' · A/C' : ''}
            </Text>
          </View>
        </View>
        <View style={[styles.priceBox, { backgroundColor: theme.colors.mintSoft }]}>
          <Text style={[styles.priceValue, { color: theme.colors.mint }]}>{label}</Text>
          <Text style={[styles.priceSub, { color: theme.colors.mint }]}>est. ticket</Text>
        </View>
      </View>

      {fare.streeShaktiFree ? (
        <View style={[styles.streeBadge, { backgroundColor: 'rgba(16, 185, 129, 0.14)' }]}>
          <Ionicons name="checkmark-circle" size={14} color="#059669" />
          <Text style={[theme.typography.label, { color: '#059669', fontWeight: '700', flex: 1 }]}>
            Stree Shakti: FREE for eligible women passengers
          </Text>
        </View>
      ) : null}

      <Text style={[theme.typography.micro, { color: theme.colors.textMuted, lineHeight: 16 }]}>
        {fare.minInr !== fare.maxInr
          ? `${fare.note}. `
          : ''}
        Confirm exact ticket price with the conductor or at apsrtconline.in.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  typeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: StyleSheet.hairlineWidth,
    alignSelf: 'flex-start',
  },
  typeBadgeCompact: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  typeTextCompact: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.15,
  },
  farePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  farePillSm: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  farePillText: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  farePillTextSm: {
    fontSize: 13,
    fontWeight: '800',
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  cardCompact: {
    padding: 10,
    gap: 6,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 7,
  },
  priceBox: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 74,
  },
  priceValue: {
    fontSize: 18,
    fontWeight: '800',
    lineHeight: 22,
  },
  priceSub: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  streeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
  },
});

