import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlowProvider, useReactFlow } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Plus,
  FolderOpen,
  Download,
  Undo2,
  Redo2,
  Search,
  Network,
  FilePlus2,
  Layers3,
  History,
  Check,
} from "lucide-react";
import { catalog, demo, fresh, issue, parse } from "./model";
import { Graph, Icon, usePoint } from "./Map";
import { Inspector, Field } from "./Inspector";
import { useStudio } from "./store";
import "./studio.css";

function Studio() {
  const {
    doc,
    selected,
    select,
    past,
    future,
    undo,
    redo,
    epoch,
    load,
    add,
    commit,
    message,
    error,
  } = useStudio();
  const [filter, search] = useState("");
  const file = useRef<HTMLInputElement>(null),
    area = useRef<HTMLElement>(null);
  const flow = useReactFlow(),
    point = usePoint();
  const count = doc.nodes.reduce((sum, n) => sum + n.connections.length, 0) / 2;
  function create() {
    const r = area.current!.getBoundingClientRect();
    const p = point(r.x + r.width / 2, r.y + r.height / 2);
    search("");
    add(p.x, p.y);
  }
  function save() {
    try {
      const json = JSON.stringify(
        catalog.parse(useStudio.getState().doc),
        null,
        2,
      );
      const url = URL.createObjectURL(
        new Blob([json], { type: "application/json" }),
      );
      const a = document.createElement("a");
      a.download = "broarena-tree.json";
      a.href = url;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      message(issue(e));
    }
  }
  function open(next: typeof doc) {
    if (
      window.confirm(
        "Заменить текущий проект? Сохраните нужные изменения в JSON перед заменой.",
      )
    ) {
      search("");
      load(next);
    }
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (!e.ctrlKey && !e.metaKey) return;
      if (e.code === "KeyS") {
        e.preventDefault();
        if (document.activeElement instanceof HTMLElement)
          document.activeElement.blur();
        save();
        return;
      }
      if (
        e.target instanceof HTMLElement &&
        e.target.closest("input,textarea,select")
      )
        return;
      if (e.code === "KeyZ" || e.code === "KeyY") {
        e.preventDefault();
        if (e.shiftKey || e.code === "KeyY") redo();
        else undo();
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);
  return (
    <>
      <header>
        <div className="brand">
          <Network size={24} />
          <div>
            BroArena<small>Progression Studio</small>
          </div>
        </div>
        <button title="Новый проект" onClick={() => open(fresh())}>
          <FilePlus2 />
          Новый
        </button>
        <button onClick={() => file.current?.click()}>
          <FolderOpen />
          Открыть
        </button>
        <input
          hidden
          type="file"
          ref={file}
          accept=".json,application/json"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            try {
              if (f.size > 16 * 1024 * 1024)
                throw Error("Размер файла превышает 16 МБ");
              open(parse(await f.text()));
            } catch (e) {
              message(issue(e));
            }
          }}
        />
        <div className="spacer" />
        <button
          disabled={!past.length}
          title="Отменить · Ctrl+Z"
          onClick={undo}
        >
          <Undo2 />
        </button>
        <button
          disabled={!future.length}
          title="Повторить · Ctrl+Y"
          onClick={redo}
        >
          <Redo2 />
        </button>
        <button className="primary" title="Ctrl+S" onClick={save}>
          <Download />
          Сохранить JSON
        </button>
      </header>
      <main>
        <aside className="library">
          <div className="sectionHead">
            <b>
              <Layers3 size={15} /> Узлы
            </b>
            <em>{doc.nodes.length}</em>
          </div>
          <div className="search">
            <Search size={15} />
            <input
              placeholder="Поиск по имени или ID"
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <div className="scroll">
            {doc.nodes
              .filter((n) =>
                (n.name + " " + n.id)
                  .toLowerCase()
                  .includes(filter.toLowerCase()),
              )
              .map((n) => (
                <button
                  className={n.domain + (selected === n.id ? " current" : "")}
                  key={n.id}
                  onClick={() => {
                    select(n.id);
                    flow.setCenter(n.position.x * 2.5, n.position.y * 2.5, {
                      zoom: Math.max(0.8, flow.getZoom()),
                      duration: 300,
                    });
                  }}
                >
                  <Icon n={n} />
                  <span>{n.name}</span>
                  {doc.start_node_id === n.id && <small>СТАРТ</small>}
                </button>
              ))}
          </div>
          <section>
            <Field
              title="Версия каталога"
              value={doc.version}
              edit={(version) => commit({ ...doc, version })}
            />
            <button onClick={() => open(demo)}>
              <History />
              Открыть пример
            </button>
          </section>
        </aside>
        <article ref={area}>
          <Graph key={epoch} />
          <div className="canvasHead">
            <div>
              <strong>Древо прогрессии</strong>
              <small>
                {doc.nodes.length} узлов · {count} связей
              </small>
            </div>
            <button className="primary" onClick={create}>
              <Plus />
              Узел
            </button>
          </div>
          <div className="tip">
            Двойной клик — создать узел · Потяните от точки для связи
          </div>
          {error && (
            <button role="alert" onClick={() => message("")}>
              {error} ×
            </button>
          )}
        </article>
        <Inspector />
      </main>
      <footer>
        <span>
          <Check size={13} /> Локальный черновик
        </span>
        <span>Свободная карта · Двойной клик по линии удаляет связь</span>
        <span>STUDIO / 01</span>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <ReactFlowProvider>
    <Studio />
  </ReactFlowProvider>,
);
