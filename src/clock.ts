/** The device's own clock, which people and phones can set, and a counter that only runs forward. In milliseconds. */
export interface Device {
  wall(): number;
  steady(): number;
}

/** The clock was set, or the device slept, when its two times differ by more than this. */
const LEAP = 5_000;
/** The network's last ledger is a few seconds old, and nobody needs more precision than this. */
const SLACK = 10_000;

/** The network's time as well as this device knows it, also while there is no network. */
export class Clock {
  /** True when the network confirmed the time, and nothing happened since that could make it wrong. */
  sure = false;
  private last: { wall: number; steady: number };
  private heard: { network: number; steady: number } | null = null;

  /** `offset` is what to add to the device's clock. */
  constructor(private device: Device, public offset: number) {
    this.last = this.look();
  }

  private look = () => ({ wall: this.device.wall(), steady: this.device.steady() });

  now(): number {
    return this.device.wall() + this.offset;
  }

  /** The time now, and whether the clock leapt forward since the last call. */
  read(): { at: number; leapt: boolean } {
    const { wall, steady } = this.last;
    this.last = this.look();
    const leap = this.last.wall - wall - (this.last.steady - steady);
    // Nothing but a changed setting moves the clock back, so the time simply goes on.
    if (leap < -LEAP) this.offset -= leap;
    // Forward it may be a changed setting, or the device slept. Only the network can tell.
    const leapt = leap > LEAP;
    if (leapt) this.sure = false;
    return { at: this.last.wall + this.offset, leapt };
  }

  /**
   * Takes the network's time, which came after `waited` milliseconds. Call it right after `read`.
   * Returns by how much this clock was wrong.
   */
  hear(network: number, waited: number): number {
    const { wall, steady } = this.last;
    const before = this.heard;
    this.heard = { network, steady };
    const least = network - wall;
    if (this.offset >= least - SLACK && this.offset <= least + waited + SLACK) {
      this.sure = true;
      return 0;
    }
    // A network that stands still looks like a clock that is ahead. It counts only when it runs at the right speed.
    const alive = before !== null && Math.abs(network - before.network - (steady - before.steady)) < SLACK;
    if (this.offset > least && (this.sure || !alive)) return 0;
    const moved = least + waited / 2 - this.offset;
    this.offset += moved;
    this.sure = true;
    return moved;
  }
}
