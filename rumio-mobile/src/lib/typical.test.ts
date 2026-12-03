import { describe, expect, it } from "vitest";

import { norm, typicalFor, typicalQuery } from "./typical";

describe("typicalFor", () => {
  it("uses the town's own specialities when it has them", () => {
    const c = typicalFor("Cazorla", "Jaén");
    expect(c).toMatchObject({ place: "Cazorla", local: true });
    expect(c!.items.map((x) => x.name).join(" ")).toMatch(/papajotes/);
    expect(typicalFor("Úbeda", "Jaén")!.items.map((x) => x.name).join(" ")).toMatch(/ochíos/);
    expect(typicalFor("Villaluenga del Rosario", "Cádiz")!.items.map((x) => x.name).join(" ")).toMatch(/payoyo/);
  });
  it("matches without accents or case", () => {
    expect(typicalFor("UBEDA")?.local).toBe(true);
    expect(norm("Úbeda")).toBe("ubeda");
  });
  it("falls back to the province, then the region", () => {
    expect(typicalFor("Pueblo Inventado", "Jaén")).toMatchObject({ place: "Jaén", local: false });
    expect(typicalFor("Cangas de Onís", undefined, "Principado de Asturias")).toMatchObject({ local: false });
    expect(typicalFor("Nowhere", "Nowhereland")).toBeNull();
  });
  it("every Spanish province has something", () => {
    const provinces = ["Álava","Albacete","Alicante","Almería","Asturias","Ávila","Badajoz","Illes Balears","Barcelona","Burgos","Cáceres","Cádiz","Cantabria","Castellón","Ciudad Real","Córdoba","A Coruña","Cuenca","Girona","Granada","Guadalajara","Gipuzkoa","Huelva","Huesca","Jaén","León","Lleida","La Rioja","Lugo","Madrid","Málaga","Murcia","Navarra","Ourense","Palencia","Las Palmas","Pontevedra","Salamanca","Santa Cruz de Tenerife","Segovia","Sevilla","Soria","Tarragona","Teruel","Toledo","Valencia","Valladolid","Bizkaia","Zamora","Zaragoza"];
    expect(provinces).toHaveLength(50);
    for (const p of provinces) expect(typicalFor(undefined, p), p).not.toBeNull();
  });
});

describe("typicalQuery", () => {
  it("asks Google for the thing in your town", () => {
    expect(typicalQuery({ name: "ochíos", kind: "sweet", note: "" }, "Úbeda")).toBe("ochíos en Úbeda");
    expect(typicalQuery({ name: "yemas", kind: "sweet", note: "", search: "yemas Ronda" }, "Ronda")).toBe("yemas Ronda");
    expect(typicalQuery({ name: "x", kind: "dish", note: "" })).toBe("x");
  });
});
