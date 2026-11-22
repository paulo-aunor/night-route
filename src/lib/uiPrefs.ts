// Small screen settings that are the driver's choice, kept between shifts.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";

const COMPACT = "@rr/ui/compactShift";

// Compact shift screen: the figures, the GPS line and the extra buttons are folded away so the list of houses
// gets the screen. Anything that needs doing (a warning, the next house, Delivered, Re-route) stays put.
export async function loadCompact(): Promise<boolean> {
  return (await AsyncStorage.getItem(COMPACT)) === "1";
}

export async function saveCompact(on: boolean): Promise<void> {
  await AsyncStorage.setItem(COMPACT, on ? "1" : "0");
}

export function useCompact(): { compact: boolean; ready: boolean; toggle: () => void } {
  const [compact, setCompact] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    loadCompact()
      .then(setCompact)
      .catch(() => setCompact(false))   // a setting that can't be read is not worth an error on screen
      .finally(() => setReady(true));
  }, []);

  const toggle = useCallback(() => {
    setCompact((was) => {
      void saveCompact(!was);
      return !was;
    });
  }, []);

  return { compact, ready, toggle };
}
