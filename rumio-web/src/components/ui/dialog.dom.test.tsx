// @vitest-environment jsdom
import { fireEvent, render } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { Dialog } from "./dialog";

// jsdom has no layout engine, so offsetParent is always null and the dialog's
// visibility filter would drop every element. Make it non-null for attached
// nodes so the focus-trap logic is exercised.
let originalOffsetParent: PropertyDescriptor | undefined;
beforeAll(() => {
  originalOffsetParent = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "offsetParent",
  );
  Object.defineProperty(HTMLElement.prototype, "offsetParent", {
    configurable: true,
    get() {
      return this.parentNode;
    },
  });
});
afterAll(() => {
  if (originalOffsetParent)
    Object.defineProperty(HTMLElement.prototype, "offsetParent", originalOffsetParent);
});

function open() {
  const onClose = vi.fn();
  render(
    <Dialog open onClose={onClose} title="Test">
      <button>first</button>
      <button>last</button>
    </Dialog>,
  );
  // The panel is the wrapper's last child (backdrop button is first). Derive
  // the real focusable order — it includes the built-in close (✕) button.
  const panel = document.querySelector('[aria-modal="true"]')!
    .lastElementChild as HTMLElement;
  const items = Array.from(panel.querySelectorAll<HTMLElement>("button"));
  return { onClose, first: items[0], last: items[items.length - 1] };
}

describe("Dialog focus trap", () => {
  it("Escape triggers onClose", () => {
    const { onClose } = open();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Tab on the last focusable wraps to the first", () => {
    const { first, last } = open();
    last.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(first);
  });

  it("Shift+Tab on the first focusable wraps to the last", () => {
    const { first, last } = open();
    first.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
  });
});
