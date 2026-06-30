// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { WeatherWidget } from "./WeatherWidget";

describe("WeatherWidget", () => {
  it("shows a fallback when weather is unavailable", () => {
    render(<WeatherWidget weather={null} />);
    expect(
      screen.getByText("Weather forecast unavailable for this location.")
    ).toBeInTheDocument();
  });

  it("renders rounded temperature, windspeed and a description", () => {
    render(
      <WeatherWidget
        weather={{ temperature: 18.7, windspeed: 12.4, weathercode: 3 }}
      />
    );
    expect(screen.getByText("19°C")).toBeInTheDocument();
    expect(screen.getByText("Overcast")).toBeInTheDocument();
    expect(screen.getByText("12 km/h wind")).toBeInTheDocument();
  });
});
