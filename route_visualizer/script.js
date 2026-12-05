import {
  computeUndirectedEdges,
  filterAirports,
  formatCoordinate,
  formatDistance,
  formatRouteChainSummary,
  projectNetworkNodes,
  validateRoutePair,
} from './utils.js';

const VIEW_TITLES = {
  dashboard: 'Dashboard',
  'shortest-route': 'Shortest Route Finder',
  'distance-calculator': 'Distance Calculator',
  'airport-explorer': 'Airport Explorer',
  'network-graph': 'Network Map',
  'distance-matrix': 'Distance Matrix',
};

const state = {
  activeView: 'dashboard',
  airports: [],
  stats: null,
  graph: { nodes: [], edges: [] },
  matrixData: null,
  activeRoute: null,
  selectedStationCode: null,
  showEdgeLabels: false,
  searchQuery: '',
};

const el = {
  sidebar: document.getElementById('app-sidebar'),
  sidebarBackdrop: document.getElementById('sidebar-backdrop'),
  mobileMenuBtn: document.getElementById('mobile-menu-btn'),
  topbarTitle: document.getElementById('topbar-view-title'),
  topbarRefreshBtn: document.getElementById('topbar-refresh-btn'),
  backendErrorBanner: document.getElementById('backend-error-banner'),
  backendErrorTitle: document.getElementById('backend-error-title'),
  backendErrorMessage: document.getElementById('backend-error-message'),
  retryConnectionBtn: document.getElementById('retry-connection-btn'),
  globalLoading: document.getElementById('global-loading'),
  mainContent: document.getElementById('main-content'),

  statTotalAirports: document.getElementById('stat-total-airports'),
  statTotalRoutes: document.getElementById('stat-total-routes'),
  statCorridorsSub: document.getElementById('stat-corridors-sub'),
  statAlgorithm: document.getElementById('stat-algorithm'),
  statFormula: document.getElementById('stat-formula'),
  dashboardAirportsTbody: document.getElementById('dashboard-airports-tbody'),

  shortestRouteForm: document.getElementById('shortest-route-form'),
  routeFrom: document.getElementById('route-from'),
  routeTo: document.getElementById('route-to'),
  routeSwapBtn: document.getElementById('route-swap-btn'),
  clearRouteBtn: document.getElementById('clear-route-btn'),
  routeFormError: document.getElementById('route-form-error'),
  routeEmptyState: document.getElementById('route-empty-state'),
  routeLoadingState: document.getElementById('route-loading-state'),
  routeUnavailableState: document.getElementById('route-unavailable-state'),
  routeUnavailableMsg: document.getElementById('route-unavailable-msg'),
  routeSuccessState: document.getElementById('route-success-state'),
  routeTotalDistance: document.getElementById('route-total-distance'),
  routeLegsCount: document.getElementById('route-legs-count'),
  routeStopsCount: document.getElementById('route-stops-count'),
  routeCodeChain: document.getElementById('route-code-chain'),
  routeNameChain: document.getElementById('route-name-chain'),
  routeViaCallout: document.getElementById('route-via-callout'),
  routeSameNotice: document.getElementById('route-same-notice'),
  routeItineraryList: document.getElementById('route-itinerary-list'),
  routeMapCaption: document.getElementById('route-map-caption'),
  routeSvgContainer: document.getElementById('route-svg-container'),

  distanceForm: document.getElementById('distance-form'),
  distFrom: document.getElementById('dist-from'),
  distTo: document.getElementById('dist-to'),
  distSwapBtn: document.getElementById('dist-swap-btn'),
  clearDistBtn: document.getElementById('clear-dist-btn'),
  distFormError: document.getElementById('dist-form-error'),
  distEmptyState: document.getElementById('dist-empty-state'),
  distLoadingState: document.getElementById('dist-loading-state'),
  distSuccessState: document.getElementById('dist-success-state'),
  distValueDisplay: document.getElementById('dist-value-display'),
  distPairSummary: document.getElementById('dist-pair-summary'),
  distFromCode: document.getElementById('dist-from-code'),
  distFromName: document.getElementById('dist-from-name'),
  distFromCoords: document.getElementById('dist-from-coords'),
  distToCode: document.getElementById('dist-to-code'),
  distToName: document.getElementById('dist-to-name'),
  distToCoords: document.getElementById('dist-to-coords'),

  airportSearchInput: document.getElementById('airport-search-input'),
  clearSearchBtn: document.getElementById('clear-search-btn'),
  explorerCountLabel: document.getElementById('explorer-count-label'),
  explorerTableWrap: document.getElementById('explorer-table-wrap'),
  explorerTbody: document.getElementById('explorer-tbody'),
  explorerEmptyState: document.getElementById('explorer-empty-state'),
  explorerEmptyMsg: document.getElementById('explorer-empty-msg'),
  explorerResetSearchBtn: document.getElementById('explorer-reset-search-btn'),

  toggleEdgeLabels: document.getElementById('toggle-edge-labels'),
  networkClearHighlightBtn: document.getElementById('network-clear-highlight-btn'),
  netFrom: document.getElementById('net-from'),
  netTo: document.getElementById('net-to'),
  netHighlightBtn: document.getElementById('net-highlight-btn'),
  netHighlightStatus: document.getElementById('net-highlight-status'),
  fullNetworkSvgContainer: document.getElementById('full-network-svg-container'),
  inspectorEmpty: document.getElementById('inspector-empty'),
  inspectorDetails: document.getElementById('inspector-details'),
  inspectorCode: document.getElementById('inspector-code'),
  inspectorName: document.getElementById('inspector-name'),
  inspectorCoords: document.getElementById('inspector-coords'),
  inspectorRouteFromBtn: document.getElementById('inspector-route-from-btn'),
  inspectorEdgesList: document.getElementById('inspector-edges-list'),

  matrixThead: document.getElementById('matrix-thead'),
  matrixTbody: document.getElementById('matrix-tbody'),
  matrixHoverReadout: document.getElementById('matrix-hover-readout'),
};

