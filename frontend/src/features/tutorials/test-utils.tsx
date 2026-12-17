import { afterEach, beforeEach, vi } from 'vitest';

const DEFAULT_RECT = { x: 100, y: 120, width: 160, height: 36 };
const rects = new Map<string, typeof DEFAULT_RECT>();

/** jsdom has no layout, so give `data-tour` anchors a box and everything else none. */
export function setupTutorialLayout(): void {
  beforeEach(() => {
    rects.clear();
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(
      function (this: HTMLElement) {
        const list = this.dataset.tour ? [rectFor(this)] : [];
        return list as unknown as DOMRectList;
      },
    );
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        return rectFor(this);
      },
    );
  });
  afterEach(() => vi.restoreAllMocks());
}

export function setAnchorRect(target: string, rect: typeof DEFAULT_RECT): void {
  rects.set(target, rect);
}

function rectFor(element: HTMLElement): DOMRect {
  const { x, y, width, height } =
    rects.get(element.dataset.tour ?? '') ?? DEFAULT_RECT;
  return new DOMRect(x, y, width, height);
}
