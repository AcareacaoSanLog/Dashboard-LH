(function () {
  const cepMap = window.TXF_CEP_MAP || {};
  // CEPs com mais de uma localidade na conferência de 19/12/2026.
  const sharedCeps = new Set(`
    45834000 45836000 45839000 45900000 45908000 45909000 45910000 45920000 45923000 45925000
    45928000 45930000 45936000 45940000 45950000 45955000 45960000 45965000 45968000 45970000
    45972000 45980000 45983000 45985001 45985090 45985130 45985142 45985192 45985200 45985324
    45985396 45985398 45985410 45985709 45985711 45986000 45986044 45987000 45987002 45987010
    45987014 45987024 45987100 45987324 45987476 45987554 45987558 45987560 45987566 45987570
    45987578 45987624 45987632 45988142 45988478 45988502 45988594 45989052 45989124 45989142
    45989144 45989146 45989148 45989149 45989170 45989176 45989234 45989244 45989446 45989479
    45990000 45990102 45990280 45990289 45990307 45990678 45991000 45991002 45991010 45991038
    45992000 45992006 45992021 45992057 45992144 45992147 45992249 45992378 45992384 45992426
    45992432 45992538 45992554 45992562 45992586 45992590 45992634 45992690 45992694 45993036
    45993060 45993081 45993162 45993171 45993173 45993225 45993234 45993261 45993286 45993292
    45993350 45993383 45993413 45993419 45993434 45993437 45993440 45993464 45993465 45993469
    45994000 45994093 45994158 45994160 45994162 45994170 45994200 45994226 45994228 45994238
    45994240 45994369 45994375 45994667 45994710 45994770 45994850 45998000 45999000
  `.trim().split(/\s+/));
  let locations = new WeakMap();
  let driverDb = { byId: {}, byName: {} };
  let directoryOwner = '';
  let authRevision = 0;
  let verifiedOwner = '';
  const SUPABASE_URL = 'https://ionlbxgwaqyracpztoiv.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_5W-VMD2kk7OmRP1vpEYJ4g_TZCUB93g';
  const CLOUD_TABLE = 'dashboard_state';
  const CLOUD_ID = 'torre-controle-txf-latest';
  const supabaseClient = window.supabase?.createClient?.(SUPABASE_URL, SUPABASE_KEY) || null;
  let currentSession = null;
  let appStarted = false;
  let cloudSaveTimer = null;
  let cloudSaveInProgress = false;
  let cloudSavePending = false;
  let cloudRetryAttempt = 0;
  let lastCloudSaveError = '';
  let cloudLoadInProgress = false;
  let localEditVersion = 0;
  let lastCloudSavedVersion = 0;
  let lastRemoteRevision = '';
  let sessionGeneration = 0;
  let draftTimer = null;
  let draftWarning = '';
  let draftVersion = -1;
  let importDuration = '';
  const draftKey = 'txf-pending-tab-v1';
  let importInProgress = false;
  let scanReport = null;
  let scanJsonDraft = null;
  let dailyScanQueue = null;
  let scanPage = 0;
  let scanMessage = '';
  let trackingLocationDbPromise = null;
  let trackingLocationLoadPromise = null;
  let cachedTrackingMap = null;
  let iconRefreshFrame = null;
  let textRepairPerformed = false;
  let managerRefreshTimer = null;
  const ACTIVE_VIEW_KEY = 'txf-plus-active-view-v2';
  const CLOUD_SAVE_RETRY_DELAYS = [2000, 5000, 12000];

  const state = {
    rows: [],
    columns: {},
    detectedColumns: {},
    headers: [],
    currentRows: [],
    currentFilter: null,
    modalVisibleRows: [],
    modalRenderLimit: 300,
    modalRenderSignature: '',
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
    avulsoRegistry: {},
    treatmentRegistry: {},
    manualCepRegistry: {},
    trackingLocationRegistry: {},
    trackingMapUpdatedAt: '',
    routeCity: '',
    routeCities: [],
    routeViewMode: 'grid',
    routeSelectionTouched: false,
    importId: '',
    importedAt: '',
    importFiles: [],
    filters: {
      status: '',
      city: '',
      driver: '',
      scope: ''
    },
    receivedMonitor: {
      city: '',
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
      bairro: '',
      sort: 'desc',
      search: ''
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
    avulsoForm: document.getElementById('avulsoForm'),
    removeAvulsosBtn: document.getElementById('removeAvulsosBtn'),
    removeAllAvulsosBtn: document.getElementById('removeAllAvulsosBtn'),
    avulsoTracking: document.getElementById('avulsoTracking'),
    avulsoBulkTrackings: document.getElementById('avulsoBulkTrackings'),
    avulsoCepPreview: document.getElementById('avulsoCepPreview'),
    avulsoCityPreview: document.getElementById('avulsoCityPreview'),
    avulsoBairroPreview: document.getElementById('avulsoBairroPreview'),
    avulsoMessage: document.getElementById('avulsoMessage'),
    avulsoCount: document.getElementById('avulsoCount'),
    avulsoSearch: document.getElementById('avulsoSearch'),
    avulsoTable: document.getElementById('avulsoTable'),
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
    cityTable: document.getElementById('cityTable'),
    manualCepForm: document.getElementById('manualCepForm'),
    manualCepInput: document.getElementById('manualCepInput'),
    manualCepCity: document.getElementById('manualCepCity'),
    manualCepBairro: document.getElementById('manualCepBairro'),
    manualCepMessage: document.getElementById('manualCepMessage'),
    manualCepCount: document.getElementById('manualCepCount'),
    manualCepTable: document.getElementById('manualCepTable'),
    trackingLocationFileInput: document.getElementById('trackingLocationFileInput'),
    trackingLocationImportBtn: document.getElementById('trackingLocationImportBtn'),
    trackingLocationMessage: document.getElementById('trackingLocationMessage'),
    trackingLocationCount: document.getElementById('trackingLocationCount'),
    scanImportBtn: document.getElementById('scanImportBtn'),
    scanFileInput: document.getElementById('scanFileInput'),
    scanJsonControls: document.getElementById('scanJsonControls'),
    scanJsonDay: document.getElementById('scanJsonDay'),
    scanJsonApply: document.getElementById('scanJsonApply'),
    scanJsonCancel: document.getElementById('scanJsonCancel'),
    scanMessage: document.getElementById('scanMessage'),
    scanResults: document.getElementById('scanResults'),
    scanRows: document.getElementById('scanRows'),
    scanFilter: document.getElementById('scanFilter'),
    scanPage: document.getElementById('scanPage'),
    scanPrev: document.getElementById('scanPrev'),
    scanNext: document.getElementById('scanNext'),
    activeScanCount: document.getElementById('activeScanCount'),
    activeScanRows: document.getElementById('activeScanRows'),
    activeScanSearch: document.getElementById('activeScanSearch'),
    waitingScanCount: document.getElementById('waitingScanCount'),
    waitingScanRows: document.getElementById('waitingScanRows'),
    waitingScanSearch: document.getElementById('waitingScanSearch'),
    clearScansBtn: document.getElementById('clearScansBtn'),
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
  const AVULSO_KEY = 'txf-plus-avulso-registry-v1';
  const TRACKING_LOCATION_KEY = 'txf-plus-tracking-location-registry-v1';
  const TRACKING_LOCATION_DB_NAME = 'txf-plus-local-data-v1';
  const TRACKING_LOCATION_STORE = 'registries';
  const TRACKING_LOCATION_DB_KEY = 'tracking-location-registry';

  const HISTORY_LIMIT = 120;

  const columnHints = {
    status: ['status', 'shipment status', 'current status', 'delivery status', 'station status'],
    city: ['cidade', 'city', 'buyer city', 'buyer_address_city_name', 'receiver city', 'recipient city'],
    bairro: ['bairro', 'district', 'neighborhood', 'receiver district', 'recipient district'],
    driverId: ['driver id', 'driver_id', 'driverid', 'id driver', 'id motorista', 'motorista id'],
    driver: ['driver name', 'nome do motorista', 'motorista', 'driver'],
    tracking: ['sls tracking', 'tracking', 'rastreio', 'awb', 'br', 'order id', 'shipment id', 'shipment_id'],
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
    Hub_Assigned: { label: 'Hub Atribuído', className: 'st-assigned', tone: 'normal' },
    Hub_Assigning: { label: 'Atribuindo', className: 'st-assigned', tone: 'normal' },
    Avulso: { label: 'AVULSO', className: 'st-avulso', tone: 'normal' },
    SOC_LHTransported: { label: 'SOC LH', className: 'st-soc-lh', tone: 'normal' },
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
    return driverDb.byId[key] || null;
  }

  async function loadDriverDirectory(session, revision) {
    const owner = session.user.id || session.user.email;
    if (directoryOwner === owner) return;
    const byId = Object.create(null), byName = Object.create(null);
    try {
      for (let offset = 0; ; offset += 200) {
        const { data, error } = await supabaseClient.from('dashboard_drivers')
          .select('id,name,city,vehicle_type').order('id').range(offset, offset + 199);
        if (revision !== authRevision) return;
        if (error) throw error;
        for (const item of data) {
          byId[item.id] = { id: item.id, name: item.name, city: item.city, vehicleType: item.vehicle_type };
          byName[normalizeTextKey(item.name)] = item.id;
        }
        if (data.length < 200) break;
      }
      if (!Object.keys(byId).length) throw new Error('empty directory');
      driverDb = { byId, byName };
      directoryOwner = owner;
      document.getElementById('driverDirectoryNotice').hidden = true;
    } catch {
      if (revision === authRevision) document.getElementById('driverDirectoryNotice').hidden = false;
    }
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
    try {
      sessionStorage.setItem(HISTORY_KEY, JSON.stringify(state.history.slice(0, HISTORY_LIMIT)));
    } catch {
      try { sessionStorage.removeItem(HISTORY_KEY); } catch {}
      console.warn('Histórico mantido em memória: armazenamento local indisponível.');
    }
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
    try { localStorage.setItem(MANUAL_CEP_KEY, JSON.stringify(normalizedManualCepRegistry())); }
    catch { console.warn('CEPs manuais mantidos em memória.'); }
  }

  function normalizeTrackingLocationRegistry(registry) {
    return Object.entries(registry || {}).reduce((normalized, [key, item]) => {
      const tracking = trackingLocationKey(item?.tracking || key);
      if (!tracking) return normalized;
      const city = clean(item?.city || item?.buyer_address_city_name || '');
      const bairro = clean(item?.bairro || item?.neighborhood || '');
      if (!city && !bairro) return normalized;
      normalized[tracking] = {
        tracking,
        city,
        bairro,
        updatedAt: item?.updatedAt || item?.createdAt || new Date().toISOString()
      };
      return normalized;
    }, {});
  }

  function openTrackingLocationDb() {
    if (!window.indexedDB) return Promise.reject(new Error('Este navegador não oferece armazenamento IndexedDB.'));
    if (!trackingLocationDbPromise) {
      trackingLocationDbPromise = new Promise((resolve, reject) => {
        const request = window.indexedDB.open(TRACKING_LOCATION_DB_NAME, 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(TRACKING_LOCATION_STORE)) {
            db.createObjectStore(TRACKING_LOCATION_STORE, { keyPath: 'key' });
          }
        };
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => {
            db.close();
            trackingLocationDbPromise = null;
          };
          resolve(db);
        };
        request.onerror = () => {
          trackingLocationDbPromise = null;
          reject(request.error || new Error('Não foi possível abrir o banco local de rastreios.'));
        };
      });
    }
    return trackingLocationDbPromise;
  }

  async function readTrackingLocationRegistryFromDb() {
    const db = await openTrackingLocationDb();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(TRACKING_LOCATION_STORE, 'readonly');
      const request = transaction.objectStore(TRACKING_LOCATION_STORE).get(TRACKING_LOCATION_DB_KEY);
      let registry = {};
      request.onsuccess = () => { registry = request.result?.value || {}; };
      transaction.oncomplete = () => resolve(registry);
      transaction.onerror = () => reject(transaction.error || new Error('Não foi possível ler o mapa de rastreios.'));
      transaction.onabort = () => reject(transaction.error || new Error('A leitura do mapa de rastreios foi cancelada.'));
    });
  }

  async function writeTrackingLocationRegistryToDb(registry) {
    const db = await openTrackingLocationDb();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(TRACKING_LOCATION_STORE, 'readwrite');
      transaction.objectStore(TRACKING_LOCATION_STORE).put({ key: TRACKING_LOCATION_DB_KEY, value: registry });
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('Não foi possível salvar o mapa de rastreios.'));
      transaction.onabort = () => reject(transaction.error || new Error('O salvamento do mapa de rastreios foi cancelado.'));
    });
  }

  function removeLegacyTrackingLocationRegistry() {
    try { localStorage.removeItem(TRACKING_LOCATION_KEY); } catch (error) { /* armazenamento legado pode estar bloqueado */ }
  }

  function loadTrackingLocationRegistry() {
    if (trackingLocationLoadPromise) return trackingLocationLoadPromise;
    trackingLocationLoadPromise = readTrackingLocationRegistryFromDb().then(stored => {
      cachedTrackingMap = stored.scope && stored.registry ? stored : null;
    }).catch(error => console.warn('loadTrackingLocationRegistry', error));
    return trackingLocationLoadPromise;
  }

  async function persistTrackingLocationRegistry(registry) {
    cachedTrackingMap = { scope: state.importedAt, revision: state.trackingMapUpdatedAt, registry };
    try {
      await writeTrackingLocationRegistryToDb(cachedTrackingMap);
      removeLegacyTrackingLocationRegistry();
    } catch (error) {
      console.warn('persistTrackingLocationRegistry', error);
    }
  }

  function trackingLocationKey(value) {
    return clean(value).toUpperCase().replace(/\s+/g, '');
  }

  function expectationMapEntries(registry) {
    const selected = Object.create(null);
    for (const row of state.rows) {
      const key = trackingLocationKey(raw(row, 'tracking'));
      if (key && Object.hasOwn(registry, key)) selected[key] = registry[key];
    }
    return selected;
  }

  function resetTrackingMap() {
    state.trackingLocationRegistry = {};
    state.trackingMapUpdatedAt = '';
  }

  const trackingDayFormatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'
  });

  function trackingDay(timestamp) {
    const ms = Date.parse(timestamp || '');
    return Number.isFinite(ms) ? trackingDayFormatter.format(ms) : '';
  }

  function currentDayMap() {
    const day = trackingDay(state.importedAt);
    return day && cachedTrackingMap && trackingDay(cachedTrackingMap.scope) === day ? cachedTrackingMap : null;
  }

  // A chave já é a BR e a revisão pertence ao mapa inteiro.
  function cloudTrackingMap() {
    const registry = currentDayMap()?.registry;
    const compact = Object.create(null);
    if (registry) for (const key of Object.keys(registry)) {
      const { city, bairro } = registry[key];
      compact[key] = { city, bairro };
    }
    return compact;
  }

  function reapplyDayMap() {
    const map = currentDayMap();
    if (!map) return resetTrackingMap();
    state.trackingMapUpdatedAt = map.revision;
    state.trackingLocationRegistry = expectationMapEntries(map.registry);
  }

  async function restoreTrackingMap(payload) {
    const scope = payload.importedAt || payload.savedAt;
    const day = trackingDay(scope);
    if (!day || day !== trackingDay(state.importedAt) || (payload.trackingMapDay && payload.trackingMapDay !== day)) return;
    const revision = payload.trackingMapUpdatedAt || scope;
    if (state.trackingMapUpdatedAt >= revision) return;
    let registry = payload.trackingLocationRegistry || {};
    if (!payload.trackingMapDay && !payload.trackingMapUpdatedAt) {
      // O mapa histórico não tinha escopo: migre só as BRs presentes na expectativa de origem.
      if (state.trackingMapUpdatedAt) return;
      const scoped = Object.create(null);
      for (const row of payload.rows || []) {
        const key = trackingLocationKey(row.tracking);
        if (key && Object.hasOwn(registry, key)) scoped[key] = registry[key];
      }
      registry = scoped;
    }
    if (!Object.keys(registry).length) return;
    registry = normalizeTrackingLocationRegistry(registry);
    state.trackingLocationRegistry = expectationMapEntries(registry);
    state.trackingMapUpdatedAt = revision;
    await persistTrackingLocationRegistry(registry);
  }

  function hasLocationValue(value, fallback) {
    const normalized = removeAccents(value).trim().toLowerCase();
    return Boolean(normalized && normalized !== removeAccents(fallback).trim().toLowerCase() && normalized !== '(vazio)');
  }

  function normalizedLocationHeader(header) {
    return removeAccents(header).replace(/[^a-z0-9]/g, '');
  }

  function findLocationColumn(headers, aliases) {
    const normalizedAliases = new Set(aliases.map(normalizedLocationHeader));
    return headers.find(header => normalizedAliases.has(normalizedLocationHeader(header))) || '';
  }

  function setTrackingLocationMessage(message, type = '') {
    if (!els.trackingLocationMessage) return;
    els.trackingLocationMessage.textContent = message;
    els.trackingLocationMessage.className = type ? `muted ${type}` : 'muted';
  }

  function renderTrackingLocationStatus() {
    const mapCount = Object.keys(state.trackingLocationRegistry).length;
    if (els.trackingLocationCount) {
      els.trackingLocationCount.textContent = `${number(mapCount)} BRs no mapa desta expectativa`;
    }
    if (els.trackingLocationMessage && !els.trackingLocationMessage.dataset.customMessage) {
      els.trackingLocationMessage.textContent = state.trackingMapUpdatedAt
        ? (mapCount ? 'Mapa do dia aplicado à expectativa atual.' : 'Nenhuma BR desta expectativa corresponde ao mapa do dia.')
        : state.rows.length ? 'Ainda não há mapa de rastreio para este dia.' : 'Importe a expectativa do dia primeiro.';
    }
  }

  async function importTrackingLocations(rows, filename) {
    const groups = new Map();
    rows.forEach(row => {
      const source = `${row.__file || filename}\u0000${row.__sheet || ''}`;
      if (!groups.has(source)) groups.set(source, []);
      groups.get(source).push(row);
    });

    if (!state.rows.length || !state.importedAt) throw new Error('Importe a expectativa do dia antes do mapa de cidades.');
    const updatedAt = new Date(Math.max(Date.now(), (Date.parse(state.trackingMapUpdatedAt) || 0) + 1)).toISOString();
    const incoming = Object.create(null);
    let validRows = 0;
    let supportedGroups = 0;
    groups.forEach(groupRows => {
      const headers = Object.keys(groupRows[0] || {}).filter(header => !header.startsWith('__'));
      const trackingColumn = findLocationColumn(headers, ['BR', 'shipment_id', 'shipment id', 'tracking', 'tracking_code', 'sls tracking', 'rastreio']);
      const cityColumn = findLocationColumn(headers, ['buyer_address_city_name', 'cidade', 'city']);
      const bairroColumn = findLocationColumn(headers, ['neighborhood', 'bairro', 'district']);
      if (!trackingColumn || !cityColumn) return;
      supportedGroups += 1;

      groupRows.forEach(row => {
        const tracking = trackingLocationKey(row[trackingColumn]);
        const city = clean(row[cityColumn]);
        const bairro = bairroColumn ? clean(row[bairroColumn]) : '';
        if (!tracking || (!city && !bairro)) return;
        const current = incoming[tracking];
        incoming[tracking] = {
          tracking,
          city: city || current?.city || '',
          bairro: bairro || current?.bairro || '',
          updatedAt
        };
        validRows += 1;
      });
    });

    if (!supportedGroups) {
      throw new Error('Colunas necessárias não encontradas. A planilha precisa ter BR ou shipment_id e buyer_address_city_name; neighborhood é opcional.');
    }
    const importedTrackings = Object.keys(incoming);
    if (!importedTrackings.length) throw new Error('Nenhuma linha com BR e cidade ou bairro preenchidos foi encontrada.');

    const next = expectationMapEntries(incoming);
    const matchedKeys = Object.keys(next);
    if (!matchedKeys.length) throw new Error('Nenhuma BR pertence à expectativa atual. O mapa anterior foi mantido.');
    const previous = currentDayMap()?.registry || state.trackingLocationRegistry;
    for (const key of importedTrackings) {
      const old = previous[key];
      if (old && !incoming[key].bairro && removeAccents(old.city) === removeAccents(incoming[key].city)) {
        incoming[key].bairro = old.bairro || '';
      }
    }
    state.trackingLocationRegistry = next;
    state.trackingMapUpdatedAt = updatedAt;
    await persistTrackingLocationRegistry(incoming);
    return { filename, validRows, imported: importedTrackings.length, matched: matchedKeys.length, ignoredGroups: groups.size - supportedGroups };
  }

  async function handleTrackingLocationFile(file) {
    if (!file || importInProgress) return;
    if (!state.rows.length || !state.importedAt) {
      setCloudStatus('Rastreio cidades: importe a expectativa do dia primeiro.', 'warn');
      if (els.trackingLocationFileInput) els.trackingLocationFileInput.value = '';
      return;
    }
    setImportBusy(true, `Importação: lendo localização por BR (${file.name})...`);
    await nextFrame();
    try {
      let rows;
      try {
        rows = await importFilesWithWorker([file]);
      } catch (workerError) {
        if (typeof XLSX === 'undefined') throw workerError;
        setCloudStatus('Rastreio cidades: modo rápido não concluiu; tentando modo compatível...', 'warn');
        rows = [];
        await importExpectationFile(file, rows);
      }
      setCloudStatus(`Rastreio cidades: ${number(rows.length)} linhas lidas. Atualizando o mapa...`, 'warn');
      const result = await importTrackingLocations(rows, file.name);
      geoPanel?.update();
      renderAll();
      const unmatched = result.imported - result.matched;
      const completionMessage = `Rastreio cidades concluído: ${number(result.matched)} BRs no mapa desta expectativa.`;
      setCloudStatus(completionMessage, 'ok');
      setTrackingLocationMessage(
        `${number(result.matched)} BRs na expectativa atual. ${number(unmatched)} BRs do mapa disponíveis para as próximas atualizações do dia.${result.ignoredGroups ? ` ${number(result.ignoredGroups)} arquivo(s)/aba(s) sem as colunas necessárias foram ignorados.` : ''}`,
        'ok'
      );
      scheduleCloudSave(900);
    } catch (error) {
      console.error('handleTrackingLocationFile', error);
      const details = friendlyCloudError(error);
      setCloudStatus(`Rastreio cidades: falha na importação (${details}).`, 'error');
      setTrackingLocationMessage(`Não foi possível importar: ${details}`, 'error');
    } finally {
      if (els.trackingLocationFileInput) els.trackingLocationFileInput.value = '';
      setImportBusy(false);
    }
  }

  function resetScanResult() {
    scanJsonDraft = null;
    els.scanJsonControls?.classList.add('hidden');
    if (els.scanJsonDay) els.scanJsonDay.textContent = '';
    scanReport = null;
    scanMessage = '';
    scanPage = 0;
    if (els.scanRows) els.scanRows.textContent = '';
    if (els.scanMessage) els.scanMessage.textContent = '';
    if (els.scanFilter) els.scanFilter.value = '';
    if (els.activeScanRows) els.activeScanRows.textContent = '';
    if (els.waitingScanRows) els.waitingScanRows.textContent = '';
    if (els.waitingScanSearch) els.waitingScanSearch.value = '';
    if (els.waitingScanCount) els.waitingScanCount.textContent = '0';
    if (els.activeScanSearch) els.activeScanSearch.value = '';
    if (els.activeScanCount) els.activeScanCount.textContent = '';
    if (els.clearScansBtn) els.clearScansBtn.disabled = true;
    els.scanResults?.classList.add('hidden');
  }

  function todaysScanQueue() {
    const day = trackingDay(new Date().toISOString());
    if (dailyScanQueue?.day !== day) dailyScanQueue = { day, entries: new Map() };
    return dailyScanQueue;
  }

  function scanQueueKey(br, note) {
    return JSON.stringify([trackingLocationKey(br), low(note)]);
  }

  function scanLine(note, detail) {
    return detail ? `${note} | ${detail}` : note;
  }

  // Legacy imports store a plain line. Enriched lines keep the original identity for updates and removal.
  function managedScanText(item) {
    return typeof item === 'string' ? item : item.text;
  }

  function managedScanBase(item) {
    return typeof item === 'string' ? item : item.base;
  }

  function scanQueuePayload() {
    const { day, entries } = todaysScanQueue();
    return { day, entries: [...entries.values()] };
  }

  function mergeScanQueue(snapshot) {
    const queue = todaysScanQueue();
    if (snapshot?.day !== queue.day || !Array.isArray(snapshot.entries)) return;
    for (const item of snapshot.entries) {
      const br = trackingLocationKey(item?.br);
      const note = clean(item?.note);
      if (!br || !/^Bipado por .+: .+$/.test(note)) continue;
      const key = scanQueueKey(br, note);
      // A consumed or cancelled entry wins against an older device's pending copy.
      const current = queue.entries.get(key);
      if (!current || item.closed === true || (!current.closed && registryDateMs(item.updatedAt) > registryDateMs(current.updatedAt))) {
        const detail = clean(item.detail).replace(/\s+/g, ' ');
        queue.entries.set(key, { br, note, closed: item.closed === true,
          ...(detail ? { detail, updatedAt: item.updatedAt || '' } : {}) });
      }
    }
  }

  function appendScanNote(row, note, detail = '', legacyNotes = []) {
    const previous = latestTreatmentOf(row, '');
    const lines = previous ? previous.split(/\r?\n/) : [];
    const records = [...(treatmentRecordForRow(row)?.scanNotes || [])];
    // Replace only original import lines for this BR and scan, never edited notes.
    let migrated = false;
    for (const legacy of legacyNotes) {
      const index = records.findIndex(item => low(managedScanBase(item)) === low(legacy));
      if (index < 0) continue;
      const oldLine = lines.lastIndexOf(managedScanText(records[index]));
      if (oldLine < 0) continue;
      if (!detail && lines[oldLine].includes(' | ')) detail = lines[oldLine].split(' | ').slice(1).join(' | ');
      lines.splice(oldLine, 1);
      records.splice(index, 1);
      migrated = true;
    }
    const text = scanLine(note, detail);
    const recordIndex = records.findIndex(item => low(managedScanBase(item)) === low(note));
    const lineIndex = recordIndex < 0 ? -1 : lines.lastIndexOf(managedScanText(records[recordIndex]));
    if (lineIndex >= 0) {
      if (detail && low(lines[lineIndex]) !== low(text)) {
        lines[lineIndex] = text;
        records[recordIndex] = { base: note, text };
      } else if (!migrated) return false;
    } else if (!lines.some(line => low(line) === low(text))) {
      // Keep timed scans ordered even when an earlier batch arrives later.
      const clock = base => base.match(/ às (\d{2}:\d{2}:\d{2}): /)?.[1];
      const time = clock(note);
      const later = time && records.find(item => clock(managedScanBase(item)) > time);
      const index = later ? lines.findIndex(line => records.some(item =>
        managedScanText(item) === line && clock(managedScanBase(item)) > time)) : -1;
      lines.splice(index < 0 ? lines.length : index, 0, text);
      records.push(detail ? { base: note, text } : note);
    } else if (!migrated) return false;
    storeRowTreatment(row, lines.join('\n'), records);
    return true;
  }

  function matchWaitingScans() {
    const queue = todaysScanQueue();
    if (!queue.entries.size || trackingDay(state.importedAt) !== queue.day) return 0;
    const waiting = new Map();
    for (const item of queue.entries.values()) {
      if (item.closed) continue;
      if (!waiting.has(item.br)) waiting.set(item.br, []);
      waiting.get(item.br).push(item);
    }
    if (!waiting.size) return 0;
    let matched = 0;
    for (const row of state.rows) {
      if (row.__file === 'Avaria manual') continue;
      const br = trackingLocationKey(raw(row, 'tracking'));
      const events = waiting.get(br);
      if (!events) continue;
      for (const event of events) {
        appendScanNote(row, event.note, event.detail);
        event.closed = true;
        matched++;
      }
      waiting.delete(br);
      if (!waiting.size) break;
    }
    return matched;
  }

  function routeScanSheet(name) {
    const sheet = normalizedLocationHeader(name || '');
    return sheet === 'socbipadasemat' ? 'AT' : sheet === 'receivednaoconfirmados' ? 'RT' : '';
  }

  function sanlogEventSheet(sheet, headers) {
    return (sheet === 'Bipagens' || sheet === 'Eventos') && headers.includes('SLS Tracking Number') &&
      Boolean(findLocationColumn(headers, ['Operador', 'Operator', 'Nome do operador'])) && headers.includes('Data') && headers.includes(sheet === 'Eventos' ? 'Evento' : 'Retorno da SPX');
  }

  function scanLayout(headers, sheet) {
    const column = (...aliases) => findLocationColumn(headers, aliases);
    const br = column('SLS Tracking Number', 'BR', 'shipment_id', 'Tracking Number', 'tracking', 'código de rastreio');
    const route = routeScanSheet(sheet);
    const errorDescription = column('Descrição do erro', 'Motivo do erro', 'Motivo da falha', 'Mensagem de erro', 'Error message');
    const error = column('Erro', 'Erro de bipagem', 'Error');
    const outcome = column('Resultado', 'Result');
    const operator = column('Operador', 'Operator', 'Nome do operador');
    const time = column('Horário', 'Hora', 'Data/Hora', 'Hora da bipagem', 'Time');
    if (sanlogEventSheet(sheet, headers)) {
      return { br, operator, time, status: column('Status') || column('Evento'), errorDescription, error, outcome,
        message: column('Mensagem'), reply: column('Retorno da SPX'), events: true };
    }
    if (route) {
      const ref = column('ID da ' + route);
      return br && operator && ref && time ? {
        br, operator, route, ref, time, after: column('Evento posterior'), afterTime: column('Data e hora do evento'),
        afterOperator: column('Operador do evento'), afterRef: column('ID da RT ou AT'), errorDescription, error, outcome
      } : null;
    }
    const status = column('Status', 'Shipment Status');
    return br && operator && (status || errorDescription || error || outcome) ? { br, status, operator, time, errorDescription, error, outcome } : null;
  }

  function routeScanTime(value, withDate = false) {
    return typeof value === 'number' && Number.isFinite(value)
      ? XLSX.SSF.format(withDate ? 'dd/mm/yyyy hh:mm:ss' : 'hh:mm:ss', value) : clean(value);
  }

  function reconcileScans(rows, reportDay) {
    const layouts = new Map(), scans = new Map(), expected = new Map();
    let ignoredSheets = 0, noTracking = 0, duplicates = 0;
    for (const row of rows) {
      const source = JSON.stringify([row.__file, row.__sheet]);
      if (!layouts.has(source)) {
        const headers = Object.keys(row).filter(key => !key.startsWith('__'));
        layouts.set(source, scanLayout(headers, row.__sheet));
        if (!layouts.get(source)) ignoredSheets++;
      }
      const cols = layouts.get(source);
      if (!cols) continue;
      const br = trackingLocationKey(row[cols.br]);
      if (!br) { noTracking++; continue; }
      const operator = clean(row[cols.operator]).replace(/\s+/g, ' ');
      const ref = cols.route ? clean(row[cols.ref]).replace(/\s+/g, ' ') : '';
      const status = cols.route === 'AT' ? 'SOC bipada em AT' : cols.route === 'RT' ? 'Received não confirmado' : clean(row[cols.status]).replace(/\s+/g, ' ');
      if (!scans.has(br)) scans.set(br, { entries: new Map(), readings: [] });
      const group = scans.get(br);
      const optional = column => column ? clean(row[column]).replace(/\s+/g, ' ') : '';
      const error = optional(cols.errorDescription) || optional(cols.error), after = optional(cols.after), outcome = optional(cols.outcome);
      const message = optional(cols.message), reply = optional(cols.reply);
      const finding = [error && 'Erro informado: ' + error, after && 'Evento posterior: ' + after,
        outcome && 'Resultado: ' + outcome, message && 'Mensagem: ' + message, reply && 'Retorno da SPX: ' + reply].filter(Boolean).join(' · ');
      // Later events describe the original scan; they are not new primary scans or status overrides.
      if (cols.route) {
        group.readings.push({
          route: cols.route, ref, operator, time: routeScanTime(row[cols.time]), after, error,
          afterTime: routeScanTime(cols.afterTime ? row[cols.afterTime] : '', true), afterOperator: optional(cols.afterOperator),
          afterRef: optional(cols.afterRef), outcome
        });
      }
      const clock = cols.time && routeScanTime(row[cols.time]).match(/(?:^|[ T])([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?(?=$|[.\s])/);
      const time = clock ? clock[1].padStart(2, '0') + ':' + clock[2] + ':' + (clock[3] || '00') : '';
      const key = JSON.stringify([cols.route, low(ref), low(operator), time, low(status)]);
      const prior = group.entries.get(key);
      if (!prior) group.entries.set(key, { br, status, operator, time, route: cols.route, ref, findings: new Set() });
      else if (!finding || prior.findings.has(finding)) duplicates++;
      if (finding) group.entries.get(key).findings.add(finding);
      const device = optional('Bipador');
      if (/^Bipador\s+\d+\s+\(BIP-[A-Z0-9-]+\)$/i.test(device) && low(device) !== low(operator)) {
        const entry = group.entries.get(key);
        (entry.devices ??= new Set()).add(device);
      }
    }
    if (layouts.size === ignoredSheets) {
      if (rows.some(row => routeScanSheet(row.__sheet))) {
        throw new Error('No rastreio SanLog, confira as colunas de BR, Operador, Horário e ID da AT ou ID da RT na aba correspondente.');
      }
      throw new Error('Confira as três colunas necessárias: BR (ou SLS Tracking Number), Operador e Status, Erro ou Resultado.');
    }
    const queue = todaysScanQueue();
    const day = reportDay || queue.day;
    const canQueue = day === queue.day;
    const sameExpectation = trackingDay(state.importedAt) === day;
    for (const row of sameExpectation ? state.rows : []) {
      if (row.__file === 'Avaria manual') continue;
      const br = trackingLocationKey(raw(row, 'tracking'));
      if (br && scans.has(br)) expected.set(br, row);
    }
    const items = [], pending = [], byStatus = new Map();
    let unchanged = 0, applied = 0, queued = 0, settled = 0, refreshed = 0;
    function classify(entry) {
      const { br, status, operator, time, route, ref } = entry;
      const row = expected.get(br);
      const missingEvent = !status && !entry.findings.size;
      if (missingEvent && !operator) entry.result = 'Status e operador não informados';
      else if (!operator) entry.result = 'Operador não informado';
      else if (missingEvent) entry.result = 'Status não informado';
      else if (route && !ref) entry.result = `ID da ${route} não informado`;
      else if (!row && !canQueue) entry.result = sameExpectation ? 'Fora da expectativa desse dia' : 'Consulta: outra data';
      else {
        const prefix = 'Bipado por ' + operator + (route ? ` na ${route} ${ref}` : '');
        const event = ': ' + (status || 'Conferência de bipagem');
        const suffix = (route ? ` na ${route} ${ref}` : '') + event;
        const note = prefix + (time ? ' às ' + time : '') + event;
        const legacyNotes = Array.from(entry.devices || [], device => 'Bipado por ' + device + suffix);
        if (time) legacyNotes.push(prefix + event);
        if (canQueue) for (const legacy of legacyNotes) {
          const old = queue.entries.get(scanQueueKey(br, legacy));
          if (old && !old.closed) { old.closed = true; settled++; }
        }
        const key = scanQueueKey(br, note);
        const previous = canQueue ? queue.entries.get(key) : null;
        const detail = [...entry.findings].sort().join(' / ') || (!previous?.closed && previous?.detail) || '';
        if (!row) {
          if (!previous) {
            queue.entries.set(key, { br, note, closed: false, ...(detail ? { detail, updatedAt: new Date().toISOString() } : {}) });
            queued++;
          } else if (!previous.closed && detail && low(detail) !== low(previous.detail)) {
            previous.detail = detail;
            previous.updatedAt = new Date(Math.max(Date.now(), registryDateMs(previous.updatedAt) + 1)).toISOString();
            refreshed++;
          }
          entry.result = previous?.closed ? 'Leitura já encerrada neste dia' : 'Aguardando BR na expectativa do dia';
        } else if (appendScanNote(row, note, detail, legacyNotes)) {
          applied++;
          entry.result = 'Tratativa registrada';
        } else {
          unchanged++;
          entry.result = 'Já registrada';
        }
        if (row && previous && !previous.closed) { previous.closed = true; settled++; }
      }
      return Boolean(missingEvent || !operator || (route && !ref) || (!row && (sameExpectation || canQueue)));
    }
    let hasReadings = false;
    for (const [br, group] of scans) {
      const entries = [...group.entries.values()].sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
      let needsReview = false;
      for (const entry of entries) {
        if (classify(entry)) needsReview = true;
        delete entry.findings;
        delete entry.devices;
      }
      const joined = field => [...new Set(entries.map(e => e[field]).filter(Boolean))].join(' / ');
      const item = entries.length === 1 ? entries[0] : { br, status: joined('status'), operator: joined('operator'), result: joined('result') };
      const row = expected.get(br);
      if (row) {
        item.expectationStatus = statusOf(row);
        item.treatment = copiedTreatment(row);
        const status = isReceived(item.expectationStatus) ? 'Hub_Received' : item.expectationStatus;
        if (!byStatus.has(status)) byStatus.set(status, []);
        byStatus.get(status).push(item);
      }
      if (group.readings.length) { item.readings = group.readings; hasReadings = true; }
      items.push(item);
      if (needsReview) pending.push(item);
    }
    return { items, pending, byStatus, received: byStatus.get('Hub_Received') || [], applied, queued, settled, refreshed, unchanged, ignoredSheets, noTracking, duplicates, hasReadings };
  }

  function visibleScanReportItems() {
    if (els.scanFilter.value === 'pending') return scanReport.pending;
    if (els.scanFilter.value) return scanReport.byStatus.get(els.scanFilter.value) || [];
    return scanReport.items;
  }

  function renderScanView() {
    if (!els.scanMessage) return;
    renderActiveScans();
    renderWaitingScans();
    els.scanImportBtn.disabled = importInProgress;
    els.scanMessage.textContent = scanMessage || (state.rows.length
      ? `${number(state.rows.length)} pacotes na expectativa atual.` : 'Sem expectativa carregada. As bipagens válidas ficarão aguardando a importação de hoje.');
    els.scanResults.classList.toggle('hidden', !scanReport);
    if (!scanReport) return;
    const items = visibleScanReportItems();
    const pages = Math.max(1, Math.ceil(items.length / 100));
    scanPage = Math.max(0, Math.min(scanPage, pages - 1));
    els.scanPage.textContent = `${number(items.length)} BRs · Página ${scanPage + 1} de ${pages}`;
    els.scanPrev.disabled = scanPage === 0;
    els.scanNext.disabled = scanPage === pages - 1;
    const showHistory = scanReport.hasReadings;
    document.getElementById('scanHistoryHead').classList.toggle('hidden', !showHistory);
    els.scanRows.innerHTML = items.slice(scanPage * 100, (scanPage + 1) * 100).map((item, i) => {
      const count = item.readings?.length || 0;
      const history = count ? `<details data-scan-index="${scanPage * 100 + i}"><summary>${number(count)} ${plural(count, 'leitura', 'leituras')}</summary></details>` : '';
      return `<tr><td>${html(item.br)}</td><td>${html(item.status)}</td><td>${html(item.operator)}</td><td>${item.expectationStatus ? statusPill(item.expectationStatus) : ''}</td><td>${html(item.treatment || '')}</td><td>${html(item.result)}</td>${showHistory ? '<td>' + history + '</td>' : ''}</tr>`;
    }).join('') || `<tr><td colspan="${showHistory ? 7 : 6}">Nenhuma BR nesta lista.</td></tr>`;
  }

  function expandScanReadings(event) {
    const details = event.target;
    if (!details.open || !details.matches('details[data-scan-index]') || details.childElementCount !== 1 || !scanReport) return;
    const items = visibleScanReportItems();
    const readings = items[Number(details.dataset.scanIndex)]?.readings || [];
    details.insertAdjacentHTML('beforeend', '<ol>' + readings.map(r => {
      const primary = [r.time, r.route + ' ' + (r.ref || '(sem ID)'), r.operator].filter(Boolean).join(' · ');
      const later = [r.after, r.afterTime].filter(Boolean).join(' · ');
      return `<li><strong>${html(primary)}</strong>${later ? '<br>Evento posterior: ' + html(later) : ''}${r.afterOperator ? '<br>Operador do evento: ' + html(r.afterOperator) : ''}${r.afterRef ? '<br>ID da RT ou AT do evento: ' + html(r.afterRef) : ''}${r.error ? '<br>Erro informado: ' + html(r.error) : ''}${r.outcome ? '<br>Resultado: ' + html(r.outcome) : ''}</li>`;
    }).join('') + '</ol>');
  }

  function renderWaitingScans() {
    if (!els.waitingScanRows) return;
    const waiting = [...todaysScanQueue().entries.values()].filter(item => !item.closed);
    els.waitingScanCount.textContent = number(waiting.length);
    const query = low(els.waitingScanSearch.value);
    const visible = query ? waiting.filter(i => low(i.br).includes(query) || low(scanLine(i.note, i.detail)).includes(query)) : waiting;
    els.waitingScanRows.innerHTML = visible.slice(0, 100).map(i =>
      `<tr><td>${html(i.br)}</td><td>${html(scanLine(i.note, i.detail))}</td><td><button type="button" class="mini-button danger" data-cancel-scan="${html(scanQueueKey(i.br, i.note))}"${importInProgress ? ' disabled' : ''}>Cancelar</button></td></tr>`
    ).join('') || '<tr><td colspan="3">Nenhuma bipagem aguardando nesta busca.</td></tr>';
    if (visible.length > 100) els.waitingScanRows.insertAdjacentHTML('beforeend', '<tr><td colspan="3">Exibindo 100 resultados. Refine a busca.</td></tr>');
  }

  function cancelWaitingScan(key) {
    const item = todaysScanQueue().entries.get(key);
    if (!verifiedOwner || !currentSession?.access_token || importInProgress || !item || item.closed) return;
    if (!window.confirm(`Cancelar a bipagem que aguarda a BR ${item.br}?\n\n${scanLine(item.note, item.detail)}`)) return;
    item.closed = true;
    scanReport = null;
    scanMessage = 'Bipagem pendente cancelada. A expectativa não foi alterada.';
    scheduleCloudSave(350);
    renderScanView();
  }

  function activeScans(br = '') {
    const result = [];
    for (const row of state.rows) {
      const key = trackingKey(raw(row, 'tracking'));
      if (!key || (br && key !== br) || row.__file === 'Avaria manual') continue;
      const record = state.treatmentRegistry[key];
      if (!record?.treatment?.includes('Bipado por ') && !row.__txfTratativa?.includes('Bipado por ')) continue;
      const note = latestTreatmentOf(row);
      const imported = record?.scanNotes || [];
      const lines = new Set(note.split(/\r?\n/));
      for (const line of lines) {
        if (!/^Bipado por .+: .+$/.test(line)) continue;
        const managed = imported.find(item => managedScanText(item) === line);
        result.push({ row, key, line, base: managed ? managedScanBase(managed) : line, verified: Boolean(managed) });
      }
    }
    return result;
  }

  function renderActiveScans() {
    if (!els.activeScanRows) return;
    const items = activeScans();
    const query = low(els.activeScanSearch.value);
    const visible = query ? items.filter(i => {
      const status = statusOf(i.row);
      return low(i.key).includes(query) || low(i.line).includes(query) || low(statusConfig[status]?.label || status).includes(query);
    }) : items;
    const limit = 100;
    els.activeScanCount.textContent = visible.length > limit
      ? `Exibindo ${limit} de ${number(visible.length)} bipagens. Refine a busca.`
      : `${number(visible.length)} ${plural(visible.length, 'bipagem', 'bipagens')}${query ? ' na busca' : ' na expectativa'}.`;
    els.clearScansBtn.disabled = importInProgress || !items.some(i => i.verified);
    els.activeScanRows.innerHTML = visible.slice(0, limit).map(i =>
      `<tr><td>${html(i.key)}</td><td>${statusPill(statusOf(i.row))}</td><td>${html(i.line)}</td><td><button type="button" class="mini-button danger" data-scan-br="${html(i.key)}" data-scan-note="${html(i.line)}"${importInProgress ? ' disabled' : ''}>${i.verified ? 'Remover' : 'Revisar anotação'}</button></td></tr>`
    ).join('') || '<tr><td colspan="4">Nenhuma bipagem encontrada.</td></tr>';
  }

  function removeScans(br = '', note = '') {
    if (importInProgress || !verifiedOwner || !currentSession?.access_token) return;
    const targets = activeScans(br).filter(i => br ? i.line === note : i.verified);
    if (!targets.length) return;
    const prompt = br
      ? `${targets[0].verified ? 'Remover esta bipagem' : 'Anotação sem identificação de origem. Remover exatamente esta linha'} da BR ${br}?\n\n${note}`
      : `Remover todas as ${number(targets.length)} bipagens com origem confirmada na expectativa atual, inclusive as que estão fora da busca?`;
    if (!window.confirm(`${prompt}\n\nOs pacotes, os status e as outras tratativas serão mantidos.`)) return;
    const byRow = new Map();
    const queue = todaysScanQueue();
    for (const { row, key, line, base, verified } of targets) {
      if (verified) queue.entries.set(scanQueueKey(key, base), { br: trackingLocationKey(key), note: base, closed: true });
      if (!byRow.has(row)) byRow.set(row, new Set());
      byRow.get(row).add(line);
    }
    for (const [row, removed] of byRow) {
      const lines = latestTreatmentOf(row).split(/\r?\n/);
      const keep = (treatmentRecordForRow(row)?.scanNotes || []).filter(item => !removed.has(managedScanText(item)));
      for (const line of removed) {
        const index = lines.lastIndexOf(line);
        if (index !== -1) lines.splice(index, 1);
      }
      storeRowTreatment(row, lines.join('\n'), keep);
    }
    scanReport = null;
    scanMessage = `Bipagens removidas: ${number(targets.length)}. Pacotes mantidos na expectativa.`;
    scheduleCloudSave(350);
    renderAll();
  }

  function finishScanImport(rows, label, reportDay) {
    scanPage = 0;
    if (els.scanFilter) els.scanFilter.value = '';
    scanReport = reconcileScans(rows, reportDay);
    const { applied, queued, settled, refreshed, unchanged, pending, duplicates, noTracking, ignoredSheets } = scanReport;
    const readOnly = reportDay && reportDay !== trackingDay(state.importedAt) && reportDay !== todaysScanQueue().day;
    scanMessage = readOnly
      ? `${label}: somente consulta. Nenhuma tratativa ou pendência de hoje foi alterada. ${number(pending.length)} BR(s) para revisar.`
      : `${label}: ${number(applied)} tratativa(s) registrada(s), ${number(unchanged)} já registrada(s), ${number(pending.length)} BR(s) com pendência.`;
    const matched = [...scanReport.byStatus.values()].reduce((sum, group) => sum + group.length, 0);
    if (!readOnly) scanMessage += ` BRs do arquivo encontradas na expectativa: ${number(matched)} de ${number(scanReport.items.length)}.`;
    if (els.scanFilter) {
      const statuses = new Set(['Hub_Received', 'SOC_LHTransported', ...scanReport.byStatus.keys()]);
      els.scanFilter.replaceChildren(new Option('Todas as BRs', ''), new Option('Somente pendências', 'pending'),
        ...Array.from(statuses, status => new Option(
          `${statusConfig[status]?.label || status} na expectativa (${number(scanReport.byStatus.get(status)?.length || 0)})`, status
        )));
    }
    if (scanReport.hasReadings) {
      const traced = scanReport.items.filter(i => i.readings);
      scanMessage += ` Histórico do rastreio: ${number(traced.reduce((n, i) => n + i.readings.length, 0))} leituras em ${number(traced.length)} BRs.`;
    }
    if (duplicates) scanMessage += scanReport.hasReadings ? ` Leituras adicionais da mesma bipagem: ${number(duplicates)}.` : ` ${number(duplicates)} linha(s) repetida(s).`;
    if (noTracking) scanMessage += ` ${number(noTracking)} linha(s) sem BR.`;
    if (ignoredSheets) scanMessage += ` ${number(ignoredSheets)} aba(s) sem as colunas necessárias.`;
    if (queued) scanMessage += ` ${number(queued)} nova(s) bipagem(ns) guardada(s) para a expectativa de hoje.`;
    if (refreshed) scanMessage += ` Resultado atualizado em ${number(refreshed)} bipagem(ns) aguardando a BR.`;
    const changed = applied || queued || settled || refreshed;
    setCloudStatus(changed ? 'Bipagem conferida. Aguardando salvamento na nuvem.' : 'Bipagem conferida. Nenhuma alteração.', changed ? 'warn' : 'ok');
    if (changed) {
      scheduleCloudSave(900);
      renderAll();
    }
  }

  function stageDatedScans(rows, name, dayForRow, canAutoApply = () => true) {
    const days = new Map();
    let invalidDates = 0;
    for (const row of rows) {
      const day = dayForRow(row);
      if (!day) { invalidDates++; continue; }
      if (!days.has(day)) days.set(day, []);
      days.get(day).push(row);
    }
    if (!days.size) throw new Error('O relatório não contém leituras com data válida.');
    const dates = [...days.keys()].sort().reverse();
    if (!invalidDates && dates.length === 1 && dates[0] === todaysScanQueue().day && canAutoApply()) {
      finishScanImport(days.get(dates[0]), name, dates[0]);
      return;
    }
    const selected = [todaysScanQueue().day, trackingDay(state.importedAt)].find(date => days.has(date)) || dates[0];
    scanJsonDraft = { name, days, invalidDates, owner: verifiedOwner, importId: state.importId };
    if (els.scanJsonDay) {
      els.scanJsonDay.replaceChildren(...dates.map(day =>
        new Option(`${day.split('-').reverse().join('/')} (${number(days.get(day).length)} eventos)`, day)
      ));
      els.scanJsonDay.value = selected;
    }
    els.scanJsonControls?.classList.remove('hidden');
    describeScanJsonDay(selected);
    setCloudStatus('Relatório SanLog lido. Confira a data antes de continuar.', 'ok');
  }

  function stageRouteWorkbook(rows, name) {
    const fileDays = new Map(), today = todaysScanQueue().day;
    let allDated = true;
    stageDatedScans(rows, name, row => {
      if (sanlogEventSheet(row.__sheet, Object.keys(row)) && clean(row.Data)) {
        const rawDay = typeof row.Data === 'number' ? XLSX.SSF.format('yyyy-mm-dd', row.Data) : clean(row.Data);
        const brDate = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s|$)/.exec(rawDay);
        const iso = brDate ? [brDate[3], brDate[2], brDate[1]].join('-') : /^(\d{4}-\d{2}-\d{2})(?:[ T]|$)/.exec(rawDay)?.[1];
        const ms = iso ? Date.parse(iso + 'T00:00:00Z') : NaN;
        return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === iso ? iso : '';
      }
      const source = row.__file || name;
      if (!fileDays.has(source)) {
        const basename = source.split(/[\\/]/).pop();
        const date = basename.match(/(?:^|\D)(\d{4}-\d{2}-\d{2})(?!\d)/)?.[1];
        const ms = date && Date.parse(date + 'T00:00:00Z');
        if (!date) allDated = false;
        // The time of a subsequent event is not the date of the original scan.
        fileDays.set(source, !date ? today : Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date ? date : '');
      }
      return fileDays.get(source);
    }, () => allDated);
  }

  function describeScanJsonDay(day) {
    if (!scanJsonDraft?.days.has(day)) return;
    scanReport = null;
    const today = day === todaysScanQueue().day;
    const same = day === trackingDay(state.importedAt);
    scanMessage = today ? 'Relatório de hoje. BRs fora da expectativa ficarão aguardando.'
      : same ? 'Relatório da mesma data da expectativa aberta. Somente as BRs presentes serão atualizadas.'
      : 'A data do relatório não corresponde à expectativa aberta nem a hoje. Disponível somente para consulta.';
    if (scanJsonDraft.invalidDates) scanMessage += ` Eventos ignorados por data inválida: ${number(scanJsonDraft.invalidDates)}.`;
    if (els.scanJsonApply) els.scanJsonApply.textContent = today || same ? 'Aplicar bipagens do dia' : 'Consultar dia';
    renderScanView();
  }

  function confirmScanJsonDay(day) {
    const draft = scanJsonDraft;
    if (!draft?.days.has(day) || importInProgress || !currentSession?.access_token || !verifiedOwner ||
        draft.owner !== verifiedOwner || draft.importId !== state.importId) return;
    try {
      finishScanImport(draft.days.get(day), `${draft.name} · ${day.split('-').reverse().join('/')}`, day);
    } catch (error) {
      scanReport = null;
      scanMessage = `Não foi possível conferir esse dia: ${friendlyCloudError(error)}`;
      setCloudStatus(scanMessage, 'error');
    }
    renderScanView();
  }

  async function handleScanFile(file) {
    if (!file || importInProgress) return;
    const owner = verifiedOwner, importId = state.importId, expectedRows = state.rows;
    resetScanResult();
    try {
      if (!owner || !currentSession?.access_token) throw new Error('Entre novamente para conferir a bipagem.');
      if (!/\.(csv|xlsx|xls|zip|json)$/i.test(file.name)) throw new Error('Selecione um CSV, Excel, ZIP de planilhas ou JSON unificado SanLog.');
      scanMessage = 'Lendo o arquivo de bipagem...';
      setImportBusy(true, scanMessage);
      renderScanView();
      let rows;
      const isJson = /\.json$/i.test(file.name);
      if (isJson) rows = await importFilesWithWorker([file], 'sanlog');
      else {
        try { rows = await importFilesWithWorker([file], true); }
        catch {
          rows = [];
          await importExpectationFile(file, rows, true);
        }
      }
      if (owner !== verifiedOwner || !currentSession?.access_token || importId !== state.importId || expectedRows !== state.rows) return;
      if (!isJson && !rows.length) {
        scanMessage = 'Nenhuma linha de dados encontrada. Exporte a planilha com as BRs preenchidas. A expectativa e as bipagens anteriores foram mantidas.';
        setCloudStatus(scanMessage, 'warn');
      } else if (isJson) stageDatedScans(rows, file.name, row => row.diaRelatorio);
      else if (rows.some(row => routeScanSheet(row.__sheet) || sanlogEventSheet(row.__sheet, Object.keys(row)))) {
        stageRouteWorkbook(rows.filter(row => !['BRs das conferências', 'Recuperações'].includes(row.__sheet)), file.name);
      }
      else finishScanImport(rows, file.name);
    } catch (error) {
      if (owner !== verifiedOwner || importId !== state.importId) return;
      scanMessage = `Não foi possível concluir a conferência: ${friendlyCloudError(error)}`;
      setCloudStatus(scanMessage, 'error');
    } finally {
      if (els.scanFileInput) els.scanFileInput.value = '';
      setImportBusy(false);
      renderScanView();
    }
  }

  function normalizeAvulsoRegistry(registry) {
    return Object.entries(registry || {}).reduce((normalized, [key, item]) => {
      const tracking = clean(item?.tracking || key).toUpperCase();
      const trackingId = trackingKey(tracking);
      if (!trackingId) return normalized;
      normalized[trackingId] = {
        tracking,
        cep: normalizeCepDigits(item?.cep || ''),
        city: clean(item?.city || ''),
        bairro: clean(item?.bairro || ''),
        createdAt: item?.createdAt || item?.updatedAt || '',
        updatedAt: item?.updatedAt || item?.createdAt || '',
        deleted: Boolean(item?.deleted)
      };
      return normalized;
    }, {});
  }

  function loadAvulsoRegistry() {
    try {
      state.avulsoRegistry = normalizeAvulsoRegistry(JSON.parse(localStorage.getItem(AVULSO_KEY) || '{}'));
    } catch (error) {
      state.avulsoRegistry = {};
    }
  }

  function persistAvulsoRegistry() {
    try { localStorage.setItem(AVULSO_KEY, JSON.stringify(normalizedAvulsoRegistry())); }
    catch { console.warn('Avulsos mantidos em memória.'); }
  }

  function normalizedAvulsoRegistry() {
    return normalizeAvulsoRegistry(state.avulsoRegistry);
  }

  function avulsoEntries() {
    const entries = new Map();
    state.rows.forEach(row => {
      if (!isAvulsoRow(row)) return;
      const key = trackingKey(value(row, 'tracking'));
      const registryItem = state.avulsoRegistry[key];
      if (!key || entries.has(key) || registryItem?.deleted) return;
      entries.set(key, {
        key,
        tracking: value(row, 'tracking'),
        cep: cepOf(row),
        city: value(row, 'city'),
        bairro: value(row, 'bairro'),
        status: statusOf(row),
        createdAt: registryItem?.createdAt || row.__txfAvulsoCreatedAt || '',
        row
      });
    });
    return Array.from(entries.values())
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  }

  function normalizedManualCepRegistry() {
    return normalizeManualCepRegistry(state.manualCepRegistry);
  }

  // Do not erase conflicting manual overrides: keep them visible for correction.
  const cepMunicipalities = {
    '45837000':'Itamaraju', '45838000':'Itamaraju', '45839000':'Itamaraju',
    '45908000':'Caravelas', '45909000':'Caravelas', '45923000':'Nova Viçosa',
    '45925000':'Nova Viçosa', '45928000':'Nova Viçosa', '45936000':'Mucuri',
    '45984000':'Prado', '45998000':'Teixeira de Freitas'
  };
  const cepAliases = {
    '45837000':['PIRAJA'], '45838000':['ITA AZUL'], '45839000':['SAO PAULINHO'],
    '45909000':['SANTO ANTONIO DE BARCELONA','SANTO ANTONIO / BARCELONA'],
    '45935000':['TAQUARINHA'], '45936000':['ITABATAN'], '45938000':['IBIRANHEM'],
    '45975000':['BATINGA'], '45998000':['SANTO ANTONIO TXF']
  };
  function municipalityError(cep, city) {
    const txf = 'Teixeira de Freitas';
    const local = /^459(?:8[5-9]|9\d)\d{3}$/.test(cep);
    const postal = cepMap[cep]?.cidade;
    const expected = cepMunicipalities[cep] || (local ? txf : postal);
    const key = normalizeTextKey(city);
    if (!expected) return key === 'TEIXEIRA DE FREITAS' ? 'CEP fora da faixa de Teixeira de Freitas.' : '';
    if (key === normalizeTextKey(expected) || (postal && key === normalizeTextKey(postal))
        || cepAliases[cep]?.includes(key)) return '';
    return 'CEP ' + cep.slice(0,5) + '-' + cep.slice(5) + ': município esperado: ' + expected + '.';
  }
  function activeManualCep(cep) {
    const entry = state.manualCepRegistry?.[cep];
    return entry && !municipalityError(cep, entry.cidade) ? entry : undefined;
  }
  function obsoleteCity(cep, city) {
    const previous = window.TXF_CEP_PREVIOUS?.[cep];
    if (!previous || !city) return false;
    const name = normalizeTextKey(city);
    return name === normalizeTextKey(previous) ||
      (['ARGOLO','HELVECIA'].includes(normalizeTextKey(previous)) && name === 'NOVA VICOSA');
  }

  function cepEntry(cep) {
    const digits = normalizeCepDigits(cep);
    if (!digits) return null;
    return activeManualCep(digits) || cepMap[digits] || null;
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
        <td>${html(item.cidade)}${municipalityError(item.cep,item.cidade) ? '<br><small>Ignorado: ' + html(municipalityError(item.cep,item.cidade)) + '</small>' : ''}</td>
        <td>${html(item.bairro)}</td>
        <td><button class="mini-button" type="button" data-delete-cep="${html(item.cep)}">Remover</button></td>
      </tr>
    `).join('') || '<tr><td colspan="4">Nenhum CEP manual cadastrado.</td></tr>';
  }

  function addManualCepEntry(event) {
    event.preventDefault();
    const input = clean(els.manualCepInput?.value);
    if (!/^\d{5}-?\d{3}$/.test(input) || normalizeCepDigits(input) === '00000000') {
      setManualCepMessage('Informe um CEP de oito dígitos, por exemplo 45985-108.', 'warn');
      return;
    }
    const cep = normalizeCepDigits(input);
    const cidade = clean(els.manualCepCity?.value);
    const bairro = clean(els.manualCepBairro?.value);
    if (!cep || !cidade || !bairro) {
      setManualCepMessage('Preencha CEP, cidade e bairro para salvar.', 'warn');
      return;
    }
    const problem = municipalityError(cep, cidade);
    if (problem) {
      setManualCepMessage(problem, 'warn');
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
    locations = new WeakMap();
    if (els.manualCepInput) els.manualCepInput.value = '';
    if (els.manualCepCity) els.manualCepCity.value = '';
    if (els.manualCepBairro) els.manualCepBairro.value = '';
    setManualCepMessage(`CEP ${cep} salvo para ${cidade} / ${bairro}.`, 'ok');
    renderAll();
    if (state.rows.length) scheduleCloudSave(700);
    else setCloudStatus('CEP salvo neste navegador. Ele será salvo na nuvem após existir uma importação carregada.', 'warn');
  }

  function removeManualCepEntry(cep) {
    const digits = normalizeCepDigits(cep);
    if (!digits || !state.manualCepRegistry[digits]) return;
    delete state.manualCepRegistry[digits];
    locations = new WeakMap();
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
    if (!els.cloudStatus) return;
    const backedUp = draftVersion === localEditVersion && localEditVersion > lastCloudSavedVersion && !importInProgress;
    els.cloudStatus.textContent = clean(message) + (backedUp ? ' Cópia temporária nesta aba.' : '');
    els.cloudStatus.className = `cloud-status ${type}`.trim();
  }

  const CLOUD_SAVE_UNLOAD_MESSAGE = 'Aguarde o salvamento na nuvem para não perder os dados preenchidos.';

  function hasCloudSavePending() {
    return Boolean(cloudSaveTimer || cloudSaveInProgress || cloudSavePending || importInProgress);
  }

  function clearCloudSavePendingFlag() {
    if (!cloudSaveTimer && !cloudSaveInProgress) cloudSavePending = false;
  }

  function markCloudDirty() {
    localEditVersion += 1;
    cloudSavePending = true;
    cloudRetryAttempt = 0;
    lastCloudSaveError = '';
    return localEditVersion;
  }

  function installCloudSaveExitGuard() {
    window.addEventListener('online', () => {
      if (!cloudSavePending || !currentSession || cloudSaveInProgress) return;
      cloudRetryAttempt = 0;
      scheduleCloudSave(300, { markDirty: false });
    });
    window.addEventListener('beforeunload', event => {
      if (!hasCloudSavePending()) return;
      event.preventDefault();
      event.returnValue = CLOUD_SAVE_UNLOAD_MESSAGE;
      return CLOUD_SAVE_UNLOAD_MESSAGE;
    });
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
    geoPanel?.reset(true);
    sessionGeneration++;
    draftVersion = -1;
    window.clearTimeout(draftTimer);
    cloudSavePending = false;
    cloudRetryAttempt = 0;
    lastRemoteRevision = importDuration = draftWarning = '';
    state.history = [];
    dailyScanQueue = null;
    verifiedOwner = '';
    resetScanResult();
    driverDb = { byId: {}, byName: {} };
    directoryOwner = '';
    state.modalVisibleRows = [];
    if (els.modal?.open) els.modal.close();
    if (els.modalRows) els.modalRows.textContent = '';
    window.clearTimeout(cloudSaveTimer);
    window.clearTimeout(managerRefreshTimer);
    managerRefreshTimer = null;
    cloudSaveTimer = null;
    state.rows = [];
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
    state.avulsoRegistry = {};
    state.treatmentRegistry = {};
    state.routeCity = '';
    state.routeCities = [];
    state.routeSelectionTouched = false;
    state.importId = '';
    state.importedAt = '';
    resetTrackingMap();
    state.importFiles = [];
    state.filters = { status: '', city: '', driver: '', scope: '' };
    state.receivedMonitor = { city: '', bairro: '', sort: 'desc', search: '' };
    state.assignedMonitor = { city: '', bairro: '', sort: 'desc', search: '' };
    state.socLhMonitor = { city: '', bairro: '', sort: 'desc', search: '' };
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
    if (!session && els.modal?.open) els.modal.close();
    document.body.classList.toggle('auth-locked', !session);
    els.authUserBtn?.classList.toggle('hidden', !session);
    els.logoutBtn?.classList.toggle('hidden', !session);
    if (els.authUserEmail) els.authUserEmail.textContent = session?.user?.email || 'Equipe';
  }

  async function verifyAllowedUser(session) {
    const email = session?.user?.email?.toLowerCase();
    if (!email || !supabaseClient) return false;
    const { data, error } = await supabaseClient
      .from('dashboard_allowed_users')
      .select('email')
      .eq('email', email)
      .maybeSingle();
    if (error) {
      throw error;
    }
    return Boolean(data);
  }

  async function applySession(session) {
    const revision = ++authRevision;
    if (!session) {
      currentSession = null;
      setAuthUi(null);
      clearSessionData();
      return;
    }
    setAuthMessage('Validando acesso...', '');
    if (verifiedOwner && verifiedOwner !== session.user.email) {
      currentSession = null;
      setAuthUi(null);
      clearSessionData();
    }
    let allowed;
    try {
      allowed = await verifyAllowedUser(session);
    } catch {
      if (revision !== authRevision) return;
      currentSession = null;
      setAuthUi(null);
      setAuthMessage('Não foi possível validar o acesso. Verifique sua conexão e entre novamente.', 'error');
      return;
    }
    if (revision !== authRevision) return;
    if (!allowed) {
      currentSession = null;
      setAuthUi(null);
      clearSessionData();
      setAuthMessage('Usuário sem permissão. Libere este e-mail no Supabase.', 'error');
      await supabaseClient.auth.signOut();
      return;
    }
    currentSession = session;
    verifiedOwner = session.user.email;
    await loadDriverDirectory(session, revision);
    if (revision !== authRevision) return;
    setAuthUi(session);
    setAuthMessage('Acesso liberado.', 'ok');
    await startApp();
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
    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) {
      setAuthMessage('Login inválido ou usuário sem acesso.', 'error');
      console.warn('handleAuthSubmit', error);
      return;
    }
  }

  async function handleLogout() {
    if (hasCloudSavePending() && !window.confirm('Há alterações ainda não confirmadas na nuvem. Sair mesmo assim?')) return;
    const { error } = await supabaseClient.auth.signOut();
    if (error) {
      setCloudStatus('Não foi possível encerrar a sessão. Verifique sua conexão e tente novamente.', 'error');
      return;
    }
    discardDraft();
    currentSession = null;
    setAuthUi(null);
    clearSessionData();
    cachedTrackingMap = null;
    trackingLocationLoadPromise = null;
    state.manualCepRegistry = {};
    let localCacheCleared = true;
    try {
      for (const key of [MANUAL_CEP_KEY, AVULSO_KEY, TRACKING_LOCATION_KEY]) localStorage.removeItem(key);
      if (window.indexedDB) await writeTrackingLocationRegistryToDb({});
    } catch {
      localCacheCleared = false;
    }
    setAuthMessage(localCacheCleared ? 'Sessão encerrada.' : 'Sessão encerrada. Não foi possível limpar o cache local; em computador compartilhado, limpe os dados deste site.', '');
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

  function normalizedCloudRows(source = state.rows) {
    return source.map(row => {
      const key = trackingKey(value(row, 'tracking'));
      const treatmentRecord = key ? state.treatmentRegistry[key] : null;
      const cep = cepOf(row);
      return {
        tracking: value(row, 'tracking'),
        status: statusOf(row),
        cep,
        geo160: window.TxfGeo?.areaCode(row.__geoPoint?.cell, cep),
        geo80: sharedCeps.has(cep) ? window.TxfGeo?.quadrant(row.__geoPoint?.quadrant) : undefined,
        city: raw(row, 'city'),
        bairro: raw(row, 'bairro'),
        driverId: value(row, 'driverId'),
        driver: value(row, 'driver'),
        __file: row.__file || '',
        __sheet: row.__sheet || '',
        __txfRowId: row.__txfRowId || '',
        __txfTratativa: latestTreatmentOf(row, ''),
        __txfStatusOverride: row.__txfStatusOverride || '',
        __txfStatusAction: latestStatusActionOf(row),
        __txfTreatmentUpdatedAt: treatmentRecord?.updatedAt || row.__txfTreatmentUpdatedAt || '',
        __txfDamage: row.__txfDamage || '',
        __txfDamageCreatedAt: row.__txfDamageCreatedAt || '',
        __txfAvulso: row.__txfAvulso || '',
        __txfAvulsoCreatedAt: row.__txfAvulsoCreatedAt || ''
      };
    });
  }

  function normalizedDamageRegistry() {
    return Object.fromEntries(Object.entries(state.damageRegistry || {}).map(([key, item]) => [key, {
      tracking: item.tracking || key,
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
        registry[key] = {
          tracking: key,
          treatment,
          statusAction,
          statusOverride,
          updatedAt: row.__txfTreatmentUpdatedAt || ''
        };
      }
      return registry;
    }, {});
  }

  function normalizedTreatmentRegistry() {
    captureTreatmentRegistryFromRows();
    return Object.fromEntries(Object.entries(state.treatmentRegistry || {}).map(([key, item]) => [key, {
      tracking: item.tracking || key,
      treatment: item.treatment || '',
      ...(item.scanNotes ? { scanNotes: item.scanNotes } : {}),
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
      ...(Array.isArray(item.scanNotes) ? { scanNotes: item.scanNotes.flatMap(s => {
        if (typeof s === 'string') return [s];
        return s && typeof s.base === 'string' && typeof s.text === 'string' && s.base && s.text.startsWith(s.base + ' | ') && !/[\r\n]/.test(s.text)
          ? [{ base: s.base, text: s.text }] : [];
      }) } : {}),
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
        ...(incoming.scanNotes ? { scanNotes: incoming.scanNotes } : {}),
        statusAction: incoming.statusAction || '',
        statusOverride: incoming.statusOverride || '',
        deleted: Boolean(incoming.deleted),
        updatedAt: incoming.updatedAt || current.updatedAt || ''
      };
    }
    if (incomingMs === currentMs && !current.deleted && !incoming.deleted) {
      const annotated = incoming.scanNotes ? incoming : current.scanNotes ? current : null;
      return {
        tracking: current.tracking || incoming.tracking,
        treatment: annotated ? annotated.treatment : current.treatment || incoming.treatment || '',
        ...(annotated ? { scanNotes: annotated.scanNotes } : {}),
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

  function mergeAvulsoRegistries(...registries) {
    const merged = {};
    registries.forEach(registry => {
      Object.entries(normalizeAvulsoRegistry(registry)).forEach(([key, incoming]) => {
        const current = merged[key];
        if (!current) {
          merged[key] = incoming;
          return;
        }
        const currentMs = registryDateMs(current.updatedAt);
        const incomingMs = registryDateMs(incoming.updatedAt);
        if (incomingMs > currentMs || (incomingMs === currentMs && incoming.deleted && !current.deleted)) {
          merged[key] = incoming;
        } else if (incomingMs === currentMs && !current.deleted && !incoming.deleted) {
          merged[key] = {
            ...current,
            cep: current.cep || incoming.cep,
            city: current.city || incoming.city,
            bairro: current.bairro || incoming.bairro,
            createdAt: current.createdAt || incoming.createdAt
          };
        }
      });
    });
    return merged;
  }

  function mergeManualCepRegistries(...registries) {
    return normalizeManualCepRegistry(Object.assign({}, ...registries.map(registry => registry || {})));
  }

  const CLOUD_PAYLOAD_ENCODING = 'gzip-base64-json-v1';
  const CLOUD_COMPRESSION_THRESHOLD = 64 * 1024;

  function bytesToBase64(bytes) {
    let binary = '';
    const chunkSize = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
    }
    return btoa(binary);
  }

  function base64ToBytes(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  }

  async function encodeCloudPayload(payload) {
    const json = JSON.stringify(payload);
    const bytes = new TextEncoder().encode(json);
    if (bytes.byteLength < CLOUD_COMPRESSION_THRESHOLD) return payload;
    if (typeof CompressionStream !== 'function') {
      throw new Error('este navegador não oferece compactação gzip para salvar uma base grande');
    }
    const compressed = await new Response(
      new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))
    ).arrayBuffer();
    return {
      cloudPayloadEncoding: CLOUD_PAYLOAD_ENCODING,
      data: bytesToBase64(new Uint8Array(compressed))
    };
  }

  async function decodeCloudPayload(payload) {
    if (payload?.cloudPayloadEncoding !== CLOUD_PAYLOAD_ENCODING) return payload;
    if (typeof DecompressionStream !== 'function') {
      throw new Error('este navegador não oferece descompactação gzip para abrir a base da nuvem');
    }
    const compressed = base64ToBytes(payload.data || '');
    const json = await new Response(
      new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))
    ).text();
    const decoded = JSON.parse(json);
    if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
      throw new Error('o conteúdo compactado da nuvem está inválido');
    }
    return decoded;
  }

  async function withCloudDeadline(run, ms = 15000) {
    const controller = new AbortController();
    let timer;
    try {
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('tempo limite de conexão com a nuvem'));
          controller.abort();
        }, ms);
      });
      return await Promise.race([run(controller.signal), deadline]);
    } finally { clearTimeout(timer); }
  }

  async function fetchLatestCloudRecord() {
    if (!currentSession?.access_token || !supabaseClient) return null;
    const query = supabaseClient
      .from(CLOUD_TABLE)
      .select('payload,updated_at')
      .eq('id', CLOUD_ID)
      .limit(1);
    const { data, error } = await withCloudDeadline(signal => query.abortSignal ? query.abortSignal(signal) : query);
    if (error) throw error;
    if (!Array.isArray(data) || !data.length) return null;
    return { ...data[0], payload: await decodeCloudPayload(data[0].payload) };
  }

  function cloudImportTimestamp(payload) {
    if (Array.isArray(payload?.rows) && !payload.rows.length) return 0;
    const timestamp = Date.parse(payload?.importedAt || payload?.savedAt || '');
    return Number.isFinite(timestamp) ? timestamp : 0;
  }

  function cloudImportIsNewer(payload, localImportedAt) {
    const localTimestamp = Date.parse(localImportedAt || '') || 0;
    return cloudImportTimestamp(payload) > localTimestamp;
  }

  function cloudRetryDelay(attempt) {
    return CLOUD_SAVE_RETRY_DELAYS[attempt - 1] || 0;
  }

  async function mergeProtectedDataFromPayload(payload, options = {}) {
    if (!payload) return false;
    mergeScanQueue(payload.dailyScanQueue);
    const cloudRows = Array.isArray(payload.rows) ? payload.rows : [];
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
    state.avulsoRegistry = mergeAvulsoRegistries(
      buildAvulsoRegistryFromRows(cloudRows),
      payload.avulsoRegistry || {},
      state.avulsoRegistry || {}
    );
    persistAvulsoRegistry();
    state.manualCepRegistry = mergeManualCepRegistries(payload.manualCepRegistry || {}, state.manualCepRegistry || {});
    persistManualCepRegistry();
    const previousMap = state.trackingLocationRegistry;
    await restoreTrackingMap(payload);
    if (previousMap !== state.trackingLocationRegistry) geoPanel?.update();
    if (options.applyToRows && state.rows.length) {
      applyDamageRegistryToRows();
      applyAvulsoRegistryToRows();
      applyTreatmentRegistryToRows();
      matchWaitingScans();
    }
    return true;
  }

  async function syncProtectedDataFromCloud(options = {}) {
    if (!currentSession?.access_token || !supabaseClient) {
      return options.returnPayload ? { ok: false, payload: null, updatedAt: '' } : true;
    }
    const owner = verifiedOwner;
    try {
      const record = await fetchLatestCloudRecord();
      if (verifiedOwner !== owner || !currentSession?.access_token) throw new Error('Sessão alterada durante a sincronização.');
      if (importInProgress || options.importId !== state.importId) return { changed: true };
      const payload = record?.payload || null;
      if (payload && (!record.updated_at || record.updated_at !== lastRemoteRevision)) {
        await mergeProtectedDataFromPayload(payload, options);
        if (!importInProgress && options.importId === state.importId && owner === verifiedOwner) {
          lastRemoteRevision = record.updated_at || '';
          if (options.applyToRows) renderAll();
        }
      }
      return options.returnPayload ? { ok: true, payload, updatedAt: record?.updated_at || '' } : true;
    } catch (error) {
      console.warn('syncProtectedDataFromCloud', error);
      if (!options.silent) setCloudStatus('Nuvem: não foi possível sincronizar tratativas antes de salvar.', 'error');
      return options.returnPayload ? { ok: false, payload: null } : false;
    }
  }

  async function applyCloudRows(payload) {
    mergeScanQueue(payload?.dailyScanQueue);
    const rows = Array.isArray(payload?.rows) ? payload.rows : [];
    state.rows = rows;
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
    state.avulsoRegistry = mergeAvulsoRegistries(
      buildAvulsoRegistryFromRows(rows),
      payload?.avulsoRegistry || {},
      state.avulsoRegistry || {}
    );
    persistAvulsoRegistry();
    state.manualCepRegistry = mergeManualCepRegistries(payload?.manualCepRegistry || {}, state.manualCepRegistry || {});
    persistManualCepRegistry();
    const scope = rows.length ? payload?.importedAt || payload?.savedAt || '' : '';
    state.importedAt = scope;
    geoPanel?.clearRows();
    geoPanel?.recallAreas();
    reapplyDayMap();
    await restoreTrackingMap(payload);
    if (state.rows.some(row => row.__geoPoint?.token)) geoPanel?.update();
    state.treatmentRegistry = mergeTreatmentRegistries(
      buildTreatmentRegistryFromRows(rows),
      payload?.treatmentRegistry || {},
      state.treatmentRegistry || {}
    );
    state.importFiles = Array.isArray(payload?.files) ? payload.files : ['importação salva na nuvem'];
    state.importId = `cloud-${payload?.savedAt || Date.now()}`;
    resetScanResult();
    state.routeCities = [];
    state.routeCity = '';
    state.routeSelectionTouched = false;
    applyHistoryFromCloud(payload?.history);
    ensureRowIds();
    applyDamageRegistryToRows();
    applyAvulsoRegistryToRows();
    applyTreatmentRegistryToRows();
    const matched = matchWaitingScans();
    clearFilters();
    renderAll();
    return matched;
  }

  function friendlyCloudError(error) {
    const raw = clean(error?.message || error?.details || error?.hint || String(error || 'erro desconhecido'));
    if (!raw) return 'erro desconhecido';
    if (/statement timeout|canceling statement/i.test(raw)) return 'tempo limite do Supabase ao gravar os dados';
    if (raw.includes('row-level security') || raw.includes('42501')) return 'permissão RLS bloqueou o salvamento';
    if (raw.includes('JWT') || raw.includes('expired')) return 'sessão expirada, saia e entre novamente';
    if (raw.includes('payload') || raw.includes('too large') || raw.includes('413')) return 'arquivo muito grande para salvar na nuvem';
    if (raw.includes('does not exist')) return 'tabela ou coluna não encontrada no Supabase';
    return raw.length > 180 ? `${raw.slice(0, 180)}...` : raw;
  }

  function hasDataToSave() {
    return Boolean(state.rows.length || Object.keys(state.avulsoRegistry || {}).length ||
      Object.keys(state.trackingLocationRegistry || {}).length || todaysScanQueue().entries.size);
  }

  async function buildSnapshot() {
    const source = state.rows, rows = [], version = localEditVersion;
    for (let i = 0; i < source.length; i += 1200) {
      if (i) await new Promise(resolve => setTimeout(resolve, 0));
      if (source !== state.rows || version !== localEditVersion || importInProgress) return null;
      rows.push(...normalizedCloudRows(source.slice(i, i + 1200)));
    }
    return {
      version: 3,
      savedAt: new Date().toISOString(),
      importedAt: state.importedAt || (state.rows.length ? new Date().toISOString() : ''),
      files: state.importFiles.slice(),
      rows,
      damageRegistry: normalizedDamageRegistry(),
      avulsoRegistry: normalizedAvulsoRegistry(),
      treatmentRegistry: normalizedTreatmentRegistry(),
      dailyScanQueue: scanQueuePayload(),
      manualCepRegistry: normalizedManualCepRegistry(),
      trackingLocationRegistry: cloudTrackingMap(),
      trackingMapDay: trackingDay(state.importedAt),
      trackingMapUpdatedAt: state.trackingMapUpdatedAt,
      history: normalizedHistory()
    };
  }

  // A chave fica só na sessão da aba. O IndexedDB recebe apenas o conteúdo cifrado.
  async function draftStore(key, action, value) {
    const db = await openTrackingLocationDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(TRACKING_LOCATION_STORE, action === 'get' ? 'readonly' : 'readwrite');
      const store = tx.objectStore(TRACKING_LOCATION_STORE);
      if (action === 'put') {
        // Abas fechadas perdem a chave de sessão. Limite a retenção de rascunhos órfãos.
        const cursor = store.openCursor(IDBKeyRange.bound('pending:', 'pending:\uffff'));
        cursor.onsuccess = () => {
          const item = cursor.result;
          if (!item) return;
          if (item.key !== key && item.value.value?.expires < Date.now()) item.delete();
          item.continue();
        };
      }
      const request = action === 'put' ? store.put({ key, value }) : store[action](key);
      tx.oncomplete = () => resolve(request.result?.value);
      tx.onabort = () => reject(tx.error);
    });
  }

  function discardDraft() {
    window.clearTimeout(draftTimer);
    draftVersion = -1;
    draftWarning = '';
    try {
      const ticket = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
      sessionStorage.removeItem(draftKey);
      if (ticket?.id?.startsWith('pending:')) draftStore(ticket.id, 'delete').catch(() => {});
    } catch {}
  }

  function draftCipher(ticket) {
    return crypto.subtle.importKey('raw', base64ToBytes(ticket.secret), 'AES-GCM', false, ['encrypt','decrypt']);
  }

  async function saveDraft(version, generation) {
    const owner = currentSession?.user?.id;
    const active = () => owner && owner === currentSession?.user?.id && generation === sessionGeneration &&
      version === localEditVersion && version > lastCloudSavedVersion;
    if (!active() || importInProgress) return;
    try {
      const snapshot = await buildSnapshot();
      if (!snapshot || !active()) return;
      const data = await encodeCloudPayload(snapshot);
      if (!active()) return;
      let ticket = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
      if (!ticket || ticket.owner !== owner) {
        ticket = { owner, id: 'pending:' + crypto.randomUUID(), secret: bytesToBase64(crypto.getRandomValues(new Uint8Array(32))) };
        sessionStorage.setItem(draftKey, JSON.stringify(ticket));
      }
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await draftCipher(ticket),
        new TextEncoder().encode(JSON.stringify(data)));
      if (!active()) return;
      await draftStore(ticket.id, 'put', { iv, ciphertext, expires: Date.now() + 86400000 });
      if (active()) {
        draftWarning = '';
        draftVersion = version;
        if (!importInProgress && !cloudSaveInProgress) {
          setCloudStatus('Alterações pendentes de confirmação na nuvem.', 'warn');
        } else if (cloudSaveInProgress && !importInProgress) {
          setCloudStatus('Nuvem: sincronização em andamento.', 'warn');
        }
      }
    } catch {
      if (!active()) return;
      draftWarning = ' Sem cópia local confirmada. Não feche a aba.';
      setCloudStatus('Sincronização pendente.' + draftWarning, 'warn');
    }
  }

  async function restoreOrLoad() {
    if (hasCloudSavePending()) return;
    const owner = currentSession?.user?.id, generation = sessionGeneration, version = localEditVersion;
    const active = () => generation === sessionGeneration && owner === currentSession?.user?.id &&
      localEditVersion === version && !hasCloudSavePending();
    try {
      const ticket = JSON.parse(sessionStorage.getItem(draftKey) || 'null');
      if (owner && ticket?.owner === owner && ticket.id?.startsWith('pending:')) {
        const saved = await draftStore(ticket.id, 'get');
        if (saved && saved.expires < Date.now() && active()) discardDraft();
        else if (saved && active()) {
          const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: saved.iv }, await draftCipher(ticket), saved.ciphertext);
          const snapshot = await decodeCloudPayload(JSON.parse(new TextDecoder().decode(bytes)));
          if (!active()) return;
          if (window.confirm('Há alterações locais de ' + new Date(snapshot.savedAt).toLocaleString('pt-BR') +
              ' sem confirmação da nuvem. Recuperar e sincronizar? Cancelar descarta a cópia local.')) {
            await applyCloudRows(snapshot);
            if (!active()) return;
            setCloudStatus('Cópia local recuperada. Sincronização pendente.', 'warn');
            scheduleCloudSave(300);
            return;
          }
          discardDraft();
        }
      }
    } catch { console.warn('Não foi possível recuperar a cópia temporária desta aba.'); }
    if (active()) await loadCloudState({ silent: true });
  }

  async function saveCloudState() {
    if (importInProgress) {
      window.clearTimeout(cloudSaveTimer);
      cloudSaveTimer = null;
      cloudSavePending = true;
      setCloudStatus('Nuvem: aguardando a importação terminar antes de salvar.', 'warn');
      return false;
    }
    if (cloudSaveInProgress) {
      cloudSavePending = true;
      setCloudStatus('Nuvem: já existe um salvamento em andamento. Aguarde finalizar.', 'warn');
      return false;
    }
    if (!currentSession?.access_token) {
      window.clearTimeout(cloudSaveTimer);
      cloudSaveTimer = null;
      cloudSavePending = false;
      setCloudStatus('Nuvem: entre com login para salvar.', 'warn');
      return false;
    }
    if (!hasDataToSave()) {
      window.clearTimeout(cloudSaveTimer);
      cloudSaveTimer = null;
      cloudSavePending = false;
      setCloudStatus('Nuvem: não há dados para salvar.', 'warn');
      return false;
    }
    if (!supabaseClient) {
      cloudSavePending = true;
      setCloudStatus('Nuvem: conexão Supabase não carregou. Dados ainda não foram salvos.', 'error');
      return false;
    }

    window.clearTimeout(cloudSaveTimer);
    cloudSaveTimer = null;
    cloudSaveInProgress = true;
    cloudSavePending = false;
    const saveStartedVersion = localEditVersion;
    const saveOwner = verifiedOwner;
    let expectedImportId = state.importId;
    let retryFailure = false;

    try {
      if (!state.rows.length) {
        const latestRecord = await fetchLatestCloudRecord();
        if (!currentSession || verifiedOwner !== saveOwner) return false;
        if (importInProgress || expectedImportId !== state.importId) {
          cloudSavePending = true;
          return false;
        }
        if (latestRecord?.payload?.rows?.length) {
          await applyCloudRows(latestRecord.payload);
          expectedImportId = state.importId;
        }
      }
      captureTreatmentRegistryFromRows();
      setCloudStatus('Nuvem: sincronizando tratativas antes de salvar...', 'warn');
      const syncResult = await syncProtectedDataFromCloud({ silent: true, applyToRows: true, returnPayload: true, importId: expectedImportId });
      if (syncResult.changed || importInProgress || state.importId !== expectedImportId) {
        cloudSavePending = true;
        return false;
      }
      if (!syncResult.ok) {
        retryFailure = true;
        cloudSavePending = true;
        setCloudStatus('Nuvem: salvamento cancelado para evitar perda de tratativas. Tente novamente.', 'error');
        return false;
      }

      if (importInProgress || state.importId !== expectedImportId) {
        cloudSavePending = true;
        setCloudStatus('Nuvem: importação alterada durante a sincronização. A nova base será salva em seguida.', 'warn');
        return false;
      }

      if (syncResult.payload && cloudImportIsNewer(syncResult.payload, state.importedAt)) {
        await applyCloudRows(syncResult.payload);
        expectedImportId = state.importId;
        setCloudStatus('Nuvem: encontrei uma importação mais recente e carreguei essa base antes de salvar.', 'warn');
      }

      if (importInProgress || state.importId !== expectedImportId) {
        cloudSavePending = true;
        setCloudStatus('Nuvem: importação alterada durante a sincronização. A nova base será salva em seguida.', 'warn');
        return false;
      }

      applyTreatmentRegistryToRows();
      if (matchWaitingScans()) renderAll();
      const payload = await buildSnapshot();
      if (!payload || localEditVersion !== saveStartedVersion) {
        cloudSavePending = true;
        return false;
      }

      setCloudStatus('Nuvem: compactando e salvando última importação...', 'warn');
      const cloudPayload = await encodeCloudPayload(payload);
      if (!currentSession || verifiedOwner !== saveOwner) return false;
      if (importInProgress || state.importId !== expectedImportId) {
        cloudSavePending = true;
        return false;
      }
      const stateUpdate = { payload: cloudPayload, updated_at: payload.savedAt };
      let saveRequest = supabaseClient.from(CLOUD_TABLE);
      if (syncResult.updatedAt) {
        saveRequest = saveRequest
          .update(stateUpdate)
          .eq('id', CLOUD_ID)
          .eq('updated_at', syncResult.updatedAt);
      } else {
        saveRequest = saveRequest.insert({ id: CLOUD_ID, ...stateUpdate });
      }
      const write = saveRequest.select('id,updated_at');
      const { data: savedRecord, error } = await withCloudDeadline(signal =>
        (write.abortSignal ? write.abortSignal(signal) : write).maybeSingle(), 30000);

      if (error) throw error;
      if (!currentSession || verifiedOwner !== saveOwner) return false;
      if (importInProgress || state.importId !== expectedImportId) {
        cloudSavePending = true;
        return false;
      }
      if (!savedRecord) {
        const latestRecord = await fetchLatestCloudRecord();
        if (importInProgress || expectedImportId !== state.importId || verifiedOwner !== saveOwner) {
          cloudSavePending = true;
          return false;
        }
        if (latestRecord?.payload && cloudImportIsNewer(latestRecord.payload, state.importedAt)) {
          await applyCloudRows(latestRecord.payload);
        }
        retryFailure = true;
        cloudSavePending = true;
        setCloudStatus('Nuvem: outra alteração foi salva antes desta. Atualizei a base e vou sincronizar novamente.', 'warn');
        return false;
      }
      cloudRetryAttempt = 0;
      lastCloudSaveError = '';
      state.importedAt = payload.importedAt;
      lastCloudSavedVersion = Math.max(lastCloudSavedVersion, saveStartedVersion);
      lastRemoteRevision = savedRecord.updated_at || '';
      if (localEditVersion > saveStartedVersion) {
        cloudSavePending = true;
        setCloudStatus('Nuvem: salvamento concluído. Enviando alterações feitas durante o salvamento...', 'warn');
      } else {
        discardDraft();
        setCloudStatus(`Nuvem: última importação salva em ${new Date(payload.savedAt).toLocaleString('pt-BR')}.${importDuration}`, 'ok');
      }
      return true;
    } catch (error) {
      retryFailure = true;
      cloudSavePending = true;
      const details = friendlyCloudError(error);
      lastCloudSaveError = details;
      setCloudStatus(`Nuvem: erro ao salvar: ${details}. Dados ainda não foram confirmados na nuvem.`, 'error');
      console.warn('saveCloudState', error);
      return false;
    } finally {
      cloudSaveInProgress = false;
      if (!currentSession || verifiedOwner !== saveOwner) {
        cloudSavePending = false;
        return false;
      }
      const hasEditsAfterSaveStarted = localEditVersion > saveStartedVersion;
      if (retryFailure && !hasEditsAfterSaveStarted) cloudRetryAttempt += 1;
      if ((cloudSavePending || hasEditsAfterSaveStarted || importInProgress) && hasDataToSave() && currentSession?.access_token && supabaseClient) {
        cloudSavePending = true;
        window.clearTimeout(cloudSaveTimer);
        if (!importInProgress) {
          const retryDelay = retryFailure && !hasEditsAfterSaveStarted ? cloudRetryDelay(cloudRetryAttempt) : 900;
          if (retryDelay) {
            cloudSaveTimer = window.setTimeout(() => saveCloudState(), retryDelay);
          } else {
            const lastError = lastCloudSaveError ? ` Último erro: ${lastCloudSaveError}.` : '';
            cloudSaveTimer = null;
            setCloudStatus(`Nuvem: salvamento automático pausado após 4 falhas.${lastError} Clique em salvar na nuvem para tentar novamente.${draftWarning}`, 'error');
          }
        }
      } else {
        clearCloudSavePendingFlag();
      }
    }
  }

  function scheduleCloudSave(delay = 900, options = {}) {
    if (!currentSession?.access_token || !hasDataToSave()) return;
    if (options.markDirty !== false) markCloudDirty();
    else cloudSavePending = true;
    if (currentSession.user?.id && window.indexedDB) {
      window.clearTimeout(draftTimer);
      const version = localEditVersion, generation = sessionGeneration;
      draftTimer = window.setTimeout(() => saveDraft(version, generation), 350);
    }
    window.clearTimeout(cloudSaveTimer);
    if (cloudSaveInProgress) {
      setCloudStatus('Nuvem: salvamento em andamento. Novas alterações entrarão no próximo envio.', 'warn');
      return;
    }
    cloudSaveTimer = window.setTimeout(() => saveCloudState(), delay);
  }

  async function loadCloudState(options = {}) {
    if (!currentSession?.access_token) {
      if (!options.silent) setCloudStatus('Nuvem: entre com login para carregar.', 'warn');
      return false;
    }
    if (cloudLoadInProgress) return false;
    if (hasCloudSavePending()) {
      if (!options.silent) setCloudStatus('Nuvem: mantive os dados atuais porque há importação ou alterações locais pendentes.', 'warn');
      return false;
    }
    cloudLoadInProgress = true;
    const loadStartedVersion = localEditVersion;
    const loadSessionToken = currentSession.access_token;
    if (!options.silent) setCloudStatus('Nuvem: carregando última importação...', 'warn');
    try {
      const data = await withCloudDeadline(async signal => {
        const response = await fetch(`${SUPABASE_URL}/rest/v1/${CLOUD_TABLE}?id=eq.${encodeURIComponent(CLOUD_ID)}&select=payload,updated_at`, {
          headers: cloudHeaders(), signal
        });
        if (!response.ok) throw new Error(await response.text());
        return response.json();
      });
      const payload = data.length ? await decodeCloudPayload(data[0].payload) : null;
      if (importInProgress || localEditVersion !== loadStartedVersion || hasCloudSavePending() || currentSession?.access_token !== loadSessionToken) {
        if (!options.silent) setCloudStatus('Nuvem: mantive os dados atuais porque houve uma alteração local durante o carregamento.', 'warn');
        return false;
      }
      if (!data.length) {
        if (!options.silent) setCloudStatus('Nuvem: nenhuma importação salva ainda.', 'warn');
        return false;
      }
      const matched = await applyCloudRows(payload);
      lastRemoteRevision = data[0].updated_at || '';
      const savedAt = data[0].updated_at || payload?.savedAt;
      setCloudStatus(`Nuvem: importação carregada de ${new Date(savedAt).toLocaleString('pt-BR')}.`, 'ok');
      if (matched) scheduleCloudSave(900);
      if (options.openDashboard) setView('dashboard', { persist: false });
      return true;
    } catch (error) {
      setCloudStatus(options.silent ? 'Nuvem: configure a tabela para carregar dados compartilhados.' : 'Nuvem: não foi possível carregar. Confira a tabela do Supabase.', options.silent ? 'warn' : 'error');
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
    if (x.includes('return_hub_received')) return 'Return_Hub_Received';
    if (x.includes('hub_received') || x === 'received' || x.includes('received')) return 'Hub_Received';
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
      if (record.scanNotes) return clean(record.treatment || fallback);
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

  function treatmentOrActionOf(row, fallback = '') {
    return latestTreatmentOf(row) || latestStatusActionOf(row) || clean(fallback);
  }

  function ensureRowIds() {
    state.rows.forEach((row, index) => {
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

  function buildAvulsoRegistryFromRows(rows) {
    return rows.filter(row => row.__txfAvulso).reduce((registry, row) => {
      const key = trackingKey(row.tracking || row.__tracking || row.__txfTracking || row.tracking_code || value(row, 'tracking') || '');
      if (key) {
        registry[key] = {
          tracking: key,
          cep: row.cep || '',
          city: row.city || '',
          bairro: row.bairro || '',
          createdAt: row.__txfAvulsoCreatedAt || '',
          updatedAt: row.__txfAvulsoCreatedAt || '',
          deleted: false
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
      createdAt: state.damageRegistry[key]?.createdAt || new Date().toISOString()
    };
    return state.damageRegistry[key];
  }

  function applyDamageRegistryToRows() {
    state.rows.forEach(row => {
      const registryItem = state.damageRegistry[trackingKey(value(row, 'tracking'))];
      if (!registryItem) return;
      row.__txfDamage = '1';
      row.__txfDamageCreatedAt = registryItem.createdAt || row.__txfDamageCreatedAt || '';
      if (!row.__txfTratativa) row.__txfTratativa = registryItem.treatment || 'Avaria registrada';
      if (!raw(row, 'cep') && registryItem.cep) row.cep = registryItem.cep;
      if (!raw(row, 'city') && registryItem.city) row.city = registryItem.city;
      if (!raw(row, 'bairro') && registryItem.bairro) row.bairro = registryItem.bairro;
      locations.delete(row);
    });
  }

  function applyAvulsoRegistryToRows() {
    state.rows.forEach(row => {
      const key = trackingKey(value(row, 'tracking'));
      const registryItem = state.avulsoRegistry[key];
      if (!registryItem || registryItem.deleted) {
        delete row.__txfAvulso;
        delete row.__txfAvulsoCreatedAt;
        return;
      }
      row.__txfAvulso = '1';
      row.__txfAvulsoCreatedAt = registryItem.createdAt || row.__txfAvulsoCreatedAt || '';
      if (!registryItem.cep) registryItem.cep = cepOf(row);
      if (!registryItem.city) registryItem.city = value(row, 'city');
      if (!registryItem.bairro) registryItem.bairro = value(row, 'bairro');
    });
  }

  function rememberTreatment(row, options = {}) {
    const key = trackingKey(value(row, 'tracking'));
    if (!key) return;
    const treatment = clean(row.__txfTratativa || '');
    const statusAction = clean(row.__txfStatusAction || '');
    const statusOverride = row.__txfStatusOverride || '';
    const existing = state.treatmentRegistry[key] || {};
    const priorScans = options.scanNotes ?? existing.scanNotes;
    const lines = priorScans?.length ? new Set(treatment.split(/\r?\n/)) : null;
    const scanNotes = priorScans?.filter(item => lines.has(managedScanText(item)));
    const deleted = !treatment && !statusAction && !statusOverride;
    const changed = !existing.updatedAt
      || existing.treatment !== treatment
      || existing.statusAction !== statusAction
      || existing.statusOverride !== statusOverride
      || Boolean(existing.deleted) !== deleted;
    const updatedAt = options.forceTouch || changed
      ? new Date(Math.max(Date.now(), registryDateMs(existing.updatedAt) + 1, registryDateMs(row.__txfTreatmentUpdatedAt) + 1)).toISOString()
      : (existing.updatedAt || row.__txfTreatmentUpdatedAt || '');

    state.treatmentRegistry[key] = {
      tracking: key,
      treatment: deleted ? '' : treatment,
      ...(scanNotes ? { scanNotes } : {}),
      statusAction: deleted ? '' : statusAction,
      statusOverride: deleted ? '' : statusOverride,
      deleted,
      updatedAt
    };
    row.__txfTreatmentUpdatedAt = updatedAt;
  }

  function captureTreatmentRegistryFromRows() {
    state.rows.forEach(row => {
      if (row.__txfTratativa || row.__txfStatusAction || row.__txfStatusOverride) rememberTreatment(row);
    });
  }

  function applyTreatmentRegistryToRows() {
    state.rows.forEach(row => {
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
      if (registryItem.treatment || registryItem.scanNotes) row.__txfTratativa = registryItem.treatment;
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

  function isAvulsoRow(row) {
    return Boolean(row.__txfAvulso);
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
    if (type === 'tracking') {
      const sls = normalized.find(item => item.low === 'sls tracking number');
      if (sls) return sls.key;
    }
    const exact = normalized.find(item => hints.some(hint => item.low === hint));
    if (exact) return exact.key;
    if (type === 'driver') {
      const nameColumn = normalized.find(item => /driver\s*name|nome.*motorista|motorista.*nome/.test(item.low));
      if (nameColumn) return nameColumn.key;
      const generic = normalized.find(item => item.low.includes('driver') && !item.low.includes('id'));
      if (generic) return generic.key;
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
    if (!state.rows.length) return 0;
    return state.rows.filter(row => clean(value(row, type))).length;
  }

  function columnIssues() {
    const missing = requiredColumns.filter(type => !state.columns[type]);
    const lowCoverage = requiredColumns.filter(type => state.columns[type] && columnCompleteness(type) < Math.max(1, state.rows.length * .65));
    return { missing, lowCoverage };
  }

  function qualityStats() {
    const total = state.rows.length || 0;
    const missingCep = state.rows.filter(row => !cepOf(row)).length;
    const unmappedCep = state.rows.filter(row => {
      const cep = cepOf(row);
      return cep && !cepEntry(cep) && (!raw(row, 'city') || !raw(row, 'bairro'));
    }).length;
    const missingTracking = state.rows.filter(row => !raw(row, 'tracking')).length;
    const missingDriver = state.rows.filter(row => value(row, 'driver') === 'Sem driver').length;
    return { total, missingCep, unmappedCep, missingTracking, missingDriver };
  }

  function collectIssues() {
    if (!state.rows.length) {
      state.issues = [];
      return state.issues;
    }
    const issues = [];
    const trackingCounts = new Map();
    state.rows.forEach(row => {
      const tracking = value(row, 'tracking');
      if (tracking && tracking !== 'Sem tracking') bump(trackingCounts, tracking);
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

      if (!raw(row, 'tracking')) {
        issues.push({ type: 'Tracking vazio', title: tracking, detail: `Arquivo: ${row.__file || ''}`, filter: null });
      }
      if (trackingCounts.get(tracking) > 1) {
        issues.push({ type: 'Tracking duplicado', title: tracking, detail: `${trackingCounts.get(tracking)} ocorrências encontradas`, filter: { tracking } });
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
    els.qualityBadge.classList.toggle('hidden', !state.rows.length);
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
    els.columnBadge.classList.toggle('hidden', !state.rows.length || issueCount === 0);

    if (!state.rows.length) {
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
      ['Registros', qs.total],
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

  function clearFilters() {
    state.filters = { status: '', city: '', driver: '', scope: '' };
  }

  function raw(row, type) {
    const key = state.columns[type];
    return clean((key ? row[key] : '') || row[type] || '');
  }

  function driverIdOf(row) {
    const explicit = driverIdKey(raw(row, 'driverId'));
    if (explicit) return explicit;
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
      get city() { return record?.city || value(row, 'city'); },
      known: Boolean(record)
    };
  }

  function hasDriverAssignment(row) {
    const info = driverInfo(row);
    return Boolean(info.id || (info.name && info.name !== 'Sem driver'));
  }

  function cepOf(row) {
    return packageCep(raw(row, 'cep'));
  }

  function packageCep(value) {
    const code = normalizeCepDigits(value);
    return code === '00000000' ? '' : code;
  }

  // As linhas originais ficam intactas; trocar mapa ou cadastro invalida o resultado.
  function locationOf(row) {
    const registry = state.trackingLocationRegistry;
    const manual = state.manualCepRegistry;
    const cached = locations.get(row);
    if (cached && cached.registry === registry && cached.manual === manual && cached.columns === state.columns) return cached;
    const cep = cepOf(row);
    const shared = sharedCeps.has(cep);
    const override = activeManualCep(cep);
    const mapped = cepMap[cep];
    const tracked = registry[trackingLocationKey(raw(row, 'tracking'))];
    const originalCity = raw(row, 'city');
    const stale = obsoleteCity(cep, originalCity);
    const sourceCity = stale ? '' : originalCity, sourceBairro = stale ? '' : raw(row, 'bairro');
    const trackedCity = hasLocationValue(tracked?.city, 'Sem cidade') && tracked.city;
    const trackedBairro = hasLocationValue(tracked?.bairro, 'Sem bairro') && tracked.bairro;
    const preferTracking = shared || row.__txfDamage;
    const city = (preferTracking && trackedCity) || (hasLocationValue(sourceCity, 'Sem cidade') && sourceCity) || trackedCity;
    const bairro = (preferTracking && trackedBairro) || (hasLocationValue(sourceBairro, 'Sem bairro') && sourceBairro) || trackedBairro;
    const chosenCity=(shared && city) || override?.cidade || city || mapped?.cidade || 'Sem cidade';
    const manualLabel = /^CEP GERAL\b/i.test(override?.bairro || '') ? '' : override?.bairro;
    const chosenLabel=(shared && bairro) || manualLabel || bairro || (!shared && mapped?.bairro) || '';
    const result = {registry,manual,columns:state.columns,...displayLocation(chosenCity,chosenLabel,mapped?.cidade)};
    locations.set(row, result);
    return result;
  }

  function value(row, type) {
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

  function statusOf(row) {
    if (row.__txfStatusOverride) return normalizeStatus(row.__txfStatusOverride);
    return normalizeStatus(value(row, 'status') || row.__sheet || row.__file);
  }

  function groupKey(parts) {
    return parts.map(part => clean(part).replaceAll('|', '/')).join('|');
  }

  function bump(map, key, amount = 1) {
    map.set(key, (map.get(key) || 0) + amount);
  }

  function isOtherStatus(status) {
    const normalized = normalizeStatus(status);
    const primaryStatuses = new Set([
      'Delivered',
      'Delivering',
      'Hub_Received',
      'Return_Hub_Received',
      'Hub_Assigned',
      'Hub_Assigning',
      'SOC_LHTransported',
      'OnHold',
      'Avaria',
      '(vazio)'
    ]);
    return !primaryStatuses.has(normalized);
  }

  function rowMatches(row, filter) {
    const status = filter.kind && filter.kind !== 'all' ? statusOf(row) : '';
    if (filter.tracking && value(row, 'tracking') !== filter.tracking) return false;
    if (filter.kind === 'notDelivered' && status === 'Delivered') return false;
    if (filter.kind === 'Hub_Received' && !isReceived(status)) return false;
    if (filter.kind === 'Hub_Assigned' && !isAssigned(status)) return false;
    if (filter.kind === 'Avaria' && !isDamageRow(row)) return false;
    if (filter.kind === 'Other' && !isOtherStatus(status)) return false;
    if (filter.kind && !['all', 'notDelivered', 'Hub_Received', 'Hub_Assigned', 'Avaria', 'Other'].includes(filter.kind) && status !== filter.kind) return false;
    if (filter.city && value(row, 'city') !== filter.city) return false;
    if (filter.bairro && value(row, 'bairro') !== filter.bairro) return false;
    if (filter.driver && value(row, 'driver') !== filter.driver) return false;
    if (filter.missingDriver && hasDriverAssignment(row)) return false;
    return true;
  }

  function filteredRows(filter) {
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
    const status = state.filters.status ? statusOf(row) : '';
    const city = state.filters.city || state.filters.scope ? value(row, 'city') : '';
    if (state.filters.status === 'notDelivered' && status === 'Delivered') return false;
    if (state.filters.status && state.filters.status !== 'notDelivered' && status !== state.filters.status) return false;
    if (state.filters.city && city !== state.filters.city) return false;
    if (state.filters.driver && value(row, 'driver') !== state.filters.driver) return false;
    if (state.filters.scope === 'teixeira' && !isTeixeiraCity(city)) return false;
    if (state.filters.scope === 'interior' && !isInteriorScopeCity(city)) return false;
    return true;
  }

  function monitorFilterMatches(row) {
    const city = state.filters.city || state.filters.scope ? value(row, 'city') : '';
    if (state.filters.city && city !== state.filters.city) return false;
    if (state.filters.driver && value(row, 'driver') !== state.filters.driver) return false;
    if (state.filters.scope === 'teixeira' && !isTeixeiraCity(city)) return false;
    if (state.filters.scope === 'interior' && !isInteriorScopeCity(city)) return false;
    return true;
  }

  function visibleRows() {
    return state.rows.filter(globalFilterMatches);
  }

  function rowsByRegion(region) {
    return state.rows.filter(row => statusOf(row) !== 'Delivered' && regionOf(value(row, 'city')) === region);
  }

  function statusPill(status) {
    const key = statusConfig[status] ? status : 'Other';
    return `<span class="status-pill ${statusConfig[key].className}">${html(statusConfig[key].label || status)}</span>`;
  }

  function displayStatusOf(row) {
    if (isDamageRow(row)) return 'Avaria';
    if (isAvulsoRow(row)) return 'Avulso';
    return statusOf(row);
  }

  function summarize() {
    return summarizeRows(visibleRows());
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
      other: 0,
      damage: 0,
      avulsos: avulsoEntries().length,
      byReceived: new Map(),
      byAssigned: new Map(),
      byAssignedCity: new Map(),
      byAssignedDriver: new Map(),
      byAssignedNoDriver: new Map(),
      byCityStatus: new Map(),
      byCity: new Map(),
      byDeliveredCity: new Map(),
      byCityPending: new Map(),
      byRegion: new Map(),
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
      if (status === 'OnHold') stats.hold += 1;
      if (isOtherStatus(status)) stats.other += 1;
      if (isReceived(status)) {
        stats.received += 1;
        bump(stats.byReceived, cityBairro);
      }
      if (isAssigned(status)) {
        stats.assigned += 1;
        bump(stats.byAssigned, cityBairro);
        bump(stats.byAssignedCity, city);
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

    state.stats = stats;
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

  function renderKpis(stats) {
    const items = [
      ['Total', stats.total, 'Todos os pacotes', 'all'],
      ['Delivered', stats.delivered, percent(stats.delivered, stats.total), 'Delivered'],
      ['Received', stats.received, 'Aguardando avanço', 'Hub_Received'],
      ['Hub Atribuído', stats.assigned, 'Rota já atribuída', 'Hub_Assigned'],
      ['Delivering', stats.delivering, 'Em rota', 'Delivering'],
      ['SOC LH', stats.socLH, 'Transportado no line haul', 'SOC_LHTransported'],
      ['OnHold', stats.hold, percent(stats.hold, stats.total), 'OnHold'],
      ['Outros', stats.other, 'Status fora do padrão', 'Other'],
      ['Avarias', stats.damage, 'BRs com avaria no dia', 'Avaria'],
      ['Avulsos', stats.avulsos, 'BRs avulsas cadastradas', { view: 'avulsos' }]
    ];
    els.kpis.innerHTML = items.map(([label, qty, hint, action]) => `
      <article class="kpi">
        <button type="button" ${typeof action === 'object' ? `data-view-jump="${html(action.view)}"` : `data-filter="${html(action)}"`}>
          <span>${html(label)}</span>
          <strong>${number(qty)}</strong>
          <small>${html(hint)}</small>
        </button>
      </article>
    `).join('');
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
      `Hub Atribuído: ${number(stats.assigned)}`,
      `Delivering: ${number(stats.delivering)}`,
      `SOC LH: ${number(stats.socLH)}`,
      `OnHold: ${number(stats.hold)}`,
      `Ritmo sugerido: ${number(perHour)} ${plural(perHour, 'pacote/hora', 'pacotes/hora')} por ${number(hoursLeft)} ${plural(hoursLeft, 'hora operacional restante', 'horas operacionais restantes')}`,
      '',
      'Prioridade: tratar OnHold, Received e Hub Atribuído nas cidades com maior volume.',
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
      ['Hub Atribuído', stats.assigned, 'Rota já atribuída no hub', 'normal', 'Hub_Assigned'],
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
      Hub_Assigned: 'Hub Atribuído',
      OnHold: 'OnHold',
      Avaria: 'Avarias do dia'
    }[kind] || `Detalhes: ${kind}`;
  }

  function renderCityRadar(stats) {
    renderCityBars(els.cityRadar, stats.byDeliveredCity, 'Delivered', 'Nenhuma BR entregue identificada por cidade.');
    renderCityBars(els.assignedRadar, stats.byAssignedCity, 'Hub_Assigned', 'Nenhuma BR em Hub Atribuído.');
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
      return `${region.name}: ${number(region.pending)} pendentes | OnHold ${number(region.hold)} | Received ${number(region.received)} | Hub Atribuído ${number(region.assigned)} | Top: ${topCities.map(([city, qty]) => `${city} (${number(qty)})`).join(', ')}`;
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
            <span><b>${number(region.assigned)}</b>Hub Atribuído</span>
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

  function renderManager(stats) {
    const snapshot = createSnapshot(stats);
    const previous = previousSnapshot();
    const actionItems = buildActionItems(stats, snapshot);
    state.actionPlanText = actionItems.map((item, index) => `${index + 1}. ${item.title} - ${item.detail}`).join('\n');
    state.managerText = buildManagerText(snapshot, previous, actionItems, stats);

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

  function refreshManagerSummaryNow(options = {}) {
    applyTreatmentRegistryToRows();
    if (!state.rows.length || !els.managerSummary) return;
    const stats = options.recalculateStats ? summarize() : (state.stats || summarize());
    const snapshot = createSnapshot(stats);
    const previous = previousSnapshot();
    const actionItems = buildActionItems(stats, snapshot);
    state.actionPlanText = actionItems.map((item, index) => `${index + 1}. ${item.title} - ${item.detail}`).join('\n');
    state.managerText = buildManagerText(snapshot, previous, actionItems, stats);
    els.managerSummary.value = state.managerText;
  }

  function scheduleManagerSummaryRefresh(delay = 180, options = {}) {
    if (!state.rows.length) return;
    window.clearTimeout(managerRefreshTimer);
    managerRefreshTimer = window.setTimeout(() => {
      managerRefreshTimer = null;
      refreshManagerSummaryNow(options);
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
        title: `Conferir Hub Atribuído (${number(stats.assigned)})`,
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

  function buildManagerText(snapshot, previous, actionItems, stats) {
    const rows = visibleRows();
    const assignedGroups = managerAssignedGroups(rows);
    const deliveringGroups = managerDeliveringGroups(rows);
    const onHoldGroups = managerOnHoldDriverGroups(rows);

    const assignedText = assignedGroups.length
      ? assignedGroups.map((item, index) => `${index + 1}. ${item.label} — ${number(item.qty)} ${plural(item.qty, 'BR', 'BRs')}`).join('\n')
      : 'Sem BR em Hub Atribuído no momento.';

    const deliveringText = deliveringGroups.length
      ? deliveringGroups.map((item, index) => `${index + 1}. ${item.label} — ${number(item.qty)} ${plural(item.qty, 'BR', 'BRs')}`).join('\n')
      : 'Sem BR em Delivering no momento.';

    const onHoldText = onHoldGroups.length
      ? onHoldGroups.map((item, index) => `${index + 1}. ${item.driver} — ${number(item.qty)} ${plural(item.qty, 'BR', 'BRs')}`).join('\n')
      : 'Sem BR em OnHold no momento.';

    const managerDate = new Date(snapshot.date);
    const managerDateText = managerDate.toLocaleDateString('pt-BR');
    const managerTimeText = managerDate.toLocaleTimeString('pt-BR');

    return [
      `📊 EXPECTATIVA DO DIA — ${managerDateText}`,
      `🕒 Atualizado às ${managerTimeText}`,
      '',
      '🎯 INDICADORES OPERACIONAIS',
      `🧭 Hub Atribuído: ${number(snapshot.assigned)} ${plural(snapshot.assigned, 'BR', 'BRs')}`,
      `🚚 Delivering: ${number(snapshot.delivering)} ${plural(snapshot.delivering, 'BR', 'BRs')}`,
      `⛔ OnHold: ${number(snapshot.hold)} ${plural(snapshot.hold, 'BR', 'BRs')}`,
      '',
      '🧭 HUB ATRIBUÍDO — CIDADE/LOCALIDADE E QTD',
      assignedText,
      '',
      '🚚 DELIVERING — CIDADE/LOCALIDADE E QTD',
      deliveringText,
      '',
      '⛔ ONHOLD — POR ENTREGADOR',
      onHoldText
    ].join('\n');
  }

  function managerReceivedGroups(rows) {
    const groups = new Map();
    rows.filter(row => isReceived(statusOf(row))).forEach(row => {
      const city = value(row, 'city');
      const bairro = value(row, 'bairro');
      const key = groupKey([city, bairro]);
      if (!groups.has(key)) groups.set(key, { city, bairro, qty: 0, treatments: new Map() });
      const data = groups.get(key);
      data.qty += 1;
      const treatment = clean(treatmentOrActionOf(row, 'Sem tratativa registrada'));
      data.treatments.set(treatment, (data.treatments.get(treatment) || 0) + 1);
    });
    return Array.from(groups.values())
      .map(item => ({ ...item, treatment: formatGroupTreatments(item.treatments) }))
      .sort((a, b) => b.qty - a.qty || a.city.localeCompare(b.city, 'pt-BR') || a.bairro.localeCompare(b.bairro, 'pt-BR'));
  }

  function normalizeManagerGroupValue(value) {
    return removeAccents(clean(value)).toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();
  }

  function managerNeighborhoodException(cityKey, bairroKey) {
    if (cityKey === 'teixeira de freitas') return '';
    if (cityKey === 'caravelas') {
      if (bairroKey.includes('rancho alegre')) return 'Rancho Alegre';
      if (bairroKey.includes('juerana')) return 'Juerana';
      if (bairroKey.includes('taquari')) return 'Taquari';
      if (bairroKey.includes('barcelona')) return 'Santo Antônio / Barcelona';
    }
    if (cityKey === 'medeiros neto') {
      if (bairroKey.includes('nova lidice')) return 'Nova Lídice';
      if (bairroKey.includes('juracitaba')) return 'Juracitaba';
    }
    if (cityKey === 'alcobaca') {
      if (bairroKey.includes('canta galo')) return 'Canta Galo';
      if (bairroKey.includes('sao jose')) return 'São José';
    }
    if (cityKey === 'nova vicosa') {
      if (bairroKey.includes('argolo')) return 'Argolo';
      if (bairroKey.includes('helvecia')) return 'Helvécia';
    }
    if (cityKey === 'mucuri' && bairroKey.includes('itabata')) return 'Itabatã';
    if (cityKey === 'prado' && bairroKey.includes('guarani')) return 'Guarani';
    return '';
  }

  function managerCityNeighborhoodGroups(rows, matches) {
    const groups = new Map();
    rows.filter(matches).forEach(row => {
      const city = clean(value(row, 'city')) || 'Sem cidade';
      const bairro = clean(value(row, 'bairro')) || 'Sem bairro';
      const cityKey = normalizeManagerGroupValue(city);
      const bairroKey = normalizeManagerGroupValue(bairro);
      const exception = managerNeighborhoodException(cityKey, bairroKey);
      const keepNeighborhood = cityKey === 'teixeira de freitas' || Boolean(exception);
      const label = keepNeighborhood
        ? `${city} / ${exception || bairro}`
        : city;
      const key = keepNeighborhood
        ? `${cityKey}|detail|${cityKey === 'teixeira de freitas' ? bairroKey : normalizeManagerGroupValue(exception)}`
        : `${cityKey}|city`;
      if (!groups.has(key)) groups.set(key, { label, qty: 0, cityKey });
      groups.get(key).qty += 1;
    });
    return Array.from(groups.values())
      .sort((a, b) => b.qty - a.qty || a.cityKey.localeCompare(b.cityKey, 'pt-BR') || a.label.localeCompare(b.label, 'pt-BR'));
  }

  function managerAssignedGroups(rows) {
    return managerCityNeighborhoodGroups(rows, row => isAssigned(statusOf(row)));
  }

  function managerDeliveringGroups(rows) {
    return managerCityNeighborhoodGroups(rows, row => statusOf(row) === 'Delivering');
  }

  function managerOnHoldDriverGroups(rows) {
    const groups = new Map();
    rows.filter(row => statusOf(row) === 'OnHold').forEach(row => {
      const driver = driverInfo(row);
      const label = driver.id
        ? `${driver.id} - ${driver.name || 'Sem nome'}`
        : (driver.name || value(row, 'driver') || 'Sem entregador');
      const key = low(label);
      if (!groups.has(key)) groups.set(key, { driver: label, qty: 0 });
      groups.get(key).qty += 1;
    });
    return Array.from(groups.values())
      .sort((a, b) => b.qty - a.qty || a.driver.localeCompare(b.driver, 'pt-BR'));
  }


  function managerDamageStatusGroups(rows) {
    const groups = new Map();
    rows.filter(row => isDamageRow(row)).forEach(row => {
      const status = statusOf(row);
      const statusLabel = statusConfig[status]?.label || status || 'Sem status';
      const treatment = clean(treatmentOrActionOf(row, 'Avaria registrada'));
      const key = groupKey([statusLabel, treatment]);
      if (!groups.has(key)) groups.set(key, { status: statusLabel, treatment, qty: 0 });
      groups.get(key).qty += 1;
    });
    return Array.from(groups.values())
      .sort((a, b) => b.qty - a.qty || a.status.localeCompare(b.status, 'pt-BR') || a.treatment.localeCompare(b.treatment, 'pt-BR'));
  }

  function renderComparison(snapshot, previous) {
    const rows = [
      ['Total', snapshot.total, deltaValue(snapshot, previous, 'total')],
      ['Delivered', snapshot.delivered, deltaValue(snapshot, previous, 'delivered')],
      ['Pendentes', snapshot.pending, deltaValue(snapshot, previous, 'pending')],
      ['Received', snapshot.received, deltaValue(snapshot, previous, 'received')],
      ['Hub Atribuído', snapshot.assigned, deltaValue(snapshot, previous, 'assigned')],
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
      { key: 'assigned', label: 'Hub Atribuído' },
      { key: 'socLH', label: 'SOC LH' },
      { key: 'hold', label: 'OnHold' }
    ];
  }

  function renderHistoryInsights() {
    if (!state.history.length) {
      els.historyEvolution.innerHTML = '<p class="muted">Salve ao menos uma importação para acompanhar evolução.</p>';
      els.historyCityChanges.innerHTML = '<p class="muted">Com duas importações, o painel mostra cidades que melhoraram ou pioraram.</p>';
      return;
    }

    const timeline = state.history.slice(0, 8).reverse();
    els.historyEvolution.innerHTML = criticalMetrics().map(metric => {
      const values = timeline.map(item => Number(item[metric.key] || 0));
      const max = Math.max(...values, 1);
      const latest = Number(state.history[0]?.[metric.key] || 0);
      const previous = state.history[1] ? Number(state.history[1][metric.key] || 0) : null;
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

    renderCityChanges(state.history[0], state.history[1]);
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
    renderHistoryInsights();
    if (!state.history.length) {
      els.historyList.innerHTML = '<div class="history-item"><strong>Nenhuma importação salva</strong><span>Aplique o mapeamento de colunas para salvar o primeiro histórico.</span></div>';
      return;
    }
    els.historyList.innerHTML = state.history.map(item => `
      <div class="history-item">
        <span><strong>${new Date(item.date).toLocaleString('pt-BR')}</strong><span>${html(item.files.join(', ') || 'sem nome')}</span></span>
        <span class="history-stat"><b>${number(item.total)}</b><small>Total</small></span>
        <span class="history-stat"><b>${number(item.delivered)}</b><small>Delivered</small></span>
        <span class="history-stat"><b>${number(item.pending)}</b><small>Pendentes</small></span>
        <span class="history-stat"><b>${number(item.received)}</b><small>Received</small></span>
        <span class="history-stat"><b>${number(item.assigned)}</b><small>Hub Atribuído</small></span>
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
    applyAvulsoRegistryToRows();
    applyTreatmentRegistryToRows();
    const rows = receivedMonitorRows();
    const cityOptions = Array.from(new Set(rows.map(row => value(row, 'city'))))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    if (state.receivedMonitor.city && !cityOptions.includes(state.receivedMonitor.city)) {
      state.receivedMonitor.city = '';
    }
    fillSelect(els.receivedCityFilter, [['', 'Todas']], cityOptions.map(item => [item, item]), state.receivedMonitor.city);

    const cityRows = rows.filter(row => !state.receivedMonitor.city || value(row, 'city') === state.receivedMonitor.city);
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
      if (!grouped.has(key)) grouped.set(key, { qty: 0, avulsoQty: 0, treatments: new Map() });
      const data = grouped.get(key);
      data.qty += 1;
      if (isAvulsoRow(row)) data.avulsoQty += 1;
      const treatment = clean(treatmentOrActionOf(row, ''));
      if (treatment) data.treatments.set(treatment, (data.treatments.get(treatment) || 0) + 1);
    });
    const direction = state.receivedMonitor.sort === 'asc' ? 1 : -1;

    els.receivedTable.innerHTML = Array.from(grouped.entries())
      .map(([key, data]) => {
        const [city, bairro] = key.split('|');
        return { city, bairro, qty: data.qty, treatment: formatGroupTreatments(data.treatments, data.avulsoQty) };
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

  function formatGroupTreatments(treatments, avulsoQty = 0) {
    const items = Array.from(treatments.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
    if (avulsoQty > 0) items.unshift(['AVULSO', avulsoQty]);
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
      .join('') || '<tr><td colspan="4">Nenhum Hub Atribuído encontrado.</td></tr>';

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
    `).join('') || '<p class="muted">Nenhuma BR em Hub Atribuído encontrada.</p>';
  }

  function socLhMonitorRows() {
    return state.rows.filter(row => monitorFilterMatches(row) && isSocLH(statusOf(row)));
  }

  function renderSocLhMonitor() {
    applyTreatmentRegistryToRows();
    const rows = socLhMonitorRows();
    const cityOptions = Array.from(new Set(rows.map(row => value(row, 'city'))))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    if (state.socLhMonitor.city && !cityOptions.includes(state.socLhMonitor.city)) {
      state.socLhMonitor.city = '';
    }
    fillSelect(els.socLhCityFilter, [['', 'Todas']], cityOptions.map(item => [item, item]), state.socLhMonitor.city);

    const cityRows = rows.filter(row => !state.socLhMonitor.city || value(row, 'city') === state.socLhMonitor.city);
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

  function renderTables(stats) {
    const active = activeViewId();
    if (active === 'received') renderReceivedMonitor();
    else if (active === 'assigned') renderAssignedMonitor();
    else if (active === 'soc-lh') renderSocLhMonitor();
    else if (active === 'on-hold') renderOnHoldMonitor();
    else if (active === 'cities') {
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
    } else if (active === 'drivers') {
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
  }

  function displayLocation(city,label,postalCity) {
    const loc=window.TxfGeo?.separate(city,label,postalCity);
    const district=loc?.district || '';
    const neighborhood=loc?.bairro || (!district && label) || '';
    // Keep district context in legacy two-column tables and copy/export formats.
    return {city:loc?.city || city,district,neighborhood,
      bairro:[district,neighborhood].filter(Boolean).join(' / ') || 'Sem bairro'};
  }
  function cepLookup(cep) {
    const digits = normalizeCepDigits(cep);
    const mapped = cepEntry(digits) || {};
    return {
      cep: digits,
      ...displayLocation(mapped.cidade || 'Sem cidade',
        (sharedCeps.has(digits) ? activeManualCep(digits)?.bairro : mapped.bairro) || '',cepMap[digits]?.cidade)
    };
  }

  function findDamageSourceRow(tracking) {
    const key = trackingKey(tracking);
    if (!key) return null;
    return state.rows.find(row => trackingKey(value(row, 'tracking')) === key && row.__file !== 'Avaria manual')
      || state.rows.find(row => trackingKey(value(row, 'tracking')) === key)
      || null;
  }

  function damageLookupFromTracking(tracking) {
    const row = findDamageSourceRow(tracking);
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

  function markDamageTracking(tracking, treatment) {
    const lookup = damageLookupFromTracking(tracking);
    if (!lookup) return { tracking, ok: false };
    const registryItem = registerDamage(tracking, lookup, treatment);
    const existingRows = state.rows.filter(row => trackingKey(value(row, 'tracking')) === trackingKey(tracking));

    if (existingRows.length) {
      existingRows.forEach(row => {
        row.__txfDamage = '1';
        row.__txfDamageCreatedAt = registryItem.createdAt;
        row.__txfTratativa = treatment;
        if (!raw(row, 'cep')) row.cep = lookup.cep;
        if (!raw(row, 'city')) row.city = lookup.city;
        if (!raw(row, 'bairro')) row.bairro = lookup.bairro;
        locations.delete(row);
      });
    } else {
      const row = {
        tracking,
        status: 'Hub_Received',
        cep: lookup.cep,
        city: lookup.city,
        bairro: lookup.bairro,
        driver: 'Avaria',
        __file: 'Avaria manual',
        __sheet: 'Avarias',
        __txfDamage: '1',
        __txfDamageCreatedAt: registryItem.createdAt,
        __txfTratativa: treatment
      };
      state.rows.unshift(row);
    }
    return { tracking, ok: true };
  }

  function addDamageEntry() {
    const trackings = parseDamageTrackings();
    const treatment = clean(els.damageTreatment.value) || 'Avaria registrada';

    if (!trackings.length) {
      alert('Informe ao menos uma BR de avaria.');
      els.damageTracking.focus();
      return;
    }

    const results = trackings.map(tracking => markDamageTracking(tracking, treatment));
    const added = results.filter(item => item.ok);
    const missing = results.filter(item => !item.ok);

    if (!added.length) {
      alert('Nenhuma BR foi encontrada na planilha importada. Importe a planilha atualizada ou confira as BRs digitadas.');
      els.damageTracking.focus();
      return;
    }
    ensureRowIds();
    if (!state.importFiles.includes('Avarias manuais')) state.importFiles.push('Avarias manuais');
    if (!state.headers.length) {
      state.headers = ['tracking', 'status', 'cep', 'city', 'bairro', 'driver'];
      state.detectedColumns = { tracking: 'tracking', status: 'status', cep: 'cep', city: 'city', bairro: 'bairro', driver: 'driver' };
      state.columns = { ...state.detectedColumns };
    }
    els.damageForm.reset();
    updateDamagePreview();
    renderAll();
    saveCloudState();
    if (missing.length) {
      alert(`${number(added.length)} avaria(s) adicionada(s). ${number(missing.length)} BR(s) não encontrada(s): ${missing.map(item => item.tracking).join(', ')}`);
    }
  }

  function removeDamageEntry(rowId) {
    const row = state.rows.find(item => item.__txfRowId === rowId);
    if (!row || !confirm(`Remover a avaria ${value(row, 'tracking')}?`)) return;
    const key = trackingKey(value(row, 'tracking'));
    delete state.damageRegistry[key];
    state.rows.forEach(item => {
      if (trackingKey(value(item, 'tracking')) !== key) return;
      delete item.__txfDamage;
      delete item.__txfDamageCreatedAt;
      if (item.__file === 'Avaria manual') return;
      delete item.__txfTratativa;
    });
    state.rows = state.rows.filter(item => !(trackingKey(value(item, 'tracking')) === key && item.__file === 'Avaria manual'));
    renderAll();
    saveCloudState();
  }

  function renderDamageView() {
    const rows = damageRows();
    const receivedDamage = rows.filter(row => isReceived(statusOf(row))).length;
    const byCity = new Map();
    rows.forEach(row => bump(byCity, value(row, 'city')));
    const topCity = Array.from(byCity.entries()).sort((a, b) => b[1] - a[1])[0];
    els.damageStats.innerHTML = `
      <span><b>${number(receivedDamage)}</b><small>Avarias em Received</small></span>
      <span><b>${topCity ? html(topCity[0]) : '-'}</b><small>Top cidade</small></span>
      <span><b>${number(rows.filter(row => !cepEntry(cepOf(row))).length)}</b><small>CEPs sem mapa</small></span>
    `;
    els.damageTable.innerHTML = rows.map(row => `
      <tr>
        <td>${html(value(row, 'tracking'))}</td>
        <td>${html(cepOf(row))}</td>
        <td>${html(value(row, 'city'))}</td>
        <td>${html(value(row, 'bairro'))}</td>
        <td>${statusPill(displayStatusOf(row))}</td>
        <td>${html(latestTreatmentOf(row, ''))}</td>
        <td><button class="mini-button danger" data-remove-damage="${html(row.__txfRowId)}">Remover</button></td>
      </tr>
    `).join('') || '<tr><td colspan="7">Nenhuma avaria cadastrada.</td></tr>';
  }

  function setAvulsoMessage(message, type = '') {
    if (!els.avulsoMessage) return;
    els.avulsoMessage.textContent = message;
    els.avulsoMessage.className = type ? `muted ${type}` : 'muted';
  }

  function updateAvulsoPreview() {
    const tracking = clean(els.avulsoTracking.value);
    if (!tracking) {
      els.avulsoCepPreview.textContent = 'Digite a BR';
      els.avulsoCityPreview.textContent = 'Digite a BR';
      els.avulsoBairroPreview.textContent = 'Digite a BR';
      return;
    }
    const lookup = damageLookupFromTracking(tracking);
    if (!lookup) {
      els.avulsoCepPreview.textContent = 'BR não encontrada';
      els.avulsoCityPreview.textContent = 'Importe a planilha';
      els.avulsoBairroPreview.textContent = 'ou confira a BR';
      return;
    }
    els.avulsoCepPreview.textContent = lookup.cep || 'Sem CEP';
    els.avulsoCityPreview.textContent = lookup.city || 'Sem cidade';
    els.avulsoBairroPreview.textContent = lookup.bairro || 'Sem bairro';
  }

  function parseAvulsoTrackings() {
    const single = clean(els.avulsoTracking.value);
    const bulk = clean(els.avulsoBulkTrackings.value);
    return Array.from(new Set([single, ...bulk.split(/[\s,;]+/)]
      .map(item => clean(item).toUpperCase())
      .filter(item => item && item !== 'SEM TRACKING')));
  }

  function markAvulsoTracking(tracking) {
    const lookup = damageLookupFromTracking(tracking);
    if (!lookup) return { tracking, ok: false };
    const key = trackingKey(tracking);
    const existing = state.avulsoRegistry[key];
    if (existing && !existing.deleted) return { tracking, ok: true, duplicate: true };

    const now = new Date(Math.max(Date.now(), registryDateMs(existing?.updatedAt) + 1)).toISOString();
    state.avulsoRegistry[key] = {
      tracking: value(lookup.row, 'tracking') || tracking,
      cep: lookup.cep || '',
      city: lookup.city || '',
      bairro: lookup.bairro || '',
      createdAt: now,
      updatedAt: now,
      deleted: false
    };
    state.rows.forEach(row => {
      if (trackingKey(value(row, 'tracking')) !== key) return;
      row.__txfAvulso = '1';
      row.__txfAvulsoCreatedAt = now;
    });
    return { tracking, ok: true, duplicate: false };
  }

  function addAvulsoEntries(event) {
    event.preventDefault();
    const trackings = parseAvulsoTrackings();
    if (!trackings.length) {
      setAvulsoMessage('Informe ao menos uma BR.', 'warn');
      els.avulsoTracking.focus();
      return;
    }

    const results = trackings.map(markAvulsoTracking);
    const added = results.filter(item => item.ok && !item.duplicate);
    const duplicates = results.filter(item => item.duplicate);
    const missing = results.filter(item => !item.ok);
    if (added.length) {
      persistAvulsoRegistry();
      els.avulsoForm.reset();
      updateAvulsoPreview();
      renderAll();
      scheduleCloudSave(350);
    } else {
      renderAvulsoView();
    }

    const parts = [];
    if (added.length) parts.push(`${number(added.length)} ${plural(added.length, 'BR adicionada', 'BRs adicionadas')}`);
    if (duplicates.length) parts.push(`${number(duplicates.length)} ${plural(duplicates.length, 'já cadastrada', 'já cadastradas')}`);
    if (missing.length) parts.push(`${number(missing.length)} ${plural(missing.length, 'não encontrada', 'não encontradas')} na expectativa: ${missing.map(item => item.tracking).join(', ')}`);
    setAvulsoMessage(`${parts.join('; ')}.`, missing.length && !added.length ? 'warn' : '');
  }

  function removeAvulsoEntries(trackings, fromForm = false) {
    const requested = new Set(trackings.map(trackingKey).filter(Boolean));
    if (!requested.size) {
      setAvulsoMessage('Informe ao menos uma BR para remover dos avulsos.', 'warn');
      els.avulsoTracking.focus();
      return;
    }
    const selected = new Set([...requested].filter(key =>
      Object.hasOwn(state.avulsoRegistry, key) && !state.avulsoRegistry[key].deleted));
    if (!selected.size) {
      setAvulsoMessage('Nenhuma das BRs informadas está cadastrada como avulsa.', 'warn');
      return;
    }
    const alvo = selected.size === 1 ? `da BR ${[...selected][0]}` : `de ${number(selected.size)} BRs`;
    if (!window.confirm(`Remover a marca de avulso ${alvo}? Os pacotes permanecem na expectativa.`)) return;
    unmarkAvulsos(selected);
    if (fromForm) {
      els.avulsoForm.reset();
      updateAvulsoPreview();
    }
    const ignored = requested.size - selected.size;
    setAvulsoMessage(`Marca de avulso removida ${alvo}.${ignored ? ` Sem cadastro ativo: ${number(ignored)}.` : ''}`);
  }

  function removeAllAvulsos() {
    const active = new Set(Object.keys(state.avulsoRegistry).filter(key => !state.avulsoRegistry[key].deleted));
    if (!active.size) return;
    const count = `${number(active.size)} ${plural(active.size, 'BR', 'BRs')}`;
    if (!window.confirm(`Remover a marca de avulso de todos os cadastros (${count}), inclusive os que não aparecem na lista atual? A expectativa, os status, as avarias e as tratativas serão mantidos.`)) return;
    unmarkAvulsos(active);
    setAvulsoMessage(`Marca de avulso removida de ${count}. A expectativa foi mantida.`);
  }

  function unmarkAvulsos(selected) {
    const now = Date.now();
    for (const key of selected) {
      const item = state.avulsoRegistry[key];
      state.avulsoRegistry[key] = { ...item, deleted: true,
        updatedAt: new Date(Math.max(now, registryDateMs(item.updatedAt) + 1)).toISOString() };
    }
    state.rows.forEach(row => {
      if (!selected.has(trackingKey(value(row, 'tracking')))) return;
      delete row.__txfAvulso;
      delete row.__txfAvulsoCreatedAt;
    });
    persistAvulsoRegistry();
    renderAll();
    scheduleCloudSave(350);
  }

  function renderAvulsoView() {
    const entries = avulsoEntries();
    els.removeAllAvulsosBtn.disabled = !Object.values(state.avulsoRegistry).some(item => !item.deleted);
    const search = low(els.avulsoSearch?.value || '');
    const visible = search ? entries.filter(item => low([
      item.tracking, item.cep, item.city, item.bairro, item.status
    ].join(' ')).includes(search)) : entries;
    if (els.avulsoCount) {
      els.avulsoCount.textContent = `${number(entries.length)} ${plural(entries.length, 'cadastrada', 'cadastradas')}`;
    }
    setAvulsoMessage(`${number(entries.length)} ${plural(entries.length, 'BR avulsa cadastrada', 'BRs avulsas cadastradas')}.`);
    if (!els.avulsoTable) return;
    els.avulsoTable.innerHTML = visible.map(item => {
      const createdAt = Date.parse(item.createdAt);
      const dateText = Number.isFinite(createdAt) ? new Date(createdAt).toLocaleString('pt-BR') : '-';
      const baseStatus = statusConfig[item.status]
        ? statusPill(item.status)
        : `<span class="status-pill st-other">${html(raw(item.row, 'status') || item.status)}</span>`;
      return `<tr>
        <td>${html(item.tracking)}</td>
        <td>${html(item.cep)}</td>
        <td>${html(item.city)}</td>
        <td>${html(item.bairro)}</td>
        <td>${statusPill('Avulso')}</td>
        <td>${baseStatus}</td>
        <td>${html(dateText)}</td>
        <td><button class="mini-button danger" type="button" data-remove-avulso="${html(item.key)}">Remover</button></td>
      </tr>`;
    }).join('') || `<tr><td colspan="8">${search ? 'Nenhuma BR encontrada.' : 'Nenhuma BR avulsa cadastrada na expectativa atual.'}</td></tr>`;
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
      const city = value(row, 'city');
      const bairro = value(row, 'bairro');
      const key = groupKey([city, bairro]);
      if (!groups.has(key)) groups.set(key, { city, bairro, rows: [] });
      groups.get(key).rows.push(row);
    });
    return Array.from(groups.values())
      .map(group => ({ ...group, stats: routeStatsFor(group.rows) }))
      .sort((a, b) => b.stats.total - a.stats.total || a.city.localeCompare(b.city, 'pt-BR') || a.bairro.localeCompare(b.bairro, 'pt-BR'));
  }

  function renderRouteSummary(stats, selectedCities) {
    const totalLabel = selectedCities.length === 1 ? 'Total da cidade' : 'Total das cidades';
    const cards = [
      [totalLabel, stats.total, 'Pacotes importados do dia'],
      ['Delivered', stats.delivered, `${percent(stats.delivered, stats.total)} finalizado`],
      ['Pendentes', routePending(stats), 'Ainda exigem acompanhamento'],
      ['Received', stats.received, 'No hub ou avaria cadastrada'],
      ['Hub Atribuído', stats.assigned, 'Rota já atribuída'],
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
        <span>Importe a planilha do dia ou selecione uma ou mais cidades.</span>
      </div>
    `;
  }

  function renderRouteCalculator() {
    const rows = state.rows;
    const cityGroups = groupedRouteStats(rows, row => value(row, 'city'));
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
    }).join('') : '<p class="muted">Importe a planilha do dia para listar as cidades.</p>';

    const selectedRows = rows.filter(row => selectedSet.has(value(row, 'city')));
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
          <td><button class="mini-button" data-open='${html(JSON.stringify({ kind: 'all', city: group.city, bairro: group.bairro }))}'>Abrir</button></td>
        </tr>
      `;
    }).join('') : '<tr><td colspan="10">Escolha uma ou mais cidades após importar a planilha.</td></tr>';

    const selectedCityGroups = cityGroups.filter(group => selectedSet.has(group.name));
    els.routeSelectedCities.innerHTML = selectedCityGroups.length ? `
      <div class="route-selected-head">
        <div>
          <strong>Cidades selecionadas</strong>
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
      <div class="route-selected-empty">Nenhuma cidade selecionada.</div>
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
    }).join('') : '<tr><td colspan="10">Nenhuma cidade carregada.</td></tr>';
  }

  function copyRouteSummary() {
    const selectedSet = new Set(state.routeCities || []);
    const city = state.routeCities.length ? state.routeCities.join(', ') : 'Sem cidade selecionada';
    const rows = state.rows.filter(row => selectedSet.has(value(row, 'city')));
    const stats = routeStatsFor(rows);
    const bairros = bairroRouteGroups(rows).slice(0, 20);
    const text = [
      `ROTA - ${city}`,
      `Total: ${number(stats.total)}`,
      `Delivered: ${number(stats.delivered)}`,
      `Pendentes: ${number(routePending(stats))}`,
      `Received: ${number(stats.received)}`,
      `Hub Atribuído: ${number(stats.assigned)}`,
      `Delivering: ${number(stats.delivering)}`,
      `SOC LH: ${number(stats.socLH)}`,
      `OnHold: ${number(stats.hold)}`,
      '',
      'Cidades selecionadas:',
      ...(state.routeCities.length ? state.routeCities.map(item => `- ${item}`) : ['- Nenhuma cidade selecionada']),
      '',
      'Cidade/Bairro:',
      ...(bairros.length ? bairros.map(group => `- ${group.city} / ${group.bairro}: ${number(group.stats.total)} total | ${number(routePending(group.stats))} pendentes`) : ['- Nenhum bairro carregado'])
    ].join('\n');
    navigator.clipboard?.writeText(text);
  }

  const geoPanel = window.TxfGeo?.mount?.({
    state, sharedCeps, raw, cepOf, trackingLocationKey, html, number,
    owner: () => verifiedOwner && currentSession?.user?.id, store: draftStore,
    client: supabaseClient, deadline: withCloudDeadline
  });

  function renderActiveView(viewId, stats) {
    renderPriority(stats);
    switch (viewId) {
      case 'dashboard':
        renderGlobalFilters();
        renderKpis(stats);
        renderGoals(stats);
        renderCityRadar(stats);
        renderOperationMap(stats);
        break;
      case 'columns':
        renderColumnReview();
        break;
      case 'manager':
        renderManager(stats);
        break;
      case 'history':
        renderHistory();
        break;
      case 'quality':
        renderQuality();
        break;
      case 'route':
        renderRouteCalculator();
        break;
      case 'received':
      case 'assigned':
      case 'soc-lh':
      case 'on-hold':
      case 'cities':
      case 'drivers':
        if (viewId === 'cities') {
          renderManualCepRegistry();
          renderTrackingLocationStatus();
          geoPanel?.refresh();
        }
        renderTables(stats);
        break;
      case 'damage':
        renderDamageView();
        break;
      case 'avulsos':
        renderAvulsoView();
        break;
      case 'bipagem':
        renderScanView();
        break;
      case 'search':
        renderSearch();
        break;
    }
  }

  function renderAll(options = {}) {
    const stats = summarize();
    state.stats = stats;
    renderActiveView(options.view || activeViewId(), stats);
    refreshCepCount();
    els.emptyState.classList.toggle('hidden', stats.total > 0);
    els.lastUpdate.textContent = state.importedAt ? new Date(state.importedAt).toLocaleString('pt-BR') : 'Aguardando importação';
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

  const debouncedGlobalSearch = debounce(() => renderSearch(), 160);
  const debouncedModalSearch = debounce(() => renderModalRows(), 160);
  const debouncedDamagePreview = debounce(() => updateDamagePreview(), 140);
  const debouncedAvulsoPreview = debounce(() => updateAvulsoPreview(), 140);

  function setImportBusy(isBusy, message = '') {
    importInProgress = isBusy;
    if (els.fileInput) els.fileInput.disabled = isBusy;
    if (els.dropZone) {
      els.dropZone.classList.toggle('importing', isBusy);
      if (message) els.dropZone.setAttribute('title', message);
      else els.dropZone.removeAttribute('title');
    }
    [els.saveCloudBtn, els.loadCloudBtn].forEach(button => {
      if (button) button.disabled = isBusy;
    });
    if (els.trackingLocationImportBtn) els.trackingLocationImportBtn.disabled = isBusy;
    if (els.trackingLocationFileInput) els.trackingLocationFileInput.disabled = isBusy;
    if (els.scanImportBtn) els.scanImportBtn.disabled = isBusy;
    if (els.scanFileInput) els.scanFileInput.disabled = isBusy;
    if (els.scanJsonApply) els.scanJsonApply.disabled = isBusy;
    if (els.scanJsonDay) els.scanJsonDay.disabled = isBusy;
    if (message) setCloudStatus(message, isBusy ? 'warn' : 'ok');
    if (!isBusy && cloudSavePending && !cloudSaveInProgress && !cloudSaveTimer && cloudRetryAttempt < CLOUD_SAVE_RETRY_DELAYS.length && currentSession?.access_token && supabaseClient) {
      cloudSaveTimer = window.setTimeout(() => saveCloudState(), 900);
    }
  }

  // Also embedded in the import worker. CSV operator names may be UTF-8 or Windows-1252.
  function readScanWorkbook(data, filename) {
    if (!/\.csv$/i.test(filename)) return XLSX.read(data, { type: 'array' });
    const bytes = new Uint8Array(data);
    let text;
    if (bytes[0] === 255 && bytes[1] === 254) text = new TextDecoder('utf-16le').decode(bytes);
    else if (bytes[0] === 254 && bytes[1] === 255) text = new TextDecoder('utf-16be').decode(bytes);
    else {
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
      catch { text = new TextDecoder('windows-1252').decode(bytes); }
    }
    return XLSX.read(text, { type: 'string', raw: true });
  }

  // Keep only the four fields needed for reconciliation. Never transfer the raw backup to the UI or the cloud.
  async function readSanlogEvents(file) {
    if (file.size > 256 * 1024 * 1024) throw new Error('O JSON excede 256 MB. Exporte um relatório menor.');
    const text = await file.text();
    let data;
    try { data = JSON.parse(text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text); }
    catch { throw new Error('JSON inválido. Confira o arquivo exportado pela SanLog.'); }
    if (data?.formato !== 'sanlog-unificado-v1' || !Array.isArray(data.eventos)) {
      throw new Error('Formato incompatível. Selecione um JSON sanlog-unificado-v1 com a lista de eventos.');
    }
    const field = value => typeof value === 'string' ? value.trim() : '';
    const rows = [];
    const optionalHeaders = new Set();
    for (const event of data.eventos) {
      if (event?.kind !== 'eventoDetalhado') continue;
      const day = field(event.diaRelatorio);
      const ms = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day + 'T00:00:00Z') : NaN;
      const valid = Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day;
      const row = { BR: field(event.code), Status: field(event.status), Operador: field(event.operador) || field(event.operator), diaRelatorio: valid ? day : '' };
      if (field(event.time)) { row.Horário = field(event.time); optionalHeaders.add('Horário'); }
      const error = field(event.motivoErro) || field(event.erro), result = field(event.resultado);
      if (error) { row.Erro = error; optionalHeaders.add('Erro'); }
      if (result) { row.Resultado = result; optionalHeaders.add('Resultado'); }
      rows.push(row);
    }
    for (const key of optionalHeaders) for (const row of rows) row[key] ??= '';
    return rows;
  }

  function createImportWorker() {
    if (!window.Worker || !window.Blob || !window.URL) return null;
    const workerCode = `
      let libsReady = false;
      ${readScanWorkbook.toString()}
      ${readSanlogEvents.toString()}
      function postProgress(message) { self.postMessage({ type: 'progress', message }); }
      function cleanText(value) { return String(value ?? '').trim(); }
      function loadLibs(baseUrl, needsZip) {
        if (!libsReady) {
          importScripts(baseUrl + 'vendor/xlsx.full.min.js');
          libsReady = true;
        }
        if (needsZip && typeof JSZip === 'undefined') importScripts(baseUrl + 'vendor/jszip.min.js');
      }
      function importWorkbookRows(buffer, filename, targetRows, scan) {
        const workbook = scan ? readScanWorkbook(buffer, filename) : XLSX.read(buffer, { type: 'array', cellDates: false });
        workbook.SheetNames.forEach(sheetName => {
          const sheet = workbook.Sheets[sheetName];
          const json = XLSX.utils.sheet_to_json(sheet, { defval: '', blankrows: false });
          for (let i = 0; i < json.length; i += 1) {
            targetRows.push({ ...json[i], __file: filename, __sheet: sheetName });
          }
        });
      }
      self.onmessage = async event => {
        const { files, baseUrl, scan } = event.data || {};
        const rows = [];
        try {
          const list = Array.from(files || []);
          if (scan === 'sanlog') {
            self.postMessage({ type: 'done', rows: await readSanlogEvents(list[0]) });
            return;
          }
          const needsZip = list.some(file => cleanText(file.name).toLowerCase().endsWith('.zip'));
          loadLibs(baseUrl, needsZip);
          for (let i = 0; i < list.length; i += 1) {
            const file = list[i];
            const filename = cleanText(file.name);
            postProgress('Importando ' + filename + '...');
            if (filename.toLowerCase().endsWith('.zip')) {
              if (typeof JSZip === 'undefined') throw new Error('Biblioteca ZIP não carregou.');
              const zip = await JSZip.loadAsync(await file.arrayBuffer());
              const entries = Object.values(zip.files).filter(entry => !entry.dir && /\\.(csv|xlsx|xls)$/i.test(entry.name));
              for (const entry of entries) {
                postProgress('Lendo ' + entry.name + '...');
                const data = await entry.async('arraybuffer');
                importWorkbookRows(data, filename + '/' + entry.name, rows, scan);
              }
            } else if (/\\.(csv|xlsx|xls)$/i.test(filename)) {
              const data = await file.arrayBuffer();
              importWorkbookRows(data, filename, rows, scan);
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
      const url = URL.createObjectURL(blob);
      try { return new Worker(url); } finally { URL.revokeObjectURL(url); }
    } catch (error) {
      console.warn('createImportWorker', error);
      return null;
    }
  }

  function importFilesWithWorker(files, scan = false) {
    const worker = createImportWorker();
    if (!worker) return scan === 'sanlog' ? readSanlogEvents(files[0]) : Promise.reject(new Error('Worker indisponível'));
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
      worker.postMessage({ files: Array.from(files), baseUrl, scan });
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

  function validateExpectation(rows) {
    const sheets = new Map(), unique = new Map();
    for (const row of rows) {
      const source = JSON.stringify([row.__file, row.__sheet]);
      if (!sheets.has(source)) sheets.set(source, []);
      sheets.get(source).push(row);
    }
    let repeated = 0;
    for (const group of sheets.values()) {
      const cols = detectColumns(group);
      const headers = Object.keys(group[0]);
      const lat = findLocationColumn(headers, ['latitude','lat']);
      const lon = findLocationColumn(headers, ['longitude','lon','lng']);
      const postal = findLocationColumn(headers, ['postal code','cep']);
      const sheet = clean(group[0].__sheet);
      const namedStatus = statusConfig[normalizeStatus(sheet)] && !['(vazio)', 'Other'].includes(normalizeStatus(sheet)) ? sheet : '';
      if (!cols.tracking || (!cols.status && !namedStatus)) {
        throw new Error(`Falta a coluna de BR ou de status em ${group[0].__file} / ${sheet}. A expectativa anterior foi mantida`);
      }
      for (const row of group) {
        const key = trackingLocationKey(row[cols.tracking]);
        const status = clean(row[cols.status] || namedStatus);
        if (!key || !status) throw new Error(`Há uma linha sem BR ou status em ${group[0].__file} / ${sheet}. A expectativa anterior foi mantida`);
        const prior = unique.get(key);
        if (prior && normalizeStatus(status) !== normalizeStatus(prior.status)) {
          throw new Error(`A BR ${key} tem status divergentes no lote. Confira os arquivos; a expectativa anterior foi mantida`);
        }
        if (prior) repeated++;
        const staged = prior || { ...row, tracking: key, status, __geoPoint:null };
        for (const type of ['city', 'bairro', 'cep', 'driver', 'driverId']) {
          const item = clean(row[cols[type]]);
          if (item && !staged[type]) staged[type] = item;
        }
        if (lat && lon && !staged.__geoPoint && window.TxfGeo) {
          if (!packageCep(staged.cep) && postal) staged.cep=clean(row[postal]);
          staged.__geoPoint=window.TxfGeo.point(packageCep(staged.cep),row[lat],row[lon]);
        }
        if (!prior) unique.set(key, staged);
      }
    }
    return { rows: [...unique.values()], repeated };
  }

  async function handleFiles(files) {
    if (!files || !files.length) return;
    if (importInProgress) {
      setCloudStatus('Importação: aguarde o arquivo atual terminar antes de iniciar outra importação.', 'warn');
      return;
    }
    const selectedFiles = Array.from(files);
    if (typeof XLSX === 'undefined' && !window.Worker) {
      alert('A biblioteca XLSX não carregou. Abra com internet ativa para importar planilhas.');
      return;
    }

    const started = Date.now(), generation = sessionGeneration;
    setImportBusy(true, 'Importação: preparando arquivo...');
    await nextFrame();

    try {
      let allRows = [];
      try {
        allRows = await importFilesWithWorker(selectedFiles);
      } catch (workerError) {
        console.warn('importFilesWithWorker fallback', workerError);
        if (typeof XLSX === 'undefined') throw workerError;
        setCloudStatus('Importação: usando modo compatível...', 'warn');
        allRows = await importFilesFallback(selectedFiles);
      }

      if (!allRows.length) {
        alert('Nenhuma planilha válida foi encontrada. Envie CSV, XLSX, XLS ou um ZIP com esses arquivos.');
        return;
      }

      const staged = validateExpectation(allRows);
      if (generation !== sessionGeneration) return;
      allRows = staged.rows;
      if (state.rows.length >= 1000 && allRows.length < state.rows.length / 2 &&
          trackingDay(state.importedAt) === trackingDay(new Date().toISOString()) &&
          !window.confirm(`A nova expectativa tem ${number(allRows.length)} BRs; a atual tem ${number(state.rows.length)}. Substituir mesmo assim?`)) {
        setCloudStatus('Importação cancelada. A expectativa anterior foi mantida.', 'warn');
        return;
      }
      captureTreatmentRegistryFromRows();
      setCloudStatus(`Importação: ${number(allRows.length)} pacotes únicos. Montando dashboard...`, 'warn');
      await nextFrame();

      if (generation !== sessionGeneration) return;
      state.currentRows = [];
      state.modalVisibleRows = [];
      state.currentFilter = null;
      if (els.modal?.open) els.modal.close();
      if (els.modalRows) els.modalRows.textContent = '';
      geoPanel?.clearRows();
      state.rows = allRows;
      state.importId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      resetScanResult();
      state.importedAt = new Date().toISOString();
      state.importFiles = selectedFiles.map(file => file.name);
      state.routeCities = [];
      state.routeCity = '';
      state.routeSelectionTouched = false;
      ensureRowIds();
      geoPanel?.rememberAreas();
      clearFilters();
      state.headers = detectHeaders(allRows);
      state.detectedColumns = detectColumns(allRows);
      for (const type of Object.keys(columnHints)) {
        if (state.headers.includes(type)) state.detectedColumns[type] = type;
      }
      state.columns = { ...state.detectedColumns };
      reapplyDayMap();
      geoPanel?.update();
      setCloudStatus('Importação: aplicando tratativas locais...', 'warn');
      applyDamageRegistryToRows();
      applyAvulsoRegistryToRows();
      applyTreatmentRegistryToRows();
      const matchedScans = matchWaitingScans();
      await nextFrame();
      if (generation !== sessionGeneration) return;
      renderAll({ view: 'dashboard' });
      importDuration = ' Importação local: ' + ((Date.now() - started) / 1000).toFixed(1).replace('.', ',') + ' s.';
      saveCurrentImport(state.stats);
      setView('dashboard', { skipRender: true });
      setCloudStatus(`Importação concluída: ${number(allRows.length)} pacotes únicos${staged.repeated ? `; ${number(staged.repeated)} linha(s) repetida(s) consolidada(s)` : ''}.${matchedScans ? ` Bipagens do dia vinculadas: ${number(matchedScans)}.` : ''} Salvando na nuvem...`, 'ok');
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

  async function importExpectationFile(file, targetRows, scan = false) {
    const filename = clean(file.name);
    if (filename.toLowerCase().endsWith('.zip')) {
      if (typeof JSZip === 'undefined') {
        if (scan) throw new Error('Biblioteca ZIP indisponível.');
        alert('A biblioteca ZIP não carregou. Confira se vendor/jszip.min.js foi publicado junto com o dashboard.');
        return;
      }
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const entries = Object.values(zip.files)
        .filter(entry => !entry.dir && /\.(csv|xlsx|xls)$/i.test(entry.name));
      for (const entry of entries) {
        const data = await entry.async('arraybuffer');
        importWorkbookRows(data, `${filename}/${entry.name}`, targetRows, scan);
      }
      return;
    }
    if (!/\.(csv|xlsx|xls)$/i.test(filename)) return;
    const data = await file.arrayBuffer();
    importWorkbookRows(data, filename, targetRows, scan);
  }

  function importWorkbookRows(data, filename, targetRows, scan = false) {
    const workbook = scan ? readScanWorkbook(data, filename) : XLSX.read(data, { type: 'array' });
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
      at: '',
      driver: '',
      sort: 'default'
    };
    state.modalRenderLimit = 300;
    state.modalRenderSignature = '';
    if (els.modalSearch) els.modalSearch.value = '';
    if (els.modalStatusFilter) els.modalStatusFilter.value = '';
    if (els.modalCityFilter) els.modalCityFilter.value = '';
    if (els.modalBairroFilter) els.modalBairroFilter.value = '';
    if (els.modalDriverFilter) els.modalDriverFilter.value = '';
    if (els.modalSortFilter) els.modalSortFilter.value = 'default';
  }

  function modalOptionList(rows, getter) {
    return Array.from(new Set(rows.map(getter))).filter(Boolean)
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
    if (!query && !filters.status && !filters.city && !filters.bairro && !filters.driver && (!filters.sort || filters.sort === 'default')) return state.currentRows || [];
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

  function renderModalRows() {
    renderModalHeader();
    const filterSignature = JSON.stringify(state.modalFilters || {});
    if (state.modalRenderSignature !== filterSignature) {
      state.modalRenderSignature = filterSignature;
      state.modalRenderLimit = 300;
    }
    const filteredRows = filteredModalRows();
    state.modalVisibleRows = filteredRows;
    const rows = filteredRows.slice(0, state.modalRenderLimit);
    const actionable = isReceivedActionModal();
    const damageDetail = isDamageDetailModal();
    const renderedRows = rows.map(row => {
      if (actionable) return renderReceivedActionRow(row);
      if (damageDetail) return renderDamageDetailRow(row);
      return `
      <tr>
        <td>${html(value(row, 'tracking'))}</td>
        <td>${statusPill(displayStatusOf(row))}</td>
        <td>${html(cepOf(row))}</td>
        <td>${html(value(row, 'city'))}</td>
        <td>${html(value(row, 'bairro'))}</td>
        <td>${html(value(row, 'driverId'))}</td>
        <td>${html(value(row, 'driver'))}</td>
        <td>${html(copiedTreatment(row))}</td>
      </tr>
    `;
    }).join('');
    const remaining = filteredRows.length - rows.length;
    els.modalSubtitle.textContent = `${number(filteredRows.length)} de ${number(state.currentRows.length)} pacotes encontrados${remaining > 0 ? `; mostrando ${number(rows.length)}` : ''}`;
    const colspan = 8;
    const moreRow = remaining > 0
      ? `<tr><td colspan="${colspan}" class="modal-more-row"><button class="mini-button" type="button" data-modal-more>Carregar mais ${number(Math.min(300, remaining))} pacotes (${number(remaining)} restantes)</button></td></tr>`
      : '';
    els.modalRows.innerHTML = renderedRows || `<tr><td colspan="${colspan}">Nada encontrado com os filtros atuais.</td></tr>`;
    if (moreRow) els.modalRows.insertAdjacentHTML('beforeend', moreRow);
  }

  function renderModalHeader() {
    els.modalHeader.innerHTML = '<th>Tracking</th><th>Status</th><th>CEP</th><th>Cidade</th><th>Bairro</th><th>Driver ID</th><th>Driver</th><th>Tratativa</th>';
  }

  function isReceivedActionModal() {
    return ['Hub_Received', 'SOC_LHTransported', 'Other'].includes(state.currentFilter?.kind);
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
        <td>${html(value(row, 'city'))}</td>
        <td>${html(value(row, 'bairro'))}</td>
        <td>${html(value(row, 'driverId'))}</td>
        <td>${html(value(row, 'driver'))}</td>
        <td>${html(latestTreatmentOf(row, 'Avaria registrada'))}</td>
      </tr>
    `;
  }

  function renderReceivedActionRow(row) {
    const currentStatus = statusOf(row);
    const baseKind = state.currentFilter?.kind === 'Other' || isOtherStatus(currentStatus)
      ? currentStatus
      : state.currentFilter?.kind === 'SOC_LHTransported' || isSocLH(currentStatus)
      ? 'SOC_LHTransported'
      : 'Hub_Received';
    const baseLabel = isDamageRow(row)
      ? 'Avaria'
      : (isOtherStatus(baseKind) ? baseKind : (baseKind === 'SOC_LHTransported' ? 'SOC LH' : 'Received'));
    const treatmentText = displayedTreatment(row);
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
        <td>${html(value(row, 'city'))}</td>
        <td>${html(value(row, 'bairro'))}</td>
        <td>${html(value(row, 'driverId'))}</td>
        <td>${html(value(row, 'driver'))}</td>
        <td>
          <textarea class="treatment-input" data-treatment-row="${html(row.__txfRowId || '')}" rows="${Math.min(12, treatmentText.split('\n').length * 2)}" placeholder="Descreva a tratativa realizada">${html(treatmentText)}</textarea>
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

  // AVULSO belongs to the registry, not to the editable notes or scan history.
  function withoutAvulsoLabel(text) {
    return text.replace(/^AVULSO[ \t]*(?:\r?\n|$)/i, '');
  }

  function displayedTreatment(row) {
    const note = latestTreatmentOf(row, '');
    return isAvulsoRow(row) ? ['AVULSO', withoutAvulsoLabel(note)].filter(Boolean).join('\n') : note;
  }

  function updateTreatment(rowId, text) {
    const row = state.rows.find(item => item.__txfRowId === rowId);
    if (!row) return;
    const nextTreatment = clean(isAvulsoRow(row) ? withoutAvulsoLabel(text) : text);
    if ((latestTreatmentOf(row, '')) === nextTreatment) return;
    storeRowTreatment(row, nextTreatment);
    scheduleManagerSummaryRefresh(120);
    scheduleCloudSave(2500);
  }

  function storeRowTreatment(row, text, scanNotes) {
    row.__txfTratativa = text;
    const key = trackingKey(value(row, 'tracking'));
    if (row.__txfDamage && state.damageRegistry[key]) state.damageRegistry[key].treatment = text;
    rememberTreatment(row, { forceTouch: true, scanNotes });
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
      displayStatusOf(row),
      isAvulsoRow(row) ? 'AVULSO' : '',
      cepOf(row),
      value(row, 'city'),
      value(row, 'bairro'),
      value(row, 'driverId'),
      value(row, 'driver'),
      latestTreatmentOf(row, ''),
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

  function listTreatment(row) {
    const lines = displayedTreatment(row, isDamageRow(row) ? 'Avaria registrada' : '').split(/\r?\n/).filter(Boolean);
    const action = latestStatusActionOf(row);
    if (action && !lines.some(line => low(line) === low(action))) lines.push(action);
    return lines.map(line => {
      if (!line.startsWith('Bipado por ')) return line;
      return line.slice('Bipado por '.length)
        .replace(': Conferência de bipagem | ', ': ')
        .replace(/\s*\|\s*/g, ' · ')
        .replace(/( · |: )Resultado: /g, '$1')
        .replace(/( · |: )Erro informado: /g, '$1Erro: ');
    }).join(' | ');
  }

  function listCell(value) {
    // Keep each package on one spreadsheet row and imported values as plain text.
    const text = String(value ?? '').replace(/[\r\n\t]+/g, ' ').trim();
    return /^[=+@\-"]/.test(text) ? "'" + text : text;
  }

  async function copyRows() {
    const rows = filteredModalRows();
    const lines = ['BR\tSTATUS\tCEP\tCIDADE\tBAIRRO\tID\tDRIVER\tTRATATIVA'];
    for (const row of rows) {
      const status = statusOf(row);
      lines.push([
        value(row, 'tracking'), statusConfig[status]?.label || status, cepOf(row),
        value(row, 'city'), value(row, 'bairro'), value(row, 'driverId'),
        value(row, 'driver'), listTreatment(row)
      ].map(listCell).join('\t'));
    }
    try {
      await navigator.clipboard.writeText(lines.join('\r\n'));
    } catch {
      window.alert('Não foi possível copiar a lista. Confira a permissão de cópia no navegador.');
    }
  }

  function copiedTreatment(row) {
    return displayedTreatment(row).replace(/[\r\n\t]+/g, ' | ');
  }

  function downloadPending() {
    const rows = filteredRows({ kind: 'notDelivered' });
    if (state.rows.length) saveCloudState();
    downloadRowsCsv(rows, 'pendentes-txf.csv');
  }

  function exportHistory() {
    const header = ['Data', 'Arquivos', 'Total', 'Delivered', 'Pendentes', 'Received', 'Hub Atribuído', 'Delivering', 'SOC LH', 'OnHold', 'SLA'];
    const body = state.history.map(item => [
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
    const includeTreatment = rows.some(row => row.__txfTratativa || row.__txfStatusAction);
    const header = ['Tracking', 'Status', 'CEP', 'Cidade', 'Bairro', 'Driver ID', 'Driver'].concat(includeTreatment ? ['Ação', 'Tratativa'] : []);
    const body = rows.map(row => [
      value(row, 'tracking'),
      statusOf(row),
      cepOf(row),
      value(row, 'city'),
      value(row, 'bairro'),
      value(row, 'driverId'),
      value(row, 'driver'),
      ...(includeTreatment ? [latestStatusActionOf(row), latestTreatmentOf(row, '')] : [])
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
    els.authForm?.addEventListener('submit', handleAuthSubmit);
    els.logoutBtn?.addEventListener('click', handleLogout);
  }

  function bindEvents() {
    const menu = document.getElementById('mobileNavToggle');
    menu.addEventListener('click', () => {
      const open = menu.closest('.sidebar').classList.toggle('menu-open');
      menu.setAttribute('aria-expanded', String(open));
    });
    document.querySelectorAll('.nav-button').forEach(button => {
      if (button.dataset.view) button.addEventListener('click', () => setView(button.dataset.view));
    });
    els.monitorToggle.addEventListener('click', () => toggleMonitoring());
    els.toolsToggle.addEventListener('click', () => toggleTools());


    document.body.addEventListener('click', event => {
      const filterButton = event.target.closest('[data-filter]');
      if (filterButton) {
        openDetails({ kind: filterButton.dataset.filter }, detailTitle(filterButton.dataset.filter));
      }

      const openButton = event.target.closest('[data-open]');
      if (openButton) {
        const filter = JSON.parse(openButton.dataset.open);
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
        const label = kind === 'Delivered' ? 'Entregues' : kind === 'Hub_Assigned' ? 'Hub Atribuído' : 'Pendentes';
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

      const removeAvulsoButton = event.target.closest('[data-remove-avulso]');
      if (removeAvulsoButton) removeAvulsoEntries([removeAvulsoButton.dataset.removeAvulso]);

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
      const row = state.rows.find(item => item.__txfRowId === treatmentInput.dataset.treatmentRow);
      if (row && isAvulsoRow(row)) treatmentInput.value = displayedTreatment(row);
      syncTreatmentUi(treatmentInput.dataset.treatmentRow);
      refreshManagerSummaryNow();
      if (state.rows.length) scheduleCloudSave(400, { markDirty: false });
    });

    els.fileInput.addEventListener('change', event => handleFiles(event.target.files));
    els.damageTracking.addEventListener('input', debouncedDamagePreview);
    els.damageForm.addEventListener('submit', event => {
      event.preventDefault();
      addDamageEntry();
    });
    els.avulsoTracking.addEventListener('input', debouncedAvulsoPreview);
    els.avulsoForm.addEventListener('submit', addAvulsoEntries);
    els.removeAvulsosBtn.addEventListener('click', () => removeAvulsoEntries(parseAvulsoTrackings(), true));
    els.removeAllAvulsosBtn.addEventListener('click', removeAllAvulsos);
    els.avulsoSearch.addEventListener('input', renderAvulsoView);
    els.manualCepForm?.addEventListener('submit', addManualCepEntry);
    els.trackingLocationImportBtn?.addEventListener('click', () => els.trackingLocationFileInput?.click());
    els.trackingLocationFileInput?.addEventListener('change', event => handleTrackingLocationFile(event.target.files?.[0]));
    els.scanImportBtn?.addEventListener('click', () => els.scanFileInput.click());
    els.scanFileInput?.addEventListener('change', event => handleScanFile(event.target.files?.[0]));
    els.scanRows?.addEventListener('toggle', expandScanReadings, true);
    els.scanJsonDay?.addEventListener('change', event => describeScanJsonDay(event.target.value));
    els.scanJsonApply?.addEventListener('click', () => confirmScanJsonDay(els.scanJsonDay.value));
    els.scanJsonCancel?.addEventListener('click', () => { resetScanResult(); renderScanView(); });
    els.scanFilter?.addEventListener('change', () => { scanPage = 0; renderScanView(); });
    els.scanPrev?.addEventListener('click', () => { scanPage--; renderScanView(); });
    els.scanNext?.addEventListener('click', () => { scanPage++; renderScanView(); });
    els.activeScanSearch?.addEventListener('input', debounce(renderActiveScans, 140));
    els.waitingScanSearch?.addEventListener('input', debounce(renderWaitingScans, 140));
    els.waitingScanRows?.addEventListener('click', event => {
      const button = event.target.closest('[data-cancel-scan]');
      if (button) cancelWaitingScan(button.dataset.cancelScan);
    });
    els.activeScanRows?.addEventListener('click', event => {
      const button = event.target.closest('[data-scan-br]');
      if (button) removeScans(button.dataset.scanBr, button.dataset.scanNote);
    });
    els.clearScansBtn?.addEventListener('click', () => removeScans());
    els.routeDefaultBtn.addEventListener('click', () => {
      const cityGroups = groupedRouteStats(state.rows, row => value(row, 'city'));
      setRouteCities(routeCityDefaults(cityGroups));
    });
    els.routeAllBtn.addEventListener('click', () => {
      const cityGroups = groupedRouteStats(state.rows, row => value(row, 'city'));
      setRouteCities(cityGroups.map(group => group.name));
    });
    els.routeClearBtn.addEventListener('click', () => setRouteCities([]));
    els.receivedCityFilter.addEventListener('change', () => {
      state.receivedMonitor.city = els.receivedCityFilter.value;
      state.receivedMonitor.bairro = '';
      renderReceivedMonitor();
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
        if (state.receivedMonitor.city && value(row, 'city') !== state.receivedMonitor.city) return false;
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
    els.socLhCityFilter.addEventListener('change', () => {
      state.socLhMonitor.city = els.socLhCityFilter.value;
      state.socLhMonitor.bairro = '';
      renderSocLhMonitor();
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
        if (state.socLhMonitor.city && value(row, 'city') !== state.socLhMonitor.city) return false;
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
    els.modalRows.addEventListener('click', event => {
      if (!event.target.closest('[data-modal-more]')) return;
      state.modalRenderLimit += 300;
      renderModalRows();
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
      renderModalFilterOptions();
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
    els.copyRowsBtn.addEventListener('click', copyRows);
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
    els.saveCloudBtn.addEventListener('click', () => {
      cloudRetryAttempt = 0;
      saveCloudState();
    });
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
      reapplyDayMap();
      setCloudStatus('Colunas: aplicando ajustes...', 'warn');
      await nextFrame();
      renderAll();
      saveCurrentImport(state.stats);
      setView('dashboard');
      setCloudStatus('Colunas aplicadas. Salvando na nuvem em segundo plano...', 'ok');
      scheduleCloudSave(900);
    });
    els.resetColumnsBtn.addEventListener('click', () => {
      state.detectedColumns = detectColumns(state.rows);
      state.columns = { ...state.detectedColumns };
      reapplyDayMap();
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
    const menu = document.getElementById('mobileNavToggle');
    menu?.closest('.sidebar').classList.remove('menu-open');
    menu?.setAttribute('aria-expanded', 'false');
    document.querySelectorAll('.view').forEach(view => view.classList.toggle('active', view.id === nextId));
    document.querySelectorAll('.nav-button').forEach(button => button.classList.toggle('active', button.dataset.view === nextId));

    const active = document.querySelector(`.nav-button[data-view="${nextId}"] span`);
    document.getElementById('viewTitle').textContent = active ? active.textContent : 'Dashboard';
    setToolsOpen(['history', 'search'].includes(nextId));
    setMonitoringOpen(['received', 'assigned', 'soc-lh', 'on-hold'].includes(nextId));
    if (els.emptyState) els.emptyState.classList.toggle('hidden', (state.stats?.total || 0) > 0);
    if (options.persist !== false) rememberViewId(nextId);
    if (!options.skipRender) {
      const stats = state.stats || (state.stats = summarize());
      renderActiveView(nextId, stats);
    }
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

  function setToolsOpen(open) {
    els.toolsMenu.classList.toggle('open', open);
    els.toolsToggle.classList.toggle('open', open);
    els.toolsToggle.setAttribute('aria-expanded', String(open));
  }

  function setMonitoringOpen(open) {
    els.monitorMenu.classList.toggle('open', open);
    els.monitorToggle.classList.toggle('open', open);
    els.monitorToggle.setAttribute('aria-expanded', String(open));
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


  async function startApp() {
    geoPanel?.start();
    if (appStarted) {
      setAuthUi(currentSession);
      loadAvulsoRegistry();
      await loadTrackingLocationRegistry();
      renderAll();
      await restoreOrLoad();
      return;
    }
    appStarted = true;
    loadManualCepRegistry();
    loadAvulsoRegistry();
    await loadTrackingLocationRegistry();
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
    await restoreOrLoad();
  }


  async function initAuth() {
    bindAuthEvents();
    repairVisibleText();
    refreshIcons();
    if (!supabaseClient) {
      setAuthUi(null);
      setAuthMessage('Não foi possível carregar o login. Verifique a internet e recarregue.', 'error');
      return;
    }
    supabaseClient.auth.onAuthStateChange((_event, session) => {
      window.setTimeout(() => applySession(session), 0);
    });
  }

  initAuth();
}());
