import { useLayoutEffect, useRef } from "react";

// Measure in the local layout, so scrolling and the drawer's transform do not
// affect the marker. A locale change or a new badge can resize a sibling.
export function SelectionMarker({ selection }: { selection: string | number }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const marker = ref.current;
    const parent = marker?.parentElement;
    const item = parent?.querySelector<HTMLElement>(
      ':scope > [aria-current="page"], :scope > [aria-pressed="true"], :scope > .chosen',
    );
    if (!marker || !parent || !item) {
      return;
    }
    function position() {
      if (item && marker) {
        marker.style.width = `${item.offsetWidth}px`;
        marker.style.height = `${item.offsetHeight}px`;
        marker.style.transform = `translate(${item.offsetLeft}px, ${item.offsetTop}px)`;
      }
    }
    position();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(position);
      observer.observe(parent);
      for (const child of parent.children) {
        if (child !== marker) {
          observer.observe(child);
        }
      }
      return () => observer.disconnect();
    }
  }, [selection]);
  return <div ref={ref} className="selection-marker" aria-hidden="true" />;
}
