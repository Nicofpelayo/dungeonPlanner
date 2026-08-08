import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, DoorOpen, KeyRound, LockKeyhole, Skull, Swords, X } from 'lucide-react';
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
import { useDungeonStore } from './store/dungeonStore';
import { downloadDungeon, parseDungeonImport } from './data/importExport';

type FlowNode = Node<{ label: string; featureIcons: FeatureIconKind[]; patrolColor?: string }>;

type Selection =
  | { type: 'room'; id: string }
  | { type: 'connection'; id: string }
  | { type: 'patrol'; id: string }
  | null;

function RoomFlowNode({ data }: NodeProps<FlowNode>) {
  return (
    <div className="room-node">
      <Handle type="source" position={Position.Top} id="top" />
      <Handle type="source" position={Position.Right} id="right" />
      <Handle type="source" position={Position.Bottom} id="bottom" />
      <Handle type="source" position={Position.Left} id="left" />
      {data.label}
      {data.featureIcons.length > 0 && <span className="feature-badges" aria-label="Elementos en la sala">{data.featureIcons.map((icon, index) => <FeatureMarker key={`${icon}-${index}`} kind={icon} />)}</span>}
      {data.patrolColor && <Swords className="enemy-start-icon" style={{ backgroundColor: data.patrolColor }} aria-label="Inicio de patrulla enemiga" />}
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
const featureIconLabels: Record<FeatureIconKind, { label: string }> = {
  trap: { label: 'Trampas' }, key: { label: 'Llaves' }, door: { label: 'Puertas' }, treasure: { label: 'Tesoros' }, 'locked-treasure': { label: 'Tesoros cerrados' },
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
  onPaneClick: () => void;
  onRoomMove: (roomId: string, position: { x: number; y: number }) => void;
  onCanvasReady: (getCenter: () => Point) => void;
  guidance?: string;
  editingEnabled: boolean;
}

function DungeonCanvas({ nodes, edges, onConnect, onNodeClick, onEdgeClick, onPaneClick, onRoomMove, onCanvasReady, guidance, editingEnabled }: DungeonCanvasProps) {
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState<FlowNode>(nodes);
  const [flowEdges, setFlowEdges, onEdgesChange] = useEdgesState<Edge>(edges);
  const isDragging = useRef(false);
  const canvasElement = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isDragging.current) setFlowNodes(nodes);
  }, [nodes, setFlowNodes]);

  useEffect(() => {
    if (!isDragging.current) setFlowEdges(edges);
  }, [edges, setFlowEdges]);

  const handleInit = (instance: ReactFlowInstance<FlowNode, Edge>) => {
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
      onPaneClick={onPaneClick}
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
      nodesConnectable={editingEnabled}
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
  return (
    <fieldset className="connection-settings">
      <legend>Conexión nueva</legend>
      <label>
        Tipo
        <select value={value.kind} onChange={(event) => onChange({ ...value, kind: event.target.value as ConnectionKind })}>
          {connectionKinds.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
        </select>
      </label>
      <label>
        Sentido
        <select value={value.direction} onChange={(event) => onChange({ ...value, direction: event.target.value as ConnectionOptions['direction'] })}>
          <option value="two-way">Doble sentido</option>
          <option value="one-way">Un solo sentido</option>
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
  const removeRoom = useDungeonStore((state) => state.removeRoom);
  const addConnection = useDungeonStore((state) => state.addConnection);
  const updateConnection = useDungeonStore((state) => state.updateConnection);
  const reverseConnection = useDungeonStore((state) => state.reverseConnection);
  const removeConnection = useDungeonStore((state) => state.removeConnection);
  const addGroup = useDungeonStore((state) => state.addGroup);
  const toggleRoomGroup = useDungeonStore((state) => state.toggleRoomGroup);
  const addFeature = useDungeonStore((state) => state.addFeature);
  const updateFeature = useDungeonStore((state) => state.updateFeature);
  const removeFeature = useDungeonStore((state) => state.removeFeature);
  const upsertDescription = useDungeonStore((state) => state.upsertDescription);
  const addPatrol = useDungeonStore((state) => state.addPatrol);
  const updatePatrol = useDungeonStore((state) => state.updatePatrol);
  const removePatrol = useDungeonStore((state) => state.removePatrol);
  const replaceDungeon = useDungeonStore((state) => state.replaceDungeon);
  const [newRoomName, setNewRoomName] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [connectionOptions, setConnectionOptions] = useState<ConnectionOptions>(defaultConnectionOptions);
  const [selection, setSelection] = useState<Selection>(null);
  const [highlightedGroupIds, setHighlightedGroupIds] = useState<Set<string>>(new Set());
  const [getCanvasCenter, setCanvasCenter] = useState<(() => Point) | null>(null);
  const [visibleFeatureIcons, setVisibleFeatureIcons] = useState<Record<FeatureIconKind, boolean>>({ trap: true, key: true, door: true, treasure: true, 'locked-treasure': true });
  const [showPatrols, setShowPatrols] = useState(true);
  const [editingRoutePatrolId, setEditingRoutePatrolId] = useState<string | null>(null);
  const [mode, setMode] = useState<'edit' | 'visual'>('edit');
  const [visualWindowRoomIds, setVisualWindowRoomIds] = useState<string[]>([]);
  const importInput = useRef<HTMLInputElement>(null);

  useEffect(() => { void load(); }, [load]);

  const highlightedNodeIds = useMemo(() => new Set(
    dungeon?.layers.structure.nodes
      .filter((room) => room.groupIds.some((groupId) => highlightedGroupIds.has(groupId)))
      .map((room) => room.id) ?? [],
  ), [dungeon, highlightedGroupIds]);

  const isFilteringGroups = highlightedGroupIds.size > 0;
  const routeCandidates = useMemo(() => { const patrol = dungeon?.layers.enemies.patrols.find((item) => item.id === editingRoutePatrolId); const result = new Map<string, boolean>(); if (!patrol) return result; const current = patrol.route.at(-1); if (!current) { dungeon?.layers.structure.nodes.forEach((room) => result.set(room.id, false)); return result; } dungeon?.layers.structure.edges.forEach((edge) => { if (edge.sourceNodeId === current) result.set(edge.targetNodeId, false); if (edge.targetNodeId === current) result.set(edge.sourceNodeId, edge.direction === 'one-way'); }); return result; }, [dungeon, editingRoutePatrolId]);

  const nodes = useMemo<FlowNode[]>(() => dungeon?.layers.structure.nodes.map((room) => ({
    id: room.id,
    type: 'room',
    position: room.position,
    data: { label: room.name, featureIcons: dungeon.layers.features.items.filter((feature) => feature.placement.kind === 'node' && feature.placement.nodeId === room.id && visibleFeatureIcons[featureIconKind(feature)]).map(featureIconKind), patrolColor: showPatrols ? dungeon.layers.enemies.patrols.find((patrol) => patrol.visible !== false && patrol.route[0] === room.id)?.color : undefined },
    className: editingRoutePatrolId ? routeCandidates.has(room.id) ? routeCandidates.get(room.id) ? 'route-option-reverse' : 'route-option' : 'group-dimmed' : !isFilteringGroups ? undefined : highlightedNodeIds.has(room.id) ? 'group-highlighted' : 'group-dimmed',
  })) ?? [], [dungeon, editingRoutePatrolId, highlightedNodeIds, isFilteringGroups, routeCandidates, showPatrols, visibleFeatureIcons]);

  const edges = useMemo<Edge[]>(() => dungeon?.layers.structure.edges.map((edge) => {
    const sourceRoom = dungeon.layers.structure.nodes.find((room) => room.id === edge.sourceNodeId);
    const targetRoom = dungeon.layers.structure.nodes.find((room) => room.id === edge.targetNodeId);
    const handles = sourceRoom && targetRoom ? getClosestConnectionHandles(sourceRoom.position, targetRoom.position) : undefined;
    const isHighlighted = highlightedNodeIds.has(edge.sourceNodeId) || highlightedNodeIds.has(edge.targetNodeId);
    return {
      id: edge.id,
      source: edge.sourceNodeId,
      target: edge.targetNodeId,
      sourceHandle: handles?.sourceHandle,
      targetHandle: handles?.targetHandle,
      label: `${edge.kind}${edge.direction === 'two-way' ? '  ↔' : '  →'} ${dungeon.layers.features.items.filter((feature) => feature.placement.kind === 'edge' && feature.placement.edgeId === edge.id && visibleFeatureIcons[featureIconKind(feature)]).map(edgeFeatureGlyph).join(' ')}`,
      markerEnd: edge.direction === 'one-way' ? { type: MarkerType.ArrowClosed } : undefined,
      animated: edge.direction === 'one-way',
      className: !isFilteringGroups ? undefined : isHighlighted ? 'group-highlighted' : 'group-dimmed',
    };
  }).concat(showPatrols ? dungeon.layers.enemies.patrols.filter((patrol) => patrol.visible !== false).flatMap((patrol) => patrol.route.slice(1).map((target, index) => { const source = patrol.route[index]; const from = dungeon.layers.structure.nodes.find((room) => room.id === source); const to = dungeon.layers.structure.nodes.find((room) => room.id === target); const handles = from && to ? getClosestConnectionHandles(from.position, to.position) : undefined; return { id: `patrol-${patrol.id}-${index}`, source, target, sourceHandle: handles?.sourceHandle, targetHandle: handles?.targetHandle, markerEnd: undefined, className: 'patrol-route', type: 'patrol-route', animated: false, label: index === 0 ? `⚔ ${patrol.name}` : '', data: { color: patrol.color, name: patrol.name } }; })) : []) ?? [], [dungeon, highlightedNodeIds, isFilteringGroups, showPatrols, visibleFeatureIcons]);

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
    if (visualMode) return;
    if (connection.source && connection.target) addConnection(connection.source, connection.target, connectionOptions);
  }, [addConnection, connectionOptions, visualMode]);

  const onNodeClick: NodeMouseHandler = useCallback((_, node) => {
    if (visualMode) {
      setVisualWindowRoomIds((current) => current.includes(node.id) ? current : [...current, node.id]);
      return;
    }
    if (editingRoutePatrolId) { const patrol = dungeon?.layers.enemies.patrols.find((item) => item.id === editingRoutePatrolId); const ignoresDirection = routeCandidates.get(node.id); if (patrol && ignoresDirection !== undefined && (!ignoresDirection || window.confirm('Esta patrulla ignorará el sentido de la arista. ¿Continuar?'))) updatePatrol({ ...patrol, route: [...patrol.route, node.id] }); return; }
    setSelection({ type: 'room', id: node.id });
  }, [dungeon, editingRoutePatrolId, routeCandidates, updatePatrol, visualMode]);
  const onEdgeClick = useCallback((_: React.MouseEvent, edge: Edge) => { if (!visualMode) setSelection({ type: 'connection', id: edge.id }); }, [visualMode]);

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
    try { replaceDungeon(parseDungeonImport(JSON.parse(await file.text()))); setSelection(null); setEditingRoutePatrolId(null); }
    catch (error) { window.alert(error instanceof Error ? error.message : 'No se pudo importar el archivo.'); }
    finally { event.target.value = ''; }
  };

  const deleteRoom = () => {
    if (!selectedRoom) return;
    const affectedEdges = dungeon.layers.structure.edges.filter((edge) => edge.sourceNodeId === selectedRoom.id || edge.targetNodeId === selectedRoom.id).length;
    if (window.confirm(`¿Eliminar “${selectedRoom.name}” y ${affectedEdges} conexión(es) asociada(s)?`)) {
      removeRoom(selectedRoom.id);
      setSelection(null);
    }
  };

  const deleteConnection = () => {
    if (!selectedConnection) return;
    if (window.confirm('¿Eliminar esta conexión?')) {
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

  const toggleMode = () => {
    if (!visualMode && editingRoutePatrolId) {
      window.alert('Terminá o cancelá la definición de ruta antes de cambiar al modo visual.');
      return;
    }
    setSelection(null);
    setMode((current) => current === 'edit' ? 'visual' : 'edit');
  };

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">DUNGEON PLANNER</p>
          <input className="dungeon-title" aria-label="Nombre del dungeon" value={dungeon.name} disabled={visualMode} onChange={(event) => renameDungeon(event.target.value)} />
        </div>
        <p className="save-status">{error ?? 'Guardado local automático'}</p>
        <div className="feature-buttons"><button className="secondary-button" type="button" onClick={() => downloadDungeon(dungeon)}>Exportar JSON</button><button className="secondary-button" type="button" disabled={visualMode} onClick={() => importInput.current?.click()}>Importar JSON</button><button type="button" onClick={toggleMode}>{visualMode ? 'Cambiar a modo de edición' : 'Cambiar a modo visual'}</button><input ref={importInput} className="sr-only" type="file" accept="application/json,.json" onChange={importDungeon} /></div>
      </header>

      <aside className="sidebar tools-panel" aria-label="Herramientas del dungeon">
        <fieldset className="mode-controls" disabled={visualMode}>
        <section>
          <h2>Salas</h2>
          <form onSubmit={submitRoom}>
            <label className="sr-only" htmlFor="room-name">Nombre de la sala</label>
            <input id="room-name" value={newRoomName} onChange={(event) => setNewRoomName(event.target.value)} placeholder="Ej. Cámara del guardián" />
            <button type="submit">Añadir sala</button>
          </form>
          <p className="hint">Arrastrá una sala para moverla. Arrastrá entre sus conectores para crear una conexión.</p>
        </section>

        <ConnectionSettings value={connectionOptions} onChange={setConnectionOptions} />

        <section>
          <h2>Capas</h2>
          {(Object.keys(featureIconLabels) as FeatureIconKind[]).map((kind) => <label key={kind} className="check-label"><input type="checkbox" checked={visibleFeatureIcons[kind]} onChange={(event) => setVisibleFeatureIcons((current) => ({ ...current, [kind]: event.target.checked }))} /><FeatureMarker kind={kind} /> {featureIconLabels[kind].label}</label>)}
          <label className="check-label"><input type="checkbox" checked={showPatrols} onChange={(event) => setShowPatrols(event.target.checked)} />Mostrar patrullas</label>
        </section>

        <section><h2>Patrullas</h2><button type="button" onClick={() => { addPatrol(); }}>Añadir patrulla</button>{dungeon.layers.enemies.patrols.map((patrol) => <button className="patrol-item" style={{ backgroundColor: patrol.color }} key={patrol.id} type="button" onClick={() => setSelection({ type: 'patrol', id: patrol.id })}>{patrol.name}</button>)}</section>

        <section>
          <h2>Grupos</h2>
          <form onSubmit={submitGroup}>
            <label className="sr-only" htmlFor="group-name">Nombre del grupo</label>
            <input id="group-name" value={newGroupName} onChange={(event) => setNewGroupName(event.target.value)} placeholder="Ej. Nivel inferior" />
            <button type="submit">Añadir grupo</button>
          </form>
          {dungeon.layers.structure.groups.length > 0 && (
            <fieldset className="group-highlight-selector">
              <legend>Resaltar grupos</legend>
              {dungeon.layers.structure.groups.map((group) => (
                <label key={group.id} className="check-label">
                  <input type="checkbox" checked={highlightedGroupIds.has(group.id)} onChange={() => toggleHighlightedGroup(group.id)} />
                  {group.name}
                </label>
              ))}
              {isFilteringGroups && <button className="secondary-button" type="button" onClick={() => setHighlightedGroupIds(new Set())}>Limpiar resaltado</button>}
            </fieldset>
          )}
        </section>
        </fieldset>
        {visualMode && <p className="hint visual-mode-hint">El modo visual está activo. Hacé clic en una sala para abrir su ficha.</p>}
      </aside>

      <section className="canvas-panel" aria-label="Grafo del dungeon">
        <DungeonCanvas
          nodes={nodes}
          edges={edges}
          onConnect={onConnect}
          onNodeClick={onNodeClick}
          onEdgeClick={onEdgeClick}
          onPaneClick={() => { if (!visualMode) setSelection(null); }}
          onRoomMove={moveRoom}
          onCanvasReady={(getCenter) => setCanvasCenter(() => getCenter)}
          guidance={editingRoutePatrolId ? (selectedPatrol?.route.length ? 'Elegí una sala vecina resaltada para continuar.' : 'Elegí la sala inicial de la patrulla.') : undefined}
          editingEnabled={!visualMode && !editingRoutePatrolId}
        />
        {visualMode && <div className="visual-windows" aria-live="polite">{visualWindowRoomIds.map((roomId) => {
          const room = dungeon.layers.structure.nodes.find((item) => item.id === roomId);
          return room && <VisualRoomWindow key={room.id} room={room} dungeon={dungeon} onOpenRoom={(targetRoomId) => setVisualWindowRoomIds((current) => current.includes(targetRoomId) ? current : [...current, targetRoomId])} onClose={() => setVisualWindowRoomIds((current) => current.filter((id) => id !== room.id))} />;
        })}</div>}
      </section>

      <aside className="sidebar inspector-panel" aria-label="Inspector">
        <h2>Inspector</h2>
        {visualMode ? <p className="empty-state">Modo visual activo. Las fichas de las salas se abren sobre el mapa y no permiten edición.</p> : !selection && <p className="empty-state">Seleccioná una sala o conexión para editarla.</p>}

        {!visualMode && selectedRoom && (
          <section>
            <label>
              Nombre de sala
              <input value={selectedRoom.name} onChange={(event) => renameRoom(selectedRoom.id, event.target.value)} />
            </label>
            <fieldset className="group-selector">
              <legend>Grupos</legend>
              {dungeon.layers.structure.groups.length === 0 && <p className="hint">Creá un grupo en el panel izquierdo.</p>}
              {dungeon.layers.structure.groups.map((group) => (
                <label key={group.id} className="check-label">
                  <input type="checkbox" checked={selectedRoom.groupIds.includes(group.id)} onChange={() => toggleRoomGroup(selectedRoom.id, group.id)} />
                  {group.name}
                </label>
              ))}
            </fieldset>
            <DescriptionEditor key={`node-${selectedRoom.id}`} description={selectedDescription} onSave={(markdown, imageUrl) => upsertDescription({ kind: 'node', nodeId: selectedRoom.id }, markdown, imageUrl)} />
            <FeatureControls kinds={['trap', 'key', 'treasure']} onAdd={(kind) => addFeature(kind, { kind: 'node', nodeId: selectedRoom.id })} features={selectedFeatures} onUpdate={updateFeature} onRemove={removeFeature} onDescriptionSave={(featureId, markdown, imageUrl) => upsertDescription({ kind: 'feature', featureId }, markdown, imageUrl)} descriptions={dungeon.layers.descriptions.entries} />
            <button className="danger" type="button" onClick={deleteRoom}>Eliminar sala</button>
          </section>
        )}

        {!visualMode && selectedConnection && (
          <section>
            <label>
              Tipo
              <select value={selectedConnection.kind} onChange={(event) => updateConnection(selectedConnection.id, { direction: selectedConnection.direction, kind: event.target.value as ConnectionKind })}>
                {connectionKinds.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
              </select>
            </label>
            <label>
              Sentido
              <select value={selectedConnection.direction} onChange={(event) => updateConnection(selectedConnection.id, { direction: event.target.value as ConnectionOptions['direction'], kind: selectedConnection.kind })}>
                <option value="two-way">Doble sentido</option>
                <option value="one-way">Un solo sentido</option>
              </select>
            </label>
            <DescriptionEditor key={`edge-${selectedConnection.id}`} description={selectedDescription} onSave={(markdown, imageUrl) => upsertDescription({ kind: 'edge', edgeId: selectedConnection.id }, markdown, imageUrl)} />
            <FeatureControls kinds={['trap', 'door']} onAdd={(kind) => addFeature(kind, { kind: 'edge', edgeId: selectedConnection.id })} features={selectedFeatures} onUpdate={updateFeature} onRemove={removeFeature} onDescriptionSave={(featureId, markdown, imageUrl) => upsertDescription({ kind: 'feature', featureId }, markdown, imageUrl)} descriptions={dungeon.layers.descriptions.entries} />
            {selectedConnection.direction === 'one-way' && (
              <button className="secondary-button" type="button" onClick={() => reverseConnection(selectedConnection.id)}>
                Invertir dirección
              </button>
            )}
            <button className="danger" type="button" onClick={deleteConnection}>Eliminar conexión</button>
          </section>
        )}
        {!visualMode && selectedPatrol && <PatrolEditor patrol={selectedPatrol} onUpdate={updatePatrol} onRemove={() => { if (window.confirm(`¿Eliminar “${selectedPatrol.name}”?`)) { removePatrol(selectedPatrol.id); setEditingRoutePatrolId(null); setSelection(null); } }} onEditRoute={() => { updatePatrol({ ...selectedPatrol, route: [] }); setEditingRoutePatrolId(selectedPatrol.id); }} onCancelRoute={() => { updatePatrol({ ...selectedPatrol, route: [] }); setEditingRoutePatrolId(null); }} onCloseRoute={() => { updatePatrol({ ...selectedPatrol, route: [...selectedPatrol.route, selectedPatrol.route[0]] }); setEditingRoutePatrolId(null); }} editing={editingRoutePatrolId === selectedPatrol.id} visible={showPatrols} rooms={dungeon.layers.structure.nodes} edges={dungeon.layers.structure.edges} />}
      </aside>
    </main>
  );
}

function PatrolEditor({ patrol, onUpdate, onRemove, onEditRoute, onCancelRoute, onCloseRoute, editing, visible, rooms, edges }: { patrol: EnemyPatrol; onUpdate: (patrol: EnemyPatrol) => void; onRemove: () => void; onEditRoute: () => void; onCancelRoute: () => void; onCloseRoute: () => void; editing: boolean; visible: boolean; rooms: { id: string; name: string }[]; edges: { sourceNodeId: string; targetNodeId: string; direction: string }[] }) {
  const current = patrol.route.at(-1); const start = patrol.route[0];
  const options = !current ? rooms : rooms.filter((room) => edges.some((edge) => (edge.sourceNodeId === current && edge.targetNodeId === room.id) || (edge.direction === 'two-way' && edge.targetNodeId === current && edge.sourceNodeId === room.id)));
  return <section><h2>Patrulla</h2><label>Nombre<input value={patrol.name} onChange={(event) => onUpdate({ ...patrol, name: event.target.value })} /></label><label>Color<input type="color" value={patrol.color} onChange={(event) => onUpdate({ ...patrol, color: event.target.value })} /></label><label className="check-label"><input type="checkbox" checked={patrol.visible !== false} onChange={(event) => onUpdate({ ...patrol, visible: event.target.checked })} />Mostrar esta patrulla</label><div className="feature-buttons"><button className="secondary-button" type="button" onClick={onEditRoute}>{patrol.route.length ? 'Redefinir ruta' : 'Definir ruta'}</button>{editing && <button className="secondary-button" type="button" onClick={onCancelRoute}>Cancelar definición</button>}{editing && current === start && patrol.route.length > 0 && <button type="button" onClick={onCloseRoute}>Cerrar circuito</button>}</div><p className="hint"><strong>Ruta:</strong> {visible ? patrol.route.map((id) => rooms.find((room) => room.id === id)?.name ?? 'Sala eliminada').join(' → ') || 'Elegí inicio en el canvas' : 'La capa de patrullas está oculta.'}</p><button className="danger" type="button" onClick={onRemove}>Eliminar patrulla</button></section>;
}

function VisualRoomWindow({ room, dungeon, onOpenRoom, onClose }: { room: RoomNode; dungeon: Dungeon; onOpenRoom: (roomId: string) => void; onClose: () => void }) {
  const description = dungeon.layers.descriptions.entries.find((entry) => entry.target.kind === 'node' && entry.target.nodeId === room.id);
  const nodeFeatures = dungeon.layers.features.items.filter((feature) => feature.placement.kind === 'node' && feature.placement.nodeId === room.id);
  const adjacentEdges = dungeon.layers.structure.edges.filter((edge) => edge.sourceNodeId === room.id || edge.targetNodeId === room.id);
  const roomName = (id: string) => dungeon.layers.structure.nodes.find((item) => item.id === id)?.name ?? 'Sala eliminada';
  const grouped = {
    traps: nodeFeatures.filter((feature) => feature.kind === 'trap'),
    treasures: nodeFeatures.filter((feature) => feature.kind === 'treasure'),
    keys: nodeFeatures.filter((feature) => feature.kind === 'key'),
    edgeTraps: adjacentEdges.flatMap((edge) => dungeon.layers.features.items.filter((feature) => feature.kind === 'trap' && feature.placement.kind === 'edge' && feature.placement.edgeId === edge.id).map((feature) => ({ feature, edge }))),
    doors: adjacentEdges.flatMap((edge) => dungeon.layers.features.items.filter((feature) => feature.kind === 'door' && feature.placement.kind === 'edge' && feature.placement.edgeId === edge.id).map((feature) => ({ feature, edge }))),
  };

  return <article className="visual-room-window">
    <header><div><p className="eyebrow">SALA</p><h2>{room.name}</h2></div><button type="button" className="window-close" onClick={onClose} aria-label={`Cerrar ficha de ${room.name}`}><X /></button></header>
    {description?.imageUrl && <img className="visual-room-image" src={description.imageUrl} alt={`Imagen de ${room.name}`} />}
    {description?.markdown ? <section><h3>Descripción</h3><div className="markdown-content">{description.markdown}</div></section> : <p className="hint">Esta sala no tiene descripción.</p>}
    <VisualFeatureSection title="Trampas en la sala" features={grouped.traps} />
    <VisualFeatureSection title="Tesoros" features={grouped.treasures} />
    <VisualFeatureSection title="Llaves" features={grouped.keys} />
    <section><h3>Conexiones disponibles</h3>{adjacentEdges.length === 0 ? <p className="hint">No hay conexiones.</p> : <ul className="visual-list">{adjacentEdges.map((edge) => {
      const destination = edge.sourceNodeId === room.id ? edge.targetNodeId : edge.sourceNodeId;
      const canTravel = edge.direction === 'two-way' || edge.sourceNodeId === room.id;
      return <li key={edge.id}><span className={canTravel ? 'connection-valid' : 'connection-invalid'}>{canTravel ? 'Disponible' : 'No disponible'}</span> <button type="button" className="room-link" onClick={() => onOpenRoom(destination)}>{roomName(destination)}</button> <small>({edge.kind}{edge.direction === 'one-way' ? canTravel ? ', salida' : ', entrada' : ', doble sentido'})</small></li>;
    })}</ul>}</section>
    <VisualAdjacentFeatureSection title="Trampas en conexiones contiguas" entries={grouped.edgeTraps} room={room} roomName={roomName} />
    <VisualAdjacentFeatureSection title="Puertas en conexiones contiguas" entries={grouped.doors} room={room} roomName={roomName} />
  </article>;
}

function VisualFeatureSection({ title, features }: { title: string; features: DungeonFeature[] }) {
  if (features.length === 0) return null;
  return <section><h3>{title}</h3><ul className="visual-list">{features.map((feature) => <li key={feature.id}><strong>{feature.name}</strong><VisualFeatureDetails feature={feature} /></li>)}</ul></section>;
}

function VisualAdjacentFeatureSection({ title, entries, room, roomName }: { title: string; entries: { feature: DungeonFeature; edge: { sourceNodeId: string; targetNodeId: string } }[]; room: RoomNode; roomName: (id: string) => string }) {
  if (entries.length === 0) return null;
  return <section><h3>{title}</h3><ul className="visual-list">{entries.map(({ feature, edge }) => <li key={feature.id}><strong>{feature.name}</strong> <small>hacia {roomName(edge.sourceNodeId === room.id ? edge.targetNodeId : edge.sourceNodeId)}</small><VisualFeatureDetails feature={feature} /></li>)}</ul></section>;
}

function VisualFeatureDetails({ feature }: { feature: DungeonFeature }) {
  const description = feature.kind === 'trap' ? `${feature.trapType === 'magical' ? 'Mágica' : 'Física'} · Disparador: ${feature.trigger || 'sin definir'} · Efecto: ${feature.effect || 'sin definir'}` : feature.kind === 'treasure' ? feature.treasure || 'Botín sin definir' : feature.kind === 'key' ? `Cerradura: ${feature.lockLabel}` : `Cerradura: ${feature.lockLabel}`;
  return <small className="feature-detail">{description}</small>;
}

function DescriptionEditor({ description, onSave }: { description?: ObjectDescription; onSave: (markdown: string, imageUrl: string) => void }) {
  const [markdown, setMarkdown] = useState(description?.markdown ?? '');
  const [imageUrl, setImageUrl] = useState(description?.imageUrl ?? '');
  return <section className="feature-controls"><h3>Descripción</h3><label>Markdown<textarea value={markdown} onChange={(event) => setMarkdown(event.target.value)} /></label><label>URL de imagen<input type="url" value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} placeholder="https://…" /></label><button type="button" onClick={() => onSave(markdown, imageUrl)}>Guardar descripción</button></section>;
}

