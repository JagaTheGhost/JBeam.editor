/**
 * JBeam Studio - Parts Library Filtering, Pagination & Custom Preset Utilities
 */

export const PART_CATEGORIES = [
  { id: 'all', label: 'All Categories' },
  { id: 'engine', label: 'Engine & Intake' },
  { id: 'drivetrain', label: 'Drivetrain' },
  { id: 'suspension', label: 'Suspension & Steering' },
  { id: 'wheels', label: 'Wheels & Tires' },
  { id: 'body', label: 'Body & Aero' },
  { id: 'frame', label: 'Frame & Chassis' },
  { id: 'interior', label: 'Interior' },
  { id: 'other', label: 'Other' }
];

export const CATEGORY_SUBTYPE_CARDS = [
  {
    category: 'engine',
    title: 'Engine & Intake',
    subtypes: [
      { id: 'v8', label: 'V8' },
      { id: 'v6', label: 'V6' },
      { id: 'i4', label: 'I4' },
      { id: 'i6', label: 'I6' },
      { id: 'flat', label: 'Flat / Boxer' },
      { id: 'petrol', label: 'Petrol' },
      { id: 'diesel', label: 'Diesel' },
      { id: 'electric', label: 'Electric' },
      { id: 'turbo', label: 'Turbo' },
      { id: 'supercharger', label: 'Supercharged' }
    ]
  },
  {
    category: 'suspension',
    title: 'Suspension & Steering',
    subtypes: [
      { id: 'independent', label: 'Independent' },
      { id: 'solid_axle', label: 'Solid Axle' },
      { id: 'coilover', label: 'Coilover' },
      { id: 'leaf_spring', label: 'Leaf Spring' },
      { id: 'rally', label: 'Rally' },
      { id: 'offroad', label: 'Offroad' },
      { id: 'drift', label: 'Drift' },
      { id: 'race', label: 'Race' }
    ]
  },
  {
    category: 'drivetrain',
    title: 'Drivetrain & Transmissions',
    subtypes: [
      { id: 'manual', label: 'Manual' },
      { id: 'automatic', label: 'Automatic' },
      { id: 'dct', label: 'DCT / Seq' },
      { id: 'awd', label: 'AWD / 4WD' },
      { id: 'rwd', label: 'RWD' },
      { id: 'fwd', label: 'FWD' },
      { id: 'lsd', label: 'LSD / Locked' }
    ]
  },
  {
    category: 'wheels',
    title: 'Wheels & Tires',
    subtypes: [
      { id: 'offroad', label: 'Offroad' },
      { id: 'rally', label: 'Rally' },
      { id: 'race', label: 'Race / Slick' },
      { id: 'drift', label: 'Drift' }
    ]
  },
  {
    category: 'body',
    title: 'Body & Aero',
    subtypes: [
      { id: 'bumper', label: 'Bumpers' },
      { id: 'hood', label: 'Hoods' },
      { id: 'fender', label: 'Fenders' },
      { id: 'door', label: 'Doors' },
      { id: 'spoiler', label: 'Spoilers / Wings' }
    ]
  },
  {
    category: 'frame',
    title: 'Frame & Chassis',
    subtypes: [
      { id: 'frame', label: 'Frame' },
      { id: 'subframe', label: 'Subframe' },
      { id: 'unibody', label: 'Unibody' },
      { id: 'rollcage', label: 'Rollcage' }
    ]
  },
  {
    category: 'interior',
    title: 'Interior',
    subtypes: [
      { id: 'seat', label: 'Seats' },
      { id: 'rollcage', label: 'Rollcage' }
    ]
  },
  {
    category: 'other',
    title: 'Other & Accessories',
    subtypes: []
  }
];

export const CUSTOM_FILTERS_STORAGE_KEY = 'jbeam_parts_library_custom_filters_v1';

export const DEFAULT_FILTER_STATE = {
  search: '',
  vehicleType: 'all',
  vehicleTypes: [],
  bodyStyle: 'all',
  bodyStyles: [],
  donorVehicleId: 'all',
  category: 'all',
  subType: 'all',
  onlyWithMesh: false,
  includeMetaSlots: false,
  hideProps: true,
  vehicleSortBy: 'name',
  sortBy: 'name'
};

/**
 * Filter donor vehicles by type, body style, prop visibility, and search query.
 */
