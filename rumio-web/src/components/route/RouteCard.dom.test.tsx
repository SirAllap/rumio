// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { RouteCard } from "./RouteCard";
import type { RouteListItem } from "@/lib/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const route: RouteListItem = {
  id: 7,
  title: "Sierra Loop",
  user: "david",
  activity_type: "hiking",
  difficulty: "moderate",
  route_type: "loop",
  tags: ["dog_friendly", "scenic"],
  distance_km: 0.479,
  elevation_gain_m: 30,
  duration_min: 75,
  thumbnail: null,
  start_point: null,
  likes_count: 4,
  rating_avg: 4.5,
  rating_count: 8,
  created_at: "2024-01-01T00:00:00Z",
};

describe("RouteCard", () => {
  it("renders the title, author and like count", () => {
    render(<RouteCard route={route} />);
    expect(screen.getByText("Sierra Loop")).toBeInTheDocument();
    expect(screen.getByText("david")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
  });

  it("formats distance, elevation and duration", () => {
    render(<RouteCard route={route} />);
    expect(screen.getByText("479 m")).toBeInTheDocument(); // sub-1km distance
    expect(screen.getByText("30 m")).toBeInTheDocument(); // elevation gain
    expect(screen.getByText("1h 15min")).toBeInTheDocument(); // duration
  });

  it("shows human-readable activity and difficulty labels", () => {
    render(<RouteCard route={route} />);
    expect(screen.getByText("Hiking")).toBeInTheDocument();
    expect(screen.getByText("Moderate")).toBeInTheDocument();
  });

  it("links to the route detail page", () => {
    render(<RouteCard route={route} />);
    const cardLink = screen
      .getAllByRole("link")
      .find((el) => el.getAttribute("href") === "/routes/7");
    expect(cardLink).toBeDefined();
  });

  it("exposes the author as a real, separate profile link", () => {
    render(<RouteCard route={route} />);
    const authorLink = screen.getByText("david");
    // #162: the author must be a genuine anchor (not a role="link" span nested
    // inside the card anchor), pointing at the profile.
    expect(authorLink.tagName).toBe("A");
    expect(authorLink).toHaveAttribute("href", "/profile/david");
  });
});
