// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { LoginGateProvider, useLoginGate } from "./LoginGate";

// Controllable auth mock shared by the provider and the embedded AuthForm.
const auth = {
  user: null as { username: string } | null,
  login: vi.fn(async () => {
    auth.user = { username: "david" };
  }),
  register: vi.fn(),
};
vi.mock("@/lib/auth", () => ({ useAuth: () => auth }));

// A tiny consumer that gates an action behind requireAuth and records the
// resolved value so we can assert the gate's outcome.
function Consumer({ onResult }: { onResult: (ok: boolean) => void }) {
  const { requireAuth } = useLoginGate();
  return (
    <button
      onClick={async () => onResult(await requireAuth("Log in to do the thing."))}
    >
      gated action
    </button>
  );
}

function setup() {
  const onResult = vi.fn();
  render(
    <LoginGateProvider>
      <Consumer onResult={onResult} />
    </LoginGateProvider>,
  );
  return { onResult };
}

describe("LoginGate", () => {
  it("opens the modal with the contextual message when logged out", () => {
    auth.user = null;
    setup();
    fireEvent.click(screen.getByText("gated action"));
    expect(screen.getByText("Welcome to Rumio")).toBeInTheDocument();
    expect(screen.getByText("Log in to do the thing.")).toBeInTheDocument();
  });

  it("resolves true and closes after a successful login", async () => {
    auth.user = null;
    const { onResult } = setup();
    fireEvent.click(screen.getByText("gated action"));

    fireEvent.change(screen.getByLabelText("Username or email"), {
      target: { value: "david" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "hunter2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));

    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
    expect(screen.queryByText("Welcome to Rumio")).not.toBeInTheDocument();
  });

  it("resolves false when the modal is dismissed", async () => {
    auth.user = null;
    const { onResult } = setup();
    fireEvent.click(screen.getByText("gated action"));

    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
  });

  it("resolves true immediately without a modal when already logged in", async () => {
    auth.user = { username: "david" };
    const { onResult } = setup();
    fireEvent.click(screen.getByText("gated action"));

    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
    expect(screen.queryByText("Welcome to Rumio")).not.toBeInTheDocument();
  });
});