export function filterDonorVehicles(vehicles, filters = {}) {
  if (!Array.isArray(vehicles)) return [];
  const search = String(filters.search || '')
    .trim()
    .toLowerCase();
  const typeList = Array.isArray(filters.vehicleTypes) ? filters.vehicleTypes.filter(Boolean) : [];
  const bodyList = Array.isArray(filters.bodyStyles) ? filters.bodyStyles.filter(Boolean) : [];
  const typeFilter =
    filters.vehicleType && filters.vehicleType !== 'all' ? filters.vehicleType : null;
  const bodyFilter = filters.bodyStyle && filters.bodyStyle !== 'all' ? filters.bodyStyle : null;
  const propExplicitlySelected = typeFilter === 'Prop' || typeList.includes('Prop');
  const hideProps = Boolean(filters.hideProps) && !propExplicitlySelected && !search;

  return vehicles.filter((v) => {
    if (hideProps && String(v.type || '').toLowerCase() === 'prop') return false;
    if (typeList.length > 0) {
      if (!typeList.includes(v.type)) return false;
    } else if (typeFilter && v.type !== typeFilter) {
      return false;
    }
    if (bodyList.length > 0) {
      if (!bodyList.includes(v.bodyStyle)) return false;
    } else if (bodyFilter && v.bodyStyle !== bodyFilter) {
      return false;
    }
    if (search) {
      const hay =
        `${v.name || ''} ${v.brand || ''} ${v.id || ''} ${v.bodyStyle || ''} ${v.type || ''}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });
}

/**
 * Sort donor vehicles by name, config count, or type.
 */
export function sortDonorVehicles(vehicles, sortBy = 'name') {
  const list = [...(vehicles || [])];
  list.sort((a, b) => {
    if (sortBy === 'configs') {
      const diff = (b.configCount || 0) - (a.configCount || 0);
      if (diff !== 0) return diff;
    } else if (sortBy === 'type') {
      const t = String(a.type || '').localeCompare(String(b.type || ''));
      if (t !== 0) return t;
    }
    return String(a.name || a.id).localeCompare(String(b.name || b.id));
  });
  return list;
}

/**
 * Filter donor parts by vehicle, optional config equipped list, category, mesh presence, and search.
 */
export function filterDonorParts(parts, vehiclesById, options = {}) {
  if (!Array.isArray(parts)) return [];
  const {
    selectedVehicleId = null,
    equippedPartKeys = null,
    vehicleConfigPartKeys = null,
    donorVehicleId = 'all',
    category = 'all',
    subType = 'all',
    vehicleType = 'all',
    vehicleTypes = [],
    bodyStyle = 'all',
    bodyStyles = [],
    onlyWithMesh = false,
    includeMetaSlots = false,
    search = ''
  } = options;

  const typeList = Array.isArray(vehicleTypes) ? vehicleTypes.filter(Boolean) : [];
  const bodyList = Array.isArray(bodyStyles) ? bodyStyles.filter(Boolean) : [];

  const q = String(search || '')
    .trim()
    .toLowerCase();
  const equippedSet = Array.isArray(equippedPartKeys) ? new Set(equippedPartKeys) : null;
  const vehConfigSet =
    vehicleConfigPartKeys instanceof Set
      ? vehicleConfigPartKeys
      : Array.isArray(vehicleConfigPartKeys)
        ? new Set(vehicleConfigPartKeys)
        : null;
  const commonSubfolder = selectedVehicleId
    ? `vehicles/common/${String(selectedVehicleId).toLowerCase()}/`
    : null;

  return parts.filter((p) => {
    const slotLow = String(p.slotType || '').toLowerCase();
    const isMeta =
      p.isMetaSlot ||
      slotLow === 'paint_design' ||
      slotLow.startsWith('skin_') ||
      slotLow.includes('licenseplate_design') ||
      slotLow.startsWith('soundscape') ||
      (slotLow === 'main' && (p.stats?.nodes || 0) === 0 && !p.hasFlexbody);
    if (!includeMetaSlots && isMeta) {
      return false;
    }
    if (selectedVehicleId && p.vehicleId !== selectedVehicleId) {
      const isCommonMatch =
        p.vehicleId === 'common' &&
        selectedVehicleId !== 'common' &&
        ((equippedSet && equippedSet.has(p.partKey)) ||
          (!equippedSet &&
            ((commonSubfolder &&
              String(p.jbeamEntry || '')
                .toLowerCase()
                .includes(commonSubfolder)) ||
              (vehConfigSet && vehConfigSet.has(p.partKey)))));
      if (!isCommonMatch) return false;
    }
    if (
      !selectedVehicleId &&
      donorVehicleId &&
      donorVehicleId !== 'all' &&
      p.vehicleId !== donorVehicleId
    ) {
      return false;
    }
    if (equippedSet && !equippedSet.has(p.partKey)) return false;
    if (category && category !== 'all' && p.category !== category) return false;
    if (subType && subType !== 'all') {
      const hasTag = Array.isArray(p.tags) && p.tags.includes(subType);
      const inName = `${p.partKey || ''} ${p.name || ''}`.toLowerCase().includes(subType);
      if (!hasTag && !inName) return false;
    }
    if (onlyWithMesh && !p.hasFlexbody) return false;

    if (
      !selectedVehicleId &&
      (typeList.length > 0 || bodyList.length > 0 || vehicleType !== 'all' || bodyStyle !== 'all')
    ) {
      const veh = vehiclesById?.get ? vehiclesById.get(p.vehicleId) : vehiclesById?.[p.vehicleId];
      if (!veh) return false;
      if (typeList.length > 0) {
        if (!typeList.includes(veh.type)) return false;
      } else if (vehicleType !== 'all' && veh.type !== vehicleType) {
        return false;
      }
      if (bodyList.length > 0) {
        if (!bodyList.includes(veh.bodyStyle)) return false;
      } else if (bodyStyle !== 'all' && veh.bodyStyle !== bodyStyle) {
        return false;
      }
    }

    if (q) {
      const hay =
        `${p.name || ''} ${p.partKey || ''} ${p.slotType || ''} ${p.vehicleId || ''} ${p.flexbodyMeshes?.join(' ') || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

const CATEGORY_ORDER_INDEX = new Map(PART_CATEGORIES.map((c, idx) => [c.id, idx]));

function getCategoryRank(category) {
  const rank = CATEGORY_ORDER_INDEX.get(category || 'other');
  return rank === undefined ? PART_CATEGORIES.length : rank;
}

/**
 * Sort parts by name, donor vehicle, or node count.
 * When groupByCategory is true, orders the full list by PART_CATEGORIES first
 * so pagination keeps each category contiguous across pages.
 */
export function sortDonorParts(
  parts,
  sortBy = 'name',
  vehiclesById = null,
  groupByCategory = false
) {
  const list = Array.isArray(parts) ? [...parts] : [];
  const compareBySort = (a, b) => {
    if (sortBy === 'nodes') {
      return (b.stats?.nodes || 0) - (a.stats?.nodes || 0);
    }
    if (sortBy === 'vehicle') {
      const va = vehiclesById?.get?.(a.vehicleId)?.name || a.vehicleId || '';
      const vb = vehiclesById?.get?.(b.vehicleId)?.name || b.vehicleId || '';
      return va.localeCompare(vb) || (a.name || '').localeCompare(b.name || '');
    }
    return (a.name || a.partKey || '').localeCompare(b.name || b.partKey || '');
  };

  if (groupByCategory) {
    list.sort((a, b) => {
      const catDiff = getCategoryRank(a.category) - getCategoryRank(b.category);
      return catDiff !== 0 ? catDiff : compareBySort(a, b);
    });
  } else {
    list.sort(compareBySort);
  }
  return list;
}

/**
 * Build compact numbered page sequence (e.g. [1, '...', 4, 5, 6, '...', 12]).
 */
export function getPageNumbers(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);
  if (start > 2) pages.push('...');
  for (let p = start; p <= end; p++) pages.push(p);
  if (end < totalPages - 1) pages.push('...');
  pages.push(totalPages);
  return pages;
}

/**
 * Paginate any array safely.
 */
export function paginateItems(items, page = 1, pageSize = 24) {
  const safeList = Array.isArray(items) ? items : [];
  const size = Math.max(1, Number(pageSize) || 24);
  const totalItems = safeList.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / size));
  const currentPage = Math.max(1, Math.min(totalPages, Number(page) || 1));
  const start = (currentPage - 1) * size;
  return {
    items: safeList.slice(start, start + size),
    currentPage,
    totalPages,
    totalItems
  };
}

/**
 * Load/save user-defined custom filter presets.
 */
export function loadCustomFilterPresets(storageOverride = null) {
  try {
    const store = storageOverride || (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return [];
    const raw = store.getItem(CUSTOM_FILTERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((f) => f && f.id && f.name && f.filters) : [];
  } catch {
    return [];
  }
}

export function saveCustomFilterPresets(presets, storageOverride = null) {
  try {
    const store = storageOverride || (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return false;
    store.setItem(CUSTOM_FILTERS_STORAGE_KEY, JSON.stringify(presets || []));
    return true;
  } catch {
    return false;
  }
}
