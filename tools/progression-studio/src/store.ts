import { create } from "zustand";
import {
  catalog,
  createSkill,
  demo,
  issue,
  link,
  parse,
  replaceSkill,
  type Catalog,
  type Skill,
} from "./model";
const key = "broarena.studio.v1";
type State = {
  doc: Catalog;
  selected: string;
  past: Catalog[];
  future: Catalog[];
  error: string;
  epoch: number;
  select: (id: string) => void;
  message: (error: string) => void;
  commit: (doc: Catalog, select?: string) => void;
  update: (value: Partial<Skill>) => void;
  add: (x: number, y: number) => void;
  remove: () => void;
  connect: (a: string, b: string, remove?: boolean) => void;
  move: (id: string, x: number, y: number) => void;
  undo: () => void;
  redo: () => void;
  load: (doc: Catalog) => void;
};
function initial() {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return parse(raw);
  } catch {
    return demo;
  }
  return demo;
}
const start = initial();
export const useStudio = create<State>((set, get) => ({
  doc: start,
  selected: start.start_node_id,
  past: [],
  future: [],
  error: "",
  epoch: 0,
  select: (selected) => set({ selected, error: "" }),
  message: (error) => set({ error }),
  commit: (doc, selected = get().selected) => {
    const { past, doc: previous } = get();
    if (doc === previous) return;
    try {
      catalog.parse(doc);
      set({
        doc,
        selected,
        past: [...past.slice(-79), previous],
        future: [],
        error: "",
      });
    } catch (e) {
      get().message(issue(e));
    }
  },
  update: (patch) => {
    const { doc, selected, commit } = get(),
      n = doc.nodes.find((v) => v.id === selected);
    if (!n) return;
    try {
      commit(
        replaceSkill(doc, selected, { ...n, ...patch }),
        patch.id ?? selected,
      );
    } catch (e) {
      get().message(issue(e));
    }
  },
  add: (x, y) => {
    const { doc, commit } = get();
    let i = 1;
    while (doc.nodes.some((n) => n.id === "node_" + i)) i++;
    const n = createSkill("node_" + i, x, y);
    while (
      doc.nodes.some(
        (v) =>
          Math.hypot(v.position.x - n.position.x, v.position.y - n.position.y) <
          48,
      )
    ) {
      n.position.x += 48;
      n.position.y += 48;
    }
    commit({ ...doc, nodes: [...doc.nodes, n] }, n.id);
  },
  remove: () => {
    const { doc, selected, commit } = get();
    commit(replaceSkill(doc, selected, null), doc.start_node_id);
  },
  connect: (a, b, remove) => {
    const { doc, commit } = get();
    commit(link(doc, a, b, remove));
  },
  move: (id, x, y) => {
    const { doc, commit } = get(),
      n = doc.nodes.find((v) => v.id === id);
    if (!n) return;
    const position = { x: Math.round(x), y: Math.round(y) };
    if (n.position.x !== position.x || n.position.y !== position.y)
      commit(replaceSkill(doc, id, { ...n, position }), id);
  },
  undo: () => {
    const { past, doc, future, selected } = get(),
      prev = past.at(-1);
    if (prev)
      set({
        doc: prev,
        past: past.slice(0, -1),
        future: [doc, ...future],
        selected: prev.nodes.some((n) => n.id === selected)
          ? selected
          : prev.start_node_id,
        error: "",
      });
  },
  redo: () => {
    const { past, doc, future, selected } = get(),
      next = future[0];
    if (next)
      set({
        doc: next,
        past: [...past, doc],
        future: future.slice(1),
        selected: next.nodes.some((n) => n.id === selected)
          ? selected
          : next.start_node_id,
        error: "",
      });
  },
  load: (doc) =>
    set({
      doc,
      selected: doc.start_node_id,
      past: [],
      future: [],
      error: "",
      epoch: get().epoch + 1,
    }),
}));
useStudio.subscribe((state, old) => {
  if (old.doc === state.doc) return;
  try {
    localStorage.setItem(key, JSON.stringify(state.doc));
  } catch {
    state.message("Не удалось сохранить черновик. Скачайте JSON.");
  }
});
