/**
 * Clean map styling for Google Maps (`standard` mode) that suppresses generic
 * POI icons so bus stands, stops, and live buses never blend into map clutter.
 */
export const TRANSIT_MAP_STYLE = [
  {
    featureType: 'poi',
    elementType: 'labels.icon',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'poi.business',
    stylers: [{ visibility: 'off' }],
  },
];

