/**
 * Pure helper utilities for AeroRoute frontend calculations, formatting,
 * validation, and coordinate projection. Decoupled from DOM for unit testing.
 */

/**
 * Filter airports by code or name (case-insensitive).
 * @param {Array<{code: string, name: string, latitude: number, longitude: number}>} airports
 * @param {string} query
 */
export function filterAirports(airports, query) {
  if (!Array.isArray(airports)) return [];
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return airports.slice();
  return airports.filter((airport) => {
    const code = String(airport.code ?? '').toLowerCase();
    const name = String(airport.name ?? '').toLowerCase();
    return code.includes(q) || name.includes(q);
  });
}

/**
 * Format distance in km consistently. Represents null/unreachable values clearly.
 * @param {number|null|undefined} valueKm
 * @param {number} decimals
 * @param {string} unreachableLabel
 */
export function formatDistance(valueKm, decimals = 1, unreachableLabel = 'INF') {
  if (valueKm === null || valueKm === undefined || Number.isNaN(Number(valueKm))) {
    return unreachableLabel;
  }
  const num = Number(valueKm);
  if (!Number.isFinite(num) || num >= 1e11) {
    return unreachableLabel;
  }
  return num.toFixed(decimals);
}

/**
 * Format latitude or longitude with hemisphere suffix.
 * @param {number} value
 * @param {'lat'|'lon'} axis
 */
export function formatCoordinate(value, axis) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '—';
  }
  const num = Number(value);
  const abs = Math.abs(num).toFixed(4);
  if (axis === 'lat') {
    return `${abs}° ${num >= 0 ? 'N' : 'S'}`;
  }
  return `${abs}° ${num >= 0 ? 'E' : 'W'}`;
}

/**
 * Validate source and destination airport selections.
 * @param {string} fromCode
 * @param {string} toCode
 */
export function validateRoutePair(fromCode, toCode) {
  const from = String(fromCode ?? '').trim();
  const to = String(toCode ?? '').trim();
  if (!from && !to) {
    return { valid: false, error: 'Select both a source and destination airport.' };
  }
  if (!from) {
    return { valid: false, error: 'Select a source airport.' };
  }
  if (!to) {
    return { valid: false, error: 'Select a destination airport.' };
  }
  return { valid: true };
}

/**
 * Format ordered route path into code chain, city name chain, and explicit stopover summary.
 * @param {Array<{code: string, name: string}>} path
 * @param {boolean} sameAirport
 */
export function formatRouteChainSummary(path, sameAirport = false) {
  if (!Array.isArray(path) || path.length === 0) {
    return {
      codeChain: '',
      nameChain: '',
      intermediateStops: [],
      viaLabel: '',
    };
  }

  const codeChain = path.map((p) => p.code).join(' -> ');
  const nameChain = path.map((p) => p.name).join(' -> ');
  const intermediateStops = path.length > 2 ? path.slice(1, -1) : [];

  let viaLabel = '';
  if (sameAirport || path.length === 1) {
    viaLabel = `Same airport selected (${path[0].code} — ${path[0].name})`;
  } else if (intermediateStops.length === 0) {
    viaLabel = 'Direct flight — no intermediate stop';
  } else {
    const stopList = intermediateStops.map((s) => `${s.code} (${s.name})`).join(', ');
    viaLabel = `Intermediate stop${intermediateStops.length > 1 ? 's' : ''}: ${stopList}`;
  }

  return {
    codeChain,
    nameChain,
    intermediateStops,
    viaLabel,
  };
}

/**
 * Collapse directed pairs (A->B and B->A) into unique undirected corridors for clean graph rendering,
 * keeping track of whether both directions exist.
 * @param {Array<{from: string, to: string, distanceKm: number}>} edges
 */
export function computeUndirectedEdges(edges) {
  if (!Array.isArray(edges)) return [];
  const map = new Map();
  for (const edge of edges) {
    if (!edge || !edge.from || !edge.to || edge.from === edge.to) continue;
    const key = edge.from < edge.to ? `${edge.from}__${edge.to}` : `${edge.to}__${edge.from}`;
    if (!map.has(key)) {
      map.set(key, {
        from: edge.from,
        to: edge.to,
        distanceKm: edge.distanceKm,
        bidirectional: false,
      });
    } else {
      map.get(key).bidirectional = true;
    }
  }
  return Array.from(map.values());
}

/**
 * Project real (latitude, longitude) airport coordinates onto an SVG canvas
 * preserving geographic proportions via cos(meanLatitude).
 * Falls back to a clean circular layout if all coordinates are missing or identical.
 *
 * @param {Array<{code: string, name: string, latitude: number, longitude: number}>} nodes
 * @param {number} width
 * @param {number} height
 * @param {number} padding
 */
export function projectNetworkNodes(nodes, width = 760, height = 460, padding = 68) {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return { positions: {}, bounds: null, usedFallback: false };
  }

  const validCoords = nodes.every(
    (n) => typeof n.latitude === 'number' && typeof n.longitude === 'number' &&
           Number.isFinite(n.latitude) && Number.isFinite(n.longitude)
  );

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;

  if (validCoords) {
    for (const n of nodes) {
      if (n.latitude < minLat) minLat = n.latitude;
      if (n.latitude > maxLat) maxLat = n.latitude;
      if (n.longitude < minLon) minLon = n.longitude;
      if (n.longitude > maxLon) maxLon = n.longitude;
    }
  }

  const latSpan = maxLat - minLat;
  const lonSpan = maxLon - minLon;
  const usableW = Math.max(100, width - padding * 2);
  const usableH = Math.max(100, height - padding * 2);

  // Fallback circular layout if coordinates are absent or degenerate
  if (!validCoords || (latSpan < 1e-6 && lonSpan < 1e-6)) {
    const cx = width / 2;
    const cy = height / 2;
    const r = Math.min(usableW, usableH) * 0.42;
    const positions = {};
    nodes.forEach((n, idx) => {
      const angle = (2 * Math.PI * idx) / nodes.length - Math.PI / 2;
      positions[n.code] = {
        ...n,
        x: cx + r * Math.cos(angle),
        y: cy + r * Math.sin(angle),
      };
    });
    return { positions, bounds: null, usedFallback: true };
  }

  const meanLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
  const cosLat = Math.max(0.2, Math.cos(meanLatRad));

  const effectiveLonSpan = Math.max(lonSpan * cosLat, 0.01);
  const effectiveLatSpan = Math.max(latSpan, 0.01);

  const scale = Math.min(usableW / effectiveLonSpan, usableH / effectiveLatSpan);
  const drawnW = effectiveLonSpan * scale;
  const drawnH = effectiveLatSpan * scale;
  const offsetX = padding + (usableW - drawnW) / 2;
  const offsetY = padding + (usableH - drawnH) / 2;

  const positions = {};
  for (const n of nodes) {
    const x = offsetX + (n.longitude - minLon) * cosLat * scale;
    const y = offsetY + (maxLat - n.latitude) * scale;
    positions[n.code] = {
      ...n,
      x,
      y,
    };
  }

  return {
    positions,
    bounds: {
      minLat,
      maxLat,
      minLon,
      maxLon,
      offsetX,
      offsetY,
      drawnW,
      drawnH,
      cosLat,
      scale,
    },
    usedFallback: false,
  };
}
