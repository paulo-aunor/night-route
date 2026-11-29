import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { WebView } from "react-native-webview";
import { LIBRARY } from "@/data/routes";
import { colorFor, routeMapHtml, type MapGroup, type MapPoint, type MapStop } from "@/lib/routeMap";
import { usePaused } from "@/lib/paused";
import { allSubscribers, useRegistry, visibleRoutes } from "@/lib/registry";
import { roadLine } from "@/lib/roads";
import { currentRouteOrder, useShift } from "@/lib/shift";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

// The shape of a night: every stop in the order it is delivered, joined up. One route or all of them at once.
export default function RouteMap() {
  const router = useRouter();
  const reg = useRegistry();
  const { state, ready } = useShift();
  const { paused } = usePaused();
  const [picked, setPicked] = useState<string[]>([]);
  const [orders, setOrders] = useState<Record<string, string[]>>({});
  const [roads, setRoads] = useState<Record<string, MapPoint[]>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const houses = useMemo(() => new Map(allSubscribers().map((h) => [h.id, h])), [reg.state]);
  const routes = visibleRoutes();
  const delivered = useMemo(() => new Set(state?.deliveredIds ?? []), [state?.deliveredIds]);
  const start: MapPoint = state?.startCoord ?? { lat: LIBRARY.lat, lng: LIBRARY.lng };

  // with a shift open the map is that shift; otherwise it is whichever routes are ticked below
  const shown = state ? [state.routeIds.join(" · ")] : picked;

  const toStops = (order: readonly string[], onlyRoute?: string): MapStop[] => {
    const out: MapStop[] = [];
    for (const id of order) {
      if (paused[id]) continue;
      const h = houses.get(id);
      if (!h || (onlyRoute && h.routeId !== onlyRoute)) continue;
      out.push({ id, address: h.address, lat: h.lat, lng: h.lng, done: delivered.has(id) });
    }
    return out;
  };

  const groups: MapGroup[] = useMemo(() => {
    if (state) {
      // one group per route, so a shift over several routes is still readable
      return state.routeIds.map((r, i) => ({
        label: r, color: colorFor(i), stops: toStops(state.orderedIds, r),
        ...(roads[r] ? { roadPath: roads[r] } : {}),
      })).filter((g) => g.stops.length > 0);
    }
    return picked
      .map((r) => ({ r, i: routes.findIndex((x) => x.id === r) }))
      .filter(({ r }) => orders[r])
      .map(({ r, i }) => ({ label: r, color: colorFor(i), stops: toStops(orders[r]), ...(roads[r] ? { roadPath: roads[r] } : {}) }));
  }, [state, picked, orders, roads, houses, paused, delivered]);

  const allStops = groups.flatMap((g) => g.stops);
  const nextId = state ? allStops.find((s) => !s.done)?.id ?? null : null;

  useEffect(() => { setRoads({}); }, [state?.orderedIds, picked]);

  const toggle = async (routeId: string) => {
    setError(null);
    if (picked.includes(routeId)) { setPicked(picked.filter((r) => r !== routeId)); return; }
    setPicked([...picked, routeId]);
    if (orders[routeId]) return;
    setBusy(true);
    try {
      setOrders({ ...orders, [routeId]: await currentRouteOrder(routeId) });
    } catch (e) {
      setError(errText(e));
      setPicked((p) => p.filter((r) => r !== routeId));
    } finally {
      setBusy(false);
    }
  };

  const pickAll = async () => {
    setError(null);
    setBusy(true);
    try {
      const next: Record<string, string[]> = { ...orders };
      for (const r of routes) if (!next[r.id]) next[r.id] = await currentRouteOrder(r.id);
      setOrders(next);
      setPicked(routes.map((r) => r.id));
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const showRoads = async () => {
    setError(null);
    setBusy(true);
    try {
      const next: Record<string, MapPoint[]> = { ...roads };
      for (const g of groups) {
        if (next[g.label]) continue;
        next[g.label] = await roadLine([...(groups.length === 1 ? [start] : []), ...g.stops]);
      }
      setRoads(next);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const html = useMemo(
    () => routeMapHtml({ groups, start: state ? start : null, nextId }),
    [groups, nextId, state],
  );

  if (!ready || !reg.ready) return <View style={styles.center}><Text style={styles.dim}>Loading…</Text></View>;

  const hasRoads = groups.length > 0 && groups.every((g) => roads[g.label]);

  return (
    <View style={styles.container}>
      <Pressable style={styles.backBtn} onPress={() => router.back()}>
        <Text style={styles.backText}>‹ Back</Text>
      </Pressable>

      {!state && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.picker}>
          <Pressable style={[styles.chip, picked.length === routes.length && routes.length > 0 && styles.chipAllOn]} onPress={pickAll}>
            <Text style={[styles.chipText, picked.length === routes.length && routes.length > 0 && styles.chipTextOn]}>All</Text>
          </Pressable>
          {routes.map((r, i) => {
            const on = picked.includes(r.id);
            return (
              <Pressable key={r.id} style={[styles.chip, on && { backgroundColor: colorFor(i), borderColor: colorFor(i) }]} onPress={() => toggle(r.id)}>
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{r.id}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {error && <Text style={styles.error}>{error}</Text>}

      {allStops.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.dim}>{state ? "No stops to draw." : "Pick a route, or All, to see the shape."}</Text>
        </View>
      ) : (
        <WebView originWhitelist={["*"]} source={{ html }} style={styles.web} scrollEnabled={false} javaScriptEnabled />
      )}

      <View style={styles.footer}>
        {groups.length > 1 && (
          <View style={styles.legend}>
            {groups.map((g) => (
              <View key={g.label} style={styles.legendItem}>
                <View style={[styles.swatch, { backgroundColor: g.color }]} />
                <Text style={styles.legendText}>{g.label} · {g.stops.length}</Text>
              </View>
            ))}
          </View>
        )}
        <Text style={styles.summary}>
          {allStops.length} stops{state ? ` · ${delivered.size} delivered · yellow is next, grey done` : ""}
          {shown.length > 0 && !state ? ` · ${shown.join(", ")}` : ""}
        </Text>
        <Pressable style={[styles.roadBtn, (busy || allStops.length === 0) && styles.off]} onPress={showRoads} disabled={busy || allStops.length === 0}>
          {busy ? <ActivityIndicator color="#60a5fa" /> : <Text style={styles.roadText}>{hasRoads ? "Roads shown" : "Follow the roads (needs signal)"}</Text>}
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
  chipAllOn: { backgroundColor: "#e5e7eb", borderColor: "#e5e7eb" },
  chipText: { color: "#aaa", fontSize: 14, fontWeight: "700" },
  chipTextOn: { color: "#0a0a0a" },
  web: { flex: 1, backgroundColor: "#0a0a0a" },
  error: { color: "#f87171", fontSize: 13, paddingHorizontal: 16, paddingBottom: 6 },
  footer: { padding: 12, gap: 8, borderTopWidth: 1, borderColor: "#1a1a1a" },
  legend: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 12 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  legendText: { color: "#aaa", fontSize: 12 },
  summary: { color: "#888", fontSize: 12, textAlign: "center" },
  roadBtn: { paddingVertical: 12, borderRadius: 10, alignItems: "center", backgroundColor: "#161616", borderWidth: 1, borderColor: "#60a5fa" },
  roadText: { color: "#60a5fa", fontSize: 14, fontWeight: "700" },
  off: { opacity: 0.45 },
  hint: { color: "#666", fontSize: 11, textAlign: "center", lineHeight: 15 },
});