async function fetchJson(url) {
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const message = data && data.error ? data.error : `Request failed with status ${response.status}`;
    throw new Error(message);
  }
  return data;
}

function showBackendError(title, message) {
  el.backendErrorTitle.textContent = title;
  el.backendErrorMessage.textContent = message;
  el.backendErrorBanner.hidden = false;
}

function hideBackendError() {
  el.backendErrorBanner.hidden = true;
}

function setMobileDrawerOpen(open) {
  el.sidebar.classList.toggle('is-open', open);
  el.sidebarBackdrop.hidden = !open;
  el.mobileMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function switchView(viewId) {
  if (!VIEW_TITLES[viewId]) return;
  state.activeView = viewId;
  el.topbarTitle.textContent = VIEW_TITLES[viewId];

  document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
    const active = btn.dataset.view === viewId;
    btn.classList.toggle('is-active', active);
    if (active) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });

  document.querySelectorAll('.view-section').forEach((section) => {
    section.hidden = section.id !== `view-${viewId}`;
  });

  setMobileDrawerOpen(false);

  if (viewId === 'shortest-route') {
    renderNetworkGraph(el.routeSvgContainer, { interactive: false, showEdgeLabels: false });
  } else if (viewId === 'network-graph') {
    renderNetworkGraph(el.fullNetworkSvgContainer, {
      interactive: true,
      showEdgeLabels: state.showEdgeLabels,
    });
  }
}

function populateAirportSelects() {
  const selectElements = [el.routeFrom, el.routeTo, el.distFrom, el.distTo, el.netFrom, el.netTo];
  const placeholders = [
    'Select source airport',
    'Select destination airport',
    'Select source airport',
    'Select destination airport',
    'Origin',
    'Destination',
  ];

  selectElements.forEach((selectEl, idx) => {
    const previous = selectEl.value;
    selectEl.innerHTML = '';
    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = placeholders[idx];
    selectEl.appendChild(defaultOpt);

    for (const airport of state.airports) {
      const opt = document.createElement('option');
      opt.value = airport.code;
      opt.textContent = `${airport.code} — ${airport.name}`;
      selectEl.appendChild(opt);
    }

    if (previous && state.airports.some((a) => a.code === previous)) {
      selectEl.value = previous;
    }
  });
}

function renderDashboard() {
  if (state.stats) {
    el.statTotalAirports.textContent = String(state.stats.totalAirports);
    el.statTotalRoutes.textContent = String(state.stats.totalDirectRoutes);
    el.statCorridorsSub.textContent = `${state.stats.bidirectionalCorridors} bidirectional corridors`;
    el.statAlgorithm.textContent = state.stats.algorithm || 'Floyd-Warshall';
    el.statFormula.textContent = state.stats.distanceFormula || 'Haversine';
  }

  el.dashboardAirportsTbody.innerHTML = '';
  for (const airport of state.airports) {
    const tr = document.createElement('tr');

    const codeTd = document.createElement('td');
    codeTd.className = 'code-cell';
    codeTd.textContent = airport.code;

    const nameTd = document.createElement('td');
    nameTd.textContent = airport.name;

    const latTd = document.createElement('td');
    latTd.className = 'num-col tabular-nums';
    latTd.textContent = formatCoordinate(airport.latitude, 'lat');

    const lonTd = document.createElement('td');
    lonTd.className = 'num-col tabular-nums';
    lonTd.textContent = formatCoordinate(airport.longitude, 'lon');

    tr.append(codeTd, nameTd, latTd, lonTd);
    el.dashboardAirportsTbody.appendChild(tr);
  }
}

