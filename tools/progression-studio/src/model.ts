import { z } from "zod";
import example from "./example.json" with { type: "json" };

export const types = [
  "small",
  "advanced",
  "notable",
  "keystone",
  "mastery",
  "unique",
  "unlock",
] as const;
export const domains = [
  "combat",
  "defense",
  "weapon",
  "profession",
  "utility",
] as const;
export const ops = [
  "flat",
  "increased",
  "more",
  "conversion",
  "unlock",
] as const;
export const categories = [
  "weapon",
  "profession",
  "crafting",
  "building",
  "gardening",
  "specialization",
];
export const stats = [
  "strength",
  "dexterity",
  "intelligence",
  "damage",
  "damage_factor",
  "defense",
  "reach",
  "health",
  "cooldown",
];
const key = z
  .string()
  .min(1)
  .max(128)
  .refine(
    (k) => k.trim() === k && !/[\u0000-\u001f]/.test(k),
    "Некорректный ID",
  );
const keys = z
  .array(key)
  .refine((a) => new Set(a).size === a.length, "Повтор ID");
export const effect = z.strictObject({
  id: key,
  stat: key,
  operation: z.enum(ops),
  value: z.number().optional(),
  target: z.string().optional(),
});
export const skill = z.strictObject({
  id: key,
  name: z.string().trim().min(1),
  description: z.string(),
  type: z.enum(types),
  domain: z.enum(domains),
  subdomain: z.string().optional(),
  position: z.strictObject({ x: z.int(), y: z.int() }),
  connections: keys,
  cost: z.strictObject({
    resource: z.enum(["character", "profession"]),
    amount: z.int().nonnegative(),
  }),
  requirements: z
    .strictObject({
      min_character_level: z.int().nonnegative().optional(),
      required_nodes: keys.optional(),
      required_achievements: keys.optional(),
    })
    .optional(),
  exclusion_groups: keys.optional(),
  effects: z.array(effect),
});
export type Skill = z.infer<typeof skill>;
export type Effect = z.infer<typeof effect>;
export const catalog = z
  .strictObject({
    version: key,
    start_node_id: key,
    nodes: z.array(skill).min(1).max(5000),
  })
  .superRefine((c, ctx) => {
    const ids = new Map(c.nodes.map((n) => [n.id, n]));
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (ids.size !== c.nodes.length) fail("ID узлов должны быть уникальны");
    if (!ids.has(c.start_node_id)) fail("Начальный узел не найден");
    for (const n of c.nodes) {
      for (const k of n.connections)
        if (k === n.id || !ids.get(k)?.connections.includes(n.id))
          fail("Проверьте связь " + n.id + " ↔ " + k);
      for (const k of n.requirements?.required_nodes ?? [])
        if (k === n.id || !ids.has(k))
          fail("Неверная зависимость " + n.id + " → " + k);
      if (new Set(n.effects.map((e) => e.id)).size !== n.effects.length)
        fail("Повтор ID эффекта в " + n.id);
      for (const e of n.effects)
        if (["conversion", "unlock"].includes(e.operation) && !e.target?.trim())
          fail("Не указана цель эффекта " + n.id + " / " + e.id);
    }
  });
export type Catalog = z.infer<typeof catalog>;
export const demo = catalog.parse(example);
export function createSkill(id: string, x: number, y: number): Skill {
  return {
    id,
    name: "Новый узел",
    description: "",
    type: "small",
    domain: "combat",
    connections: [],
    position: { x: Math.round(x), y: Math.round(y) },
    cost: { amount: 1, resource: "character" },
    effects: [],
  };
}
export function fresh(): Catalog {
  return {
    version: "1",
    start_node_id: "core",
    nodes: [
      {
        ...createSkill("core", 0, 0),
        name: "Основа",
        type: "notable",
        cost: { resource: "character", amount: 0 },
      },
    ],
  };
}
export function link(
  c: Catalog,
  a: string,
  b: string,
  remove = false,
): Catalog {
  const from = c.nodes.find((n) => n.id === a);
  if (
    !from ||
    a === b ||
    !c.nodes.some((n) => n.id === b) ||
    from.connections.includes(b) !== remove
  )
    return c;
  return {
    ...c,
    nodes: c.nodes.map((n) => {
      if (n.id !== a && n.id !== b) return n;
      const to = n.id === a ? b : a;
      return {
        ...n,
        connections: remove
          ? n.connections.filter((id) => id !== to)
          : [...n.connections, to],
      };
    }),
  };
}
export function replaceSkill(
  c: Catalog,
  id: string,
  next: Skill | null,
): Catalog {
  if (!c.nodes.some((n) => n.id === id) || (!next && id === c.start_node_id))
    return c;
  if (next && next.id !== id && c.nodes.some((n) => n.id === next.id))
    throw Error("Этот ID уже занят");
  const refs = (list: string[]) =>
    list.flatMap((k) => (k !== id ? [k] : next ? [next.id] : []));
  const nodes = c.nodes
    .filter((n) => n.id !== id || next)
    .map((n) => {
      if (n.id === id && next) return next;
      if (next?.id === id) return n;
      const copy = { ...n, connections: refs(n.connections) };
      if (n.requirements?.required_nodes)
        copy.requirements = {
          ...n.requirements,
          required_nodes: refs(n.requirements.required_nodes),
        };
      return copy;
    });
  return {
    ...c,
    nodes,
    start_node_id: c.start_node_id === id && next ? next.id : c.start_node_id,
  };
}
export function parse(text: string): Catalog {
  return catalog.parse(JSON.parse(text));
}
export function issue(error: unknown) {
  if (error instanceof z.ZodError) {
    const i = error.issues[0];
    return [i.path.join("."), i.message].filter(Boolean).join(" · ");
  }
  return error instanceof SyntaxError
    ? "Не удалось прочитать JSON"
    : error instanceof Error
      ? error.message
      : "Ошибка проекта";
}
