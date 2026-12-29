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
  const battery = await get.call(navigator).catch(() => null);
  if (!battery) return null;
  const tell = () => changed(battery.charging);
  battery.addEventListener("chargingchange", tell);
  return {
    on: () => battery.charging,
    stop: () => battery.removeEventListener("chargingchange", tell),
  };
}

/** Calls back when the page comes into view or leaves it, and when the network comes or goes. */
export function followPage(changed: () => void): () => void {
  const events = [[window, "online"], [window, "offline"], [window, "pagehide"], [document, "visibilitychange"]] as const;
  for (const [target, name] of events) target.addEventListener(name, changed);
  return () => {
    for (const [target, name] of events) target.removeEventListener(name, changed);
  };
}

const RETAKE = 30_000;

/** Keeps the screen on. The phone may drop this at any time, for example when its battery runs low, so it is taken again. */
export function stayAwake(): () => void {
  let lock: WakeLockSentinel | null = null;
  let done = false;
  const take = async () => {
    if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
    lock = await navigator.wakeLock?.request("screen").catch(() => null) ?? null;
    if (done) void lock?.release();
  };
  void take();
  document.addEventListener("visibilitychange", take);
  const timer = setInterval(take, RETAKE);
  return () => {
    done = true;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", take);
    void lock?.release();
  };
}