function renderAirportExplorer() {
  const filtered = filterAirports(state.airports, state.searchQuery);
  const total = state.airports.length;

  el.clearSearchBtn.hidden = state.searchQuery.trim() === '';
  el.explorerCountLabel.textContent = `Showing ${filtered.length} of ${total} airports`;

  if (filtered.length === 0) {
    el.explorerTableWrap.hidden = true;
    el.explorerEmptyState.hidden = false;
    el.explorerEmptyMsg.textContent = state.searchQuery.trim()
      ? `No airports matched "${state.searchQuery.trim()}". Try searching by code (e.g. DAC) or city name.`
      : 'No airports are currently loaded.';
    return;
  }

  el.explorerTableWrap.hidden = false;
  el.explorerEmptyState.hidden = true;
  el.explorerTbody.innerHTML = '';

  for (const airport of filtered) {
    const tr = document.createElement('tr');

    const codeTd = document.createElement('td');
    codeTd.className = 'code-cell';
    codeTd.textContent = airport.code;

    const nameTd = document.createElement('td');
    nameTd.textContent = airport.name;

    const latTd = document.createElement('td');
    latTd.className = 'num-col tabular-nums';
    latTd.textContent = formatCoordinate(airport.latitude, 'lat');

    const lonTd = document.createElement('td');
    lonTd.className = 'num-col tabular-nums';
    lonTd.textContent = formatCoordinate(airport.longitude, 'lon');

    const actionsTd = document.createElement('td');
    actionsTd.className = 'actions-col';

    const routeBtn = document.createElement('button');
    routeBtn.type = 'button';
    routeBtn.className = 'btn btn-text btn-sm';
    routeBtn.textContent = 'Route From Here';
    routeBtn.setAttribute('aria-label', `Plan route from ${airport.name} (${airport.code})`);
    routeBtn.addEventListener('click', () => {
      el.routeFrom.value = airport.code;
      switchView('shortest-route');
    });

    actionsTd.appendChild(routeBtn);
    tr.append(codeTd, nameTd, latTd, lonTd, actionsTd);
    el.explorerTbody.appendChild(tr);
  }
}

function renderDistanceMatrix() {
  if (!state.matrixData) return;
  const { labels, matrix } = state.matrixData;

  el.matrixThead.innerHTML = '';
  el.matrixTbody.innerHTML = '';

  const headRow = document.createElement('tr');
  const cornerTh = document.createElement('th');
  cornerTh.scope = 'col';
  cornerTh.className = 'matrix-corner';
  cornerTh.textContent = 'From \\ To';
  headRow.appendChild(cornerTh);

  for (const code of labels) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = code;
    headRow.appendChild(th);
  }
  el.matrixThead.appendChild(headRow);

  matrix.forEach((rowValues, rowIdx) => {
    const tr = document.createElement('tr');
    const rowHeader = document.createElement('td');
    rowHeader.className = 'matrix-row-header';
    rowHeader.textContent = labels[rowIdx];
    tr.appendChild(rowHeader);

    rowValues.forEach((val, colIdx) => {
      const td = document.createElement('td');
      const formatted = formatDistance(val, 1, 'INF');
      td.textContent = formatted;

      if (rowIdx === colIdx) {
        td.classList.add('is-diagonal');
      } else if (formatted === 'INF') {
        td.classList.add('is-unreachable');
        td.title = `No route from ${labels[rowIdx]} to ${labels[colIdx]}`;
      }

      td.addEventListener('mouseenter', () => {
        td.classList.add('is-highlighted');
        el.matrixHoverReadout.textContent =
          formatted === 'INF'
            ? `${labels[rowIdx]} → ${labels[colIdx]}: Unreachable (INF)`
            : `${labels[rowIdx]} → ${labels[colIdx]}: ${formatted} km`;
      });
      td.addEventListener('mouseleave', () => {
        td.classList.remove('is-highlighted');
      });

      tr.appendChild(td);
    });

    el.matrixTbody.appendChild(tr);
  });
}

