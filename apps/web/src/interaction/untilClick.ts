/**
 * A tap, kept until whatever it was on has heard about it.
 *
 * A browser says that a finger came up, and then that it was a click, and it is
 * only the second of those that a thing in the world hears. Between the two there
 * can be a picture. Setting off at the first of them, somebody who pressed a torch
 * that was well within reach had taken a quarter of a step towards it by the time
 * it was in their hand.
 */

/** A click that has not come by this many pictures later is not coming. */
const PICTURES = 8;

export class UntilClick {
  private waiting: (() => void) | null = null;
  private frame = 0;

  constructor(private readonly page: Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame'> = window) {}

  /** Does that once the click has been. A second finger's is never a click, and that is done at once. */
  keep(act: () => void, willClick: boolean): void {
    this.settle();
    if (!willClick) {
      act();
      return;
    }
    this.waiting = act;
    this.wait(PICTURES);
  }

  /** The click has been. */
  settle(): void {
    const act = this.waiting;
    this.waiting = null;
    this.page.cancelAnimationFrame(this.frame);
    act?.();
  }

  private wait(more: number): void {
    this.frame = this.page.requestAnimationFrame(() => (more > 1 ? this.wait(more - 1) : this.settle()));
  }
}
