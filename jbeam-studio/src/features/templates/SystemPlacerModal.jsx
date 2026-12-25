import React, { useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, CustomSelect, Input, Modal, Tabs } from '../../components/ui/index.js';
import './systemPlacerModal.css';
import {
  TRIGGER_ACTIONS,
  LIGHT_ROLES,
  COMMON_ELECTRICS,
  BULB_TYPES,
  BULB_ROT_PRESETS,
  triggerRow,
  triggerLinkRows,
  needsActionsEnabled,
  bulbSlotRow,
  occupantSlotRow,
  rigidifierPosition,
  rigidifierBeams
} from '../jbeam/systemPlacers.js';
import { getSymmetricNodeId } from '../jbeam/symmetryUtils.js';
import { extractNodeCoords } from '../../domain/jbeam/elementUtils.js';

function swapSideText(s) {
  if (!s) return s;
  return s
    .replace(/_FL\b/g, '__TMP_FR__')
    .replace(/_FR\b/g, '_FL')
    .replace(/__TMP_FR__/g, '_FR')
    .replace(/_RL\b/g, '__TMP_RR__')
    .replace(/_RR\b/g, '_RL')
    .replace(/__TMP_RR__/g, '_RR')
    .replace(/_L\b/g, '__TMP_R__')
    .replace(/_R\b/g, '_L')
    .replace(/__TMP_R__/g, '_R')
    .replace(/\bLeft\b/g, '__TMP_RIGHT__')
    .replace(/\bRight\b/g, 'Left')
    .replace(/__TMP_RIGHT__/g, 'Right');
}