function createSvgElement(tag, attrs = {}) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function renderNetworkGraph(container, options = { interactive: true, showEdgeLabels: false }) {
  if (!container) return;
  container.innerHTML = '';

  const nodes = state.graph.nodes || [];
  const edges = state.graph.edges || [];

  if (nodes.length === 0) {
    const emptyDiv = document.createElement('div');
    emptyDiv.className = 'empty-state';
    emptyDiv.textContent = 'No airport graph data available.';
    container.appendChild(emptyDiv);
    return;
  }

  const width = 760;
  const height = 460;
  const padding = 68;
  const { positions, bounds, usedFallback } = projectNetworkNodes(nodes, width, height, padding);
  const undirectedEdges = computeUndirectedEdges(edges);

  const svg = createSvgElement('svg', {
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': 'Airport flight network topology',
  });

  // Subtle background and arrow marker definition
  const defs = createSvgElement('defs');
  const marker = createSvgElement('marker', {
    id: `route-arrow-${container.id}`,
    viewBox: '0 0 10 10',
    refX: '8',
    refY: '5',
    markerWidth: '6',
    markerHeight: '6',
    orient: 'auto-start-reverse',
  });
  marker.appendChild(createSvgElement('path', { d: 'M 0 1 L 10 5 L 0 9 z', fill: '#1D4ED8' }));
  defs.appendChild(marker);
  svg.appendChild(defs);

  svg.appendChild(createSvgElement('rect', { x: 0, y: 0, width, height, fill: '#F8FAFC' }));

  // Coordinate graticule lines computed from real dataset bounds
  if (bounds && !usedFallback) {
    const gridGroup = createSvgElement('g', { class: 'graticule' });
    const steps = 3;
    for (let i = 0; i <= steps; i++) {
      const ratio = i / steps;
      const gx = bounds.offsetX + bounds.drawnW * ratio;
      const lonVal = bounds.minLon + (bounds.maxLon - bounds.minLon) * ratio;
      gridGroup.appendChild(
        createSvgElement('line', {
          x1: gx,
          y1: 24,
          x2: gx,
          y2: height - 24,
          stroke: '#E2E8F0',
          'stroke-width': '1',
          'stroke-dasharray': '3 3',
        })
      );
      const lonLabel = createSvgElement('text', {
        x: gx,
        y: height - 8,
        'text-anchor': 'middle',
        fill: '#94A3B8',
        'font-size': '10',
        'font-family': 'JetBrains Mono, monospace',
      });
      lonLabel.textContent = `${lonVal.toFixed(1)}°E`;
      gridGroup.appendChild(lonLabel);

      const gy = bounds.offsetY + bounds.drawnH * ratio;
      const latVal = bounds.maxLat - (bounds.maxLat - bounds.minLat) * ratio;
      gridGroup.appendChild(
        createSvgElement('line', {
          x1: 42,
          y1: gy,
          x2: width - 20,
          y2: gy,
          stroke: '#E2E8F0',
          'stroke-width': '1',
          'stroke-dasharray': '3 3',
        })
      );
      const latLabel = createSvgElement('text', {
        x: 6,
        y: gy + 3,
        fill: '#94A3B8',
        'font-size': '10',
        'font-family': 'JetBrains Mono, monospace',
      });
      latLabel.textContent = `${latVal.toFixed(1)}°N`;
      gridGroup.appendChild(latLabel);
    }
    svg.appendChild(gridGroup);
  }

  // Determine highlighted route edges and node roles
  const activeRoute = state.activeRoute;
  const activeSegmentKeys = new Set();
  const routeRoles = new Map();

  if (activeRoute && activeRoute.available && Array.isArray(activeRoute.path) && activeRoute.path.length > 0) {
    const pathLen = activeRoute.path.length;
    activeRoute.path.forEach((ap, idx) => {
      if (idx === 0) {
        routeRoles.set(ap.code, pathLen === 1 ? 'origin' : 'origin');
      } else if (idx === pathLen - 1) {
        routeRoles.set(ap.code, 'destination');
      } else {
        routeRoles.set(ap.code, 'stop');
      }
    });
    for (let i = 0; i < pathLen - 1; i++) {
      const a = activeRoute.path[i].code;
      const b = activeRoute.path[i + 1].code;
      activeSegmentKeys.add(`${a}__${b}`);
      activeSegmentKeys.add(`${b}__${a}`);
    }
  }

  // Base graph edges
  const baseEdgesGroup = createSvgElement('g');
  for (const edge of undirectedEdges) {
    const p1 = positions[edge.from];
    const p2 = positions[edge.to];
    if (!p1 || !p2) continue;

    const isHighlighted = activeSegmentKeys.has(`${edge.from}__${edge.to}`);
    baseEdgesGroup.appendChild(
      createSvgElement('line', {
        x1: p1.x,
        y1: p1.y,
        x2: p2.x,
        y2: p2.y,
        stroke: isHighlighted ? 'rgba(29, 78, 216, 0.25)' : '#CBD5E1',
        'stroke-width': isHighlighted ? '2' : '1.1',
      })
    );

    if (options.showEdgeLabels) {
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2;
      const label = createSvgElement('text', {
        x: mx,
        y: my - 4,
        'text-anchor': 'middle',
        fill: '#64748B',
        'font-size': '10',
        'font-family': 'JetBrains Mono, monospace',
      });
      label.textContent = `${formatDistance(edge.distanceKm, 0)}km`;
      baseEdgesGroup.appendChild(label);
    }
  }
  svg.appendChild(baseEdgesGroup);

  // Highlighted directional shortest route segments
  if (activeRoute && activeRoute.available && activeRoute.path.length > 1) {
    const routeGroup = createSvgElement('g');
    for (let i = 0; i < activeRoute.path.length - 1; i++) {
      const fromNode = positions[activeRoute.path[i].code];
      const toNode = positions[activeRoute.path[i + 1].code];
      if (!fromNode || !toNode) continue;

      const dx = toNode.x - fromNode.x;
      const dy = toNode.y - fromNode.y;
      const len = Math.hypot(dx, dy) || 1;
      const padStart = 12;
      const padEnd = 14;
      const x1 = fromNode.x + (dx / len) * padStart;
      const y1 = fromNode.y + (dy / len) * padStart;
      const x2 = toNode.x - (dx / len) * padEnd;
      const y2 = toNode.y - (dy / len) * padEnd;

      routeGroup.appendChild(
        createSvgElement('line', {
          x1,
          y1,
          x2,
          y2,
          stroke: '#1D4ED8',
          'stroke-width': '3',
          'stroke-linecap': 'round',
          'marker-end': `url(#route-arrow-${container.id})`,
        })
      );

      const segDist = activeRoute.segments && activeRoute.segments[i]
        ? `${formatDistance(activeRoute.segments[i].distanceKm, 1)} km`
        : '';
      if (segDist) {
        // Offset badge perpendicular to the route vector, choosing the side farthest from nearby nodes
        const nx = -dy / len;
        const ny = dx / len;
        const midX = (fromNode.x + toNode.x) / 2;
        const midY = (fromNode.y + toNode.y) / 2;
        const posSideX = midX + nx * 28;
        const posSideY = midY + ny * 28;
        const negSideX = midX - nx * 28;
        const negSideY = midY - ny * 28;
        const allPositions = Object.values(positions);
        const minDistPos = Math.min(...allPositions.map((p) => Math.hypot(p.x - posSideX, p.y - posSideY)));
        const minDistNeg = Math.min(...allPositions.map((p) => Math.hypot(p.x - negSideX, p.y - negSideY)));
        const usePos = minDistPos >= minDistNeg;
        const mx = usePos ? posSideX : negSideX;
        const my = usePos ? posSideY : negSideY;
        const badgeBg = createSvgElement('rect', {
          x: mx - 34,
          y: my - 10,
          width: 68,
          height: 20,
          rx: 4,
          fill: '#0B1F3A',
        });
        const badgeText = createSvgElement('text', {
          x: mx,
          y: my + 3,
          'text-anchor': 'middle',
          fill: '#FFFFFF',
          'font-size': '10',
          'font-weight': '600',
          'font-family': 'JetBrains Mono, monospace',
        });
        badgeText.textContent = segDist;
        routeGroup.appendChild(badgeBg);
        routeGroup.appendChild(badgeText);
      }
    }
    svg.appendChild(routeGroup);
  }

  // Compute centroid X so western nodes place labels left and eastern nodes place labels right
  const nodeValues = Object.values(positions);
  const meanX = nodeValues.reduce((acc, p) => acc + p.x, 0) / Math.max(1, nodeValues.length);

  // Airport nodes
  const nodesGroup = createSvgElement('g');
  for (const node of nodes) {
    const pos = positions[node.code];
    if (!pos) continue;

    const role = routeRoles.get(node.code);
    const isSelected = options.interactive && state.selectedStationCode === node.code;

    let fill = '#FFFFFF';
    let stroke = '#0B1F3A';
    let radius = 8;

    if (role === 'origin') {
      fill = '#1D4ED8';
      stroke = '#1E3A8A';
      radius = 10;
    } else if (role === 'destination') {
      fill = '#0F766E';
      stroke = '#115E59';
      radius = 10;
    } else if (role === 'stop') {
      fill = '#D97706';
      stroke = '#92400E';
      radius = 9;
    }

    const g = createSvgElement('g', {
      class: options.interactive ? 'network-node-group' : '',
      tabindex: options.interactive ? '0' : '-1',
      role: options.interactive ? 'button' : 'presentation',
      'aria-label': `${node.code} ${node.name}`,
    });

    if (isSelected) {
      g.appendChild(
        createSvgElement('circle', {
          cx: pos.x,
          cy: pos.y,
          r: radius + 5,
          fill: 'none',
          stroke: '#1D4ED8',
          'stroke-width': '2',
        })
      );
    }

    g.appendChild(
      createSvgElement('circle', {
        cx: pos.x,
        cy: pos.y,
        r: radius,
        fill,
        stroke,
        'stroke-width': '2.2',
      })
    );

    const placeLeft = pos.x < meanX - 4;
    const labelX = placeLeft ? pos.x - 14 : pos.x + 14;
    const anchor = placeLeft ? 'end' : 'start';

    const codeText = createSvgElement('text', {
      x: labelX,
      y: pos.y - 2,
      'text-anchor': anchor,
      fill: role === 'stop' ? '#B45309' : '#0F172A',
      'font-size': '12',
      'font-weight': '700',
      'font-family': 'JetBrains Mono, monospace',
      style: 'paint-order: stroke; stroke: #F8FAFC; stroke-width: 4px; stroke-linejoin: round;',
    });
    const stopIndex = role === 'stop' && activeRoute && Array.isArray(activeRoute.path)
      ? activeRoute.path.findIndex((p) => p.code === node.code)
      : -1;
    codeText.textContent = stopIndex > 0 ? `STOP ${stopIndex} · ${node.code}` : node.code;
    g.appendChild(codeText);

    const nameText = createSvgElement('text', {
      x: labelX,
      y: pos.y + 11,
      'text-anchor': anchor,
      fill: '#475569',
      'font-size': '11',
      'font-family': 'DM Sans, sans-serif',
      style: 'paint-order: stroke; stroke: #F8FAFC; stroke-width: 4px; stroke-linejoin: round;',
    });
    nameText.textContent = node.name;
    g.appendChild(nameText);

    if (options.interactive) {
      const handleSelect = () => {
        state.selectedStationCode = node.code;
        renderStationInspector(node.code);
        renderNetworkGraph(el.fullNetworkSvgContainer, {
          interactive: true,
          showEdgeLabels: state.showEdgeLabels,
        });
      };
      g.addEventListener('click', handleSelect);
      g.addEventListener('keydown', (evt) => {
        if (evt.key === 'Enter' || evt.key === ' ') {
          evt.preventDefault();
          handleSelect();
        }
      });
    }

    nodesGroup.appendChild(g);
  }
  svg.appendChild(nodesGroup);
  container.appendChild(svg);
}

