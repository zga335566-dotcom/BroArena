import { useLayoutEffect } from "react";
import {
  ReactFlow,
  Handle,
  Position,
  Background,
  ConnectionMode,
  Controls,
  useNodesState,
  type NodeProps,
  type Node,
  type Edge,
} from "@xyflow/react";
import {
  Crown,
  Shield,
  Swords,
  Hammer,
  Sparkles,
  Sword,
  Heart,
  Brain,
  Target,
  Flame,
  Feather,
  Zap,
  Wind,
  Compass,
  TentTree,
  Anvil,
  ShieldCheck,
  BicepsFlexed,
  Axe,
  BookOpen,
  Sun,
  Moon,
  Castle,
  Crosshair,
  HeartPulse,
  type LucideIcon,
} from "lucide-react";
import { useStudio } from "./store";
import type { Skill } from "./model";

const glyphs = new Map<string, LucideIcon>(
  Object.entries({
    core: Crown,
    up1: Sword,
    up2: Swords,
    up3: Zap,
    down1: Shield,
    down2: ShieldCheck,
    down3: HeartPulse,
    might: BicepsFlexed,
    agility: Feather,
    mind: Brain,
    training: Target,
    focus: Crosshair,
    flame: Flame,
    steel: Axe,
    smith: Anvil,
    wind: Wind,
    rune: BookOpen,
    star: Sparkles,
    sun: Sun,
    moon: Moon,
    guard: Castle,
    life: Heart,
    forge: Hammer,
    survival: TentTree,
    scout: Compass,
  }),
);
export function Icon({ n, size = 16 }: { n: Skill; size?: number }) {
  const Glyph =
    glyphs.get(n.id) ??
    {
      combat: Swords,
      defense: Shield,
      utility: Sparkles,
      profession: Hammer,
      weapon: Sword,
    }[n.domain];
  return <Glyph size={size} />;
}
type Talent = Node<{ n: Skill; active: boolean; root: boolean }, "talent">;
function Token({ data }: NodeProps<Talent>) {
  const { n, active, root } = data;
  return (
    <div
      className={[
        "token",
        n.domain,
        root ? "origin" : "",
        active ? "picked" : "",
      ].join(" ")}
      title={n.name}
    >
      <Handle type="target" position={Position.Left} id="in" />
      <Icon n={n} size={30} />
      <Handle type="source" position={Position.Right} id="out" />
      <Handle
        className="anchor"
        type="source"
        position={Position.Bottom}
        id="bottom"
        isConnectable={false}
      />
      <Handle
        className="anchor"
        type="target"
        position={Position.Top}
        id="top"
        isConnectable={false}
      />
      <span>{n.name}</span>
    </div>
  );
}
const nodeTypes = { talent: Token };
const scale = 2.5;
export function Graph() {
  const { doc, selected, select, connect, move, add } = useStudio();
  const screenPoint = usePoint();
  const [nodes, setNodes, onNodesChange] = useNodesState<Talent>([]);
  useLayoutEffect(() => {
    setNodes(
      doc.nodes.map((n) => ({
        id: n.id,
        position: { x: n.position.x * scale, y: n.position.y * scale },
        type: "talent",
        data: {
          n,
          active: selected === n.id,
          root: n.id === doc.start_node_id,
        },
      })),
    );
  }, [doc, selected, setNodes]);
  const lookup = new Map(doc.nodes.map((n) => [n.id, n]));
  const edges: Edge[] = doc.nodes.flatMap((n) =>
    n.connections
      .filter((id) => id > n.id)
      .map((id) => {
        const other = lookup.get(id)!;
        const vertical =
          Math.abs(n.position.y - other.position.y) >
          Math.abs(n.position.x - other.position.x);
        const axis = vertical ? "y" : "x";
        const [a, b] =
          n.position[axis] <= other.position[axis] ? [n, other] : [other, n];
        const lit = [a.id, b.id].includes(selected);
        return {
          id: JSON.stringify([a.id, b.id]),
          type: "straight",
          source: a.id,
          target: b.id,
          sourceHandle: vertical ? "bottom" : "out",
          targetHandle: vertical ? "top" : "in",
          style: {
            stroke: lit ? "#f6bc67" : "#566785",
            strokeWidth: lit ? 4 : 3,
          },
        };
      }),
  );
  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      nodeOrigin={[0.5, 0.5]}
      onNodeClick={(_, n) => select(n.id)}
      onNodeDragStop={(_, n) =>
        move(n.id, n.position.x / scale, n.position.y / scale)
      }
      onConnect={(c) => connect(c.source, c.target)}
      connectionMode={ConnectionMode.Loose}
      onEdgeDoubleClick={(_, edge) => connect(edge.source, edge.target, true)}
      onPaneClick={() => select("")}
      deleteKeyCode={null}
      fitView
      fitViewOptions={{ padding: 0.17, maxZoom: 1 }}
      minZoom={0.02}
      maxZoom={2.5}
      zoomOnDoubleClick={false}
      onDoubleClick={(e) => {
        if (
          !(e.target instanceof Element) ||
          !e.target.classList.contains("react-flow__pane")
        )
          return;
        const p = screenPoint(e.clientX, e.clientY);
        add(p.x, p.y);
      }}
    >
      <Background gap={28} size={1.4} color="#354059" />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}
import { useReactFlow } from "@xyflow/react";
export function usePoint() {
  const flow = useReactFlow();
  return (x: number, y: number) => {
    const p = flow.screenToFlowPosition({ x, y });
    return { x: p.x / scale, y: p.y / scale };
  };
}
