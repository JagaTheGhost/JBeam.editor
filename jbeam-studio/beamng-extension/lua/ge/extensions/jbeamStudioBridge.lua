-- JBeam Studio Companion GE Lua Extension
-- Optional live inspection bridge for BeamNG.drive using the built-in jbeam/loader editor cache.
--
-- Features:
--   1. Enables loader.setEditorCacheEnabled(true) so compiled vdata + live prop editorTransforms are retained.
--   2. Exports compiled vehicle bundle summary & live prop base transforms for pull-back into JBeam Studio.
--   3. Exports live *.interaction.json catalog (inputActions, interactionGroups, actionCategories).
--   4. Exports compiled powertrain device topology & cumulative ratios.
--
-- Installation (optional, for live BeamNG.drive integration):
--   Copy this folder into <BeamNG userfolder>/mods/unpacked/jbeam_studio_bridge/
--   Or run in GE Lua console: extensions.load('jbeamStudioBridge')

local M = {}

local jbeamLoader = require('jbeam/loader')

local function resolveVehId(vehId)
  if vehId then return vehId end
  local veh = be:getPlayerVehicle(0)
  return veh and veh:getID() or nil
end

local function vec3ToTable(v)
  if not v then return nil end
  return { x = v.x, y = v.y, z = v.z }
end

function M.onExtensionLoaded()
  if jbeamLoader.setEditorCacheEnabled then
    jbeamLoader.setEditorCacheEnabled(true)
    log('I', 'jbeamStudioBridge', 'Enabled jbeam/loader editor cache for JBeam Studio.')
  end
end

function M.onExtensionUnloaded()
  if jbeamLoader.setEditorCacheEnabled then
    jbeamLoader.setEditorCacheEnabled(false)
  end
end

function M.enableEditorCache(enabled)
  if jbeamLoader.setEditorCacheEnabled then
    jbeamLoader.setEditorCacheEnabled(enabled == true)
    return true
  end
  return false
end

-- Returns authoritative compiled summary + live prop base transforms for diffing / pull-back
function M.getCompiledBundle(vehId)
  local id = resolveVehId(vehId)
  if not id then return { ok = false, error = 'No active vehicle' } end

  local bundle = jbeamLoader.getCachedVehicleBundle and jbeamLoader.getCachedVehicleBundle(id) or nil
  if not bundle or not bundle.vdata then
    return { ok = false, error = 'No cached bundle for vehicle ' .. tostring(id) .. ' (reload vehicle after enabling cache)' }
  end

  local vdata = bundle.vdata
  local propsOut = {}
  for _, prop in pairs(vdata.props or {}) do
    if type(prop) == 'table' then
      local et = prop.editorTransform
      table.insert(propsOut, {
        pid = prop.pid,
        mesh = prop.originalMesh or prop.mesh,
        func = prop.func,
        partOrigin = prop.partOrigin,
        partPath = prop.partPath,
        lightRange = prop.lightRange,
        lightIntensityCd = prop.lightIntensityCd,
        lightIntensityLm = prop.lightIntensityLm,
        editorTransform = et and {
          pos = vec3ToTable(et.pos),
          rot = vec3ToTable(et.rot),
          rotationRadians = et.rotationRadians == true
        } or nil
      })
    end
  end

  local activeParts = {}
  for partName, _ in pairs(vdata.activePartsData or {}) do
    table.insert(activeParts, partName)
  end
  table.sort(activeParts)

  return {
    ok = true,
    vehicleId = id,
    model = vdata.model,
    mainPartName = bundle.mainPartName,
    counts = {
      nodes = vdata.maxIDs and vdata.maxIDs.nodes or 0,
      beams = vdata.maxIDs and vdata.maxIDs.beams or 0,
      triangles = vdata.maxIDs and vdata.maxIDs.triangles or 0,
      props = #propsOut,
      triggers = vdata.triggers and tableSize(vdata.triggers) or 0,
      mirrors = vdata.mirrors and tableSize(vdata.mirrors) or 0,
      activeParts = #activeParts
    },
    activeParts = activeParts,
    props = propsOut
  }
end

-- Exports live *.interaction.json catalog merged by BeamNG's jbeam/interaction.lua
function M.getInteractionCatalog(vehId)
  local id = resolveVehId(vehId)
  if not id then return { ok = false, error = 'No active vehicle' } end
  local bundle = jbeamLoader.getCachedVehicleBundle and jbeamLoader.getCachedVehicleBundle(id) or nil
  if not bundle or not bundle.vdata then
    return { ok = false, error = 'No cached bundle for vehicle ' .. tostring(id) }
  end
  local vdata = bundle.vdata
  return {
    ok = true,
    vehicleId = id,
    interactionGroups = vdata.interactionGroups or {},
    actionCategories = vdata.actionCategories or {},
    inputActions = vdata.inputActions or {}
  }
end

-- Exports compiled powertrain device topology from vdata
function M.getPowertrainSummary(vehId)
  local id = resolveVehId(vehId)
  if not id then return { ok = false, error = 'No active vehicle' } end
  local bundle = jbeamLoader.getCachedVehicleBundle and jbeamLoader.getCachedVehicleBundle(id) or nil
  if not bundle or not bundle.vdata then
    return { ok = false, error = 'No cached bundle for vehicle ' .. tostring(id) }
  end
  local devices = {}
  for _, d in pairs(bundle.vdata.powertrain or {}) do
    if type(d) == 'table' and d.name then
      table.insert(devices, {
        name = d.name,
        type = d.type,
        inputName = d.inputName,
        inputIndex = d.inputIndex,
        gearRatio = d.gearRatio,
        partOrigin = d.partOrigin,
        partPath = d.partPath
      })
    end
  end
  return {
    ok = true,
    vehicleId = id,
    devices = devices
  }
end

-- Convenience helper: writes JSON snapshot to userfolder/temp/jbeam_studio_snapshot.json
function M.dumpSnapshot(vehId, outPath)
  local target = outPath or '/temp/jbeam_studio_snapshot.json'
  local payload = {
    compiled = M.getCompiledBundle(vehId),
    interactions = M.getInteractionCatalog(vehId),
    powertrain = M.getPowertrainSummary(vehId)
  }
  jsonWriteFile(target, payload, true)
  log('I', 'jbeamStudioBridge', 'Wrote snapshot to ' .. target)
  return target
end

return M