function renderStationInspector(code) {
  const airport = state.airports.find((a) => a.code === code);
  if (!airport) {
    el.inspectorEmpty.hidden = false;
    el.inspectorDetails.hidden = true;
    return;
  }

  el.inspectorEmpty.hidden = true;
  el.inspectorDetails.hidden = false;
  el.inspectorCode.textContent = airport.code;
  el.inspectorName.textContent = airport.name;
  el.inspectorCoords.textContent = `${formatCoordinate(airport.latitude, 'lat')} · ${formatCoordinate(airport.longitude, 'lon')}`;

  const outbound = (state.graph.edges || [])
    .filter((e) => e.from === code)
    .sort((a, b) => a.distanceKm - b.distanceKm);

  el.inspectorEdgesList.innerHTML = '';
  for (const edge of outbound) {
    const target = state.airports.find((a) => a.code === edge.to);
    const li = document.createElement('li');
    li.className = 'inspector-edge-row';

    const left = document.createElement('span');
    left.textContent = target ? `${edge.to} (${target.name})` : edge.to;

    const right = document.createElement('span');
    right.className = 'tabular-nums';
    right.textContent = `${formatDistance(edge.distanceKm, 1)} km`;

    li.append(left, right);
    el.inspectorEdgesList.appendChild(li);
  }
}

