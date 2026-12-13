import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';

/**
 * Android back gesture / button (PRD FR-12.2): while `active`, back undoes the
 * screen's transient state (an edit in progress) instead of leaving the screen.
 * Does nothing on iOS, where there is no system back for in-screen state.
 */
export function useBackHandler(active: boolean, onBack: () => void): void {
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  });

  useEffect(() => {
    if (!active) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      latest.current();
      return true; // handled: don't pop the screen
    });
    return () => subscription.remove();
  }, [active]);
}
