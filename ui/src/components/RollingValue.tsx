import { useLayoutEffect, useRef } from "react";

function Digit({ value }: { value: string }) {
  const reel = useRef<HTMLSpanElement>(null);
  const previous = useRef(value);
  useLayoutEffect(() => {
    const node = reel.current;
    const old = previous.current;
    previous.current = value;
    if (
      !node ||
      old === value ||
      globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    // The outgoing digit lives in a pseudo-element, outside the accessible value.
    node.dataset.previous = old;
    const roll = node.animate?.([{ transform: "translateY(100%)" }, { transform: "none" }], {
      duration: 330,
      easing: "cubic-bezier(.2,.8,.2,1)",
    });
    return () => roll?.cancel();
  }, [value]);
  return (
    <span className="digit-clip">
      <span className="digit-reel" ref={reel} data-value={value} />
    </span>
  );
}

export function RollingValue({ value }: { value: string }) {
  if (!/\d/.test(value)) {
    return (
      <span className="value-label" key={value}>
        {value}
      </span>
    );
  }
  return (
    <span className="rolling-value">
      <span className="sr-only">{value}</span>
      <span aria-hidden="true">
        {Array.from(value, (char, index) =>
          /\d/.test(char) ? (
            <Digit key={value.length - index} value={char} />
          ) : (
            <span key={value.length - index} data-symbol={char} />
          ),
        )}
      </span>
    </span>
  );
}
