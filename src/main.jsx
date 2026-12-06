import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { Scene } from './Scene.jsx';
import Plan from './Plan.jsx';
import PlanWindow, { usePlanWindow } from './PlanWindow.jsx';
import DimensionPanel from './DimensionPanel.jsx';
import { activeDimensionList, dimensionLength } from './dimensionLines.js';
import LightingPanel from './LightingPanel.jsx';
import ArtworkCatalog from './ArtworkCatalog.jsx';
import ArtworkIntakeInbox from './ArtworkIntakeInbox.jsx';
import ArtworkCrop, { FULL_IMAGE } from './ArtworkCrop.jsx';
import { imageMarginsProblem } from './imageMargins.js';
import { cropReady } from './imagePerspective.js';
import CloudProjects from './CloudProjects.jsx';
import { cloudURL, parseCloudURL, readCloudProject } from './cloudStorage.js';
import PackingFields from './PackingFields.jsx';
import ArtworkLabelOptions from './ArtworkLabelOptions.jsx';
import ArtworkArrangement from './ArtworkArrangement.jsx';
import ArtworkBatchDialog from './ArtworkBatchDialog.jsx';
import ArtworkDetails from './ArtworkDetails.jsx';
import ObjectContextMenu from './ObjectContextMenu.jsx';
import PlacementImages from './PlacementImages.jsx';
import { SceneObjectLibrary, SceneObjectInspector } from './SceneObjects.jsx';
import {
  moveSupportedScreen,
  newSceneObject,
  placeScreenOnSupport,
  silhouettes,
  validateSceneObject,
} from './sceneObjects.js';
import './object-actions.css';
import {
  SteelFrameLibrary,
  SteelFrameInspector,
  FrameShapeEditor,
  SteelSectionEditor,
} from './SteelFrames.jsx';
import { newSteelFrame, validateFrame, frameGeometry } from './steelFrames.js';
import { SteelLineControls, SteelLineInspector } from './SteelLines.jsx';
import { SteelLineFaceList, SteelLineFaceInspector } from './SteelLineFaces.jsx';
import { detectSteelLineFaces, pruneSteelLineMembranes } from './steelLineFaces.js';
import {
  newSteelLine,
  steelLineEndpoints,
  steelPlaneCenter,
  moveSteelPlane,
} from './steelLinePlacement.js';
import { arrangeArtworks } from './artworkArrangement.js';
import {
  addSuppliedArtworks,
  CATALOG_FIELDS,
  DISPLAY_METHODS,
  DIMENSION_STATUSES,
  hasDimensions,
  placementProblem,
  inventoryProblem,
  quantityLimit,
  mergeCatalog,
} from './catalog.js';
import { PartitionLibrary, PartitionInspector, RailEditor } from './Partitions.jsx';
import { assertPartitionClear, partitionArtworkProblem } from './partitionPlacement.js';
import {
  sameWallSurface,
  wallCoordinate,
  wallSpan,
  wallSurfaceId,
  wallSurfaceName,
} from './wallSurfaces.js';
import {
  createProject,
  validateProject,
  walls,
  fitPlacement,
  layoutIssues,
  positionOnWall,
  DIMENSIONS,
  uid,
  format,
  fitPartition,
  partitionGeometry,
} from './domain.js';
import {
  readProject,
  saveProject,
  readImage,
  validateImageFile,
  cropSavedImage,
  download,
} from './storage.js';
import {
  newArtworkBatch,
  movedPlacements,
  assertInventoryChange,
  placementImage,
  unsupportedBridgedPlacements,
} from './artworkPlacement.js';
import './style.css';
import './partitions.css';
import './lighting.css';
import './catalog.css';
import './artwork-placement.css';
import './steel-frames.css';

const EMPTY_SELECTION = [];

function selectId(ids, id, multi, keepGroup) {
  if (!id) return EMPTY_SELECTION;
  if (ids.includes(id)) {
    if (multi) return ids.filter((value) => value !== id);
    if (keepGroup || ids.length === 1) return ids;
  }
  return multi ? [...ids, id] : [id];
}

