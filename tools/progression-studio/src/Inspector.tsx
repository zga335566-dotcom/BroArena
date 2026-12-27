import { Plus, Trash2, Unlink, X, SlidersHorizontal } from "lucide-react";
import {
  categories,
  domains,
  ops,
  stats,
  types,
  type Skill,
  type Effect,
} from "./model";
import { useStudio } from "./store";
import { Icon } from "./Map";

const labels = {
  small: "Малый",
  advanced: "Продвинутый",
  notable: "Ключевой",
  keystone: "Центральный",
  mastery: "Мастерство",
  unique: "Уникальный",
  unlock: "Разблокировка",
  combat: "Бой",
  defense: "Защита",
  utility: "Поддержка",
  profession: "Профессия",
  weapon: "Оружие",
  character: "Персонаж",
  flat: "Фиксированный",
  increased: "Сложение %",
  more: "Множитель %",
  conversion: "Конвертация",
};
function Choice<T extends keyof typeof labels>({
  title,
  value,
  options,
  edit,
}: {
  title: string;
  value: T;
  options: readonly T[];
  edit: (v: T) => void;
}) {
  return (
    <label>
      {title}
      <select value={value} onChange={(e) => edit(e.target.value as T)}>
        {options.map((k) => (
          <option key={k} value={k}>
            {labels[k]}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Field({
  title,
  value,
  edit,
  list,
  integer = false,
}: {
  title: string;
  value: string | number;
  edit: (v: string) => void;
  list?: string;
  integer?: boolean;
}) {
  return (
    <label>
      {title}
      <input
        key={String(value)}
        defaultValue={value}
        list={list}
        type={typeof value === "number" ? "number" : "text"}
        step={integer ? 1 : "any"}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.currentTarget.value = String(value);
            e.currentTarget.blur();
          }
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        onBlur={(e) => {
          const v = e.target.value.trim();
          if (
            e.target.validity.valid &&
            v !== String(value) &&
            (typeof value !== "number" || v !== "")
          )
            edit(v);
          e.target.value = String(value);
        }}
      />
    </label>
  );
}
function modifiers(op: Effect["operation"], id: string): Effect {
  if (op === "unlock")
    return { id, operation: op, stat: "weapon", target: "new_unlock" };
  if (op === "conversion")
    return { id, operation: op, stat: "physical", value: 0.5, target: "fire" };
  return {
    id,
    operation: op,
    stat: op === "flat" ? "damage" : "damage_factor",
    value: op === "flat" ? 1 : 0.1,
  };
}
const list = (v: string) =>
  v
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
export function Inspector() {
  const { doc, selected, update, remove, connect, select } = useStudio();
  const n = doc.nodes.find((v) => v.id === selected);
  if (!n)
    return (
      <aside className="empty">
        <SlidersHorizontal />
        Выберите узел на карте
      </aside>
    );
  const req = n.requirements ?? {},
    deps = req.required_nodes ?? [],
    root = n.id === doc.start_node_id;
  const change = (k: Partial<NonNullable<Skill["requirements"]>>) =>
    update({ requirements: { ...req, ...k } });
  const name = (id: string) => doc.nodes.find((v) => v.id === id)?.name ?? id;
  function append() {
    if (!n) return;
    let i = 1;
    while (n.effects.some((e) => e.id === "effect_" + i)) i++;
    update({
      effects: [
        ...n.effects,
        modifiers(n.type === "unlock" ? "unlock" : "flat", "effect_" + i),
      ],
    });
  }
  return (
    <aside className="inspector" key={selected}>
      <div className="sectionHead">
        <b>Свойства узла</b>
        <button title="Закрыть свойства" onClick={() => select("")}>
          <X size={16} />
        </button>
      </div>
      <div className="scroll">
        <section>
          <div className={"identity " + n.domain}>
            <i>
              <Icon n={n} size={23} />
            </i>
            <div>
              <strong>{n.name}</strong>
              <small>{root ? "Начальный узел" : labels[n.type]}</small>
            </div>
          </div>
          <Field
            title="Название"
            value={n.name}
            edit={(name) => update({ name })}
          />
          <Field title="ID узла" value={n.id} edit={(id) => update({ id })} />
          <label>
            Описание
            <textarea
              key={n.description}
              defaultValue={n.description}
              onBlur={(e) => {
                if (e.target.value !== n.description)
                  update({ description: e.target.value });
              }}
            />
          </label>
          <div className="pair">
            <Choice
              title="Тип"
              value={n.type}
              options={types}
              edit={(type) => update({ type })}
            />
            <Choice
              title="Область"
              value={n.domain}
              options={domains}
              edit={(domain) => update({ domain })}
            />
          </div>
          <Field
            title="Подобласть"
            value={n.subdomain ?? ""}
            edit={(subdomain) => update({ subdomain })}
          />
          {!root && (
            <div className="pair">
              <Field
                title="Стоимость"
                value={n.cost.amount}
                integer
                edit={(v) => update({ cost: { ...n.cost, amount: Number(v) } })}
              />
              <Choice
                title="Ресурс"
                value={n.cost.resource}
                options={["character", "profession"] as const}
                edit={(resource) => update({ cost: { ...n.cost, resource } })}
              />
            </div>
          )}
        </section>
        <section>
          <div className="line">
            <b>Эффекты · {n.effects.length}</b>
            <button title="Добавить эффект" onClick={append}>
              <Plus size={16} /> Добавить
            </button>
          </div>
          <datalist id="stats">
            {stats.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </datalist>
          <datalist id="categories">
            {categories.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </datalist>
          {n.effects.map((e, i) => {
            const set = (effect: Effect) =>
              update({
                effects: n.effects.map((v, j) => (i === j ? effect : v)),
              });
            const unlock = e.operation === "unlock",
              convert = e.operation === "conversion";
            return (
              <div className="effect" key={e.id}>
                <div className="line">
                  <Field
                    title="ID эффекта"
                    value={e.id}
                    edit={(id) => set({ ...e, id })}
                  />
                  <button
                    title="Удалить эффект"
                    onClick={() =>
                      update({ effects: n.effects.filter((_, j) => j !== i) })
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                <Choice
                  title="Операция"
                  options={ops}
                  value={e.operation}
                  edit={(op) => set(modifiers(op, e.id))}
                />
                <Field
                  title={
                    unlock
                      ? "Категория"
                      : convert
                        ? "Исходный тип"
                        : "Характеристика"
                  }
                  list={unlock ? "categories" : convert ? undefined : "stats"}
                  value={e.stat}
                  edit={(stat) => set({ ...e, stat })}
                />
                {(unlock || convert) && (
                  <Field
                    title={unlock ? "ID разблокировки" : "Целевой тип"}
                    value={e.target ?? ""}
                    edit={(target) => set({ ...e, target })}
                  />
                )}
                {!unlock && (
                  <Field
                    title={
                      e.operation === "flat" ? "Значение" : "Доля (0.1 = 10%)"
                    }
                    value={e.value ?? 0}
                    edit={(v) => set({ ...e, value: Number(v) })}
                  />
                )}
              </div>
            );
          })}
        </section>
        {!root && (
          <section>
            <b>Требования</b>
            <Field
              title="Минимальный уровень"
              integer
              value={req.min_character_level ?? 0}
              edit={(v) => change({ min_character_level: Number(v) })}
            />
            {deps.map((k) => (
              <div className="line" key={k}>
                {name(k)}
                <button
                  title="Убрать требование"
                  onClick={() =>
                    change({ required_nodes: deps.filter((v) => v !== k) })
                  }
                >
                  <X size={14} />
                </button>
              </div>
            ))}
            <select
              aria-label="Необходимые узлы"
              value=""
              onChange={(e) =>
                change({ required_nodes: [...deps, e.target.value] })
              }
            >
              <option disabled value="">
                Добавить требование…
              </option>
              {doc.nodes
                .filter((v) => v !== n && !deps.includes(v.id))
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} · {v.id}
                  </option>
                ))}
            </select>
            <Field
              title="Достижения · ID через запятую"
              value={req.required_achievements?.join(", ") ?? ""}
              edit={(v) => change({ required_achievements: list(v) })}
            />
            <Field
              title="Группы исключения · через запятую"
              value={n.exclusion_groups?.join(", ") ?? ""}
              edit={(v) => update({ exclusion_groups: list(v) })}
            />
          </section>
        )}
        <section>
          <b>Связи · {n.connections.length}</b>
          {n.connections.map((id) => (
            <div key={id} className="line">
              <button onClick={() => select(id)}>{name(id)}</button>
              <button
                title="Разорвать связь"
                onClick={() => connect(n.id, id, true)}
              >
                <Unlink size={15} />
              </button>
            </div>
          ))}
          {!root && (
            <button
              className="danger"
              onClick={() => {
                if (window.confirm("Удалить узел и ссылки на него?")) remove();
              }}
            >
              <Trash2 size={16} />
              Удалить узел
            </button>
          )}
        </section>
      </div>
    </aside>
  );
}