function renderShortestRouteResult(data) {
  el.routeEmptyState.hidden = true;
  el.routeLoadingState.hidden = true;
  el.routeUnavailableState.hidden = true;
  el.routeSuccessState.hidden = true;

  if (!data) {
    el.routeEmptyState.hidden = false;
    el.routeMapCaption.textContent = 'Real airport coordinates and graph connections';
    return;
  }

  if (!data.available) {
    el.routeUnavailableState.hidden = false;
    el.routeUnavailableMsg.textContent = data.message || `No route available between ${data.from.code} and ${data.to.code}.`;
    el.routeMapCaption.textContent = `No path found between ${data.from.code} and ${data.to.code}`;
    return;
  }

  el.routeSuccessState.hidden = false;
  el.routeTotalDistance.textContent = `${formatDistance(data.totalDistanceKm, 2)} km`;
  el.routeLegsCount.textContent = String(data.segments.length);
  el.routeStopsCount.textContent = String(data.stops);
  el.routeSameNotice.hidden = !data.sameAirport;

  const summary = formatRouteChainSummary(data.path, data.sameAirport);
  el.routeCodeChain.textContent = summary.codeChain;
  el.routeNameChain.textContent = summary.nameChain;
  el.routeViaCallout.textContent = summary.viaLabel;
  el.routeViaCallout.classList.toggle('has-stops', summary.intermediateStops.length > 0);

  el.routeItineraryList.innerHTML = '';
  const pathLen = data.path.length;

  data.path.forEach((airport, idx) => {
    const li = document.createElement('li');
    li.className = 'itinerary-step';

    const marker = document.createElement('span');
    marker.className = 'step-marker';
    let roleLabel = 'Intermediate Stop';

    if (idx === 0) {
      marker.classList.add('is-origin');
      marker.textContent = 'A';
      roleLabel = data.sameAirport ? 'Origin & Destination' : 'Origin';
    } else if (idx === pathLen - 1) {
      marker.classList.add('is-destination');
      marker.textContent = 'B';
      roleLabel = 'Destination';
    } else {
      marker.classList.add('is-stop');
      marker.textContent = String(idx);
    }

    const body = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'step-title';

    const codeSpan = document.createElement('span');
    codeSpan.className = 'step-code';
    codeSpan.textContent = airport.code;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'step-name';
    nameSpan.textContent = airport.name;

    title.append(codeSpan, nameSpan);

    const meta = document.createElement('div');
    meta.className = 'step-meta';
    meta.textContent = `${roleLabel} · ${formatCoordinate(airport.latitude, 'lat')} · ${formatCoordinate(airport.longitude, 'lon')}`;

    body.append(title, meta);

    const legSpan = document.createElement('span');
    legSpan.className = 'step-leg-dist tabular-nums';
    if (idx < data.segments.length) {
      legSpan.textContent = `+${formatDistance(data.segments[idx].distanceKm, 2)} km`;
    } else {
      legSpan.textContent = data.sameAirport ? '0.00 km' : 'Arrival';
    }

    li.append(marker, body, legSpan);
    el.routeItineraryList.appendChild(li);
  });

  el.routeMapCaption.textContent = `${summary.codeChain} · ${summary.viaLabel} · ${formatDistance(data.totalDistanceKm, 2)} km`;
}

