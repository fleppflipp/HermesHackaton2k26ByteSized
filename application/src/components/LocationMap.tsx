import { useEffect, useRef } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";

import type { Position } from "@/hooks/useLocation";
import { useTheme } from "@/theme/useTheme";

import modules from "./LocationMap.module.css";

type MapMarker = { label: string; position: Position; self: boolean };
export type MapBounds = { southWest: Position; northEast: Position };
export type MapZone = { name: string; bounds?: MapBounds; position?: Position; radiusMeters?: number };

// Leaflet runs inside the WebView. setMarkers redraws the markers and frames them the first time it sees any.
const html = `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
  integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="">
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
  integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""></script>
<style>html, body, #map { height: 100%; margin: 0; }</style>
</head>
<body>
<div id="map"></div>
<script>
  const map = L.map("map", { zoomControl: false }).setView([47.4979, 19.0402], 12);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap contributors",
  }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  const zonesLayer = L.featureGroup().addTo(map);
  const draftLayer = L.layerGroup().addTo(map);
  let editing = false;
  let corner = null;
  let selectionColor;
  window.setZones = (zones, canEdit, draft, color) => {
    selectionColor = color;
    zonesLayer.clearLayers();
    for (const zone of zones) {
      const shape = zone.bounds
        ? L.rectangle([[zone.bounds.southWest.latitude, zone.bounds.southWest.longitude], [zone.bounds.northEast.latitude, zone.bounds.northEast.longitude]])
        : L.circle([zone.position.latitude, zone.position.longitude], { radius: zone.radiusMeters });
      const label = document.createElement('span');
      label.textContent = zone.name;
      shape.bindTooltip(label).addTo(zonesLayer);
    }
    editing = canEdit;
    if (!editing) corner = null;
    draftLayer.clearLayers();
    if (draft) L.rectangle([[draft.southWest.latitude, draft.southWest.longitude], [draft.northEast.latitude, draft.northEast.longitude]], { color: selectionColor, interactive: false }).addTo(draftLayer);
    if (!framed && zones.length) {
      map.fitBounds(zonesLayer.getBounds(), { padding: [30, 30], maxZoom: 16 });
      framed = true;
    }
  };
  map.on('click', ({ latlng }) => {
    if (!editing) return;
    draftLayer.clearLayers();
    if (!corner) {
      corner = latlng;
      L.circleMarker(latlng, { radius: 5, interactive: false }).addTo(draftLayer);
      window.ReactNativeWebView.postMessage(JSON.stringify({ bounds: null }));
      return;
    }
    const box = L.latLngBounds(corner, latlng);
    corner = null;
    const bounds = { southWest: { latitude: box.getSouth(), longitude: box.getWest() }, northEast: { latitude: box.getNorth(), longitude: box.getEast() } };
    L.rectangle(box, { color: selectionColor, interactive: false }).addTo(draftLayer);
    window.ReactNativeWebView.postMessage(JSON.stringify({ bounds }));
  });
  let framed = false;
  window.setMarkers = (markers) => {
    layer.clearLayers();
    for (const { label, position, color } of markers) {
      L.circleMarker([position.latitude, position.longitude], { radius: 8, color, fillColor: color, fillOpacity: 0.9 })
        .bindTooltip(Object.assign(document.createElement('span'), { textContent: label }), { permanent: true, direction: "top", offset: [0, -8] })
        .addTo(layer);
    }
    if (framed || !markers.length) return;
    framed = true;
    const bounds = L.latLngBounds(markers.map(({ position }) => [position.latitude, position.longitude]));
    map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
  };
</script>
</body>
</html>`;

export function LocationMap({
  markers,
  zones = [],
  editing = false,
  draft,
  onBoundsChange,
}: {
  markers: MapMarker[];
  zones?: MapZone[];
  editing?: boolean;
  draft?: MapBounds | null;
  onBoundsChange?: (bounds: MapBounds | null) => void;
}) {
  const styles = modules[useTheme()];
  const webView = useRef<WebView>(null);
  const loaded = useRef(false);
  const script = `window.setMarkers(${JSON.stringify(
    markers.map(({ label, position, self }) => ({
      label,
      position,
      color: self ? styles.self.color : styles.member.color,
    })),
  )}); window.setZones(${JSON.stringify(zones)}, ${JSON.stringify(editing)}, ${JSON.stringify(draft ?? null)}, ${JSON.stringify(styles.self.color)}); true;`;
  const latestScript = useRef(script);

  useEffect(() => {
    latestScript.current = script;
    if (loaded.current) webView.current?.injectJavaScript(script);
  }, [script]);

  return (
    <View style={styles.map}>
      <WebView
        ref={webView}
        source={{ html, baseUrl: "https://localhost/" }}
        originWhitelist={["*"]}
        nestedScrollEnabled
        onMessage={({ nativeEvent }) => {
          try {
            const data = JSON.parse(nativeEvent.data) as { bounds: MapBounds | null };
            onBoundsChange?.(data.bounds);
          } catch {
            // Ignore messages that do not contain a map selection.
          }
        }}
        onLoadEnd={() => {
          loaded.current = true;
          webView.current?.injectJavaScript(latestScript.current);
        }}
      />
    </View>
  );
}
