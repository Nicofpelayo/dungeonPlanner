import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Archive, CirclePlus, DoorOpen, GitBranch, KeyRound, Layers, List, LockKeyhole, Maximize2, Moon, Plus, Redo2, Skull, Sun, Swords, Undo2, X } from 'lucide-react';
import {
  Background,
  getSmoothStepPath,
  ConnectionMode,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type NodeMouseHandler,
  type NodeProps,
  type EdgeProps,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { ConnectionKind, ConnectionOptions, DescriptionTarget, Dungeon, DungeonFeature, EnemyPatrol, FeatureKind, ObjectDescription, Point, RoomNode } from './domain/model';
import { connectionKinds, defaultConnectionOptions } from './domain/model';
import { getClosestConnectionHandles } from './domain/connectionLayout';
import { optimizeRoomLayout } from './domain/layout';
import { createId } from './domain/structure';
import { useDungeonStore } from './store/dungeonStore';
import { downloadDungeon, parseDungeonImport } from './data/importExport';
import { TranslationContext, translate, type Language, type TranslationKey, useTranslation } from './i18n';

type FlowNode = Node<{ label: string; featureIcons: FeatureIconKind[]; patrolColor?: string }>;

type Selection =
  | { type: 'room'; id: string }
  | { type: 'connection'; id: string }
  | { type: 'patrol'; id: string }
  | null;
type CreationTool = 'room' | 'connection' | 'trap' | 'key' | 'door' | 'treasure' | 'patrol' | 'group' | null;
type CreationData = { name: string; composition: string; trapType: 'physical' | 'magical'; trigger: string; effect: string; disarmDc: string; detectionDc: string; lockLabel: string; lockpickDc: string; hitPoints: string; armorClass: string; treasure: string; direction: ConnectionOptions['direction']; kind: ConnectionKind };
const emptyCreationData = (): CreationData => ({ name: '', composition: '', trapType: 'physical', trigger: '', effect: '', disarmDc: '', detectionDc: '', lockLabel: '', lockpickDc: '', hitPoints: '', armorClass: '', treasure: '', direction: 'two-way', kind: 'passage' });

function RoomFlowNode({ data }: NodeProps<FlowNode>) {
  return (
    <div className="room-node">
      <Handle type="source" position={Position.Top} id="top" />
      <Handle type="source" position={Position.Right} id="right" />
      <Handle type="source" position={Position.Bottom} id="bottom" />
      <Handle type="source" position={Position.Left} id="left" />
      <span className="room-node-name">{data.label}</span>
      {(data.featureIcons.length > 0 || data.patrolColor) && <span className="feature-badges" aria-label="Elementos en la sala">{data.featureIcons.map((icon, index) => <FeatureMarker key={`${icon}-${index}`} kind={icon} />)}{data.patrolColor && <Swords className="enemy-start-icon" style={{ backgroundColor: data.patrolColor }} aria-label="Inicio de patrulla enemiga" />}</span>}
    </div>
  );
}

type FeatureIconKind = 'trap' | 'key' | 'door' | 'locked-treasure' | 'treasure';
function featureIconKind(feature: DungeonFeature): FeatureIconKind {
  if (feature.kind === 'trap') return 'trap';
  if (feature.kind === 'key') return 'key';
  if (feature.kind === 'door') return 'door';
  return feature.lockLabel ? 'locked-treasure' : 'treasure';
}
const featureIconLabels: Record<FeatureIconKind, TranslationKey> = {
  trap: 'traps', key: 'keysLayer', door: 'doors', treasure: 'treasuresLayer', 'locked-treasure': 'lockedTreasures',
};

const connectionKindLabels: Record<ConnectionKind, Record<Language, string>> = {
  passage: { es: 'Pasadizo', en: 'Passage' },
  doorway: { es: 'Acceso', en: 'Doorway' },
  stairs: { es: 'Escalera', en: 'Stairs' },
  teleport: { es: 'Teletransporte', en: 'Teleport' },
  secret: { es: 'Pasaje secreto', en: 'Secret passage' },
};

function FeatureMarker({ kind }: { kind: FeatureIconKind }) {
  if (kind === 'trap') return <Skull aria-label="Trampa" />;
  if (kind === 'key') return <KeyRound aria-label="Llave" />;
  if (kind === 'door') return <DoorOpen aria-label="Puerta" />;
  if (kind === 'locked-treasure') return <span className="locked-chest" aria-label="Tesoro cerrado"><Archive /><LockKeyhole /></span>;
  return <Archive aria-label="Tesoro" />;
}

function edgeFeatureGlyph(feature: DungeonFeature): string {
  const kind = featureIconKind(feature);
  return kind === 'door' ? '🚪' : kind === 'trap' ? '☠' : kind === 'key' ? '🔑' : kind === 'locked-treasure' ? '🔒🗃' : '🗃';
}

const nodeTypes = { room: RoomFlowNode };

function PatrolRouteEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<Edge<{ color: string; name?: string }>>) {
  const [path] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  const pathId = `patrol-path-${id}`;
  return <g><path id={pathId} d={path} fill="none" stroke={data?.color ?? '#fb7185'} strokeWidth="2.5" strokeDasharray="5 4" /><text fill={data?.color ?? '#fb7185'} fontSize="15" fontWeight="900"><textPath href={`#${pathId}`} startOffset="35%">➤　➤　➤</textPath></text></g>;
}

const edgeTypes = { 'patrol-route': PatrolRouteEdge };

interface DungeonCanvasProps {
  nodes: FlowNode[];
  edges: Edge[];
  onConnect: (connection: Connection) => void;
  onNodeClick: NodeMouseHandler;
  onEdgeClick: (_: React.MouseEvent, edge: Edge) => void;
  onPaneClick: (position: Point) => void;
  onRoomMove: (roomId: string, position: { x: number; y: number }) => void;
  onCanvasReady: (getCenter: () => Point) => void;
  guidance?: string;
  editingEnabled: boolean;
  connectionEnabled: boolean;
}

function DungeonCanvas({ nodes, edges, onConnect, onNodeClick, onEdgeClick, onPaneClick, onRoomMove, onCanvasReady, guidance, editingEnabled, connectionEnabled }: DungeonCanvasProps) {
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState<FlowNode>(nodes);
  const [flowEdges, setFlowEdges, onEdgesChange] = useEdgesState<Edge>(edges);
  const isDragging = useRef(false);
  const canvasElement = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<ReactFlowInstance<FlowNode, Edge> | null>(null);

  useEffect(() => {
    if (!isDragging.current) setFlowNodes(nodes);
  }, [nodes, setFlowNodes]);

  useEffect(() => {
    if (!isDragging.current) setFlowEdges(edges);
  }, [edges, setFlowEdges]);

  const handleInit = (instance: ReactFlowInstance<FlowNode, Edge>) => {
    instanceRef.current = instance;
    onCanvasReady(() => {
      const bounds = canvasElement.current?.getBoundingClientRect();
      if (!bounds) return { x: 0, y: 0 };
      return instance.screenToFlowPosition({ x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 });
    });
  };

  return (
    <div className="flow-container" ref={canvasElement}>
      {guidance && <p className="route-guidance">{guidance}</p>}
      <ReactFlow
      nodes={flowNodes}
      edges={flowEdges}
      fitView
      minZoom={0.2}
      maxZoom={2}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onConnect={onConnect}
      onNodeClick={onNodeClick}
      onEdgeClick={onEdgeClick}
      onPaneClick={(event) => onPaneClick(instanceRef.current?.screenToFlowPosition({ x: event.clientX, y: event.clientY }) ?? { x: 0, y: 0 })}
      onInit={handleInit}
      onNodeDragStart={() => { isDragging.current = true; }}
      onNodeDragStop={(_, node) => {
        isDragging.current = false;
        onRoomMove(node.id, node.position);
      }}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      connectionMode={ConnectionMode.Loose}
      nodesDraggable={editingEnabled}
      nodesConnectable={connectionEnabled}
      edgesFocusable={editingEnabled}
      deleteKeyCode={null}
      defaultEdgeOptions={{ type: 'smoothstep' }}
      >
        <Background gap={20} size={1} />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable />
      </ReactFlow>
    </div>
  );
}

