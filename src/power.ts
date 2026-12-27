/** The part of the Battery Status API used here. Chrome and Edge have it, Safari and Firefox do not. */
interface BatteryManager extends EventTarget {
  readonly charging: boolean;
}

export interface Power {
  /** True while the charger gives power. */
  on(): boolean;
  stop(): void;
}

/** Follows this device's charger. Returns null where the browser does not tell. */
export async function watchPower(changed: (on: boolean) => void): Promise<Power | null> {
  const get = (navigator as { getBattery?: () => Promise<BatteryManager> }).getBattery;
  if (!get) return null;
  const battery = await get.call(navigator);
  const tell = () => changed(battery.charging);
  battery.addEventListener("chargingchange", tell);
  return {
    on: () => battery.charging,
    stop: () => battery.removeEventListener("chargingchange", tell),
  };
}

/** Keeps the screen on, and takes the lock again when the page comes back into view. */
export function stayAwake(): () => void {
  let lock: WakeLockSentinel | null = null;
  const take = async () => {
    if (document.visibilityState !== "visible") return;
    lock = await navigator.wakeLock?.request("screen").catch(() => null) ?? null;
  };
  void take();
  document.addEventListener("visibilitychange", take);
  return () => {
    document.removeEventListener("visibilitychange", take);
    void lock?.release();
  };
}
