import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { WebView } from "react-native-webview";
import { LIBRARY } from "@/data/routes";
import { routeMapHtml, type MapPoint, type MapStop } from "@/lib/routeMap";
import { usePaused } from "@/lib/paused";
import { allSubscribers, useRegistry, visibleRoutes } from "@/lib/registry";
import { roadLine } from "@/lib/roads";
import { currentRouteOrder, useShift } from "@/lib/shift";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

// The shape of a night: every stop in the order it is delivered, joined up.
export default function RouteMap() {
  const router = useRouter();
  const reg = useRegistry();
  const { state, ready } = useShift();
  const { paused } = usePaused();
  const [pickedRoute, setPickedRoute] = useState<string | null>(null);
  const [preview, setPreview] = useState<string[] | null>(null);
  const [road, setRoad] = useState<MapPoint[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const houses = useMemo(() => new Map(allSubscribers().map((h) => [h.id, h])), [reg.state]);

  // tonight's shift when there is one, otherwise the route picked below
  const order = state?.orderedIds ?? preview;
  const start: MapPoint | null = state?.startCoord ?? { lat: LIBRARY.lat, lng: LIBRARY.lng };
  const delivered = new Set(state?.deliveredIds ?? []);

  const stops: MapStop[] = useMemo(() => {
    if (!order) return [];
    const out: MapStop[] = [];
    for (const id of order) {
      if (paused[id]) continue;
      const h = houses.get(id);
      if (h) out.push({ id, address: h.address, lat: h.lat, lng: h.lng, done: delivered.has(id) });
    }
    return out;
  }, [order, houses, paused, state?.deliveredIds]);

  const nextId = stops.find((s) => !s.done)?.id ?? null;

  useEffect(() => { setRoad(null); }, [order]);

  const showRoads = async () => {
    setError(null);
    setBusy(true);
    try {
      setRoad(await roadLine([...(start ? [start] : []), ...stops]));
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const pick = async (routeId: string) => {
    setError(null);
    setBusy(true);
    try {
      setPickedRoute(routeId);
      setPreview(await currentRouteOrder(routeId));
    } catch (e) {
      setError(errText(e));
      setPreview(null);
    } finally {
      setBusy(false);
    }
  };

  const html = useMemo(
    () => routeMapHtml({ stops, start, nextId, roadPath: road ?? undefined }),
    [stops, start, nextId, road],
  );

  if (!ready || !reg.ready) return <View style={styles.center}><Text style={styles.dim}>Loading…</Text></View>;

  return (
    <View style={styles.container}>
      <Pressable style={styles.backBtn} onPress={() => router.back()}>
        <Text style={styles.backText}>‹ Back</Text>
      </Pressable>

      {!state && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.picker}>
          {visibleRoutes().map((r) => (
            <Pressable key={r.id} style={[styles.chip, pickedRoute === r.id && styles.chipOn]} onPress={() => pick(r.id)}>
              <Text style={[styles.chipText, pickedRoute === r.id && styles.chipTextOn]}>{r.id}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {error && <Text style={styles.error}>{error}</Text>}

      {stops.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.dim}>{state ? "No stops to draw." : "Pick a route to see its shape."}</Text>
        </View>
      ) : (
        <WebView
          originWhitelist={["*"]}
          source={{ html }}
          style={styles.web}
          scrollEnabled={false}
          javaScriptEnabled
        />
      )}

      <View style={styles.footer}>
        <Text style={styles.legend}>
          {stops.length} stops{state ? ` · ${delivered.size} delivered` : ""} · green to do, grey done, yellow next, blue start
        </Text>
        <Pressable style={[styles.roadBtn, (busy || stops.length === 0) && styles.off]} onPress={showRoads} disabled={busy || stops.length === 0}>
          {busy ? <ActivityIndicator color="#60a5fa" /> : <Text style={styles.roadText}>{road ? "Roads shown" : "Follow the roads (needs signal)"}</Text>}
        </Pressable>
        <Text style={styles.hint}>Straight lines between stops until you tap that: there is no street map behind the drawing.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0a0a0a" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  dim: { color: "#888", fontSize: 14 },
  backBtn: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 },
  backText: { color: "#60a5fa", fontSize: 15 },
  picker: { paddingHorizontal: 16, paddingBottom: 8, gap: 8 },
  chip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999, backgroundColor: "#161616", borderWidth: 1, borderColor: "#222" },
  chipOn: { backgroundColor: "#4ade80", borderColor: "#4ade80" },
  chipText: { color: "#aaa", fontSize: 14, fontWeight: "700" },
  chipTextOn: { color: "#0a0a0a" },
  web: { flex: 1, backgroundColor: "#0a0a0a" },
  error: { color: "#f87171", fontSize: 13, paddingHorizontal: 16, paddingBottom: 6 },
  footer: { padding: 12, gap: 8, borderTopWidth: 1, borderColor: "#1a1a1a" },
  legend: { color: "#888", fontSize: 12, textAlign: "center" },
  roadBtn: { paddingVertical: 12, borderRadius: 10, alignItems: "center", backgroundColor: "#161616", borderWidth: 1, borderColor: "#60a5fa" },
  roadText: { color: "#60a5fa", fontSize: 14, fontWeight: "700" },
  off: { opacity: 0.45 },
  hint: { color: "#666", fontSize: 11, textAlign: "center", lineHeight: 15 },
});