function ConnectionSettings({
  value,
  onChange,
}: {
  value: ConnectionOptions;
  onChange: (value: ConnectionOptions) => void;
}) {
  const { t } = useTranslation();
  return (
    <fieldset className="connection-settings">
      <legend>{t('newConnection')}</legend>
      <label>
        {t('type')}
        <select value={value.kind} onChange={(event) => onChange({ ...value, kind: event.target.value as ConnectionKind })}>
          {connectionKinds.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
        </select>
      </label>
      <label>
        {t('direction')}
        <select value={value.direction} onChange={(event) => onChange({ ...value, direction: event.target.value as ConnectionOptions['direction'] })}>
          <option value="two-way">{t('twoWay')}</option>
          <option value="one-way">{t('oneWay')}</option>
        </select>
      </label>
    </fieldset>
  );
}

export default function App() {
  const dungeon = useDungeonStore((state) => state.dungeon);
  const isLoading = useDungeonStore((state) => state.isLoading);
  const error = useDungeonStore((state) => state.error);
  const load = useDungeonStore((state) => state.load);
  const addRoom = useDungeonStore((state) => state.addRoom);
  const renameDungeon = useDungeonStore((state) => state.renameDungeon);
  const renameRoom = useDungeonStore((state) => state.renameRoom);
  const moveRoom = useDungeonStore((state) => state.moveRoom);
  const moveRooms = useDungeonStore((state) => state.moveRooms);
  const removeRoom = useDungeonStore((state) => state.removeRoom);
  const addConnection = useDungeonStore((state) => state.addConnection);
  const updateConnection = useDungeonStore((state) => state.updateConnection);
  const reverseConnection = useDungeonStore((state) => state.reverseConnection);
  const removeConnection = useDungeonStore((state) => state.removeConnection);
  const addGroup = useDungeonStore((state) => state.addGroup);
  const removeGroup = useDungeonStore((state) => state.removeGroup);
  const toggleRoomGroup = useDungeonStore((state) => state.toggleRoomGroup);
  const addFeature = useDungeonStore((state) => state.addFeature);
  const updateFeature = useDungeonStore((state) => state.updateFeature);
  const removeFeature = useDungeonStore((state) => state.removeFeature);
  const upsertDescription = useDungeonStore((state) => state.upsertDescription);
  const addPatrol = useDungeonStore((state) => state.addPatrol);
  const updatePatrol = useDungeonStore((state) => state.updatePatrol);
  const removePatrol = useDungeonStore((state) => state.removePatrol);
  const replaceDungeon = useDungeonStore((state) => state.replaceDungeon);
  const undo = useDungeonStore((state) => state.undo);
  const redo = useDungeonStore((state) => state.redo);
  const canUndo = useDungeonStore((state) => state.canUndo);
  const canRedo = useDungeonStore((state) => state.canRedo);
  const [newRoomName, setNewRoomName] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [connectionOptions, setConnectionOptions] = useState<ConnectionOptions>(defaultConnectionOptions);
  const [selection, setSelection] = useState<Selection>(null);
  const [highlightedGroupIds, setHighlightedGroupIds] = useState<Set<string>>(new Set());
  const [highlightedElementKinds, setHighlightedElementKinds] = useState<Set<FeatureIconKind>>(new Set());
  const [highlightedLockLabels, setHighlightedLockLabels] = useState<Set<string>>(new Set());
  const [getCanvasCenter, setCanvasCenter] = useState<(() => Point) | null>(null);
  const [visibleFeatureIcons, setVisibleFeatureIcons] = useState<Record<FeatureIconKind, boolean>>({ trap: true, key: true, door: true, treasure: true, 'locked-treasure': true });
  const [showPatrols, setShowPatrols] = useState(true);
  const [editingRoutePatrolId, setEditingRoutePatrolId] = useState<string | null>(null);
  const [mode, setMode] = useState<'edit' | 'visual'>('edit');
  const [visualWindowRoomIds, setVisualWindowRoomIds] = useState<string[]>([]);
  const [visualWindowFeatureIds, setVisualWindowFeatureIds] = useState<string[]>([]);
  const [expandedImageUrl, setExpandedImageUrl] = useState<string | null>(null);
  const [layoutPositions, setLayoutPositions] = useState<Record<string, Point>>({});
  const [creationTool, setCreationTool] = useState<CreationTool>(null);
  const [connectionStartRoomId, setConnectionStartRoomId] = useState<string | null>(null);
  const [creationDialogTool, setCreationDialogTool] = useState<CreationTool>(null);
  const [creationData, setCreationData] = useState<CreationData>(emptyCreationData);
  const [toast, setToast] = useState<string | null>(null);
  const [toolbarMenuTool, setToolbarMenuTool] = useState<CreationTool>(null);
  const [toolbarMenuPosition, setToolbarMenuPosition] = useState<{ left: number; bottom: number } | null>(null);
  const [isToolbarMenuClosing, setToolbarMenuClosing] = useState(false);
  const toolbarMenuRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLElement>(null);
  const [listTool, setListTool] = useState<CreationTool>(null);
  const [language, setLanguage] = useState<Language>(() => localStorage.getItem('dungeon-planner-language') === 'en' ? 'en' : 'es');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => localStorage.getItem('dungeon-planner-theme') === 'light' ? 'light' : 'dark');
  const [showDocs, setShowDocs] = useState(false);
  const [showJsonDocs, setShowJsonDocs] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);
  const t = useCallback((key: TranslationKey, values?: Record<string, string | number>) => translate(language, key, values), [language]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => { if (event.key === 'Escape') { setToolbarMenuTool(null); setListTool(null); setCreationDialogTool(null); setCreationTool(null); setConnectionStartRoomId(null); setShowJsonDocs(false); setShowDocs(false); setExpandedImageUrl(null); } };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, []);
  useEffect(() => {
    const handleHistoryShortcut = (event: KeyboardEvent) => {
      if (mode === 'visual') return;
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLElement && target.isContentEditable)) return;
      if (event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo(); else undo();
      } else if (event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', handleHistoryShortcut);
    return () => window.removeEventListener('keydown', handleHistoryShortcut);
  }, [mode, redo, undo]);
  const closeToolbarMenu = useCallback(() => {
    if (!toolbarMenuTool || isToolbarMenuClosing) return;
    setToolbarMenuClosing(true);
    window.setTimeout(() => { setToolbarMenuTool(null); setToolbarMenuPosition(null); setToolbarMenuClosing(false); }, 180);
  }, [isToolbarMenuClosing, toolbarMenuTool]);
  const openToolbarMenu = useCallback((tool: CreationTool, event: MouseEvent<HTMLButtonElement>) => {
    if (toolbarMenuTool === tool && !isToolbarMenuClosing) {
      closeToolbarMenu();
      return;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    const position = { left: bounds.left + bounds.width / 2, bottom: window.innerHeight - bounds.top + 8 };
    if (toolbarMenuTool && !isToolbarMenuClosing) {
      setToolbarMenuClosing(true);
      window.setTimeout(() => { setToolbarMenuTool(tool); setToolbarMenuPosition(position); setToolbarMenuClosing(false); }, 180);
      return;
    }
    setToolbarMenuPosition(position); setToolbarMenuTool(tool); setToolbarMenuClosing(false);
  }, [closeToolbarMenu, isToolbarMenuClosing, toolbarMenuTool]);
  useEffect(() => {
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (toolbarMenuRef.current?.contains(target) || toolbarRef.current?.contains(target)) return;
      closeToolbarMenu();
    };
    if (toolbarMenuTool) window.addEventListener('pointerdown', closeOnOutsideClick);
    return () => window.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [closeToolbarMenu, toolbarMenuTool]);
  const notifyAdded = (label: string) => { setToast(t('addedSuccessfully', { label })); window.setTimeout(() => setToast(null), 2400); };

  const highlightedNodeIds = useMemo(() => new Set(dungeon?.layers.structure.nodes.filter((room) => room.groupIds.some((groupId) => highlightedGroupIds.has(groupId)) || dungeon.layers.features.items.some((feature) => {
    if (!highlightedElementKinds.has(featureIconKind(feature))) return false;
    if (feature.placement.kind === 'node') return feature.placement.nodeId === room.id;
    const placement = feature.placement;
    if ('edgeId' in placement) { const edge = dungeon.layers.structure.edges.find((item) => item.id === placement.edgeId); return edge?.sourceNodeId === room.id || edge?.targetNodeId === room.id; }
    return false;
  }) || dungeon.layers.features.items.some((feature) => {
    if ((feature.kind !== 'key' && feature.kind !== 'door' && feature.kind !== 'treasure') || !feature.lockLabel || !highlightedLockLabels.has(feature.lockLabel)) return false;
    if (feature.placement.kind === 'node') return feature.placement.nodeId === room.id;
    const placement = feature.placement;
    if ('edgeId' in placement) { const edge = dungeon.layers.structure.edges.find((item) => item.id === placement.edgeId); return edge?.sourceNodeId === room.id || edge?.targetNodeId === room.id; }
    return false;
  })).map((room) => room.id) ?? []), [dungeon, highlightedElementKinds, highlightedGroupIds, highlightedLockLabels]);

  const isFilteringGroups = highlightedGroupIds.size > 0 || highlightedElementKinds.size > 0 || highlightedLockLabels.size > 0;
  const lockLabels = useMemo(() => [...new Set(dungeon?.layers.features.items.flatMap((feature) => feature.kind === 'key' || feature.kind === 'door' || feature.kind === 'treasure' ? feature.lockLabel ? [feature.lockLabel] : [] : []) ?? [])].sort(), [dungeon]);
  const routeCandidates = useMemo(() => { const patrol = dungeon?.layers.enemies.patrols.find((item) => item.id === editingRoutePatrolId); const result = new Map<string, boolean>(); if (!patrol) return result; const current = patrol.route.at(-1); if (!current) { dungeon?.layers.structure.nodes.forEach((room) => result.set(room.id, false)); return result; } dungeon?.layers.structure.edges.forEach((edge) => { if (edge.sourceNodeId === current) result.set(edge.targetNodeId, false); if (edge.targetNodeId === current) result.set(edge.sourceNodeId, edge.direction === 'one-way'); }); return result; }, [dungeon, editingRoutePatrolId]);

  const nodes = useMemo<FlowNode[]>(() => dungeon?.layers.structure.nodes.map((room) => ({
    id: room.id,
    type: 'room',
    position: layoutPositions[room.id] ?? room.position,
    data: { label: room.name, featureIcons: dungeon.layers.features.items.filter((feature) => feature.placement.kind === 'node' && feature.placement.nodeId === room.id && visibleFeatureIcons[featureIconKind(feature)]).map(featureIconKind), patrolColor: showPatrols ? dungeon.layers.enemies.patrols.find((patrol) => patrol.visible !== false && patrol.route[0] === room.id)?.color : undefined },
    className: editingRoutePatrolId ? routeCandidates.has(room.id) ? routeCandidates.get(room.id) ? 'route-option-reverse' : 'route-option' : 'group-dimmed' : !isFilteringGroups ? undefined : highlightedNodeIds.has(room.id) ? 'group-highlighted' : 'group-dimmed',
  })) ?? [], [dungeon, editingRoutePatrolId, highlightedNodeIds, isFilteringGroups, layoutPositions, routeCandidates, showPatrols, visibleFeatureIcons]);

  const edges = useMemo<Edge[]>(() => dungeon?.layers.structure.edges.map((edge) => {
    const sourceRoom = dungeon.layers.structure.nodes.find((room) => room.id === edge.sourceNodeId);
    const targetRoom = dungeon.layers.structure.nodes.find((room) => room.id === edge.targetNodeId);
    const handles = sourceRoom && targetRoom ? getClosestConnectionHandles(layoutPositions[sourceRoom.id] ?? sourceRoom.position, layoutPositions[targetRoom.id] ?? targetRoom.position) : undefined;
    const isHighlighted = highlightedNodeIds.has(edge.sourceNodeId) || highlightedNodeIds.has(edge.targetNodeId);
    return {
      id: edge.id,
      source: edge.sourceNodeId,
      target: edge.targetNodeId,
      sourceHandle: handles?.sourceHandle,
      targetHandle: handles?.targetHandle,
      label: `${connectionKindLabels[edge.kind]?.[language] ?? edge.kind ?? ''}${edge.direction === 'two-way' ? '  ↔' : '  →'} ${dungeon.layers.features.items.filter((feature) => feature.placement.kind === 'edge' && feature.placement.edgeId === edge.id && visibleFeatureIcons[featureIconKind(feature)]).map(edgeFeatureGlyph).join(' ')}`,
      markerEnd: edge.direction === 'one-way' ? { type: MarkerType.ArrowClosed } : undefined,
      animated: edge.direction === 'one-way',
      className: !isFilteringGroups ? undefined : isHighlighted ? 'group-highlighted' : 'group-dimmed',
    };
  }).concat(showPatrols ? dungeon.layers.enemies.patrols.filter((patrol) => patrol.visible !== false).flatMap((patrol) => patrol.route.slice(1).map((target, index) => { const source = patrol.route[index]; const from = dungeon.layers.structure.nodes.find((room) => room.id === source); const to = dungeon.layers.structure.nodes.find((room) => room.id === target); const handles = from && to ? getClosestConnectionHandles(layoutPositions[from.id] ?? from.position, layoutPositions[to.id] ?? to.position) : undefined; return { id: `patrol-${patrol.id}-${index}`, source, target, sourceHandle: handles?.sourceHandle, targetHandle: handles?.targetHandle, markerEnd: undefined, className: 'patrol-route', type: 'patrol-route', animated: false, label: index === 0 ? `⚔ ${patrol.name}` : '', data: { color: patrol.color, name: patrol.name } }; })) : []) ?? [], [dungeon, highlightedNodeIds, isFilteringGroups, language, layoutPositions, showPatrols, visibleFeatureIcons]);

  const selectedRoom = selection?.type === 'room'
    ? dungeon?.layers.structure.nodes.find((room) => room.id === selection.id)
    : undefined;
  const selectedConnection = selection?.type === 'connection'
    ? dungeon?.layers.structure.edges.find((edge) => edge.id === selection.id)
    : undefined;
  const selectedPatrol = selection?.type === 'patrol' ? dungeon?.layers.enemies.patrols.find((patrol) => patrol.id === selection.id) : undefined;
  const selectedFeatures = dungeon?.layers.features.items.filter((feature) => (
    selection?.type === 'room' && feature.placement.kind === 'node' && feature.placement.nodeId === selection.id
  ) || (
    selection?.type === 'connection' && feature.placement.kind === 'edge' && feature.placement.edgeId === selection.id
  )) ?? [];
  const selectedDescriptionTarget: DescriptionTarget | null = selection?.type === 'room' ? { kind: 'node', nodeId: selection.id } : selection?.type === 'connection' ? { kind: 'edge', edgeId: selection.id } : null;
  const selectedDescription = selectedDescriptionTarget ? dungeon?.layers.descriptions.entries.find((entry) => JSON.stringify(entry.target) === JSON.stringify(selectedDescriptionTarget)) : undefined;

  const visualMode = mode === 'visual';

  const onConnect = useCallback((connection: Connection) => {
    if (visualMode || creationTool !== 'connection') return;
    if (connection.source && connection.target) addConnection(connection.source, connection.target, connectionOptions);
    if (connection.source && connection.target) notifyAdded(t('newConnection'));
    setConnectionStartRoomId(null);
  }, [addConnection, connectionOptions, creationTool, visualMode]);

  const onNodeClick: NodeMouseHandler = useCallback((_, node) => {
    if (visualMode) {
      setVisualWindowRoomIds((current) => current.includes(node.id) ? current : [...current, node.id]);
      return;
    }
    if (editingRoutePatrolId) { const patrol = dungeon?.layers.enemies.patrols.find((item) => item.id === editingRoutePatrolId); const ignoresDirection = routeCandidates.get(node.id); if (patrol && ignoresDirection !== undefined && (!ignoresDirection || window.confirm(t('routeDirectionConfirm')))) updatePatrol({ ...patrol, route: [...patrol.route, node.id] }); return; }
    if (creationTool === 'connection') { if (!connectionStartRoomId) setConnectionStartRoomId(node.id); else if (connectionStartRoomId !== node.id) { addConnection(connectionStartRoomId, node.id, { kind: creationData.kind, direction: creationData.direction }); notifyAdded(t('newConnection')); setConnectionStartRoomId(null); } return; }
    if (creationTool === 'trap' || creationTool === 'key' || creationTool === 'treasure') { const feature = addFeature(creationTool, { kind: 'node', nodeId: node.id }); if (feature) { const next = applyCreationData(feature, creationData); updateFeature(next); notifyAdded(next.name); } setSelection({ type: 'room', id: node.id }); return; }
    setSelection({ type: 'room', id: node.id });
  }, [addConnection, addFeature, connectionStartRoomId, creationData, creationTool, dungeon, editingRoutePatrolId, notifyAdded, routeCandidates, t, updateFeature, updatePatrol, visualMode]);
  const onEdgeClick = useCallback((_: React.MouseEvent, edge: Edge) => { if (visualMode) return; if (creationTool === 'trap' || creationTool === 'door') { const feature = addFeature(creationTool, { kind: 'edge', edgeId: edge.id }); if (feature) { const next = applyCreationData(feature, creationData); updateFeature(next); notifyAdded(next.name); } setSelection({ type: 'connection', id: edge.id }); return; } setSelection({ type: 'connection', id: edge.id }); }, [addFeature, creationData, creationTool, notifyAdded, updateFeature, visualMode]);

  if (isLoading || !dungeon) {
    return <main className="loading">Abriendo tu dungeon…</main>;
  }

  const submitRoom = (event: React.FormEvent) => {
    event.preventDefault();
    if (!newRoomName.trim()) return;
    addRoom(newRoomName, getCanvasCenter?.());
    setNewRoomName('');
  };

  const submitGroup = (event: React.FormEvent) => {
    event.preventDefault();
    if (!newGroupName.trim()) return;
    addGroup(newGroupName);
    setNewGroupName('');
  };

  const importDungeon = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try { await replaceDungeon(parseDungeonImport(JSON.parse(await file.text()))); setLayoutPositions({}); setSelection(null); setEditingRoutePatrolId(null); }
    catch (error) { window.alert(error instanceof Error ? error.message : 'No se pudo importar el archivo.'); }
    finally { event.target.value = ''; }
  };

  const deleteRoom = () => {
    if (!selectedRoom) return;
    const affectedEdges = dungeon.layers.structure.edges.filter((edge) => edge.sourceNodeId === selectedRoom.id || edge.targetNodeId === selectedRoom.id).length;
    if (window.confirm(t('deleteRoomConfirm', { name: selectedRoom.name, count: affectedEdges }))) {
      removeRoom(selectedRoom.id);
      setSelection(null);
    }
  };

  const deleteConnection = () => {
    if (!selectedConnection) return;
    if (window.confirm(t('deleteConnectionConfirm'))) {
      removeConnection(selectedConnection.id);
      setSelection(null);
    }
  };

  const toggleHighlightedGroup = (groupId: string) => {
    setHighlightedGroupIds((current) => {
      const next = new Set(current);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };
  const toggleHighlightedElementKind = (kind: FeatureIconKind) => setHighlightedElementKinds((current) => { const next = new Set(current); if (next.has(kind)) next.delete(kind); else next.add(kind); return next; });
  const toggleHighlightedLockLabel = (label: string) => setHighlightedLockLabels((current) => { const next = new Set(current); if (next.has(label)) next.delete(label); else next.add(label); return next; });

  const toggleMode = () => {
    if (!visualMode && editingRoutePatrolId) {
      window.alert(t('finishRouteFirst'));
      return;
    }
    setSelection(null);
    setCreationTool(null); setConnectionStartRoomId(null);
    setMode((current) => current === 'edit' ? 'visual' : 'edit');
  };
  const optimizeLayout = () => {
    const positions = optimizeRoomLayout(dungeon.layers.structure.nodes, dungeon.layers.structure.edges);
    setLayoutPositions({});
    moveRooms(positions);
  };
  const activateTool = (tool: CreationTool) => {
    if (creationTool === tool) { setCreationTool(null); setConnectionStartRoomId(null); return; }
    setCreationData(emptyCreationData()); setCreationDialogTool(tool);
  };
  const confirmCreation = () => {
    if (!creationDialogTool) return;
    if (creationDialogTool === 'patrol') { const patrol = addPatrol(); if (patrol) { const composition = creationData.composition.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => { const match = line.match(/^(\d+)\s*[x×]\s*(.+)$/i); return { id: createId(), quantity: match ? Math.max(1, Number(match[1])) : 1, enemyName: (match?.[2] ?? line).trim() }; }); updatePatrol({ ...patrol, name: creationData.name || patrol.name, composition }); notifyAdded(creationData.name || patrol.name); } }
    else if (creationDialogTool === 'group') { if (creationData.name.trim()) { addGroup(creationData.name); notifyAdded(creationData.name); } }
    else { setConnectionStartRoomId(null); setCreationTool(creationDialogTool); }
    setCreationDialogTool(null);
  };

  return (
    <TranslationContext.Provider value={{ language, t }}>
    <main className="app-shell" data-theme={theme}>
      <header className="topbar">
        <div>
          <p className="eyebrow">DUNGEON PLANNER</p>
          <input className="dungeon-title" aria-label={t('dungeonName')} value={dungeon.name} disabled={visualMode} onChange={(event) => renameDungeon(event.target.value)} />
        </div>
        <p className="save-status">{error ?? t('saved')}</p>
        <div className="feature-buttons"><label className="language-picker">{t('language')}<select value={language} onChange={(event) => { const next = event.target.value as Language; setLanguage(next); localStorage.setItem('dungeon-planner-language', next); }}><option value="es">ES</option><option value="en">EN</option></select></label><button className="theme-switch" type="button" role="switch" aria-checked={theme === 'light'} aria-label={language === 'es' ? 'Cambiar tema' : 'Change theme'} title={language === 'es' ? (theme === 'dark' ? 'Cambiar a modo día' : 'Cambiar a modo oscuro') : (theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode')} onClick={() => { const next = theme === 'dark' ? 'light' : 'dark'; setTheme(next); localStorage.setItem('dungeon-planner-theme', next); }}><Moon aria-hidden="true" /><span className="theme-switch-thumb" /><Sun aria-hidden="true" /></button><button className="secondary-button icon-button" type="button" disabled={visualMode || !canUndo} onClick={undo} title={language === 'es' ? 'Deshacer (Ctrl/Cmd + Z)' : 'Undo (Ctrl/Cmd + Z)'} aria-label={language === 'es' ? 'Deshacer' : 'Undo'}><Undo2 /></button><button className="secondary-button icon-button" type="button" disabled={visualMode || !canRedo} onClick={redo} title={language === 'es' ? 'Rehacer (Ctrl/Cmd + Shift + Z)' : 'Redo (Ctrl/Cmd + Shift + Z)'} aria-label={language === 'es' ? 'Rehacer' : 'Redo'}><Redo2 /></button><button className="secondary-button" type="button" onClick={() => setShowDocs(true)}>{language === 'es' ? 'Docs' : 'Docs'}</button><button className="secondary-button" type="button" onClick={() => downloadDungeon(dungeon)}>{t('exportJson')}</button><button className="secondary-button" type="button" disabled={visualMode} onClick={() => importInput.current?.click()}>{t('importJson')}</button><button className="secondary-button" type="button" disabled={visualMode} onClick={optimizeLayout}>{t('optimizeLayout')}</button><button type="button" onClick={toggleMode}>{visualMode ? t('editMode') : t('visualMode')}</button><input ref={importInput} className="sr-only" type="file" accept="application/json,.json" onChange={importDungeon} /></div>
      </header>
      {showDocs && <DocumentationDialog language={language} onClose={() => { setShowDocs(false); setShowJsonDocs(false); }} onShowJson={() => setShowJsonDocs(true)} />}
      {showJsonDocs && <JsonModelDialog language={language} onClose={() => setShowJsonDocs(false)} />}

      <aside className="sidebar tools-panel" aria-label="Herramientas del dungeon">
        <fieldset className="mode-controls">
        <section className="toolbar-replaced">
          <h2>{t('rooms')}</h2>
          <form onSubmit={submitRoom}>
            <label className="sr-only" htmlFor="room-name">{t('roomName')}</label>
            <input id="room-name" value={newRoomName} onChange={(event) => setNewRoomName(event.target.value)} placeholder={t('roomPlaceholder')} />
            <button type="submit">{t('addRoom')}</button>
          </form>
          <p className="hint">{t('roomHint')}</p>
        </section>

        <ConnectionSettings value={connectionOptions} onChange={setConnectionOptions} />

        <section>
          <h2>{language === 'es' ? 'Visibilidad' : 'Visibility'}</h2>
          {(Object.keys(featureIconLabels) as FeatureIconKind[]).map((kind) => <label key={kind} className="check-label"><input type="checkbox" checked={visibleFeatureIcons[kind]} onChange={(event) => setVisibleFeatureIcons((current) => ({ ...current, [kind]: event.target.checked }))} /><FeatureMarker kind={kind} /> {t(featureIconLabels[kind])}</label>)}
        </section>

        <section className="toolbar-replaced"><h2>{t('patrols')}</h2><button type="button" onClick={() => { addPatrol(); }}>{t('addPatrol')}</button>{dungeon.layers.enemies.patrols.map((patrol) => <button className="patrol-item" style={{ backgroundColor: patrol.color }} key={patrol.id} type="button" onClick={() => setSelection({ type: 'patrol', id: patrol.id })}>{patrol.name}</button>)}</section>

        <section>
          <h2>{language === 'es' ? 'Resaltar' : 'Highlights'}</h2>
          <form className="toolbar-replaced" onSubmit={submitGroup}>
            <label className="sr-only" htmlFor="group-name">{t('name')}</label>
            <input id="group-name" value={newGroupName} onChange={(event) => setNewGroupName(event.target.value)} placeholder={t('groupPlaceholder')} />
            <button type="submit">{t('addGroup')}</button>
          </form>
          {dungeon.layers.structure.groups.length > 0 && (
            <fieldset className="group-highlight-selector">
              <legend>{t('highlightGroups')}</legend>
              {dungeon.layers.structure.groups.map((group) => (
                <label key={group.id} className="check-label">
                  <input type="checkbox" checked={highlightedGroupIds.has(group.id)} onChange={() => toggleHighlightedGroup(group.id)} />
                  {group.name}
                </label>
              ))}
              {isFilteringGroups && <button className="secondary-button" type="button" onClick={() => setHighlightedGroupIds(new Set())}>{t('clearHighlight')}</button>}
            </fieldset>
          )}
          <fieldset className="group-highlight-selector">
            <legend>{t('layers')}</legend>
            {(Object.keys(featureIconLabels) as FeatureIconKind[]).map((kind) => <label key={kind} className="check-label"><input type="checkbox" checked={highlightedElementKinds.has(kind)} onChange={() => toggleHighlightedElementKind(kind)} /><FeatureMarker kind={kind} /> {t(featureIconLabels[kind])}</label>)}
            {highlightedElementKinds.size > 0 && <button className="secondary-button" type="button" onClick={() => setHighlightedElementKinds(new Set())}>{t('clearHighlight')}</button>}
          </fieldset>
          <fieldset className="group-highlight-selector">
            <legend>{t('patrols')}</legend>
            {dungeon.layers.enemies.patrols.length === 0 ? <p className="hint">{t('noElements')}</p> : <><label className="check-label"><input type="checkbox" checked={dungeon.layers.enemies.patrols.every((patrol) => patrol.visible !== false)} onChange={(event) => dungeon.layers.enemies.patrols.forEach((patrol) => updatePatrol({ ...patrol, visible: event.target.checked }))} />{language === 'es' ? 'Todas' : 'All'}</label>{dungeon.layers.enemies.patrols.map((patrol) => <label key={patrol.id} className="check-label"><input type="checkbox" checked={patrol.visible !== false} onChange={(event) => updatePatrol({ ...patrol, visible: event.target.checked })} /><span className="patrol-color-dot" style={{ backgroundColor: patrol.color }} />{patrol.name}</label>)}</>}
          </fieldset>
          {lockLabels.length > 0 && <fieldset className="group-highlight-selector"><legend>{language === 'es' ? 'Llaves' : 'Keys'}</legend>{lockLabels.map((label) => <label key={label} className="check-label"><input type="checkbox" checked={highlightedLockLabels.has(label)} onChange={() => toggleHighlightedLockLabel(label)} /><KeyRound />{label}</label>)}{highlightedLockLabels.size > 0 && <button className="secondary-button" type="button" onClick={() => setHighlightedLockLabels(new Set())}>{t('clearHighlight')}</button>}</fieldset>}
        </section>
        </fieldset>
        {visualMode && <p className="hint visual-mode-hint">{t('visualHint')}</p>}
      </aside>

      <section className="canvas-panel" aria-label="Grafo del dungeon">
        <DungeonCanvas
          nodes={nodes}
          edges={edges}
          onConnect={onConnect}
          onNodeClick={onNodeClick}
          onEdgeClick={onEdgeClick}
          onPaneClick={(position) => { if (visualMode) return; if (creationTool === 'room') { const name = creationData.name || t('newRoom'); addRoom(name, position); notifyAdded(name); return; } setSelection(null); }}
          onRoomMove={(roomId, position) => { setLayoutPositions((current) => { const next = { ...current }; delete next[roomId]; return next; }); moveRoom(roomId, position); }}
          onCanvasReady={(getCenter) => setCanvasCenter(() => getCenter)}
          guidance={editingRoutePatrolId ? (selectedPatrol?.route.length ? t('routeContinue') : t('routeStart')) : creationTool === 'room' ? t('placeRoom') : creationTool === 'connection' ? (connectionStartRoomId ? t('selectConnectionTarget') : t('selectConnectionStart')) : creationTool === 'trap' ? t('placeTrap') : creationTool === 'key' ? t('placeKey') : creationTool === 'door' ? t('placeDoor') : creationTool === 'treasure' ? t('placeTreasure') : undefined}
          editingEnabled={!visualMode && !editingRoutePatrolId && !creationTool}
          connectionEnabled={!visualMode && !editingRoutePatrolId && creationTool === 'connection'}
        />
        {visualMode && <div className="visual-windows" aria-live="polite">{visualWindowRoomIds.map((roomId) => {
          const room = dungeon.layers.structure.nodes.find((item) => item.id === roomId);
          return room && <VisualRoomWindow key={room.id} room={room} dungeon={dungeon} onOpenRoom={(targetRoomId) => setVisualWindowRoomIds((current) => current.includes(targetRoomId) ? current : [...current, targetRoomId])} onOpenFeature={(featureId) => setVisualWindowFeatureIds((current) => current.includes(featureId) ? current : [...current, featureId])} onExpandImage={setExpandedImageUrl} onClose={() => setVisualWindowRoomIds((current) => current.filter((id) => id !== room.id))} />;
        })}{visualWindowFeatureIds.map((featureId) => {
          const feature = dungeon.layers.features.items.find((item) => item.id === featureId);
          return feature && <VisualFeatureWindow key={feature.id} feature={feature} dungeon={dungeon} onExpandImage={setExpandedImageUrl} onClose={() => setVisualWindowFeatureIds((current) => current.filter((id) => id !== feature.id))} />;
        })}</div>}
        {expandedImageUrl && <ExpandedImageDialog imageUrl={expandedImageUrl} onClose={() => setExpandedImageUrl(null)} />}
      </section>

      <aside className="sidebar inspector-panel" aria-label="Inspector">
        <h2>{t('inspector')}</h2>
        {visualMode ? <p className="empty-state">{t('visualInspector')}</p> : !selection && <p className="empty-state">{t('selectToEdit')}</p>}

        {!visualMode && selectedRoom && (
          <section>
            <label>
              {t('roomName')}
              <input value={selectedRoom.name} onChange={(event) => renameRoom(selectedRoom.id, event.target.value)} />
            </label>
            <fieldset className="group-selector">
              <legend>{t('groups')}</legend>
              {dungeon.layers.structure.groups.length === 0 && <p className="hint">{t('addGroup')}</p>}
              {dungeon.layers.structure.groups.map((group) => (
                <label key={group.id} className="check-label">
                  <input type="checkbox" checked={selectedRoom.groupIds.includes(group.id)} onChange={() => toggleRoomGroup(selectedRoom.id, group.id)} />
                  {group.name}
                </label>
              ))}
            </fieldset>
            <DescriptionEditor key={`node-${selectedRoom.id}`} description={selectedDescription} onSave={(markdown, imageUrl) => upsertDescription({ kind: 'node', nodeId: selectedRoom.id }, markdown, imageUrl)} />
            <FeatureControls kinds={['trap', 'key', 'treasure']} onAdd={(kind) => addFeature(kind, { kind: 'node', nodeId: selectedRoom.id })} features={selectedFeatures} onUpdate={updateFeature} onRemove={removeFeature} onDescriptionSave={(featureId, markdown, imageUrl) => upsertDescription({ kind: 'feature', featureId }, markdown, imageUrl)} descriptions={dungeon.layers.descriptions.entries} />
            <button className="danger" type="button" onClick={deleteRoom}>{t('deleteRoom')}</button>
          </section>
        )}

        {!visualMode && selectedConnection && (
          <section>
            <label>
              {t('type')}
              <select value={selectedConnection.kind} onChange={(event) => updateConnection(selectedConnection.id, { direction: selectedConnection.direction, kind: event.target.value as ConnectionKind })}>
                {connectionKinds.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
              </select>
            </label>
            <label>
              {t('direction')}
              <select value={selectedConnection.direction} onChange={(event) => updateConnection(selectedConnection.id, { direction: event.target.value as ConnectionOptions['direction'], kind: selectedConnection.kind })}>
                <option value="two-way">{t('twoWay')}</option>
                <option value="one-way">{t('oneWay')}</option>
              </select>
            </label>
            <DescriptionEditor key={`edge-${selectedConnection.id}`} description={selectedDescription} onSave={(markdown, imageUrl) => upsertDescription({ kind: 'edge', edgeId: selectedConnection.id }, markdown, imageUrl)} />
            <FeatureControls kinds={['trap', 'door']} onAdd={(kind) => addFeature(kind, { kind: 'edge', edgeId: selectedConnection.id })} features={selectedFeatures} onUpdate={updateFeature} onRemove={removeFeature} onDescriptionSave={(featureId, markdown, imageUrl) => upsertDescription({ kind: 'feature', featureId }, markdown, imageUrl)} descriptions={dungeon.layers.descriptions.entries} />
            {selectedConnection.direction === 'one-way' && (
              <button className="secondary-button" type="button" onClick={() => reverseConnection(selectedConnection.id)}>
                {t('invertDirection')}
              </button>
            )}
            <button className="danger" type="button" onClick={deleteConnection}>{t('deleteConnection')}</button>
          </section>
        )}
        {!visualMode && selectedPatrol && <PatrolEditor patrol={selectedPatrol} onUpdate={updatePatrol} onRemove={() => { if (window.confirm(t('deletePatrolConfirm', { name: selectedPatrol.name }))) { removePatrol(selectedPatrol.id); setEditingRoutePatrolId(null); setSelection(null); } }} onEditRoute={() => { updatePatrol({ ...selectedPatrol, route: [] }); setEditingRoutePatrolId(selectedPatrol.id); }} onCancelRoute={() => { updatePatrol({ ...selectedPatrol, route: [] }); setEditingRoutePatrolId(null); }} onCloseRoute={() => { updatePatrol({ ...selectedPatrol, route: [...selectedPatrol.route, selectedPatrol.route[0]] }); setEditingRoutePatrolId(null); }} editing={editingRoutePatrolId === selectedPatrol.id} visible={showPatrols} rooms={dungeon.layers.structure.nodes} edges={dungeon.layers.structure.edges} />}
      </aside>
      {!visualMode && !editingRoutePatrolId && <nav className="creation-toolbar" ref={toolbarRef} aria-label={t('creationToolbar')}>
        <ToolButton tool="room" activeTool={creationTool} onClick={openToolbarMenu} label={t('addRoom')} icon={<CirclePlus />} />
        <ToolButton tool="connection" activeTool={creationTool} onClick={openToolbarMenu} label={t('newConnection')} icon={<GitBranch />} />
        <span className="toolbar-divider" />
        <ToolButton tool="trap" activeTool={creationTool} onClick={openToolbarMenu} label={t('trap')} icon={<Skull />} />
        <ToolButton tool="key" activeTool={creationTool} onClick={openToolbarMenu} label={t('key')} icon={<KeyRound />} />
        <ToolButton tool="door" activeTool={creationTool} onClick={openToolbarMenu} label={t('door')} icon={<DoorOpen />} />
        <ToolButton tool="treasure" activeTool={creationTool} onClick={openToolbarMenu} label={t('treasure')} icon={<Archive />} />
        <span className="toolbar-divider" />
        <ToolButton tool="patrol" activeTool={creationTool} onClick={openToolbarMenu} label={t('addPatrol')} icon={<Swords />} />
        <ToolButton tool="group" activeTool={creationTool} onClick={openToolbarMenu} label={t('addGroup')} icon={<Layers />} />
      </nav>}
      {toolbarMenuTool && toolbarMenuPosition && <div ref={toolbarMenuRef} className={`toolbar-menu ${isToolbarMenuClosing ? 'closing' : ''}`} style={toolbarMenuPosition} role="menu"><button className="toolbar-menu-button" type="button" title={t('create')} aria-label={t('create')} onClick={() => { activateTool(toolbarMenuTool); closeToolbarMenu(); }}><span className="menu-icon-combo">{toolIcon(toolbarMenuTool)}<Plus /></span></button><button className="toolbar-menu-button" type="button" title={t('list')} aria-label={t('list')} onClick={() => { setListTool(toolbarMenuTool); closeToolbarMenu(); }}><span className="menu-icon-combo">{toolIcon(toolbarMenuTool)}<List /></span></button></div>}
      {listTool && <ElementList tool={listTool} dungeon={dungeon} onClose={() => setListTool(null)} onEdit={(tool, id) => { if (tool === 'room') setSelection({ type: 'room', id }); else if (tool === 'connection') setSelection({ type: 'connection', id }); else if (tool === 'patrol') setSelection({ type: 'patrol', id }); setListTool(null); }} onDelete={(tool, id) => { if (!window.confirm(t('deleteElementConfirm', { name: id }))) return; if (tool === 'room') removeRoom(id); else if (tool === 'connection') removeConnection(id); else if (tool === 'patrol') removePatrol(id); else if (tool === 'group') removeGroup(id); else removeFeature(id); }} onCopy={(tool, id) => { const feature = dungeon.layers.features.items.find((item) => item.id === id); const room = dungeon.layers.structure.nodes.find((item) => item.id === id); const edge = dungeon.layers.structure.edges.find((item) => item.id === id); const patrol = dungeon.layers.enemies.patrols.find((item) => item.id === id); const group = dungeon.layers.structure.groups.find((item) => item.id === id); if (feature) { setCreationData(featureToCreationData(feature)); setCreationTool(tool); } else if (room) { setCreationData({ ...emptyCreationData(), name: room.name }); setCreationTool('room'); } else if (edge) { setCreationData({ ...emptyCreationData(), kind: edge.kind, direction: edge.direction }); setCreationTool('connection'); } else if (patrol) { const copy = addPatrol(); if (copy) updatePatrol({ ...patrol, id: copy.id, name: `${patrol.name} (copy)`, composition: patrol.composition.map((entry) => ({ ...entry, id: createId() })) }); } else if (group) { const base = `${group.name} (copy)`; let name = base; let suffix = 2; while (dungeon.layers.structure.groups.some((item) => item.name === name)) { name = `${base} ${suffix}`; suffix += 1; } addGroup(name); } setListTool(null); }} />}
      {creationDialogTool && <CreationDialog tool={creationDialogTool} data={creationData} onChange={setCreationData} onCancel={() => setCreationDialogTool(null)} onConfirm={confirmCreation} />}
      {toast && <p className="creation-toast" role="status">{toast}</p>}
    </main>
    </TranslationContext.Provider>
  );
}

function ToolButton({ tool, activeTool, onClick, label, icon }: { tool: Exclude<CreationTool, null>; activeTool: CreationTool; onClick: (tool: CreationTool, event: MouseEvent<HTMLButtonElement>) => void; label: string; icon: ReactNode }) {
  return <button className={`tool-button ${activeTool === tool ? 'active' : ''}`} type="button" onClick={(event) => onClick(tool, event)} aria-pressed={activeTool === tool} title={label}>{icon}<span>{label}</span></button>;
}

function toolIcon(tool: Exclude<CreationTool, null>): ReactNode {
  if (tool === 'room') return <CirclePlus />;
  if (tool === 'connection') return <GitBranch />;
  if (tool === 'trap') return <Skull />;
  if (tool === 'key') return <KeyRound />;
  if (tool === 'door') return <DoorOpen />;
  if (tool === 'treasure') return <Archive />;
  if (tool === 'patrol') return <Swords />;
  return <Layers />;
}

function ElementList({ tool, dungeon, onClose, onEdit, onDelete, onCopy }: { tool: Exclude<CreationTool, null>; dungeon: Dungeon; onClose: () => void; onEdit: (tool: Exclude<CreationTool, null>, id: string) => void; onDelete: (tool: Exclude<CreationTool, null>, id: string) => void; onCopy: (tool: Exclude<CreationTool, null>, id: string) => void }) {
  const { t, language } = useTranslation();
  const [editingFeatureId, setEditingFeatureId] = useState<string | null>(null);
  const updateFeature = useDungeonStore((state) => state.updateFeature);
  const removeFeature = useDungeonStore((state) => state.removeFeature);
  const upsertDescription = useDungeonStore((state) => state.upsertDescription);
  const roomName = (id: string) => dungeon.layers.structure.nodes.find((room) => room.id === id)?.name ?? t('deletedRoom');
  const edgeName = (id: string) => { const edge = dungeon.layers.structure.edges.find((item) => item.id === id); return edge ? `${roomName(edge.sourceNodeId)} ↔ ${roomName(edge.targetNodeId)}` : t('deletedRoom'); };
  const items = tool === 'room' ? dungeon.layers.structure.nodes.map((item) => ({ id: item.id, name: item.name, location: '' })) : tool === 'connection' ? dungeon.layers.structure.edges.map((item) => ({ id: item.id, name: item.kind, location: `${roomName(item.sourceNodeId)} ↔ ${roomName(item.targetNodeId)}` })) : tool === 'patrol' ? dungeon.layers.enemies.patrols.map((item) => ({ id: item.id, name: item.name, location: item.route[0] ? roomName(item.route[0]) : t('chooseStart') })) : tool === 'group' ? dungeon.layers.structure.groups.map((item) => ({ id: item.id, name: item.name, location: '' })) : dungeon.layers.features.items.filter((item) => item.kind === tool).map((item) => ({ id: item.id, name: item.name, location: item.placement.kind === 'node' ? roomName(item.placement.nodeId) : item.placement.kind === 'edge' ? edgeName(item.placement.edgeId) : '' }));
  const label = tool === 'room' ? t('rooms') : tool === 'connection' ? t('newConnection') : tool === 'patrol' ? t('patrols') : tool === 'group' ? t('groups') : tool === 'trap' ? t('traps') : tool === 'key' ? t('keys') : tool === 'door' ? t('doors') : t('treasures');
  const editingFeature = dungeon.layers.features.items.find((item) => item.id === editingFeatureId);
  return <><div className="creation-modal-backdrop"><section className="creation-modal"><h2>{language === 'es' ? `Lista de ${label}` : `${label} List`}</h2>{items.length ? <ul className="visual-list element-list">{items.map((item) => <li key={item.id}><button type="button" className="room-link feature-link" onClick={() => tool === 'trap' || tool === 'key' || tool === 'door' || tool === 'treasure' ? setEditingFeatureId(item.id) : onEdit(tool, item.id)}>{item.name}</button>{item.location && <small>{item.location}</small>}<span className="list-actions"><button type="button" className="secondary-button" onClick={() => onCopy(tool, item.id)}>{language === 'es' ? 'Copiar' : 'Copy'}</button><button type="button" className="danger" onClick={() => onDelete(tool, item.id)}>{language === 'es' ? 'Eliminar' : 'Delete'}</button></span></li>)}</ul> : <p className="hint">{t('noElements')}</p>}<button type="button" onClick={onClose}>{t('close')}</button></section></div>{editingFeature && <div className="creation-modal-backdrop"><section className="creation-modal editor-modal"><button className="window-close" type="button" onClick={() => setEditingFeatureId(null)}><X /></button><FeatureEditor feature={editingFeature} onUpdate={updateFeature} onRemove={(id) => { removeFeature(id); setEditingFeatureId(null); }} description={dungeon.layers.descriptions.entries.find((entry) => entry.target.kind === 'feature' && entry.target.featureId === editingFeature.id)} onDescriptionSave={(featureId, markdown, imageUrl) => upsertDescription({ kind: 'feature', featureId }, markdown, imageUrl)} /></section></div>}</>;
}

function CreationDialog({ tool, data, onChange, onCancel, onConfirm }: { tool: Exclude<CreationTool, null>; data: CreationData; onChange: (data: CreationData) => void; onCancel: () => void; onConfirm: () => void }) {
  const { t } = useTranslation(); const set = <K extends keyof CreationData>(key: K, value: CreationData[K]) => onChange({ ...data, [key]: value }); const numeric = (key: 'disarmDc' | 'detectionDc' | 'lockpickDc' | 'hitPoints' | 'armorClass') => <label>{t(key)}<input type="number" min="1" value={data[key]} onChange={(event) => set(key, event.target.value)} /></label>;
  const title = tool === 'room' ? t('rooms') : tool === 'connection' ? t('newConnection') : tool === 'trap' ? t('trap') : tool === 'key' ? t('key') : tool === 'door' ? t('door') : tool === 'treasure' ? t('treasure') : tool === 'patrol' ? t('patrol') : t('groups');
  return <div className="creation-modal-backdrop" role="presentation"><form className="creation-modal" onSubmit={(event) => { event.preventDefault(); onConfirm(); }}><h2>{title}</h2><p className="hint">{t('creationDialogHint')}</p><label>{t('name')}<input autoFocus value={data.name} onChange={(event) => set('name', event.target.value)} /></label>
    {tool === 'patrol' && <label>{t('composition')}<textarea value={data.composition} onChange={(event) => set('composition', event.target.value)} placeholder={'2 × Goblin\n1 × Hobgoblin'} /><small className="hint">2 × Goblin, una línea por tipo.</small></label>}
    {tool === 'connection' && <><label>{t('type')}<select value={data.kind} onChange={(event) => set('kind', event.target.value as ConnectionKind)}>{connectionKinds.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}</select></label><label>{t('direction')}<select value={data.direction} onChange={(event) => set('direction', event.target.value as ConnectionOptions['direction'])}><option value="two-way">{t('twoWay')}</option><option value="one-way">{t('oneWay')}</option></select></label></>}
    {tool === 'trap' && <><label>{t('trapType')}<select value={data.trapType} onChange={(event) => set('trapType', event.target.value as 'physical' | 'magical')}><option value="physical">{t('physical')}</option><option value="magical">{t('magical')}</option></select></label><label>{t('trigger')}<input value={data.trigger} onChange={(event) => set('trigger', event.target.value)} /></label><label>{t('effect')}<input value={data.effect} onChange={(event) => set('effect', event.target.value)} /></label>{numeric('disarmDc')}{numeric('detectionDc')}</>}
    {(tool === 'key' || tool === 'door' || tool === 'treasure') && <label>{t('lockLabel')}<input value={data.lockLabel} onChange={(event) => set('lockLabel', event.target.value)} /></label>}
    {(tool === 'door' || tool === 'treasure') && <>{numeric('lockpickDc')}{numeric('hitPoints')}{numeric('armorClass')}</>}
    {tool === 'treasure' && <label>{t('loot')}<textarea value={data.treasure} onChange={(event) => set('treasure', event.target.value)} /></label>}
    <div className="feature-buttons"><button className="secondary-button" type="button" onClick={onCancel}>{t('cancel')}</button><button type="submit">{t('confirm')}</button></div></form></div>;
}

function applyCreationData(feature: DungeonFeature, data: CreationData): DungeonFeature {
  const number = (value: string) => value === '' ? null : Math.max(1, Number(value) || 1);
  if (feature.kind === 'trap') return { ...feature, name: data.name || feature.name, trapType: data.trapType, trigger: data.trigger, effect: data.effect, disarmDc: number(data.disarmDc), detectionDc: number(data.detectionDc) };
  if (feature.kind === 'key') return { ...feature, name: data.name || feature.name, lockLabel: data.lockLabel || feature.lockLabel };
  if (feature.kind === 'door') return { ...feature, name: data.name || feature.name, lockLabel: data.lockLabel || feature.lockLabel, lockpickDc: number(data.lockpickDc), hitPoints: number(data.hitPoints), armorClass: number(data.armorClass) };
  return { ...feature, name: data.name || feature.name, lockLabel: data.lockLabel || null, lockpickDc: number(data.lockpickDc), hitPoints: number(data.hitPoints), armorClass: number(data.armorClass), treasure: data.treasure };
}

function featureToCreationData(feature: DungeonFeature): CreationData {
  const number = (value: number | null) => value?.toString() ?? '';
  if (feature.kind === 'trap') return { ...emptyCreationData(), name: feature.name, trapType: feature.trapType, trigger: feature.trigger, effect: feature.effect, disarmDc: number(feature.disarmDc), detectionDc: number(feature.detectionDc) };
  if (feature.kind === 'key') return { ...emptyCreationData(), name: feature.name, lockLabel: feature.lockLabel };
  if (feature.kind === 'door') return { ...emptyCreationData(), name: feature.name, lockLabel: feature.lockLabel, lockpickDc: number(feature.lockpickDc), hitPoints: number(feature.hitPoints), armorClass: number(feature.armorClass) };
  return { ...emptyCreationData(), name: feature.name, lockLabel: feature.lockLabel ?? '', lockpickDc: number(feature.lockpickDc), hitPoints: number(feature.hitPoints), armorClass: number(feature.armorClass), treasure: feature.treasure };
}

function PatrolEditor({ patrol, onUpdate, onRemove, onEditRoute, onCancelRoute, onCloseRoute, editing, visible, rooms, edges }: { patrol: EnemyPatrol; onUpdate: (patrol: EnemyPatrol) => void; onRemove: () => void; onEditRoute: () => void; onCancelRoute: () => void; onCloseRoute: () => void; editing: boolean; visible: boolean; rooms: { id: string; name: string }[]; edges: { sourceNodeId: string; targetNodeId: string; direction: string }[] }) {
  const { t } = useTranslation();
  const current = patrol.route.at(-1); const start = patrol.route[0];
  const options = !current ? rooms : rooms.filter((room) => edges.some((edge) => (edge.sourceNodeId === current && edge.targetNodeId === room.id) || (edge.direction === 'two-way' && edge.targetNodeId === current && edge.sourceNodeId === room.id)));
  return <section><h2>{t('patrol')}</h2><label>{t('name')}<input value={patrol.name} onChange={(event) => onUpdate({ ...patrol, name: event.target.value })} /></label><label>{t('color')}<input type="color" value={patrol.color} onChange={(event) => onUpdate({ ...patrol, color: event.target.value })} /></label><label className="check-label"><input type="checkbox" checked={patrol.visible !== false} onChange={(event) => onUpdate({ ...patrol, visible: event.target.checked })} />{t('showThisPatrol')}</label><section className="patrol-composition"><h3>{t('composition')}</h3>{patrol.composition.length === 0 && <p className="hint">{t('noEnemies')}</p>}{patrol.composition.map((entry) => <div className="composition-entry" key={entry.id}><label>{t('enemyName')}<input value={entry.enemyName} onChange={(event) => onUpdate({ ...patrol, composition: patrol.composition.map((item) => item.id === entry.id ? { ...item, enemyName: event.target.value } : item) })} /></label><label>{t('quantity')}<input type="number" min="1" value={entry.quantity} onChange={(event) => onUpdate({ ...patrol, composition: patrol.composition.map((item) => item.id === entry.id ? { ...item, quantity: Math.max(1, Number(event.target.value) || 1) } : item) })} /></label><button className="secondary-button composition-remove" type="button" onClick={() => onUpdate({ ...patrol, composition: patrol.composition.filter((item) => item.id !== entry.id) })}>{t('remove')}</button></div>)}<button className="secondary-button" type="button" onClick={() => onUpdate({ ...patrol, composition: [...patrol.composition, { id: createId(), enemyName: '', quantity: 1 }] })}>{t('addEnemy')}</button></section><div className="feature-buttons"><button className="secondary-button" type="button" onClick={onEditRoute}>{patrol.route.length ? t('redefineRoute') : t('defineRoute')}</button>{editing && <button className="secondary-button" type="button" onClick={onCancelRoute}>{t('cancelDefinition')}</button>}{editing && current === start && patrol.route.length > 0 && <button type="button" onClick={onCloseRoute}>{t('closeCircuit')}</button>}</div><p className="hint"><strong>{t('route')}</strong> {visible ? patrol.route.map((id) => rooms.find((room) => room.id === id)?.name ?? t('deletedRoom')).join(' → ') || t('chooseStart') : t('patrolLayerHidden')}</p><button className="danger" type="button" onClick={onRemove}>{t('deletePatrol')}</button></section>;
}

function VisualRoomWindow({ room, dungeon, onOpenRoom, onOpenFeature, onExpandImage, onClose }: { room: RoomNode; dungeon: Dungeon; onOpenRoom: (roomId: string) => void; onOpenFeature: (featureId: string) => void; onExpandImage: (imageUrl: string) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const description = dungeon.layers.descriptions.entries.find((entry) => entry.target.kind === 'node' && entry.target.nodeId === room.id);
  const nodeFeatures = dungeon.layers.features.items.filter((feature) => feature.placement.kind === 'node' && feature.placement.nodeId === room.id);
  const adjacentEdges = dungeon.layers.structure.edges.filter((edge) => edge.sourceNodeId === room.id || edge.targetNodeId === room.id);
  const roomName = (id: string) => dungeon.layers.structure.nodes.find((item) => item.id === id)?.name ?? t('deletedRoom');
  const grouped = {
    traps: nodeFeatures.filter((feature) => feature.kind === 'trap'),
    treasures: nodeFeatures.filter((feature) => feature.kind === 'treasure'),
    keys: nodeFeatures.filter((feature) => feature.kind === 'key'),
    edgeTraps: adjacentEdges.flatMap((edge) => dungeon.layers.features.items.filter((feature) => feature.kind === 'trap' && feature.placement.kind === 'edge' && feature.placement.edgeId === edge.id).map((feature) => ({ feature, edge }))),
  };

  return <article className="visual-room-window">
    <header><div><p className="eyebrow">{t('room')}</p><h2>{room.name}</h2></div><button type="button" className="window-close" onClick={onClose} aria-label={t('closeRoom', { name: room.name })}><X /></button></header>
    {description?.imageUrl && <ExpandableImage imageUrl={description.imageUrl} alt={`Imagen de ${room.name}`} onExpand={onExpandImage} />}
    {description?.markdown ? <section><h3>{t('description')}</h3><div className="markdown-content">{description.markdown}</div></section> : <p className="hint">{t('noDescription')}</p>}
    <VisualFeatureSection title={t('trapsInRoom')} features={grouped.traps} onOpenFeature={onOpenFeature} />
    <VisualFeatureSection title={t('treasures')} features={grouped.treasures} onOpenFeature={onOpenFeature} />
    <VisualFeatureSection title={t('keys')} features={grouped.keys} onOpenFeature={onOpenFeature} />
    <section><h3>{t('availableConnections')}</h3>{adjacentEdges.length === 0 ? <p className="hint">{t('noConnections')}</p> : <ul className="visual-list">{adjacentEdges.map((edge) => {
      const destination = edge.sourceNodeId === room.id ? edge.targetNodeId : edge.sourceNodeId;
      const canTravel = edge.direction === 'two-way' || edge.sourceNodeId === room.id;
      const doors = dungeon.layers.features.items.filter((feature) => feature.kind === 'door' && feature.placement.kind === 'edge' && feature.placement.edgeId === edge.id);
      return <li key={edge.id}><span className={canTravel ? 'connection-valid' : 'connection-invalid'}>{canTravel ? t('available') : t('unavailable')}</span> <button type="button" className="room-link" onClick={() => onOpenRoom(destination)}>{roomName(destination)}</button> <small>({edge.kind}{edge.direction === 'one-way' ? canTravel ? `, ${t('exit')}` : `, ${t('entrance')}` : `, ${t('bothDirections')}`})</small>{doors.map((door) => <span key={door.id} className="locked-door-link"><LockKeyhole aria-label={t('lockedDoor')} /><button type="button" className="room-link" onClick={() => onOpenFeature(door.id)}>{door.name}</button></span>)}</li>;
    })}</ul>}</section>
    <VisualAdjacentFeatureSection title={t('edgeTraps')} entries={grouped.edgeTraps} room={room} roomName={roomName} onOpenFeature={onOpenFeature} />
  </article>;
}

function VisualFeatureSection({ title, features, onOpenFeature }: { title: string; features: DungeonFeature[]; onOpenFeature: (featureId: string) => void }) {
  if (features.length === 0) return null;
  return <section><h3>{title}</h3><ul className="visual-list">{features.map((feature) => <li key={feature.id}><button type="button" className="room-link feature-link" onClick={() => onOpenFeature(feature.id)}>{feature.name}</button><VisualFeatureDetails feature={feature} /></li>)}</ul></section>;
}

function VisualAdjacentFeatureSection({ title, entries, room, roomName, onOpenFeature }: { title: string; entries: { feature: DungeonFeature; edge: { sourceNodeId: string; targetNodeId: string } }[]; room: RoomNode; roomName: (id: string) => string; onOpenFeature: (featureId: string) => void }) {
  const { t } = useTranslation();
  if (entries.length === 0) return null;
  return <section><h3>{title}</h3><ul className="visual-list">{entries.map(({ feature, edge }) => <li key={feature.id}><button type="button" className="room-link feature-link" onClick={() => onOpenFeature(feature.id)}>{feature.name}</button> <small>{t('towards')} {roomName(edge.sourceNodeId === room.id ? edge.targetNodeId : edge.sourceNodeId)}</small><VisualFeatureDetails feature={feature} /></li>)}</ul></section>;
}

function VisualFeatureDetails({ feature }: { feature: DungeonFeature }) {
  const { t } = useTranslation();
  const description = feature.kind === 'trap' ? `${feature.trapType === 'magical' ? t('magicalDetail') : t('physicalDetail')} · ${t('triggerDetail')} ${feature.trigger || t('undefined')} · ${t('effectDetail')} ${feature.effect || t('undefined')}` : feature.kind === 'treasure' ? feature.treasure || t('lootUndefined') : `${t('lockDetail')} ${feature.lockLabel}`;
  return <small className="feature-detail">{description}</small>;
}

function VisualFeatureWindow({ feature, dungeon, onExpandImage, onClose }: { feature: DungeonFeature; dungeon: Dungeon; onExpandImage: (imageUrl: string) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const description = dungeon.layers.descriptions.entries.find((entry) => entry.target.kind === 'feature' && entry.target.featureId === feature.id);
  const label = feature.kind === 'trap' ? t('trap') : feature.kind === 'key' ? t('key') : feature.kind === 'door' ? t('door') : t('treasure');
  const value = (item: number | null) => item === null ? t('notAvailable') : String(item);
  return <article className="visual-room-window visual-feature-window">
    <header><div><p className="eyebrow">{label}</p><h2>{feature.name}</h2></div><button type="button" className="window-close" onClick={onClose} aria-label={t('closeObject', { name: feature.name })}><X /></button></header>
    {description?.imageUrl && <ExpandableImage imageUrl={description.imageUrl} alt={`${label}: ${feature.name}`} onExpand={onExpandImage} />}
    {description?.markdown && <section><h3>{t('description')}</h3><div className="markdown-content">{description.markdown}</div></section>}
    <section><h3>{t('details')}</h3><dl className="feature-data">
      {feature.kind === 'trap' && <><dt>{t('trapType')}</dt><dd>{feature.trapType === 'magical' ? t('magical') : t('physical')}</dd><dt>{t('trigger')}</dt><dd>{feature.trigger || t('undefined')}</dd><dt>{t('effect')}</dt><dd>{feature.effect || t('undefined')}</dd><dt>{t('disarmDc')}</dt><dd>{value(feature.disarmDc)}</dd><dt>{t('detectionDc')}</dt><dd>{value(feature.detectionDc)}</dd></>}
      {feature.kind === 'key' && <><dt>{t('lockLabel')}</dt><dd>{feature.lockLabel}</dd></>}
      {feature.kind === 'door' && <><dt>{t('lockLabel')}</dt><dd>{feature.lockLabel}</dd><dt>{t('lockpickDc')}</dt><dd>{value(feature.lockpickDc)}</dd><dt>{t('hitPoints')}</dt><dd>{value(feature.hitPoints)}</dd><dt>{t('armorClass')}</dt><dd>{value(feature.armorClass)}</dd></>}
      {feature.kind === 'treasure' && <><dt>{t('lockLabel')}</dt><dd>{feature.lockLabel ?? t('unlocked')}</dd><dt>{t('lockpickDc')}</dt><dd>{value(feature.lockpickDc)}</dd><dt>{t('hitPoints')}</dt><dd>{value(feature.hitPoints)}</dd><dt>{t('armorClass')}</dt><dd>{value(feature.armorClass)}</dd><dt>{t('loot')}</dt><dd>{feature.treasure || t('lootUndefined')}</dd></>}
    </dl></section>
  </article>;
}

function ExpandableImage({ imageUrl, alt, onExpand }: { imageUrl: string; alt: string; onExpand: (imageUrl: string) => void }) {
  const { t } = useTranslation();
  return <div className="visual-image-wrapper"><img className="visual-room-image" src={imageUrl} alt={alt} /><button className="image-expand-button" type="button" onClick={() => onExpand(imageUrl)} aria-label={t('details')} title={t('details')}><Maximize2 /></button></div>;
}

function ExpandedImageDialog({ imageUrl, onClose }: { imageUrl: string; onClose: () => void }) {
  const { language } = useTranslation();
  return <div className="expanded-image-backdrop" role="presentation" onMouseDown={onClose}><section className="expanded-image-dialog" role="dialog" aria-modal="true" aria-label={language === 'es' ? 'Imagen ampliada' : 'Expanded image'} onMouseDown={(event) => event.stopPropagation()}><button className="window-close" type="button" onClick={onClose} aria-label={language === 'es' ? 'Cerrar imagen' : 'Close image'}><X /></button><img src={imageUrl} alt="" /></section></div>;
}

function DescriptionEditor({ description, onSave }: { description?: ObjectDescription; onSave: (markdown: string, imageUrl: string) => void }) {
  const { t } = useTranslation();
  const [markdown, setMarkdown] = useState(description?.markdown ?? '');
  const [imageUrl, setImageUrl] = useState(description?.imageUrl ?? '');
  return <section className="feature-controls"><h3>{t('description')}</h3><label>{t('markdown')}<textarea value={markdown} onChange={(event) => setMarkdown(event.target.value)} /></label><label>{t('imageUrl')}<input type="url" value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} placeholder="https://…" /></label><button type="button" onClick={() => onSave(markdown, imageUrl)}>{t('saveDescription')}</button></section>;
}

function DocumentationDialog({ language, onClose, onShowJson }: { language: Language; onClose: () => void; onShowJson: () => void }) {
  const spanish = language === 'es';
  return <div className="creation-modal-backdrop" role="presentation" onMouseDown={onClose}><section className="creation-modal docs-modal" role="dialog" aria-modal="true" aria-labelledby="docs-title" onMouseDown={(event) => event.stopPropagation()}><button className="window-close" type="button" aria-label={spanish ? 'Cerrar documentación' : 'Close documentation'} onClick={onClose}><X /></button><h2 id="docs-title">{spanish ? 'Documentación de uso' : 'Usage documentation'}</h2><section><h3>{spanish ? 'Crear un dungeon' : 'Create a dungeon'}</h3><p>{spanish ? 'Usá la barra inferior para crear salas, conexiones, elementos, patrullas y grupos. Al elegir una herramienta completás primero sus datos y luego indicás su ubicación en el canvas.' : 'Use the bottom toolbar to create rooms, connections, features, patrols and groups. Choose a tool, fill in its data, then place it on the canvas.'}</p></section><section><h3>{spanish ? 'Editar y consultar' : 'Edit and inspect'}</h3><p>{spanish ? 'Seleccioná una sala, conexión o elemento para editarlo. El modo visual bloquea la edición y permite abrir varias fichas de salas para consultar su contenido y conexiones.' : 'Select a room, connection or feature to edit it. Visual mode locks editing and lets you open multiple room cards to inspect their contents and connections.'}</p></section><section><h3>{spanish ? 'Guardar y compartir' : 'Save and share'}</h3><p>{spanish ? 'El guardado es automático en este navegador. Exportá un JSON para guardar una copia o importá uno compatible. Los datos no se comparten entre navegadores.' : 'Saving is automatic in this browser. Export JSON for a backup or import a compatible file. Data is not shared between browsers.'}</p></section><button type="button" onClick={onShowJson}>{spanish ? 'Ver modelo JSON' : 'View JSON model'}</button></section></div>;
}

const jsonModelExample = `{
  "schemaVersion": 1,
  "id": "crypt-of-ash",
  "name": "Crypt of Ash",
  "createdAt": "2026-08-10T00:00:00.000Z",
  "updatedAt": "2026-08-10T00:00:00.000Z",
  "layers": {
    "structure": {
      "nodes": [
        { "id": "entry", "name": "Entry", "position": { "x": 120, "y": 180 }, "groupIds": ["level-1"] },
        { "id": "crypt", "name": "Central crypt", "position": { "x": 420, "y": 180 }, "groupIds": ["level-1"] }
      ],
      "edges": [{ "id": "entry-crypt", "sourceNodeId": "entry", "targetNodeId": "crypt", "direction": "two-way", "kind": "passage", "name": "Ash corridor" }],
      "groups": [{ "id": "level-1", "name": "Level 1", "color": "#7c3aed" }]
    },
    "features": {
      "items": [
        { "id": "dart-trap", "kind": "trap", "name": "Poison darts", "placement": { "kind": "edge", "edgeId": "entry-crypt" }, "trapType": "physical", "trigger": "Opening the door", "effect": "Poisoned darts", "disarmDc": 14, "detectionDc": 13 },
        { "id": "crypt-key", "kind": "key", "name": "Bronze key", "placement": { "kind": "node", "nodeId": "entry" }, "lockLabel": "crypt-lock" },
        { "id": "crypt-door", "kind": "door", "name": "Bronze door", "placement": { "kind": "edge", "edgeId": "entry-crypt" }, "lockLabel": "crypt-lock", "lockpickDc": 15, "hitPoints": 27, "armorClass": 15 },
        { "id": "reliquary", "kind": "treasure", "name": "Ash reliquary", "placement": { "kind": "node", "nodeId": "crypt" }, "lockLabel": null, "lockpickDc": null, "hitPoints": null, "armorClass": null, "treasure": "120 gp and a moonstone" }
      ]
    },
    "descriptions": {
      "entries": [
        { "id": "entry-description", "target": { "kind": "node", "nodeId": "entry" }, "markdown": "## Entry\\nA damp staircase descends into darkness.", "imageUrl": "https://example.com/entry.jpg" },
        { "id": "trap-description", "target": { "kind": "feature", "featureId": "dart-trap" }, "markdown": "Needles fire when the door is opened." }
      ]
    },
    "enemies": {
      "patrols": [{ "id": "skeletal-guard", "name": "Skeletal guard", "color": "#dc2626", "visible": true, "composition": [{ "id": "skeletons", "enemyName": "Skeleton", "quantity": 2 }], "route": ["entry", "crypt", "entry"], "speedPattern": [1, 2] }]
    }
  }
}`;

function JsonModelDialog({ language, onClose }: { language: Language; onClose: () => void }) {
  const spanish = language === 'es';
  return <div className="creation-modal-backdrop" role="presentation" onMouseDown={onClose}><section className="creation-modal docs-modal json-model-modal" role="dialog" aria-modal="true" aria-labelledby="json-model-title" onMouseDown={(event) => event.stopPropagation()}><button className="window-close" type="button" aria-label={spanish ? 'Cerrar modelo JSON' : 'Close JSON model'} onClick={onClose}><X /></button><h2 id="json-model-title">{spanish ? 'Modelo JSON para agentes' : 'JSON model for agents'}</h2><p>{spanish ? 'Ejemplo completo e importable. Los IDs pueden ser textos arbitrarios, pero toda referencia debe apuntar a un ID existente. Las posiciones son opcionales: si faltan, se generan automáticamente.' : 'Complete importable example. IDs can be arbitrary strings, but every reference must point to an existing ID. Positions are optional and are generated automatically when omitted.'}</p><pre className="json-model"><code>{jsonModelExample}</code></pre></section></div>;
}

function FeatureControls({ kinds, onAdd, features, onUpdate, onRemove, onDescriptionSave, descriptions }: { kinds: FeatureKind[]; onAdd: (kind: FeatureKind) => void; features: DungeonFeature[]; onUpdate: (feature: DungeonFeature) => void; onRemove: (featureId: string) => void; onDescriptionSave: (featureId: string, markdown: string, imageUrl: string) => void; descriptions: ObjectDescription[] }) {
  const { t } = useTranslation();
  const labels: Record<FeatureKind, string> = { trap: t('trap'), key: t('key'), door: t('door'), treasure: t('treasure') };
  return <section className="feature-controls"><h3>{t('elements')}</h3><div className="feature-buttons">{kinds.map((kind) => <button key={kind} className="secondary-button" type="button" onClick={() => onAdd(kind)}>{t('addElement', { label: labels[kind] })}</button>)}</div>{features.map((feature) => <FeatureEditor key={feature.id} feature={feature} onUpdate={onUpdate} onRemove={onRemove} description={descriptions.find((entry) => entry.target.kind === 'feature' && entry.target.featureId === feature.id)} onDescriptionSave={onDescriptionSave} />)}</section>;
}

function FeatureEditor({ feature, onUpdate, onRemove, description, onDescriptionSave }: { feature: DungeonFeature; onUpdate: (feature: DungeonFeature) => void; onRemove: (featureId: string) => void; description?: ObjectDescription; onDescriptionSave: (featureId: string, markdown: string, imageUrl: string) => void }) {
  const { t } = useTranslation();
  const number = (value: string) => value === '' ? null : Math.max(1, Number(value) || 1);
  const featureLabel = feature.kind === 'trap' ? t('trap') : feature.kind === 'key' ? t('key') : feature.kind === 'door' ? t('door') : t('treasure');
  return <fieldset className="feature-editor"><legend>{featureLabel}</legend><label>{t('featureName')}<input value={feature.name} onChange={(event) => onUpdate({ ...feature, name: event.target.value })} /></label>
    {feature.kind === 'trap' && <><label>{t('trapType')}<select value={feature.trapType} onChange={(event) => onUpdate({ ...feature, trapType: event.target.value as 'magical' | 'physical' })}><option value="physical">{t('physical')}</option><option value="magical">{t('magical')}</option></select></label><label>{t('trigger')}<input value={feature.trigger} onChange={(event) => onUpdate({ ...feature, trigger: event.target.value })} /></label><label>{t('effect')}<input value={feature.effect} onChange={(event) => onUpdate({ ...feature, effect: event.target.value })} /></label><label>{t('disarmDc')}<input type="number" min="1" value={feature.disarmDc ?? ''} onChange={(event) => onUpdate({ ...feature, disarmDc: number(event.target.value) })} /></label><label>{t('detectionDc')}<input type="number" min="1" value={feature.detectionDc ?? ''} onChange={(event) => onUpdate({ ...feature, detectionDc: number(event.target.value) })} /></label></>}
    {feature.kind === 'key' && <label>{t('lockLabel')}<input value={feature.lockLabel} onChange={(event) => onUpdate({ ...feature, lockLabel: event.target.value })} /></label>}
    {(feature.kind === 'door' || feature.kind === 'treasure') && <><label>{t('lockLabel')}<input value={feature.lockLabel ?? ''} onChange={(event) => { const value = event.target.value; if (feature.kind === 'door') onUpdate({ ...feature, lockLabel: value || feature.lockLabel }); else onUpdate({ ...feature, lockLabel: value || null }); }} /></label><label>{t('lockpickDc')}<input type="number" min="1" value={feature.lockpickDc ?? ''} onChange={(event) => onUpdate({ ...feature, lockpickDc: number(event.target.value) })} /></label><label>{t('hitPoints')}<input type="number" min="1" value={feature.hitPoints ?? ''} onChange={(event) => onUpdate({ ...feature, hitPoints: number(event.target.value) })} /></label><label>{t('armorClass')}<input type="number" min="1" value={feature.armorClass ?? ''} onChange={(event) => onUpdate({ ...feature, armorClass: number(event.target.value) })} /></label></>}
    {feature.kind === 'treasure' && <label>{t('loot')}<textarea value={feature.treasure} onChange={(event) => onUpdate({ ...feature, treasure: event.target.value })} /></label>}
    <DescriptionEditor key={`feature-${feature.id}`} description={description} onSave={(markdown, imageUrl) => onDescriptionSave(feature.id, markdown, imageUrl)} />
    <button className="danger" type="button" onClick={() => { if (window.confirm(t('deleteElementConfirm', { name: feature.name }))) onRemove(feature.id); }}>{t('deleteElement')}</button>
  </fieldset>;
}
