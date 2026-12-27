import { test, expect } from "vitest";
import {
  demo,
  parse,
  link,
  fresh,
  createSkill,
  replaceSkill,
  catalog,
} from "./model";
test("Go catalog round trip", () => {
  expect(demo.nodes).toHaveLength(25);
  expect(parse(JSON.stringify(demo))).toEqual(demo);
});
test("bidirectional, duplicate, self and missing links", () => {
  const c = fresh();
  c.nodes.push(createSkill("n", 7.7, -200));
  const d = link(c, "core", "n");
  expect(d.nodes[1].position.x).toBe(8);
  expect(d.nodes.map((n) => n.connections)).toEqual([["n"], ["core"]]);
  expect(link(d, "n", "core")).toBe(d);
  expect(link(d, "core", "core")).toBe(d);
  expect(link(d, "core", "missing")).toBe(d);
  expect(link(d, "core", "n", true)).toEqual(c);
});
test("rename and delete repair references", () => {
  const n = demo.nodes.find((n) => n.id === "up1")!;
  const d = replaceSkill(demo, n.id, { ...n, id: "hero" });
  expect(
    d.nodes.find((v) => v.id === "up2")?.requirements?.required_nodes,
  ).toEqual(["hero"]);
  expect(catalog.safeParse(replaceSkill(d, "hero", null)).success).toBe(true);
  expect(replaceSkill(d, "core", null)).toBe(d);
  expect(() => replaceSkill(demo, n.id, { ...n, id: "core" })).toThrow();
});
test("reject broken files", () => {
  expect(() => parse("{")).toThrow();
  expect(() => catalog.parse({ ...demo, extra: 1 })).toThrow();
  expect(() =>
    catalog.parse({ ...demo, nodes: demo.nodes.slice(1) }),
  ).toThrow();
  expect(() =>
    catalog.parse({ ...demo, nodes: [...demo.nodes, demo.nodes[0]] }),
  ).toThrow();
});