export function SystemPlacerModal({
  isOpen,
  onClose,
  activePartName = 'main',
  activePartData = null,
  selectedNodeId = null,
  multiSelectedNodes = [],
  onInsertSectionRows
}) {
  const [tab, setTab] = useState('triggers'); // 'triggers' | 'bulbs' | 'occupants'

  const nodeNames = useMemo(() => {
    const nodes = activePartData?.nodes;
    if (!nodes || typeof nodes !== 'object') return [];
    return Object.keys(nodes).filter((k) => k !== '__meta');
  }, [activePartData]);

  const pickedNodes = useMemo(() => {
    const set = [];
    if (Array.isArray(multiSelectedNodes)) {
      for (const n of multiSelectedNodes) {
        if (n && !set.includes(n)) set.push(n);
      }
    }
    if (selectedNodeId && !set.includes(selectedNodeId)) set.unshift(selectedNodeId);
    for (const n of nodeNames) {
      if (set.length >= 6) break;
      if (!set.includes(n)) set.push(n);
    }
    return set;
  }, [multiSelectedNodes, selectedNodeId, nodeNames]);

  // --- Trigger state ---
  const [trigId, setTrigId] = useState('door_FL');
  const [trigType, setTrigType] = useState('box');
  const [trigAction, setTrigAction] = useState('door_FL');
  const [trigRef, setTrigRef] = useState('');
  const [trigX, setTrigX] = useState('');
  const [trigY, setTrigY] = useState('');
  const [trigPos, setTrigPos] = useState({ x: 0.7, y: -0.2, z: 0.75 });
  const [trigSize, setTrigSize] = useState({ x: 0.14, y: 0.1, z: 0.1 });
  const [trigMesh, setTrigMesh] = useState('');
  const [trigMirror, setTrigMirror] = useState(true);

  // --- Bulb state ---
  const [bulbRoleId, setBulbRoleId] = useState('low');
  const [bulbId, setBulbId] = useState('headlightBulb_halogen_55W');
  const [bulbElectric, setBulbElectric] = useState('lowhighbeam');
  const [bulbSlotName, setBulbSlotName] = useState('veh_headlight_low_L_bulb');
  const [bulbDesc, setBulbDesc] = useState('Left lowbeam headlight bulb');
  const [bulbDeformGroup, setBulbDeformGroup] = useState('headlightglass_L_break');
  const [bulbPos, setBulbPos] = useState({ x: 0.65, y: -1.95, z: 0.68 });
  const [bulbRot, setBulbRot] = useState({ x: 0, y: 0, z: 180 });
  const [bulbShadow, setBulbShadow] = useState(true);
  const [bulbBothSides, setBulbBothSides] = useState(true);

  // --- Occupant state ---
  const [occSlot, setOccSlot] = useState('veh_seat_FL_occupant');
  const [occSeatId, setOccSeatId] = useState('driver');
  const [occDesc, setOccDesc] = useState('Driver Occupant');
  const [occRecline, setOccRecline] = useState(-14);
  const [occDrag, setOccDrag] = useState(1.0);
  const [occMesh, setOccMesh] = useState('');
  const [occAttach, setOccAttach] = useState({ FL: '', FR: '', RL: '', RR: '', TL: '', TR: '' });
  const [occRigidifier, setOccRigidifier] = useState('srg_FL');
  const [occAddRig, setOccAddRig] = useState(true);

  useEffect(() => {
    if (!isOpen) return;
    if (pickedNodes[0]) {
      setTrigRef((prev) => prev || pickedNodes[0]);
      const nObj = activePartData?.nodes?.[pickedNodes[0]];
      if (nObj) {
        const [nx, ny, nz] = extractNodeCoords(nObj);
        setTrigPos({ x: +nx.toFixed(3), y: +ny.toFixed(3), z: +nz.toFixed(3) });
        setBulbPos({ x: +nx.toFixed(3), y: +ny.toFixed(3), z: +nz.toFixed(3) });
      }
    }
    if (pickedNodes[1]) setTrigX((prev) => prev || pickedNodes[1]);
    if (pickedNodes[2]) setTrigY((prev) => prev || pickedNodes[2]);
    setOccAttach((prev) => ({
      FL: prev.FL || pickedNodes[0] || 'sf1l',
      FR: prev.FR || pickedNodes[1] || 'sf1r',
      RL: prev.RL || pickedNodes[2] || 'sf2l',
      RR: prev.RR || pickedNodes[3] || 'sf2r',
      TL: prev.TL || pickedNodes[4] || 'sf3l',
      TR: prev.TR || pickedNodes[5] || 'sf3r'
    }));
  }, [isOpen, pickedNodes, activePartData]);

  const applyBulbRole = (roleId) => {
    setBulbRoleId(roleId);
    const role = LIGHT_ROLES.find((r) => r.id === roleId);
    if (!role) return;
    const prefix = (activePartName || 'veh').split('_')[0] || 'veh';
    const side = bulbPos.x < 0 ? 'R' : 'L';
    const sideWord = side === 'L' ? 'Left' : 'Right';
    setBulbId(role.bulb);
    setBulbElectric(role.electric);
    setBulbRot({ ...role.rot });
    setBulbSlotName(
      role.centre ? `${prefix}_${role.token}_bulb` : `${prefix}_${role.token}_${side}_bulb`
    );
    setBulbDesc(role.centre ? `${role.desc} bulb` : `${sideWord} ${role.desc} bulb`);
    setBulbDeformGroup(`${role.token}_${side}_break`);
    if (role.centre) setBulbBothSides(false);
  };

  if (!isOpen) return null;

  const handleInsertTrigger = () => {
    const spec = {
      id: trigId.trim() || 'trigger_1',
      idRef: trigRef || nodeNames[0] || 'ref',
      idX: trigX || nodeNames[1] || nodeNames[0] || 'x',
      idY: trigY || nodeNames[2] || nodeNames[0] || 'y',
      type: trigType,
      size: trigSize,
      pos: trigPos,
      mesh: trigMesh.trim() || undefined,
      action: trigAction.trim() || undefined
    };

    const trigRows = [triggerRow(spec)];
    const linkRows = [...triggerLinkRows(spec)];
    const actionRows = needsActionsEnabled(spec.action) ? [`[${JSON.stringify(spec.action)}]`] : [];

    if (trigMirror && Math.abs(spec.pos.x) > 0.01) {
      const mSpec = {
        ...spec,
        id: swapSideText(spec.id) === spec.id ? `${spec.id}_R` : swapSideText(spec.id),
        idRef: getSymmetricNodeId(spec.idRef) || spec.idRef,
        idX: getSymmetricNodeId(spec.idX) || spec.idX,
        idY: getSymmetricNodeId(spec.idY) || spec.idY,
        pos: { x: -spec.pos.x, y: spec.pos.y, z: spec.pos.z },
        mesh: spec.mesh ? swapSideText(spec.mesh) : undefined,
        action: spec.action ? swapSideText(spec.action) : undefined
      };
      trigRows.push(triggerRow(mSpec));
      linkRows.push(...triggerLinkRows(mSpec));
      if (needsActionsEnabled(mSpec.action) && mSpec.action !== spec.action) {
        actionRows.push(`[${JSON.stringify(mSpec.action)}]`);
      }
    }

    const batches = [
      {
        sectionName: 'triggers2',
        rows: trigRows,
        defaultHeader:
          '["id", "idRef:", "idX:", "idY:", "type", "size", "baseRotation", "rotation", "translation", "baseTranslation"]'
      }
    ];
    if (linkRows.length > 0) {
      batches.push({
        sectionName: 'triggerEventLinks2',
        rows: linkRows,
        defaultHeader: '["triggerId:triggers2", "triggerInput", "inputAction"]'
      });
    }
    if (actionRows.length > 0) {
      batches.push({
        sectionName: 'actionsEnabled',
        rows: actionRows,
        defaultHeader: '["id"]'
      });
    }
    onInsertSectionRows(batches);
    onClose();
  };

  const handleInsertBulb = () => {
    const baseSpec = {
      slotName: bulbSlotName,
      bulb: bulbId,
      description: bulbDesc,
      electric: bulbElectric,
      nodeRef: trigRef || nodeNames[0] || 'ref',
      nodeX: trigX || nodeNames[1] || nodeNames[0] || 'x',
      nodeY: trigY || nodeNames[2] || nodeNames[0] || 'y',
      deformGroup: bulbDeformGroup,
      pos: bulbPos,
      rot: bulbRot,
      shadow: bulbShadow
    };
    const rows = [bulbSlotRow(baseSpec)];
    if (bulbBothSides && Math.abs(baseSpec.pos.x) > 0.01) {
      const mSpec = {
        ...baseSpec,
        slotName:
          swapSideText(baseSpec.slotName) === baseSpec.slotName
            ? `${baseSpec.slotName}_R`
            : swapSideText(baseSpec.slotName),
        description: swapSideText(baseSpec.description),
        electric: swapSideText(baseSpec.electric),
        deformGroup: swapSideText(baseSpec.deformGroup),
        nodeRef: getSymmetricNodeId(baseSpec.nodeRef) || baseSpec.nodeRef,
        nodeX: getSymmetricNodeId(baseSpec.nodeX) || baseSpec.nodeX,
        nodeY: getSymmetricNodeId(baseSpec.nodeY) || baseSpec.nodeY,
        pos: { x: -baseSpec.pos.x, y: baseSpec.pos.y, z: baseSpec.pos.z },
        rot: { x: baseSpec.rot.x, y: -baseSpec.rot.y, z: (360 - baseSpec.rot.z) % 360 }
      };
      rows.push(bulbSlotRow(mSpec));
    }
    onInsertSectionRows([
      {
        sectionName: 'slots2',
        rows,
        defaultHeader: '["name", "allowTypes", "denyTypes", "default", "description"]'
      }
    ]);
    onClose();
  };

  const handleInsertOccupant = () => {
    const getCoord = (nid) => {
      const nObj = activePartData?.nodes?.[nid];
      if (!nObj) return { x: 0, y: 0, z: 0 };
      const [x, y, z] = extractNodeCoords(nObj);
      return { x, y, z };
    };
    const pts = {
      FL: getCoord(occAttach.FL),
      FR: getCoord(occAttach.FR),
      RL: getCoord(occAttach.RL),
      RR: getCoord(occAttach.RR),
      TL: getCoord(occAttach.TL),
      TR: getCoord(occAttach.TR)
    };
    const centerPos = {
      x: +((pts.FL.x + pts.FR.x + pts.RL.x + pts.RR.x) / 4).toFixed(3),
      y: +((pts.FL.y + pts.FR.y + pts.RL.y + pts.RR.y) / 4).toFixed(3),
      z: +((pts.FL.z + pts.FR.z + pts.RL.z + pts.RR.z) / 4).toFixed(3)
    };

    const batches = [
      {
        sectionName: 'slots2',
        rows: [
          occupantSlotRow({
            slotName: occSlot,
            description: occDesc,
            seatID: occSeatId,
            highlightMesh: occMesh,
            nodeMove: centerPos,
            recline: Number(occRecline) || 0,
            attach: occAttach,
            rigidifier: occRigidifier,
            dragCoef: Number(occDrag) || 1.0,
            noSelfCol: true
          })
        ],
        defaultHeader: '["name", "allowTypes", "denyTypes", "default", "description"]'
      }
    ];

    if (occAddRig && occRigidifier) {
      const rigPos = rigidifierPosition(pts);
      batches.push({
        sectionName: 'nodes',
        rows: [
          `[${JSON.stringify(occRigidifier)}, ${rigPos.x.toFixed(3)}, ${rigPos.y.toFixed(3)}, ${rigPos.z.toFixed(3)}, {"nodeWeight":2.5, "collision":false, "selfCollision":false}]`
        ],
        defaultHeader: '["id", "posX", "posY", "posZ"]'
      });
      batches.push({
        sectionName: 'beams',
        rows: rigidifierBeams(occRigidifier, occAttach),
        defaultHeader: '["id1:", "id2:"]'
      });
    }

    onInsertSectionRows(batches);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`0.40 System Placers (${activePartName})`}
      size="md"
      className="sysplacer-modal"
    >
      <div className="sysplacer-subtitle">
        Generates lossless JBeam rows into the active part with undo/redo.
      </div>

      <Tabs
        variant="segmented"
        ariaLabel="System placer category"
        className="sysplacer-tabs"
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: 'triggers', label: 'Triggers2' },
          { id: 'bulbs', label: 'Modular Light Bulbs' },
          { id: 'occupants', label: 'Occupant Seat' }
        ]}
      />

        {tab === 'triggers' && (
          <div className="sysplacer-stack">
            <div className="sysplacer-grid-2">
              <div>
                <label className="sysplacer-label">Trigger ID</label>
                <Input
                  size="sm"
                  value={trigId}
                  onChange={(e) => setTrigId(e.target.value)}
                />
              </div>
              <div>
                <label className="sysplacer-label">Shape</label>
                <CustomSelect
                  style={{ width: '100%' }}
                  value={trigType}
                  onChange={(val) => setTrigType(val)}
                >
                  <option value="box">Box</option>
                  <option value="sphere">Sphere</option>
                </CustomSelect>
              </div>
            </div>

            <div>
              <label className="sysplacer-label">Action (triggerEventLinks2 + actionsEnabled)</label>
              <CustomSelect
                style={{ width: '100%' }}
                value={trigAction}
                onChange={(val) => setTrigAction(val)}
              >
                {TRIGGER_ACTIONS.map((grp) => (
                  <optgroup key={grp.group} label={grp.group}>
                    {grp.actions.map((act) => (
                      <option key={act.id} value={act.id}>
                        {act.label} ({act.id})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </CustomSelect>
            </div>

            <div className="sysplacer-grid-3">
              <div>
                <label className="sysplacer-label">idRef:</label>
                <Input
                  size="sm"
                  mono
                  value={trigRef}
                  onChange={(e) => setTrigRef(e.target.value)}
                  list="placer-nodes-list"
                />
              </div>
              <div>
                <label className="sysplacer-label">idX:</label>
                <Input
                  size="sm"
                  mono
                  value={trigX}
                  onChange={(e) => setTrigX(e.target.value)}
                  list="placer-nodes-list"
                />
              </div>
              <div>
                <label className="sysplacer-label">idY:</label>
                <Input
                  size="sm"
                  mono
                  value={trigY}
                  onChange={(e) => setTrigY(e.target.value)}
                  list="placer-nodes-list"
                />
              </div>
            </div>

            <div className="sysplacer-grid-3">
              <div>
                <label className="sysplacer-label">Global Pos X</label>
                <Input
                  type="number"
                  size="sm"
                  mono
                  step={0.01}
                  value={trigPos.x}
                  onChange={(e) => setTrigPos({ ...trigPos, x: +e.target.value })}
                />
              </div>
              <div>
                <label className="sysplacer-label">Global Pos Y</label>
                <Input
                  type="number"
                  size="sm"
                  mono
                  step={0.01}
                  value={trigPos.y}
                  onChange={(e) => setTrigPos({ ...trigPos, y: +e.target.value })}
                />
              </div>
              <div>
                <label className="sysplacer-label">Global Pos Z</label>
                <Input
                  type="number"
                  size="sm"
                  mono
                  step={0.01}
                  value={trigPos.z}
                  onChange={(e) => setTrigPos({ ...trigPos, z: +e.target.value })}
                />
              </div>
            </div>

            <div className="sysplacer-grid-3">
              <div>
                <label className="sysplacer-label">{trigType === 'sphere' ? 'Radius' : 'Size X'}</label>
                <Input
                  type="number"
                  size="sm"
                  mono
                  step={0.01}
                  value={trigSize.x}
                  onChange={(e) => setTrigSize({ ...trigSize, x: +e.target.value })}
                />
              </div>
              {trigType === 'box' && (
                <>
                  <div>
                    <label className="sysplacer-label">Size Y</label>
                    <Input
                      type="number"
                      size="sm"
                      mono
                      step={0.01}
                      value={trigSize.y}
                      onChange={(e) => setTrigSize({ ...trigSize, y: +e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="sysplacer-label">Size Z</label>
                    <Input
                      type="number"
                      size="sm"
                      mono
                      step={0.01}
                      value={trigSize.z}
                      onChange={(e) => setTrigSize({ ...trigSize, z: +e.target.value })}
                    />
                  </div>
                </>
              )}
            </div>

            <div className="sysplacer-inline-end">
              <div className="sysplacer-inline-grow">
                <label className="sysplacer-label">Highlight Mesh (optional)</label>
                <Input
                  size="sm"
                  value={trigMesh}
                  onChange={(e) => setTrigMesh(e.target.value)}
                  placeholder="e.g. doorhandle_FL"
                />
              </div>
              <div className="sysplacer-inline-check-offset">
                <Checkbox
                  checked={trigMirror}
                  onChange={(checked) => setTrigMirror(checked)}
                  label="Add X-mirror twin"
                />
              </div>
            </div>

            <Button
              variant="primary"
              size="md"
              className="sysplacer-submit-btn"
              onClick={handleInsertTrigger}
            >
              Insert Trigger2 + Links into {activePartName}
            </Button>
          </div>
        )}

        {tab === 'bulbs' && (
          <div className="sysplacer-stack">
            <div className="sysplacer-grid-2">
              <div>
                <label className="sysplacer-label">Light Role</label>
                <CustomSelect
                  style={{ width: '100%' }}
                  value={bulbRoleId}
                  onChange={(val) => applyBulbRole(val)}
                >
                  {LIGHT_ROLES.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </CustomSelect>
              </div>
              <div>
                <label className="sysplacer-label">Common Bulb Part</label>
                <CustomSelect
                  style={{ width: '100%' }}
                  value={bulbId}
                  onChange={(val) => setBulbId(val)}
                >
                  {BULB_TYPES.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.id} ({b.use})
                    </option>
                  ))}
                </CustomSelect>
              </div>
            </div>

            <div className="sysplacer-grid-2">
              <div>
                <label className="sysplacer-label">Slot Name</label>
                <Input
                  size="sm"
                  mono
                  value={bulbSlotName}
                  onChange={(e) => setBulbSlotName(e.target.value)}
                />
              </div>
              <div>
                <label className="sysplacer-label">Electrics Input</label>
                <CustomSelect
                  style={{ width: '100%' }}
                  value={bulbElectric}
                  onChange={(val) => setBulbElectric(val)}
                >
                  {COMMON_ELECTRICS.map((el) => (
                    <option key={el} value={el}>
                      {el}
                    </option>
                  ))}
                </CustomSelect>
              </div>
            </div>

            <div className="sysplacer-grid-2">
              <div>
                <label className="sysplacer-label">Description</label>
                <Input
                  size="sm"
                  value={bulbDesc}
                  onChange={(e) => setBulbDesc(e.target.value)}
                />
              </div>
              <div>
                <label className="sysplacer-label">Deform Group</label>
                <Input
                  size="sm"
                  mono
                  value={bulbDeformGroup}
                  onChange={(e) => setBulbDeformGroup(e.target.value)}
                />
              </div>
            </div>

            <div className="sysplacer-grid-3">
              <div>
                <label className="sysplacer-label">$posX</label>
                <Input
                  type="number"
                  size="sm"
                  mono
                  step={0.01}
                  value={bulbPos.x}
                  onChange={(e) => setBulbPos({ ...bulbPos, x: +e.target.value })}
                />
              </div>
              <div>
                <label className="sysplacer-label">$posY</label>
                <Input
                  type="number"
                  size="sm"
                  mono
                  step={0.01}
                  value={bulbPos.y}
                  onChange={(e) => setBulbPos({ ...bulbPos, y: +e.target.value })}
                />
              </div>
              <div>
                <label className="sysplacer-label">$posZ</label>
                <Input
                  type="number"
                  size="sm"
                  mono
                  step={0.01}
                  value={bulbPos.z}
                  onChange={(e) => setBulbPos({ ...bulbPos, z: +e.target.value })}
                />
              </div>
            </div>

            <div>
              <label className="sysplacer-label">Aim Preset ($rotX / $rotZ)</label>
              <CustomSelect
                style={{ width: '100%' }}
                value=""
                placeholder="Apply Aim Preset..."
                onChange={(val) => {
                  const found = BULB_ROT_PRESETS[Number(val)];
                  if (found) setBulbRot({ ...found.rot });
                }}
              >
                {BULB_ROT_PRESETS.map((p, idx) => (
                  <option key={p.label} value={idx}>
                    {p.label} (X:{p.rot.x}°, Z:{p.rot.z}°)
                  </option>
                ))}
              </CustomSelect>
            </div>

            <div className="sysplacer-check-row">
              <Checkbox
                checked={bulbShadow}
                onChange={(checked) => setBulbShadow(checked)}
                label="Cast shadows ($shadowEnable)"
              />
              <Checkbox
                checked={bulbBothSides}
                onChange={(checked) => setBulbBothSides(checked)}
                label="Add both sides (L & R)"
              />
            </div>

            <Button
              variant="primary"
              size="md"
              className="sysplacer-submit-btn"
              onClick={handleInsertBulb}
            >
              Insert Modular Bulb Slot(s) into slots2
            </Button>
          </div>
        )}

        {tab === 'occupants' && (
          <div className="sysplacer-stack">
            <div className="sysplacer-grid-3">
              <div>
                <label className="sysplacer-label">Slot Name</label>
                <Input
                  size="sm"
                  mono
                  value={occSlot}
                  onChange={(e) => setOccSlot(e.target.value)}
                />
              </div>
              <div>
                <label className="sysplacer-label">$seatID</label>
                <Input
                  size="sm"
                  mono
                  value={occSeatId}
                  onChange={(e) => setOccSeatId(e.target.value)}
                />
              </div>
              <div>
                <label className="sysplacer-label">Recline (deg)</label>
                <Input
                  type="number"
                  size="sm"
                  mono
                  step={1}
                  value={occRecline}
                  onChange={(e) => setOccRecline(+e.target.value)}
                />
              </div>
            </div>

            <div className="sysplacer-grid-3">
              <div>
                <label className="sysplacer-label">Description</label>
                <Input
                  size="sm"
                  value={occDesc}
                  onChange={(e) => setOccDesc(e.target.value)}
                />
              </div>
              <div>
                <label className="sysplacer-label">Highlight Mesh (optional)</label>
                <Input
                  size="sm"
                  value={occMesh}
                  onChange={(e) => setOccMesh(e.target.value)}
                />
              </div>
              <div>
                <label className="sysplacer-label">Drag Coef</label>
                <Input
                  type="number"
                  size="sm"
                  mono
                  step={0.1}
                  value={occDrag}
                  onChange={(e) => setOccDrag(+e.target.value)}
                />
              </div>
            </div>

            <div className="sysplacer-grid-3">
              {['FL', 'FR', 'RL', 'RR', 'TL', 'TR'].map((corner) => (
                <div key={corner}>
                  <label className="sysplacer-label">Attach {corner}</label>
                  <Input
                    size="sm"
                    mono
                    value={occAttach[corner]}
                    onChange={(e) => setOccAttach({ ...occAttach, [corner]: e.target.value })}
                    list="placer-nodes-list"
                  />
                </div>
              ))}
            </div>

            <div className="sysplacer-inline-end">
              <div className="sysplacer-inline-grow">
                <label className="sysplacer-label">Rigidifier Node Name</label>
                <Input
                  size="sm"
                  mono
                  value={occRigidifier}
                  onChange={(e) => setOccRigidifier(e.target.value)}
                />
              </div>
              <div className="sysplacer-inline-check-offset">
                <Checkbox
                  checked={occAddRig}
                  onChange={(checked) => setOccAddRig(checked)}
                  label="Generate rigidifier node & 4 beams"
                />
              </div>
            </div>

            <Button
              variant="primary"
              size="md"
              className="sysplacer-submit-btn"
              onClick={handleInsertOccupant}
            >
              Insert Occupant Slot into slots2
            </Button>
          </div>
        )}

        <datalist id="placer-nodes-list">
          {nodeNames.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
    </Modal>
  );
}
