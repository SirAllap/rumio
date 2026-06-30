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

  it("keeps focus (and a working Escape) when onClose identity changes while open", () => {
    // Callers commonly pass an inline onClose; a parent re-render gives it a new
    // identity. The focus trap must not re-run and steal the user's focus.
    const onCloseA = vi.fn();
    const children = (
      <>
        <button>first</button>
        <button>last</button>
      </>
    );
    const { rerender } = render(
      <Dialog open onClose={onCloseA} title="Test">
        {children}
      </Dialog>,
    );
    const panel = document.querySelector('[aria-modal="true"]')!
      .lastElementChild as HTMLElement;
    const items = Array.from(panel.querySelectorAll<HTMLElement>("button"));
    const last = items[items.length - 1];
    last.focus(); // user moved focus into the dialog
    expect(document.activeElement).toBe(last);

    // Parent re-renders while open with a brand-new onClose identity.
    const onCloseB = vi.fn();
    rerender(
      <Dialog open onClose={onCloseB} title="Test">
        {children}
      </Dialog>,
    );

    // Focus is NOT yanked back to the first element...
    expect(document.activeElement).toBe(last);
    // ...and Escape now uses the latest onClose.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCloseB).toHaveBeenCalledTimes(1);
    expect(onCloseA).not.toHaveBeenCalled();
  });
});