async function handleShortestRouteQuery(fromCode, toCode) {
  el.routeFormError.hidden = true;
  const check = validateRoutePair(fromCode, toCode);
  if (!check.valid) {
    el.routeFormError.textContent = check.error;
    el.routeFormError.hidden = false;
    return;
  }

  el.routeEmptyState.hidden = true;
  el.routeUnavailableState.hidden = true;
  el.routeSuccessState.hidden = true;
  el.routeLoadingState.hidden = false;

  try {
    const data = await fetchJson(
      `/api/shortest-route?from=${encodeURIComponent(fromCode)}&to=${encodeURIComponent(toCode)}`
    );
    hideBackendError();
    state.activeRoute = data;
    el.netFrom.value = fromCode;
    el.netTo.value = toCode;
    el.networkClearHighlightBtn.hidden = false;
    if (data.available) {
      const summary = formatRouteChainSummary(data.path, data.sameAirport);
      el.netHighlightStatus.textContent = `${summary.codeChain} · ${summary.viaLabel} (${formatDistance(data.totalDistanceKm, 2)} km)`;
    } else {
      el.netHighlightStatus.textContent = 'No route available';
    }

    renderShortestRouteResult(data);
    renderNetworkGraph(el.routeSvgContainer, { interactive: false, showEdgeLabels: false });
    if (state.activeView === 'network-graph') {
      renderNetworkGraph(el.fullNetworkSvgContainer, {
        interactive: true,
        showEdgeLabels: state.showEdgeLabels,
      });
    }
  } catch (err) {
    el.routeLoadingState.hidden = true;
    el.routeEmptyState.hidden = false;
    el.routeFormError.textContent = err.message;
    el.routeFormError.hidden = false;
  }
}

async function handleDirectDistanceQuery(fromCode, toCode) {
  el.distFormError.hidden = true;
  const check = validateRoutePair(fromCode, toCode);
  if (!check.valid) {
    el.distFormError.textContent = check.error;
    el.distFormError.hidden = false;
    return;
  }

  el.distEmptyState.hidden = true;
  el.distSuccessState.hidden = true;
  el.distLoadingState.hidden = false;

  try {
    const data = await fetchJson(
      `/api/distance?from=${encodeURIComponent(fromCode)}&to=${encodeURIComponent(toCode)}`
    );
    hideBackendError();
    el.distLoadingState.hidden = true;
    el.distSuccessState.hidden = false;

    el.distValueDisplay.textContent = `${formatDistance(data.distanceKm, 2)} ${data.unit}`;
    el.distPairSummary.textContent = data.sameAirport
      ? `${data.from.code} to ${data.to.code} · Same airport selected (0.00 km)`
      : `${data.from.name} (${data.from.code}) to ${data.to.name} (${data.to.code}) · Method: ${data.method}`;

    el.distFromCode.textContent = data.from.code;
    el.distFromName.textContent = data.from.name;
    el.distFromCoords.textContent = `${formatCoordinate(data.from.latitude, 'lat')} · ${formatCoordinate(data.from.longitude, 'lon')}`;

    el.distToCode.textContent = data.to.code;
    el.distToName.textContent = data.to.name;
    el.distToCoords.textContent = `${formatCoordinate(data.to.latitude, 'lat')} · ${formatCoordinate(data.to.longitude, 'lon')}`;
  } catch (err) {
    el.distLoadingState.hidden = true;
    el.distEmptyState.hidden = false;
    el.distFormError.textContent = err.message;
    el.distFormError.hidden = false;
  }
}

async function loadInitialData() {
  el.globalLoading.hidden = false;
  el.mainContent.hidden = true;
  hideBackendError();

  try {
    const [health, stats, airportsRes, graphRes, matrixRes] = await Promise.all([
      fetchJson('/api/health'),
      fetchJson('/api/stats'),
      fetchJson('/api/airports'),
      fetchJson('/api/graph'),
      fetchJson('/api/distance-matrix'),
    ]);

    if (!health || health.status !== 'ok') {
      throw new Error('Backend health check did not report ok.');
    }

    state.stats = stats;
    state.airports = airportsRes.airports || [];
    state.graph = graphRes || { nodes: [], edges: [] };
    state.matrixData = matrixRes;

    populateAirportSelects();
    renderDashboard();
    renderAirportExplorer();
    renderDistanceMatrix();
    renderNetworkGraph(el.routeSvgContainer, { interactive: false, showEdgeLabels: false });
    renderNetworkGraph(el.fullNetworkSvgContainer, {
      interactive: true,
      showEdgeLabels: state.showEdgeLabels,
    });

    el.globalLoading.hidden = true;
    el.mainContent.hidden = false;
  } catch (err) {
    el.globalLoading.hidden = true;
    el.mainContent.hidden = true;
    showBackendError(
      'C++ Backend Server Unreachable',
      `Could not load flight network data (${err.message}). Start the C++ backend with "./build/aeroroute_server" and retry.`
    );
  }
}

