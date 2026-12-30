(function () {
  const cepMap = window.TXF_CEP_MAP || {};
  const driverDb = window.TXF_DRIVER_DB || { byId: {}, byName: {} };
  const manualDriverCorrections = {};
  const supabaseConfig = window.TXF_SUPABASE_CONFIG || {};
  const SUPABASE_URL = String(supabaseConfig.url || '').trim();
  const SUPABASE_KEY = String(supabaseConfig.key || '').trim();
  const CLOUD_STATE_ENABLED = supabaseConfig.enableCloudState === true;
  const CLOUD_TABLE = 'dashboard_state';
  const CLOUD_ID = 'torre-controle-txf-latest';
  const supabaseClient = SUPABASE_URL && SUPABASE_KEY && window.supabase?.createClient
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
    : null;
  let currentSession = null;
  let appStarted = false;
  let cloudSaveTimer = null;
  let cloudSaveInProgress = false;
  let cloudSavePending = false;
  let retryOnReconnect = false;
  let saveSession = 0;
  let cloudLoadInProgress = false;
  let localEditVersion = 0;
  let lastCloudSavedVersion = 0;
  let importInProgress = false;
  let iconRefreshFrame = null;
  let textRepairPerformed = false;
  let managerRefreshTimer = null;
  let authEventsBound = false;
  const ACTIVE_VIEW_KEY = 'txf-plus-active-view-v2';
  const LOCAL_STATE_KEY = 'txf-lh-offline-state-v1';
  const LOCAL_DB_NAME = 'txf-lh-offline-db-v1';
  const LOCAL_DB_STORE = 'state';

  const state = {
    sourceRows: [],
    rows: [],
    columns: {},
    detectedColumns: {},
    headers: [],
    currentRows: [],
    currentFilter: null,
    modalVisibleRows: [],
    modalFilters: {
      search: '',
      status: '',
      city: '',
      bairro: '',
      driver: '',
      sort: 'default'
    },
    stats: null,
    summary: '',
    mapSummary: '',
    managerText: '',
    actionPlanText: '',
    history: [],
    damageRegistry: {},
    treatmentRegistry: {},
    manualCepRegistry: {},
    routeCity: '',
    routeCities: [],
    routeViewMode: 'grid',
    routeSelectionTouched: false,
    importId: '',
    importFiles: [],
    filters: {
      status: '',
      city: '',
      driver: '',
      scope: ''
    },
    receivedMonitor: {
      city: '',
      cities: [],
      bairro: '',
      sort: 'desc',
      search: ''
    },
    assignedMonitor: {
      city: '',
      bairro: '',
      sort: 'desc',
      search: ''
    },
    socLhMonitor: {
      city: '',
      cities: [],
      bairro: '',
      sort: 'desc',
      search: ''
    },
    hub: { cities: [], bairros: [], status: 'assigned' },
    lhTable: {
      cities: [],
      bairros: [],
      status: 'all'
    },
    onHoldMonitor: {
      city: '',
      bairro: '',
      driver: '',
      sort: 'desc',
      search: ''
    },
    issues: []
  };

  const els = {
    cepCount: document.getElementById('cepCount'),
    lastUpdate: document.getElementById('lastUpdate'),
    emptyState: document.getElementById('emptyState'),
    fileInput: document.getElementById('fileInput'),
    dropZone: document.getElementById('dropZone'),
    columnBadge: document.getElementById('columnBadge'),
    statusBadge: document.getElementById('statusBadge'),
    columnMapper: document.getElementById('columnMapper'),
    columnQuality: document.getElementById('columnQuality'),
    previewRows: document.getElementById('previewRows'),
    applyColumnsBtn: document.getElementById('applyColumnsBtn'),
    resetColumnsBtn: document.getElementById('resetColumnsBtn'),
    kpis: document.getElementById('kpis'),
    slaRing: document.getElementById('slaRing'),
    slaPct: document.getElementById('slaPct'),
    slaTitle: document.getElementById('slaTitle'),
    slaText: document.getElementById('slaText'),
    dsRing: document.getElementById('dsRing'),
    dsPct: document.getElementById('dsPct'),
    dsTitle: document.getElementById('dsTitle'),
    dsText: document.getElementById('dsText'),
    targetPace: document.getElementById('targetPace'),
    targetLevers: document.getElementById('targetLevers'),
    priorityList: document.getElementById('priorityList'),
    cityRadar: document.getElementById('cityRadar'),
    assignedRadar: document.getElementById('assignedRadar'),
    operationMap: document.getElementById('operationMap'),
    copyMapBtn: document.getElementById('copyMapBtn'),
    missionBadge: document.getElementById('missionBadge'),
    missionList: document.getElementById('missionList'),
    receivedTable: document.getElementById('receivedTable'),
    receivedCityFilter: document.getElementById('receivedCityFilter'),
    receivedBairroFilter: document.getElementById('receivedBairroFilter'),
    receivedSort: document.getElementById('receivedSort'),
    receivedSearch: document.getElementById('receivedSearch'),
    receivedSearchResults: document.getElementById('receivedSearchResults'),
    assignedTable: document.getElementById('assignedTable'),
    assignedCityFilter: document.getElementById('assignedCityFilter'),
    assignedBairroFilter: document.getElementById('assignedBairroFilter'),
    assignedSort: document.getElementById('assignedSort'),
    assignedSearch: document.getElementById('assignedSearch'),
    assignedSearchResults: document.getElementById('assignedSearchResults'),
    socLhTable: document.getElementById('socLhTable'),
    socLhCityFilter: document.getElementById('socLhCityFilter'),
    socLhBairroFilter: document.getElementById('socLhBairroFilter'),
    socLhSort: document.getElementById('socLhSort'),
    socLhSearch: document.getElementById('socLhSearch'),
    socLhSearchResults: document.getElementById('socLhSearchResults'),
    onHoldTable: document.getElementById('onHoldTable'),
    onHoldCityFilter: document.getElementById('onHoldCityFilter'),
    onHoldBairroFilter: document.getElementById('onHoldBairroFilter'),
    onHoldDriverFilter: document.getElementById('onHoldDriverFilter'),
    onHoldSort: document.getElementById('onHoldSort'),
    onHoldSearch: document.getElementById('onHoldSearch'),
    onHoldSearchResults: document.getElementById('onHoldSearchResults'),
    damageForm: document.getElementById('damageForm'),
    damageTracking: document.getElementById('damageTracking'),
    damageBulkTrackings: document.getElementById('damageBulkTrackings'),
    damageCepPreview: document.getElementById('damageCepPreview'),
    damageTreatment: document.getElementById('damageTreatment'),
    damageCityPreview: document.getElementById('damageCityPreview'),
    damageBairroPreview: document.getElementById('damageBairroPreview'),
    damageStats: document.getElementById('damageStats'),
    damageTable: document.getElementById('damageTable'),
    statusOverview: document.getElementById('statusOverview'),
    statusCityTable: document.getElementById('statusCityTable'),
    statusCityFooter: document.getElementById('statusCityFooter'),
    statusSocCities: document.getElementById('statusSocCities'),
    statusReceivedCities: document.getElementById('statusReceivedCities'),
    routeCitySelect: document.getElementById('routeCitySelect'),
    routeCityChecklist: document.getElementById('routeCityChecklist'),
    routeDefaultBtn: document.getElementById('routeDefaultBtn'),
    routeAllBtn: document.getElementById('routeAllBtn'),
    routeClearBtn: document.getElementById('routeClearBtn'),
    routeSummary: document.getElementById('routeSummary'),
    routeBairroTable: document.getElementById('routeBairroTable'),
    routeSelectedCities: document.getElementById('routeSelectedCities'),
    routeCityTable: document.getElementById('routeCityTable'),
    copyRouteBtn: document.getElementById('copyRouteBtn'),
    lhTableView: document.getElementById('lh-table'),
    lhCityFilter: document.getElementById('lhCityFilter'),
    lhBairroFilterField: document.getElementById('lhBairroFilterField'),
    lhBairroFilter: document.getElementById('lhBairroFilter'),
    lhCardsTitle: document.getElementById('lhCardsTitle'),
    lhStatusFilter: document.getElementById('lhStatusFilter'),
    lhExportBtn: document.getElementById('lhExportBtn'),
    lhSummary: document.getElementById('lhSummary'),
    lhCityCards: document.getElementById('lhCityCards'),
    lhCityTable: document.getElementById('lhCityTable'),
    lhCityFooter: document.getElementById('lhCityFooter'),
    cityTable: document.getElementById('cityTable'),
    manualCepForm: document.getElementById('manualCepForm'),
    manualCepInput: document.getElementById('manualCepInput'),
    manualCepCity: document.getElementById('manualCepCity'),
    manualCepBairro: document.getElementById('manualCepBairro'),
    manualCepMessage: document.getElementById('manualCepMessage'),
    manualCepCount: document.getElementById('manualCepCount'),
    manualCepTable: document.getElementById('manualCepTable'),
    driverTable: document.getElementById('driverTable'),
    searchInput: document.getElementById('searchInput'),
    searchResults: document.getElementById('searchResults'),
    modal: document.getElementById('detailModal'),
    modalTitle: document.getElementById('modalTitle'),
    modalSubtitle: document.getElementById('modalSubtitle'),
    modalSearch: document.getElementById('modalSearch'),
    modalStatusFilter: document.getElementById('modalStatusFilter'),
    modalCityFilter: document.getElementById('modalCityFilter'),
    modalBairroFilter: document.getElementById('modalBairroFilter'),
    modalDriverFilter: document.getElementById('modalDriverFilter'),
    modalSortFilter: document.getElementById('modalSortFilter'),
    modalClearFiltersBtn: document.getElementById('modalClearFiltersBtn'),
    modalHeader: document.getElementById('modalHeader'),
    modalRows: document.getElementById('modalRows'),
    copyRowsBtn: document.getElementById('copyRowsBtn'),
    copySummaryBtn: document.getElementById('copySummaryBtn'),
    copyMissionBtn: document.getElementById('copyMissionBtn'),
    downloadPendingBtn: document.getElementById('downloadPendingBtn'),
    managerSummary: document.getElementById('managerSummary'),
    comparisonCards: document.getElementById('comparisonCards'),
    actionPlan: document.getElementById('actionPlan'),
    historyList: document.getElementById('historyList'),
    historyEvolution: document.getElementById('historyEvolution'),
    historyCityChanges: document.getElementById('historyCityChanges'),
    copyManagerBtn: document.getElementById('copyManagerBtn'),
    copyActionPlanBtn: document.getElementById('copyActionPlanBtn'),
    exportHistoryBtn: document.getElementById('exportHistoryBtn'),
    clearHistoryBtn: document.getElementById('clearHistoryBtn'),
    filterBar: document.getElementById('filterBar'),
    globalStatusFilter: document.getElementById('globalStatusFilter'),
    globalCityFilter: document.getElementById('globalCityFilter'),
    globalDriverFilter: document.getElementById('globalDriverFilter'),
    exportVisibleBtn: document.getElementById('exportVisibleBtn'),
    qualityBadge: document.getElementById('qualityBadge'),
    qualityOverview: document.getElementById('qualityOverview'),
    qualityIssueList: document.getElementById('qualityIssueList'),
    exportIssuesBtn: document.getElementById('exportIssuesBtn'),
    statusToggle: document.getElementById('statusToggle'),
    statusMenu: document.getElementById('statusMenu'),
    toolsToggle: document.getElementById('toolsToggle'),
    toolsMenu: document.getElementById('toolsMenu'),
    monitorToggle: document.getElementById('monitorToggle'),
    monitorMenu: document.getElementById('monitorMenu'),
    cloudStatus: document.getElementById('cloudStatus'),
    loadCloudBtn: document.getElementById('loadCloudBtn'),
    saveCloudBtn: document.getElementById('saveCloudBtn'),
    authScreen: document.getElementById('authScreen'),
    authForm: document.getElementById('authForm'),
    authEmail: document.getElementById('authEmail'),
    authPassword: document.getElementById('authPassword'),
    authMessage: document.getElementById('authMessage'),
    authUserBtn: document.getElementById('authUserBtn'),
    authUserEmail: document.getElementById('authUserEmail'),
    logoutBtn: document.getElementById('logoutBtn')
  };

  const HISTORY_KEY = 'txf-plus-import-history-v1';
  const MANUAL_CEP_KEY = 'txf-plus-manual-cep-registry-v1';

  const HISTORY_LIMIT = 120;

  const columnHints = {
    status: ['status', 'shipment status', 'current status', 'delivery status', 'station status'],
    city: ['cidade', 'city', 'buyer city', 'receiver city', 'recipient city'],
    bairro: ['bairro', 'district', 'neighborhood', 'receiver district', 'recipient district'],
    driverId: ['driver id', 'driver_id', 'driverid', 'id driver', 'id motorista', 'motorista id'],
    driver: ['driver name', 'nome do motorista', 'motorista', 'driver'],
    tracking: ['sls tracking', 'tracking', 'rastreio', 'awb', 'br', 'order id', 'shipment id'],
    cep: ['zipcode name', 'zipcode', 'zip code', 'cep', 'postal code', 'coluna 1']
  };

  const columnLabels = {
    tracking: 'Tracking / BR',
    status: 'Status',
    cep: 'CEP',
    city: 'Cidade',
    bairro: 'Bairro',
    driverId: 'Driver ID',
    driver: 'Driver'
  };

  const requiredColumns = ['tracking', 'status', 'cep'];

  const regionRules = [
    { name: 'Teixeira urbano', cities: ['Teixeira de Freitas'] },
    { name: 'Extremo sul norte', cities: ['Itamaraju', 'Jucurucu', 'Jucuruçu', 'Prado', 'Alcobaca', 'Alcobaça'] },
    { name: 'Costa e distritos', cities: ['Caravelas', 'Nova Vicosa', 'Nova Viçosa', 'Posto da Mata', 'Mucuri'] },
    { name: 'Interior oeste', cities: ['Medeiros Neto', 'Itanhem', 'Itanhém', 'Vereda', 'Lajedao', 'Lajedão', 'Ibirapua', 'Ibirapuã'] }
  ];

  const statusConfig = {
    Delivered: { label: 'Delivered', className: 'st-delivered', tone: 'good' },
    Delivering: { label: 'Delivering', className: 'st-delivering', tone: 'normal' },
    Hub_Received: { label: 'Received', className: 'st-received', tone: 'high' },
    Return_Hub_Received: { label: 'Received retorno', className: 'st-received', tone: 'high' },
    Hub_Assigned: { label: 'Assigned', className: 'st-assigned', tone: 'normal' },
    Hub_Assigning: { label: 'Assigning', className: 'st-assigned', tone: 'normal' },
    SOC_LHTransported: { label: 'SOC LH', className: 'st-soc-lh', tone: 'normal' },
    SOC_Staging: { label: 'SOC Staging', className: 'st-other', tone: 'normal' },
    LMHub_Packed: { label: 'LMHub Packed', className: 'st-other', tone: 'normal' },
    Avaria: { label: 'Avaria', className: 'st-damage', tone: 'high' },
    OnHold: { label: 'OnHold', className: 'st-hold', tone: 'critical' },
    Other: { label: 'Outros', className: 'st-other', tone: 'normal' }
  };

  function clean(value) {
    return repairText(String(value ?? '')).trim();
  }

  function repairText(value) {
    if (!/[?ÃƒÃ‚ï¿½]/.test(value)) return value;
    const commonFixed = value
      .replaceAll('Cr?tico', 'Crítico')
      .replaceAll('ocorr?ncias', 'ocorrências')
      .replaceAll('Prioridade m?dia', 'Prioridade média')
      .replaceAll('Prioridade m?xima', 'Prioridade máxima')
      .replaceAll('Nova Vi?osa', 'Nova Viçosa')
      .replaceAll('Jucuru?u', 'Jucuruçu')
      .replaceAll('Alcoba?a', 'Alcobaça')
      .replaceAll('Itanh?m', 'Itanhém')
      .replaceAll('Lajed?o', 'Lajedão')
      .replaceAll('Ibirapu?', 'Ibirapuã');
    if (!/[ÃƒÃ‚ï¿½]/.test(commonFixed)) return commonFixed;
    try {
      const bytes = Uint8Array.from(Array.from(commonFixed), char => char.charCodeAt(0) & 255);
      const fixed = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      return fixed || commonFixed;
    } catch (error) {
      return commonFixed
        .replaceAll('ÃƒÂ¡', 'Ã¡')
        .replaceAll('Ãƒ ', 'Ã ')
        .replaceAll('ÃƒÂ¢', 'Ã¢')
        .replaceAll('ÃƒÂ£', 'Ã£')
        .replaceAll('ÃƒÂ©', 'Ã©')
        .replaceAll('ÃƒÂª', 'Ãª')
        .replaceAll('ÃƒÂ­', 'Ã­')
        .replaceAll('ÃƒÂ³', 'Ã³')
        .replaceAll('ÃƒÂ´', 'Ã´')
        .replaceAll('ÃƒÂµ', 'Ãµ')
        .replaceAll('ÃƒÂº', 'Ãº')
        .replaceAll('ÃƒÂ§', 'Ã§')
        .replaceAll('Ãƒâ€¡', 'Ã‡')
        .replaceAll('Ã‚Â°', 'Â°')
        .replaceAll('Ã‚Âº', 'Âº')
        .replaceAll('Ã‚Âª', 'Âª')
        .replaceAll('Ã‚', '');
    }
  }

  function low(value) {
    return clean(value).toLowerCase();
  }

  function normalizeTextKey(value) {
    return low(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  }

  function driverIdKey(value) {
    const text = clean(value).replaceAll("'", '').replace(',', '.');
    if (!text) return '';
    const numeric = Number(text);
    if (Number.isFinite(numeric)) return String(Math.trunc(numeric));
    return text.replace(/\D/g, '');
  }

  function driverRecordById(driverId) {
    const key = driverIdKey(driverId);
    return manualDriverCorrections[key] || driverDb.byId?.[key] || null;
  }

  function driverRecordByName(name) {
    const id = driverDb.byName?.[normalizeTextKey(name)];
    return id ? driverRecordById(id) : null;
  }

  function html(value) {
    return clean(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[char]));
  }

  function number(value) {
    return Number(value || 0).toLocaleString('pt-BR');
  }

  function plural(value, singular, pluralText) {
    return Number(value) === 1 ? singular : pluralText;
  }

  function percent(part, total) {
    return total ? `${((part / total) * 100).toFixed(2).replace('.', ',')}%` : '0%';
  }

  function percentNumber(part, total) {
    return total ? (part / total) * 100 : 0;
  }

  function loadHistory() {
    try {
      const parsed = JSON.parse(sessionStorage.getItem(HISTORY_KEY) || '[]');
      state.history = Array.isArray(parsed) ? parsed.slice(0, HISTORY_LIMIT) : [];
      localStorage.removeItem(HISTORY_KEY);
    } catch (error) {
      state.history = [];
    }
  }

  function persistHistory() {
    sessionStorage.setItem(HISTORY_KEY, JSON.stringify(state.history.slice(0, HISTORY_LIMIT)));
  }

  function normalizeCepDigits(value) {
    const digits = clean(value).replace(/\D/g, '');
    return digits ? digits.padStart(8, '0').slice(-8) : '';
  }

  function normalizeManualCepRegistry(registry) {
    return Object.fromEntries(Object.entries(registry || {}).map(([cep, item]) => {
      const digits = normalizeCepDigits(cep || item?.cep);
      if (!digits) return null;
      return [digits, {
        cep: digits,
        cidade: clean(item?.cidade || item?.city),
        bairro: clean(item?.bairro || item?.district),
        createdAt: item?.createdAt || new Date().toISOString(),
        updatedAt: item?.updatedAt || item?.createdAt || new Date().toISOString()
      }];
    }).filter(Boolean).filter(([, item]) => item.cidade || item.bairro));
  }

  function loadManualCepRegistry() {
    try {
      state.manualCepRegistry = normalizeManualCepRegistry(JSON.parse(localStorage.getItem(MANUAL_CEP_KEY) || '{}'));
    } catch (error) {
      state.manualCepRegistry = {};
    }
  }

  function persistManualCepRegistry() {
    localStorage.setItem(MANUAL_CEP_KEY, JSON.stringify(normalizedManualCepRegistry()));
  }

  function normalizedManualCepRegistry() {
    return normalizeManualCepRegistry(state.manualCepRegistry);
  }

  function cepEntry(cep) {
    const digits = normalizeCepDigits(cep);
    if (!digits) return null;
    return state.manualCepRegistry?.[digits] || cepMap[digits] || null;
  }

  function manualCepEntries() {
    return Object.values(normalizedManualCepRegistry())
      .sort((a, b) => a.cidade.localeCompare(b.cidade, 'pt-BR') || a.bairro.localeCompare(b.bairro, 'pt-BR') || a.cep.localeCompare(b.cep));
  }

  function effectiveCepCount() {
    return new Set(Object.keys(cepMap || {}).concat(Object.keys(state.manualCepRegistry || {}))).size;
  }

  function refreshCepCount() {
    if (els.cepCount) els.cepCount.textContent = number(effectiveCepCount());
  }

  function setManualCepMessage(message, type = '') {
    if (!els.manualCepMessage) return;
    els.manualCepMessage.textContent = message;
    els.manualCepMessage.className = type ? `muted ${type}` : 'muted';
  }


  function renderManualCepRegistry() {
    const entries = manualCepEntries();
    if (els.manualCepCount) els.manualCepCount.textContent = `${number(entries.length)} ${plural(entries.length, 'cadastrado', 'cadastrados')}`;
    if (!els.manualCepTable) return;
    els.manualCepTable.innerHTML = entries.map(item => `
      <tr>
        <td>${html(item.cep)}</td>
        <td>${html(item.cidade)}</td>
        <td>${html(item.bairro)}</td>
        <td><button class="mini-button" type="button" data-delete-cep="${html(item.cep)}">Remover</button></td>
      </tr>
    `).join('') || '<tr><td colspan="4">Nenhum CEP manual cadastrado.</td></tr>';
  }

  function addManualCepEntry(event) {
    event.preventDefault();
    const cep = normalizeCepDigits(els.manualCepInput?.value);
    const cidade = clean(els.manualCepCity?.value);
    const bairro = clean(els.manualCepBairro?.value);
    if (!cep || !cidade || !bairro) {
      setManualCepMessage('Preencha CEP, cidade e bairro para salvar.', 'warn');
      return;
    }
    state.manualCepRegistry[cep] = {
      cep,
      cidade,
      bairro,
      createdAt: state.manualCepRegistry[cep]?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    persistManualCepRegistry();
    if (els.manualCepInput) els.manualCepInput.value = '';
    if (els.manualCepCity) els.manualCepCity.value = '';
    if (els.manualCepBairro) els.manualCepBairro.value = '';
    setManualCepMessage(`CEP ${cep} salvo para ${cidade} / ${bairro}.`, 'ok');
    renderAll();
    if (state.rows.length) scheduleCloudSave(700);
    else setCloudStatus('CEP salvo neste navegador. Ele será aplicado quando existir uma importação carregada.', 'warn');
  }

  function removeManualCepEntry(cep) {
    const digits = normalizeCepDigits(cep);
    if (!digits || !state.manualCepRegistry[digits]) return;
    delete state.manualCepRegistry[digits];
    persistManualCepRegistry();
    setManualCepMessage(`CEP ${digits} removido da lista manual.`, 'warn');
    renderAll();
    if (state.rows.length) scheduleCloudSave(700);
  }

  function previousSnapshot() {
    return state.history.find(item => item.id !== state.importId) || null;
  }

  function createSnapshot(stats) {
    const topCities = Array.from(stats.byCityPending.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const cityCritical = cityCriticalSnapshot(stats);
    const topRegions = Array.from(stats.byRegion.entries()).map(([name, data]) => ({
      name,
      pending: data.pending,
      hold: data.hold,
      received: data.received,
      assigned: data.assigned,
      score: data.hold * 5 + data.received * 3 + data.assigned * 2 + data.delivering
    })).sort((a, b) => b.score - a.score).slice(0, 4);
    const pending = Math.max(stats.total - stats.delivered, 0);
    const sla = percentNumber(stats.delivered, stats.total);

    return {
      id: state.importId || String(Date.now()),
      date: new Date().toISOString(),
      files: state.importFiles.slice(),
      total: stats.total,
      delivered: stats.delivered,
      pending,
      delivering: stats.delivering,
      socLH: stats.socLH,
      received: stats.received,
      assigned: stats.assigned,
      hold: stats.hold,
      sla,
      ds: sla,
      topCities,
      cityCritical,
      topRegions
    };
  }

  function criticalScore(data) {
    return Number(data?.received || 0) + Number(data?.assigned || 0) + Number(data?.socLH || 0) + Number(data?.hold || 0);
  }

  function cityCriticalSnapshot(stats) {
    const cities = new Map();
    const ensureCity = city => {
      if (!cities.has(city)) {
        cities.set(city, {
          city,
          total: stats.byCity.get(city) || 0,
          pending: stats.byCityPending.get(city) || 0,
          received: 0,
          assigned: 0,
          socLH: 0,
          hold: 0
        });
      }
      return cities.get(city);
    };

    stats.byCity.forEach((qty, city) => {
      const entry = ensureCity(city);
      entry.total = qty;
    });

    stats.byCityStatus.forEach((qty, key) => {
      const [status, city] = key.split('|');
      const entry = ensureCity(city);
      if (isReceived(status)) entry.received += qty;
      if (isAssigned(status)) entry.assigned += qty;
      if (status === 'SOC_LHTransported') entry.socLH += qty;
      if (status === 'OnHold') entry.hold += qty;
    });

    return Array.from(cities.values())
      .map(entry => ({ ...entry, critical: criticalScore(entry) }))
      .sort((a, b) => b.critical - a.critical || b.pending - a.pending || a.city.localeCompare(b.city, 'pt-BR'));
  }

  function saveCurrentImport(statsOverride = null) {
    const fullStats = statsOverride || summarizeRows(state.rows);
    if (!fullStats.total) return;
    const snapshot = createSnapshot(fullStats);
    // Historical row totals cannot be used as a baseline for distinct BRs.
    const {total, delivered, delivering, received, assigned, socLH, hold} = fullStats;
    snapshot.managerUnique = {total, delivered, delivering, received, assigned, socLH, hold,
      pending: total - delivered, sla: percentNumber(delivered, total)};
    state.history = [snapshot].concat(state.history.filter(item => item.id !== snapshot.id)).slice(0, HISTORY_LIMIT);
    persistHistory();
    state.stats = fullStats;
  }

  function deltaValue(current, previous, key) {
    if (!previous) return null;
    return Number(current[key] || 0) - Number(previous[key] || 0);
  }

  function signed(value, suffix = '') {
    if (value === null || value === undefined) return 'novo';
    const sign = value > 0 ? '+' : '';
    const formatted = typeof value === 'number' && !Number.isInteger(value)
      ? value.toFixed(2).replace('.', ',')
      : number(value);
    return `${sign}${formatted}${suffix}`;
  }

  function setCloudStatus(message, type = '') {
    els.cloudStatus.textContent = clean(message);
    els.cloudStatus.className = `cloud-status ${type}`.trim();
  }

  function cloudPrefix() {
    return CLOUD_STATE_ENABLED ? 'Nuvem' : 'Offline';
  }

  const CLOUD_SAVE_UNLOAD_MESSAGE = 'Aguarde o salvamento local para não perder os dados preenchidos.';

  function hasCloudSavePending() {
    return Boolean(cloudSaveTimer || cloudSaveInProgress || cloudSavePending || importInProgress);
  }

  function clearCloudSavePendingFlag() {
    if (!cloudSaveTimer && !cloudSaveInProgress) cloudSavePending = false;
  }

  function markCloudDirty() {
    localEditVersion += 1;
    cloudSavePending = true;
    return localEditVersion;
  }

  function installCloudSaveExitGuard() {
    window.addEventListener('online', () => {
      if (retryOnReconnect && cloudSavePending && currentSession && !cloudSaveInProgress &&
          !importInProgress && !cloudLoadInProgress && state.rows.length) {
        scheduleCloudSave(500, { markDirty: false });
      }
    });
    window.addEventListener('beforeunload', event => {
      if (!hasCloudSavePending()) return;
      event.preventDefault();
      event.returnValue = CLOUD_SAVE_UNLOAD_MESSAGE;
      return CLOUD_SAVE_UNLOAD_MESSAGE;
    });
  }

  function importEpochFromId(importId) {
    const firstChunk = clean(importId).split('-')[0];
    const epoch = Number(firstChunk);
    return Number.isFinite(epoch) && epoch > 0 ? epoch : Date.now();
  }

  function buildLocalPayload() {
    captureTreatmentRegistryFromRows();
    return {
      version: 4,
      mode: CLOUD_STATE_ENABLED ? 'cloud-lh' : 'offline-lh',
      importId: state.importId || '',
      importEpoch: importEpochFromId(state.importId),
      savedAt: new Date().toISOString(),
      files: state.importFiles.slice(),
      rows: normalizedCloudRows(),
      damageRegistry: normalizedDamageRegistry(),
      treatmentRegistry: normalizedTreatmentRegistry(),
      manualCepRegistry: normalizedManualCepRegistry(),
      history: normalizedHistory()
    };
  }

  function openLocalStateDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB indisponivel neste navegador.'));
        return;
      }
      const request = indexedDB.open(LOCAL_DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(LOCAL_DB_STORE)) db.createObjectStore(LOCAL_DB_STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Falha ao abrir IndexedDB.'));
    });
  }

  async function writeLocalPayloadToDb(payload) {
    const db = await openLocalStateDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(LOCAL_DB_STORE, 'readwrite');
      tx.objectStore(LOCAL_DB_STORE).put(payload, LOCAL_STATE_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        const error = tx.error || new Error('Falha ao salvar no IndexedDB.');
        db.close();
        reject(error);
      };
      tx.onabort = tx.onerror;
    });
  }

  async function readLocalPayloadFromDb() {
    const db = await openLocalStateDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(LOCAL_DB_STORE, 'readonly');
      const request = tx.objectStore(LOCAL_DB_STORE).get(LOCAL_STATE_KEY);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error || new Error('Falha ao ler IndexedDB.'));
      tx.oncomplete = () => db.close();
      tx.onerror = () => {
        const error = tx.error || new Error('Falha ao ler IndexedDB.');
        db.close();
        reject(error);
      };
      tx.onabort = tx.onerror;
    });
  }

  async function deleteLocalPayloadFromDb() {
    try {
      const db = await openLocalStateDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(LOCAL_DB_STORE, 'readwrite');
        tx.objectStore(LOCAL_DB_STORE).delete(LOCAL_STATE_KEY);
        tx.oncomplete = () => {
          db.close();
          resolve(true);
        };
        tx.onerror = () => {
          const error = tx.error || new Error('Falha ao limpar IndexedDB.');
          db.close();
          reject(error);
        };
        tx.onabort = tx.onerror;
      });
    } catch (error) {
      console.warn('deleteLocalPayloadFromDb', error);
    }
  }

  async function writeLocalPayload(payload) {
    try {
      await writeLocalPayloadToDb(payload);
      try {
        localStorage.removeItem(LOCAL_STATE_KEY);
        localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify({
          version: payload.version,
          mode: payload.mode,
          savedAt: payload.savedAt,
          files: payload.files,
          storage: 'indexeddb'
        }));
      } catch (error) {
        try { localStorage.removeItem(LOCAL_STATE_KEY); } catch (_) {}
        console.warn('writeLocalPayload metadata', error);
      }
      return 'indexeddb';
    } catch (dbError) {
      console.warn('writeLocalPayloadToDb', dbError);
      throw dbError;
    }
  }

  async function readLocalPayload() {
    try {
      const payload = await readLocalPayloadFromDb();
      if (payload?.rows?.length) return payload;
    } catch (error) {
      console.warn('readLocalPayloadFromDb', error);
    }

    try {
      const rawPayload = localStorage.getItem(LOCAL_STATE_KEY);
      const payload = rawPayload ? JSON.parse(rawPayload) : null;
      if (payload?.storage === 'indexeddb') return null;
      return payload;
    } catch (error) {
      console.warn('readLocalPayload', error);
      return null;
    }
  }

  function deleteLocalPayload() {
    try {
      localStorage.removeItem(LOCAL_STATE_KEY);
    } catch (error) {
      console.warn('deleteLocalPayload localStorage', error);
    }
    deleteLocalPayloadFromDb();
  }

  function repairVisibleText(root = document.body, force = false) {
    if (!root) return;
    if (textRepairPerformed && !force) return;
    textRepairPerformed = true;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const tag = node.parentElement?.tagName;
        return tag === 'SCRIPT' || tag === 'STYLE' ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(node => {
      const fixed = repairText(node.nodeValue);
      if (fixed !== node.nodeValue) node.nodeValue = fixed;
    });
    root.querySelectorAll('[title], [aria-label], [placeholder]').forEach(element => {
      ['title', 'aria-label', 'placeholder'].forEach(attr => {
        if (!element.hasAttribute(attr)) return;
        const current = element.getAttribute(attr);
        const fixed = repairText(current);
        if (fixed !== current) element.setAttribute(attr, fixed);
      });
    });
  }

  function validViewId(id) {
    const view = document.getElementById(clean(id));
    return view?.classList?.contains('view') ? view.id : 'dashboard';
  }

  function activeViewId() {
    return validViewId(document.querySelector('.view.active')?.id || 'dashboard');
  }

  function readSavedViewId() {
    try {
      return validViewId(sessionStorage.getItem(ACTIVE_VIEW_KEY) || localStorage.getItem(ACTIVE_VIEW_KEY) || 'dashboard');
    } catch (error) {
      return 'dashboard';
    }
  }

  function rememberViewId(id) {
    const viewId = validViewId(id);
    try {
      sessionStorage.setItem(ACTIVE_VIEW_KEY, viewId);
      localStorage.setItem(ACTIVE_VIEW_KEY, viewId);
    } catch (error) {
      console.warn('rememberViewId', error);
    }
  }

  function clearSessionData() {
    LhGeo.reset();
    saveSession++;
    retryOnReconnect = false;
    cloudSavePending = false;
    window.clearTimeout(cloudSaveTimer);
    window.clearTimeout(managerRefreshTimer);
    managerRefreshTimer = null;
    cloudSaveTimer = null;
    state.sourceRows = [];
    state.rows = [];
    geoSources = new WeakMap();
    state.columns = {};
    state.detectedColumns = {};
    state.headers = [];
    state.currentRows = [];
    state.currentFilter = null;
    state.stats = null;
    state.summary = '';
    state.mapSummary = '';
    state.managerText = '';
    state.actionPlanText = '';
    state.history = [];
    state.damageRegistry = {};
    state.treatmentRegistry = {};
    state.routeCity = '';
    state.routeCities = [];
    state.routeSelectionTouched = false;
    state.importId = '';
    state.importFiles = [];
    state.filters = { status: '', city: '', driver: '', scope: '' };
    state.receivedMonitor = { city: '', cities: [], bairro: '', sort: 'desc', search: '' };
    state.assignedMonitor = { city: '', bairro: '', sort: 'desc', search: '' };
    state.socLhMonitor = { city: '', cities: [], bairro: '', sort: 'desc', search: '' };
    state.lhTable = { cities: [], bairros: [], status: 'all' };
    state.hub = { cities: [], bairros: [], status: 'assigned' };
    document.getElementById('hubList').replaceChildren();
    document.getElementById('hubCards').replaceChildren();
    state.onHoldMonitor = { city: '', bairro: '', driver: '', sort: 'desc', search: '' };
    state.issues = [];
    try {
      sessionStorage.removeItem(HISTORY_KEY);
      localStorage.removeItem(HISTORY_KEY);
    } catch (error) {
      console.warn('clearSessionData', error);
    }
    if (appStarted) renderAll();
  }

  function setAuthMessage(message, type = '') {
    if (!els.authMessage) return;
    els.authMessage.textContent = message;
    els.authMessage.className = `auth-message${type ? ` ${type}` : ''}`;
  }

  function setAuthUi(session) {
    document.body.classList.remove('auth-checking');
    document.documentElement.classList.toggle('has-auth-session', Boolean(session));
    document.body.classList.toggle('auth-locked', !session);
    els.authUserBtn?.classList.toggle('hidden', !session);
    els.logoutBtn?.classList.toggle('hidden', !session);
    if (els.authUserEmail) els.authUserEmail.textContent = session?.user?.email || 'Equipe';
  }

  async function verifyAllowedUser(session) {
    const email = session?.user?.email?.toLowerCase();
    if (!email || !supabaseClient) return false;
    try {
      const { data, error } = await supabaseClient
        .from('dashboard_allowed_users')
        .select('email, active')
        .eq('email', email)
        .eq('active', true)
        .maybeSingle();
      if (!error && data?.active === true) return true;
      if (error) console.warn('verifyAllowedUser cloud', error);
    } catch (error) {
      console.warn('verifyAllowedUser cloud', error);
    }
    return false;
  }

  function getAuthErrorMessage(error) {
    const message = String(error?.message || '').toLowerCase();
    if (message.includes('invalid login credentials')) {
      return 'Email ou senha nao conferem no Supabase. Redefina a senha do usuario no Auth.';
    }
    if (message.includes('email not confirmed')) {
      return 'Email ainda nao confirmado no Supabase Auth.';
    }
    if (message.includes('rate limit')) {
      return 'Muitas tentativas de login. Aguarde alguns minutos e tente novamente.';
    }
    return 'Login recusado pelo Supabase. Confira email, senha e usuario ativo.';
  }

  async function applySession(session) {
    currentSession = session || null;
    if (!session) {
      conference.stop();
      setAuthUi(null);
      clearSessionData();
      return;
    }
    setAuthMessage('Validando acesso...', '');
    const allowed = await verifyAllowedUser(session);
    if (!allowed) {
      await supabaseClient.auth.signOut();
      currentSession = null;
      setAuthUi(null);
      clearSessionData();
      setAuthMessage('Usuário sem permissão nesta instalação.', 'error');
      return;
    }
    setAuthUi(session);
    setAuthMessage('Acesso liberado.', 'ok');
    conference.start(session.user.id);
    if (appStarted && !state.rows.length && !cloudLoadInProgress) loadCloudState({ silent: true });
    startApp();
    LhGeo.start(session.user.id, () => {
      if (currentSession && state.rows.length && !importInProgress) renderAll();
    }, trackingContext);
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();
    if (!supabaseClient) {
      setAuthMessage('Não foi possível carregar o login. Verifique a internet e recarregue.', 'error');
      return;
    }
    const email = clean(els.authEmail?.value).toLowerCase();
    const password = els.authPassword?.value || '';
    if (!email || !password) {
      setAuthMessage('Informe e-mail e senha.', 'error');
      return;
    }
    setAuthMessage('Entrando...', '');
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) {
      setAuthMessage(getAuthErrorMessage(error), 'error');
      console.warn('handleAuthSubmit', error);
      return;
    }
    await applySession(data.session);
  }

  async function handleLogout() {
    await supabaseClient?.auth.signOut();
    currentSession = null;
    setAuthUi(null);
    clearSessionData();
    setAuthMessage('Sessão encerrada.', '');
  }

  function cloudHeaders(extra = {}) {
    const token = currentSession?.access_token;
    if (!token) throw new Error('Sessão expirada. Entre novamente.');
    return {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...extra
    };
  }

  function normalizedCloudRows() {
    return state.sourceRows.map(row => {
      const key = trackingKey(value(row, 'tracking'));
      const treatmentRecord = key ? state.treatmentRegistry[key] : null;
      const loc = sourceLocation(row);
      return {
        tracking: value(row, 'tracking'),
        status: raw(row, 'status'),
        cep: sourceCep(row),
        city: raw(row, 'city'),
        bairro: raw(row, 'bairro'),
        geoVersion: 1,
        geo160: loc.geo160,
        geo80: loc.geo80,
        spxGeo: row.spxGeo,
        driverId: value(row, 'driverId'),
        driver: value(row, 'driver'),
        __file: row.__file || '',
        __sheet: row.__sheet || '',
        __txfRowId: row.__txfRowId || '',
        __txfTratativa: latestTreatmentOf(row, '') || undefined,
        __txfStatusOverride: row.__txfStatusOverride || undefined,
        __txfStatusAction: latestStatusActionOf(row) || undefined,
        __txfTreatmentUpdatedAt: treatmentRecord?.updatedAt || row.__txfTreatmentUpdatedAt || undefined,
        __txfDamage: row.__txfDamage || undefined,
        __txfDamageCreatedAt: row.__txfDamageCreatedAt || undefined
      };
    });
  }

  function normalizedDamageRegistry() {
    return Object.fromEntries(Object.entries(state.damageRegistry || {}).map(([key, item]) => [key, {
      tracking: item.tracking || key,
      deleted: !!item.deleted,
      cep: item.cep || '',
      city: item.city || '',
      bairro: item.bairro || '',
      treatment: item.treatment || '',
      createdAt: item.createdAt || ''
    }]));
  }

  function buildTreatmentRegistryFromRows(rows) {
    return rows.reduce((registry, row) => {
      const key = trackingKey(row.tracking || row.__tracking || row.__txfTracking || row.tracking_code || value(row, 'tracking') || '');
      if (!key) return registry;
      const treatment = latestTreatmentOf(row, '');
      const statusAction = latestStatusActionOf(row);
      const statusOverride = row.__txfStatusOverride || '';
      if (treatment || statusAction || statusOverride) {
        registry[key] = mergeTreatmentRecords(registry[key], {
          tracking: key,
          treatment,
          statusAction,
          statusOverride,
          updatedAt: row.__txfTreatmentUpdatedAt || ''
        });
      }
      return registry;
    }, {});
  }

  function normalizedTreatmentRegistry() {
    return Object.fromEntries(Object.entries(state.treatmentRegistry || {}).map(([key, item]) => [key, {
      tracking: item.tracking || key,
      treatment: item.treatment || '',
      statusAction: item.statusAction || '',
      statusOverride: item.statusOverride || '',
      deleted: Boolean(item.deleted),
      updatedAt: item.updatedAt || ''
    }]));
  }

  function normalizedHistory() {
    return (state.history || []).slice(0, HISTORY_LIMIT).map(item => ({
      ...item,
      files: Array.isArray(item.files) ? item.files : [],
      topCities: Array.isArray(item.topCities) ? item.topCities : [],
      topRegions: Array.isArray(item.topRegions) ? item.topRegions : [],
      cityCritical: Array.isArray(item.cityCritical) ? item.cityCritical : []
    }));
  }

  function applyHistoryFromCloud(history) {
    if (!Array.isArray(history)) return;
    const byId = new Map();
    normalizedHistory().concat(history).forEach(item => {
      if (!item?.id) return;
      byId.set(item.id, {
        ...item,
        socLH: Number(item.socLH || 0),
        cityCritical: Array.isArray(item.cityCritical) ? item.cityCritical : []
      });
    });
    state.history = Array.from(byId.values())
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, HISTORY_LIMIT);
    persistHistory();
  }

  function registryDateMs(value) {
    const ms = Date.parse(value || '');
    return Number.isFinite(ms) ? ms : 0;
  }

  function normalizeTreatmentRecord(key, item = {}) {
    const tracking = trackingKey(item.tracking || key);
    if (!tracking) return null;
    return {
      tracking,
      treatment: clean(item.treatment || item.__txfTratativa || ''),
      statusAction: clean(item.statusAction || item.__txfStatusAction || ''),
      statusOverride: clean(item.statusOverride || item.__txfStatusOverride || ''),
      deleted: Boolean(item.deleted),
      updatedAt: item.updatedAt || item.__txfTreatmentUpdatedAt || item.createdAt || ''
    };
  }

  function treatmentHasPayload(item) {
    return Boolean(item?.deleted || item?.treatment || item?.statusAction || item?.statusOverride);
  }

  function mergeTreatmentRecords(current, incoming) {
    if (!current) return incoming;
    const currentMs = registryDateMs(current.updatedAt);
    const incomingMs = registryDateMs(incoming.updatedAt);
    if (incomingMs > currentMs) {
      return {
        tracking: incoming.tracking || current.tracking,
        treatment: incoming.treatment || '',
        statusAction: incoming.statusAction || '',
        statusOverride: incoming.statusOverride || '',
        deleted: Boolean(incoming.deleted),
        updatedAt: incoming.updatedAt || current.updatedAt || ''
      };
    }
    if (incomingMs === currentMs && !current.deleted && !incoming.deleted) {
      return {
        tracking: current.tracking || incoming.tracking,
        treatment: current.treatment || incoming.treatment || '',
        statusAction: current.statusAction || incoming.statusAction || '',
        statusOverride: current.statusOverride || incoming.statusOverride || '',
        deleted: false,
        updatedAt: current.updatedAt || incoming.updatedAt || ''
      };
    }
    return current;
  }

  function mergeTreatmentRegistries(...registries) {
    const merged = {};
    registries.forEach(registry => {
      Object.entries(registry || {}).forEach(([key, item]) => {
        const record = normalizeTreatmentRecord(key, item);
        if (!record || !treatmentHasPayload(record)) return;
        merged[record.tracking] = mergeTreatmentRecords(merged[record.tracking], record);
      });
    });
    return merged;
  }

  function normalizeDamageRecord(key, item = {}) {
    const tracking = trackingKey(item.tracking || key);
    if (!tracking) return null;
    return {
      tracking,
      deleted: !!item.deleted,
      cep: normalizeCepDigits(item.cep || ''),
      city: clean(item.city || ''),
      bairro: clean(item.bairro || ''),
      treatment: clean(item.treatment || 'Avaria registrada'),
      createdAt: item.createdAt || item.updatedAt || ''
    };
  }

  function mergeDamageRegistries(...registries) {
    const merged = {};
    registries.forEach(registry => {
      Object.entries(registry || {}).forEach(([key, item]) => {
        const record = normalizeDamageRecord(key, item);
        if (!record) return;
        const current = merged[record.tracking];
        if (!current || registryDateMs(record.createdAt) >= registryDateMs(current.createdAt)) {
          merged[record.tracking] = {
            ...current,
            ...record,
            cep: record.cep || current?.cep || '',
            city: record.city || current?.city || '',
            bairro: record.bairro || current?.bairro || '',
            treatment: record.treatment || current?.treatment || 'Avaria registrada',
            createdAt: record.createdAt || current?.createdAt || ''
          };
        }
      });
    });
    return merged;
  }

  function mergeManualCepRegistries(...registries) {
    return normalizeManualCepRegistry(Object.assign({}, ...registries.map(registry => registry || {})));
  }

  async function fetchLatestCloudPayload(registriesOnly = false) {
    if (!currentSession?.access_token || !supabaseClient || !CLOUD_STATE_ENABLED) return null;
    // Modern snapshots already carry the registries; avoid downloading every parcel again.
    const fields = registriesOnly
      ? 'version:payload->version,importId:payload->importId,treatmentRegistry:payload->treatmentRegistry,damageRegistry:payload->damageRegistry,manualCepRegistry:payload->manualCepRegistry,lhDrivers:payload->lhDrivers'
      : 'payload,updated_at';
    const { data, error, status } = await supabaseClient
      .from(CLOUD_TABLE)
      .select(fields)
      .eq('id', CLOUD_ID)
      .maybeSingle();
    if (error) throw Object.assign(error, { httpStatus: status });
    if (registriesOnly && data && !data.payload && !(data.version >= 4 && data.treatmentRegistry && data.damageRegistry)) {
      return fetchLatestCloudPayload();
    }
    const payload = data?.payload || (registriesOnly ? data : null);
    if (payload?.lhDrivers) {
      Object.assign(driverDb, payload.lhDrivers.directory);
      Object.assign(manualDriverCorrections, payload.lhDrivers.corrections);
    }
    return payload;
  }

  async function upsertCloudPayload(payload) {
    if (!currentSession?.access_token || !supabaseClient || !CLOUD_STATE_ENABLED) {
      throw new Error('Sessão Supabase indisponível para salvamento em nuvem.');
    }
    const { data, error, status } = await supabaseClient.rpc('save_dashboard_state', {
      p_id: CLOUD_ID,
      p_payload: payload
    });
    if (error) throw Object.assign(error, { httpStatus: status });
    return data;
  }

  function mergeProtectedDataFromPayload(payload, options = {}) {
    if (!payload) return false;
    const cloudRows = Array.isArray(payload.rows) ? payload.rows : [];
    if(payload.importId && payload.importId===state.importId) {
      const remoteGeo=new Map();
      for(const row of cloudRows) {
        const key=trackingKey(row.tracking);
        if(row.spxGeo?.at>(remoteGeo.get(key)?.at||0))remoteGeo.set(key,row.spxGeo);
      }
      let changed=false;
      for(const row of state.sourceRows) {
        const remote=remoteGeo.get(packageKey(row));
        if(remote?.at>(row.spxGeo?.at||0)) {
          row.spxGeo=remote;
          changed=true;
        }
      }
      if(changed) { LhGeo.invalidate();renderAll(); }
    }
    const remoteTreatments = mergeTreatmentRegistries(
      buildTreatmentRegistryFromRows(cloudRows),
      payload.treatmentRegistry || {}
    );
    state.treatmentRegistry = mergeTreatmentRegistries(remoteTreatments, state.treatmentRegistry || {});
    state.damageRegistry = mergeDamageRegistries(
      buildDamageRegistryFromRows(cloudRows),
      payload.damageRegistry || {},
      state.damageRegistry || {}
    );
    state.manualCepRegistry = mergeManualCepRegistries(payload.manualCepRegistry || {}, state.manualCepRegistry || {});
    persistManualCepRegistry();
    if (options.applyToRows && state.rows.length) {
      applyDamageRegistryToRows();
      applyTreatmentRegistryToRows();
    }
    return true;
  }

  async function syncProtectedDataFromCloud(options = {}) {
    if (!currentSession?.access_token || !supabaseClient || !CLOUD_STATE_ENABLED) return true;
    try {
      const payload = await fetchLatestCloudPayload(true);
      if (payload) mergeProtectedDataFromPayload(payload, options);
      return true;
    } catch (error) {
      console.warn('syncProtectedDataFromCloud', error);
      if (!options.silent) setCloudStatus('Nuvem: não foi possível sincronizar tratativas salvas.', 'error');
      return false;
    }
  }

  function applyCloudRows(payload) {
    document.getElementById('spxReport').hidden=true;
    const rows = Array.isArray(payload?.rows) ? payload.rows : [];
    state.sourceRows = rows;
    state.headers = ['tracking', 'status', 'cep', 'city', 'bairro', 'driverId', 'driver'];
    state.detectedColumns = {
      tracking: 'tracking',
      status: 'status',
      cep: 'cep',
      city: 'city',
      bairro: 'bairro',
      driverId: 'driverId',
      driver: 'driver'
    };
    state.columns = { ...state.detectedColumns };
    state.damageRegistry = mergeDamageRegistries(
      buildDamageRegistryFromRows(rows),
      payload?.damageRegistry || {},
      state.damageRegistry || {}
    );
    state.manualCepRegistry = mergeManualCepRegistries(payload?.manualCepRegistry || {}, state.manualCepRegistry || {});
    persistManualCepRegistry();
    state.treatmentRegistry = mergeTreatmentRegistries(
      buildTreatmentRegistryFromRows(rows),
      payload?.treatmentRegistry || {},
      state.treatmentRegistry || {}
    );
    state.importFiles = Array.isArray(payload?.files) ? payload.files : ['LH salva'];
    state.importId = payload?.importId || `cloud-${Date.now()}`;
    state.routeCities = [];
    state.routeCity = '';
    state.routeSelectionTouched = false;
    applyHistoryFromCloud(payload?.history);
    ensureRowIds();
    applyDamageRegistryToRows();
    applyTreatmentRegistryToRows();
    clearFilters();
    renderAll();
  }

  function friendlyCloudError(error) {
    const raw = clean(error?.message || error?.details || error?.hint || String(error || 'erro desconhecido'));
    if (!raw) return 'erro desconhecido';
    if (raw.toLowerCase().includes('quota') || raw.toLowerCase().includes('exceeded')) return 'limite de armazenamento do navegador atingido';
    if (raw.includes('row-level security') || raw.includes('42501')) return 'permissão RLS bloqueou o salvamento';
    if (raw.includes('JWT') || raw.includes('expired')) return 'sessão expirada, saia e entre novamente';
    if (raw.includes('payload') || raw.includes('too large') || raw.includes('413')) return 'arquivo muito grande para salvar no navegador';
    if (raw.includes('does not exist')) return 'dados salvos não encontrados';
    return raw.length > 180 ? `${raw.slice(0, 180)}...` : raw;
  }

  async function saveCloudState(attempt = 0) {
    if (cloudSaveInProgress) return false;
    if (!state.rows.length) {
      window.clearTimeout(cloudSaveTimer);
      cloudSaveTimer = null;
      cloudSavePending = false;
      setCloudStatus(`${cloudPrefix()}: importe a LH do dia antes de salvar.`, 'warn');
      return false;
    }

    window.clearTimeout(cloudSaveTimer);
    cloudSaveTimer = null;
    cloudSaveInProgress = true;
    retryOnReconnect = false;
    cloudSavePending = false;
    const saveStartedVersion = localEditVersion;
    const session = saveSession;
    let retryDelay = 0;
    let failed = false;

    try {
      if (CLOUD_STATE_ENABLED) {
        setCloudStatus('Nuvem: sincronizando últimas tratativas antes de salvar...', 'warn');
        const remote = await fetchLatestCloudPayload(true);
        if (session !== saveSession) return false;
        // Recheck the import before sending a snapshot after a connection failure.
        const remoteEpoch = Number(remote?.importId?.toString().split('-')[0]);
        const localEpoch = Number(String(state.importId).split('-')[0]);
        if (remote?.importId && remote.importId !== state.importId &&
            !(localEpoch > remoteEpoch && remoteEpoch > 0)) {
          throw new Error('Outra LH já está na nuvem. Envio bloqueado para evitar sobrescrita');
        }
        if (remote) mergeProtectedDataFromPayload(remote, { applyToRows: true });
      }
      const payload = buildLocalPayload();
      if (CLOUD_STATE_ENABLED) {
        setCloudStatus('Nuvem: salvando LH, tratativas e avarias...', 'warn');
        await upsertCloudPayload(payload);
        if (session !== saveSession) return false;
      }
      let localSaved = true;
      try {
        await writeLocalPayload(payload);
      } catch (localError) {
        if (!CLOUD_STATE_ENABLED) throw localError;
        localSaved = false;
      }
      if (session !== saveSession) return false;
      lastCloudSavedVersion = Math.max(lastCloudSavedVersion, saveStartedVersion);
      if (localEditVersion > saveStartedVersion) {
        cloudSavePending = true;
        setCloudStatus(`${cloudPrefix()}: salvamento concluído. Salvando alterações recentes...`, 'warn');
      } else if (!localSaved) {
        setCloudStatus('Nuvem: LH salva. Cópia local indisponível.', 'warn');
      } else {
        setCloudStatus(`${cloudPrefix()}: última LH salva em ${new Date(payload.savedAt).toLocaleString('pt-BR')}.`, 'ok');
      }
      return true;
    } catch (error) {
      if (session !== saveSession) return false;
      failed = true;
      const details = friendlyCloudError(error);
      let backup = 'Sem cópia local. Não feche a aba.';
      try {
        await writeLocalPayload(buildLocalPayload());
        backup = 'Cópia local salva.';
      } catch (localError) {
        console.warn('saveCloudState local fallback', localError);
      }
      if (session !== saveSession) return false;
      const timeout = error?.code === '57014' || /statement timeout/i.test(details);
      const network = /failed to fetch|fetch failed|networkerror|network request failed|load failed|ERR_NETWORK|ERR_INTERNET|timed out/i.test(details) ||
        [408, 502, 503, 504].includes(error?.httpStatus);
      retryOnReconnect = CLOUD_STATE_ENABLED && network;
      if (CLOUD_STATE_ENABLED && (timeout || network)) retryDelay = [5000, 15000, 30000, 60000][attempt] || 0;
      if (retryOnReconnect && !navigator.onLine) {
        retryDelay = 0;
        setCloudStatus(`Nuvem: sem conexão. ${backup} Mantenha a aba aberta. O envio será retomado ao reconectar.`, 'warn');
      } else if (retryDelay) {
        const reason = timeout ? 'tempo limite atingido' : 'falha de conexão';
        setCloudStatus(`Nuvem: ${reason}. ${backup} Nova tentativa em ${retryDelay / 1000} s.`, 'warn');
      } else {
        setCloudStatus(`${cloudPrefix()}: falha ao salvar (${details}). ${backup} Tente salvar novamente.`, 'error');
      }
      console.warn('saveCloudState', error);
      return false;
    } finally {
      cloudSaveInProgress = false;
      const hasEditsAfterSaveStarted = localEditVersion > saveStartedVersion;
      if (session === saveSession && (cloudSavePending || hasEditsAfterSaveStarted || retryDelay) && state.rows.length) {
        cloudSavePending = true;
        window.clearTimeout(cloudSaveTimer);
        cloudSaveTimer = window.setTimeout(() => saveCloudState(retryDelay && !hasEditsAfterSaveStarted ? attempt + 1 : 0), retryDelay || 900);
      } else if (failed && session === saveSession) {
        cloudSavePending = true;
      } else {
        clearCloudSavePendingFlag();
      }
    }
  }

  function scheduleCloudSave(delay = 900, options = {}) {
    if (!state.rows.length) return;
    if (options.markDirty !== false) markCloudDirty();
    else cloudSavePending = true;
    window.clearTimeout(cloudSaveTimer);
    if (cloudSaveInProgress) {
      setCloudStatus(`${cloudPrefix()}: salvamento em andamento. Novas alterações entram no próximo envio.`, 'warn');
      return;
    }
    cloudSaveTimer = window.setTimeout(() => saveCloudState(), delay);
  }

  async function loadCloudState(options = {}) {
    if (cloudLoadInProgress) return false;
    if (hasCloudSavePending()) {
      setCloudStatus('Nuvem: há alterações pendentes. Salve antes de carregar outra LH.', 'warn');
      return false;
    }
    cloudLoadInProgress = true;
    const beforeImport = state.importId;
    if (!options.silent) setCloudStatus(`${cloudPrefix()}: carregando última LH salva...`, 'warn');
    try {
      let payload = null;
      if (CLOUD_STATE_ENABLED) {
        payload = await fetchLatestCloudPayload();
        if (!payload?.rows?.length) payload = null;
      }
      if (!payload) payload = await readLocalPayload();
      if (!payload) {
        if (!options.silent) setCloudStatus(`${cloudPrefix()}: nenhuma LH salva ainda.`, 'warn');
        return false;
      }
      if (state.importId !== beforeImport || hasCloudSavePending() || !currentSession) return false;
      applyCloudRows(payload);
      const savedAt = payload?.savedAt;
      setCloudStatus(`${cloudPrefix()}: LH carregada de ${new Date(savedAt).toLocaleString('pt-BR')}.`, 'ok');
      setView(options.openDashboard ? 'dashboard' : activeViewId(), { persist: false });
      return true;
    } catch (error) {
      setCloudStatus(options.silent ? 'Nuvem: pronta para importar a LH do dia.' : 'Nuvem: não foi possível carregar a LH salva.', options.silent ? 'warn' : 'error');
      console.warn('loadCloudState', error);
      return false;
    } finally {
      cloudLoadInProgress = false;
    }
  }

  function normalizeStatus(value) {
    const x = low(value);
    const plain = removeAccents(clean(value)).toLowerCase().replace(/[._-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!x) return '(vazio)';
    if (
      x.includes('lhtransported') ||
      x.includes('lh_transported') ||
      x.includes('soc_lh') ||
      x.includes('soc-lh') ||
      plain.includes('soc lh') ||
      plain.includes('line haul') ||
      plain.includes('lh transported') ||
      plain.includes('transportado no line haul')
    ) return 'SOC_LHTransported';
    if (x.includes('delivered') || x.includes('entregue')) return 'Delivered';
    if (x.includes('delivering') || x.includes('em rota')) return 'Delivering';
    if (plain === 'return hub received') return 'Return_Hub_Received';
    if (/^(?:lm ?hub |hub )?received$/.test(plain)) return 'Hub_Received';
    if (x.includes('hub_assigning')) return 'Hub_Assigning';
    if (x.includes('hub_assigned') || x.includes('criado at') || x.includes('criado_at')) return 'Hub_Assigned';
    if (x.includes('onhold') || x.includes('on hold') || x.includes('hold')) return 'OnHold';
    if (x.includes('lmhub_packed')) return 'LMHub_Packed';
    return clean(value);
  }

  function isReceived(status) {
    return ['Hub_Received', 'Return_Hub_Received'].includes(normalizeStatus(status));
  }

  function isAssigned(status) {
    return ['Hub_Assigned', 'Hub_Assigning'].includes(normalizeStatus(status));
  }

  function isSocLH(status) {
    return normalizeStatus(status) === 'SOC_LHTransported';
  }

  function isOnHold(status) {
    return normalizeStatus(status) === 'OnHold';
  }

  function trackingKey(value) {
    return clean(value).toUpperCase();
  }

  function treatmentRecordForRow(row) {
    const key = trackingKey(value(row, 'tracking'));
    return key ? state.treatmentRegistry?.[key] : null;
  }

  function latestTreatmentOf(row, fallback = '') {
    const rowTreatment = clean(row.__txfTratativa || '');
    const record = treatmentRecordForRow(row);
    if (!record) return rowTreatment || clean(fallback);
    const rowMs = registryDateMs(row.__txfTreatmentUpdatedAt);
    const recordMs = registryDateMs(record.updatedAt);
    if (recordMs >= rowMs) {
      if (record.deleted) return '';
      return clean(record.treatment || rowTreatment || fallback);
    }
    return rowTreatment || clean(fallback);
  }

  function latestStatusActionOf(row) {
    const rowAction = clean(row.__txfStatusAction || '');
    const record = treatmentRecordForRow(row);
    if (!record) return rowAction;
    const rowMs = registryDateMs(row.__txfTreatmentUpdatedAt);
    const recordMs = registryDateMs(record.updatedAt);
    if (recordMs >= rowMs) {
      if (record.deleted) return '';
      return clean(record.statusAction || rowAction);
    }
    return rowAction;
  }

  const brOf = row => trackingKey(value(row, 'tracking'));
  const conference = createConference({
    db: supabaseClient, table: CLOUD_TABLE, id: CLOUD_ID, openDb: openLocalStateDb,
    store: LOCAL_DB_STORE, enabled: CLOUD_STATE_ENABLED, rows: () => state.rows,
    brOf, statusOf, html, number, prepare: prepareImportFiles, icons: refreshIcons, active: activeViewId,
    packageFields, actionOf: latestStatusActionOf,
    info: row => ({city:value(row,'city'), manual:latestTreatmentOf(row)}),
    drivers: data => {
      if (data) {
        Object.assign(driverDb, data.directory);
        Object.assign(manualDriverCorrections, data.corrections);
      }
    },
    refresh: () => {
      if (!appStarted) return;
      refreshAvulsoCard();
      if (els.modal.open && state.currentFilter?.avulsos) {
        state.currentRows = filteredRows(state.currentFilter);
        renderModalFilterOptions();
      }
      if (els.modal.open) renderModalRows();
      if (activeViewId() === 'received') renderReceivedMonitor();
      if (activeViewId() === 'soc-lh') renderSocLhMonitor();
      if (activeViewId() === 'hub-assigned') renderHubPage(hubPage);
      renderDamageView();
    }
  });

  function combinedTreatment(row, fallback = '') {
    const automatic = conference.annotate(brOf(row));
    const manual = latestTreatmentOf(row);
    return [automatic, manual && automatic ? 'Tratativa manual: ' + manual : manual || fallback].filter(Boolean).join('\n\n');
  }

  function treatmentOrActionOf(row, fallback = '') {
    return combinedTreatment(row, latestStatusActionOf(row) || clean(fallback));
  }

  function ensureRowIds() {
    state.sourceRows.forEach((row, index) => {
      if (!row.__txfRowId) row.__txfRowId = `txf-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}`;
    });
  }

  function buildDamageRegistryFromRows(rows) {
    return rows.filter(row => row.__txfDamage).reduce((registry, row) => {
      const key = trackingKey(row.tracking || row.__tracking || row.__txfTracking || row.tracking_code || '');
      if (key) {
        registry[key] = {
          tracking: key,
          cep: row.cep || '',
          city: row.city || '',
          bairro: row.bairro || '',
          treatment: latestTreatmentOf(row, 'Avaria registrada'),
          createdAt: row.__txfDamageCreatedAt || ''
        };
      }
      return registry;
    }, {});
  }

  function registerDamage(tracking, lookup, treatment) {
    const key = trackingKey(tracking);
    if (!key) return null;
    state.damageRegistry[key] = {
      tracking: key,
      cep: lookup.cep || '',
      city: lookup.city || '',
      bairro: lookup.bairro || '',
      treatment: treatment || 'Avaria registrada',
      createdAt: new Date(Math.max(Date.now(), registryDateMs(state.damageRegistry[key]?.createdAt) + 1)).toISOString()
    };
    return state.damageRegistry[key];
  }

  function applyDamageRegistryToRows() {
    state.sourceRows.forEach(row => {
      const registryItem = state.damageRegistry[trackingKey(value(row, 'tracking'))];
      if (!registryItem) return;
      if (registryItem.deleted) {
        delete row.__txfDamage;
        delete row.__txfDamageCreatedAt;
        return;
      }
      row.__txfDamage = '1';
      row.__txfDamageCreatedAt = registryItem.createdAt || row.__txfDamageCreatedAt || '';
      if (!row.__txfTratativa) row.__txfTratativa = registryItem.treatment || 'Avaria registrada';
      if (!raw(row, 'cep') && registryItem.cep) row.cep = registryItem.cep;
      if (!raw(row, 'city') && registryItem.city) row.city = registryItem.city;
      if (!raw(row, 'bairro') && registryItem.bairro) row.bairro = registryItem.bairro;
    });
  }

  function rememberTreatment(row, options = {}) {
    const key = trackingKey(value(row, 'tracking'));
    if (!key) return;
    const treatment = clean(row.__txfTratativa || '');
    const statusAction = clean(row.__txfStatusAction || '');
    const statusOverride = row.__txfStatusOverride || '';
    const existing = state.treatmentRegistry[key] || {};
    const deleted = !treatment && !statusAction && !statusOverride;
    const changed = !existing.updatedAt
      || existing.treatment !== treatment
      || existing.statusAction !== statusAction
      || existing.statusOverride !== statusOverride
      || Boolean(existing.deleted) !== deleted;
    const updatedAt = options.forceTouch || changed
      ? new Date().toISOString()
      : (existing.updatedAt || row.__txfTreatmentUpdatedAt || '');

    state.treatmentRegistry[key] = {
      tracking: key,
      treatment: deleted ? '' : treatment,
      statusAction: deleted ? '' : statusAction,
      statusOverride: deleted ? '' : statusOverride,
      deleted,
      updatedAt
    };
    row.__txfTreatmentUpdatedAt = updatedAt;
  }

  function captureTreatmentRegistryFromRows() {
    state.rows.forEach(row => {
      const record = treatmentRecordForRow(row);
      if (record && registryDateMs(record.updatedAt) >= registryDateMs(row.__txfTreatmentUpdatedAt)) return;
      if (row.__txfTratativa || row.__txfStatusAction || row.__txfStatusOverride) rememberTreatment(row);
    });
  }

  function applyTreatmentRegistryToRows() {
    state.sourceRows.forEach(row => {
      const registryItem = state.treatmentRegistry[trackingKey(value(row, 'tracking'))];
      if (!registryItem) return;
      const rowTreatmentMs = registryDateMs(row.__txfTreatmentUpdatedAt);
      const registryTreatmentMs = registryDateMs(registryItem.updatedAt);
      if (rowTreatmentMs > registryTreatmentMs) return;
      const realStatus = normalizeStatus(raw(row, 'status') || row.status || row.__sheet || row.__file);
      if (registryItem.deleted) {
        row.__txfTratativa = '';
        row.__txfStatusAction = '';
        row.__txfStatusOverride = '';
        row.__txfTreatmentUpdatedAt = registryItem.updatedAt || row.__txfTreatmentUpdatedAt || '';
        return;
      }
      if (registryItem.treatment) row.__txfTratativa = registryItem.treatment;
      if (registryItem.statusAction) row.__txfStatusAction = registryItem.statusAction;
      const registryOverride = registryItem.statusAction === 'Criado AT' ? 'Hub_Assigned' : registryItem.statusOverride;
      if (registryOverride && (isReceived(realStatus) || isSocLH(realStatus))) {
        row.__txfStatusOverride = registryOverride;
      }
      row.__txfTreatmentUpdatedAt = registryItem.updatedAt || row.__txfTreatmentUpdatedAt || '';
    });
  }

  function isDamageRow(row) {
    return Boolean(row.__txfDamage);
  }

  function detectColumns(rows) {
    const headers = new Set();
    rows.slice(0, 30).forEach(row => Object.keys(row || {}).forEach(key => headers.add(key)));
    const keys = Array.from(headers);
    return Object.fromEntries(Object.entries(columnHints).map(([type, hints]) => {
      const found = findColumn(keys, type, hints);
      return [type, found || ''];
    }));
  }

  function findColumn(keys, type, hints) {
    const normalized = keys.map(key => ({ key, low: low(key) }));
    if (type === 'cep') {
      const postal = normalized.find(item => item.low === 'postal code');
      if (postal) return postal.key;
    }
    if (type === 'tracking') {
      const slsColumn = normalized.find(item => item.low.includes('sls') && item.low.includes('tracking'));
      if (slsColumn) return slsColumn.key;
    }
    const exact = normalized.find(item => hints.some(hint => item.low === hint));
    if (exact) return exact.key;
    if (type === 'driver') {
      const nameColumn = normalized.find(item => /driver\s*name|nome.*motorista|motorista.*nome/.test(item.low));
      if (nameColumn) return nameColumn.key;
      const generic = normalized.find(item => item.low.includes('driver') && !/id|phone|contract|telefone/.test(item.low));
      return generic?.key || '';
    }
    if (type === 'driverId') {
      const idColumn = normalized.find(item => item.low.includes('driver') && item.low.includes('id'));
      if (idColumn) return idColumn.key;
    }
    const partial = normalized.find(item => hints.some(hint => item.low.includes(hint)));
    return partial?.key || '';
  }

  function detectHeaders(rows) {
    const headers = new Set();
    rows.slice(0, 100).forEach(row => Object.keys(row || {}).forEach(key => {
      if (!key.startsWith('__')) headers.add(key);
    }));
    return Array.from(headers);
  }

  function columnCompleteness(type) {
    if (!state.sourceRows.length) return 0;
    return state.sourceRows.filter(row => clean(value(row, type))).length;
  }

  function columnIssues() {
    const missing = requiredColumns.filter(type => !state.columns[type]);
    const lowCoverage = requiredColumns.filter(type => state.columns[type] && columnCompleteness(type) < Math.max(1, state.sourceRows.length * .65));
    return { missing, lowCoverage };
  }

  function qualityStats() {
    const total = state.rows.length || 0;
    const missingCep = state.rows.filter(row => !cepOf(row)).length;
    const unmappedCep = state.rows.filter(row => {
      const cep = cepOf(row);
      return cep && !cepEntry(cep) && (!raw(row, 'city') || !raw(row, 'bairro'));
    }).length;
    const missingTracking = state.sourceRows.filter(row => !packageKey(row)).length;
    const missingDriver = state.rows.filter(row => value(row, 'driver') === 'Sem driver').length;
    return { total, missingCep, unmappedCep, missingTracking, missingDriver };
  }

  function collectIssues() {
    if (!state.sourceRows.length) {
      state.issues = [];
      return state.issues;
    }
    const issues = [];
    const trackingCounts = new Map();
    state.sourceRows.forEach(row => {
      const key = packageKey(row);
      if (key) bump(trackingCounts, key);
      else issues.push({ type: 'Tracking vazio', title: 'Sem tracking', detail: `Arquivo: ${row.__file || ''}`, filter: null });
    });

    const missingColumns = requiredColumns.filter(type => !state.columns[type]);
    missingColumns.forEach(type => {
      issues.push({
        type: 'Coluna obrigatória',
        title: `${columnLabels[type]} não mapeada`,
        detail: 'Corrija na tela Colunas antes de analisar a operação.',
        filter: null
      });
    });

    state.rows.forEach(row => {
      const tracking = value(row, 'tracking');
      const status = statusOf(row);
      const cep = cepOf(row);
      const city = value(row, 'city');
      const driver = value(row, 'driver');

      const occurrences = trackingCounts.get(packageKey(row));
      if (occurrences > 1) {
        issues.push({ type: 'Tracking duplicado', title: tracking, detail: `${occurrences} ocorrências encontradas`, filter: { tracking } });
      }
      if (!cep) {
        issues.push({ type: 'CEP vazio', title: tracking, detail: `${status} | ${driver}`, filter: { tracking } });
      } else if (!cepEntry(cep) && (!raw(row, 'city') || !raw(row, 'bairro'))) {
        issues.push({ type: 'CEP sem mapa', title: cep, detail: `${tracking} | ${city}`, filter: { tracking } });
      }
      if (value(row, 'driver') === 'Sem driver') {
        issues.push({ type: 'Driver vazio', title: tracking, detail: `${status} | ${city}`, filter: { tracking } });
      }
      if (!statusConfig[status] && !['LMHub_Packed', 'SOC_LHTransported', '(vazio)'].includes(status)) {
        issues.push({ type: 'Status desconhecido', title: status, detail: `${tracking} | ${city}`, filter: { tracking } });
      }
    });

    const seen = new Set();
    state.issues = issues.filter(issue => {
      const key = `${issue.type}|${issue.title}|${issue.detail}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 1000);
    return state.issues;
  }

  function renderQuality() {
    const issues = collectIssues();
    const counts = issues.reduce((acc, issue) => {
      acc[issue.type] = (acc[issue.type] || 0) + 1;
      return acc;
    }, {});
    els.qualityBadge.textContent = issues.length;
    els.qualityBadge.classList.toggle('hidden', !state.sourceRows.length);
    els.qualityOverview.innerHTML = [
      ['Problemas', issues.length],
      ['Tracking duplicado', counts['Tracking duplicado'] || 0],
      ['CEP sem mapa', counts['CEP sem mapa'] || 0],
      ['Status desconhecido', counts['Status desconhecido'] || 0],
      ['Driver vazio', counts['Driver vazio'] || 0]
    ].map(([label, qty]) => `<div class="quality-card"><strong>${number(qty)}</strong><span>${html(label)}</span></div>`).join('');

    els.qualityIssueList.innerHTML = issues.length ? issues.slice(0, 300).map(issue => `
      <button class="issue-item" type="button" ${issue.filter ? `data-open='${html(JSON.stringify({ kind: 'all', tracking: issue.filter.tracking }))}'` : 'data-view-jump="columns"'}>
        <b class="issue-type">${html(issue.type)}</b>
        <span><strong>${html(issue.title)}</strong><span>${html(issue.detail)}</span></span>
        <b class="severity ${issue.type.includes('Coluna') || issue.type.includes('duplicado') ? 'high' : 'normal'}">${issue.filter ? 'Abrir' : 'Ajustar'}</b>
      </button>
    `).join('') : '<div class="issue-item"><b class="issue-type">OK</b><span><strong>Sem problemas críticos</strong><span>Não encontramos inconsistências na importação atual.</span></span><b class="severity good">OK</b></div>';
  }

  function renderColumnReview() {
    const issues = columnIssues();
    const issueCount = issues.missing.length + issues.lowCoverage.length;
    els.columnBadge.textContent = issueCount;
    els.columnBadge.classList.toggle('hidden', !state.sourceRows.length || issueCount === 0);

    if (!state.sourceRows.length) {
      els.columnMapper.innerHTML = '<p class="muted">Importe uma planilha para revisar as colunas.</p>';
      els.columnQuality.innerHTML = '';
      els.previewRows.innerHTML = '<tr><td colspan="7">Aguardando importação.</td></tr>';
      return;
    }

    const options = ['<option value="">Não usar</option>'].concat(
      state.headers.map(header => `<option value="${html(header)}">${html(header)}</option>`)
    ).join('');

    els.columnMapper.innerHTML = Object.keys(columnLabels).map(type => {
      const detected = state.detectedColumns[type] || '';
      const current = state.columns[type] || '';
      const coverage = columnCompleteness(type);
      const tag = requiredColumns.includes(type)
        ? '<span class="column-required">Obrigatória</span>'
        : '<span class="column-optional">Opcional</span>';
      return `
        <div class="column-field">
          <label>${html(columnLabels[type])}${tag}</label>
          <select data-column-type="${html(type)}">
            ${options}
          </select>
          <small>${detected ? `Detectada: ${html(detected)}` : 'Não detectada automaticamente'} | ${number(coverage)} preenchidos</small>
        </div>
      `;
    }).join('');

    els.columnMapper.querySelectorAll('select').forEach(select => {
      select.value = state.columns[select.dataset.columnType] || '';
    });

    const qs = qualityStats();
    els.columnQuality.innerHTML = [
      ['BRs únicas', qs.total],
      ['Sem tracking', qs.missingTracking],
      ['Sem CEP', qs.missingCep],
      ['CEP sem mapa', qs.unmappedCep],
      ['Sem driver', qs.missingDriver]
    ].map(([label, qty]) => `<div class="quality-card"><strong>${number(qty)}</strong><span>${html(label)}</span></div>`).join('');

    els.previewRows.innerHTML = state.rows.slice(0, 12).map(row => `
      <tr>
        <td>${html(value(row, 'tracking'))}</td>
        <td>${statusPill(displayStatusOf(row))}</td>
        <td>${html(cepOf(row))}</td>
        <td>${html(value(row, 'city'))}</td>
        <td>${html(value(row, 'bairro'))}</td>
        <td>${html(value(row, 'driverId'))}</td>
        <td>${html(value(row, 'driver'))}</td>
      </tr>
    `).join('') || '<tr><td colspan="7">Sem linhas para exibir.</td></tr>';
  }

  function renderGlobalFilters() {
    els.filterBar.classList.toggle('hidden', !state.rows.length);
    const statuses = Array.from(new Set(state.rows.map(row => statusOf(row)))).sort();
    const cities = Array.from(new Set(state.rows.map(row => value(row, 'city')))).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const drivers = Array.from(new Set(state.rows.map(row => value(row, 'driver')))).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    fillSelect(els.globalStatusFilter, [['', 'Todos'], ['notDelivered', 'Pendentes']], statuses.map(item => [item, item]), state.filters.status);
    fillSelect(els.globalCityFilter, [['', 'Todas']], cities.map(item => [item, item]), state.filters.city);
    fillSelect(els.globalDriverFilter, [['', 'Todos']], drivers.map(item => [item, item]), state.filters.driver);
  }

  function fillSelect(select, leading, options, selected) {
    const current = selected || '';
    select.innerHTML = leading.concat(options).map(([valueText, label]) => `<option value="${html(valueText)}">${html(label)}</option>`).join('');
    select.value = Array.from(select.options).some(option => option.value === current) ? current : '';
  }

  function selectedCities(monitor) {
    if (Array.isArray(monitor.cities)) return monitor.cities.filter(Boolean);
    return monitor.city ? [monitor.city] : [];
  }

  function pruneSelectedCities(monitor, cityOptions) {
    const allowed = new Set(cityOptions);
    const current = selectedCities(monitor).filter(city => allowed.has(city));
    monitor.cities = current;
    monitor.city = '';
    return current;
  }

  function citySelectionMatches(row, monitor) {
    const cities = selectedCities(monitor);
    return !cities.length || cities.includes(value(row, 'city'));
  }

  function captureMultiSelectRenderState(container) {
    const details = container?.querySelector('details');
    const options = container?.querySelector('.multi-select-options');
    return {
      wasOpen: Boolean(details?.open),
      scrollTop: options?.scrollTop || 0
    };
  }

  function restoreMultiSelectRenderState(container, renderState) {
    if (!container || !renderState?.wasOpen) return;
    const options = container.querySelector('.multi-select-options');
    if (options) options.scrollTop = renderState.scrollTop || 0;
  }

  function renderCityMultiSelect(container, scope, cityOptions, selected) {
    if (!container) return;
    const renderState = captureMultiSelectRenderState(container);
    const selectedSet = new Set(selected);
    const allSelected = selectedSet.size === 0;
    const summary = allSelected
      ? 'Todas'
      : selected.length === 1
        ? selected[0]
        : `${number(selected.length)}${['lh-table','hub-assigned'].includes(scope) ? ' localidades' : ' cidades'} selecionadas`;
    const detail = allSelected ? `${number(cityOptions.length)}${['lh-table','hub-assigned'].includes(scope) ? ' localidades' : ' cidades'}` : 'Filtro ativo';

    container.innerHTML = `
      <details class="multi-select-box"${renderState.wasOpen ? ' open' : ''}>
        <summary>
          <span>${html(summary)}</span>
          <small>${html(detail)}</small>
        </summary>
        <div class="multi-select-options">
          <label class="multi-select-option all">
            <input type="checkbox" data-city-multi-all="${html(scope)}" ${allSelected ? 'checked' : ''}>
            <span>Todas</span>
          </label>
          ${cityOptions.map(city => `
            <label class="multi-select-option">
              <input type="checkbox" data-city-multi="${html(scope)}" value="${html(city)}" ${selectedSet.has(city) ? 'checked' : ''}>
              <span>${html(city)}</span>
            </label>
          `).join('')}
        </div>
      </details>
    `;
    restoreMultiSelectRenderState(container, renderState);
  }

  function selectedBairros(monitor) {
    if (Array.isArray(monitor.bairros)) return monitor.bairros.filter(Boolean);
    return monitor.bairro ? [monitor.bairro] : [];
  }

  function pruneSelectedBairros(monitor, bairroOptions) {
    const allowed = new Set(bairroOptions);
    const current = selectedBairros(monitor).filter(bairro => allowed.has(bairro));
    monitor.bairros = current;
    monitor.bairro = '';
    return current;
  }

  function bairroSelectionMatches(row, monitor) {
    const bairros = selectedBairros(monitor);
    return !bairros.length || bairros.includes(value(row, 'bairro'));
  }

  function renderLhBairroMultiSelect(container, bairroOptions, selected) {
    if (!container) return;
    const renderState = captureMultiSelectRenderState(container);
    const selectedSet = new Set(selected);
    const allSelected = selectedSet.size === 0;
    const summary = allSelected
      ? 'Todos'
      : selected.length === 1
        ? selected[0]
        : `${number(selected.length)} bairros selecionados`;
    const detail = allSelected ? `${number(bairroOptions.length)} bairros` : 'Filtro ativo';

    container.innerHTML = `
      <details class="multi-select-box"${renderState.wasOpen ? ' open' : ''}>
        <summary>
          <span>${html(summary)}</span>
          <small>${html(detail)}</small>
        </summary>
        <div class="multi-select-options">
          <label class="multi-select-option all">
            <input type="checkbox" data-lh-bairro-multi-all ${allSelected ? 'checked' : ''}>
            <span>Todos</span>
          </label>
          ${bairroOptions.map(bairro => `
            <label class="multi-select-option">
              <input type="checkbox" data-lh-bairro-multi value="${html(bairro)}" ${selectedSet.has(bairro) ? 'checked' : ''}>
              <span>${html(bairro)}</span>
            </label>
          `).join('')}
        </div>
      </details>
    `;
    restoreMultiSelectRenderState(container, renderState);
  }

  function monitorForCityMulti(scope) {
    if (scope === 'received') return state.receivedMonitor;
    if (scope === 'soc-lh') return state.socLhMonitor;
    if (scope === 'lh-table') return state.lhTable;
    if (scope === 'hub-assigned') return state.hub;
    return null;
  }

  function renderCityMultiScope(scope) {
    if (scope === 'received') renderReceivedMonitor();
    if (scope === 'soc-lh') renderSocLhMonitor();
    if (scope === 'lh-table') renderLhTable();
    if (scope === 'hub-assigned') renderHub();
  }

  function updateCityMultiSelection(scope, city, checked, all = false) {
    const monitor = monitorForCityMulti(scope);
    if (!monitor) return;
    if (all) {
      monitor.cities = [];
      monitor.city = '';
    } else {
      const selected = new Set(selectedCities(monitor));
      if (checked) selected.add(city);
      else selected.delete(city);
      monitor.cities = Array.from(selected);
      monitor.city = '';
    }
    monitor.bairro = '';
    if (Array.isArray(monitor.bairros)) monitor.bairros = [];
    renderCityMultiScope(scope);
  }

  function updateLhBairroSelection(bairro, checked, all = false) {
    const scope = activeViewId();
    const filters = scope === 'hub-assigned' ? state.hub : state.lhTable;
    const selected = new Set(selectedBairros(filters));
    if (all) selected.clear();
    else if (checked) selected.add(bairro);
    else selected.delete(bairro);
    filters.bairros = Array.from(selected);
    filters.bairro = '';
    renderCityMultiScope(scope);
  }

  function clearFilters() {
    state.filters = { status: '', city: '', driver: '', scope: '' };
  }

  function raw(row, type) {
    const key = state.columns[type];
    return clean((key ? row[key] : '') || row[type] || '');
  }

  function driverIdOf(row) {
    const explicit = driverIdKey(raw(row, 'driverId'));
    if (explicit && explicit !== '0') return explicit;
    const driverRaw = raw(row, 'driver');
    const asId = driverIdKey(driverRaw);
    return driverRecordById(asId) ? asId : '';
  }

  function driverInfo(row) {
    const id = driverIdOf(row);
    const byId = id ? driverRecordById(id) : null;
    const rawDriver = raw(row, 'driver');
    const byName = rawDriver ? driverRecordByName(rawDriver) : null;
    const record = byId || byName || null;
    const driverName = record?.name || (driverRecordById(driverIdKey(rawDriver))?.name) || rawDriver || 'Sem driver';
    return {
      id: record?.id || id || '',
      name: driverName,
      vehicleType: record?.vehicleType || '',
      licensePlate: record?.licensePlate || '',
      city: record?.city || value(row, 'city'),
      known: Boolean(record)
    };
  }

  function hasDriverAssignment(row) {
    const info = driverInfo(row);
    return Boolean(info.id || (info.name && info.name !== 'Sem driver'));
  }

  let geoSources = new WeakMap();
  function trackingContext(sourceOnly=false) {
    if(sourceOnly)return state.sourceRows;
    const entries=[];
    for(const row of state.rows){
      const source=geoSources.get(row)||row;
      const base=sourceLocation(source),cep=sourceCep(source);
      const key=packageKey(row).replace(/\s+/g,'');
      if(/^BR[A-Z0-9]+$/.test(key) && (!cep || cep==='00000000' || base.city==='Sem cidade' ||
          !base.district || !base.neighborhood))entries.push({key,row,base,cep});
    }
    return {source:state.sourceRows,day:exportDay(state.importFiles,importEpochFromId(state.importId)),entries};
  }
  function cepOf(row) {
    const cep=sourceCep(geoSources.get(row) || row);
    return cep && cep!=='00000000' ? cep : locationOf(row).trackingCep || '';
  }

  function sourceCep(row) {
    let digits = clean(raw(row, 'cep')).replace(/\D/g, '');
    if (!digits || /^0+$/.test(digits)) digits = clean(row['Zipcode Name']).replace(/\D/g, '');
    return digits ? digits.padStart(8, '0').slice(-8) : '';
  }

  function locationOf(row) {
    const source=geoSources.get(row) || row;
    return LhGeo.supplement(row,sourceLocation(source),sourceCep(source));
  }

  function sourceLocation(row) {
    const cep = sourceCep(row);
    return LhGeo.locate(row, cep, raw(row, 'city'), raw(row, 'bairro'), state.manualCepRegistry?.[cep]);
  }

  function geoCells(row) {
    const loc = locationOf(row);
    return [loc.city, lhDistrictName(loc) || loc.district || '–', loc.neighborhood || '–', loc.origin]
      .map(v => '<td>' + html(v) + '</td>').join('');
  }

  function value(row, type) {
    if(type==='cep')return cepOf(row)||'Sem CEP';
    if (type === 'city' || type === 'bairro' || type === 'district') return locationOf(row)[type];
    if (type === 'driver') return driverInfo(row).name;
    if (type === 'driverId') return driverInfo(row).id || 'Sem ID';
    const fallbacks = {
      driver: 'Sem driver',
      driverId: 'Sem ID',
      tracking: 'Sem tracking',
      status: '(vazio)',
      cep: 'Sem CEP'
    };
    return raw(row, type) || fallbacks[type] || '';
  }

  // Choose the winning LH row before assigning its operational queue.
  function baseStatusOf(row) {
    if (row.__file === 'Avaria manual') return 'Sem status na LH';
    const override = row.__txfStatusOverride;
    const rawStatus = override && !isReceived(override) ? override : value(row, 'status');
    if (statusCache.has(rawStatus)) return statusCache.get(rawStatus);
    const normalized = normalizeStatus(rawStatus);
    if (statusCache.size < 256) statusCache.set(rawStatus, normalized);
    return normalized;
  }
  const statusCache = new Map();

  function statusOf(row) {
    const status = baseStatusOf(row);
    return isDamageRow(row) && isReceived(status) ? 'Avaria' : status;
  }

  function availableForRoute(row) {
    return !(isDamageRow(row) && isReceived(baseStatusOf(row)));
  }

  function groupKey(parts) {
    return parts.map(part => clean(part).replaceAll('|', '/')).join('|');
  }

  function bump(map, key, amount = 1) {
    map.set(key, (map.get(key) || 0) + amount);
  }

  function rowMatches(row, filter) {
    const status = statusOf(row);
    if (filter.avulsos && !conference.isAvulso(brOf(row))) return false;
    if (filter.tracking && value(row, 'tracking') !== filter.tracking) return false;
    if (filter.kind === 'notDelivered' && status === 'Delivered') return false;
    if (filter.kind === 'Hub_Received' && !isReceived(status)) return false;
    if (filter.kind === 'Hub_Assigned' && !isAssigned(status)) return false;
    if (filter.kind === 'Avaria' && !isDamageRow(row)) return false;
    if (filter.kind && !['all', 'notDelivered', 'Hub_Received', 'Hub_Assigned', 'Avaria'].includes(filter.kind) && status !== filter.kind) return false;
    if (filter.city && (filter.fromLh ? lhPlace(row) : value(row, 'city')) !== filter.city) return false;
    if (filter.bairro && (filter.fromLh ? lhNeighborhood(row) : value(row, 'bairro')) !== filter.bairro) return false;
    if (filter.driver && value(row, 'driver') !== filter.driver) return false;
    if (filter.missingDriver && hasDriverAssignment(row)) return false;
    return true;
  }
  // Operational grouping only: preserve the geographic district on each BR.
  const lhDistrictNames = new Map([
    ['Itabatã','Itabatã'], ['Posto da Mata','Posto da Mata'], ['Guarani','Guarani'],
    ['Nova Lídice','Nova Lídice'], ['Juracitaba','Juracitaba'], ['Taquari','Taquari'],
    ['Juerana','Juerana'], ['Rancho Alegre','Rancho Alegre'],
    ['Santo Antônio / Barcelona','Santo Antônio de Barcelona'],
    ['Argolo','Argolo'], ['Helvécia','Helvécia']
  ].flatMap(([alias,name]) => [[normalizeTextKey(alias),name],[normalizeTextKey(name),name]]));
  function lhDistrictName(loc) {
    return loc.district && lhDistrictNames.get(normalizeTextKey(loc.district));
  }
  function lhDistrictGroup(row) {
    return lhDistrictName(locationOf(row)) || 'Agrupados no município';
  }
  function lhPlace(row) {
    const loc = locationOf(row);
    return lhDistrictName(loc) || loc.city;
  }
  function lhNeighborhood(row) {
    return locationOf(row).neighborhood || 'Sem bairro';
  }
  function lhReferenceMatches(row, mode) {
    if (!mode) return true;
    const loc = locationOf(row);
    if (mode === 'missing') return !loc.neighborhood;
    if (mode === 'spx') return !!loc.spx;
    if (mode === 'tracking') return !!loc.tracking;
    if (mode === 'estimate') return loc.estimate;
    return mode === 'review' ? loc.review : loc.origin === mode;
  }


  function filteredRows(filter) {
    if (filter?.routePlace) return state.rows.filter(row =>
      availableForRoute(row) && lhPlace(row) === filter.routePlace && lhNeighborhood(row) === filter.bairro);
    if (filter?.fromLh) return filteredLhRows(filter.fromHub ? state.hub : state.lhTable).filter(row => rowMatches(row, filter));
    return state.rows.filter(row => globalFilterMatches(row) && rowMatches(row, filter));
  }

  function isTeixeiraCity(city) {
    return removeAccents(city) === 'teixeira de freitas';
  }

  function isInteriorScopeCity(city) {
    const normalizedCity = removeAccents(city);
    return regionRules
      .filter(rule => rule.name !== 'Teixeira urbano')
      .some(rule => rule.cities.some(item => removeAccents(item) === normalizedCity));
  }

  function globalFilterMatches(row) {
    const status = statusOf(row);
    const city = value(row, 'city');
    const driver = value(row, 'driver');
    if (state.filters.status === 'notDelivered' && status === 'Delivered') return false;
    if (state.filters.status && state.filters.status !== 'notDelivered' && status !== state.filters.status) return false;
    if (state.filters.city && city !== state.filters.city) return false;
    if (state.filters.driver && driver !== state.filters.driver) return false;
    if (state.filters.scope === 'teixeira' && !isTeixeiraCity(city)) return false;
    if (state.filters.scope === 'interior' && !isInteriorScopeCity(city)) return false;
    return true;
  }

  function monitorFilterMatches(row) {
    const city = value(row, 'city');
    const driver = value(row, 'driver');
    if (state.filters.city && city !== state.filters.city) return false;
    if (state.filters.driver && driver !== state.filters.driver) return false;
    if (state.filters.scope === 'teixeira' && !isTeixeiraCity(city)) return false;
    if (state.filters.scope === 'interior' && !isInteriorScopeCity(city)) return false;
    return true;
  }

  function visibleRows() {
    return state.rows.filter(globalFilterMatches);
  }

  function rowsByRegion(region) {
    return visibleRows().filter(row => statusOf(row) !== 'Delivered' && regionOf(value(row, 'city')) === region);
  }

  function statusPill(status) {
    const key = statusConfig[status] ? status : 'Other';
    return `<span class="status-pill ${statusConfig[key].className}">${html(statusConfig[key].label || status)}</span>`;
  }

  function displayStatusOf(row) {
    return statusOf(row);
  }

  function summarize() {
    state.stats = summarizeRows(visibleRows());
    return state.stats;
  }

  function summarizeRows(sourceRows) {
    const stats = {
      total: sourceRows.length,
      delivered: 0,
      delivering: 0,
      received: 0,
      assigned: 0,
      socLH: 0,
      hold: 0,
      damage: 0,
      byReceived: new Map(),
      byAssigned: new Map(),
      byAssignedCity: new Map(),
      byAssignedPlace: new Map(),
      byAssignedTxfNeighborhood: new Map(),
      byAssignedDriver: new Map(),
      byAssignedNoDriver: new Map(),
      byCityStatus: new Map(),
      byCity: new Map(),
      byDeliveredCity: new Map(),
      byCityPending: new Map(),
      byRegion: new Map(),
      holdDrivers: new Map(),
      byDriver: new Map()
    };

    sourceRows.forEach(row => {
      const status = statusOf(row);
      const city = value(row, 'city');
      const bairro = value(row, 'bairro');
      const driver = value(row, 'driver');
      const cityBairro = groupKey([city, bairro]);
      const pending = status !== 'Delivered';
      const region = regionOf(city);
      if (isDamageRow(row)) stats.damage += 1;

      if (status === 'Delivered') {
        stats.delivered += 1;
        bump(stats.byDeliveredCity, city);
      }
      if (status === 'Delivering') stats.delivering += 1;
      if (status === 'SOC_LHTransported') stats.socLH += 1;
      if (status === 'OnHold') {
        stats.hold += 1;
        const info = driverInfo(row);
        const id = info.id === '0' ? '' : info.id;
        const name = /^(?:sem driver|sem entregador|n\/a|-+|0)$/i.test(driver) ? '' : driver.replace(/\s+/g, ' ');
        const key = id ? 'id:' + id : 'name:' + normalizeTextKey(name);
        const entry = stats.holdDrivers.get(key) || { id, name, count: 0 };
        if (!entry.name && name) entry.name = name;
        entry.count++;
        stats.holdDrivers.set(key, entry);
      }
      if (isReceived(status)) {
        stats.received += 1;
        bump(stats.byReceived, cityBairro);
      }
      if (isAssigned(status)) {
        stats.assigned += 1;
        bump(stats.byAssigned, cityBairro);
        bump(stats.byAssignedCity, city);
        const place = lhPlace(row) || 'Sem cidade';
        if (normalizeTextKey(place) === 'TEIXEIRA DE FREITAS') {
          bump(stats.byAssignedPlace, 'Teixeira de Freitas');
          const name = clean(lhNeighborhood(row)).replace(/\s+/g, ' ') || 'Sem bairro';
          const key = normalizeTextKey(name);
          const neighborhoods = stats.byAssignedTxfNeighborhood;
          if (!neighborhoods.has(key)) neighborhoods.set(key, { name, count: 0 });
          neighborhoods.get(key).count++;
        } else {
          bump(stats.byAssignedPlace, place);
        }
        const driver = driverInfo(row);
        if (hasDriverAssignment(row)) {
          const driverKey = groupKey([driver.id || 'Sem ID', driver.name, driver.vehicleType || '-', driver.city || city]);
          if (!stats.byAssignedDriver.has(driverKey)) {
            stats.byAssignedDriver.set(driverKey, { ...driver, total: 0 });
          }
          stats.byAssignedDriver.get(driverKey).total += 1;
        } else {
          bump(stats.byAssignedNoDriver, cityBairro);
        }
      }

      bump(stats.byCityStatus, groupKey([status, city, bairro]));
      bump(stats.byCity, city);
      if (pending) bump(stats.byCityPending, city);
      if (!stats.byRegion.has(region)) {
        stats.byRegion.set(region, { total: 0, delivered: 0, pending: 0, received: 0, assigned: 0, delivering: 0, socLH: 0, hold: 0, cities: new Map() });
      }
      const regionData = stats.byRegion.get(region);
      regionData.total += 1;
      if (status === 'Delivered') regionData.delivered += 1;
      if (pending) regionData.pending += 1;
      if (isReceived(status)) regionData.received += 1;
      if (isAssigned(status)) regionData.assigned += 1;
      if (status === 'Delivering') regionData.delivering += 1;
      if (status === 'SOC_LHTransported') regionData.socLH += 1;
      if (status === 'OnHold') regionData.hold += 1;
      bump(regionData.cities, city);

      if (!stats.byDriver.has(driver)) {
        stats.byDriver.set(driver, { Delivered: 0, Delivering: 0, SOC_LH: 0, Received: 0, Assigned: 0, OnHold: 0, total: 0 });
      }
      const bucket = stats.byDriver.get(driver);
      if (status === 'Delivered') bucket.Delivered += 1;
      if (status === 'Delivering') bucket.Delivering += 1;
      if (status === 'SOC_LHTransported') bucket.SOC_LH += 1;
      if (isReceived(status)) bucket.Received += 1;
      if (isAssigned(status)) bucket.Assigned += 1;
      if (status === 'OnHold') bucket.OnHold += 1;
      bucket.total += 1;
    });

    return stats;
  }

  function regionOf(city) {
    const normalizedCity = removeAccents(city);
    const found = regionRules.find(rule => rule.cities.some(item => removeAccents(item) === normalizedCity));
    return found ? found.name : 'Outras cidades';
  }

  function removeAccents(value) {
    return low(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  const avulsoFilter = {kind:'Hub_Received', avulsos:true};

  function refreshAvulsoCard() {
    const counter = document.getElementById('avCount');
    if (counter) counter.textContent = number(filteredRows(avulsoFilter).length);
  }

  function renderKpis(stats) {
    const items = [
      ['Total', stats.total, 'Todos os pacotes', 'all'],
      ['Delivered', stats.delivered, percent(stats.delivered, stats.total), 'Delivered'],
      ['Received', stats.received, 'Aguardando avanço', 'Hub_Received'],
      ['Assigned', stats.assigned, 'Atribuídos no hub', 'Hub_Assigned'],
      ['Delivering', stats.delivering, 'Em rota', 'Delivering'],
      ['SOC LH', stats.socLH, 'Transportado no line haul', 'SOC_LHTransported'],
      ['OnHold', stats.hold, percent(stats.hold, stats.total), 'OnHold'],
      ['Avarias', stats.damage, 'BRs com avaria no dia', 'Avaria']
    ];
    els.kpis.innerHTML = items.map(([label, qty, hint, filter]) => `
      <article class="kpi">
        <button type="button" data-filter="${html(filter)}">
          <span>${html(label)}</span>
          <strong>${number(qty)}</strong>
          <small>${html(hint)}</small>
        </button>
      </article>
    `).join('') + `<article class="kpi"><button type="button" data-open='${html(JSON.stringify(avulsoFilter))}'><span>Avulsos</span><strong id="avCount"></strong><small>Somente Received</small></button></article>`;
    refreshAvulsoCard();
  }

  function renderGoals(stats) {
    const sla = percentNumber(stats.delivered, stats.total);
    const ds = sla;
    const needSla = Math.max(Math.ceil(stats.total * .995) - stats.delivered, 0);
    const needDs = Math.max(Math.ceil(stats.total * .98) - stats.delivered, 0);
    const pending = Math.max(stats.total - stats.delivered, 0);
    const hoursLeft = operationalHoursLeft();
    const requiredNow = Math.max(needSla, needDs);
    const perHour = hoursLeft ? Math.ceil(requiredNow / hoursLeft) : requiredNow;

    updateRing(els.slaRing, els.slaPct, sla, sla >= 99.5);
    updateRing(els.dsRing, els.dsPct, ds, ds >= 98);

    els.slaTitle.textContent = sla >= 99.5 ? 'SLA batido' : `${number(needSla)} pacotes faltando`;
    els.slaText.textContent = `${percent(stats.delivered, stats.total)} entregue de ${number(stats.total)} pacotes.`;
    els.dsTitle.textContent = ds >= 98 ? 'DS batido' : `${number(needDs)} pacotes faltando`;
    els.dsText.textContent = `${percent(stats.delivered, stats.total)} entregue de ${number(stats.total)} pacotes.`;

    els.targetPace.innerHTML = [
      ['Pendentes totais', pending, 'Pacotes ainda não finalizados'],
      ['Faltam para SLA', needSla, 'Meta oficial de 99,5%'],
      ['Faltam para DS', needDs, 'Meta oficial de 98%'],
      ['Ritmo sugerido', perHour, `${number(hoursLeft)} ${plural(hoursLeft, 'hora operacional restante', 'horas operacionais restantes')} hoje`]
    ].map(([label, qty, note]) => `
      <div class="metric-row">
        <span><strong>${html(label)}</strong><span>${html(note)}</span></span>
        <b class="metric-value">${number(qty)}</b>
      </div>
    `).join('');

    const topPending = Array.from(stats.byCityPending.entries()).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const levers = [
      ['Atacar OnHold', stats.hold, 'Maior risco de travar SLA e DS', 'OnHold'],
      ['Avançar Received', stats.received, 'Transforma fila parada em ação de hub', 'Hub_Received'],
      ['Acompanhar Delivering', stats.delivering, 'Confirma o que já está em rota', 'Delivering']
    ].filter(item => item[1] > 0);
    if (topPending.length) {
      levers.push([`Top cidade: ${topPending[0][0]}`, topPending[0][1], 'Maior concentração de pendentes', 'notDelivered']);
    }
    els.targetLevers.innerHTML = levers.length ? levers.map(([label, qty, note, filter]) => `
      <button class="metric-row" type="button" data-filter="${html(filter)}">
        <span><strong>${html(label)}</strong><span>${html(note)}</span></span>
        <b class="metric-value">${number(qty)}</b>
      </button>
    `).join('') : '<div class="metric-row"><span><strong>Sem alavancas pendentes</strong><span>Importe dados ou confira colunas para validar.</span></span><b class="metric-value">0</b></div>';

    state.summary = [
      'RESUMO EXECUTIVO - TORRE DE CONTROLE TXF',
      '',
      `Total importado: ${number(stats.total)}`,
      `Delivered: ${number(stats.delivered)}`,
      `SLA atual: ${percent(stats.delivered, stats.total)} | Meta: 99,5%`,
      `DS atual: ${percent(stats.delivered, stats.total)} | Meta: 98%`,
      `Faltam para SLA: ${number(needSla)}`,
      `Faltam para DS: ${number(needDs)}`,
      `Received: ${number(stats.received)}`,
      `Hub Assigned: ${number(stats.assigned)}`,
      `Delivering: ${number(stats.delivering)}`,
      `SOC LH: ${number(stats.socLH)}`,
      `OnHold: ${number(stats.hold)}`,
      `Ritmo sugerido: ${number(perHour)} ${plural(perHour, 'pacote/hora', 'pacotes/hora')} por ${number(hoursLeft)} ${plural(hoursLeft, 'hora operacional restante', 'horas operacionais restantes')}`,
      '',
      'Prioridade: tratar OnHold, Received e Assigned nas cidades com maior volume.',
      ...topPending.map(([city, qty], index) => `${index + 1}. ${city}: ${number(qty)} pendentes`)
    ].join('\n');
  }

  function operationalHoursLeft() {
    const now = new Date();
    const end = new Date(now);
    end.setHours(18, 0, 0, 0);
    if (now >= end) return 1;
    return Math.max(1, Math.ceil((end - now) / 3600000));
  }

  function updateRing(ring, label, value, done) {
    const capped = Math.min(value, 100);
    const color = done ? 'var(--green)' : 'var(--orange)';
    ring.style.background = `conic-gradient(${color} 0 ${capped}%, var(--surface-3) ${capped}% 100%)`;
    label.textContent = `${value.toFixed(2).replace('.', ',')}%`;
  }

  function renderPriority(stats) {
    const rows = [
      ['OnHold', stats.hold, 'Pacotes precisam de tratativa operacional', 'critical', 'OnHold'],
      ['Received', stats.received, 'Pacotes aguardando avanço de status', 'high', 'Hub_Received'],
      ['Assigned', stats.assigned, 'Pacotes atribuídos ou em separação', 'normal', 'Hub_Assigned'],
      ['Delivering', stats.delivering, 'Pacotes em rota para acompanhar', 'normal', 'Delivering'],
      ['SOC LH', stats.socLH, 'Pacotes transportados no line haul', 'normal', 'SOC_LHTransported']
    ].filter(item => item[1] > 0);

    els.priorityList.innerHTML = rows.length ? rows.map(([title, qty, desc, severity, filter]) => `
      <button class="list-row" type="button" data-filter="${filter}">
        <span><strong>${html(title)}: ${number(qty)}</strong><span>${html(desc)}</span></span>
        <b class="severity ${severity}">${severityLabel(severity)}</b>
      </button>
    `).join('') : `<div class="list-row"><span><strong>Nenhuma pendência crítica</strong><span>Importe ou confira os arquivos para validar a operação.</span></span><b class="severity good">OK</b></div>`;

    els.missionBadge.textContent = rows.length;
    els.missionList.innerHTML = rows.length ? rows.map(([title, qty, desc, severity, filter]) => `
      <button class="list-row" type="button" data-filter="${filter}">
        <span><strong>${html(title)}</strong><span>${number(qty)} pacotes. ${html(desc)}.</span></span>
        <b class="severity ${severity}">${severityLabel(severity)}</b>
      </button>
    `).join('') : '<div class="list-row"><span><strong>Operação sem fila crítica</strong><span>Não há itens pendentes após a importação atual.</span></span><b class="severity good">OK</b></div>';
  }

  function severityLabel(severity) {
    return { critical: 'Crítico', high: 'Alto', normal: 'Monitorar', good: 'OK' }[severity] || 'Info';
  }

  function detailTitle(kind) {
    return {
      all: 'Todos os pacotes',
      notDelivered: 'Pendentes',
      Delivered: 'Delivered',
      Delivering: 'Delivering',
      SOC_LHTransported: 'SOC LH',
      Hub_Received: 'Received - tratativa',
      Hub_Assigned: 'Hub Assigned',
      OnHold: 'OnHold',
      Avaria: 'Avarias do dia'
    }[kind] || `Detalhes: ${kind}`;
  }

  function renderCityRadar(stats) {
    renderCityBars(els.cityRadar, stats.byDeliveredCity, 'Delivered', 'Nenhuma BR entregue identificada por cidade.');
    renderCityBars(els.assignedRadar, stats.byAssignedCity, 'Hub_Assigned', 'Nenhuma BR em Hub Assigned.');
  }

  function renderCityBars(target, sourceMap, kind, emptyText) {
    const cities = Array.from(sourceMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12);
    const max = Math.max(...cities.map(item => item[1]), 1);
    target.innerHTML = cities.length ? cities.map(([city, qty]) => `
      <button class="city-line" type="button" data-city="${html(city)}" data-city-kind="${html(kind)}">
        <strong>${html(city)}</strong>
        <span>${number(qty)}</span>
        <div class="bar"><span style="width:${Math.max(4, qty / max * 100)}%"></span></div>
      </button>
    `).join('') : `<p class="muted">${html(emptyText)}</p>`;
  }

  function renderOperationMap(stats) {
    const regions = Array.from(stats.byRegion.entries()).map(([name, data]) => ({
      name,
      ...data,
      score: data.hold * 5 + data.received * 3 + data.assigned * 2 + data.delivering
    })).sort((a, b) => b.score - a.score || b.pending - a.pending);

    state.mapSummary = regions.map(region => {
      const topCities = Array.from(region.cities.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4);
      return `${region.name}: ${number(region.pending)} pendentes | OnHold ${number(region.hold)} | Received ${number(region.received)} | Assigned ${number(region.assigned)} | Top: ${topCities.map(([city, qty]) => `${city} (${number(qty)})`).join(', ')}`;
    }).join('\n');

    els.operationMap.innerHTML = regions.length ? regions.map(region => {
      const topCities = Array.from(region.cities.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
      const riskClass = region.score >= 20 || region.hold > 0 ? ' hot' : '';
      const priority = priorityLabel(region);
      return `
        <article class="region-card${riskClass}">
          <div class="region-title">
            <strong>${html(region.name)}</strong>
            <span class="region-score ${html(priority.className)}">${html(priority.label)}</span>
          </div>
          <div class="region-stats">
            <span><b>${number(region.pending)}</b>Pendentes</span>
            <span><b>${number(region.hold)}</b>OnHold</span>
            <span><b>${number(region.received)}</b>Received</span>
            <span><b>${number(region.assigned)}</b>Assigned</span>
          </div>
          <div class="city-chips">
            ${topCities.map(([city, qty]) => `<button class="city-chip" type="button" data-city="${html(city)}">${html(city)} ${number(qty)}</button>`).join('')}
          </div>
          <button class="mini-button" data-region="${html(region.name)}">Abrir pendentes da região</button>
        </article>
      `;
    }).join('') : '<p class="muted">Importe os dados para gerar o mapa operacional.</p>';
  }

  function priorityLabel(region) {
    if (region.hold > 0 || region.score >= 80 || region.pending >= 100) {
      return { label: 'Prioridade alta', className: 'high' };
    }
    if (region.score >= 25 || region.pending >= 30) {
      return { label: 'Prioridade média', className: 'medium' };
    }
    return { label: 'Prioridade baixa', className: 'low' };
  }

  // Imported files have no reliable event timestamp. Resolve conflicts before
  // applying filters; equal stages use the last occurrence in the import.
  const packageStage = new Map([
    ['SOC_LHTransported', 1], ['Hub_Received', 2], ['Return_Hub_Received', 2],
    ['Hub_Assigning', 3], ['Hub_Assigned', 4], ['Delivering', 5],
    ['OnHold', 6], ['Delivered', 7]
  ]);

  function packageKey(row) {
    const key = trackingKey(raw(row, 'tracking'));
    return key === 'SEM TRACKING' ? '' : key;
  }

  // Do not combine coordinates or neighborhoods from conflicting addresses.
  function preferLocation(winner, other) {
    const a = sourceLocation(winner);
    const b = sourceLocation(other);
    if (a.city === 'Sem cidade' && b.city !== 'Sem cidade') return other;
    if (a.city !== b.city || (a.district && a.district !== b.district)) return winner;
    const cep = sourceCep(winner);
    if (cep && cep !== sourceCep(other)) return winner;
    if (!a.neighborhood && b.neighborhood && !b.review) return other;
    if (!a.district && !a.neighborhood && b.district) return other;
    if (!cep && sourceCep(other) && a.neighborhood === b.neighborhood) return other;
    return winner;
  }

  // All views use these original row references. The full input remains available
  // for remapping, quality diagnostics and cloud persistence.
  function rebuildPackages() {
    const selected = new Map();
    geoSources = new WeakMap();
    for (const row of state.sourceRows) {
      const key = packageKey(row);
      if (!key) continue;
      const previous = selected.get(key);
      if (!previous) {
        selected.set(key, row);
        continue;
      }
      const replace = (packageStage.get(baseStatusOf(row)) || 0) >= (packageStage.get(baseStatusOf(previous)) || 0);
      const winner = replace ? row : previous;
      const priorGeo = geoSources.get(previous) || previous;
      const location = replace ? preferLocation(row, priorGeo) : preferLocation(priorGeo, row);
      if (location !== winner) geoSources.set(winner, location);
      selected.set(key, winner);
    }
    state.rows = Array.from(selected.values());
  }

  function renderManager(stats = summarizeRows(visibleRows())) {
    const snapshot = createSnapshot(stats);
    const previous = previousSnapshot()?.managerUnique;
    const actionItems = buildActionItems(stats, snapshot);
    state.actionPlanText = actionItems.map((item, index) => `${index + 1}. ${item.title} - ${item.detail}`).join('\n');
    state.managerText = buildManagerText(snapshot, stats);

    els.managerSummary.value = state.managerText;
    renderComparison(snapshot, previous);
    els.actionPlan.innerHTML = actionItems.length ? actionItems.map((item, index) => `
      <button class="action-item" type="button" ${item.city ? `data-open='${html(JSON.stringify({ kind: 'notDelivered', city: item.city }))}'` : `data-filter="${html(item.filter)}"`}>
        <b class="action-index">${index + 1}</b>
        <span><strong>${html(item.title)}</strong><span>${html(item.detail)}</span></span>
        <b class="severity ${html(item.severity)}">${html(severityLabel(item.severity))}</b>
      </button>
    `).join('') : '<div class="action-item"><b class="action-index">OK</b><span><strong>Sem plano crítico</strong><span>Importe os dados para gerar prioridades.</span></span><b class="severity good">OK</b></div>';
  }

  function refreshManagerSummaryNow() {
    applyTreatmentRegistryToRows();
    if (!state.rows.length || !els.managerSummary) return;
    renderManager();
  }

  function scheduleManagerSummaryRefresh(delay = 180) {
    if (!state.rows.length) return;
    window.clearTimeout(managerRefreshTimer);
    managerRefreshTimer = window.setTimeout(() => {
      managerRefreshTimer = null;
      refreshManagerSummaryNow();
    }, delay);
  }

  function buildActionItems(stats, snapshot) {
    const items = [];
    if (stats.hold > 0) {
      items.push({
        title: `Tratar OnHold (${number(stats.hold)})`,
        detail: 'Prioridade máxima: remover bloqueios antes de atacar volume.',
        filter: 'OnHold',
        severity: 'critical'
      });
    }
    if (stats.received > 0) {
      items.push({
        title: `Avançar Received (${number(stats.received)})`,
        detail: 'Separar por cidade/bairro e transformar fila parada em avanço operacional.',
        filter: 'Hub_Received',
        severity: 'high'
      });
    }
    if (stats.assigned > 0) {
      items.push({
        title: `Conferir Assigned (${number(stats.assigned)})`,
        detail: 'Validar atribuição, separação e próximos passos no hub.',
        filter: 'Hub_Assigned',
        severity: 'normal'
      });
    }
    if (stats.delivering > 0) {
      items.push({
        title: `Monitorar Delivering (${number(stats.delivering)})`,
        detail: 'Acompanhar retorno de rota para converter em Delivered.',
        filter: 'Delivering',
        severity: 'normal'
      });
    }
    if (stats.socLH > 0) {
      items.push({
        title: `Acompanhar SOC LH (${number(stats.socLH)})`,
        detail: 'Pacotes transportados no line haul para seguir o avanço até rota ou baixa.',
        filter: 'SOC_LHTransported',
        severity: 'normal'
      });
    }
    snapshot.topCities.slice(0, 2).forEach(([city, qty]) => {
      items.push({
        title: `Focar ${city}`,
        detail: `${number(qty)} ${plural(qty, 'pendente concentrado', 'pendentes concentrados')} na cidade.`,
        filter: 'notDelivered',
        city,
        severity: qty >= 10 ? 'high' : 'normal'
      });
    });
    return items.slice(0, 6);
  }

  function buildManagerText(snapshot, stats) {
    const date = new Date(snapshot.date);
    const zone = { timeZone: 'America/Sao_Paulo' };
    const qty = count => `${number(count)} ${plural(count, 'BR', 'BRs')}`;
    const rankedLines = entries => entries
      .sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b, 'pt-BR'))
      .map(([place, count]) => `• ${place}: ${qty(count)}`);
    const places = rankedLines([...stats.byAssignedPlace]);
    const drivers = [...stats.holdDrivers.values()];
    const names = new Map();
    for (const {name} of drivers) bump(names, normalizeTextKey(name));
    const holdLines = rankedLines(drivers.filter(d => d.name || d.id).map(({name,id,count}) => {
      if (!name) return [`ID ${id}`, count];
      const suffix = names.get(normalizeTextKey(name)) > 1 ? ` (${id ? 'ID ' + id : 'sem ID'})` : '';
      return [name + suffix, count];
    }));
    const unknown = drivers.find(d => !d.name && !d.id);
    if (unknown) holdLines.push(`• Sem entregador identificado: ${qty(unknown.count)}`);
    const neighborhoods = rankedLines(Array.from(stats.byAssignedTxfNeighborhood.values(),
      ({name, count}) => [name, count]));
    const deliveredPct = snapshot.total ? ` (${snapshot.sla.toFixed(2).replace('.', ',')}% do total)` : '';

    return [
      `📊 EXPECTATIVA DO DIA — ${date.toLocaleDateString('pt-BR', zone)}`,
      `🕒 Atualizado às ${date.toLocaleTimeString('pt-BR', zone)}`,
      '',
      '🎯 INDICADORES OPERACIONAIS',
      `🚚 SOC LH: ${qty(snapshot.socLH)}`,
      `⚠️ Avarias: ${qty(stats.damage)}`,
      `🛵 Delivering (em rota): ${qty(snapshot.delivering)}`,
      `🧭 Hub Atribuído: ${qty(snapshot.assigned)}`,
      `📦 Hub Received: ${qty(snapshot.received)}`,
      '',
      '📍 HUB ATRIBUÍDO POR CIDADE OU DISTRITO',
      ...(places.length ? places : ['Nenhum pacote atribuído.']),
      ...(neighborhoods.length ? ['', '🏘️ TEIXEIRA DE FREITAS — ATRIBUÍDOS POR BAIRRO', ...neighborhoods] : []),
      '',
      `✅ Delivered: ${qty(snapshot.delivered)}${deliveredPct}`,
      `⛔ On Hold: ${qty(snapshot.hold)}`,
      ...(holdLines.length ? ['', '🛵 ON HOLD POR ENTREGADOR', ...holdLines] : [])
    ].join('\n');
  }

  function renderComparison(snapshot, previous) {
    const rows = [
      ['Total', snapshot.total, deltaValue(snapshot, previous, 'total')],
      ['Delivered', snapshot.delivered, deltaValue(snapshot, previous, 'delivered')],
      ['Pendentes', snapshot.pending, deltaValue(snapshot, previous, 'pending')],
      ['Received', snapshot.received, deltaValue(snapshot, previous, 'received')],
      ['Assigned', snapshot.assigned, deltaValue(snapshot, previous, 'assigned')],
      ['SOC LH', snapshot.socLH, deltaValue(snapshot, previous, 'socLH')],
      ['OnHold', snapshot.hold, deltaValue(snapshot, previous, 'hold')],
      ['SLA', snapshot.sla, previous ? snapshot.sla - previous.sla : null, 'p.p.']
    ];
    els.comparisonCards.innerHTML = rows.map(([label, value, delta, suffix]) => {
      const cls = comparisonTone(label, delta);
      const displayValue = label === 'SLA' ? `${value.toFixed(2).replace('.', ',')}%` : number(value);
      return `
        <div class="comparison-card">
          <span><strong>${html(label)}</strong><span>Atual: ${html(displayValue)}</span></span>
          <b class="delta ${cls}">${html(signed(delta, suffix ? ` ${suffix}` : ''))}</b>
        </div>
      `;
    }).join('');
  }

  function comparisonTone(label, delta) {
    if (delta === null || delta === undefined || delta === 0) return 'flat';
    const higherIsGood = ['Delivered', 'SLA'].includes(label);
    return (delta > 0 && higherIsGood) || (delta < 0 && !higherIsGood) ? 'up' : 'down';
  }

  function criticalMetrics() {
    return [
      { key: 'received', label: 'Received' },
      { key: 'assigned', label: 'Assigned' },
      { key: 'socLH', label: 'SOC LH' },
      { key: 'hold', label: 'OnHold' }
    ];
  }

  function uniqueHistory() {
    return state.history.filter(item => item.managerUnique).map(item => ({
      ...item, ...item.managerUnique, delivering: item.managerUnique.delivering
    }));
  }

  function renderHistoryInsights(history) {
    if (!history.length) {
      els.historyEvolution.innerHTML = '<p class="muted">Salve ao menos uma importação para acompanhar evolução.</p>';
      els.historyCityChanges.innerHTML = '<p class="muted">Com duas importações, o painel mostra cidades que melhoraram ou pioraram.</p>';
      return;
    }

    const timeline = history.slice(0, 8).reverse();
    els.historyEvolution.innerHTML = criticalMetrics().map(metric => {
      const values = timeline.map(item => Number(item[metric.key] || 0));
      const max = Math.max(...values, 1);
      const latest = Number(history[0]?.[metric.key] || 0);
      const previous = history[1] ? Number(history[1][metric.key] || 0) : null;
      const delta = previous === null ? null : latest - previous;
      const tone = delta === null || delta === 0 ? 'flat' : delta < 0 ? 'up' : 'down';
      return `
        <article class="evolution-card">
          <div class="evolution-title">
            <span>${html(metric.label)}</span>
            <strong>${number(latest)}</strong>
            <b class="delta ${tone}">${html(signed(delta))}</b>
          </div>
          <div class="spark-bars" aria-label="Evolução de ${html(metric.label)}">
            ${values.map(value => `<span style="height:${Math.max(8, value / max * 52)}px" title="${number(value)}"></span>`).join('')}
          </div>
        </article>
      `;
    }).join('');

    const cities = history.filter(item => item.delivering != null);
    renderCityChanges(cities[0], cities[1]);
  }

  function cityCriticalMap(snapshot) {
    return new Map((snapshot?.cityCritical || []).map(item => [item.city, {
      ...item,
      critical: Number(item.critical ?? criticalScore(item)),
      pending: Number(item.pending || 0),
      received: Number(item.received || 0),
      assigned: Number(item.assigned || 0),
      socLH: Number(item.socLH || 0),
      hold: Number(item.hold || 0)
    }]));
  }

  function renderCityChanges(current, previous) {
    if (!current || !previous) {
      els.historyCityChanges.innerHTML = '<p class="muted">Salve uma segunda importação para comparar cidades.</p>';
      return;
    }

    const currentMap = cityCriticalMap(current);
    const previousMap = cityCriticalMap(previous);
    const cityNames = new Set([...currentMap.keys(), ...previousMap.keys()]);
    const changes = Array.from(cityNames).map(city => {
      const now = currentMap.get(city) || { city, critical: 0, pending: 0, received: 0, assigned: 0, socLH: 0, hold: 0 };
      const before = previousMap.get(city) || { critical: 0, pending: 0 };
      return {
        ...now,
        delta: Number(now.critical || 0) - Number(before.critical || 0),
        pendingDelta: Number(now.pending || 0) - Number(before.pending || 0)
      };
    }).filter(item => item.delta !== 0 || item.pendingDelta !== 0);

    const worse = changes.filter(item => item.delta > 0 || (item.delta === 0 && item.pendingDelta > 0))
      .sort((a, b) => b.delta - a.delta || b.pendingDelta - a.pendingDelta)
      .slice(0, 6);
    const better = changes.filter(item => item.delta < 0 || (item.delta === 0 && item.pendingDelta < 0))
      .sort((a, b) => a.delta - b.delta || a.pendingDelta - b.pendingDelta)
      .slice(0, 6);

    els.historyCityChanges.innerHTML = `
      <div class="city-change-column">
        <h5>Pioraram</h5>
        ${renderCityChangeList(worse, 'down')}
      </div>
      <div class="city-change-column">
        <h5>Melhoraram</h5>
        ${renderCityChangeList(better, 'up')}
      </div>
    `;
  }

  function renderCityChangeList(items, tone) {
    return items.length ? items.map(item => `
      <button class="city-change ${tone}" type="button" data-open='${html(JSON.stringify({ kind: 'notDelivered', city: item.city }))}'>
        <span>
          <strong>${html(item.city)}</strong>
          <small>R ${number(item.received)} | A ${number(item.assigned)} | SOC ${number(item.socLH)} | OH ${number(item.hold)}</small>
        </span>
        <b>${signed(item.delta)}</b>
      </button>
    `).join('') : '<div class="city-change empty"><span><strong>Nenhuma cidade</strong><small>Sem variação relevante.</small></span><b>0</b></div>';
  }

  function renderHistory() {
    const history = uniqueHistory();
    renderHistoryInsights(history);
    if (!state.history.length) {
      els.historyList.innerHTML = '<div class="history-item"><strong>Nenhuma importação salva</strong><span>Aplique o mapeamento de colunas para salvar o primeiro histórico.</span></div>';
      return;
    }
    const legacy = state.history.length - history.length;
    els.historyList.innerHTML = (legacy ? `<p class="muted">Importações anteriores sem contagem por BR, fora do comparativo e da exportação: ${number(legacy)}.</p>` : '') + history.map(item => `
      <div class="history-item">
        <span><strong>${new Date(item.date).toLocaleString('pt-BR')}</strong><span>${html(item.files.join(', ') || 'sem nome')}</span></span>
        <span class="history-stat"><b>${number(item.total)}</b><small>Total</small></span>
        <span class="history-stat"><b>${number(item.delivered)}</b><small>Delivered</small></span>
        <span class="history-stat"><b>${number(item.pending)}</b><small>Pendentes</small></span>
        <span class="history-stat"><b>${number(item.received)}</b><small>Received</small></span>
        <span class="history-stat"><b>${number(item.assigned)}</b><small>Assigned</small></span>
        <span class="history-stat"><b>${number(item.socLH)}</b><small>SOC LH</small></span>
        <span class="history-stat"><b>${number(item.hold)}</b><small>OnHold</small></span>
      </div>
    `).join('');
  }

  function mapRows(map, statusFilter) {
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]).map(([key, qty]) => {
      const [city, bairro] = key.split('|');
      return `<tr class="clickable">
        <td>${html(city)}</td>
        <td>${html(bairro)}</td>
        <td>${number(qty)}</td>
        <td><button class="mini-button" data-open='${html(JSON.stringify({ kind: statusFilter, city, bairro }))}'>Abrir</button></td>
      </tr>`;
    }).join('') || '<tr><td colspan="4">Nenhum pacote.</td></tr>';
  }

  function receivedMonitorRows() {
    return state.rows.filter(row => monitorFilterMatches(row) && isReceived(statusOf(row)));
  }

  function renderReceivedMonitor() {
    applyTreatmentRegistryToRows();
    const rows = receivedMonitorRows();
    const cityOptions = Array.from(new Set(rows.map(row => value(row, 'city'))))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const selectedCityList = pruneSelectedCities(state.receivedMonitor, cityOptions);
    renderCityMultiSelect(els.receivedCityFilter, 'received', cityOptions, selectedCityList);

    const cityRows = rows.filter(row => citySelectionMatches(row, state.receivedMonitor));
    const bairroOptions = Array.from(new Set(cityRows.map(row => value(row, 'bairro'))))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    if (state.receivedMonitor.bairro && !bairroOptions.includes(state.receivedMonitor.bairro)) {
      state.receivedMonitor.bairro = '';
    }
    fillSelect(els.receivedBairroFilter, [['', 'Todos']], bairroOptions.map(item => [item, item]), state.receivedMonitor.bairro);
    els.receivedSort.value = state.receivedMonitor.sort === 'asc' ? 'asc' : 'desc';
    els.receivedSearch.value = state.receivedMonitor.search || '';

    const filtered = cityRows.filter(row => !state.receivedMonitor.bairro || value(row, 'bairro') === state.receivedMonitor.bairro);
    const grouped = new Map();
    filtered.forEach(row => {
      const key = groupKey([value(row, 'city'), value(row, 'bairro')]);
      if (!grouped.has(key)) grouped.set(key, { qty: 0, treatments: new Map() });
      const data = grouped.get(key);
      data.qty += 1;
      const treatment = clean(treatmentOrActionOf(row, ''));
      if (treatment) data.treatments.set(treatment, (data.treatments.get(treatment) || 0) + 1);
    });
    const direction = state.receivedMonitor.sort === 'asc' ? 1 : -1;

    els.receivedTable.innerHTML = Array.from(grouped.entries())
      .map(([key, data]) => {
        const [city, bairro] = key.split('|');
        return { city, bairro, qty: data.qty, treatment: formatGroupTreatments(data.treatments) };
      })
      .sort((a, b) => (a.qty - b.qty) * direction || a.city.localeCompare(b.city, 'pt-BR') || a.bairro.localeCompare(b.bairro, 'pt-BR'))
      .map(item => `<tr class="clickable">
        <td>${html(item.city)}</td>
        <td>${html(item.bairro)}</td>
        <td class="treatment-summary">${html(item.treatment)}</td>
        <td>${number(item.qty)}</td>
        <td><button class="mini-button" data-open='${html(JSON.stringify({ kind: 'Hub_Received', city: item.city, bairro: item.bairro }))}'>Abrir</button></td>
      </tr>`)
      .join('') || '<tr><td colspan="5">Nenhum Received encontrado.</td></tr>';

    renderReceivedSearch(filtered);
  }

  function formatGroupTreatments(treatments) {
    const items = Array.from(treatments.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
    if (!items.length) return 'Sem tratativa';
    const visible = items.slice(0, 2).map(([text, qty]) => qty > 1 ? `${text} (${number(qty)})` : text);
    const extra = items.length > 2 ? ` +${number(items.length - 2)}` : '';
    return visible.join(' | ') + extra;
  }

  function renderReceivedSearch(rows) {
    const query = low(state.receivedMonitor.search);
    if (!query) {
      els.receivedSearchResults.innerHTML = '';
      return;
    }
    const matches = rows.filter(row => low(rowSearchText(row)).includes(query)).slice(0, 80);
    els.receivedSearchResults.innerHTML = matches.map(row => {
      const city = value(row, 'city');
      const bairro = value(row, 'bairro');
      const tracking = value(row, 'tracking');
      const openFilter = { kind: 'Hub_Received', tracking };
      return `
        <button class="list-row" type="button" data-open='${html(JSON.stringify(openFilter))}'>
          <span>
            <strong>${html(tracking)}</strong>
            <span>${html(displayStatusOf(row))} | ${html(cepOf(row))} | ${html(city)} | ${html(bairro)} | ${html(value(row, 'driverId'))} | ${html(value(row, 'driver'))}</span>
          </span>
          <b class="severity high">Abrir BR</b>
        </button>
      `;
    }).join('') || '<p class="muted">Nenhuma BR em Received encontrada.</p>';
  }

  function assignedMonitorRows() {
    return state.rows.filter(row => monitorFilterMatches(row) && isAssigned(statusOf(row)));
  }

  function renderAssignedMonitor() {
    const rows = assignedMonitorRows();
    const cityOptions = Array.from(new Set(rows.map(row => value(row, 'city'))))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    if (state.assignedMonitor.city && !cityOptions.includes(state.assignedMonitor.city)) {
      state.assignedMonitor.city = '';
    }
    fillSelect(els.assignedCityFilter, [['', 'Todas']], cityOptions.map(item => [item, item]), state.assignedMonitor.city);

    const cityRows = rows.filter(row => !state.assignedMonitor.city || value(row, 'city') === state.assignedMonitor.city);
    const bairroOptions = Array.from(new Set(cityRows.map(row => value(row, 'bairro'))))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    if (state.assignedMonitor.bairro && !bairroOptions.includes(state.assignedMonitor.bairro)) {
      state.assignedMonitor.bairro = '';
    }
    fillSelect(els.assignedBairroFilter, [['', 'Todos']], bairroOptions.map(item => [item, item]), state.assignedMonitor.bairro);
    els.assignedSort.value = state.assignedMonitor.sort === 'asc' ? 'asc' : 'desc';
    els.assignedSearch.value = state.assignedMonitor.search || '';

    const filtered = cityRows.filter(row => !state.assignedMonitor.bairro || value(row, 'bairro') === state.assignedMonitor.bairro);
    const grouped = new Map();
    filtered.forEach(row => bump(grouped, groupKey([value(row, 'city'), value(row, 'bairro')])));
    const direction = state.assignedMonitor.sort === 'asc' ? 1 : -1;

    els.assignedTable.innerHTML = Array.from(grouped.entries())
      .map(([key, qty]) => {
        const [city, bairro] = key.split('|');
        return { city, bairro, qty };
      })
      .sort((a, b) => (a.qty - b.qty) * direction || a.city.localeCompare(b.city, 'pt-BR') || a.bairro.localeCompare(b.bairro, 'pt-BR'))
      .map(item => `<tr class="clickable">
        <td>${html(item.city)}</td>
        <td>${html(item.bairro)}</td>
        <td>${number(item.qty)}</td>
        <td><button class="mini-button" data-open='${html(JSON.stringify({ kind: 'Hub_Assigned', city: item.city, bairro: item.bairro }))}'>Abrir</button></td>
      </tr>`)
      .join('') || '<tr><td colspan="4">Nenhum Assigned encontrado.</td></tr>';

    renderAssignedSearch(filtered);
  }

  function renderAssignedSearch(rows) {
    const query = low(state.assignedMonitor.search);
    if (!query) {
      els.assignedSearchResults.innerHTML = '';
      return;
    }
    const matches = rows.filter(row => low(rowSearchText(row)).includes(query)).slice(0, 80);
    els.assignedSearchResults.innerHTML = matches.map(row => `
      <button class="list-row" type="button" data-open='${html(JSON.stringify({ kind: 'all', tracking: value(row, 'tracking') }))}'>
        <span>
          <strong>${html(value(row, 'tracking'))}</strong>
          <span>${html(displayStatusOf(row))} | ${html(cepOf(row))} | ${html(value(row, 'city'))} | ${html(value(row, 'bairro'))} | ${html(value(row, 'driverId'))} | ${html(value(row, 'driver'))}</span>
        </span>
        <b class="severity normal">Abrir</b>
      </button>
    `).join('') || '<p class="muted">Nenhuma BR em Assigned encontrada.</p>';
  }

  function socLhMonitorRows() {
    return state.rows.filter(row => monitorFilterMatches(row) && isSocLH(statusOf(row)));
  }

  function renderSocLhMonitor() {
    applyTreatmentRegistryToRows();
    const rows = socLhMonitorRows();
    const cityOptions = Array.from(new Set(rows.map(row => value(row, 'city'))))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const selectedCityList = pruneSelectedCities(state.socLhMonitor, cityOptions);
    renderCityMultiSelect(els.socLhCityFilter, 'soc-lh', cityOptions, selectedCityList);

    const cityRows = rows.filter(row => citySelectionMatches(row, state.socLhMonitor));
    const bairroOptions = Array.from(new Set(cityRows.map(row => value(row, 'bairro'))))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    if (state.socLhMonitor.bairro && !bairroOptions.includes(state.socLhMonitor.bairro)) {
      state.socLhMonitor.bairro = '';
    }
    fillSelect(els.socLhBairroFilter, [['', 'Todos']], bairroOptions.map(item => [item, item]), state.socLhMonitor.bairro);
    els.socLhSort.value = state.socLhMonitor.sort === 'asc' ? 'asc' : 'desc';
    els.socLhSearch.value = state.socLhMonitor.search || '';

    const filtered = cityRows.filter(row => !state.socLhMonitor.bairro || value(row, 'bairro') === state.socLhMonitor.bairro);
    const grouped = new Map();
    filtered.forEach(row => {
      const key = groupKey([value(row, 'city'), value(row, 'bairro')]);
      if (!grouped.has(key)) grouped.set(key, { qty: 0, treatments: new Map() });
      const data = grouped.get(key);
      data.qty += 1;
      const treatment = clean(treatmentOrActionOf(row, ''));
      if (treatment) data.treatments.set(treatment, (data.treatments.get(treatment) || 0) + 1);
    });
    const direction = state.socLhMonitor.sort === 'asc' ? 1 : -1;

    els.socLhTable.innerHTML = Array.from(grouped.entries())
      .map(([key, data]) => {
        const [city, bairro] = key.split('|');
        return { city, bairro, qty: data.qty, treatment: formatGroupTreatments(data.treatments) };
      })
      .sort((a, b) => (a.qty - b.qty) * direction || a.city.localeCompare(b.city, 'pt-BR') || a.bairro.localeCompare(b.bairro, 'pt-BR'))
      .map(item => `<tr class="clickable">
        <td>${html(item.city)}</td>
        <td>${html(item.bairro)}</td>
        <td class="treatment-summary">${html(item.treatment)}</td>
        <td>${number(item.qty)}</td>
        <td><button class="mini-button" data-open='${html(JSON.stringify({ kind: 'SOC_LHTransported', city: item.city, bairro: item.bairro }))}'>Abrir</button></td>
      </tr>`)
      .join('') || '<tr><td colspan="5">Nenhum SOC LH encontrado.</td></tr>';

    renderSocLhSearch(filtered);
  }

  function renderSocLhSearch(rows) {
    const query = low(state.socLhMonitor.search);
    if (!query) {
      els.socLhSearchResults.innerHTML = '';
      return;
    }
    const matches = rows.filter(row => low(rowSearchText(row)).includes(query)).slice(0, 80);
    els.socLhSearchResults.innerHTML = matches.map(row => {
      const city = value(row, 'city');
      const bairro = value(row, 'bairro');
      const tracking = value(row, 'tracking');
      const openFilter = { kind: 'SOC_LHTransported', tracking };
      return `
        <button class="list-row" type="button" data-open='${html(JSON.stringify(openFilter))}'>
          <span>
            <strong>${html(tracking)}</strong>
            <span>${html(displayStatusOf(row))} | ${html(cepOf(row))} | ${html(city)} | ${html(bairro)} | ${html(value(row, 'driverId'))} | ${html(value(row, 'driver'))}</span>
          </span>
          <b class="severity normal">Abrir BR</b>
        </button>
      `;
    }).join('') || '<p class="muted">Nenhuma BR em SOC LH encontrada.</p>';
  }

  function onHoldMonitorRows() {
    return state.rows.filter(row => monitorFilterMatches(row) && isOnHold(statusOf(row)));
  }

  function renderOnHoldMonitor() {
    applyTreatmentRegistryToRows();
    const rows = onHoldMonitorRows();
    if (!els.onHoldTable) return;

    const cityOptions = Array.from(new Set(rows.map(row => value(row, 'city'))))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    if (state.onHoldMonitor.city && !cityOptions.includes(state.onHoldMonitor.city)) {
      state.onHoldMonitor.city = '';
    }
    fillSelect(els.onHoldCityFilter, [['', 'Todas']], cityOptions.map(item => [item, item]), state.onHoldMonitor.city);

    const cityRows = rows.filter(row => !state.onHoldMonitor.city || value(row, 'city') === state.onHoldMonitor.city);
    const bairroOptions = Array.from(new Set(cityRows.map(row => value(row, 'bairro'))))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    if (state.onHoldMonitor.bairro && !bairroOptions.includes(state.onHoldMonitor.bairro)) {
      state.onHoldMonitor.bairro = '';
    }
    fillSelect(els.onHoldBairroFilter, [['', 'Todos']], bairroOptions.map(item => [item, item]), state.onHoldMonitor.bairro);

    const bairroRows = cityRows.filter(row => !state.onHoldMonitor.bairro || value(row, 'bairro') === state.onHoldMonitor.bairro);
    const driverOptions = Array.from(new Set(bairroRows.map(row => value(row, 'driver'))))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    if (state.onHoldMonitor.driver && !driverOptions.includes(state.onHoldMonitor.driver)) {
      state.onHoldMonitor.driver = '';
    }
    fillSelect(els.onHoldDriverFilter, [['', 'Todos']], driverOptions.map(item => [item, item]), state.onHoldMonitor.driver);

    els.onHoldSort.value = state.onHoldMonitor.sort === 'asc' ? 'asc' : 'desc';
    els.onHoldSearch.value = state.onHoldMonitor.search || '';

    const filtered = bairroRows.filter(row => !state.onHoldMonitor.driver || value(row, 'driver') === state.onHoldMonitor.driver);
    const grouped = new Map();
    filtered.forEach(row => {
      const key = groupKey([value(row, 'driver'), value(row, 'city'), value(row, 'bairro')]);
      if (!grouped.has(key)) grouped.set(key, { qty: 0, treatments: new Map() });
      const data = grouped.get(key);
      data.qty += 1;
      const treatment = clean(treatmentOrActionOf(row, ''));
      if (treatment) data.treatments.set(treatment, (data.treatments.get(treatment) || 0) + 1);
    });
    const direction = state.onHoldMonitor.sort === 'asc' ? 1 : -1;

    els.onHoldTable.innerHTML = Array.from(grouped.entries())
      .map(([key, data]) => {
        const [driver, city, bairro] = key.split('|');
        return { driver, city, bairro, qty: data.qty, treatment: formatGroupTreatments(data.treatments) };
      })
      .sort((a, b) => (a.qty - b.qty) * direction || a.driver.localeCompare(b.driver, 'pt-BR') || a.city.localeCompare(b.city, 'pt-BR') || a.bairro.localeCompare(b.bairro, 'pt-BR'))
      .map(item => `<tr class="clickable">
        <td>${html(item.driver)}</td>
        <td>${html(item.city)}</td>
        <td>${html(item.bairro)}</td>
        <td class="treatment-summary">${html(item.treatment)}</td>
        <td>${number(item.qty)}</td>
        <td><button class="mini-button" data-open='${html(JSON.stringify({ kind: 'OnHold', driver: item.driver, city: item.city, bairro: item.bairro }))}'>Abrir</button></td>
      </tr>`)
      .join('') || '<tr><td colspan="6">Nenhum OnHold encontrado.</td></tr>';

    renderOnHoldSearch(filtered);
  }

  function renderOnHoldSearch(rows) {
    const query = low(state.onHoldMonitor.search);
    if (!query) {
      els.onHoldSearchResults.innerHTML = '';
      return;
    }
    const matches = rows.filter(row => low(rowSearchText(row)).includes(query)).slice(0, 80);
    els.onHoldSearchResults.innerHTML = matches.map(row => {
      const tracking = value(row, 'tracking');
      const openFilter = { kind: 'OnHold', tracking };
      return `
        <button class="list-row" type="button" data-open='${html(JSON.stringify(openFilter))}'>
          <span>
            <strong>${html(tracking)}</strong>
            <span>${html(displayStatusOf(row))} | ${html(cepOf(row))} | ${html(value(row, 'city'))} | ${html(value(row, 'bairro'))} | ${html(value(row, 'driverId'))} | ${html(value(row, 'driver'))}</span>
          </span>
          <b class="severity critical">Abrir BR</b>
        </button>
      `;
    }).join('') || '<p class="muted">Nenhuma BR em OnHold encontrada.</p>';
  }

  function lhStatusMatches(status, mode = 'all') {
    if (mode === 'assigned') return isAssigned(status);
    if (mode === 'received') return isReceived(status);
    if (mode === 'soc-lh') return isSocLH(status);
    return isSocLH(status) || isReceived(status);
  }

  function lhStatusLabel(mode = 'all') {
    if (mode === 'received') return 'Hub Received';
    if (mode === 'soc-lh') return 'SOC LH';
    return 'Todos';
  }

  function filteredLhRows(options = {}, source = state.rows) {
    const statusMode = options.status || 'all';
    const selectedSet = new Set(options.cities || []);
    const selectedBairroSet = new Set(options.bairros || []);
    return source.filter(row => lhStatusMatches(statusOf(row), statusMode)
      && (!options.district || options.district === lhDistrictGroup(row))
      && lhReferenceMatches(row, options.mode)
      && (!selectedSet.size || selectedSet.has(lhPlace(row)))
      && (!selectedBairroSet.size || selectedBairroSet.has(lhNeighborhood(row))));
  }

  function statusCityGroups(rows = filteredLhRows(), byPlace = false) {
    const groups = new Map();
    const ensure = city => {
      const key = city || 'Sem cidade';
      if (!groups.has(key)) groups.set(key, { city: key, socLH: 0, received: 0, total: 0 });
      return groups.get(key);
    };

    rows.forEach(row => {
      const status = statusOf(row);
      const city = byPlace ? lhPlace(row) : value(row, 'city');
      const group = ensure(city);
      if (isSocLH(status)) group.socLH += 1;
      if (isReceived(status)) group.received += 1;
      group.total += 1;
    });

    return Array.from(groups.values())
      .sort((a, b) => b.total - a.total || b.socLH - a.socLH || a.city.localeCompare(b.city, 'pt-BR'));
  }

  function lhLocationGroups(rows, groupBy) {
    const groups = new Map();
    const ensure = row => {
      const city = lhPlace(row);
      const bairro = lhNeighborhood(row);
      const key = groupBy === 'bairro' ? `${city}|${bairro}` : city;
      if (!groups.has(key)) {
        groups.set(key, {
          city,
          bairro: groupBy === 'bairro' ? bairro : '',
          label: groupBy === 'bairro' ? bairro : city,
          socLH: 0,
          received: 0,
          total: 0
        });
      }
      return groups.get(key);
    };

    rows.forEach(row => {
      const status = statusOf(row);
      const group = ensure(row);
      if (isSocLH(status)) group.socLH += 1;
      if (isReceived(status)) group.received += 1;
      group.total += 1;
    });

    return Array.from(groups.values())
      .sort((a, b) => b.total - a.total || b.socLH - a.socLH || a.label.localeCompare(b.label, 'pt-BR'));
  }

  function percentOf(value, total) {
    return total ? Math.round((Number(value || 0) / total) * 100) : 0;
  }

  function renderStatusRank(groups, key, kind) {
    const rows = groups
      .filter(item => item[key] > 0)
      .sort((a, b) => b[key] - a[key] || a.city.localeCompare(b.city, 'pt-BR'))
      .slice(0, 12);

    return rows.map((item, index) => `
      <button class="status-rank-row" type="button" data-open='${html(JSON.stringify({ kind, city: item.city }))}'>
        <span class="rank-index">${index + 1}</span>
        <span>
          <strong>${html(item.city)}</strong>
          <small>${number(item.total)} no painel de status</small>
        </span>
        <b>${number(item[key])}</b>
      </button>
    `).join('') || '<p class="muted">Nenhuma cidade encontrada para este status.</p>';
  }

  function renderStatusDashboard() {
    if (!els.statusCityTable) return;
    const groups = statusCityGroups();
    const totals = groups.reduce((acc, item) => {
      acc.socLH += item.socLH;
      acc.received += item.received;
      acc.total += item.total;
      if (item.socLH) acc.socCities += 1;
      if (item.received) acc.receivedCities += 1;
      return acc;
    }, { socLH: 0, received: 0, total: 0, socCities: 0, receivedCities: 0 });

    if (els.statusBadge) {
      els.statusBadge.textContent = number(totals.total);
      els.statusBadge.classList.toggle('hidden', totals.total <= 0);
    }

    els.statusOverview.innerHTML = [
      ['SOC LH', totals.socLH, `${number(totals.socCities)} cidades`, 'soc'],
      ['Hub Received', totals.received, `${number(totals.receivedCities)} cidades`, 'received'],
      ['Total geral', totals.total, 'SOC LH + Hub Received', 'total'],
      ['Maior fila', groups[0]?.city || '-', groups[0] ? `${number(groups[0].total)} pedidos` : 'Sem dados', 'city']
    ].map(([label, value, detail, tone]) => `
      <article class="status-summary-card ${tone}">
        <span>${html(label)}</span>
        <strong>${typeof value === 'number' ? number(value) : html(value)}</strong>
        <small>${html(detail)}</small>
      </article>
    `).join('');

    els.statusCityTable.innerHTML = groups.map(item => {
      const socPct = percentOf(item.socLH, item.total);
      const receivedPct = percentOf(item.received, item.total);
      return `
        <tr class="clickable">
          <td class="status-city-name">${html(item.city)}</td>
          <td>
            <button class="status-count-btn soc" type="button" title="Abrir SOC LH em ${html(item.city)}" data-open='${html(JSON.stringify({ kind: 'SOC_LHTransported', city: item.city }))}'>
              ${number(item.socLH)}
            </button>
          </td>
          <td>
            <button class="status-count-btn received" type="button" title="Abrir Hub Received em ${html(item.city)}" data-open='${html(JSON.stringify({ kind: 'Hub_Received', city: item.city }))}'>
              ${number(item.received)}
            </button>
          </td>
          <td><strong>${number(item.total)}</strong></td>
          <td>
            <div class="status-split" title="SOC LH ${socPct}% / Hub Received ${receivedPct}%">
              <span class="soc" style="width:${socPct}%"></span>
              <span class="received" style="width:${receivedPct}%"></span>
            </div>
            <small class="status-share-label">${socPct}% SOC | ${receivedPct}% Received</small>
          </td>
          <td><button class="mini-button" data-open='${html(JSON.stringify({ kind: 'all', city: item.city }))}'>Abrir</button></td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="6">Nenhum pedido em SOC LH ou Hub Received.</td></tr>';

    els.statusCityFooter.innerHTML = `
      <tr>
        <th>Total geral</th>
        <th>${number(totals.socLH)}</th>
        <th>${number(totals.received)}</th>
        <th>${number(totals.total)}</th>
        <th colspan="2">${number(groups.length)} cidades</th>
      </tr>
    `;

    els.statusSocCities.innerHTML = renderStatusRank(groups, 'socLH', 'SOC_LHTransported');
    els.statusReceivedCities.innerHTML = renderStatusRank(groups, 'received', 'Hub_Received');
  }

  function lhTotalsFromGroups(groups) {
    return groups.reduce((acc, item) => {
      acc.socLH += item.socLH;
      acc.received += item.received;
      acc.total += item.total;
      if (item.socLH) acc.socCities += 1;
      if (item.received) acc.receivedCities += 1;
      return acc;
    }, { socLH: 0, received: 0, total: 0, socCities: 0, receivedCities: 0 });
  }

  function lhCityOptionsForStatus(rows) {
    return Array.from(new Set(rows.map(lhPlace)))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }

  function isTeixeiraCity(city) {
    return normalizeTextKey(city).includes('TEIXEIRA DE FREITAS');
  }

  function shouldShowLhBairroFilter(selectedCityList) {
    return selectedCityList.length === 1;
  }

  function lhBairroOptionsFor(rows, selectedCityList) {
    const selectedSet = new Set(selectedCityList || []);
    return Array.from(new Set(rows
      .filter(row => !selectedSet.size || selectedSet.has(lhPlace(row)))
      .map(lhNeighborhood)))
      .sort((a, b) => {
        if (a === 'Sem bairro') return 1;
        if (b === 'Sem bairro') return -1;
        return a.localeCompare(b, 'pt-BR');
      });
  }

  function renderLhSummary(totals, groups, statusMode = 'all') {
    if (!els.lhSummary) return;
    const topCity = groups[0];
    const statusNote = statusMode === 'received'
      ? 'Somente Hub Received'
      : statusMode === 'soc-lh'
        ? 'Somente SOC LH'
        : 'Hub Received + SOC LH';
    const totalLabel = statusMode === 'all' ? 'Total LH' : `Total ${lhStatusLabel(statusMode)}`;
    const cards = [
      [totalLabel, totals.total, statusNote],
      ['Hub Received', totals.received, `${number(totals.receivedCities)} localidades com fila`],
      ['SOC LH', totals.socLH, `${number(totals.socCities)} localidades em line haul`],
      ['Maior volume', topCity?.city || '-', topCity ? `${number(topCity.total)} pedidos` : 'Sem dados']
    ];
    els.lhSummary.innerHTML = totals.total ? cards.map(([label, qty, note], index) => `
      <article class="route-card route-card-${index + 1}">
        <span>${html(label)}</span>
        <strong>${typeof qty === 'number' ? number(qty) : html(qty)}</strong>
        <small>${html(note)}</small>
      </article>
    `).join('') : `
      <article class="route-card">
        <span>Tabela LH</span>
        <strong>0</strong>
        <small>Importe a LH do dia para montar a visão.</small>
      </article>
    `;
  }

  function renderLhCityCards(groups, statusMode = 'all', container = els.lhCityCards) {
    if (!container) return;
    const assigned = statusMode === 'assigned';
    container.innerHTML = groups.map(item => {
      const filter = { city: item.city, bairro: item.bairro };
      const action = kind => html(JSON.stringify({ ...filter, kind }));
      const name = html(item.label);
      const target = item.bairro ? `data-open="${action('all')}"` : `data-lh-place="${name}"`;
      const metric = (kind, label, n) => `<button type="button" data-open="${action(kind)}" ${n ? '' : 'disabled'}>
        <small>${label}</small><b>${number(n)}</b></button>`;
      return `<article class="lh-city-card${assigned ? ' compact' : ''}">
        <div class="lh-city-head">
          <button type="button" ${target} title="${item.bairro ? 'Abrir BRs' : 'Ver bairros'}: ${name}">${name}</button>
          <button type="button" data-open="${action('all')}" title="Abrir lista de BRs">${number(item.total)}</button>
        </div>
        ${assigned ? '' : `<div class="lh-card-stats${statusMode === 'all' ? '' : ' single'}">
          ${statusMode !== 'soc-lh' ? metric('Hub_Received','Hub Received',item.received) : ''}
          ${statusMode !== 'received' ? metric('SOC_LHTransported','SOC LH',item.socLH) : ''}
        </div>`}
      </article>`;
    }).join('') || '<p class="muted">Nenhum pedido para os filtros selecionados.</p>';
  }

  function renderLhCityTable(groups, totals, statusMode = 'all') {
    if (!els.lhCityTable) return;
    const openKind = statusMode === 'received'
      ? 'Hub_Received'
      : statusMode === 'soc-lh'
        ? 'SOC_LHTransported'
        : 'all';
    els.lhCityTable.innerHTML = groups.map(item => {
      const receivedEmpty = item.received <= 0 ? ' empty' : '';
      const socEmpty = item.socLH <= 0 ? ' empty' : '';
      return `
        <tr class="clickable lh-table-row">
          <td class="lh-city-cell">
            <strong>${html(item.city)}</strong>
            <small>${number(item.total)} pedidos LH</small>
          </td>
          <td class="lh-number-cell lh-received-col">
            <button class="lh-count-pill received${receivedEmpty}" type="button" data-open='${html(JSON.stringify({ kind: 'Hub_Received', city: item.city }))}'>
              ${number(item.received)}
            </button>
          </td>
          <td class="lh-number-cell lh-soc-col">
            <button class="lh-count-pill soc${socEmpty}" type="button" data-open='${html(JSON.stringify({ kind: 'SOC_LHTransported', city: item.city }))}'>
              ${number(item.socLH)}
            </button>
          </td>
          <td class="lh-total-cell"><span class="lh-total-pill">${number(item.total)}</span></td>
          <td class="lh-action-cell"><button class="mini-button lh-open-button" data-open='${html(JSON.stringify({ kind: openKind, city: item.city }))}'>Abrir</button></td>
        </tr>
      `;
    }).join('') || `<tr><td colspan="${statusMode === 'all' ? 5 : 4}">Nenhum pedido em Hub Received ou SOC LH.</td></tr>`;

    if (els.lhCityFooter) {
      els.lhCityFooter.innerHTML = `
        <tr>
          <th class="lh-footer-label">Total geral</th>
          <th class="lh-received-col"><span class="lh-footer-pill received">${number(totals.received)}</span></th>
          <th class="lh-soc-col"><span class="lh-footer-pill soc">${number(totals.socLH)}</span></th>
          <th><span class="lh-footer-pill total">${number(totals.total)}</span></th>
          <th><span class="lh-footer-cities">${number(groups.length)} localidades</span></th>
        </tr>
      `;
    }
  }

  function renderHub() {
    const filters = state.hub;
    const source = filteredLhRows({ status: 'assigned' });
    const district = document.getElementById('hubDistrict');
    const districts = [...new Set(source.map(lhDistrictGroup))].sort((a,b) => a.localeCompare(b,'pt-BR'));
    fillSelect(district, [['','Todos']], districts.map(d => [d,d]), filters.district);
    filters.district = district.value;
    document.getElementById('hubMode').value = filters.mode || '';
    const local = filteredLhRows({status:'assigned', district:filters.district}, source);
    const options = lhCityOptionsForStatus(local);
    const cities = pruneSelectedCities(filters, options);
    renderCityMultiSelect(document.getElementById('hubCities'), 'hub-assigned', options, cities);
    const single = cities.length === 1;
    document.getElementById('hubBack').hidden = !cities.length;
    document.getElementById('hubBairroField').classList.toggle('hidden', !single);
    if (single) {
      const bairros = lhBairroOptionsFor(local, cities);
      renderLhBairroMultiSelect(document.getElementById('hubBairros'), bairros, pruneSelectedBairros(filters, bairros));
    } else filters.bairros = [];
    const rows = filteredLhRows(filters, local);
    document.getElementById('hubTitle').textContent = single ? cities[0] + ' · Bairros' : 'Volume por localidade';
    const total = document.getElementById('hubTotal');
    total.textContent = 'Ver BRs · ' + number(rows.length);
    total.disabled = !rows.length;
    document.getElementById('hubExport').disabled = !rows.length || !!lhExportWorker;
    renderLhCityCards(lhLocationGroups(rows, single ? 'bairro' : 'city'), 'assigned', document.getElementById('hubCards'));
    renderHubPage(0, rows);
  }

  let hubPage = 0;
  function renderHubPage(page, rows = filteredLhRows(state.hub)) {
    const size = 100;
    hubPage = Math.max(0, Math.min(page, Math.ceil(rows.length / size) - 1));
    const start = hubPage * size;
    const end = Math.min(start + size, rows.length);
    document.getElementById('hubPrev').disabled = !start;
    document.getElementById('hubNext').disabled = end === rows.length;
    document.getElementById('hubRange').textContent = rows.length
      ? `${number(start + 1)} a ${number(end)} de ${number(rows.length)}` : '0 BRs';
    const list = document.getElementById('hubList');
    list.innerHTML = rows.slice(start, end).map(row => `<tr>
      <td>${html(brOf(row))}</td><td>${html(cepOf(row))}</td>${geoCells(row)}
      <td>${html(value(row, 'driverId'))}</td><td>${html(value(row, 'driver'))}</td>
      <td class="cf-note">${conference.treatmentHtml(brOf(row), latestTreatmentOf(row))}</td>
    </tr>`).join('') || '<tr><td colspan="9">Nenhuma BR atribuída para os filtros selecionados.</td></tr>';
    list.closest('.table-wrap').scrollTop = 0;
  }

  function renderLhTable() {
    if (!els.lhSummary && !els.lhCityCards && !els.lhCityTable) return;
    if (!state.lhTable) state.lhTable = { cities: [], bairros: [], status: 'all' };
    if (!Array.isArray(state.lhTable.bairros)) state.lhTable.bairros = [];
    const statusMode = ['all', 'received', 'soc-lh'].includes(state.lhTable?.status) ? state.lhTable.status : 'all';
    state.lhTable.status = statusMode;
    if (els.lhTableView) els.lhTableView.dataset.lhMode = statusMode;
    const statusRows = filteredLhRows({status:statusMode});
    const cityOptions = lhCityOptionsForStatus(statusRows);
    const selectedCityList = pruneSelectedCities(state.lhTable, cityOptions);
    renderCityMultiSelect(els.lhCityFilter, 'lh-table', cityOptions, selectedCityList);
    if (els.lhStatusFilter) els.lhStatusFilter.value = statusMode;
    const showBairroFilter = shouldShowLhBairroFilter(selectedCityList);
    els.lhBairroFilterField?.classList.toggle('hidden', !showBairroFilter);
    els.lhCardsTitle.textContent = showBairroFilter ? selectedCityList[0] + ' · Bairros' : 'Volume por localidade';
    document.getElementById('lhBack').hidden = !selectedCityList.length;
    let selectedBairroList = [];
    if (showBairroFilter) {
      const bairroOptions = lhBairroOptionsFor(statusRows, selectedCityList);
      selectedBairroList = pruneSelectedBairros(state.lhTable, bairroOptions);
      renderLhBairroMultiSelect(els.lhBairroFilter, bairroOptions, selectedBairroList);
    } else {
      state.lhTable.bairros = [];
      state.lhTable.bairro = '';
      if (els.lhBairroFilter) els.lhBairroFilter.innerHTML = '';
    }
    const districtSelect = document.getElementById('lhDistrict');
    const districts = [...new Set(filteredLhRows({cities:selectedCityList}, statusRows)
      .map(lhDistrictGroup))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
    fillSelect(districtSelect, [['','Todos']], districts.map(d=>[d,d]), state.lhTable.district);
    state.lhTable.district = districtSelect.value;
    document.getElementById('lhGeoMode').value = state.lhTable.mode || '';
    const rows = filteredLhRows(state.lhTable, statusRows);
    const locations = rows.map(locationOf);
    document.getElementById('geoCoverage').textContent = number(rows.length) + (rows.length === 1 ? ' BR · ' : ' BRs · ') +
      number(locations.filter(lhDistrictName).length) + ' em distritos separados · ' +
      number(locations.filter(l => l.neighborhood).length) + ' com bairro · ' +
      number(locations.filter(l => l.estimate).length) + ' estimados · ' +
      number(locations.filter(l => l.review).length) + ' para revisar';
    const groups = statusCityGroups(rows, true);
    const cardGroups = lhLocationGroups(rows, showBairroFilter ? 'bairro' : 'city');
    els.lhExportBtn.disabled = !rows.length || !!lhExportWorker;
    const totals = lhTotalsFromGroups(groups);
    renderLhSummary(totals, groups, statusMode);
    renderLhCityCards(cardGroups, statusMode);
    renderLhCityTable(groups, totals, statusMode);
  }

  function renderTables(stats) {
    const active = activeViewId();
    if (active === 'received') renderReceivedMonitor();
    else if (active === 'assigned') renderAssignedMonitor();
    else if (active === 'soc-lh') renderSocLhMonitor();
    else if (active === 'on-hold') renderOnHoldMonitor();

    els.cityTable.innerHTML = Array.from(stats.byCityStatus.entries()).sort((a, b) => b[1] - a[1]).slice(0, 500).map(([key, qty]) => {
      const [status, city, bairro] = key.split('|');
      return `<tr class="clickable">
        <td>${statusPill(status)}</td>
        <td>${html(city)}</td>
        <td>${html(bairro)}</td>
        <td>${number(qty)}</td>
        <td><button class="mini-button" data-open='${html(JSON.stringify({ kind: status, city, bairro }))}'>Abrir</button></td>
      </tr>`;
    }).join('') || '<tr><td colspan="5">Nenhum pacote.</td></tr>';

    els.driverTable.innerHTML = Array.from(stats.byDriver.entries()).sort((a, b) => b[1].total - a[1].total).slice(0, 500).map(([driver, data]) => `
      <tr class="clickable">
        <td>${html(driver)}</td>
        <td>${number(data.Delivered)}</td>
        <td>${number(data.Delivering)}</td>
        <td>${number(data.SOC_LH)}</td>
        <td>${number(data.Received)}</td>
        <td>${number(data.Assigned)}</td>
        <td>${number(data.OnHold)}</td>
        <td>${number(data.total)}</td>
        <td><button class="mini-button" data-open='${html(JSON.stringify({ kind: 'all', driver }))}'>Abrir</button></td>
      </tr>
    `).join('') || '<tr><td colspan="9">Nenhum driver.</td></tr>';
  }

  function cepLookup(cep) {
    const digits = normalizeCepDigits(cep);
    const mapped = cepEntry(digits) || {};
    return {
      cep: digits,
      city: mapped.cidade || 'Sem cidade',
      bairro: mapped.bairro || 'Sem bairro'
    };
  }

  function findDamageSourceRow(tracking) {
    const key = trackingKey(tracking);
    if (!key) return null;
    return state.rows.find(row => trackingKey(value(row, 'tracking')) === key && row.__file !== 'Avaria manual')
      || state.rows.find(row => trackingKey(value(row, 'tracking')) === key)
      || null;
  }

  function damageLookupFromTracking(tracking, row = findDamageSourceRow(tracking)) {
    if (!row) return null;
    return {
      row,
      cep: cepOf(row),
      city: value(row, 'city'),
      bairro: value(row, 'bairro')
    };
  }

  function updateDamagePreview() {
    const tracking = clean(els.damageTracking.value);
    if (!tracking) {
      els.damageCepPreview.textContent = 'Digite a BR';
      els.damageCityPreview.textContent = 'Digite a BR';
      els.damageBairroPreview.textContent = 'Digite a BR';
      return;
    }
    const lookup = damageLookupFromTracking(tracking);
    if (!lookup) {
      els.damageCepPreview.textContent = 'BR não encontrada';
      els.damageCityPreview.textContent = 'Importe a planilha';
      els.damageBairroPreview.textContent = 'ou confira a BR';
      return;
    }
    els.damageCepPreview.textContent = lookup.cep || 'Sem CEP';
    els.damageCityPreview.textContent = lookup.city || 'Sem cidade';
    els.damageBairroPreview.textContent = lookup.bairro || 'Sem bairro';
  }

  function damageRows() {
    return state.rows.filter(row => row.__txfDamage);
  }

  function parseDamageTrackings() {
    const single = clean(els.damageTracking.value);
    const bulk = clean(els.damageBulkTrackings.value);
    return Array.from(new Set([single, ...bulk.split(/[\s,;]+/)]
      .map(item => clean(item).toUpperCase())
      .filter(item => item && item !== 'SEM TRACKING')));
  }

  function saveDamageChanges() {
    renderAll();
    setCloudStatus(`${cloudPrefix()}: alterações pendentes de salvamento.`, 'warn');
    scheduleCloudSave(500);
  }

  function addDamageEntry() {
    const trackings = parseDamageTrackings();
    const treatment = clean(els.damageTreatment.value) || 'Avaria registrada';

    if (!trackings.length) {
      alert('Informe ao menos uma BR de avaria.');
      els.damageTracking.focus();
      return;
    }

    const imported = new Map(state.rows.filter(row => row.__file !== 'Avaria manual')
      .map(row => [packageKey(row), row]));
    const results = trackings.map(tracking => {
      const row = imported.get(trackingKey(tracking));
      if (row) registerDamage(tracking, damageLookupFromTracking(tracking, row), treatment);
      return { tracking, ok: !!row };
    });
    const added = results.filter(item => item.ok);
    const missing = results.filter(item => !item.ok);

    if (!added.length) {
      alert('Nenhuma BR foi encontrada na planilha importada. Importe a planilha atualizada ou confira as BRs digitadas.');
      els.damageTracking.focus();
      return;
    }
    applyDamageRegistryToRows();
    els.damageForm.reset();
    updateDamagePreview();
    saveDamageChanges();
    if (missing.length) {
      alert(`${number(added.length)} avaria(s) adicionada(s). ${number(missing.length)} BR(s) não encontrada(s): ${missing.map(item => item.tracking).join(', ')}`);
    }
  }

  function removeDamageEntry(rowId) {
    const row = state.rows.find(item => item.__txfRowId === rowId);
    if (!row || !confirm(`Remover a avaria ${value(row, 'tracking')}?`)) return;
    const key = trackingKey(value(row, 'tracking'));
    // The cloud merges by createdAt, so an absent key would restore the old damage.
    const previous = state.damageRegistry[key];
    state.damageRegistry[key] = { tracking:key, deleted:true,
      createdAt:new Date(Math.max(Date.now(),registryDateMs(previous?.createdAt)+1)).toISOString() };
    state.sourceRows.forEach(item => {
      if (trackingKey(value(item, 'tracking')) !== key) return;
      delete item.__txfDamage;
      delete item.__txfDamageCreatedAt;
    });
    state.sourceRows = state.sourceRows.filter(item => !(trackingKey(value(item, 'tracking')) === key && item.__file === 'Avaria manual'));
    saveDamageChanges();
  }

  function renderDamageView() {
    const rows = damageRows();
    const receivedDamage = rows.filter(row => isReceived(baseStatusOf(row))).length;
    const byCity = new Map();
    rows.forEach(row => bump(byCity, value(row, 'city')));
    const topCity = Array.from(byCity.entries()).sort((a, b) => b[1] - a[1])[0];
    els.damageStats.innerHTML = `
      <span><b>${number(receivedDamage)}</b><small>Fora da fila Received</small></span>
      <span><b>${topCity ? html(topCity[0]) : '-'}</b><small>Top cidade</small></span>
      <span><b>${number(rows.filter(row => !cepEntry(cepOf(row))).length)}</b><small>CEPs sem mapa</small></span>
    `;
    els.damageTable.innerHTML = rows.map(row => `
      <tr>
        <td>${html(value(row, 'tracking'))}</td>
        <td>${html(cepOf(row))}</td>
        <td>${html(value(row, 'city'))}</td>
        <td>${html(value(row, 'bairro'))}</td>
        <td>${statusPill(baseStatusOf(row))}</td>
        <td class="cf-note">${conference.treatmentHtml(brOf(row), latestTreatmentOf(row))}</td>
        <td><button class="mini-button danger" data-remove-damage="${html(row.__txfRowId)}">Remover</button></td>
      </tr>
    `).join('') || '<tr><td colspan="7">Nenhuma avaria cadastrada.</td></tr>';
  }

  function routeStatsFor(rows) {
    return rows.reduce((acc, row) => {
      const status = statusOf(row);
      acc.total += 1;
      if (status === 'Delivered') acc.delivered += 1;
      if (status === 'Delivering') acc.delivering += 1;
      if (status === 'SOC_LHTransported') acc.socLH += 1;
      if (status === 'OnHold') acc.hold += 1;
      if (isReceived(status)) acc.received += 1;
      if (isAssigned(status)) acc.assigned += 1;
      return acc;
    }, { total: 0, delivered: 0, received: 0, assigned: 0, delivering: 0, socLH: 0, hold: 0 });
  }

  function routePending(stats) {
    return Math.max(stats.total - stats.delivered, 0);
  }

  function groupedRouteStats(rows, keyFn) {
    const groups = new Map();
    rows.forEach(row => {
      const key = keyFn(row);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    });
    return Array.from(groups.entries())
      .map(([name, groupRows]) => ({ name, stats: routeStatsFor(groupRows) }))
      .sort((a, b) => b.stats.total - a.stats.total || a.name.localeCompare(b.name, 'pt-BR'));
  }

  function routeCityDefaults(cityGroups) {
    const defaultCities = ['Medeiros Neto', 'Nova Viçosa', 'Posto da Mata'];
    const available = new Map(cityGroups.map(group => [removeAccents(group.name), group.name]));
    const found = defaultCities.map(city => available.get(removeAccents(city))).filter(Boolean);
    return found.length ? found : cityGroups.slice(0, 1).map(group => group.name);
  }

  function selectedRouteCities(cityGroups) {
    const available = new Set(cityGroups.map(group => group.name));
    let selected = (state.routeCities || []).filter(city => available.has(city));
    if (!selected.length && state.routeCity && available.has(state.routeCity)) selected = [state.routeCity];
    if (!selected.length && !state.routeSelectionTouched) selected = routeCityDefaults(cityGroups);
    state.routeCities = selected;
    state.routeCity = selected[0] || '';
    return selected;
  }

  function setRouteCities(cities, touched = true) {
    state.routeCities = Array.from(new Set(cities.filter(Boolean)));
    state.routeCity = state.routeCities[0] || '';
    state.routeSelectionTouched = touched;
    renderRouteCalculator();
  }

  function bairroRouteGroups(rows) {
    const groups = new Map();
    rows.forEach(row => {
      const city = lhPlace(row);
      const bairro = lhNeighborhood(row);
      const key = groupKey([city, bairro]);
      if (!groups.has(key)) groups.set(key, { city, bairro, rows: [] });
      groups.get(key).rows.push(row);
    });
    return Array.from(groups.values())
      .map(group => ({ ...group, stats: routeStatsFor(group.rows) }))
      .sort((a, b) => b.stats.total - a.stats.total || a.city.localeCompare(b.city, 'pt-BR') || a.bairro.localeCompare(b.bairro, 'pt-BR'));
  }

  function renderRouteSummary(stats, selectedCities) {
    const totalLabel = selectedCities.length === 1 ? 'Total da localidade' : 'Total das localidades';
    const cards = [
      [totalLabel, stats.total, 'Pacotes importados do dia'],
      ['Delivered', stats.delivered, `${percent(stats.delivered, stats.total)} finalizado`],
      ['Pendentes', routePending(stats), 'Ainda exigem acompanhamento'],
      ['Received', stats.received, 'Received na LH'],
      ['Assigned', stats.assigned, 'Atribuídos/separação'],
      ['Delivering', stats.delivering, 'Em rota'],
      ['SOC LH', stats.socLH, 'Transportado no line haul'],
      ['OnHold', stats.hold, 'Com tratativa operacional']
    ];
    els.routeSummary.innerHTML = stats.total ? cards.map(([label, qty, note], index) => `
      <article class="route-card route-card-${index + 1}">
        <span>${html(label)}</span>
        <strong>${number(qty)}</strong>
        <small>${html(note)}</small>
      </article>
    `).join('') : `
      <div class="empty-route">
        <strong>Nenhuma rota carregada.</strong>
        <span>Importe a planilha do dia ou selecione uma ou mais localidades.</span>
      </div>
    `;
  }

  function renderRouteCalculator() {
    const rows = state.rows.filter(availableForRoute);
    const cityGroups = groupedRouteStats(rows, lhPlace);
    const selectedCities = selectedRouteCities(cityGroups);
    const selectedSet = new Set(selectedCities);
    els.routeCityChecklist.innerHTML = cityGroups.length ? cityGroups.map(group => {
      const checked = selectedSet.has(group.name) ? 'checked' : '';
      return `
        <label class="route-city-option">
          <input type="checkbox" data-route-city-check value="${html(group.name)}" ${checked}>
          <span>${html(group.name)}</span>
          <b>${number(group.stats.total)}</b>
        </label>
      `;
    }).join('') : '<p class="muted">Importe a planilha do dia para listar as localidades.</p>';

    const selectedRows = rows.filter(row => selectedSet.has(lhPlace(row)));
    const selectedStats = routeStatsFor(selectedRows);
    renderRouteSummary(selectedStats, selectedCities);

    const bairroGroups = bairroRouteGroups(selectedRows);
    els.routeBairroTable.innerHTML = bairroGroups.length ? bairroGroups.map(group => {
      const stats = group.stats;
      return `
        <tr>
          <td>${html(group.city)} / ${html(group.bairro)}</td>
          <td>${number(stats.total)}</td>
          <td>${number(stats.delivered)}</td>
          <td>${number(stats.received)}</td>
          <td>${number(stats.assigned)}</td>
          <td>${number(stats.delivering)}</td>
          <td>${number(stats.socLH)}</td>
          <td>${number(stats.hold)}</td>
          <td>${number(routePending(stats))}</td>
          <td><button class="mini-button" data-open='${html(JSON.stringify({ kind: 'all', routePlace: group.city, bairro: group.bairro }))}'>Abrir</button></td>
        </tr>
      `;
    }).join('') : '<tr><td colspan="10">Escolha uma ou mais localidades após importar a planilha.</td></tr>';

    const selectedCityGroups = cityGroups.filter(group => selectedSet.has(group.name));
    els.routeSelectedCities.innerHTML = selectedCityGroups.length ? `
      <div class="route-selected-head">
        <div>
          <strong>Localidades selecionadas</strong>
          <span>${number(selectedStats.total)} ${plural(selectedStats.total, 'pacote', 'pacotes')} no total</span>
        </div>
        <div class="route-view-toggle" aria-label="Modo de visualização">
          <button class="mini-button ${state.routeViewMode === 'grid' ? 'active' : ''}" type="button" data-route-view="grid">Lado a lado</button>
          <button class="mini-button ${state.routeViewMode === 'list' ? 'active' : ''}" type="button" data-route-view="list">Um abaixo do outro</button>
        </div>
      </div>
      <div class="route-selected-list ${state.routeViewMode === 'list' ? 'stacked' : ''}">
        ${selectedCityGroups.map(group => `
          <button class="route-selected-city" type="button" data-route-city="${html(group.name)}" title="Remover ${html(group.name)} da rota">
            <span>${html(group.name)}</span>
            <strong>${number(group.stats.total)}</strong>
            <small>${number(routePending(group.stats))} pendentes</small>
          </button>
        `).join('')}
      </div>
    ` : `
      <div class="route-selected-empty">Nenhuma localidade selecionada.</div>
    `;

    els.routeCityTable.innerHTML = cityGroups.length ? cityGroups.map(group => {
      const stats = group.stats;
      const selected = selectedSet.has(group.name);
      return `
        <tr>
          <td>${html(group.name)}</td>
          <td>${number(stats.total)}</td>
          <td>${number(stats.delivered)}</td>
          <td>${number(stats.received)}</td>
          <td>${number(stats.assigned)}</td>
          <td>${number(stats.delivering)}</td>
          <td>${number(stats.socLH)}</td>
          <td>${number(stats.hold)}</td>
          <td>${number(routePending(stats))}</td>
          <td><button class="mini-button" data-route-city="${html(group.name)}">${selected ? 'Remover' : 'Adicionar'}</button></td>
        </tr>
      `;
    }).join('') : '<tr><td colspan="10">Nenhuma localidade carregada.</td></tr>';
  }

  function copyRouteSummary() {
    const selectedSet = new Set(state.routeCities || []);
    const city = state.routeCities.length ? state.routeCities.join(', ') : 'Sem localidade selecionada';
    const rows = state.rows.filter(row => availableForRoute(row) && selectedSet.has(lhPlace(row)));
    const stats = routeStatsFor(rows);
    const bairros = bairroRouteGroups(rows).slice(0, 20);
    const text = [
      `ROTA - ${city}`,
      `Total: ${number(stats.total)}`,
      `Delivered: ${number(stats.delivered)}`,
      `Pendentes: ${number(routePending(stats))}`,
      `Received: ${number(stats.received)}`,
      `Assigned: ${number(stats.assigned)}`,
      `Delivering: ${number(stats.delivering)}`,
      `SOC LH: ${number(stats.socLH)}`,
      `OnHold: ${number(stats.hold)}`,
      '',
      'Localidades selecionadas:',
      ...(state.routeCities.length ? state.routeCities.map(item => `- ${item}`) : ['- Nenhuma localidade selecionada']),
      '',
      'Localidade/Bairro:',
      ...(bairros.length ? bairros.map(group => `- ${group.city} / ${group.bairro}: ${number(group.stats.total)} total | ${number(routePending(group.stats))} pendentes`) : ['- Nenhum bairro carregado'])
    ].join('\n');
    navigator.clipboard?.writeText(text);
  }

  function renderAll() {
    rebuildPackages();
    LhGeo.loadTracking();
    conference.rebuild(state.importId ? importEpochFromId(state.importId) : 0);
    const stats = summarize();
    renderColumnReview();
    renderGlobalFilters();
    renderKpis(stats);
    renderGoals(stats);
    renderPriority(stats);
    renderCityRadar(stats);
    renderOperationMap(stats);
    renderManager(stats);
    renderHistory();
    renderQuality();
    refreshCepCount();
    renderManualCepRegistry();
    renderStatusDashboard();
    if (activeViewId() === 'lh-table') renderLhTable();
    if (activeViewId() === 'hub-assigned') renderHub();
    renderTables(stats);
    renderDamageView();
    if (activeViewId() === 'route') renderRouteCalculator();

    if (activeViewId() === 'search') renderSearch();
    els.emptyState.classList.toggle('hidden', stats.total > 0);
    els.lastUpdate.textContent = stats.total ? new Date().toLocaleString('pt-BR') : 'Aguardando importação';
    runWhenIdle(() => {
      repairVisibleText();
      refreshIcons();
    }, 500);
  }

  function nextFrame() {
    return new Promise(resolve => {
      if (window.requestAnimationFrame) requestAnimationFrame(() => resolve());
      else setTimeout(resolve, 0);
    });
  }

  function idleDelay(timeout = 250) {
    return new Promise(resolve => {
      if (window.requestIdleCallback) requestIdleCallback(() => resolve(), { timeout });
      else setTimeout(resolve, 0);
    });
  }

  function debounce(fn, delay = 180) {
    let timer = null;
    return (...args) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => fn(...args), delay);
    };
  }

  function runWhenIdle(fn, timeout = 350) {
    if (window.requestIdleCallback) {
      window.requestIdleCallback(() => fn(), { timeout });
      return;
    }
    window.setTimeout(fn, 0);
  }

  function isSpreadsheetImportName(filename) {
    return /\.(csv|xlsx|xls)$/i.test(clean(filename));
  }

  function isZipImportName(filename) {
    return /\.zip$/i.test(clean(filename));
  }

  function isSupportedImportName(filename) {
    return isSpreadsheetImportName(filename) || isZipImportName(filename);
  }

  function zipEntryDisplayName(zipName, entryName) {
    const safeEntry = clean(entryName).replace(/^\/+/, '');
    return `${clean(zipName)} > ${safeEntry}`;
  }

  function decodeZipEntryName(bytes, useUtf8) {
    if (!bytes?.length) return '';
    try {
      return new TextDecoder(useUtf8 ? 'utf-8' : 'utf-8').decode(bytes);
    } catch (error) {
      return Array.from(bytes, byte => String.fromCharCode(byte)).join('');
    }
  }

  function findZipEndOfCentralDirectory(view) {
    const minOffset = Math.max(0, view.byteLength - 22 - 65535);
    for (let offset = view.byteLength - 22; offset >= minOffset; offset -= 1) {
      if (view.getUint32(offset, true) === 0x06054b50) return offset;
    }
    return -1;
  }

  function listZipEntries(buffer) {
    const view = new DataView(buffer);
    const eocdOffset = findZipEndOfCentralDirectory(view);
    if (eocdOffset < 0) throw new Error('ZIP invÃ¡lido ou corrompido.');

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const centralDirectoryOffset = view.getUint32(eocdOffset + 16, true);
    if (centralDirectoryOffset === 0xffffffff) {
      throw new Error('ZIP64 ainda nÃ£o Ã© suportado nesta versÃ£o offline.');
    }

    const entries = [];
    let offset = centralDirectoryOffset;
    for (let index = 0; index < totalEntries; index += 1) {
      if (view.getUint32(offset, true) !== 0x02014b50) {
        throw new Error('NÃ£o foi possÃ­vel ler o Ã­ndice do ZIP.');
      }
      const flags = view.getUint16(offset + 8, true);
      const method = view.getUint16(offset + 10, true);
      const compressedSize = view.getUint32(offset + 20, true);
      const uncompressedSize = view.getUint32(offset + 24, true);
      const filenameLength = view.getUint16(offset + 28, true);
      const extraLength = view.getUint16(offset + 30, true);
      const commentLength = view.getUint16(offset + 32, true);
      const localHeaderOffset = view.getUint32(offset + 42, true);
      const nameBytes = new Uint8Array(buffer, offset + 46, filenameLength);
      const name = decodeZipEntryName(nameBytes, Boolean(flags & 0x0800)).replaceAll('\\', '/');
      entries.push({
        name,
        method,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
        directory: name.endsWith('/')
      });
      offset += 46 + filenameLength + extraLength + commentLength;
    }
    return entries;
  }

  async function inflateZipEntryData(compressedBuffer, method) {
    if (method === 0) return compressedBuffer;
    if (method !== 8) {
      throw new Error(`ZIP usa compressÃ£o nÃ£o suportada (${method}). Recompacte em ZIP comum ou envie a planilha fora do ZIP.`);
    }
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Seu navegador nÃ£o consegue descompactar ZIP offline. Use Chrome/Edge atualizado ou envie CSV/XLSX direto.');
    }
    try {
      const stream = new Blob([compressedBuffer]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return await new Response(stream).arrayBuffer();
    } catch (error) {
      throw new Error('NÃ£o foi possÃ­vel descompactar o ZIP. Envie um ZIP comum ou a planilha CSV/XLSX direto.');
    }
  }

  async function readZipEntryBuffer(zipBuffer, entry) {
    const view = new DataView(zipBuffer);
    const offset = entry.localHeaderOffset;
    if (view.getUint32(offset, true) !== 0x04034b50) {
      throw new Error(`Entrada invÃ¡lida no ZIP: ${entry.name}`);
    }
    const filenameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const dataOffset = offset + 30 + filenameLength + extraLength;
    const compressedBuffer = zipBuffer.slice(dataOffset, dataOffset + entry.compressedSize);
    const data = await inflateZipEntryData(compressedBuffer, entry.method);
    if (entry.uncompressedSize && data.byteLength !== entry.uncompressedSize) {
      console.warn('Tamanho extraÃ­do diferente do informado no ZIP', entry.name, data.byteLength, entry.uncompressedSize);
    }
    return data;
  }

  function fileFromZipEntry(zipFile, entry, data) {
    const filename = zipEntryDisplayName(zipFile.name, entry.name);
    const type = /\.csv$/i.test(entry.name)
      ? 'text/csv'
      : /\.xlsx$/i.test(entry.name)
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'application/vnd.ms-excel';
    return new File([data], filename, { type });
  }

  async function extractImportFilesFromZip(zipFile) {
    setCloudStatus(`ImportaÃ§Ã£o: abrindo ZIP ${zipFile.name}...`, 'warn');
    await nextFrame();
    const zipBuffer = await zipFile.arrayBuffer();
    const entries = listZipEntries(zipBuffer)
      .filter(entry => !entry.directory)
      .filter(entry => !/^__MACOSX\//i.test(entry.name))
      .filter(entry => isSpreadsheetImportName(entry.name));

    if (!entries.length) {
      throw new Error(`Nenhuma planilha CSV, XLSX ou XLS foi encontrada dentro de ${zipFile.name}.`);
    }

    const extracted = [];
    for (const entry of entries) {
      setCloudStatus(`ImportaÃ§Ã£o: extraindo ${entry.name}...`, 'warn');
      await nextFrame();
      const data = await readZipEntryBuffer(zipBuffer, entry);
      extracted.push(fileFromZipEntry(zipFile, entry, data));
    }
    return extracted;
  }

  async function prepareImportFiles(files) {
    const preparedFiles = [];
    const importNames = [];
    for (const file of files) {
      const filename = clean(file.name);
      if (isZipImportName(filename)) {
        const extracted = await extractImportFilesFromZip(file);
        extracted.forEach(item => {
          preparedFiles.push(item);
          importNames.push(item.name);
        });
      } else if (isSpreadsheetImportName(filename)) {
        preparedFiles.push(file);
        importNames.push(filename);
      }
    }
    return { files: preparedFiles, names: importNames };
  }

  function exportDay(names, epoch) {
    const days = new Set(names.map(name => name.match(/\d{4}-\d{2}-\d{2}/)?.[0]).filter(Boolean));
    if (days.size > 1) return '';
    return [...days][0] || new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Sao_Paulo'}).format(epoch);
  }

  function completeImport(rows, columns, names) {
    if (!state.rows.length || !columns.tracking) return;
    const day = exportDay(names, Date.now());
    if (!day || day !== exportDay(state.importFiles, importEpochFromId(state.importId))) return;
    const previous = new Map(state.rows.map(row => [packageKey(row), row]));
    for (const row of rows) {
      const get = field => clean(row[columns[field]] || row[field] || '');
      const put = (field, value) => { if (value) row[columns[field] || field] = value; };
      const br = trackingKey(get('tracking'));
      const old = previous.get(br);
      if (!old || !/^BR[A-Z0-9]+$/.test(br)) continue;
      const prior = geoSources.get(old) || old;
      const cep = normalizeCepDigits(get('cep'));
      const oldCep = sourceCep(prior);
      const missingCep = !cep || cep === '00000000';
      if (missingCep && oldCep) put('cep',oldCep);
      const currentCep=missingCep ? oldCep : cep;
      if ((!oldCep || currentCep === oldCep) && !LhGeo.point(row,currentCep)) {
        if (currentCep === oldCep && !get('city') && !get('bairro')) {
          put('city',raw(prior,'city'));
          put('bairro',raw(prior,'bairro'));
        }
        // Persist only area identifiers, never the previous customer's coordinates.
        const loc = sourceLocation(prior);
        if (loc.geo160) {
          row.geo160 = currentCep + loc.geo160.slice(loc.geo160.indexOf(':'));
          row.geo80 = loc.geo80;
          if(prior.spxGeo) row.spxGeo=prior.spxGeo;
        }
      }
      const id = driverIdKey(get('driverId'));
      const name = get('driver');
      const hasId = id && id !== '0';
      const hasName = name && !/^(sem driver|sem motorista|0|-|n\/a)$/i.test(name);
      const oldId = driverIdOf(old);
      const oldName = raw(old,'driver');
      if (!hasName && oldName && (!hasId || id === oldId)) put('driver',oldName);
      if (!hasId && oldId && (!hasName || normalizeTextKey(name) === normalizeTextKey(oldName))) put('driverId',oldId);
    }
  }

  const debouncedGlobalSearch = debounce(() => renderSearch(), 160);
  const debouncedModalSearch = debounce(() => renderModalRows(), 160);
  const debouncedDamagePreview = debounce(() => updateDamagePreview(), 140);

  function setImportBusy(isBusy, message = '') {
    importInProgress = isBusy;
    if (els.fileInput) els.fileInput.disabled = isBusy;
    document.getElementById('spxButton').disabled=isBusy;
    if (els.dropZone) {
      els.dropZone.classList.toggle('importing', isBusy);
      if (message) els.dropZone.setAttribute('title', message);
      else els.dropZone.removeAttribute('title');
    }
    [els.saveCloudBtn, els.loadCloudBtn].forEach(button => {
      if (button) button.disabled = isBusy;
    });
    if (message) setCloudStatus(message, isBusy ? 'warn' : 'ok');
  }

  function createImportWorker() {
    if (!window.Worker || !window.Blob || !window.URL) return null;
    const workerCode = `
      let libsReady = false;
      function postProgress(message) { self.postMessage({ type: 'progress', message }); }
      function cleanText(value) { return String(value ?? '').trim(); }
      function loadLibs(baseUrl) {
        if (!libsReady) {
          importScripts(baseUrl + 'vendor/xlsx.full.min.js');
          libsReady = true;
        }
      }
      function importWorkbookRows(buffer, filename, targetRows) {
        const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
        workbook.SheetNames.forEach(sheetName => {
          const sheet = workbook.Sheets[sheetName];
          const json = XLSX.utils.sheet_to_json(sheet, { defval: '', blankrows: false });
          for (let i = 0; i < json.length; i += 1) {
            targetRows.push({ ...json[i], __file: filename, __sheet: sheetName });
          }
        });
      }
      self.onmessage = async event => {
        const { files, baseUrl } = event.data || {};
        const rows = [];
        try {
          const list = Array.from(files || []);
          loadLibs(baseUrl);
          for (let i = 0; i < list.length; i += 1) {
            const file = list[i];
            const filename = cleanText(file.name);
            postProgress('Importando ' + filename + '...');
            if (filename.toLowerCase().endsWith('.zip')) {
              throw new Error('ZIP precisa ser extraido antes do modo rapido.');
            } else if (/\\.(csv|xlsx|xls)$/i.test(filename)) {
              const data = await file.arrayBuffer();
              importWorkbookRows(data, filename, rows);
            }
          }
          self.postMessage({ type: 'done', rows });
        } catch (error) {
          self.postMessage({ type: 'error', message: cleanText(error && error.message ? error.message : error) });
        }
      };
    `;
    try {
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      return new Worker(URL.createObjectURL(blob));
    } catch (error) {
      console.warn('createImportWorker', error);
      return null;
    }
  }

  function importFilesWithWorker(files) {
    const worker = createImportWorker();
    if (!worker) return Promise.reject(new Error('Worker indisponível'));
    const baseUrl = new URL('./', window.location.href).href;
    return new Promise((resolve, reject) => {
      let finished = false;
      const timeout = window.setTimeout(() => {
        if (finished) return;
        finished = true;
        worker.terminate();
        reject(new Error('A importação demorou demais no modo rápido.'));
      }, 120000);
      worker.onmessage = event => {
        const data = event.data || {};
        if (data.type === 'progress' && data.message) setCloudStatus(`Importação: ${data.message}`, 'warn');
        if (data.type === 'done') {
          finished = true;
          window.clearTimeout(timeout);
          worker.terminate();
          resolve(Array.isArray(data.rows) ? data.rows : []);
        }
        if (data.type === 'error') {
          finished = true;
          window.clearTimeout(timeout);
          worker.terminate();
          reject(new Error(data.message || 'Erro ao importar no modo rápido.'));
        }
      };
      worker.onerror = error => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timeout);
        worker.terminate();
        reject(error);
      };
      worker.postMessage({ files: Array.from(files), baseUrl });
    });
  }

  async function importFilesFallback(files) {
    const allRows = [];
    for (const file of files) {
      setCloudStatus(`Importação: lendo ${file.name}...`, 'warn');
      await nextFrame();
      await importExpectationFile(file, allRows);
      await idleDelay(80);
    }
    return allRows;
  }

  async function importSpx(file) {
    if (!file || importInProgress) return;
    const report=document.getElementById('spxReport');
    const show=message=>{
      document.getElementById('spxResult').textContent=message;
      report.hidden=false;
    };
    if(!state.rows.length) return show('Importe a LH do dia antes da coleta SPX.');
    const day=exportDay(state.importFiles,importEpochFromId(state.importId));
    const date=file.name.match(/\d{4}-\d{2}-\d{2}/)?.[0];
    if(date && day && date!==day) return show('Data da coleta diferente da LH aberta. Nenhuma alteração.');
    const source=state.sourceRows,session=saveSession;
    let worker,timer;
    setImportBusy(true);
    show('Cruzando a coleta SPX com a LH e as referências do IBGE…');
    try {
      const bytes=await file.arrayBuffer();
      worker=new Worker('spx-worker.js?v=1');
      const data=await new Promise((resolve,reject)=>{
        timer=setTimeout(()=>reject(Error('Tempo de processamento excedido.')),90000);
        worker.onerror=()=>reject(Error('Não foi possível carregar o processamento SPX.'));
        worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data);
        worker.postMessage({file:bytes,keys:state.rows.map(packageKey)},[bytes]);
      });
      if(session!==saveSession || source!==state.sourceRows) return;
      const matched=new Map(data.matches),updated=new Set();
      for(const row of source) {
        const key=packageKey(row),spx=matched.get(key);
        if(!spx)continue;
        if(Object.keys(spx).every(field=>row.spxGeo?.[field]===spx[field]))continue;
        row.spxGeo={...spx,at:Date.now()};
        updated.add(key);
      }
      if(updated.size) {
        LhGeo.invalidate();
        renderAll();
        scheduleCloudSave(400);
      }
      const locations=state.rows.filter(r=>matched.has(packageKey(r))).map(locationOf);
      const details=[
        number(matched.size)+' BRs na LH',number(updated.size)+' atualizadas',
        number(locations.filter(l=>l.neighborhood).length)+' com bairro',
        number(locations.filter(l=>l.estimate).length)+' estimados',
        number(data.absent)+' fora da LH'
      ];
      if(data.unmapped)details.push(data.unmapped+' fora da cobertura');
      if(data.invalid)details.push(data.invalid+' linhas inválidas');
      if(data.conflicts)details.push(data.conflicts+' BRs com coordenadas conflitantes');
      show('SPX · '+details.join(' · '));
    } catch(e) {
      if(session===saveSession)show('Coleta SPX: '+e.message);
    } finally {
      clearTimeout(timer);
      worker?.terminate();
      setImportBusy(false);
    }
  }

  async function handleFiles(files) {
    LhGeo.refresh();
    if (!files || !files.length) return;
    if (importInProgress) {
      setCloudStatus('Importação: aguarde o arquivo atual terminar antes de iniciar outra importação.', 'warn');
      return;
    }
    const selectedFiles = Array.from(files);
    const unsupportedFiles = selectedFiles.filter(file => !isSupportedImportName(file.name));
    if (unsupportedFiles.length) {
      alert(`Arquivo nao suportado nesta versao offline: ${unsupportedFiles.map(file => file.name).join(', ')}. Envie CSV, XLSX, XLS ou ZIP.`);
      return;
      alert(`Arquivo não suportado nesta versão offline: ${unsupportedFiles.map(file => file.name).join(', ')}. Envie CSV, XLSX ou XLS.`);
      return;
    }
    if (typeof XLSX === 'undefined' && !window.Worker) {
      alert('A biblioteca XLSX não carregou. Confira se a pasta vendor está junto do dashboard.');
      return;
    }

    setImportBusy(true, 'Importação: preparando arquivo...');
    await nextFrame();

    try {
      captureTreatmentRegistryFromRows();
      const prepared = await prepareImportFiles(selectedFiles);
      const validFiles = prepared.files;
      if (!validFiles.length) {
        alert('Nenhuma planilha valida foi encontrada. Envie a LH em CSV, XLSX, XLS ou ZIP.');
        return;
      }

      let allRows = [];
      try {
        allRows = await importFilesWithWorker(validFiles);
      } catch (workerError) {
        console.warn('importFilesWithWorker fallback', workerError);
        if (typeof XLSX === 'undefined') throw workerError;
        setCloudStatus('Importação: usando modo compatível...', 'warn');
        allRows = await importFilesFallback(validFiles);
      }

      if (!allRows.length) {
        alert('Nenhuma planilha valida foi encontrada. Envie a LH em CSV, XLSX, XLS ou ZIP.');
        return;
        alert('Nenhuma planilha válida foi encontrada. Envie a LH em CSV, XLSX ou XLS.');
        return;
      }

      setCloudStatus(`Importação: ${number(allRows.length)} linhas lidas. Montando dashboard...`, 'warn');
      await nextFrame();

      const detected=detectColumns(allRows);
      if(!detected.status && Object.keys(allRows[0]).some(k=>/^latitude$/i.test(k.trim()))) {
        throw Error('Use Importar geolocalização SPX para uma coleta sem status.');
      }
      completeImport(allRows, detected, prepared.names);
      document.getElementById('spxReport').hidden=true;
      state.sourceRows = allRows;
      state.importId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      state.importFiles = prepared.names;
      state.routeCities = [];
      state.routeCity = '';
      state.routeSelectionTouched = false;
      ensureRowIds();
      clearFilters();
      state.headers = detectHeaders(allRows);
      state.detectedColumns = detectColumns(allRows);
      state.columns = { ...state.detectedColumns };
      setCloudStatus(`Importação: aplicando tratativas salvas ${CLOUD_STATE_ENABLED ? 'na nuvem' : 'localmente'}...`, 'warn');
      await syncProtectedDataFromCloud({ silent: true, applyToRows: false });
      applyDamageRegistryToRows();
      applyTreatmentRegistryToRows();

      await nextFrame();
      renderAll();
      saveCurrentImport(state.stats);
      setView('dashboard');
      setCloudStatus(`Importação concluída: ${number(state.rows.length)} BRs únicas. Salvando ${CLOUD_STATE_ENABLED ? 'na nuvem' : 'localmente'}...`, 'ok');
      scheduleCloudSave(1200);
    } catch (error) {
      console.error('handleFiles', error);
      setCloudStatus(`Importação: erro ao processar arquivo (${friendlyCloudError(error)}).`, 'error');
      alert(`Erro ao importar: ${friendlyCloudError(error)}.`);
    } finally {
      if (els.fileInput) els.fileInput.value = '';
      setImportBusy(false);
    }
  }

  async function importExpectationFile(file, targetRows) {
    const filename = clean(file.name);
    if (isZipImportName(filename)) {
      const extracted = await extractImportFilesFromZip(file);
      for (const item of extracted) {
        await importExpectationFile(item, targetRows);
      }
      return;
    }
    if (!isSpreadsheetImportName(filename)) return;
    const data = await file.arrayBuffer();
    importWorkbookRows(data, filename, targetRows);
  }

  function importWorkbookRows(data, filename, targetRows) {
    const workbook = XLSX.read(data, { type: 'array' });
    workbook.SheetNames.forEach(sheetName => {
      const json = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: '' });
      json.forEach(row => targetRows.push({ ...row, __file: filename, __sheet: sheetName }));
    });
  }

  function openDetails(filter, title) {
    state.currentFilter = filter;
    state.currentRows = filteredRows(filter);
    els.modalTitle.textContent = title || 'Detalhes';
    resetModalFilters();
    renderModalFilterOptions();
    renderModalRows();
    els.modal.showModal();
    refreshIcons();
  }

  function resetModalFilters() {
    state.modalFilters = {
      search: '',
      status: '',
      city: '',
      bairro: '',
      driver: '',
      sort: 'default'
    };
    if (els.modalSearch) els.modalSearch.value = '';
    if (els.modalStatusFilter) els.modalStatusFilter.value = '';
    if (els.modalCityFilter) els.modalCityFilter.value = '';
    if (els.modalBairroFilter) els.modalBairroFilter.value = '';
    if (els.modalDriverFilter) els.modalDriverFilter.value = '';
    if (els.modalSortFilter) els.modalSortFilter.value = 'default';
  }

  function modalOptionList(rows, getter) {
    return Array.from(new Set(rows.map(getter).map(clean).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' }));
  }

  function fillModalSelect(select, options, emptyLabel, currentValue) {
    if (!select) return;
    select.innerHTML = `<option value="">${html(emptyLabel)}</option>${options.map(option => `<option value="${html(option)}">${html(option)}</option>`).join('')}`;
    select.value = options.includes(currentValue) ? currentValue : '';
  }

  function renderModalFilterOptions() {
    const baseRows = state.currentRows || [];
    const cityRows = state.modalFilters.status
      ? baseRows.filter(row => displayStatusOf(row) === state.modalFilters.status)
      : baseRows;
    const bairroRows = state.modalFilters.city
      ? cityRows.filter(row => value(row, 'city') === state.modalFilters.city)
      : cityRows;

    fillModalSelect(els.modalStatusFilter, modalOptionList(baseRows, row => displayStatusOf(row)), 'Todos', state.modalFilters.status);
    fillModalSelect(els.modalCityFilter, modalOptionList(cityRows, row => value(row, 'city')), 'Todas', state.modalFilters.city);
    fillModalSelect(els.modalBairroFilter, modalOptionList(bairroRows, row => value(row, 'bairro')), 'Todos', state.modalFilters.bairro);
    fillModalSelect(els.modalDriverFilter, modalOptionList(baseRows, row => value(row, 'driver')), 'Todos', state.modalFilters.driver);
    if (els.modalSortFilter) els.modalSortFilter.value = state.modalFilters.sort || 'default';
    if (els.modalSearch) els.modalSearch.value = state.modalFilters.search || '';
  }

  function modalSortValue(row, sort) {
    if (sort === 'city') return value(row, 'city');
    if (sort === 'bairro') return value(row, 'bairro');
    if (sort === 'status') return displayStatusOf(row);
    if (sort === 'driver') return value(row, 'driver') || value(row, 'driverId');
    if (sort === 'tracking') return value(row, 'tracking');
    return '';
  }

  function filteredModalRows() {
    const filters = state.modalFilters || {};
    const query = low(filters.search);
    const rows = (state.currentRows || []).filter(row => {
      if (filters.status && displayStatusOf(row) !== filters.status) return false;
      if (filters.city && value(row, 'city') !== filters.city) return false;
      if (filters.bairro && value(row, 'bairro') !== filters.bairro) return false;
      if (filters.driver && value(row, 'driver') !== filters.driver) return false;
      return !query || low(rowSearchText(row)).includes(query);
    });
    if (filters.sort && filters.sort !== 'default') {
      rows.sort((a, b) => modalSortValue(a, filters.sort).localeCompare(modalSortValue(b, filters.sort), 'pt-BR', { numeric: true, sensitivity: 'base' }));
    }
    return rows;
  }

  function renderModalRows(page = 0) {
    applyTreatmentRegistryToRows();
    renderModalHeader();
    const filteredRows = filteredModalRows();
    state.modalVisibleRows = filteredRows;
    els.modalSubtitle.textContent = `${number(filteredRows.length)} de ${number(state.currentRows.length)} pacotes encontrados`;
    const size = 100;
    const rows = filteredRows.slice(page * size, (page + 1) * size);
    if (filteredRows.length > size) {
      els.modalSubtitle.append(' · ' + (page + 1) + ' / ' + Math.ceil(filteredRows.length / size) + ' ');
      for (const delta of [-1,1]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'mini-button';
        button.textContent = delta < 0 ? 'Anterior' : 'Próxima';
        button.disabled = page + delta < 0 || (page + delta) * size >= filteredRows.length;
        button.onclick = () => {
          renderModalRows(page + delta);
          els.modalRows.closest('.table-wrap').scrollTop = 0;
        };
        els.modalSubtitle.append(button);
      }
    }
    const actionable = isReceivedActionModal();
    const damageDetail = isDamageDetailModal();
    els.modalRows.innerHTML = rows.map(row => {
      if (actionable) return renderReceivedActionRow(row);
      if (damageDetail) return renderDamageDetailRow(row);
      return `
      <tr>
        <td>${html(value(row, 'tracking'))}</td>
        <td>${statusPill(displayStatusOf(row))}</td>
        <td>${html(cepOf(row))}</td>
        ${geoCells(row)}
        <td>${html(value(row, 'driverId'))}</td>
        <td>${html(value(row, 'driver'))}</td>
        <td class="cf-note">${conference.treatmentHtml(brOf(row), latestTreatmentOf(row))}</td>
      </tr>
    `;
    }).join('') || `<tr><td colspan="10">Nada encontrado com os filtros atuais.</td></tr>`;
  }

  function renderModalHeader() {
      els.modalHeader.innerHTML = '<th>Tracking</th><th>Status</th><th>CEP</th><th>Cidade</th><th>Distrito</th><th>Bairro</th><th>Referência</th><th>Driver ID</th><th>Driver</th><th>Tratativa</th>';
  }

  function isReceivedActionModal() {
    return ['Hub_Received', 'SOC_LHTransported'].includes(state.currentFilter?.kind);
  }

  function isDamageDetailModal() {
    return state.currentFilter?.kind === 'Avaria';
  }

  function renderDamageDetailRow(row) {
    return `
      <tr>
        <td>${html(value(row, 'tracking'))}</td>
        <td>${statusPill(statusOf(row))}</td>
        <td>${html(cepOf(row))}</td>
        ${geoCells(row)}
        <td>${html(value(row, 'driverId'))}</td>
        <td>${html(value(row, 'driver'))}</td>
        <td class="cf-note">${conference.treatmentHtml(brOf(row), latestTreatmentOf(row, 'Avaria registrada'))}</td>
      </tr>
    `;
  }

  function renderReceivedActionRow(row) {
    const baseKind = state.currentFilter?.kind === 'SOC_LHTransported' || isSocLH(statusOf(row))
      ? 'SOC_LHTransported'
      : 'Hub_Received';
    const baseLabel = baseKind === 'SOC_LHTransported' ? 'SOC LH' : 'Received';
    return `
      <tr>
        <td>${html(value(row, 'tracking'))}</td>
        <td>
          <select class="status-action-select" data-status-row="${html(row.__txfRowId || '')}">
            <option value="${html(baseKind)}" ${latestStatusActionOf(row) === 'Criado AT' ? '' : 'selected'}>${html(baseLabel)}</option>
            <option value="Criado AT" ${latestStatusActionOf(row) === 'Criado AT' ? 'selected' : ''}>Criado AT</option>
          </select>
        </td>
        <td>${html(cepOf(row))}</td>
        ${geoCells(row)}
        <td>${html(value(row, 'driverId'))}</td>
        <td>${html(value(row, 'driver'))}</td>
        <td class="cf-note">${conference.treatmentHtml(brOf(row))}<textarea class="treatment-input" aria-label="Tratativa manual" data-treatment-row="${html(row.__txfRowId || '')}" rows="2" placeholder="Tratativa manual">${html(latestTreatmentOf(row, ''))}</textarea>
        </td>
      </tr>
    `;
  }

  function updateReceivedAction(rowId, action) {
    const row = state.rows.find(item => item.__txfRowId === rowId);
    if (!row) return;
    if (action === 'Criado AT') {
      row.__txfStatusAction = 'Criado AT';
      row.__txfStatusOverride = 'Hub_Assigned';
      if (!row.__txfTratativa) row.__txfTratativa = 'Criado AT';
    } else {
      row.__txfStatusAction = '';
      row.__txfStatusOverride = '';
    }
    rememberTreatment(row);
    renderAll();
    state.currentRows = filteredRows(state.currentFilter || { kind: 'Hub_Received' });
    renderModalFilterOptions();
    renderModalRows();
    if (state.rows.length) {
      markCloudDirty();
      scheduleCloudSave(700, { markDirty: false });
    }
  }

  function updateTreatment(rowId, text) {
    const row = state.rows.find(item => item.__txfRowId === rowId);
    if (!row) return;
    const nextTreatment = clean(text);
    if ((latestTreatmentOf(row, '')) === nextTreatment) return;
    row.__txfTratativa = nextTreatment;
    const key = trackingKey(value(row, 'tracking'));
    if (row.__txfDamage && state.damageRegistry[key]) {
      state.damageRegistry[key].treatment = row.__txfTratativa;
    }
    rememberTreatment(row, { forceTouch: true });
    scheduleManagerSummaryRefresh(120);
    scheduleCloudSave(2500);
  }

  function syncTreatmentUi(rowId) {
    const row = state.rows.find(item => item.__txfRowId === rowId);
    const active = activeViewId();
    if (active === 'received') renderReceivedMonitor();
    else if (active === 'soc-lh') renderSocLhMonitor();
    else if (active === 'on-hold') renderOnHoldMonitor();
    else if (active === 'damage' || row?.__txfDamage) renderDamageView();
  }

  function rowSearchText(row) {
    return [
      value(row, 'tracking'),
      statusOf(row),
      cepOf(row),
      value(row, 'city'),
      value(row, 'bairro'),
      locationOf(row).origin,
      value(row, 'driverId'),
      value(row, 'driver'),
      combinedTreatment(row, ''),
      latestStatusActionOf(row)
    ].join(' ');
  }

  function renderSearch() {
    const query = low(els.searchInput.value);
    if (!query) {
      els.searchResults.innerHTML = '';
      return;
    }
    const rows = state.rows.filter(row => low(rowSearchText(row)).includes(query)).slice(0, 80);
    els.searchResults.innerHTML = rows.map(row => `
      <button class="list-row" type="button" data-open='${html(JSON.stringify({ kind: 'all', tracking: value(row, 'tracking') }))}'>
        <span><strong>${html(value(row, 'tracking'))}</strong><span>${html(statusOf(row))} | ${html(cepOf(row))} | ${html(value(row, 'city'))} | ${html(value(row, 'bairro'))} | ${html(value(row, 'driverId'))} | ${html(value(row, 'driver'))}</span></span>
        <b class="severity normal">Abrir</b>
      </button>
    `).join('') || '<p class="muted">Nada encontrado.</p>';
  }

  function clipboardCell(input) {
    const text = String(input ?? '').replace(/[\t\r\n\u2028\u2029]+/g, ' ').trim();
    return /^[=+@"-]/.test(text) ? "'" + text : text;
  }

  function packageFields(row) {
    const status = displayStatusOf(row);
    return [value(row, 'tracking'), statusConfig[status]?.label || status, cepOf(row),
      value(row, 'city'), value(row, 'bairro'), value(row, 'driverId'), value(row, 'driver')];
  }

  function packageReportRow(row) {
    return [...packageFields(row),
      conference.copyTreatment(brOf(row), latestStatusActionOf(row), latestTreatmentOf(row))
    ].map(v => String(v ?? ''));
  }

  let lhExportWorker = null;
  function exportLhTable(hub = false) {
    if (lhExportWorker) return;
    const rows = filteredLhRows(hub ? state.hub : state.lhTable);
    if (!rows.length) return;
    const btn = hub ? document.getElementById('hubExport') : els.lhExportBtn;
    const filename = hub ? 'Hub-Atribuidos.xlsx' : 'Tabela-LH-' + state.lhTable.status + '.xlsx';
    const sheetName = hub ? 'Hub Atribuídos' : 'Tabela LH';
    btn.disabled = true;
    btn.querySelector('span').textContent = 'Gerando Excel…';
    function finish(error) {
      lhExportWorker?.terminate();
      lhExportWorker = null;
      btn.querySelector('span').textContent = 'Exportar Excel';
      btn.disabled = !filteredLhRows(hub ? state.hub : state.lhTable).length;
      if (hub && activeViewId() === 'lh-table') els.lhExportBtn.disabled = !filteredLhRows(state.lhTable).length;
      if (!hub && activeViewId() === 'hub-assigned') document.getElementById('hubExport').disabled = !filteredLhRows(state.hub).length;
      if (error) alert('Não foi possível exportar ' + sheetName + '. ' + error);
    }
    try {
      lhExportWorker = new Worker('bipagem-worker.js?v=hub-atr1');
      lhExportWorker.onerror = () => finish('Confira a conexão e tente novamente.');
      lhExportWorker.onmessage = ({data}) => {
        if (data.error) return finish(data.error);
        try {
          const link = document.createElement('a');
          link.download = filename;
          link.href = URL.createObjectURL(new Blob([data.buffer], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        } finally { finish(); }
      };
      const exportRows = rows.map(row => {
        const fields = packageReportRow(row);
        const loc = locationOf(row);
        fields.splice(4, 1, lhDistrictName(loc) || loc.district, loc.neighborhood, loc.origin);
        return fields;
      });
      lhExportWorker.postMessage({exportRows, sheetName});
    } catch (error) { finish(error.message); }
  }

  async function copyRows(rows) {
    const lines = ['BR\tSTATUS\tCEP\tCIDADE\tBAIRRO\tID\tDRIVER\tTRATATIVA'];
    for (const row of rows) {
      lines.push(packageReportRow(row).map(clipboardCell).join('\t'));
    }
    try {
      await navigator.clipboard.writeText(lines.join('\r\n'));
    } catch {
      alert('Não foi possível copiar a lista. Verifique a permissão da área de transferência.');
    }
  }

  function downloadPending() {
    const rows = filteredRows({ kind: 'notDelivered' });
    if (state.rows.length) saveCloudState();
    downloadRowsCsv(rows, 'pendentes-txf.csv');
  }

  function exportHistory() {
    const header = ['Data', 'Arquivos', 'Total', 'Delivered', 'Pendentes', 'Received', 'Assigned', 'Delivering', 'SOC LH', 'OnHold', 'SLA'];
    const body = uniqueHistory().map(item => [
      new Date(item.date).toLocaleString('pt-BR'),
      item.files.join(' | '),
      item.total,
      item.delivered,
      item.pending,
      item.received,
      item.assigned,
      item.delivering,
      item.socLH || 0,
      item.hold,
      item.sla.toFixed(2).replace('.', ',') + '%'
    ]);
    const csv = [header, ...body].map(line => line.map(cell => `"${clean(cell).replaceAll('"', '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'historico-importacoes-txf.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function exportVisibleRows() {
    if (state.rows.length) saveCloudState();
    downloadRowsCsv(visibleRows(), 'visao-filtrada-txf.csv');
  }

  function exportIssues() {
    const header = ['Tipo', 'Titulo', 'Detalhe'];
    const body = state.issues.map(issue => [issue.type, issue.title, issue.detail]);
    downloadCsv([header, ...body], 'problemas-dados-txf.csv');
  }

  function sortTableByHeader(th) {
    const table = th.closest('table');
    const tbody = table?.querySelector('tbody');
    if (!table || !tbody) return;
    const index = Array.from(th.parentElement.children).indexOf(th);
    const direction = th.dataset.sortDir === 'asc' ? 'desc' : 'asc';
    th.parentElement.querySelectorAll('th').forEach(cell => delete cell.dataset.sortDir);
    th.dataset.sortDir = direction;
    const rows = Array.from(tbody.querySelectorAll('tr'));
    rows.sort((a, b) => compareCells(a.children[index]?.textContent || '', b.children[index]?.textContent || '', direction));
    rows.forEach(row => tbody.appendChild(row));
  }

  function compareCells(a, b, direction) {
    const na = Number(clean(a).replace(/\./g, '').replace(',', '.'));
    const nb = Number(clean(b).replace(/\./g, '').replace(',', '.'));
    const result = Number.isFinite(na) && Number.isFinite(nb)
      ? na - nb
      : clean(a).localeCompare(clean(b), 'pt-BR', { numeric: true, sensitivity: 'base' });
    return direction === 'asc' ? result : -result;
  }

  function downloadRowsCsv(rows, filename) {
    const includeTreatment = rows.some(row => combinedTreatment(row) || row.__txfStatusAction);
    const header = ['Tracking', 'Status', 'CEP', 'Cidade', 'Bairro', 'Driver ID', 'Driver'].concat(includeTreatment ? ['Ação', 'Tratativa'] : []);
    const body = rows.map(row => [
      value(row, 'tracking'),
      statusOf(row),
      cepOf(row),
      value(row, 'city'),
      value(row, 'bairro'),
      value(row, 'driverId'),
      value(row, 'driver'),
      ...(includeTreatment ? [latestStatusActionOf(row), combinedTreatment(row, '')] : [])
    ]);
    downloadCsv([header, ...body], filename);
  }

  function downloadCsv(lines, filename) {
    const csv = lines.map(line => line.map(cell => `"${clean(cell).replaceAll('"', '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function bindAuthEvents() {
    if (authEventsBound) return;
    authEventsBound = true;
    els.authForm?.addEventListener('submit', handleAuthSubmit);
    els.logoutBtn?.addEventListener('click', handleLogout);
  }

  function bindEvents() {
    document.querySelectorAll('.nav-button').forEach(button => {
      if (button.dataset.view) button.addEventListener('click', () => setView(button.dataset.view));
    });
    els.monitorToggle?.addEventListener('click', () => toggleMonitoring());
    els.statusToggle?.addEventListener('click', () => toggleStatusMenu());
    els.toolsToggle?.addEventListener('click', () => toggleTools());


    document.body.addEventListener('click', event => {
      const filterButton = event.target.closest('[data-filter]');
      if (filterButton) {
        openDetails({ kind: filterButton.dataset.filter }, detailTitle(filterButton.dataset.filter));
      }

      const place = event.target.closest('[data-lh-place]');
      if (place) {
        if (place.closest('#hub-assigned')) {
          Object.assign(state.hub, {cities:place.dataset.lhPlace ? [place.dataset.lhPlace] : [], bairros:[], bairro:''});
          renderHub();
          document.getElementById('hub-assigned').scrollIntoView({block:'start'});
          return;
        }
        Object.assign(state.lhTable, {cities:place.dataset.lhPlace ? [place.dataset.lhPlace] : [], bairros:[], bairro:'', district:''});
        renderLhTable();
        els.lhTableView.scrollIntoView({block:'start'});
        return;
      }
      const openButton = event.target.closest('[data-open]');
      if (openButton) {
        const filter = JSON.parse(openButton.dataset.open);
        if (filter.avulsos) {
          openDetails(filter, 'Avulsos em Received');
          return;
        }
        if (openButton.closest('#lh-table')) filter.fromLh = true;
        if (openButton.closest('#hub-assigned')) {
          openDetails({...filter, fromLh:true, fromHub:true}, filter.bairro || filter.city || 'Hub Atribuídos');
          return;
        }
        if (filter.tracking) {
          const tracking = filter.tracking;
          state.currentFilter = { ...filter, kind: filter.kind || 'all' };
          state.currentRows = filteredRows(state.currentFilter);
          els.modalTitle.textContent = `BR: ${tracking}`;
          resetModalFilters();
          renderModalFilterOptions();
          renderModalRows();
          els.modal.showModal();
          refreshIcons();
          return;
        }
        openDetails(filter, filter.driver ? `Driver: ${filter.driver}` : 'Detalhes');
      }

      const cityButton = event.target.closest('[data-city]');
      if (cityButton) {
        const kind = cityButton.dataset.cityKind || 'notDelivered';
        const label = kind === 'Delivered' ? 'Entregues' : kind === 'Hub_Assigned' ? 'Hub Assigned' : 'Pendentes';
        openDetails({ kind, city: cityButton.dataset.city }, `${label}: ${cityButton.dataset.city}`);
      }

      const regionButton = event.target.closest('[data-region]');
      if (regionButton) {
        const region = regionButton.dataset.region;
        state.currentFilter = { kind: 'notDelivered', region };
        state.currentRows = rowsByRegion(region);
        els.modalTitle.textContent = `Região: ${region}`;
        resetModalFilters();
        renderModalFilterOptions();
        renderModalRows();
        els.modal.showModal();
        refreshIcons();
      }

      const removeDamageButton = event.target.closest('[data-remove-damage]');
      if (removeDamageButton) removeDamageEntry(removeDamageButton.dataset.removeDamage);

      const deleteCepButton = event.target.closest('[data-delete-cep]');
      if (deleteCepButton) removeManualCepEntry(deleteCepButton.dataset.deleteCep);

      const routeCityButton = event.target.closest('[data-route-city]');
      if (routeCityButton) {
        const city = routeCityButton.dataset.routeCity;
        const selected = new Set(state.routeCities || []);
        if (selected.has(city)) selected.delete(city);
        else selected.add(city);
        setRouteCities(Array.from(selected));
        setView('route');
      }

      const routeViewButton = event.target.closest('[data-route-view]');
      if (routeViewButton) {
        state.routeViewMode = routeViewButton.dataset.routeView === 'list' ? 'list' : 'grid';
        renderRouteCalculator();
      }

      const viewJump = event.target.closest('[data-view-jump]');
      if (viewJump) setView(viewJump.dataset.viewJump);
      const sortHeader = event.target.closest('th');
      if (sortHeader) sortTableByHeader(sortHeader);
    });

    document.body.addEventListener('change', event => {
      const cityMultiAll = event.target.closest('[data-city-multi-all]');
      if (cityMultiAll) {
        updateCityMultiSelection(cityMultiAll.dataset.cityMultiAll, '', cityMultiAll.checked, true);
        return;
      }

      const cityMulti = event.target.closest('[data-city-multi]');
      if (cityMulti) {
        updateCityMultiSelection(cityMulti.dataset.cityMulti, cityMulti.value, cityMulti.checked);
        return;
      }

      const lhBairroMultiAll = event.target.closest('[data-lh-bairro-multi-all]');
      if (lhBairroMultiAll) {
        updateLhBairroSelection('', lhBairroMultiAll.checked, true);
        return;
      }

      const lhBairroMulti = event.target.closest('[data-lh-bairro-multi]');
      if (lhBairroMulti) {
        updateLhBairroSelection(lhBairroMulti.value, lhBairroMulti.checked);
        return;
      }

      const statusSelect = event.target.closest('[data-status-row]');
      if (statusSelect) updateReceivedAction(statusSelect.dataset.statusRow, statusSelect.value);

      const routeCheck = event.target.closest('[data-route-city-check]');
      if (routeCheck) {
        const selected = new Set(state.routeCities || []);
        if (routeCheck.checked) selected.add(routeCheck.value);
        else selected.delete(routeCheck.value);
        setRouteCities(Array.from(selected));
      }
    });

    document.body.addEventListener('input', event => {
      const treatmentInput = event.target.closest('[data-treatment-row]');
      if (treatmentInput) updateTreatment(treatmentInput.dataset.treatmentRow, treatmentInput.value);
    });

    document.body.addEventListener('focusout', event => {
      const treatmentInput = event.target.closest('[data-treatment-row]');
      if (!treatmentInput) return;
      syncTreatmentUi(treatmentInput.dataset.treatmentRow);
      refreshManagerSummaryNow();
      if (state.rows.length) scheduleCloudSave(400, { markDirty: false });
    });

    els.fileInput.addEventListener('change', event => handleFiles(event.target.files));
    const spxFile=document.getElementById('spxFile');
    document.getElementById('spxButton').onclick=()=>spxFile.click();
    spxFile.onchange=()=>{importSpx(spxFile.files[0]);spxFile.value='';};
    document.getElementById('spxClose').onclick=()=>document.getElementById('spxReport').hidden=true;
    els.damageTracking.addEventListener('input', debouncedDamagePreview);
    els.damageForm.addEventListener('submit', event => {
      event.preventDefault();
      addDamageEntry();
    });
    els.manualCepForm?.addEventListener('submit', addManualCepEntry);
    els.routeDefaultBtn.addEventListener('click', () => {
      const cityGroups = groupedRouteStats(state.rows.filter(availableForRoute), lhPlace);
      setRouteCities(routeCityDefaults(cityGroups));
    });
    els.routeAllBtn.addEventListener('click', () => {
      const cityGroups = groupedRouteStats(state.rows.filter(availableForRoute), lhPlace);
      setRouteCities(cityGroups.map(group => group.name));
    });
    els.routeClearBtn.addEventListener('click', () => setRouteCities([]));
    els.lhExportBtn.addEventListener('click', () => exportLhTable());
    const hubMode = document.getElementById('hubMode');
    hubMode.innerHTML = document.getElementById('lhGeoMode').innerHTML;
    hubMode.onchange = () => { state.hub.mode = hubMode.value; renderHub(); };
    document.getElementById('hubDistrict').onchange = event => {
      Object.assign(state.hub, {district:event.target.value, cities:[], bairros:[]});
      renderHub();
    };
    document.getElementById('hubReset').onclick = () => {
      state.hub = { cities: [], bairros: [], status: 'assigned' };
      renderHub();
    };
    document.getElementById('hubPrev').onclick = () => renderHubPage(hubPage - 1);
    document.getElementById('hubNext').onclick = () => renderHubPage(hubPage + 1);
    document.getElementById('hubExport').onclick = () => exportLhTable(true);
    for (const [id, key] of [['lhDistrict','district'],['lhGeoMode','mode']]) {
      document.getElementById(id).addEventListener('change', event => {
        state.lhTable[key] = event.target.value;
        renderLhTable();
      });
    }
    els.lhStatusFilter?.addEventListener('change', () => {
      state.lhTable.status = els.lhStatusFilter.value || 'all';
      renderLhTable();
    });
    els.receivedCityFilter?.addEventListener('change', event => {
      if (event.target.closest('[data-city-multi], [data-city-multi-all]')) return;
    });
    els.receivedBairroFilter.addEventListener('change', () => {
      state.receivedMonitor.bairro = els.receivedBairroFilter.value;
      renderReceivedMonitor();
    });
    els.receivedSort.addEventListener('change', () => {
      state.receivedMonitor.sort = els.receivedSort.value === 'asc' ? 'asc' : 'desc';
      renderReceivedMonitor();
    });
    const debouncedReceivedSearch = debounce(() => {
      const rows = receivedMonitorRows().filter(row => {
        if (!citySelectionMatches(row, state.receivedMonitor)) return false;
        if (state.receivedMonitor.bairro && value(row, 'bairro') !== state.receivedMonitor.bairro) return false;
        return true;
      });
      renderReceivedSearch(rows);
    }, 160);
    els.receivedSearch.addEventListener('input', () => {
      state.receivedMonitor.search = els.receivedSearch.value;
      debouncedReceivedSearch();
    });
    els.assignedCityFilter.addEventListener('change', () => {
      state.assignedMonitor.city = els.assignedCityFilter.value;
      state.assignedMonitor.bairro = '';
      renderAssignedMonitor();
    });
    els.assignedBairroFilter.addEventListener('change', () => {
      state.assignedMonitor.bairro = els.assignedBairroFilter.value;
      renderAssignedMonitor();
    });
    els.assignedSort.addEventListener('change', () => {
      state.assignedMonitor.sort = els.assignedSort.value === 'asc' ? 'asc' : 'desc';
      renderAssignedMonitor();
    });
    const debouncedAssignedSearch = debounce(() => {
      const rows = assignedMonitorRows().filter(row => {
        if (state.assignedMonitor.city && value(row, 'city') !== state.assignedMonitor.city) return false;
        if (state.assignedMonitor.bairro && value(row, 'bairro') !== state.assignedMonitor.bairro) return false;
        return true;
      });
      renderAssignedSearch(rows);
    }, 160);
    els.assignedSearch.addEventListener('input', () => {
      state.assignedMonitor.search = els.assignedSearch.value;
      debouncedAssignedSearch();
    });
    els.socLhCityFilter?.addEventListener('change', event => {
      if (event.target.closest('[data-city-multi], [data-city-multi-all]')) return;
    });
    els.socLhBairroFilter.addEventListener('change', () => {
      state.socLhMonitor.bairro = els.socLhBairroFilter.value;
      renderSocLhMonitor();
    });
    els.socLhSort.addEventListener('change', () => {
      state.socLhMonitor.sort = els.socLhSort.value === 'asc' ? 'asc' : 'desc';
      renderSocLhMonitor();
    });
    const debouncedSocLhSearch = debounce(() => {
      const rows = socLhMonitorRows().filter(row => {
        if (!citySelectionMatches(row, state.socLhMonitor)) return false;
        if (state.socLhMonitor.bairro && value(row, 'bairro') !== state.socLhMonitor.bairro) return false;
        return true;
      });
      renderSocLhSearch(rows);
    }, 160);
    els.socLhSearch.addEventListener('input', () => {
      state.socLhMonitor.search = els.socLhSearch.value;
      debouncedSocLhSearch();
    });
    els.onHoldCityFilter.addEventListener('change', () => {
      state.onHoldMonitor.city = els.onHoldCityFilter.value;
      state.onHoldMonitor.bairro = '';
      state.onHoldMonitor.driver = '';
      renderOnHoldMonitor();
    });
    els.onHoldBairroFilter.addEventListener('change', () => {
      state.onHoldMonitor.bairro = els.onHoldBairroFilter.value;
      state.onHoldMonitor.driver = '';
      renderOnHoldMonitor();
    });
    els.onHoldDriverFilter.addEventListener('change', () => {
      state.onHoldMonitor.driver = els.onHoldDriverFilter.value;
      renderOnHoldMonitor();
    });
    els.onHoldSort.addEventListener('change', () => {
      state.onHoldMonitor.sort = els.onHoldSort.value === 'asc' ? 'asc' : 'desc';
      renderOnHoldMonitor();
    });
    const debouncedOnHoldSearch = debounce(() => {
      const rows = onHoldMonitorRows().filter(row => {
        if (state.onHoldMonitor.city && value(row, 'city') !== state.onHoldMonitor.city) return false;
        if (state.onHoldMonitor.bairro && value(row, 'bairro') !== state.onHoldMonitor.bairro) return false;
        if (state.onHoldMonitor.driver && value(row, 'driver') !== state.onHoldMonitor.driver) return false;
        return true;
      });
      renderOnHoldSearch(rows);
    }, 160);
    els.onHoldSearch.addEventListener('input', () => {
      state.onHoldMonitor.search = els.onHoldSearch.value;
      debouncedOnHoldSearch();
    });
    els.searchInput.addEventListener('input', debouncedGlobalSearch);
    els.modalSearch.addEventListener('input', () => {
      state.modalFilters.search = els.modalSearch.value;
      debouncedModalSearch();
    });
    els.modalStatusFilter.addEventListener('change', () => {
      state.modalFilters.status = els.modalStatusFilter.value;
      renderModalFilterOptions();
      renderModalRows();
    });
    els.modalCityFilter.addEventListener('change', () => {
      state.modalFilters.city = els.modalCityFilter.value;
      state.modalFilters.bairro = '';
      renderModalFilterOptions();
      renderModalRows();
    });
    els.modalBairroFilter.addEventListener('change', () => {
      state.modalFilters.bairro = els.modalBairroFilter.value;
      renderModalRows();
    });
    els.modalDriverFilter.addEventListener('change', () => {
      state.modalFilters.driver = els.modalDriverFilter.value;
      renderModalRows();
    });
    els.modalSortFilter.addEventListener('change', () => {
      state.modalFilters.sort = els.modalSortFilter.value || 'default';
      renderModalRows();
    });
    els.modalClearFiltersBtn.addEventListener('click', () => {
      resetModalFilters();
      renderModalFilterOptions();
      renderModalRows();
    });
    els.copyRowsBtn.addEventListener('click', () => copyRows(filteredModalRows()));
    els.copySummaryBtn.addEventListener('click', () => navigator.clipboard?.writeText(state.summary || 'Importe os arquivos para gerar o resumo.'));
    els.copyMissionBtn.addEventListener('click', () => navigator.clipboard?.writeText(state.summary || 'Importe os arquivos para gerar a missão.'));
    els.copyMapBtn.addEventListener('click', () => navigator.clipboard?.writeText(state.mapSummary || 'Importe os arquivos para gerar o mapa operacional.'));
    els.copyRouteBtn.addEventListener('click', copyRouteSummary);

    els.copyManagerBtn.addEventListener('click', () => {
      refreshManagerSummaryNow();
      navigator.clipboard?.writeText(state.managerText || 'Importe os arquivos para gerar o resumo gerencial.');
    });
    els.copyActionPlanBtn.addEventListener('click', () => navigator.clipboard?.writeText(state.actionPlanText || 'Importe os arquivos para gerar o plano de ação.'));
    els.downloadPendingBtn.addEventListener('click', downloadPending);
    els.saveCloudBtn.addEventListener('click', () => saveCloudState());
    els.loadCloudBtn.addEventListener('click', () => loadCloudState());
    els.exportVisibleBtn.addEventListener('click', exportVisibleRows);
    els.exportIssuesBtn.addEventListener('click', exportIssues);
    els.exportHistoryBtn.addEventListener('click', exportHistory);
    els.clearHistoryBtn.addEventListener('click', () => {
      state.history = [];
      persistHistory();
      renderAll();
    });
    els.applyColumnsBtn.addEventListener('click', async () => {
      els.columnMapper.querySelectorAll('select').forEach(select => {
        state.columns[select.dataset.columnType] = select.value;
      });
      setCloudStatus('Colunas: aplicando ajustes...', 'warn');
      await nextFrame();
      renderAll();
      saveCurrentImport(state.stats);
      setView('dashboard');
      setCloudStatus('Colunas aplicadas. Salvando localmente...', 'ok');
      scheduleCloudSave(900);
    });
    els.resetColumnsBtn.addEventListener('click', () => {
      state.detectedColumns = detectColumns(state.sourceRows);
      state.columns = { ...state.detectedColumns };
      renderAll();
    });
    els.globalStatusFilter.addEventListener('change', event => {
      state.filters.status = event.target.value;
      renderAll();
    });
    els.globalCityFilter.addEventListener('change', event => {
      state.filters.city = event.target.value;
      renderAll();
    });
    els.globalDriverFilter.addEventListener('change', event => {
      state.filters.driver = event.target.value;
      renderAll();
    });

    document.querySelectorAll('[data-quick-filter]').forEach(button => {
      button.addEventListener('click', () => {
        const type = button.dataset.quickFilter;
        clearFilters();
        if (type === 'pending') state.filters.status = 'notDelivered';
        if (type === 'teixeira') state.filters.scope = 'teixeira';
        if (type === 'interior') state.filters.scope = 'interior';
        renderAll();
      });
    });

    ['dragenter', 'dragover'].forEach(type => els.dropZone.addEventListener(type, event => {
      event.preventDefault();
      els.dropZone.classList.add('dragging');
    }));
    ['dragleave', 'drop'].forEach(type => els.dropZone.addEventListener(type, event => {
      event.preventDefault();
      els.dropZone.classList.remove('dragging');
    }));
    els.dropZone.addEventListener('drop', event => handleFiles(event.dataTransfer.files));
  }

  function setView(id, options = {}) {
    const nextId = validViewId(id);
    document.querySelectorAll('.view').forEach(view => view.classList.toggle('active', view.id === nextId));
    document.querySelectorAll('.nav-button').forEach(button => button.classList.toggle('active', button.dataset.view === nextId));
    const statusView = ['lh-table', 'hub-assigned', 'received', 'soc-lh'].includes(nextId);
    els.statusToggle?.classList.toggle('active', statusView);

    const active = document.querySelector(`.nav-button[data-view="${nextId}"] span`);
    document.getElementById('viewTitle').textContent = active ? active.textContent : 'Dashboard';
    setToolsOpen(['history', 'search'].includes(nextId));
    setMonitoringOpen(['received', 'assigned', 'soc-lh', 'on-hold'].includes(nextId));
    setStatusOpen(statusView);
    if (els.emptyState) els.emptyState.classList.toggle('hidden', (state.stats?.total || 0) > 0);
    if (options.persist !== false) rememberViewId(nextId);
    conference.render();
    if (nextId === 'received') renderReceivedMonitor();
    if (nextId === 'assigned') renderAssignedMonitor();
    if (nextId === 'soc-lh') renderSocLhMonitor();
    if (nextId === 'lh-table') renderLhTable();
    if (nextId === 'hub-assigned') renderHub();
    if (nextId === 'route') renderRouteCalculator();
    if (nextId === 'on-hold') renderOnHoldMonitor();
    if (nextId === 'manager') refreshManagerSummaryNow();
    refreshIcons();
  }


  function toggleTools(force) {
    const shouldOpen = typeof force === 'boolean' ? force : !els.toolsMenu.classList.contains('open');
    setToolsOpen(shouldOpen);
  }

  function toggleMonitoring(force) {
    const shouldOpen = typeof force === 'boolean' ? force : !els.monitorMenu.classList.contains('open');
    setMonitoringOpen(shouldOpen);
  }

  function toggleStatusMenu(force) {
    const shouldOpen = typeof force === 'boolean' ? force : !els.statusMenu?.classList.contains('open');
    setStatusOpen(shouldOpen);
  }

  function setToolsOpen(open) {
    els.toolsMenu?.classList.toggle('open', open);
    els.toolsToggle?.classList.toggle('open', open);
    els.toolsToggle?.setAttribute('aria-expanded', String(open));
  }

  function setMonitoringOpen(open) {
    els.monitorMenu?.classList.toggle('open', open);
    els.monitorToggle?.classList.toggle('open', open);
    els.monitorToggle?.setAttribute('aria-expanded', String(open));
  }

  function setStatusOpen(open) {
    els.statusMenu?.classList.toggle('open', open);
    els.statusToggle?.classList.toggle('open', open);
    els.statusToggle?.setAttribute('aria-expanded', String(open));
  }

  function refreshIcons() {
    if (!window.lucide) return;
    if (iconRefreshFrame) return;
    const run = () => {
      iconRefreshFrame = null;
      window.lucide.createIcons();
    };
    iconRefreshFrame = window.requestAnimationFrame ? window.requestAnimationFrame(run) : window.setTimeout(run, 0);
  }


  function startApp() {
    if (appStarted) {
      setAuthUi(currentSession);
      return;
    }
    appStarted = true;
    loadManualCepRegistry();
    loadHistory();
    installCloudSaveExitGuard();
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch (error) {
      console.warn('startApp', error);
    }
    refreshCepCount();
    bindEvents();
    renderAll();
    setView(readSavedViewId(), { persist: false });
    repairVisibleText(document.body, true);
    refreshIcons();
    loadCloudState({ silent: true });
  }


  async function initAuth() {
    bindAuthEvents();
    repairVisibleText();
    refreshIcons();
    document.body.classList.toggle('cloud-mode', CLOUD_STATE_ENABLED);
    if (!supabaseClient) {
      document.body.classList.remove('auth-checking');
      document.body.classList.add('auth-locked');
      setAuthMessage('Login Supabase indisponível. Verifique supabase-config.js e a conexão.', 'error');
      return;
    }
    try {
      const { data, error } = await supabaseClient.auth.getSession();
      if (error) console.warn('initAuth getSession', error);
      await applySession(data?.session || null);
      supabaseClient.auth.onAuthStateChange((_event, session) => {
        if (session?.access_token !== currentSession?.access_token) applySession(session);
      });
    } catch (error) {
      document.body.classList.remove('auth-checking');
      document.body.classList.add('auth-locked');
      setAuthMessage('Não foi possível validar a sessão. Recarregue a página.', 'error');
      console.warn('initAuth', error);
    }
  }

  initAuth();
}());