function Icon({ name, size = 18, ...props }) {
  const paths = {
    plus: 'M12 5v14M5 12h14',
    cube: 'm12 3 9 5v9l-9 5-9-5V8l9-5Zm0 9 9-4m-9 4L3 8m9 4v10',
    plan: 'M3 3h18v18H3V3Zm7 0v10H3m7 0h11',
    split: 'M3 4h18v16H3V4Zm9 0v16',
    walk: 'M13 5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm-3 16 2-6-3-3 2-5 4 4h4m-7 4 5 6M5 13l3-4',
    vr: 'M4 7h16l2 10h-7l-3-3-3 3H2L4 7Zm3 4h1m8 0h1',
    undo: 'M8 4 3 9l5 5M3 9h11a6 6 0 0 1 0 12',
    redo: 'm16 4 5 5-5 5m5-5H10a6 6 0 0 0 0 12',
    download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
    upload: 'M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5',
    fit: 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5',
    grid: 'M3 3h18v18H3V3Zm6 0v18m6-18v18M3 9h18M3 15h18',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
    image: 'M3 3h18v18H3V3Zm0 14 6-6 4 4 3-3 5 5M15 7h.01',
    check: 'm5 12 4 4L19 6',
    close: 'm6 6 12 12M6 18 18 6',
    copy: 'M8 8h13v13H8V8ZM16 8V3H3v13h5',
    trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
    info: 'M12 11v6m0-10h.01M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z',
    arrow: 'M4 12h16m-6-6 6 6-6 6',
    layers: 'm12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5',
    ruler: 'm3 17 14-14 4 4L7 21l-4-4Zm7-7 2 2m2-6 2 2m-10 6 2 2',
    camera: 'M8 6l2-3h4l2 3h5v15H3V6h5Zm4 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
    chevron: 'm9 5 7 7-7 7',
    panelLeft: 'M3 4h18v16H3V4Zm6 0v16m6-12-4 4 4 4',
    panelRight: 'M3 4h18v16H3V4Zm12 0v16m-6-12 4 4-4 4',
    popout: 'M14 3h7v7m0-7L10 14M10 3H3v18h18v-7',
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d={paths[name] || paths.info} />
    </svg>
  );
}
function Button({ icon, children, className = '', ...p }) {
  return (
    <button className={`button ${className}`} {...p}>
      {icon && <Icon name={icon} />} {children}
    </button>
  );
}
function NumberField({
  label,
  value,
  onChange,
  min = 0,
  max = 150000,
  step = 1,
  unit = 'mm',
  testId,
  nullable = false,
}) {
  const [v, set] = useState(value ?? '');
  useEffect(() => set(value ?? ''), [value]);
  return (
    <label className="number-field">
      <span>{label}</span>
      <div>
        <input
          data-testid={testId}
          aria-label={label}
          type="number"
          min={min}
          max={max}
          step={step}
          value={v}
          onChange={(e) => set(e.target.value)}
          onBlur={() => {
            if (v === '' && nullable) {
              if (value !== null) onChange(null);
              set(value ?? '');
              return;
            }
            const n = Math.round(Number(v));
            if (v === '' || !Number.isFinite(n) || n < min || n > max) {
              set(value ?? '');
              return;
            }
            if (n !== value) {
              onChange(n);
              set(value ?? '');
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
        <small>{unit}</small>
      </div>
    </label>
  );
}
function Modal({ title, subtitle, onClose, children, wide = false }) {
  const root = useRef();
  useEffect(() => {
    const doc = root.current.ownerDocument;
    const ownerWindow = doc.defaultView;
    const before = doc.activeElement;
    root.current?.focus();
    const key = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab') {
        const focusables = [
          ...root.current.querySelectorAll('button,input,select,textarea,a[href]'),
        ].filter((el) => !el.disabled);
        const first = focusables[0],
          last = focusables.at(-1);
        if (e.shiftKey && doc.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && doc.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    ownerWindow.addEventListener('keydown', key);
    return () => {
      ownerWindow.removeEventListener('keydown', key);
      before?.focus();
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        ref={root}
        tabIndex={-1}
        className={`modal ${wide ? 'wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-heading">
          <div>
            <p className="eyebrow">MA / EXHIBITION PLANNER</p>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-button" aria-label="閉じる" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
const ArtworkCard = React.memo(function ArtworkCard({
  art,
  count,
  limit,
  addProblem,
  index,
  current,
  placing,
  compact,
  onEdit,
  onAdd,
  onBatch,
  onContextMenu,
}) {
  return (
    <article
      className={`art-card ${current ? 'current' : ''}`}
      onContextMenu={(event) => onContextMenu(event, 'artwork-catalog', art.id)}
    >
      {!compact && (
        <div className="art-thumb">
          {art.image ? (
            <img src={art.image} alt={art.title} loading="lazy" />
          ) : (
            <div className="no-art-image">
              <Icon name="image" />
              画像未登録
            </div>
          )}
          <span>{String(index + 1).padStart(2, '0')}</span>
        </div>
      )}
      <div className="art-card-body">
        <h3>{art.title}</h3>
        <p className="art-metadata">
          {[art.artist, art.year, art.attribute].filter(Boolean).join(' / ')}
        </p>
        <p>
          {art.dimensionStatus && art.dimensionStatus !== 'supplied'
            ? `${DIMENSION_STATUSES[art.dimensionStatus]} / `
            : ''}
          {hasDimensions(art)
            ? `${format(art.width)} × ${format(art.height)} × ${format(art.depth)} mm`
            : `実寸未入力 / 厚み ${format(art.depth)} mm`}
        </p>
        {!compact && (art.sizeText || art.quantity !== undefined) && (
          <p className="art-size-source">
            {art.sizeText}
            {art.sizeText ? ' / ' : ''}
            {art.quantity
              ? `${art.quantity}点${art.notes?.includes('くらい') ? '程度' : ''}`
              : '点数未定'}
          </p>
        )}
        <div className="card-actions">
          <span className={count ? 'placed' : ''}>
            {count} / {limit ?? '数量未定'} 点配置中
          </span>
          <button aria-label={`${art.title}を編集`} onClick={() => onEdit(art.id)}>
            編集
          </button>
          <button
            className="add-button"
            aria-label={`${art.title}を配置`}
            disabled={!!addProblem}
            title={addProblem || '壁に沿ってプレビューし、クリックして1点配置'}
            aria-pressed={placing}
            onClick={() => onAdd(art.id)}
          >
            <Icon name="plus" size={15} />
          </button>
        </div>
        {limit - count >= 2 && (
          <button
            className="batch-add-button"
            disabled={!!addProblem}
            aria-label={`${art.title}をまとめて配置`}
            onClick={() => onBatch(art.id)}
          >
            まとめて配置（残り{limit - count}点）
          </button>
        )}
      </div>
    </article>
  );
});

function App() {
  const [history, setHistory] = useState(() => ({
    past: [],
    present: createProject(),
    future: [],
  }));
  const project = history.present;
  const displaySettings = project.displaySettings;
  const {
    floorLines: showRails,
    view,
    grid,
    cutawayRoof,
    eyeHeight: eye,
    dimensions,
  } = displaySettings;
  const steelLineSettings = project.steelLineSettings;
  function setDisplayPreferences(changes) {
    // View controls stay saved without taking the place of an editing undo step.
    setHistory((h) => {
      const values = changes(h.present.displaySettings);
      if (Object.entries(values).every(([key, value]) => value === h.present.displaySettings[key]))
        return h;
      const apply = (p) => ({ ...p, displaySettings: { ...p.displaySettings, ...values } });
      return { past: h.past.map(apply), present: apply(h.present), future: h.future.map(apply) };
    });
  }
  function setDisplaySetting(key, value, checkpoint = true) {
    if (!checkpoint) {
      setDisplayPreferences((settings) => ({
        [key]: typeof value === 'function' ? value(settings[key]) : value,
      }));
      return;
    }
    update((d) => {
      d.displaySettings[key] = typeof value === 'function' ? value(d.displaySettings[key]) : value;
    });
  }
  const setView = (value) => setDisplaySetting('view', value, false);
  const setGrid = (value) => setDisplaySetting('grid', value, false);
  const setCutawayRoof = (value) => setDisplaySetting('cutawayRoof', value, false);
  const setEye = (value) => setDisplaySetting('eyeHeight', value, false);
  const setDimensions = (value) => setDisplaySetting('dimensions', value, false);
  const setShowRails = (value) => setDisplaySetting('floorLines', value, false);
  function setSteelLineSettings(value) {
    update((d) => {
      d.steelLineSettings = typeof value === 'function' ? value(d.steelLineSettings) : value;
    }, false);
  }
  const [loaded, setLoaded] = useState(false),
    [saveStatus, setSaveStatus] = useState('読込中'),
    [storageEnabled, setStorageEnabled] = useState(true);
  const [cloudSession, setCloudSession] = useState(null);
  const [cloudFile, setCloudFile] = useState(null);
  const [cloudPending, setCloudPending] = useState(null);
  const [cloudError, setCloudError] = useState('');
  const cloudNavigation = useRef(0);
  useEffect(() => {
    if (!cloudSession) return;
    const remaining = cloudSession.expiresAt - Date.now();
    if (remaining <= 0) {
      setCloudSession(null);
      return;
    }
    const timer = setTimeout(() => setCloudSession(null), remaining);
    return () => clearTimeout(timer);
  }, [cloudSession]);
  const [partitionSelection, setPartitionSelection] = useState(EMPTY_SELECTION),
    [partitionFace, setPartitionFace] = useState('front');
  const [selectedSteelFrame, setSelectedSteelFrame] = useState(null);
  const [selectedSceneObject, setSelectedSceneObject] = useState(null);
  const [contextTarget, setContextTarget] = useState(null);
  const closeContextMenu = useCallback(() => setContextTarget(null), []);
  const [placingPartition, setPlacingPartition] = useState(false),
    [partitionPreview, setPartitionPreview] = useState(null);
  const cancelPartitionPlacement = useCallback(() => {
    setPlacingPartition(false);
    setPartitionPreview(null);
  }, []);
  const [selectedSteelLineFace, setSelectedSteelLineFace] = useState(null);
  const [groupMoveEnabled, setGroupMoveEnabled] = useState(true);
  const [artworkSelection, setSelected] = useState(['p-1']),
    [mode, setMode] = useState('orbit'),
    [inspectorTab, setInspectorTab] = useState('placement'),
    [camera, setCamera] = useState(null);
  const [walkStartPosition, setWalkStartPosition] = useState(null);
  const [walkAdjusting, setWalkAdjusting] = useState(false);
  const [modal, setModal] = useState(null),
    [notice, setNotice] = useState(''),
    [compareId, setCompareId] = useState(''),
    [filter, setFilter] = useState(''),
    [libraryTab, setLibraryTab] = useState('artworks');
  const collapsedPanels = {
    library: !displaySettings.libraryPanel,
    inspector: !displaySettings.inspectorPanel,
  };
  function setCollapsedPanels(value) {
    setDisplayPreferences((settings) => {
      const current = { library: !settings.libraryPanel, inspector: !settings.inspectorPanel };
      const next = typeof value === 'function' ? value(current) : value;
      return { libraryPanel: !next.library, inspectorPanel: !next.inspector };
    });
  }
  const [planWindow, openPlanWindow] = usePlanWindow((message) => setNotice(message));
  useEffect(closeContextMenu, [planWindow]);
  const [placingArtworkId, setPlacingArtworkId] = useState(null),
    [placingArtworkBatch, setPlacingArtworkBatch] = useState(null),
    [movingPlacementId, setMovingPlacementId] = useState(null),
    [movingPlacementIds, setMovingPlacementIds] = useState([]),
    [placementPreview, setPlacementPreview] = useState(null);
  const [drawingSteelLines, setDrawingSteelLines] = useState(false),
    [steelLineStart, setSteelLineStart] = useState(null),
    [steelLinePreview, setSteelLinePreview] = useState(null);
  const [steelLinePhase, setSteelLinePhase] = useState('plane');
  const steelLineTool = drawingSteelLines
    ? { ...steelLineSettings, start: steelLineStart, phase: steelLinePhase }
    : null;
  useEffect(closeContextMenu, [project, view, mode, walkAdjusting, modal, libraryTab]);
  useEffect(cancelPartitionPlacement, [project.activeLayoutId, modal, libraryTab]);
  useEffect(() => {
    if (mode !== 'orbit') cancelPartitionPlacement();
    if (mode !== 'walk') setWalkAdjusting(false);
    if (mode !== 'walk-start') setWalkStartPosition(null);
  }, [mode]);
  useEffect(() => setPartitionPreview(null), [view]);
  const cancelSteelLine = useCallback(() => {
    setDrawingSteelLines(false);
    setSteelLinePhase('plane');
    setSteelLineStart(null);
    setSteelLinePreview(null);
  }, []);
  const moveSteelWorkplane = useCallback(
    (position) => setSteelLineSettings((s) => moveSteelPlane(s, position)),
    [],
  );
  function changeSteelLineSettings(next) {
    if (next.snap !== steelLineSettings.snap || next.orthogonal !== steelLineSettings.orthogonal)
      setSteelLinePreview(null);
    if (
      drawingSteelLines &&
      (next.plane !== steelLineSettings.plane ||
        steelPlaneCenter(next).some((v, i) => v !== steelPlaneCenter(steelLineSettings)[i]))
    ) {
      setSteelLinePhase('plane');
      setSteelLinePreview(null);
    }
    setSteelLineSettings(next);
  }
  const confirmSteelWorkplane = useCallback(() => {
    setSteelLinePhase('draw');
    setSteelLinePreview(null);
  }, []);
  useEffect(cancelSteelLine, [project.activeLayoutId, modal]);
  useEffect(() => {
    if (view !== 'three' || mode !== 'orbit' || libraryTab !== 'steel') cancelSteelLine();
  }, [view, mode, libraryTab]);
  const scene = useRef(),
    fileImport = useRef();
  const revision = useRef(0),
    queue = useRef(Promise.resolve());
  const layout = project.layouts.find((l) => l.id === project.activeLayoutId),
    compare = project.layouts.find((l) => l.id === compareId && l.id !== layout.id);
  const dimensionState = layout.dimensionLines;
  const dimensionList = activeDimensionList(dimensionState);
  const [addingDimension, setAddingDimension] = useState(false);
  const [dimensionStart, setDimensionStart] = useState(null);
  const [dimensionPreview, setDimensionPreview] = useState(null);
  const dimensionTool = addingDimension
    ? { start: dimensionStart, snap: dimensionState.snap, orthogonal: dimensionState.orthogonal }
    : null;
  const cancelDimension = useCallback(() => {
    setAddingDimension(false);
    setDimensionStart(null);
    setDimensionPreview(null);
  }, []);
  useEffect(cancelDimension, [layout.id, dimensionState.activeSetId, modal, libraryTab]);
  const previewDimension = useCallback((point) => {
    setDimensionPreview((previous) =>
      point?.join(',') === previous?.join(',') ? previous : point,
    );
  }, []);
  const artworkPlacementGroups = useMemo(() => {
    const byArtwork = new Map();
    const byPlacement = new Map();
    for (const { id, artworkId } of layout.placements) {
      if (!byArtwork.has(artworkId)) byArtwork.set(artworkId, new Set());
      const group = byArtwork.get(artworkId);
      group.add(id);
      byPlacement.set(id, group);
    }
    return byPlacement;
  }, [layout.placements]);
  const selected = useMemo(() => {
    if (!groupMoveEnabled) return artworkSelection;
    const ids = new Set();
    for (const id of artworkSelection) {
      if (ids.has(id)) continue;
      ids.add(id);
      for (const member of artworkPlacementGroups.get(id) || []) ids.add(member);
    }
    return [...ids];
  }, [artworkSelection, artworkPlacementGroups, groupMoveEnabled]);
  const parts = layout.partitions;
  const selectedPartitions = useMemo(
    () => partitionSelection.filter((id) => parts.some((p) => p.id === id)),
    [parts, partitionSelection],
  );
  const activePart = parts.find((p) => p.id === selectedPartitions[0]);
  const steelFrames = layout.steelFrames || [],
    activeSteelFrame = steelFrames.find((f) => f.id === selectedSteelFrame);
  const sceneObjects = layout.sceneObjects || [];
  const activeSceneObject = sceneObjects.find((o) => o.id === selectedSceneObject);
  useEffect(() => setPartitionSelection(EMPTY_SELECTION), [project.activeLayoutId]);
  useEffect(() => setSelectedSceneObject(null), [project.activeLayoutId]);
  useEffect(() => setSelectedSteelFrame(null), [project.activeLayoutId]);
  useEffect(() => setSelectedSteelLineFace(null), [project.activeLayoutId]);
  const steelLineFaces = useMemo(() => detectSteelLineFaces(steelFrames), [steelFrames]),
    activeSteelLineFace = steelLineFaces.find((face) => face.id === selectedSteelLineFace);
  const ws = useMemo(
    () => walls(project.building, parts, project.rails),
    [project.building, parts, project.rails],
  );
  const wallsById = useMemo(() => new Map(ws.map((wall) => [wall.id, wall])), [ws]);
  const p = layout.placements.find((p) => p.id === selected[0]),
    a = project.artworks.find((a) => a.id === p?.artworkId),
    w = wallsById.get(p?.wallId);
  const mountingSurface = wallsById.get(wallSurfaceId(w));
  const mountingSpan = mountingSurface && wallSpan(mountingSurface);
  const artworkCards = useMemo(() => {
    if (libraryTab !== 'artworks') return [];
    const search = filter.toLowerCase();
    const placementsByArtwork = new Map();
    for (const placement of layout.placements) {
      if (!placementsByArtwork.has(placement.artworkId))
        placementsByArtwork.set(placement.artworkId, []);
      placementsByArtwork.get(placement.artworkId).push(placement);
    }
    return project.artworks.flatMap((art) => {
      if (
        search &&
        ![art.title, art.artist, ...Object.keys(CATALOG_FIELDS).map((key) => art[key])]
          .join(' ')
          .toLowerCase()
          .includes(search)
      )
        return [];
      const placements = placementsByArtwork.get(art.id) || EMPTY_SELECTION;
      return [
        {
          art,
          count: placements.length,
          limit: quantityLimit(art),
          addProblem: placementProblem(art) || inventoryProblem(art, placements),
        },
      ];
    });
  }, [libraryTab, filter, layout.placements, project.artworks]);
  const selectedWallIds = new Set(
    layout.placements
      .filter((q) => selected.includes(q.id))
      .map((q) => wallSurfaceId(wallsById.get(q.wallId))),
  );
  const issues = useMemo(() => layoutIssues(project), [project]);
  const labelSettings = project.artworkLabels;
  const placingArt = project.artworks.find((art) => art.id === placingArtworkId);
  const movingArt = project.artworks.find(
    (art) => art.id === layout.placements.find((p) => p.id === movingPlacementId)?.artworkId,
  );
  const cancelPlacement = useCallback(() => {
    setPlacingArtworkId(null);
    setPlacingArtworkBatch(null);
    setMovingPlacementId(null);
    setMovingPlacementIds(EMPTY_SELECTION);
    setPlacementPreview(null);
  }, []);
  const startArtworkMove = useCallback((id, ids = [id]) => {
    setMovingPlacementId(id);
    setMovingPlacementIds(ids);
    setPlacementPreview(null);
    setNotice('');
  }, []);
  const endArtworkMove = useCallback(() => {
    setMovingPlacementId(null);
    setMovingPlacementIds([]);
    setPlacementPreview(null);
  }, []);
  const handlePlacementPreview = useCallback((result) => {
    setPlacementPreview(result);
    if (result?.valid) setNotice('');
  }, []);
  useEffect(cancelPlacement, [project.activeLayoutId]);
  useEffect(() => {
    if (modal) cancelPlacement();
  }, [modal]);
  useEffect(() => {
    if (placingArtworkId && !placingArt) cancelPlacement();
  }, [placingArtworkId, placingArt]);
  const tell = useCallback((message) => setNotice(message), []);
  function chooseWalkStart() {
    if (mode !== 'orbit') return;
    cancelDimension();
    cancelPartitionPlacement();
    cancelSteelLine();
    cancelPlacement();
    tell('');
    setWalkStartPosition(null);
    setMode('walk-start');
  }
  function toggleWalkAdjustment() {
    if (walkAdjusting) cancelPlacement();
    setWalkAdjusting(!walkAdjusting);
  }
  const applyOpenedProject = useCallback(
    (data) => {
      const d = validateProject(data);
      cancelDimension();
      setHistory((h) => ({ past: [...h.past.slice(-39), h.present], present: d, future: [] }));
      setStorageEnabled(true);
      setSelected([]);
      setPartitionSelection(EMPTY_SELECTION);
      setSelectedSteelFrame(null);
      setSelectedSceneObject(null);
      setCompareId('');
    },
    [cancelDimension],
  );
  function markCloudFile(file) {
    setCloudFile(file);
    window.history.replaceState(null, '', cloudURL(file.config, file.path));
  }
  async function openCloudFile(path, session) {
    const result = await readCloudProject(session.config, session.token, path);
    applyOpenedProject(result.project);
    markCloudFile(result.file);
    setCloudPending(null);
    setCloudError('');
    setModal(null);
    tell('GitHubの保存を開きました。直前の状態へは「元に戻す」で戻せます');
  }
  useEffect(() => {
    let live = true;
    async function start() {
      try {
        const d = (await readProject()) || createProject();
        if (!live) return;
        if (d) {
          // Migrate the former browser-only preference only for local legacy data.
          if (d.displaySettings?.floorLines === undefined) {
            let floorLines = true;
            try {
              floorLines = localStorage.getItem('ma:show-floor-lines') !== 'false';
            } catch {}
            d.displaySettings = { ...d.displaySettings, floorLines };
          }
          if (
            d.displaySettings?.libraryPanel === undefined ||
            d.displaySettings?.inspectorPanel === undefined
          ) {
            let panels;
            try {
              panels = JSON.parse(localStorage.getItem('ma:collapsed-panels'));
            } catch {}
            d.displaySettings = {
              ...d.displaySettings,
              libraryPanel: d.displaySettings?.libraryPanel ?? panels?.library !== true,
              inspectorPanel: d.displaySettings?.inspectorPanel ?? panels?.inspector !== true,
            };
          }
          validateProject(addSuppliedArtworks(d));
          setHistory({ past: [], present: d, future: [] });
          setSelected([]);
        }
      } catch (err) {
        if (!live) return;
        setStorageEnabled(false);
        setSaveStatus('保存停止');
        tell(`保存データを開けません。既存データ保護のため自動保存を停止しました：${err.message}`);
      }
      try {
        const link = parseCloudURL(window.location.href);
        if (link) {
          setCloudPending(link);
          const result = await readCloudProject(link.config, '', link.path);
          if (!live) return;
          applyOpenedProject(result.project);
          setCloudFile(result.file);
          setCloudPending(null);
        }
      } catch (err) {
        if (!live) return;
        setCloudError(`URLの保存を開けませんでした：${err.message}`);
        setModal('cloud');
      }
      if (live) setLoaded(true);
    }
    start();
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    let live = true;
    const navigate = async () => {
      const attempt = ++cloudNavigation.current;
      setCloudFile(null);
      setCloudPending(null);
      setCloudError('');
      try {
        const link = parseCloudURL(window.location.href);
        if (!link) return;
        setCloudPending(link);
        setLoaded(false);
        const connected = cloudSession?.config;
        const token =
          connected &&
          connected.owner === link.config.owner &&
          connected.repo === link.config.repo &&
          connected.branch === link.config.branch
            ? cloudSession.token
            : '';
        const result = await readCloudProject(link.config, token, link.path);
        if (!live || cloudNavigation.current !== attempt) return;
        applyOpenedProject(result.project);
        setCloudFile(result.file);
        setCloudPending(null);
        setModal(null);
      } catch (err) {
        if (!live || cloudNavigation.current !== attempt) return;
        setCloudError(`URLの保存を開けませんでした：${err.message}`);
        setModal('cloud');
      } finally {
        if (live && cloudNavigation.current === attempt) setLoaded(true);
      }
    };
    window.addEventListener('hashchange', navigate);
    return () => {
      live = false;
      window.removeEventListener('hashchange', navigate);
    };
  }, [cloudSession, applyOpenedProject]);
  useEffect(() => {
    if (!loaded || !storageEnabled) return;
    const r = ++revision.current;
    setSaveStatus('保存中…');
    const timer = setTimeout(() => {
      queue.current = queue.current.catch(() => {}).then(() => saveProject(project));
      queue.current
        .then(() => {
          if (revision.current === r) setSaveStatus('保存済み');
        })
        .catch(() => {
          if (revision.current === r) {
            setSaveStatus('保存失敗');
            tell('ブラウザー保存に失敗しました。JSONを書き出して保管してください');
          }
        });
    }, 400);
    return () => clearTimeout(timer);
  }, [project, loaded, storageEnabled]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 6500);
    return () => clearTimeout(timer);
  }, [notice]);
  const update = useCallback(
    (fn, checkpoint = true) =>
      setHistory((h) => {
        const next = structuredClone(h.present);
        try {
          fn(next);
          pruneSteelLineMembranes(next);
          validateProject(next);
          assertInventoryChange(h.present, next);
        } catch (err) {
          setTimeout(() => tell(err.message), 0);
          return h;
        }
        return {
          past: checkpoint ? [...h.past.slice(-39), h.present] : h.past,
          present: next,
          future: checkpoint ? [] : h.future,
        };
      }),
    [],
  );
  const undo = useCallback(() => {
    cancelPartitionPlacement();
    cancelDimension();
    setHistory((h) =>
      h.past.length
        ? { past: h.past.slice(0, -1), present: h.past.at(-1), future: [h.present, ...h.future] }
        : h,
    );
  }, []);
  const redo = useCallback(() => {
    cancelPartitionPlacement();
    cancelDimension();
    setHistory((h) =>
      h.future.length
        ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) }
        : h,
    );
  }, []);
  function updateDimensions(change) {
    update((d) => change(d.layouts.find((l) => l.id === layout.id).dimensionLines));
  }
  function startDimension() {
    cancelPlacement();
    cancelPartitionPlacement();
    cancelSteelLine();
    closeContextMenu();
    if (mode === 'walk-start') setMode('orbit');
    if (!dimensionState.visible)
      updateDimensions((state) => {
        state.visible = true;
      });
    setAddingDimension(true);
  }
  function commitDimensionPoint(point) {
    if (!dimensionStart) {
      setDimensionStart(point);
      return;
    }
    const line = { id: uid(), start: dimensionStart, end: point };
    if (!dimensionLength(line)) {
      tell('始点と異なる位置を選んでください');
      return;
    }
    updateDimensions((state) => activeDimensionList(state).lines.push(line));
    cancelDimension();
  }
  function deleteDimension(id) {
    updateDimensions((state) => {
      const list = activeDimensionList(state);
      list.lines = list.lines.filter((line) => line.id !== id);
    });
  }
  const dimensionControls = {
    dimensionLines: dimensionState.visible ? dimensionList.lines : EMPTY_SELECTION,
    dimensionTool,
    dimensionPreview,
    onDimensionPreview: previewDimension,
    onDimensionPoint: commitDimensionPoint,
  };
  const select = useCallback(
    (id, multi = false, keepGroup = false) => {
      setSelectedSceneObject(null);
      cancelPartitionPlacement();
      setSelectedSteelLineFace(null);
      cancelSteelLine();
      setSelectedSteelFrame(null);
      setPartitionSelection(EMPTY_SELECTION);
      setSelected((ids) => {
        if (!id) return [];
        const group = groupMoveEnabled ? artworkPlacementGroups.get(id) : null;
        const isMember = (value) => value === id || group?.has(value);
        const wasSelected = ids.some(isMember);
        if (multi) return wasSelected ? ids.filter((value) => !isMember(value)) : [...ids, id];
        if (!keepGroup || !wasSelected) return [id];
        if (group?.size > 1 && ids[0] !== id)
          return [id, ...ids.filter((value) => !isMember(value))];
        return ids;
      });
    },
    [artworkPlacementGroups, groupMoveEnabled],
  );
  const artworkMoveIds = (id, multi) => {
    if (!groupMoveEnabled) return [id];
    if (selected.includes(id)) return selected;
    const group = artworkPlacementGroups.get(id) || [id];
    return multi ? [...selected, ...group] : [...group];
  };
  const selectPartition = useCallback((id, multi = false, keepGroup = false) => {
    setSelectedSceneObject(null);
    cancelPartitionPlacement();
    setSelectedSteelLineFace(null);
    cancelSteelLine();
    setSelectedSteelFrame(null);
    setSelected(EMPTY_SELECTION);
    setPartitionSelection((ids) => selectId(ids, id, multi, keepGroup));
  }, []);
  const selectSteelFrame = useCallback((id) => {
    setSelectedSceneObject(null);
    cancelPartitionPlacement();
    setSelectedSteelLineFace(null);
    cancelSteelLine();
    cancelPlacement();
    setSelected([]);
    setPartitionSelection(EMPTY_SELECTION);
    setSelectedSteelFrame(id);
    setInspectorTab('placement');
  }, []);
  const openObjectMenu = useCallback(
    (target) => {
      if (!target) return closeContextMenu();
      cancelPlacement();
      cancelPartitionPlacement();
      cancelSteelLine();
      if (target.type === 'artwork-catalog' || target.type === 'dimension') {
        setContextTarget(target);
        return;
      }
      if (target.type === 'artwork') select(target.id, false, true);
      else if (target.type === 'partition') selectPartition(target.id, false, true);
      else if (target.type === 'steel-line-face') selectSteelLineFace(target.id);
      else if (target.type === 'scene-object') selectSceneObject(target.id);
      else selectSteelFrame(target.id);
      setContextTarget(target);
    },
    [select],
  );
  const openSidebarMenu = useCallback(
    (event, type, id) => {
      event.preventDefault();
      openObjectMenu({ type, id, x: event.clientX, y: event.clientY, anchor: event.currentTarget });
    },
    [openObjectMenu],
  );
  const selectSteelLineFace = useCallback((id) => {
    setSelectedSceneObject(null);
    cancelPartitionPlacement();
    cancelSteelLine();
    cancelPlacement();
    setSelected([]);
    setPartitionSelection(EMPTY_SELECTION);
    setSelectedSteelFrame(null);
    setSelectedSteelLineFace(id);
    setInspectorTab('placement');
  }, []);
  const changeSteelLineFace = useCallback(
    (id, changes) =>
      update((d) => {
        const l = d.layouts.find((l) => l.id === d.activeLayoutId),
          face = detectSteelLineFaces(l.steelFrames).find((f) => f.id === id);
        if (!face) throw new Error('閉じたライン面がありません');
        if (changes.enabled === false) {
          l.steelLineMembranes = l.steelLineMembranes.filter((m) => m.faceId !== id);
          return;
        }
        let membrane = l.steelLineMembranes.find((m) => m.faceId === id);
        if (!membrane) {
          membrane = { faceId: id, lineIds: face.lineIds, color: '#edf4ef', opacity: 0.35 };
          l.steelLineMembranes.push(membrane);
        }
        if (changes.color !== undefined) membrane.color = changes.color;
        if (changes.opacity !== undefined) membrane.opacity = changes.opacity;
      }),
    [update],
  );
  function startSteelLines(fromFrame) {
    cancelPartitionPlacement();
    setSelectedSteelLineFace(null);
    cancelPlacement();
    setView('three');
    setMode('orbit');
    setLibraryTab('steel');
    setSelected([]);
    setPartitionSelection(EMPTY_SELECTION);
    setSelectedSteelFrame(null);
    setInspectorTab('placement');
    const point = fromFrame?.kind === 'line' ? steelLineEndpoints(fromFrame)[1] : null;
    if (point)
      setSteelLineSettings((s) => moveSteelPlane({ ...s, sectionId: fromFrame.sectionId }, point));
    setSteelLineStart(point);
    setSteelLinePreview(null);
    setDrawingSteelLines(true);
    setSteelLinePhase('plane');
  }
  const commitSteelLinePoint = useCallback(
    (preview) => {
      if (!preview?.valid || !preview.point) return;
      if (!steelLineStart) {
        setSteelLineStart(preview.point);
        setSteelLinePreview(null);
        return;
      }
      try {
        const frame = newSteelLine(
          project,
          steelLineStart,
          preview.point,
          steelLineSettings.sectionId,
        );
        // Validate capacity before advancing a continuous chain.
        const next = structuredClone(project);
        next.layouts.find((l) => l.id === next.activeLayoutId).steelFrames.push(frame);
        validateProject(next);
        update((d) => d.layouts.find((l) => l.id === d.activeLayoutId).steelFrames.push(frame));
        setSelectedSteelFrame(frame.id);
        setSteelLineStart(steelLineSettings.continuous ? preview.point : null);
        setSteelLinePreview(null);
        if (!steelLineSettings.continuous) setDrawingSteelLines(false);
      } catch (err) {
        tell(err.message);
      }
    },
    [project, steelLineStart, steelLineSettings, update, tell],
  );
  const changeSteelFrame = useCallback(
    (id, changes) =>
      update((d) => {
        const frames = d.layouts.find((l) => l.id === d.activeLayoutId).steelFrames;
        const index = frames.findIndex((f) => f.id === id);
        if (index >= 0) frames[index] = validateFrame({ ...frames[index], ...changes }, d);
      }),
    [],
  );
  function addSteelFrame(shapeId) {
    try {
      const frame = newSteelFrame(project, shapeId);
      update((d) => d.layouts.find((l) => l.id === d.activeLayoutId).steelFrames.push(frame));
      selectSteelFrame(frame.id);
    } catch (err) {
      tell(err.message);
    }
  }
  function duplicateSteelFrame(frame) {
    const copy = structuredClone(frame);
    copy.id = uid();
    copy.name += ' コピー';
    // Prefer an offset but retain an in-bounds copy if there is no room alongside it.
    for (const [dx, dz] of [
      [500, 500],
      [-500, 500],
      [0, 0],
    ]) {
      copy.x = frame.x + dx;
      copy.z = frame.z + dz;
      try {
        validateFrame(copy, project);
        break;
      } catch {}
    }
    update((d) => d.layouts.find((l) => l.id === d.activeLayoutId).steelFrames.push(copy));
    selectSteelFrame(copy.id);
  }
  function removeSteelFrame(id) {
    update((d) => {
      const l = d.layouts.find((l) => l.id === d.activeLayoutId);
      l.steelFrames = l.steelFrames.filter((f) => f.id !== id);
    });
    setSelectedSteelFrame(null);
  }
  const selectSceneObject = useCallback((id) => {
    cancelPlacement();
    cancelPartitionPlacement();
    cancelSteelLine();
    setSelected([]);
    setPartitionSelection(EMPTY_SELECTION);
    setSelectedSteelFrame(null);
    setSelectedSteelLineFace(null);
    setSelectedSceneObject(id);
    setInspectorTab('placement');
  }, []);
  const changeSceneObject = useCallback(
    (id, changes) =>
      update((d) => {
        const objects = d.layouts.find((l) => l.id === d.activeLayoutId).sceneObjects;
        const index = objects.findIndex((o) => o.id === id);
        if (index < 0) return;
        const previous = objects[index];
        const next = validateSceneObject({ ...previous, ...changes });
        if (next.kind === 'folding-screen' && next.supportId !== previous.supportId)
          placeScreenOnSupport(next, next.supportId, objects);
        if (
          next.kind === 'box' &&
          (next.x !== previous.x || next.z !== previous.z || next.rotation !== previous.rotation)
        ) {
          for (const screen of objects) {
            if (screen.kind === 'folding-screen' && screen.supportId === id)
              moveSupportedScreen(screen, previous, next);
          }
        }
        objects[index] = next;
      }),
    [],
  );
  function addSceneObject(kind, options) {
    const object = newSceneObject(kind, project.building, options);
    if (kind === 'silhouette')
      object.name = silhouettes.find((s) => s.id === object.silhouetteId).name;
    if (kind === 'folding-screen') placeScreenOnSupport(object, object.supportId, sceneObjects);
    update((d) => d.layouts.find((l) => l.id === d.activeLayoutId).sceneObjects.push(object));
    selectSceneObject(object.id);
    setMode('orbit');
  }
  function removeSceneObject(id) {
    update((d) => {
      const l = d.layouts.find((l) => l.id === d.activeLayoutId);
      l.sceneObjects = l.sceneObjects.filter((o) => o.id !== id);
      for (const screen of l.sceneObjects) {
        if (screen.kind === 'folding-screen' && screen.supportId === id) screen.supportId = null;
      }
    });
    setSelectedSceneObject(null);
  }
  const objectControls = {
    selectedSceneObject,
    onSelectSceneObject: selectSceneObject,
    onSceneObjectMove: changeSceneObject,
  };
  const removePlacements = useCallback(
    (ids) => {
      if (!ids.length) return;
      const removed = new Set(ids);
      update((d) => {
        const l = d.layouts.find((l) => l.id === d.activeLayoutId);
        l.placements = l.placements.filter((p) => !removed.has(p.id));
      });
      setSelected((current) => current.filter((id) => !removed.has(id)));
      tell(
        ids.length > 1 ? `作品 ${ids.length} 点の配置を解除しました` : '作品の配置を削除しました',
      );
    },
    [update, tell],
  );
  const removePartitions = useCallback(
    (ids) => {
      if (!ids.length) return;
      const removed = new Set(ids);
      const faces = new Set(ids.flatMap((id) => [`partition:${id}:front`, `partition:${id}:back`]));
      const deletion = (project, layout) => {
        const partitions = layout.partitions.filter((p) => !removed.has(p.id));
        const bridged = new Set(
          unsupportedBridgedPlacements(project, layout, partitions).map((p) => p.id),
        );
        const placements = layout.placements.filter(
          (p) => !faces.has(p.wallId) && !bridged.has(p.id),
        );
        return { partitions, placements };
      };
      update((d) => {
        const l = d.layouts.find((l) => l.id === layout.id);
        Object.assign(l, deletion(d, l));
      });
      setPartitionSelection((current) => current.filter((id) => !removed.has(id)));
      if (selected.length) {
        const remaining = new Set(deletion(project, layout).placements.map((p) => p.id));
        setSelected((current) => current.filter((id) => remaining.has(id)));
      }
      tell(ids.length > 1 ? `可動壁 ${ids.length} 枚を削除しました` : '可動壁を削除しました');
    },
    [update, project, layout, selected.length, tell],
  );
  const moveGroup = useCallback((id, changes, ids) => {
    update((d) => {
      const l = d.layouts.find((l) => l.id === d.activeLayoutId);
      const changesById = new Map(movedPlacements(d, id, changes, ids).map((p) => [p.id, p]));
      l.placements = l.placements.map((p) => changesById.get(p.id) || p);
    });
  }, []);
  useEffect(() => {
    const key = (e) => {
      if (e.code === 'Escape' && addingDimension) {
        e.preventDefault();
        cancelDimension();
        return;
      }
      if (
        modal ||
        (contextTarget && e.code === 'Delete') ||
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) ||
        e.target.isContentEditable
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
        if (drawingSteelLines) {
          setSteelLineStart(null);
          setSteelLinePreview(null);
        }
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') {
        e.preventDefault();
        redo();
      }
      if (e.code === 'Delete' && selected.length) {
        e.preventDefault();
        removePlacements(selected);
      }
      if (e.code === 'Delete' && selectedPartitions.length) {
        e.preventDefault();
        removePartitions(selectedPartitions);
      }
      if (e.code === 'Delete' && selectedSteelFrame) {
        e.preventDefault();
        removeSteelFrame(selectedSteelFrame);
      }
      if (e.code === 'Delete' && selectedSceneObject) {
        e.preventDefault();
        removeSceneObject(selectedSceneObject);
      }
      if (e.code === 'Escape') {
        cancelPartitionPlacement();
        setSelectedSteelLineFace(null);
        cancelSteelLine();
        cancelPlacement();
        setSelected([]);
        setPartitionSelection(EMPTY_SELECTION);
        setSelectedSteelFrame(null);
        setSelectedSceneObject(null);
        setMode('orbit');
      }
      if (
        e.code === 'Enter' &&
        drawingSteelLines &&
        ['CANVAS', 'BODY'].includes(e.target.tagName)
      ) {
        e.preventDefault();
        if (steelLinePhase === 'plane') confirmSteelWorkplane();
        else cancelSteelLine();
      }
    };
    window.addEventListener('keydown', key);
    planWindow?.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
      planWindow?.removeEventListener('keydown', key);
    };
  }, [
    modal,
    addingDimension,
    cancelDimension,
    contextTarget,
    selected,
    selectedPartitions,
    selectedSteelFrame,
    selectedSceneObject,
    drawingSteelLines,
    steelLinePhase,
    undo,
    redo,
    removePartitions,
    removePlacements,
    planWindow,
  ]);
  const editArtwork = useCallback((id) => setModal({ type: 'edit-artwork', id }), []);
  const batchArtwork = useCallback((id) => setModal({ type: 'batch-artwork', id }), []);
  const addArtwork = useCallback(
    (artworkId, batch = null) => {
      cancelPartitionPlacement();
      cancelSteelLine();
      const art = project.artworks.find((a) => a.id === artworkId);
      const problem = placementProblem(art) || inventoryProblem(art, layout.placements);
      if (problem) return tell(problem);
      if (mode === 'walk-start') setMode('orbit');
      if (mode === 'walk') setWalkAdjusting(true);
      setPlacingArtworkId(artworkId);
      setPlacingArtworkBatch(batch);
      setPlacementPreview(null);
      setNotice('');
    },
    [project.artworks, layout.placements, mode, cancelPartitionPlacement, cancelSteelLine, tell],
  );
  function commitPlacement(candidate) {
    if (!placingArtworkId) return;
    const ids = Array.from({ length: placingArtworkBatch?.count || 1 }, () => uid());
    try {
      newArtworkBatch(project, placingArtworkId, candidate, placingArtworkBatch, ids);
      update((d) => {
        const l = d.layouts.find((l) => l.id === d.activeLayoutId);
        l.placements.push(
          ...newArtworkBatch(d, placingArtworkId, candidate, placingArtworkBatch, ids),
        );
      });
      setSelected(groupMoveEnabled ? [ids[0]] : ids);
      setSelectedSteelFrame(null);
      setPartitionSelection(EMPTY_SELECTION);
      cancelPlacement();
      tell(ids.length > 1 ? `作品を${ids.length}点まとめて配置しました` : '作品を配置しました');
    } catch (err) {
      tell(err.message);
    }
  }
  const arrangementIds =
    selected.length >= 2
      ? selected
      : layout.placements
          .filter((q) => sameWallSurface(wallsById.get(q.wallId), w))
          .map((q) => q.id);
  function arrange(options, message) {
    try {
      const result = arrangeArtworks(
        project,
        options.mode === 'align' ? selected : arrangementIds,
        options,
      );
      update((d) => {
        d.layouts.find((l) => l.id === d.activeLayoutId).placements = result;
      });
      tell(message);
    } catch (err) {
      tell(err.message);
    }
  }
  function startPartitionPlacement() {
    cancelSteelLine();
    cancelPlacement();
    setSelected([]);
    setPartitionSelection(EMPTY_SELECTION);
    setSelectedSteelFrame(null);
    setSelectedSteelLineFace(null);
    setMode('orbit');
    setPartitionPreview(null);
    setPlacingPartition(true);
    setNotice('');
  }
  function commitPartition(candidate) {
    if (!placingPartition) return;
    const id = uid();
    const fit = (d) => {
      const next = fitPartition(candidate, d.building, d.rails);
      assertPartitionClear(d, next);
      return next;
    };
    try {
      fit(project);
    } catch (err) {
      return tell(err.message);
    }
    update((d) => {
      const l = d.layouts.find((l) => l.id === d.activeLayoutId);
      l.partitions.push({
        ...fit(d),
        id,
        name: `可動壁 ${String(l.partitions.length + 1).padStart(2, '0')}`,
      });
    });
    selectPartition(id);
    tell('可動壁を配置しました');
  }
  const changePartition = useCallback(
    (id, changes) =>
      update((d) => {
        const l = d.layouts.find((l) => l.id === d.activeLayoutId),
          i = l.partitions.findIndex((q) => q.id === id);
        if (i < 0) return;
        const current = l.partitions[i];
        const next = fitPartition({ ...current, ...changes }, d.building, d.rails);
        if (['railId', 's', 'width', 'thickness'].some((key) => next[key] !== current[key]))
          assertPartitionClear(d, next, id);
        const partitions = l.partitions.map((p, index) => (index === i ? next : p));
        const problem = partitionArtworkProblem(d, l, partitions);
        if (problem) throw new Error(problem);
        l.partitions = partitions;
        if (next.width === current.width && next.height === current.height) return;
        l.placements = l.placements.map((p) =>
          p.wallId === `partition:${id}:front` || p.wallId === `partition:${id}:back`
            ? fitPlacement(
                p,
                d.artworks.find((a) => a.id === p.artworkId),
                d.building,
                l.partitions,
                d.rails,
              )
            : p,
        );
      }),
    [],
  );
  function duplicatePartition(part) {
    const id = uid();
    const duplicateInto = (d) => {
      const l = d.layouts.find((l) => l.id === d.activeLayoutId);
      const copy = fitPartition(
        { ...part, id, name: `${part.name} コピー`, s: part.s + part.width + 500 },
        d.building,
        d.rails,
      );
      assertPartitionClear(d, copy);
      l.partitions.push(copy);
      const copies = l.placements
        .filter((p) => p.wallId.startsWith(`partition:${part.id}:`))
        .map((p) =>
          fitPlacement(
            {
              ...p,
              id: uid(),
              wallId: p.wallId.replace(`partition:${part.id}:`, `partition:${id}:`),
            },
            d.artworks.find((a) => a.id === p.artworkId),
            d.building,
            l.partitions,
            d.rails,
          ),
        );
      l.placements.push(...copies);
    };
    try {
      const next = structuredClone(project);
      duplicateInto(next);
      validateProject(next);
      assertInventoryChange(project, next);
      update(duplicateInto);
      selectPartition(id);
    } catch (err) {
      tell(err.message);
    }
  }
  function applyRails(rails) {
    try {
      const next = structuredClone(project);
      next.rails = rails;
      for (const l of next.layouts) {
        const fitted = l.partitions.map((p) => fitPartition(p, next.building, rails));
        for (const [i, part] of fitted.entries()) {
          const before = partitionGeometry(l.partitions[i], project.rails);
          const after = partitionGeometry(part, rails);
          if (before.x !== after.x || before.z !== after.z || before.rotation !== after.rotation)
            assertPartitionClear(next, part, part.id, fitted);
        }
        const problem = partitionArtworkProblem(project, l, fitted, rails);
        if (problem) throw new Error(problem);
        l.partitions = fitted;
        l.placements = l.placements.map((p) =>
          fitPlacement(
            p,
            next.artworks.find((a) => a.id === p.artworkId),
            next.building,
            l.partitions,
            rails,
          ),
        );
      }
      validateProject(next);
      update((d) => Object.assign(d, next));
      setModal(null);
      tell('配置ラインを更新しました。可動壁と作品が追従します');
    } catch (err) {
      tell(err.message);
    }
  }
  function exportJSON() {
    download(`${project.name || 'exhibition'}.ma.json`, JSON.stringify(project, null, 2));
    tell('画像・全プラン・建築寸法・可動壁をJSONへ書き出しました');
  }
  function exportCSV() {
    const q = (v) =>
      '"' +
      (typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : String(v)).replaceAll('"', '""') +
      '"';
    const rows = [
      [
        'plan',
        'artwork',
        'artist',
        'wall',
        'width_mm',
        'height_mm',
        'depth_mm',
        'wall_center_mm',
        'bottom_mm',
        'center_height_mm',
        'world_x_mm',
        'world_z_mm',
      ],
    ];
    for (const l of project.layouts) {
      const wallList = walls(project.building, l.partitions, project.rails);
      for (const p of l.placements) {
        const a = project.artworks.find((a) => a.id === p.artworkId),
          w = wallList.find((w) => w.id === p.wallId),
          pos = positionOnWall(w, p.s, p.bottom, a);
        rows.push([
          l.name,
          a.title,
          a.artist,
          w.name,
          a.width,
          a.height,
          a.depth,
          p.s,
          p.bottom,
          p.bottom + a.height / 2,
          Math.round(pos.x),
          Math.round(pos.z),
        ]);
      }
    }
    download(
      `${project.name}-設営リスト.csv`,
      '\uFEFF' + rows.map((r) => r.map(q).join(',')).join('\r\n'),
      'text/csv;charset=utf-8',
    );
  }

  async function importJSON(file) {
    if (!file) return;
    try {
      if (file.size > 80 * 1024 * 1024) throw new Error('JSONは80 MB以内にしてください');
      applyOpenedProject(JSON.parse(await file.text()));
      setCloudFile(null);
      setCloudPending(null);
      setCloudError('');
      const url = new URL(window.location.href);
      url.hash = '';
      window.history.replaceState(null, '', url.href);
      tell('プロジェクトを取り込みました。直前の状態へは「元に戻す」で戻せます');
    } catch (err) {
      tell(`取り込み失敗：${err.message}`);
    }
    fileImport.current.value = '';
  }
  const groupMoveControl = (
    <label className="check-label">
      <input
        type="checkbox"
        checked={groupMoveEnabled}
        onChange={(e) => setGroupMoveEnabled(e.target.checked)}
      />
      全体を移動
    </label>
  );
  const changeArtworkPosition = (changes) =>
    moveGroup(p.id, changes, groupMoveEnabled ? selected : [p.id]);
  const planProps = {
    ...objectControls,
    ...dimensionControls,
    project,
    selected,
    compare,
    onSelect: select,
    onObjectContextMenu: openObjectMenu,
    onMoveGroup: moveGroup,
    artworkMoveIds,
    groupMoveEnabled,
    camera: mode === 'walk' ? camera : null,
    showDimensions: dimensions,
    selectedPartitions,
    onSelectPartition: selectPartition,
    onPartitionMove: changePartition,
    showRails: showRails || placingPartition,
    placingPartition,
    partitionPreview,
    onPartitionPreview: setPartitionPreview,
    onPlacePartition: commitPartition,
    selectedSteelFrame,
    onSelectSteelFrame: selectSteelFrame,
    onSteelFrameMove: changeSteelFrame,
    placingArtworkId,
    placingArtworkBatch,
    selectedSteelLineFace,
    onSelectSteelLineFace: selectSteelLineFace,
    movingPlacementId,
    movingPlacementIds,
    onMoveStart: startArtworkMove,
    onMoveEnd: endArtworkMove,
    onNotice: tell,
    placementPreview,
    onPreview: handlePlacementPreview,
    onPlace: commitPlacement,
    labelSettings,
  };
  if (!loaded)
    return (
      <div className="loading">
        <span className="brand-mark">間</span>
        <p>展示空間を準備しています…</p>
      </div>
    );
  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark">間</span>
          <div>
            <strong>MA</strong>
            <span>EXHIBITION PLANNER</span>
          </div>
        </div>
        <div className="project-title">
          <input
            aria-label="プロジェクト名"
            value={project.name}
            maxLength={200}
            onChange={(e) => update((d) => (d.name = e.target.value))}
          />
          <span className={`save-status ${saveStatus === '保存済み' ? 'saved' : ''}`}>
            <i />
            {saveStatus}
            <span className="local-label"> · このブラウザー</span>
          </span>
        </div>
        <div className="header-actions">
          <Button icon="layers" onClick={() => setModal('cloud')}>
            クラウド保存
          </Button>
          <Button icon="info" onClick={() => setModal('help')}>
            使い方
          </Button>
          <Button icon="upload" onClick={() => fileImport.current.click()}>
            開く
          </Button>
          <Button icon="download" className="primary" onClick={exportJSON}>
            書き出す
          </Button>
          <input
            ref={fileImport}
            type="file"
            accept=".json"
            hidden
            onChange={(e) => importJSON(e.target.files[0])}
          />
        </div>
      </header>
      <div className={`workspace ${collapsedPanels.library ? 'library-collapsed' : ''}`}>
        <aside id="library-panel" className="library sidebar" hidden={collapsedPanels.library}>
          <div className="sidebar-tabs library-tabs">
            <button
              className={libraryTab === 'artworks' ? 'active' : ''}
              onClick={() => setLibraryTab('artworks')}
            >
              作品 <small>{project.artworks.length}</small>
            </button>
            <button
              className={libraryTab === 'partitions' ? 'active' : ''}
              onClick={() => setLibraryTab('partitions')}
            >
              可動壁 <small>{parts.length}</small>
            </button>
            <button
              className={libraryTab === 'steel' ? 'active' : ''}
              onClick={() => setLibraryTab('steel')}
            >
              鉄骨 <small>{steelFrames.length}</small>
            </button>
            <button
              className={libraryTab === 'objects' ? 'active' : ''}
              onClick={() => setLibraryTab('objects')}
            >
              形状・人 <small>{sceneObjects.length}</small>
            </button>
            <button
              className={libraryTab === 'layouts' ? 'active' : ''}
              onClick={() => setLibraryTab('layouts')}
            >
              プラン <small>{project.layouts.length}</small>
            </button>
            <button
              className={libraryTab === 'dimensions' ? 'active' : ''}
              onClick={() => setLibraryTab('dimensions')}
            >
              寸法
            </button>
          </div>
          {libraryTab === 'artworks' ? (
            <>
              <div className="library-top">
                <p className="muted">作品と、その実寸を管理</p>
                <Button icon="plus" className="full" onClick={() => setModal('add-artwork')}>
                  作品を登録
                </Button>
                <Button icon="download" className="full" onClick={() => setModal('catalog')}>
                  作品リスト・保存
                </Button>
                <input
                  className="search"
                  aria-label="作品を検索"
                  placeholder="作品を検索…"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
                <div className="segmented artwork-list-modes" aria-label="作品リストの表示">
                  {[
                    ['cards', '画像付き'],
                    ['compact', '一覧（画像なし）'],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      aria-pressed={displaySettings.artworkList === id}
                      className={displaySettings.artworkList === id ? 'active' : ''}
                      onClick={() => setDisplaySetting('artworkList', id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div
                className={`artwork-list ${displaySettings.artworkList === 'compact' ? 'compact' : ''}`}
              >
                {artworkCards.map(({ art, count, limit, addProblem }, index) => (
                  <ArtworkCard
                    key={art.id}
                    art={art}
                    count={count}
                    limit={limit}
                    addProblem={addProblem}
                    index={index}
                    current={art.id === a?.id}
                    placing={placingArtworkId === art.id}
                    compact={displaySettings.artworkList === 'compact'}
                    onEdit={editArtwork}
                    onAdd={addArtwork}
                    onBatch={batchArtwork}
                    onContextMenu={openSidebarMenu}
                  />
                ))}
                {!project.artworks.length && (
                  <p className="empty-small">最初の作品を登録してください</p>
                )}
              </div>
              <div className="library-footer">
                <Icon name="image" size={16} />
                <span>
                  サンプル画像は操作確認用です。
                  <br />
                  画像比率より登録した実寸を優先。
                </span>
              </div>
            </>
          ) : libraryTab === 'objects' ? (
            <SceneObjectLibrary
              objects={sceneObjects}
              selected={selectedSceneObject}
              onSelect={selectSceneObject}
              onContextMenu={openSidebarMenu}
              onAdd={addSceneObject}
            />
          ) : libraryTab === 'steel' ? (
            <SteelFrameLibrary
              project={project}
              frames={steelFrames}
              selected={selectedSteelFrame}
              onSelect={selectSteelFrame}
              onContextMenu={openSidebarMenu}
              onAdd={addSteelFrame}
              lineFaces={
                <SteelLineFaceList
                  faces={steelLineFaces}
                  membranes={layout.steelLineMembranes}
                  selected={selectedSteelLineFace}
                  onSelect={selectSteelLineFace}
                  onContextMenu={openSidebarMenu}
                  onToggle={(id, enabled) => changeSteelLineFace(id, { enabled })}
                />
              }
              lineControls={
                <SteelLineControls
                  project={project}
                  settings={steelLineSettings}
                  onSettings={changeSteelLineSettings}
                  active={drawingSteelLines}
                  start={steelLineStart}
                  onStart={() => startSteelLines()}
                  onStop={cancelSteelLine}
                  phase={steelLinePhase}
                  onConfirm={confirmSteelWorkplane}
                  onMovePlane={() => {
                    setSteelLinePhase('plane');
                    setSteelLinePreview(null);
                  }}
                  onFocusPlane={() => scene.current?.focusSteelWorkplane()}
                />
              }
              onRegister={() => setModal('frame-shape')}
              onRemoveShape={(id) =>
                update((d) => {
                  d.frameShapes = d.frameShapes.filter((s) => s.id !== id);
                })
              }
            />
          ) : libraryTab === 'partitions' ? (
            <PartitionLibrary
              partitions={parts}
              rails={project.rails}
              selected={selectedPartitions}
              onSelect={selectPartition}
              onContextMenu={openSidebarMenu}
              onAdd={startPartitionPlacement}
              placing={placingPartition}
              onCancel={cancelPartitionPlacement}
              onEditRails={() => setModal('rails')}
              showRails={showRails}
              onShowRails={setShowRails}
            />
          ) : libraryTab === 'dimensions' ? (
            <DimensionPanel
              key={layout.id}
              state={dimensionState}
              tool={dimensionTool}
              showBuilding={dimensions}
              onShowBuilding={setDimensions}
              onSettings={(key, value) => {
                updateDimensions((state) => {
                  state[key] = value;
                });
                if (key === 'visible' && !value) cancelDimension();
                else previewDimension(null);
              }}
              onStart={startDimension}
              onCancel={cancelDimension}
              onDelete={deleteDimension}
              onClear={() =>
                updateDimensions((state) => {
                  activeDimensionList(state).lines = [];
                })
              }
              onSave={(name) => {
                const id = uid();
                updateDimensions((state) => {
                  state.sets.push({
                    id,
                    name,
                    lines: structuredClone(activeDimensionList(state).lines),
                  });
                });
                tell(`「${name}」を寸法一覧に保存しました`);
              }}
              onSwitch={(id) =>
                updateDimensions((state) => {
                  state.activeSetId = id;
                })
              }
              onLoad={() =>
                updateDimensions((state) => {
                  state.lines = structuredClone(activeDimensionList(state).lines);
                  state.activeSetId = '';
                })
              }
              onRemoveSet={() =>
                updateDimensions((state) => {
                  state.sets = state.sets.filter((set) => set.id !== state.activeSetId);
                  state.activeSetId = '';
                })
              }
            />
          ) : (
            <div className="layouts-panel">
              <p className="muted">別案を複製して、配置を比較できます。</p>
              <Button
                icon="copy"
                className="full"
                onClick={() => {
                  const id = uid();
                  update((d) => {
                    const l = structuredClone(d.layouts.find((l) => l.id === d.activeLayoutId));
                    l.id = id;
                    l.name = `プラン ${String.fromCharCode(65 + d.layouts.length)}`;
                    d.layouts.push(l);
                    d.activeLayoutId = id;
                  });
                  setSelected([]);
                  setPartitionSelection(EMPTY_SELECTION);
                  setCompareId('');
                }}
              >
                現在のプランを複製
              </Button>
              {project.layouts.map((l) => (
                <div key={l.id} className={`layout-card ${l.id === layout.id ? 'active' : ''}`}>
                  <button
                    className="layout-select"
                    onClick={() => {
                      update((d) => (d.activeLayoutId = l.id));
                      setSelected([]);
                      setPartitionSelection(EMPTY_SELECTION);
                      if (compareId === l.id) setCompareId('');
                    }}
                  >
                    <Icon name="layers" />
                    <span>
                      {l.name}
                      <small>{l.placements.length} 点の作品</small>
                    </span>
                    {l.id === layout.id && <Icon name="check" size={16} />}
                  </button>
                  <input
                    aria-label={`${l.name}の名前`}
                    value={l.name}
                    onChange={(e) =>
                      update((d) => (d.layouts.find((q) => q.id === l.id).name = e.target.value))
                    }
                    maxLength={200}
                  />
                  <button
                    className="text-danger"
                    disabled={project.layouts.length <= 1}
                    onClick={() => setModal({ type: 'delete-layout', id: l.id })}
                  >
                    削除
                  </button>
                </div>
              ))}
              <div className="compare-control">
                <label htmlFor="compare-select">比較するプラン</label>
                <select
                  id="compare-select"
                  value={compareId}
                  onChange={(e) => setCompareId(e.target.value)}
                >
                  <option value="">比較しない</option>
                  {project.layouts
                    .filter((l) => l.id !== layout.id)
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                </select>
                {compare && (
                  <p className="compare-caption">
                    紫の輪郭：{compare.name}
                    <br />
                    現在 {layout.placements.length} 点 / 比較 {compare.placements.length} 点
                  </p>
                )}
              </div>
              <Button icon="download" className="full" onClick={exportCSV}>
                全プランの設営CSV
              </Button>
              <Button icon="cube" className="full" onClick={() => scene.current?.exportGLB()}>
                現在の空間をGLB保存
              </Button>
            </div>
          )}
        </aside>
        <main className="main-workspace">
          <div className="workspace-controls">
            <button
              className="button panel-toggle"
              aria-controls="library-panel"
              aria-expanded={!collapsedPanels.library}
              aria-label={`左パネルを${collapsedPanels.library ? '開く' : '折り畳む'}`}
              title={`左パネルを${collapsedPanels.library ? '開く' : '折り畳む'}`}
              onClick={() => setCollapsedPanels((value) => ({ ...value, library: !value.library }))}
            >
              <Icon name="panelLeft" size={16} />
              <span>作品パネル</span>
            </button>
            <button
              className="button panel-toggle"
              aria-controls="inspector-panel"
              aria-expanded={!collapsedPanels.inspector}
              aria-label={`右パネルを${collapsedPanels.inspector ? '開く' : '折り畳む'}`}
              title={`右パネルを${collapsedPanels.inspector ? '開く' : '折り畳む'}`}
              onClick={() =>
                setCollapsedPanels((value) => ({ ...value, inspector: !value.inspector }))
              }
            >
              <Icon name="panelRight" size={16} />
              <span>詳細パネル</span>
            </button>
            <button
              className="button plan-window-button"
              aria-label={
                planWindow ? '平面図ウィンドウを前面に表示' : '平面図を別ウィンドウで開く'
              }
              onClick={openPlanWindow}
            >
              <Icon name="popout" size={15} />
              平面図を別窓で
            </button>
            {groupMoveControl}
            <button className="building-chip" onClick={() => setModal('building')}>
              <span className="status-dot" />
              建築・寸法データ
              <Icon name="chevron" size={14} />
            </button>
          </div>
          <div className="view-toolbar">
            <div className="segmented view-modes">
              {[
                ['three', 'cube', '3D'],
                ['plan', 'plan', '平面'],
                ['split', 'split', '並べる'],
              ].map(([id, icon, label]) => (
                <button
                  aria-pressed={view === id}
                  className={view === id ? 'active' : ''}
                  key={id}
                  onClick={() => setView(id)}
                >
                  <Icon name={icon} size={16} />
                  {label}
                </button>
              ))}
            </div>
            <div className="toolbar-separator" />
            <button
              title="元に戻す (Ctrl+Z)"
              className="icon-button"
              disabled={!history.past.length}
              onClick={undo}
              aria-label="元に戻す"
            >
              <Icon name="undo" size={17} />
            </button>
            <button
              title="やり直す (Ctrl+Shift+Z)"
              className="icon-button"
              disabled={!history.future.length}
              onClick={redo}
              aria-label="やり直す"
            >
              <Icon name="redo" size={17} />
            </button>
            <div className="toolbar-spacer" />
            <button
              title="全体を表示"
              className="icon-button"
              aria-label="全体を表示"
              onClick={() => {
                setMode('orbit');
                scene.current?.fit();
              }}
            >
              <Icon name="fit" />
            </button>
            <button
              title="1 mグリッド"
              aria-pressed={grid}
              className={`icon-button ${grid ? 'on' : ''}`}
              aria-label="グリッド"
              onClick={() => setGrid(!grid)}
            >
              <Icon name="grid" />
            </button>
            <button
              title="寸法タブを開く"
              aria-expanded={libraryTab === 'dimensions' && !collapsedPanels.library}
              className={`icon-button ${libraryTab === 'dimensions' && !collapsedPanels.library ? 'on' : ''}`}
              aria-label="寸法"
              onClick={() => {
                setCollapsedPanels((panels) => ({ ...panels, library: false }));
                setLibraryTab('dimensions');
              }}
            >
              <Icon name="ruler" />
            </button>
            <button
              title="3D画像を保存"
              className="icon-button"
              aria-label="3D画像を保存"
              onClick={() => scene.current?.screenshot()}
            >
              <Icon name="camera" />
            </button>
          </div>
          <div className={`viewport view-${view}`}>
            {drawingSteelLines && (
              <div
                className={`steel-line-banner ${steelLinePhase === 'draw' && steelLinePreview?.valid === false ? 'invalid' : ''}`}
                role="status"
              >
                <strong>
                  {steelLinePhase === 'plane'
                    ? '1. 作業平面をドラッグして配置'
                    : `${steelLineStart ? '終点' : '始点'}をクリック · 鉄骨ライン`}
                </strong>
                <span>
                  {steelLinePhase === 'plane'
                    ? `面をドラッグ、矢印でXYZ移動 · 中心 ${steelPlaneCenter(steelLineSettings).join(' / ')} mm`
                    : steelLinePreview?.message || '作業面上の点を選択してください'}
                  {steelLinePreview?.point && ` · ${steelLinePreview.point.join(' / ')} mm`}
                  {steelLinePreview?.length > 0 &&
                    ` · 長さ ${Math.round(steelLinePreview.length).toLocaleString()} mm`}
                  {steelLinePreview?.snapped
                    ? ` · ${steelLinePreview.snapLabel || '端点'}に吸着`
                    : ''}
                  {steelLinePhase === 'draw' &&
                    ` · スナップ${steelLineSettings.snap ? 'ON' : 'OFF'} / 直交${steelLineSettings.orthogonal ? 'ON' : 'OFF'}`}
                  {steelLinePreview?.orthogonalAxis !== undefined &&
                    ` (${['X', 'Y', 'Z'][steelLinePreview.orthogonalAxis]}方向)`}
                </span>
                <button
                  className="button"
                  onClick={steelLinePhase === 'plane' ? confirmSteelWorkplane : cancelSteelLine}
                >
                  {steelLinePhase === 'plane' ? '平面を確定して描く' : '配置を終了'}
                </button>
              </div>
            )}
            {partitionPreview?.moving ? (
              <div
                className={`drag-feedback ${partitionPreview.valid ? '' : 'invalid'}`}
                role="status"
              >
                <strong>可動壁を移動中</strong>
                <span>
                  {partitionPreview.message ||
                    `${project.rails.find((r) => r.id === partitionPreview.partition.railId)?.name} · 離して確定 · Escで中止`}
                </span>
              </div>
            ) : (
              (movingArt ||
                (groupMoveEnabled &&
                  selected.length > 1 &&
                  selectedWallIds.size === 1 &&
                  !placingArtworkId &&
                  !placingPartition &&
                  !drawingSteelLines)) && (
                <div
                  className={`drag-feedback ${placementPreview?.valid === false ? 'invalid' : ''}`}
                  role="status"
                >
                  <strong>
                    {movingArt
                      ? `移動中 · ${movingPlacementIds.length > 1 ? `${movingPlacementIds.length}点` : movingArt.title}`
                      : `${selected.length}点をまとめて移動`}
                  </strong>
                  <span>
                    {placementPreview?.message ||
                      (movingArt
                        ? `${ws.find((wall) => wall.id === placementPreview?.placement?.wallId)?.name || '壁面へドラッグ'} · 離して確定 · Escで中止`
                        : '選択中の作品をどれか1点ドラッグすると、並びと間隔を保って移動します。')}
                  </span>
                </div>
              )
            )}
            <section
              className="three-panel"
              style={view === 'plan' ? { display: 'none' } : undefined}
            >
              <Scene
                {...objectControls}
                {...dimensionControls}
                ref={scene}
                project={project}
                selected={selected}
                compare={compare}
                mode={mode}
                walkStartPosition={walkStartPosition}
                walkAdjusting={walkAdjusting}
                onWalkStartPosition={setWalkStartPosition}
                onWalkStart={() => setMode('walk')}
                visible={view !== 'plan'}
                grid={grid}
                displaySettings={displaySettings}
                cutawayRoof={cutawayRoof}
                eye={eye}
                selectedPartitions={selectedPartitions}
                selectedSteelFrame={selectedSteelFrame}
                onSelectSteelFrame={selectSteelFrame}
                onSteelFrameMove={changeSteelFrame}
                selectedSteelLineFace={selectedSteelLineFace}
                onSelectSteelLineFace={selectSteelLineFace}
                steelLineTool={steelLineTool}
                steelLinePreview={steelLinePreview}
                onSteelLinePreview={setSteelLinePreview}
                onSteelLinePoint={commitSteelLinePoint}
                onSteelWorkplaneMove={moveSteelWorkplane}
                showRails={showRails || placingPartition}
                placingPartition={placingPartition}
                partitionPreview={partitionPreview}
                onPartitionPreview={setPartitionPreview}
                onPlacePartition={commitPartition}
                onSelectPartition={selectPartition}
                onPartitionMove={changePartition}
                onSelect={select}
                onObjectContextMenu={openObjectMenu}
                onMoveGroup={moveGroup}
                artworkMoveIds={artworkMoveIds}
                onNotice={tell}
                onCamera={setCamera}
                placingArtworkId={placingArtworkId}
                placingArtworkBatch={placingArtworkBatch}
                movingPlacementId={movingPlacementId}
                movingPlacementIds={movingPlacementIds}
                onMoveStart={startArtworkMove}
                onMoveEnd={endArtworkMove}
                placementPreview={placementPreview}
                onPreview={handlePlacementPreview}
                onPlace={commitPlacement}
                labelSettings={labelSettings}
              />
              <div className="canvas-label">
                <span className="live-dot" /> {mode === 'walk' ? 'WALKTHROUGH' : 'PERSPECTIVE'}
                <small>1 unit = 1 m</small>
              </div>
              <div className="canvas-controls">
                <div className="segmented">
                  <button
                    className={mode === 'orbit' ? 'active' : ''}
                    aria-pressed={mode === 'orbit'}
                    onClick={() => setMode('orbit')}
                  >
                    <Icon name="cube" size={16} />
                    俯瞰
                  </button>
                  <button
                    className={mode !== 'orbit' ? 'active' : ''}
                    aria-pressed={mode !== 'orbit'}
                    onClick={chooseWalkStart}
                  >
                    <Icon name="walk" size={16} />
                    歩く
                  </button>
                </div>
                {mode === 'walk' && (
                  <button
                    className="walk-adjust-button"
                    aria-pressed={walkAdjusting}
                    onClick={toggleWalkAdjustment}
                  >
                    {walkAdjusting ? '展示調整を終了' : '展示調整'}
                  </button>
                )}
                <button className="vr-button" onClick={() => scene.current?.enterVR()}>
                  <Icon name="vr" size={18} />
                  VR <span>1:1</span>
                </button>
              </div>
              {mode === 'walk-start' && (
                <div className="walk-hint" role="status">
                  {walkStartPosition
                    ? 'ポインタで向きを合わせ、もう一度クリックして歩行を開始 · Esc で中止'
                    : '歩き始める床の位置をクリック · Esc で中止'}
                </div>
              )}
              {mode === 'walk' && (
                <div className="walk-hint">
                  {walkAdjusting
                    ? '作品・可動壁・オブジェクトをドラッグで移動 · 空いている場所をドラッグで視線を変更'
                    : 'WASD 移動 · ドラッグで視線 · 矢印で旋回 · Esc で俯瞰'}
                </div>
              )}
              {view === 'three' && (
                <div className="mini-map">
                  <Plan
                    {...objectControls}
                    project={project}
                    selected={selected}
                    compare={compare}
                    onSelect={select}
                    onObjectContextMenu={openObjectMenu}
                    camera={camera}
                    mini
                    selectedPartitions={selectedPartitions}
                    onSelectPartition={selectPartition}
                    selectedSteelFrame={selectedSteelFrame}
                    onSelectSteelFrame={selectSteelFrame}
                    onSteelFrameMove={changeSteelFrame}
                    selectedSteelLineFace={selectedSteelLineFace}
                    onSelectSteelLineFace={selectSteelLineFace}
                    onPartitionMove={changePartition}
                    showRails={showRails}
                  />
                </div>
              )}
              {mode !== 'walk-start' && (
                <div className="viewport-help">
                  {mode === 'orbit'
                    ? 'ドラッグで回転 · ホイールで拡縮 · 右ドラッグで平行移動'
                    : '歩行速度 1.3 m/s · 壁・柱との衝突判定あり'}
                </div>
              )}
            </section>
            <section
              className="plan-panel"
              style={view === 'three' ? { display: 'none' } : undefined}
            >
              <div className="plan-heading">
                <span>
                  PLAN <small>平面図</small>
                </span>
                <span className="scale-badge">単位 mm</span>
              </div>
              <Plan {...planProps} />
              <div className="plan-legend">
                <span>
                  <i />
                  配置作品
                </span>
                {compare && (
                  <span className="purple">
                    <i />
                    比較プラン
                  </span>
                )}
                <small>図面上端を上に表示</small>
              </div>
            </section>
          </div>
          {placingPartition && (
            <div
              className={`placement-banner partition-placement-banner ${partitionPreview?.valid === false ? 'invalid' : ''}`}
              role="status"
            >
              <div>
                <strong>可動壁を追加</strong>
                <span>
                  {partitionPreview?.message ||
                    (partitionPreview?.partition
                      ? `${project.rails.find((r) => r.id === partitionPreview.partition.railId)?.name} · 中心 ${format(partitionPreview.partition.s)} mm · クリックで確定`
                      : '3Dまたは平面図の配置ラインを指してください。クリックで確定、Escで中止。')}
                </span>
              </div>
              <Button onClick={cancelPartitionPlacement}>追加を中止</Button>
            </div>
          )}
          {placingArt && (
            <div
              className={`placement-banner ${placementPreview?.valid === false ? 'invalid' : ''}`}
              role="status"
            >
              <div>
                <strong>
                  配置中：{placingArt.title}
                  {placingArtworkBatch
                    ? ` · ${placingArtworkBatch.count}点（${placingArtworkBatch.columns}列）`
                    : ''}
                </strong>
                <span>
                  {placementPreview?.message ||
                    (placementPreview?.placement
                      ? `クリックで${placingArtworkBatch ? `${placingArtworkBatch.count}点まとめて` : ''}配置 · 中心 ${format(placementPreview.placement.s)} mm / 下端 ${format(placementPreview.placement.bottom)} mm`
                      : '3Dまたは平面図で壁を指してください。クリックで確定、Escで中止。')}
                </span>
              </div>
              <Button onClick={cancelPlacement}>配置を中止</Button>
            </div>
          )}
          <div className="bottom-controls">
            <div className="artwork-display-controls">
              <label className="check-label">
                <input
                  type="checkbox"
                  aria-label="作品情報を表示"
                  checked={labelSettings.enabled}
                  onChange={(e) =>
                    update((d) => {
                      d.artworkLabels = { ...labelSettings, enabled: e.target.checked };
                    })
                  }
                />
                作品情報
              </label>
              <button className="label-options" onClick={() => setModal('artwork-labels')}>
                表示項目
              </button>
            </div>
            <label className="check-label">
              <input
                type="checkbox"
                aria-label="可動壁の床ライン"
                checked={showRails}
                onChange={(e) => setShowRails(e.target.checked)}
              />
              可動壁の床ライン
            </label>
            <button
              className="lighting-open-button"
              onClick={() => {
                setCollapsedPanels((value) => ({ ...value, inspector: false }));
                setInspectorTab((t) => (t === 'lighting' ? 'placement' : 'lighting'));
              }}
              aria-pressed={inspectorTab === 'lighting'}
            >
              <Icon name="sun" size={17} />
              照明・日照
              <span>
                {layout.lighting.spots ? 'S ' + layout.lighting.spotLux : 'S OFF'} /{' '}
                {layout.lighting.rails ? 'L ' + layout.lighting.railLux : 'L OFF'} lx
              </span>
            </button>
            <div className="structure-toggles" aria-label="建築の表示設定">
              {[
                ['beams', '梁'],
                ['mezzanine', '中二階'],
                ['lightingRails', '照明レール'],
              ].map(([key, label]) => (
                <label className="check-label" key={key}>
                  <input
                    type="checkbox"
                    checked={displaySettings[key]}
                    onChange={(e) => setDisplaySetting(key, e.target.checked)}
                  />
                  {label}
                </label>
              ))}
            </div>
            <div className="toolbar-spacer" />
            <span
              className="dimension-warning"
              onClick={() => setModal('building')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter') setModal('building');
              }}
            >
              <Icon name="info" size={14} />
              全長・高さに暫定値あり
            </span>
          </div>
          <footer className="status-bar">
            <span>
              <i className="status-dot" />
              {layout.name} <b> / </b> {layout.placements.length} 点配置
            </span>
            <span>
              {selected.length ? `${selected.length} 点選択` : '作品を選択して位置を編集'}
              <b> / </b>座標精度 1 mm
            </span>
          </footer>
        </main>
        <aside
          id="inspector-panel"
          hidden={collapsedPanels.inspector}
          className={`inspector sidebar ${inspectorTab === 'lighting' ? 'lighting-open' : ''}`}
        >
          <div className="inspector-heading inspector-tabs">
            <button
              className={inspectorTab === 'placement' ? 'active' : ''}
              onClick={() => setInspectorTab('placement')}
            >
              配置の詳細
            </button>
            <button
              className={inspectorTab === 'lighting' ? 'active' : ''}
              onClick={() => setInspectorTab('lighting')}
            >
              <Icon name="sun" size={15} />
              照明・日照
            </button>
          </div>
          {inspectorTab === 'lighting' ? (
            <LightingPanel
              project={project}
              layout={layout}
              placement={p}
              artwork={a}
              wall={w}
              onChange={(changes) =>
                update((d) =>
                  Object.assign(d.layouts.find((l) => l.id === d.activeLayoutId).lighting, changes),
                )
              }
              cutawayRoof={cutawayRoof}
              onCutaway={setCutawayRoof}
              onSources={() => setModal('lighting-sources')}
              onWindowView={(side) => {
                setMode('walk');
                setView('three');
                scene.current?.windowView(side);
              }}
            />
          ) : activeSceneObject ? (
            <SceneObjectInspector
              key={activeSceneObject.id}
              object={activeSceneObject}
              boxes={sceneObjects.filter((o) => o.kind === 'box')}
              onChange={(changes) => changeSceneObject(activeSceneObject.id, changes)}
              onRemove={() => removeSceneObject(activeSceneObject.id)}
              onDuplicate={() => {
                const copy = {
                  ...structuredClone(activeSceneObject),
                  id: uid(),
                  name: `${activeSceneObject.name} コピー`,
                  x: activeSceneObject.x + 500,
                  z: activeSceneObject.z + 500,
                  ...(activeSceneObject.kind === 'folding-screen' ? { supportId: null, y: 0 } : {}),
                };
                update((d) =>
                  d.layouts.find((l) => l.id === d.activeLayoutId).sceneObjects.push(copy),
                );
                selectSceneObject(copy.id);
              }}
              onFocus={() => {
                setMode('orbit');
                setView('three');
                scene.current?.focusSceneObject(activeSceneObject.id);
              }}
            />
          ) : drawingSteelLines && steelLinePhase === 'plane' ? (
            <div className="inspector-empty">
              <h3>作業平面の位置を決める</h3>
              <p>半透明の平面をドラッグして配置します。</p>
              <p>赤：X方向 · 緑：高さY · 青：Z方向</p>
              <p>位置を決めたら「この平面でラインを描く」で確定します。</p>
            </div>
          ) : activeSteelLineFace ? (
            <SteelLineFaceInspector
              face={activeSteelLineFace}
              membrane={layout.steelLineMembranes.find((m) => m.faceId === activeSteelLineFace.id)}
              onToggle={(enabled) => changeSteelLineFace(activeSteelLineFace.id, { enabled })}
              onChange={(changes) => changeSteelLineFace(activeSteelLineFace.id, changes)}
              onFocus={() => {
                setMode('orbit');
                setView('three');
                scene.current?.focusSteelLineFace(activeSteelLineFace.id);
              }}
            />
          ) : activeSteelFrame?.kind === 'line' ? (
            <SteelLineInspector
              frame={activeSteelFrame}
              project={project}
              onChange={(changes) => changeSteelFrame(activeSteelFrame.id, changes)}
              onFocus={() => {
                setMode('orbit');
                setView('three');
                scene.current?.focusSteelFrame(activeSteelFrame.id);
              }}
              onContinue={() => startSteelLines(activeSteelFrame)}
              onDuplicate={() => duplicateSteelFrame(activeSteelFrame)}
              onRemove={() => removeSteelFrame(activeSteelFrame.id)}
              onRegisterSection={() => setModal('steel-section')}
            />
          ) : activeSteelFrame ? (
            <SteelFrameInspector
              frame={activeSteelFrame}
              project={project}
              onFocus={() => {
                setMode('orbit');
                setView('three');
                scene.current?.focusSteelFrame(activeSteelFrame.id);
              }}
              onChange={(changes) => changeSteelFrame(activeSteelFrame.id, changes)}
              onDuplicate={() => duplicateSteelFrame(activeSteelFrame)}
              onRemove={() => removeSteelFrame(activeSteelFrame.id)}
              onRegisterSection={() => setModal('steel-section')}
            />
          ) : selectedPartitions.length > 1 ? (
            <div className="inspector-section">
              <p>{selectedPartitions.length}枚の可動壁を選択中</p>
              <Button
                icon="trash"
                className="full danger"
                onClick={() => removePartitions(selectedPartitions)}
              >
                選択した可動壁を削除
              </Button>
            </div>
          ) : activePart ? (
            <PartitionInspector
              partition={activePart}
              rails={project.rails}
              face={partitionFace}
              onFace={setPartitionFace}
              onChange={(changes) => changePartition(activePart.id, changes)}
              onRemove={() => removePartitions([activePart.id])}
              onDuplicate={() => duplicatePartition(activePart)}
              onLibrary={() => setLibraryTab('artworks')}
            />
          ) : p && a && w ? (
            <>
              <div className="selected-summary">
                {placementImage(p, a) ? (
                  <img src={placementImage(p, a)} alt="選択中の作品" />
                ) : (
                  <div className="no-art-image">画像なし</div>
                )}
                <div>
                  <span className="eyebrow">SELECTED WORK</span>
                  <h3>{a.title}</h3>
                  <p>{a.artist || '作者未登録'}</p>
                </div>
              </div>
              <div className="inspector-section">
                <Button
                  className="full"
                  icon="image"
                  onClick={() =>
                    setModal({ type: 'placement-images', ids: selected, layoutId: layout.id })
                  }
                >
                  {selected.length > 1
                    ? `${selected.length}点の画像を個別に割り当て`
                    : 'この配置の画像を割り当て'}
                </Button>
                <Button
                  className="full subtle"
                  icon="fit"
                  onClick={() => {
                    setMode('orbit');
                    setView((v) => (v === 'plan' ? 'split' : v));
                    scene.current?.focus(p.id);
                  }}
                >
                  作品を正面から確認
                </Button>
                <label className="select-label" style={{ marginTop: 15 }}>
                  壁面
                  <select
                    aria-label="配置する壁面"
                    value={mountingSurface.id}
                    onChange={(e) => changeArtworkPosition({ wallId: e.target.value })}
                  >
                    {ws
                      .filter((w) => w.hangable && wallSurfaceId(w) === w.id)
                      .map((w) => (
                        <option key={w.id} value={w.id}>
                          {wallSurfaceName(w)}
                        </option>
                      ))}
                  </select>
                </label>
                <p className="field-note">
                  {wallSurfaceName(w)} · 幅 {format(mountingSpan.end - mountingSpan.start)} mm
                  {w.surface?.heights.length > 1
                    ? ' · 高さは壁ごとに異なります'
                    : ` × 高さ ${format(w.height)} mm`}
                </p>
                {selectedWallIds.size > 1 && (
                  <p className="field-note">
                    複数の壁面を選択中です。整列・まとめて移動は同じ壁面の作品を選択してください。
                  </p>
                )}
                <NumberField
                  label="壁面起点から作品中心"
                  testId="position-s"
                  value={wallCoordinate(p.s, w, mountingSurface) - mountingSpan.start}
                  min={0}
                  max={150000}
                  onChange={(s) =>
                    changeArtworkPosition({ wallId: mountingSurface.id, s: s + mountingSpan.start })
                  }
                />
                <NumberField
                  label="床から作品下端"
                  testId="position-bottom"
                  value={p.bottom}
                  max={20000}
                  onChange={(bottom) => changeArtworkPosition({ bottom })}
                />
                <div className="center-height">
                  <span>作品中心の高さ</span>
                  <strong>
                    {format(p.bottom + a.height / 2)} <small>mm</small>
                  </strong>
                </div>
                <Button
                  className="full subtle"
                  onClick={() => {
                    const ids = selected;
                    update((d) => {
                      const l = d.layouts.find((l) => l.id === d.activeLayoutId);
                      l.placements = l.placements.map((q) =>
                        ids.includes(q.id)
                          ? fitPlacement(
                              {
                                ...q,
                                bottom: Math.max(
                                  0,
                                  1500 - d.artworks.find((a) => a.id === q.artworkId).height / 2,
                                ),
                              },
                              d.artworks.find((a) => a.id === q.artworkId),
                              d.building,
                              l.partitions,
                              d.rails,
                            )
                          : q,
                      );
                    });
                  }}
                >
                  中心高を 1,500 mm に揃える
                </Button>
              </div>
              <div className="inspector-section">
                <div className="section-label">
                  作品の実寸{' '}
                  <button onClick={() => setModal({ type: 'edit-artwork', id: a.id })}>編集</button>
                </div>
                <div className="size-readout">
                  <span>
                    幅<strong>{format(a.width)}</strong>
                  </span>
                  <b>×</b>
                  <span>
                    高さ<strong>{format(a.height)}</strong>
                  </span>
                  <b>×</b>
                  <span>
                    厚み<strong>{format(a.depth)}</strong>
                  </span>
                </div>
                <p className="field-note">フレームを含む外寸。全プランで共通。</p>
              </div>
              <ArtworkArrangement
                selectedCount={selected.length}
                targetCount={arrangementIds.length}
                sameWall={selectedWallIds.size === 1}
                wallName={wallSurfaceName(w)}
                onArrange={arrange}
                Button={Button}
                NumberField={NumberField}
              />
              <div className="inspector-section">
                <div className="placement-actions">
                  <Button
                    icon="copy"
                    disabled={!!inventoryProblem(a, layout.placements)}
                    title={inventoryProblem(a, layout.placements) || '残りの数量から1点を追加配置'}
                    onClick={() => addArtwork(a.id)}
                  >
                    追加配置
                  </Button>
                  <Button
                    icon="trash"
                    className="danger"
                    onClick={() => removePlacements(selected)}
                  >
                    {selected.length > 1 ? '全配置解除' : '配置解除'}
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <div className="inspector-empty">
              <div className="empty-icon">
                <Icon name="ruler" size={32} />
              </div>
              <h3>配置を整える</h3>
              <p>3Dまたは平面図の作品を選ぶと、位置や高さを数値で編集できます。</p>
              <p>
                左のライブラリから
                <br />＋ で作品を壁に配置します。
              </p>
            </div>
          )}
          {inspectorTab !== 'lighting' && (
            <div className="inspector-bottom">
              <NumberField
                label="歩行時の目線高さ"
                value={eye}
                min={800}
                max={2100}
                onChange={setEye}
              />
              {issues.length > 0 ? (
                <button className="issues-button" onClick={() => setModal('issues')}>
                  <Icon name="info" size={15} />
                  {issues.length} 件の配置確認
                </button>
              ) : (
                <span className="valid-label">
                  <Icon name="check" size={15} />
                  重なり・壁面範囲を確認済み
                </span>
              )}
            </div>
          )}
        </aside>
      </div>
      {planWindow &&
        createPortal(
          <PlanWindow
            popup={planWindow}
            planProps={{
              ...planProps,
              onObjectContextMenu: (target) =>
                openObjectMenu(target ? { ...target, ownerDocument: planWindow.document } : null),
            }}
            groupMoveControl={groupMoveControl}
            onUndo={undo}
            onRedo={redo}
            canUndo={!!history.past.length}
            canRedo={!!history.future.length}
          />,
          planWindow.document.body,
        )}
      {notice && (
        <div className="toast" role="status">
          <Icon name="info" size={18} />
          <span>{notice}</span>
          <button aria-label="通知を閉じる" onClick={() => setNotice('')}>
            <Icon name="close" size={16} />
          </button>
        </div>
      )}
      {contextTarget &&
        (() => {
          const placement = layout.placements.find((p) => p.id === contextTarget.id);
          const catalog = contextTarget.type === 'artwork-catalog';
          const art =
            (catalog || contextTarget.type === 'artwork') &&
            project.artworks.find(
              (a) => a.id === (catalog ? contextTarget.id : placement?.artworkId),
            );
          const artworkIds =
            catalog && art
              ? layout.placements.filter((p) => p.artworkId === art.id).map((p) => p.id)
              : selected;
          const partition =
            contextTarget.type === 'partition' && parts.find((p) => p.id === contextTarget.id);
          const partitionIds =
            partition && selectedPartitions.includes(partition.id)
              ? selectedPartitions
              : [partition?.id];
          const mountedPartition =
            art && !catalog && ws.find((wall) => wall.id === placement?.wallId)?.partitionId;
          const steelFrame =
            ['steel-frame', 'steel-membrane'].includes(contextTarget.type) &&
            steelFrames.find((f) => f.id === contextTarget.id);
          const steelLineFace =
            contextTarget.type === 'steel-line-face' &&
            layout.steelLineMembranes.some((m) => m.faceId === contextTarget.id) &&
            steelLineFaces.find((f) => f.id === contextTarget.id);
          const sceneObject =
            contextTarget.type === 'scene-object' &&
            sceneObjects.find((o) => o.id === contextTarget.id);
          const dimension =
            contextTarget.type === 'dimension' &&
            dimensionList.lines.find((line) => line.id === contextTarget.id);
          const membraneFace =
            contextTarget.type === 'steel-membrane' &&
            steelFrame &&
            steelFrame.membrane.faces.includes(contextTarget.faceIndex) &&
            frameGeometry(steelFrame, project).shape.faces[contextTarget.faceIndex];
          if (!art && !partition && !steelFrame && !steelLineFace && !sceneObject && !dimension)
            return null;
          if (contextTarget.type === 'steel-membrane' && !membraneFace) return null;
          const menu = (
            <ObjectContextMenu
              key={`${contextTarget.type}:${contextTarget.id}`}
              target={contextTarget}
              art={art}
              partition={partition}
              steelFrame={steelFrame}
              steelLineFace={steelLineFace}
              membraneFace={membraneFace}
              sceneObject={sceneObject}
              dimension={dimension}
              partitionCount={partitionIds.length}
              placementCount={artworkIds.length}
              onDeleteAll={
                !catalog && art && artworkIds.length > 1
                  ? () => {
                      closeContextMenu();
                      removePlacements(artworkIds);
                    }
                  : undefined
              }
              onDeleteMountedWall={
                mountedPartition
                  ? () => {
                      closeContextMenu();
                      removePartitions([mountedPartition]);
                    }
                  : undefined
              }
              onClose={closeContextMenu}
              onInfo={() => {
                closeContextMenu();
                window.focus();
                setModal({
                  type: 'artwork-info',
                  id: art.id,
                  placementId: catalog ? undefined : placement?.id,
                });
              }}
              onDelete={() => {
                closeContextMenu();
                if (dimension) deleteDimension(dimension.id);
                else if (sceneObject) removeSceneObject(sceneObject.id);
                else if (partition) removePartitions(partitionIds);
                else if (steelLineFace) {
                  changeSteelLineFace(steelLineFace.id, { enabled: false });
                  tell('この面の膜を削除しました。輪郭のラインは残ります');
                } else if (membraneFace) {
                  update((d) => {
                    const f = d.layouts
                      .find((l) => l.id === d.activeLayoutId)
                      .steelFrames.find((f) => f.id === steelFrame.id);
                    f.membrane.faces = f.membrane.faces.filter(
                      (index) => index !== contextTarget.faceIndex,
                    );
                  });
                  tell('この面の膜を削除しました。鉄骨フレームは残ります');
                } else if (steelFrame) {
                  removeSteelFrame(steelFrame.id);
                  tell(
                    steelFrame.kind === 'line'
                      ? '鉄骨ラインを削除しました'
                      : '鉄骨フレームを削除しました',
                  );
                } else removePlacements(catalog ? artworkIds : [placement.id]);
              }}
            />
          );
          return contextTarget.ownerDocument
            ? createPortal(menu, contextTarget.ownerDocument.body)
            : menu;
        })()}
      {modal?.type === 'artwork-info' &&
        (() => {
          const art = project.artworks.find((a) => a.id === modal.id);
          return (
            art && (
              <ArtworkDetails
                art={{
                  ...art,
                  image: placementImage(
                    layout.placements.find((p) => p.id === modal.placementId),
                    art,
                  ),
                }}
                count={layout.placements.filter((p) => p.artworkId === art.id).length}
                Modal={Modal}
                Button={Button}
                onClose={() => setModal(null)}
                onEdit={() => setModal({ type: 'edit-artwork', id: art.id })}
              />
            )
          );
        })()}
      {modal?.type === 'placement-images' && modal.layoutId === layout.id && (
        <PlacementImages
          items={modal.ids.flatMap((id) => {
            const placement = layout.placements.find((p) => p.id === id);
            const art = project.artworks.find((a) => a.id === placement?.artworkId);
            const wall = ws.find((w) => w.id === placement?.wallId);
            return placement && art && wall ? [{ placement, art, wall }] : [];
          })}
          onSave={(images) => {
            update((d) => {
              const l = d.layouts.find((l) => l.id === modal.layoutId);
              if (!l || !Object.keys(images).every((id) => l.placements.some((p) => p.id === id)))
                throw new Error('画像を割り当てる配置が見つかりません');
              for (const p of l.placements) {
                if (!Object.hasOwn(images, p.id)) continue;
                const { image, imageMargins } = images[p.id];
                if (image === undefined) delete p.image;
                else p.image = image;
                if (imageMargins === undefined) delete p.imageMargins;
                else p.imageMargins = imageMargins;
              }
            });
            setModal(null);
          }}
          onClose={() => setModal(null)}
          Modal={Modal}
          Button={Button}
        />
      )}
      {modal?.type === 'batch-artwork' &&
        (() => {
          const art = project.artworks.find((a) => a.id === modal.id);
          return (
            art && (
              <ArtworkBatchDialog
                art={art}
                remaining={
                  quantityLimit(art) -
                  layout.placements.filter((p) => p.artworkId === art.id).length
                }
                Modal={Modal}
                Button={Button}
                onClose={() => setModal(null)}
                onStart={(options) => {
                  setModal(null);
                  addArtwork(art.id, options);
                }}
              />
            )
          );
        })()}
      {modal === 'artwork-labels' && (
        <ArtworkLabelOptions
          settings={labelSettings}
          onChange={(value) =>
            update((d) => {
              d.artworkLabels = value;
            })
          }
          onClose={() => setModal(null)}
          Modal={Modal}
          Button={Button}
          NumberField={NumberField}
        />
      )}
      {modal === 'cloud' && (
        <CloudProjects
          project={project}
          session={cloudSession}
          onSession={setCloudSession}
          currentFile={cloudFile}
          pending={cloudPending}
          initialError={cloudError}
          onOpen={openCloudFile}
          onSaved={(file) => {
            markCloudFile(file);
            setCloudPending(null);
            setCloudError('');
            tell('GitHubに保存しました。URLからこの保存を開けます');
          }}
          onClose={() => setModal(null)}
          Modal={Modal}
          Button={Button}
        />
      )}
      {modal === 'catalog' && (
        <ArtworkCatalog
          artworks={project.artworks}
          name={project.name}
          Modal={Modal}
          Button={Button}
          onClose={() => setModal(null)}
          onEdit={(id) => setModal({ type: 'edit-artwork', id })}
          onIntake={() => setModal('artwork-intake')}
          onImport={(data) => {
            const next = mergeCatalog(project, data, validateProject);
            for (const l of next.layouts)
              l.placements = l.placements.map((p) =>
                fitPlacement(
                  p,
                  next.artworks.find((a) => a.id === p.artworkId),
                  next.building,
                  l.partitions,
                  next.rails,
                ),
              );
            validateProject(next);
            assertInventoryChange(project, next);
            update((d) => Object.assign(d, next));
            tell('作品リストを取り込みました。直前の状態へは「元に戻す」で戻せます');
          }}
        />
      )}
      {modal === 'artwork-intake' && (
        <ArtworkIntakeInbox
          key={project.artworkIntakeId ?? 'new-intake'}
          project={project}
          session={cloudSession}
          onSession={setCloudSession}
          onClose={() => setModal('catalog')}
          Modal={Modal}
          Button={Button}
          onConnectIntake={(id) =>
            setHistory((h) => {
              const attach = (p) => ({ ...p, artworkIntakeId: id });
              return {
                past: h.past.map(attach),
                present: attach(h.present),
                future: h.future.map(attach),
              };
            })
          }
          onImport={(art) => {
            if (project.artworks.some(({ id }) => id === art.id))
              throw new Error('この投稿はすでに追加済みです');
            mergeCatalog(
              project,
              { format: 'ma-artwork-catalog', version: 1, artworks: [art] },
              validateProject,
            );
            update((d) => {
              if (!d.artworks.some(({ id }) => id === art.id)) d.artworks.push(art);
            });
          }}
        />
      )}
      {(modal === 'add-artwork' || modal?.type === 'edit-artwork') && (
        <ArtworkModal
          art={project.artworks.find((a) => a.id === modal.id)}
          onClose={() => setModal(null)}
          onSave={(art) => {
            try {
              const next = structuredClone(project);
              const i = next.artworks.findIndex((a) => a.id === art.id);
              if (i < 0) next.artworks.push(art);
              else next.artworks[i] = art;
              for (const l of next.layouts)
                l.placements = l.placements.map((p) =>
                  p.artworkId === art.id
                    ? fitPlacement(p, art, next.building, l.partitions, next.rails)
                    : p,
                );
              validateProject(next);
              assertInventoryChange(project, next);
              update((d) => Object.assign(d, next));
              setModal(null);
            } catch (err) {
              tell(err.message);
            }
          }}
          onDelete={(id) => {
            update((d) => {
              d.artworks = d.artworks.filter((a) => a.id !== id);
              for (const l of d.layouts)
                l.placements = l.placements.filter((p) => p.artworkId !== id);
            });
            setModal(null);
            setSelected([]);
          }}
          tell={tell}
        />
      )}
      {modal === 'building' && (
        <BuildingModal
          building={project.building}
          onClose={() => setModal(null)}
          onSave={(building) => {
            try {
              const next = structuredClone(project);
              next.building = building;
              validateProject(next);
              for (const l of next.layouts)
                l.placements = l.placements.map((p) =>
                  fitPlacement(
                    p,
                    next.artworks.find((a) => a.id === p.artworkId),
                    building,
                    l.partitions,
                    next.rails,
                  ),
                );
              update((d) => Object.assign(d, next));
              setModal(null);
              tell('建築寸法を更新しました。壁面を超えた配置は範囲内へ調整しました');
            } catch (err) {
              tell(err.message);
            }
          }}
        />
      )}
      {modal === 'rails' && (
        <Modal
          title="可動壁の配置ライン"
          subtitle="点線は可動壁を置けるラインです。初期座標は点線の相対位置からの推定で、PDFの1/100換算値ではありません。実測後に修正してください。"
          onClose={() => setModal(null)}
          wide
        >
          <RailEditor rails={project.rails} onApply={applyRails} />
        </Modal>
      )}
      {modal === 'frame-shape' && (
        <Modal
          title="独自の組立形状を登録"
          subtitle="頂点と部材をつなぎ、矩形・ボックス以外のフレームを作れます。"
          onClose={() => setModal(null)}
          wide
        >
          <FrameShapeEditor
            onSave={(shape) => {
              const next = structuredClone(project);
              next.frameShapes.push(shape);
              validateProject(next);
              update((d) => d.frameShapes.push(shape));
              setModal(null);
              tell('組立形状を登録しました。鉄骨タブから選べます');
            }}
          />
        </Modal>
      )}
      {modal === 'steel-section' && (
        <Modal title="独自の部材断面を登録" onClose={() => setModal(null)}>
          <SteelSectionEditor
            onSave={(section) => {
              const next = structuredClone(project);
              next.steelSections.push(section);
              const f = next.layouts
                .find((l) => l.id === next.activeLayoutId)
                .steelFrames.find((f) => f.id === selectedSteelFrame);
              if (f) {
                // Retain the registration even if a large section cannot fit this instance.
                try {
                  validateFrame({ ...f, sectionId: section.id }, next);
                  f.sectionId = section.id;
                } catch {}
              }
              validateProject(next);
              update((d) => Object.assign(d, next));
              setModal(null);
              tell('部材断面を登録しました');
            }}
          />
        </Modal>
      )}
      {modal === 'lighting-sources' && (
        <Modal
          title="日照・照明の条件と根拠"
          subtitle="京都市立芸術大学 C棟1階 ギャラリー@KCUA"
          onClose={() => setModal(null)}
          wide
        >
          <div className="lighting-sources">
            <img
              src={`${import.meta.env.BASE_URL}references/site-context.png`}
              alt="ユーザー提供：ギャラリーと芸術資料館、南側の建物を示す配置図"
            />
            <div>
              <h3>ご指定の確定条件</h3>
              <p>
                図面上端が真北。天井は不透明で閉じており、外光はガラス窓から入ります。南側の離れた建物が南からの光を遮ります。
              </p>
              <h3>配置図からの推定</h3>
              <p>
                東側の芸術資料館は隣接、南側に建物、北側には比較的開放された外部があると読み取れます。現在のモデルは北・南のガラス面から採光し、東西の壁は不透明としています。建物の高さ・間隔は画像から確定していません。
              </p>
              <h3>遮蔽は角度・割合で近似</h3>
              <p>
                南115〜245°、遮蔽高度80°、遮蔽率100%を初期仮定とします。北窓の天空開放率85%、南窓20%、ガラス透過率65%も推定です。外部建物のメッシュは作らず、この条件を調整できます。
              </p>
              <h3>照度と見え方</h3>
              <p>
                スポットのlxは光軸上の壁面目標、定常光のlxは主室基準面での目標です。器具の配光は円すい／線状面光源、間接反射は簡易近似。定常光・天空光の複雑な遮蔽と多重反射は表示と数値の間で差があり、実測照明計算を代替しません。俯瞰で天井や梁を透かしても遮光は維持します。
              </p>
              <a href="https://www.kcua.ac.jp/profile/facilities/" target="_blank" rel="noreferrer">
                大学の施設・キャンパスマップ
              </a>
              <a
                href="https://gml.noaa.gov/grad/solcalc/solareqns.PDF"
                target="_blank"
                rel="noreferrer"
              >
                太陽位置計算の参照：NOAA
              </a>
            </div>
          </div>
        </Modal>
      )}
      {modal === 'help' && (
        <Modal
          title="はじめての展示計画"
          subtitle="寸法を確かめ、作品を並べ、空間で確認する。"
          onClose={() => setModal(null)}
          wide
        >
          <div className="help-grid">
            <div>
              <h3>01 / 作品を登録する</h3>
              <p>
                「作品を登録」でJPEG・PNG・WebP画像と、額を含む幅・高さ・厚みをmmで入力。画像は最大2,048
                pxに最適化し、このブラウザー内に保存します。
              </p>
              <h3>02 / 壁に配置する</h3>
              <p>
                ライブラリの＋で配置。作品を選び、壁面・起点からの中心距離・床からの下端高さを編集します。「全体を移動」がオンのとき、同じ作品の1点を選ぶと全配置が選択され、同じ壁面なら間隔・高さの関係を保って移動できます。オフでは1点ずつ動かせます。別の壁面へも移せます。赤い重なり位置では確定できません。3Dでは上下左右、平面図では壁に沿ってドラッグできます。通常10
                mm、3DでAltを押すと1 mm刻み。
              </p>
              <h3>03 / 揃える・比較する</h3>
              <p>
                Shift/Ctrl＋クリックで複数選択し、左右・上下の端や中央を揃えます。均等配置は横・縦を切り替え、両端を固定するか、すき間をmmで指定できます。「行列に並べる」で列数と列・行のすき間を指定します。均等・行列配置は1点選択時に同じ壁の全作品が対象です。「プラン」で複製し、比較するプランを選ぶと紫の輪郭を重ねます。
              </p>
            </div>
            <div>
              <h3>04 / 歩く・VRで見る</h3>
              <p>
                「歩く」でWASD移動、ドラッグで視線、左右矢印で旋回。目線高さは右下で変更。VRは対応HMDのブラウザーでHTTPS接続、またはPC接続のlocalhostから「VR」。local-floor基準で1
                mを実空間1 mとして表示します。
              </p>
              <p>
                VRではトリガーを押して床に向け、離してテレポート。左スティックで前後、右スティックで30°旋回。実機でのスケール確認は未実施です。
              </p>
              <h3>05 / 保存と持ち出し</h3>
              <p>
                操作はIndexedDBへ自動保存。「クラウド保存」でこのリポジトリの保存リストを開き、GitHubログイン後に別名保存・上書き保存ができます。保存先とトークンの入力は不要です。保存を開くとURLに保存先が付き、ログインなしで共有できます。作品・画像と保存履歴も公開されます。「書き出す」「開く」ではJSONでも持ち出せます。
              </p>
              <h3>寸法について</h3>
              <p>
                PDFデータを厳密な1/100とは仮定していません。寸法列の対象範囲は未確定です。梁・柱・天井高・中二階は推定です。「建築・寸法データ」に根拠と差異を記載。施工前の採寸・避難計画・照度測定を代替するものではありません。
              </p>
            </div>
          </div>
          <div className="modal-footer">
            <span>Ctrl+Z 元に戻す / Ctrl+Shift+Z やり直す / Delete 配置解除</span>
            <Button className="primary" onClick={() => setModal(null)}>
              展示を計画する
              <Icon name="arrow" size={16} />
            </Button>
          </div>
        </Modal>
      )}
      {modal === 'issues' && (
        <Modal title="配置の確認" onClose={() => setModal(null)}>
          <p className="muted">重なりや壁面範囲を確認してください。</p>
          <div className="issues-list">
            {issues.map((q, i) => (
              <button
                key={i}
                onClick={() => {
                  if (q.type === 'partition') selectPartition(q.id);
                  else select(q.id);
                  setModal(null);
                }}
              >
                <Icon name="info" />
                {q.message}
                <Icon name="chevron" size={15} />
              </button>
            ))}
          </div>
        </Modal>
      )}
      {modal?.type === 'delete-layout' && (
        <Modal
          title="プランを削除しますか"
          subtitle="他のプランと作品ライブラリは残ります。削除後は元に戻すことができます。"
          onClose={() => setModal(null)}
        >
          <div className="modal-footer">
            <Button onClick={() => setModal(null)}>キャンセル</Button>
            <Button
              className="danger"
              onClick={() => {
                update((d) => {
                  d.layouts = d.layouts.filter((l) => l.id !== modal.id);
                  if (d.activeLayoutId === modal.id) d.activeLayoutId = d.layouts[0].id;
                });
                setModal(null);
                setSelected([]);
                setPartitionSelection(EMPTY_SELECTION);
                setCompareId('');
              }}
            >
              プランを削除
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function ArtworkModal({ art, onClose, onSave, onDelete, tell }) {
  const [draft, setDraft] = useState(() =>
    art
      ? { ...art, quantity: quantityLimit(art) }
      : {
          id: uid(),
          title: '',
          artist: '',
          width: null,
          height: null,
          depth: 40,
          image: '',
          quantity: 1,
          displayMethod: 'wall',
        },
  );
  const [busy, setBusy] = useState(false),
    [confirmDelete, setConfirmDelete] = useState(false),
    [error, setError] = useState('');
  const [imageEdit, setImageEdit] = useState(null);
  const [crop, setCrop] = useState(FULL_IMAGE);
  const [margins, setMargins] = useState(draft.imageMargins);
  const [imageReady, setImageReady] = useState(false);
  const [imageError, setImageError] = useState('');
  const input = useRef();
  const saving = useRef(false);
  const edit = (key, value) => setDraft((d) => ({ ...d, [key]: value }));
  const objectURL = imageEdit?.file ? imageEdit.src : '';
  const marginProblem = imageMarginsProblem(imageEdit ? margins : draft.imageMargins, draft);
  useEffect(() => {
    if (objectURL) return () => URL.revokeObjectURL(objectURL);
  }, [objectURL]);

  function editImage(source) {
    if (!imageEdit || !source) setMargins(draft.imageMargins);
    setImageEdit(source);
    setCrop(FULL_IMAGE);
    setImageReady(false);
    setImageError('');
  }

  function imageFile(file) {
    if (!file || saving.current) return;
    try {
      validateImageFile(file);
      editImage({ file, src: URL.createObjectURL(file) });
    } catch (err) {
      setImageError(err.message);
    }
  }

  async function saveArtwork() {
    if (saving.current || marginProblem || (imageEdit && (!imageReady || !cropReady(crop)))) return;
    const title = draft.title.trim();
    if (!title) {
      setError('作品名を入力してください');
      return;
    }
    const prepared = { ...draft, title };
    if (imageEdit && margins !== undefined) prepared.imageMargins = margins;
    const wholeImage = Object.keys(FULL_IMAGE).every((edge) => crop[edge] === FULL_IMAGE[edge]);
    if (!imageEdit || (!imageEdit.file && wholeImage)) {
      onSave(prepared);
      return;
    }
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      prepared.image = imageEdit.file
        ? await readImage(imageEdit.file, { crop })
        : await cropSavedImage(imageEdit.src, crop);
      onSave(prepared);
    } catch {
      setError('作品画像を処理できませんでした。別の画像を選ぶか、範囲を調整してください');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      title={art ? '作品を編集' : '作品を登録'}
      subtitle="画像・実寸が未確定でも保存できます。配置用の外寸は1点あたり、額・支持体を含めてmmで入力してください。"
      onClose={() => {
        if (!saving.current) onClose();
      }}
    >
      <fieldset className="artwork-form" disabled={busy}>
        {imageEdit ? (
          <>
            <ArtworkCrop
              key={imageEdit.src}
              src={imageEdit.src}
              crop={crop}
              onChange={setCrop}
              dimensions={draft}
              margins={margins}
              onMarginsChange={setMargins}
              previewLabel="保存プレビュー"
              previewAlt="作品画像プレビュー"
              onImageLoad={() => {
                setImageReady(true);
                if (imageEdit.file) {
                  const title = imageEdit.file.name.replace(/\.[^.]+$/, '').slice(0, 300);
                  setDraft((current) => (current.title ? current : { ...current, title }));
                }
              }}
              onImageError={() => {
                editImage(null);
                setImageError('作品画像を開けませんでした。別の画像を選んでください');
              }}
            />
            <div className="artwork-image-actions">
              <Button icon="upload" onClick={() => input.current.click()}>
                別の画像を選ぶ
              </Button>
              <Button onClick={() => editImage(null)}>画像の変更を取り消す</Button>
            </div>
          </>
        ) : (
          <>
            <button
              className={`upload-zone ${draft.image ? 'has-image' : ''}`}
              onClick={() => input.current.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                imageFile(e.dataTransfer.files[0]);
              }}
            >
              {draft.image ? (
                <img src={draft.image} alt="作品画像プレビュー" />
              ) : (
                <>
                  <Icon name="image" size={34} />
                  <strong>画像をドロップ、または選択</strong>
                  <small>JPEG / PNG / WebP · 最大30 MB · 任意</small>
                </>
              )}
              <span>{draft.image ? '画像を変更' : ''}</span>
            </button>
            {draft.image && (
              <div className="artwork-image-actions">
                <Button icon="fit" onClick={() => editImage({ src: draft.image })}>
                  画像をトリミング
                </Button>
              </div>
            )}
          </>
        )}
        <input
          type="file"
          ref={input}
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            imageFile(e.currentTarget.files[0]);
            e.currentTarget.value = '';
          }}
        />
        {imageError && (
          <p className="form-error" role="alert">
            {imageError}
          </p>
        )}
        <label className="text-field">
          作品名
          <input
            aria-label="作品名"
            value={draft.title}
            maxLength={300}
            onChange={(e) => edit('title', e.target.value)}
          />
        </label>
        <label className="text-field">
          作家
          <input
            aria-label="作者"
            value={draft.artist}
            maxLength={300}
            onChange={(e) => edit('artist', e.target.value)}
          />
        </label>
        <div className="catalog-fields">
          {Object.entries(CATALOG_FIELDS).map(([key, [label, max]]) => (
            <label
              className={`text-field ${['notes', 'sizeText', 'interpretation', 'arrangement'].includes(key) ? 'full-field' : ''}`}
              key={key}
            >
              {label}
              {['notes', 'interpretation'].includes(key) ? (
                <textarea
                  aria-label={label}
                  value={draft[key] ?? ''}
                  maxLength={max}
                  onChange={(e) => edit(key, e.target.value)}
                />
              ) : (
                <input
                  aria-label={label}
                  value={draft[key] ?? ''}
                  maxLength={max}
                  onChange={(e) => edit(key, e.target.value)}
                />
              )}
            </label>
          ))}
          <NumberField
            label="数量（配置上限）"
            value={draft.quantity ?? null}
            min={1}
            max={10000}
            unit="点"
            nullable
            onChange={(v) => edit('quantity', v)}
          />
          <label className="text-field">
            展示方法
            <select
              aria-label="展示方法"
              value={draft.displayMethod ?? 'undecided'}
              onChange={(e) => edit('displayMethod', e.target.value)}
            >
              {Object.entries(DISPLAY_METHODS).map(([key, label]) => (
                <option value={key} key={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-field">
            寸法の確度
            <select
              aria-label="寸法の確度"
              value={draft.dimensionStatus ?? 'supplied'}
              onChange={(e) => edit('dimensionStatus', e.target.value)}
            >
              {Object.entries(DIMENSION_STATUSES).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <NumberField
            label="展示構成の列数"
            value={draft.assemblyColumns ?? null}
            min={1}
            max={100}
            unit="列"
            nullable
            onChange={(v) => edit('assemblyColumns', v)}
          />
          <NumberField
            label="展示構成の段数"
            value={draft.assemblyRows ?? null}
            min={1}
            max={100}
            unit="段"
            nullable
            onChange={(v) => edit('assemblyRows', v)}
          />
        </div>
        <div className="three-fields">
          <NumberField
            label="幅"
            value={draft.width}
            min={1}
            max={30000}
            nullable
            onChange={(v) => edit('width', v)}
          />
          <NumberField
            label="高さ"
            value={draft.height}
            min={1}
            max={30000}
            nullable
            onChange={(v) => edit('height', v)}
          />
          <NumberField
            label="厚み"
            value={draft.depth}
            min={1}
            max={1000}
            onChange={(v) => edit('depth', v)}
          />
        </div>
        <PackingFields draft={draft} edit={edit} NumberField={NumberField} Button={Button} />
        <p className="field-note">
          数量は各プランに配置できる上限です。通常は1、複数枚は総数を入力します。数量未入力では追加できません。
          幅・高さは1枚あたりのmmです。概寸・仮寸法は「寸法の確度」に記録します。幅・高さが未入力の作品と、机上・自立作品は一覧で管理します。
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {!imageEdit && marginProblem && (
          <p className="form-error" role="alert">
            {marginProblem}
          </p>
        )}
      </fieldset>
      <div className="modal-footer">
        {art ? (
          <button
            className="text-danger"
            disabled={busy}
            onClick={() => (confirmDelete ? onDelete(art.id) : setConfirmDelete(true))}
          >
            {confirmDelete ? '全プランから作品を削除する' : '作品を削除'}
          </button>
        ) : (
          <span />
        )}
        <Button
          className="primary"
          disabled={
            busy ||
            Boolean(marginProblem) ||
            Boolean(imageEdit && (!imageReady || !cropReady(crop)))
          }
          onClick={saveArtwork}
        >
          {' '}
          {busy ? '画像を処理中…' : art ? '変更を保存' : 'ライブラリに登録'}
          <Icon name="check" size={16} />
        </Button>
      </div>
    </Modal>
  );
}
function BuildingModal({ building, onClose, onSave }) {
  const [draft, setDraft] = useState({ ...building }),
    [tab, setTab] = useState('sources');
  const names = {
    mainWidth: '主室 幅',
    overallWidth: '全体 幅',
    length: '全長',
    wingDepth: '西室 奥行',
    height: '天井高',
    wallThickness: '壁厚（平面表示）',
    beamDepth: '梁せい',
    beamWidth: '梁幅',
    beamPitch: '梁間隔',
    mezzanineHeight: '中二階 床高',
    columnSize: '柱幅',
    sideDoorAt: '西扉 開口起点',
    sideDoorWidth: '西扉 開口幅',
    eastDoorAt: '東扉 開口起点',
    eastDoorWidth: '東扉 開口幅',
  };
  return (
    <Modal
      title="建築・寸法データ"
      subtitle="図面記載値・算出値・推定を区別して管理します。座標の原点は主室の北西内隅です。"
      onClose={onClose}
      wide
    >
      <div className="modal-tabs">
        <button className={tab === 'sources' ? 'active' : ''} onClick={() => setTab('sources')}>
          根拠と未確定箇所
        </button>
        <button className={tab === 'edit' ? 'active' : ''} onClick={() => setTab('edit')}>
          採用寸法を編集
        </button>
        <button className={tab === 'photos' ? 'active' : ''} onClick={() => setTab('photos')}>
          図面と写真
        </button>
      </div>
      {tab === 'sources' ? (
        <>
          <div className="source-alert">
            <Icon name="info" />
            <div>
              <strong>寸法列の合計差 2,762 mm / 幅基準の差 133 mm</strong>
              <p>
                PDFデータは厳密な1/100とは限りません。線の長さからの実寸換算を行わず、記載数値を優先します。左右の寸法列は基準点・対象範囲が未確定です。可動壁の配置ライン（点線）の座標は相対位置からの推定で、編集できます。
              </p>
            </div>
          </div>
          <div className="dimension-table">
            {DIMENSIONS.map((d) => (
              <div className="dimension-row" key={d.key}>
                <div>
                  <strong>{d.label}</strong>
                  <span className={d.source === '推定' ? 'source-tag estimate' : 'source-tag'}>
                    {d.source}
                  </span>
                </div>
                <div>
                  <b>{d.value}</b>
                  {building[d.key] !== undefined && (
                    <small>現在 {format(building[d.key])} mm</small>
                  )}
                  <p>{d.note}</p>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : tab === 'edit' ? (
        <>
          <p className="muted">
            基準点を確認した寸法・実測値を入手したら、ここを変更してください。変更は全プランの建築に反映されます。
          </p>
          <div className="building-fields">
            {Object.entries(names).map(([key, label]) => (
              <NumberField
                key={key}
                label={label}
                value={draft[key]}
                min={1}
                max={150000}
                onChange={(v) => setDraft((d) => ({ ...d, [key]: v }))}
              />
            ))}
          </div>
          <div className="modal-footer">
            <span>配置は変更後の壁面に収まるよう調整されます。</span>
            <Button className="primary" onClick={() => onSave(draft)}>
              建築寸法を適用
            </Button>
          </div>
        </>
      ) : (
        <div className="reference-panel">
          <a
            href={`${import.meta.env.BASE_URL}references/1_100.pdf`}
            target="_blank"
            rel="noreferrer"
          >
            <Icon name="download" />
            添付の1/100図面を開く
          </a>
          <div>
            <img
              src={`${import.meta.env.BASE_URL}references/interior-01.png`}
              alt="主展示室の梁と照明の参考写真"
            />
            <img
              src={`${import.meta.env.BASE_URL}references/interior-02.png`}
              alt="中二階と柱の参考写真"
            />
          </div>
          <p className="muted">写真は建築形態・素材の参照です。写真から実寸を確定していません。</p>
        </div>
      )}
    </Modal>
  );
}
class ErrorBoundary extends React.Component {
  constructor(p) {
    super(p);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    return this.state.error ? (
      <div className="loading">
        <h2>画面を開けませんでした</h2>
        <p>{this.state.error.message}</p>
        <button onClick={() => location.reload()}>再読み込み</button>
        <p>ブラウザーの保存データは削除されていません。</p>
      </div>
    ) : (
      this.props.children
    );
  }
}
createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