function FeatureControls({ kinds, onAdd, features, onUpdate, onRemove, onDescriptionSave, descriptions }: { kinds: FeatureKind[]; onAdd: (kind: FeatureKind) => void; features: DungeonFeature[]; onUpdate: (feature: DungeonFeature) => void; onRemove: (featureId: string) => void; onDescriptionSave: (featureId: string, markdown: string, imageUrl: string) => void; descriptions: ObjectDescription[] }) {
  const labels: Record<FeatureKind, string> = { trap: 'Trampa', key: 'Llave', door: 'Puerta', treasure: 'Tesoro' };
  return <section className="feature-controls"><h3>Elementos</h3><div className="feature-buttons">{kinds.map((kind) => <button key={kind} className="secondary-button" type="button" onClick={() => onAdd(kind)}>+ {labels[kind]}</button>)}</div>{features.map((feature) => <FeatureEditor key={feature.id} feature={feature} onUpdate={onUpdate} onRemove={onRemove} description={descriptions.find((entry) => entry.target.kind === 'feature' && entry.target.featureId === feature.id)} onDescriptionSave={onDescriptionSave} />)}</section>;
}

function FeatureEditor({ feature, onUpdate, onRemove, description, onDescriptionSave }: { feature: DungeonFeature; onUpdate: (feature: DungeonFeature) => void; onRemove: (featureId: string) => void; description?: ObjectDescription; onDescriptionSave: (featureId: string, markdown: string, imageUrl: string) => void }) {
  const number = (value: string) => value === '' ? null : Math.max(1, Number(value) || 1);
  return <fieldset className="feature-editor"><legend>{feature.kind}</legend><label>Nombre<input value={feature.name} onChange={(event) => onUpdate({ ...feature, name: event.target.value })} /></label>
    {feature.kind === 'trap' && <><label>Tipo<select value={feature.trapType} onChange={(event) => onUpdate({ ...feature, trapType: event.target.value as 'magical' | 'physical' })}><option value="physical">Física</option><option value="magical">Mágica</option></select></label><label>Disparador<input value={feature.trigger} onChange={(event) => onUpdate({ ...feature, trigger: event.target.value })} /></label><label>Efecto<input value={feature.effect} onChange={(event) => onUpdate({ ...feature, effect: event.target.value })} /></label><label>DC desarmado<input type="number" min="1" value={feature.disarmDc ?? ''} onChange={(event) => onUpdate({ ...feature, disarmDc: number(event.target.value) })} /></label><label>DC detección<input type="number" min="1" value={feature.detectionDc ?? ''} onChange={(event) => onUpdate({ ...feature, detectionDc: number(event.target.value) })} /></label></>}
    {feature.kind === 'key' && <label>Label de cerradura<input value={feature.lockLabel} onChange={(event) => onUpdate({ ...feature, lockLabel: event.target.value })} /></label>}
    {(feature.kind === 'door' || feature.kind === 'treasure') && <><label>Label de cerradura<input value={feature.lockLabel ?? ''} onChange={(event) => { const value = event.target.value; if (feature.kind === 'door') onUpdate({ ...feature, lockLabel: value || feature.lockLabel }); else onUpdate({ ...feature, lockLabel: value || null }); }} /></label><label>DC ganzuado<input type="number" min="1" value={feature.lockpickDc ?? ''} onChange={(event) => onUpdate({ ...feature, lockpickDc: number(event.target.value) })} /></label><label>HP<input type="number" min="1" value={feature.hitPoints ?? ''} onChange={(event) => onUpdate({ ...feature, hitPoints: number(event.target.value) })} /></label><label>AC<input type="number" min="1" value={feature.armorClass ?? ''} onChange={(event) => onUpdate({ ...feature, armorClass: number(event.target.value) })} /></label></>}
    {feature.kind === 'treasure' && <label>Botín<textarea value={feature.treasure} onChange={(event) => onUpdate({ ...feature, treasure: event.target.value })} /></label>}
    <DescriptionEditor key={`feature-${feature.id}`} description={description} onSave={(markdown, imageUrl) => onDescriptionSave(feature.id, markdown, imageUrl)} />
    <button className="danger" type="button" onClick={() => { if (window.confirm(`¿Eliminar “${feature.name}”?`)) onRemove(feature.id); }}>Eliminar elemento</button>
  </fieldset>;
}