function bindEvents() {
  // Navigation items
  document.querySelectorAll('.nav-item[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  document.querySelectorAll('[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.jump));
  });

  document.querySelector('.brand-link').addEventListener('click', (evt) => {
    evt.preventDefault();
    switchView('dashboard');
  });

  // Mobile drawer
  el.mobileMenuBtn.addEventListener('click', () => {
    const open = !el.sidebar.classList.contains('is-open');
    setMobileDrawerOpen(open);
  });
  el.sidebarBackdrop.addEventListener('click', () => setMobileDrawerOpen(false));

  // Refresh / Retry
  el.topbarRefreshBtn.addEventListener('click', loadInitialData);
  el.retryConnectionBtn.addEventListener('click', loadInitialData);

  // Shortest Route form
  el.shortestRouteForm.addEventListener('submit', (evt) => {
    evt.preventDefault();
    handleShortestRouteQuery(el.routeFrom.value, el.routeTo.value);
  });

  el.routeSwapBtn.addEventListener('click', () => {
    const prevFrom = el.routeFrom.value;
    el.routeFrom.value = el.routeTo.value;
    el.routeTo.value = prevFrom;
  });

  el.clearRouteBtn.addEventListener('click', () => {
    el.routeFrom.value = '';
    el.routeTo.value = '';
    el.routeFormError.hidden = true;
    state.activeRoute = null;
    el.networkClearHighlightBtn.hidden = true;
    el.netHighlightStatus.textContent = '';
    renderShortestRouteResult(null);
    renderNetworkGraph(el.routeSvgContainer, { interactive: false, showEdgeLabels: false });
    renderNetworkGraph(el.fullNetworkSvgContainer, {
      interactive: true,
      showEdgeLabels: state.showEdgeLabels,
    });
  });

  // Distance Calculator form
  el.distanceForm.addEventListener('submit', (evt) => {
    evt.preventDefault();
    handleDirectDistanceQuery(el.distFrom.value, el.distTo.value);
  });

  el.distSwapBtn.addEventListener('click', () => {
    const prevFrom = el.distFrom.value;
    el.distFrom.value = el.distTo.value;
    el.distTo.value = prevFrom;
  });

  el.clearDistBtn.addEventListener('click', () => {
    el.distFrom.value = '';
    el.distTo.value = '';
    el.distFormError.hidden = true;
    el.distLoadingState.hidden = true;
    el.distSuccessState.hidden = true;
    el.distEmptyState.hidden = false;
  });

  // Airport Explorer search
  el.airportSearchInput.addEventListener('input', (evt) => {
    state.searchQuery = evt.target.value;
    renderAirportExplorer();
  });

  const resetSearch = () => {
    state.searchQuery = '';
    el.airportSearchInput.value = '';
    renderAirportExplorer();
    el.airportSearchInput.focus();
  };
  el.clearSearchBtn.addEventListener('click', resetSearch);
  el.explorerResetSearchBtn.addEventListener('click', resetSearch);

  // Network Graph controls
  el.toggleEdgeLabels.addEventListener('change', (evt) => {
    state.showEdgeLabels = evt.target.checked;
    renderNetworkGraph(el.fullNetworkSvgContainer, {
      interactive: true,
      showEdgeLabels: state.showEdgeLabels,
    });
  });

  el.netHighlightBtn.addEventListener('click', async () => {
    const check = validateRoutePair(el.netFrom.value, el.netTo.value);
    if (!check.valid) {
      el.netHighlightStatus.textContent = check.error;
      return;
    }
    el.routeFrom.value = el.netFrom.value;
    el.routeTo.value = el.netTo.value;
    await handleShortestRouteQuery(el.netFrom.value, el.netTo.value);
  });

  el.networkClearHighlightBtn.addEventListener('click', () => {
    state.activeRoute = null;
    el.netFrom.value = '';
    el.netTo.value = '';
    el.netHighlightStatus.textContent = '';
    el.networkClearHighlightBtn.hidden = true;
    renderShortestRouteResult(null);
    renderNetworkGraph(el.routeSvgContainer, { interactive: false, showEdgeLabels: false });
    renderNetworkGraph(el.fullNetworkSvgContainer, {
      interactive: true,
      showEdgeLabels: state.showEdgeLabels,
    });
  });

  el.inspectorRouteFromBtn.addEventListener('click', () => {
    if (!state.selectedStationCode) return;
    el.routeFrom.value = state.selectedStationCode;
    switchView('shortest-route');
  });
}

bindEvents();
loadInitialData();
