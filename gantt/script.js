// DATA MODEL — loaded from external tasks.json
let DEFAULT_TASKS = [];
let tasks = [];
let developers = [];
const ROW_HEIGHT = 56;
const TIMELINE_HEADER_HEIGHT = 56;
let PROJECT_START_DATE = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let projectInfo = {
  projectName: 'Product Roadmap',
  startDateTime: null,
  deadline: null
};
let taskSearchInitialized = false;
let taskSearchResults = [];
let taskSearchActiveIndex = -1;

async function loadProjectInfo() {
  try {
    const res = await fetch('project.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    projectInfo = {
      projectName: typeof data.projectName === 'string' && data.projectName.trim()
        ? data.projectName.trim()
        : projectInfo.projectName,
      startDateTime: data.startDateTime || projectInfo.startDateTime,
      deadline: data.deadline || null
    };
  } catch (e) {
    console.warn('Could not load project.json, using default project metadata.');
  }

  const parsedStart = parseProjectDate(projectInfo.startDateTime, PROJECT_START_DATE);
  PROJECT_START_DATE = new Date(parsedStart);
  PROJECT_START_DATE.setHours(0, 0, 0, 0);
  applyProjectInfo();
}

async function loadDevelopers() {
  try {
    const res = await fetch('developers.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    developers = await res.json();
  } catch (e) {
    console.warn('Could not load developers.json, using assignees from tasks.');
    developers = [];
  }
}

async function loadTasks() {
  try {
    const res = await fetch('tasks.json');
    DEFAULT_TASKS = await res.json();
  } catch (e) {
    console.warn('Could not load tasks.json, using empty task list.');
    DEFAULT_TASKS = [];
  }
  tasks = JSON.parse(JSON.stringify(DEFAULT_TASKS));
  initTimeline();
  render();
}

// DATE HELPERS
function addDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function getOffsetDays(date) {
  // Returns number of days from PROJECT_START_DATE
  // Ensure both are set to midnight to avoid daylight savings or time diff issues
  const start = new Date(PROJECT_START_DATE);
  start.setHours(0, 0, 0, 0);
  const target = new Date(date);
  target.setHours(0, 0, 0, 0);

  const diffTime = target - start;
  return Math.round(diffTime / (1000 * 60 * 60 * 24));
}

function formatDateForInput(date) {
  // Use Local Time YYYY-MM-DD
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateFromInput(dateString) {
  // Parse YYYY-MM-DD as Local 00:00
  const [y, m, d] = dateString.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function parseProjectDate(value, fallback = null) {
  if (!value) return fallback;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function formatProjectDateTime(date) {
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

function applyProjectInfo() {
  const nameEl = document.getElementById('project-name');
  const metaEl = document.getElementById('project-meta');
  const name = (projectInfo.projectName || 'Product Roadmap').trim();
  const startDate = parseProjectDate(projectInfo.startDateTime, PROJECT_START_DATE);
  const deadlineDate = parseProjectDate(projectInfo.deadline, null);

  if (nameEl) nameEl.innerText = name;
  if (metaEl) {
    const deadlineText = deadlineDate ? formatProjectDateTime(deadlineDate) : 'No deadline';
    metaEl.innerText = `Start: ${formatProjectDateTime(startDate)} • Deadline: ${deadlineText}`;
  }
  document.title = `${name} - FlexGantt`;
}

// ZOOM CONFIGURATION
const ZOOM_SETTINGS = {
  'Day': {
    dayWidth: 80,
    step: 1,
    label: (i) => {
      const d = addDays(PROJECT_START_DATE, i);
      return d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });
    }
  },
  'Week': {
    dayWidth: 20,
    step: 7,
    label: (i) => {
      const start = addDays(PROJECT_START_DATE, i * 7);
      const end = addDays(start, 6);
      // Format: "Oct 1 - Oct 7"
      const sDetails = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return `${sDetails}`; // keeping it short for labels
    }
  },
  'Month': {
    dayWidth: 5,
    step: 30,
    label: (i) => {
      const d = addDays(PROJECT_START_DATE, i * 30);
      return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    }
  }
};

let currentZoom = 'Day';
let dayWidth = ZOOM_SETTINGS[currentZoom].dayWidth; // Initialize
const VIEW_ZOOM_MIN = 0.6;
const VIEW_ZOOM_MAX = 1.8;
const VIEW_ZOOM_STEP = 0.1;
let viewZoom = 1;
let zoomInteractionsInitialized = false;

function updateZoomControlState() {
  const zoomOutBtn = document.getElementById('zoom-out-btn');
  const zoomInBtn = document.getElementById('zoom-in-btn');
  const zoomResetBtn = document.getElementById('zoom-reset-btn');
  const atMinZoom = viewZoom <= (VIEW_ZOOM_MIN + 0.001);
  const atMaxZoom = viewZoom >= (VIEW_ZOOM_MAX - 0.001);
  const atDefaultZoom = Math.abs(viewZoom - 1) < 0.001;

  if (zoomOutBtn) zoomOutBtn.disabled = atMinZoom;
  if (zoomInBtn) zoomInBtn.disabled = atMaxZoom;
  if (zoomResetBtn) {
    zoomResetBtn.disabled = atDefaultZoom;
    zoomResetBtn.innerText = `${Math.round(viewZoom * 100)}%`;
  }
}

function applyViewZoom() {
  const zoomContent = document.getElementById('gantt-zoom-content');
  if (!zoomContent) return;

  if ('zoom' in zoomContent.style) {
    zoomContent.style.zoom = String(viewZoom);
    zoomContent.style.transform = '';
    zoomContent.style.transformOrigin = '';
    zoomContent.style.width = '';
  } else {
    zoomContent.style.zoom = '';
    zoomContent.style.transformOrigin = 'top left';
    zoomContent.style.transform = `scale(${viewZoom})`;
    zoomContent.style.width = `${100 / viewZoom}%`;
  }
}

function setViewZoom(nextZoom, options = {}) {
  const clampedZoom = Math.max(VIEW_ZOOM_MIN, Math.min(VIEW_ZOOM_MAX, nextZoom));
  if (Math.abs(clampedZoom - viewZoom) < 0.001) {
    updateZoomControlState();
    return;
  }

  const ganttContainer = document.getElementById('gantt-container');
  const viewportWidth = ganttContainer ? ganttContainer.clientWidth : 0;
  const viewportHeight = ganttContainer ? ganttContainer.clientHeight : 0;
  const oldScrollLeft = ganttContainer ? ganttContainer.scrollLeft : 0;
  const oldScrollTop = ganttContainer ? ganttContainer.scrollTop : 0;
  const oldScrollWidth = ganttContainer ? ganttContainer.scrollWidth : 0;
  const oldScrollHeight = ganttContainer ? ganttContainer.scrollHeight : 0;

  const defaultFocusRatioX = oldScrollWidth > 0
    ? (oldScrollLeft + (viewportWidth / 2)) / oldScrollWidth
    : 0;
  const defaultFocusRatioY = oldScrollHeight > 0
    ? (oldScrollTop + (viewportHeight / 2)) / oldScrollHeight
    : 0;

  const focusRatioX = typeof options.focusRatioX === 'number'
    ? Math.max(0, Math.min(1, options.focusRatioX))
    : defaultFocusRatioX;
  const focusRatioY = typeof options.focusRatioY === 'number'
    ? Math.max(0, Math.min(1, options.focusRatioY))
    : defaultFocusRatioY;

  viewZoom = Number(clampedZoom.toFixed(2));
  applyViewZoom();
  updateZoomControlState();

  if (ganttContainer) {
    requestAnimationFrame(() => {
      const newScrollWidth = ganttContainer.scrollWidth;
      const newScrollHeight = ganttContainer.scrollHeight;
      const maxScrollLeft = Math.max(0, newScrollWidth - viewportWidth);
      const maxScrollTop = Math.max(0, newScrollHeight - viewportHeight);
      const nextScrollLeft = Math.max(0, (focusRatioX * newScrollWidth) - (viewportWidth / 2));
      const nextScrollTop = Math.max(0, (focusRatioY * newScrollHeight) - (viewportHeight / 2));
      ganttContainer.scrollLeft = Math.min(nextScrollLeft, maxScrollLeft);
      ganttContainer.scrollTop = Math.min(nextScrollTop, maxScrollTop);
    });
  }
}

function setZoom(level, options = {}) {
  if (!ZOOM_SETTINGS[level]) return;

  const ganttContainer = document.getElementById('gantt-container');
  const viewportWidth = ganttContainer ? ganttContainer.clientWidth : 0;
  const oldScrollLeft = ganttContainer ? ganttContainer.scrollLeft : 0;
  const oldScrollWidth = ganttContainer ? ganttContainer.scrollWidth : 0;
  const defaultFocusRatio = oldScrollWidth > 0
    ? (oldScrollLeft + (viewportWidth / 2)) / oldScrollWidth
    : 0;
  const focusRatio = typeof options.focusRatio === 'number'
    ? Math.max(0, Math.min(1, options.focusRatio))
    : defaultFocusRatio;

  currentZoom = level;
  dayWidth = ZOOM_SETTINGS[currentZoom].dayWidth;

  // Update Buttons
  ['Day', 'Week', 'Month'].forEach(z => {
    const btn = document.getElementById(`zoom-${z.toLowerCase()}`);
    if (z === level) {
      btn.classList.add('bg-white', 'dark:bg-slate-700', 'text-indigo-600', 'dark:text-indigo-400', 'shadow-sm');
      btn.classList.remove('text-slate-500', 'hover:text-slate-700', 'dark:text-slate-400', 'dark:hover:text-slate-200');
    } else {
      btn.classList.remove('bg-white', 'dark:bg-slate-700', 'text-indigo-600', 'dark:text-indigo-400', 'shadow-sm');
      btn.classList.add('text-slate-500', 'hover:text-slate-700', 'dark:text-slate-400', 'dark:hover:text-slate-200');
    }
  });

  initTimeline(); // Re-render headers
  render(); // Re-render bars

  if (ganttContainer) {
    requestAnimationFrame(() => {
      const newScrollWidth = ganttContainer.scrollWidth;
      const maxScrollLeft = Math.max(0, newScrollWidth - viewportWidth);
      const nextScrollLeft = Math.max(0, (focusRatio * newScrollWidth) - (viewportWidth / 2));
      ganttContainer.scrollLeft = Math.min(nextScrollLeft, maxScrollLeft);
    });
  }
}

function zoomIn(options = {}) {
  setViewZoom(viewZoom + VIEW_ZOOM_STEP, options);
}

function zoomOut(options = {}) {
  setViewZoom(viewZoom - VIEW_ZOOM_STEP, options);
}

function resetViewZoom(options = {}) {
  setViewZoom(1, options);
}

function initZoomInteractions() {
  if (zoomInteractionsInitialized) return;
  zoomInteractionsInitialized = true;

  const ganttContainer = document.getElementById('gantt-container');
  if (!ganttContainer) return;

  ganttContainer.addEventListener('wheel', (e) => {
    const barsContainer = document.getElementById('gantt-bars-container');
    if (!barsContainer || !barsContainer.contains(e.target)) return;
    if (!e.ctrlKey) return;
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;

    e.preventDefault();
    const rect = ganttContainer.getBoundingClientRect();
    const pointerX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const pointerY = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    const focusRatioX = ganttContainer.scrollWidth > 0
      ? (ganttContainer.scrollLeft + pointerX) / ganttContainer.scrollWidth
      : 0;
    const focusRatioY = ganttContainer.scrollHeight > 0
      ? (ganttContainer.scrollTop + pointerY) / ganttContainer.scrollHeight
      : 0;

    if (e.deltaY < 0) {
      zoomIn({ focusRatioX, focusRatioY });
    } else if (e.deltaY > 0) {
      zoomOut({ focusRatioX, focusRatioY });
    }
  }, { passive: false });
}

function getTaskSearchElements() {
  return {
    input: document.getElementById('task-search-input'),
    results: document.getElementById('task-search-results'),
    wrap: document.getElementById('task-search-wrap')
  };
}

function closeTaskSearchResults(clearActive = true) {
  const { results } = getTaskSearchElements();
  if (!results) return;
  results.classList.add('hidden');
  results.innerHTML = '';
  if (clearActive) taskSearchActiveIndex = -1;
}

function getTaskSearchMatches(query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  return tasks
    .map((task) => {
      const name = String(task.name || '').toLowerCase();
      const assignee = String(task.assignee || '').toLowerCase();
      const idText = String(task.id || '');
      let score = 999;

      if (name.startsWith(q)) score = 0;
      else if (name.includes(q)) score = 1;
      else if (assignee.includes(q)) score = 2;
      else if (idText.includes(q)) score = 3;
      else return null;

      return { task, score };
    })
    .filter(Boolean)
    .sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      return String(a.task.name || '').localeCompare(String(b.task.name || ''));
    })
    .map((row) => row.task)
    .slice(0, 12);
}

function renderTaskSearchResults() {
  const { results } = getTaskSearchElements();
  if (!results) return;

  results.innerHTML = '';
  if (taskSearchResults.length === 0) {
    const emptyRow = document.createElement('div');
    emptyRow.className = 'px-3 py-2 text-xs text-slate-500 dark:text-slate-400';
    emptyRow.innerText = 'No tasks found';
    results.appendChild(emptyRow);
    results.classList.remove('hidden');
    return;
  }

  taskSearchResults.forEach((task, index) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `w-full text-left px-3 py-2 transition-colors ${index === taskSearchActiveIndex
      ? 'bg-indigo-50 dark:bg-indigo-900/30'
      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
      }`;

    const title = document.createElement('div');
    title.className = 'text-sm font-medium text-slate-700 dark:text-slate-200 truncate';
    title.innerText = task.name || `Task #${task.id}`;

    const meta = document.createElement('div');
    meta.className = 'text-[11px] text-slate-500 dark:text-slate-400 truncate';
    meta.innerText = `#${task.id} - ${task.assignee || 'Unassigned'}`;

    btn.appendChild(title);
    btn.appendChild(meta);

    btn.addEventListener('mousedown', (e) => {
      // Keep focus behavior stable while selecting from list.
      e.preventDefault();
    });
    btn.addEventListener('click', () => {
      selectTaskFromSearch(task.id);
    });

    results.appendChild(btn);
  });

  results.classList.remove('hidden');
}

function focusTaskInChart(taskId) {
  const bar = document.querySelector(`#task-bars-list .task-bar[data-task-id="${taskId}"]`);
  const ganttContainer = document.getElementById('gantt-container');
  if (!bar || !ganttContainer) return;

  hoveredTaskId = taskId;
  updateHoverEmphasis();

  const containerRect = ganttContainer.getBoundingClientRect();
  const barRect = bar.getBoundingClientRect();
  const targetLeft = ganttContainer.scrollLeft + (barRect.left - containerRect.left) - (containerRect.width * 0.28);
  const targetTop = ganttContainer.scrollTop + (barRect.top - containerRect.top) - (containerRect.height * 0.45);
  const maxScrollLeft = Math.max(0, ganttContainer.scrollWidth - ganttContainer.clientWidth);
  const maxScrollTop = Math.max(0, ganttContainer.scrollHeight - ganttContainer.clientHeight);

  ganttContainer.scrollTo({
    left: Math.max(0, Math.min(maxScrollLeft, targetLeft)),
    top: Math.max(0, Math.min(maxScrollTop, targetTop)),
    behavior: 'smooth'
  });

  document.querySelectorAll('#task-bars-list .task-bar-search-target').forEach((el) => {
    el.classList.remove('task-bar-search-target');
  });
  bar.classList.add('task-bar-search-target');

  setTimeout(() => {
    if (bar.isConnected) bar.classList.remove('task-bar-search-target');
    if (hoveredTaskId === taskId) {
      hoveredTaskId = null;
      updateHoverEmphasis();
    }
  }, 1800);
}

function selectTaskFromSearch(taskId) {
  const task = tasks.find((t) => t.id === taskId);
  const { input } = getTaskSearchElements();
  if (!task || !input) return;

  input.value = task.name || `Task #${task.id}`;
  closeTaskSearchResults();
  focusTaskInChart(taskId);
}

function initTaskSearch() {
  if (taskSearchInitialized) return;
  taskSearchInitialized = true;

  const { input, wrap } = getTaskSearchElements();
  if (!input || !wrap) return;

  input.addEventListener('input', () => {
    const query = input.value.trim();
    if (!query) {
      taskSearchResults = [];
      closeTaskSearchResults();
      return;
    }

    taskSearchResults = getTaskSearchMatches(query);
    taskSearchActiveIndex = taskSearchResults.length > 0 ? 0 : -1;
    renderTaskSearchResults();
  });

  input.addEventListener('focus', () => {
    const query = input.value.trim();
    if (!query) return;
    taskSearchResults = getTaskSearchMatches(query);
    taskSearchActiveIndex = taskSearchResults.length > 0 ? 0 : -1;
    renderTaskSearchResults();
  });

  input.addEventListener('keydown', (e) => {
    const hasItems = taskSearchResults.length > 0;
    if (e.key === 'Escape') {
      closeTaskSearchResults();
      return;
    }
    if (!hasItems) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      taskSearchActiveIndex = (taskSearchActiveIndex + 1) % taskSearchResults.length;
      renderTaskSearchResults();
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      taskSearchActiveIndex = taskSearchActiveIndex <= 0
        ? taskSearchResults.length - 1
        : taskSearchActiveIndex - 1;
      renderTaskSearchResults();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const selected = taskSearchResults[taskSearchActiveIndex] || taskSearchResults[0];
      if (selected) selectTaskFromSearch(selected.id);
    }
  });

  document.addEventListener('click', (e) => {
    if (!wrap.contains(e.target)) closeTaskSearchResults();
  });
}

function getDeveloperInitials(name) {
  if (!name) return 'NA';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'NA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getDeveloperRows() {
  const rows = [];
  const rowMap = new Map();

  developers.forEach((dev) => {
    const key = dev.id || `dev:${dev.name || 'unknown'}`;
    const row = {
      key,
      id: dev.id || key,
      name: dev.name || 'Unknown Developer',
      role: dev.role || 'Team Member',
      tasks: []
    };
    rows.push(row);
    rowMap.set(key, row);
  });

  tasks.forEach((task) => {
    const key = task.assigneeId || `name:${task.assignee || 'unassigned'}`;
    if (!rowMap.has(key)) {
      const derived = {
        key,
        id: key,
        name: task.assignee || 'Unassigned',
        role: 'Team Member',
        tasks: []
      };
      rowMap.set(key, derived);
      rows.push(derived);
    }
    rowMap.get(key).tasks.push(task);
  });

  if (rows.length === 0) {
    rows.push({
      key: 'none',
      id: 'none',
      name: 'No Developers',
      role: 'Add records in developers.json',
      tasks: []
    });
  }

  return rows;
}

function getBarGap(dayWidthValue) {
  if (dayWidthValue < 10) return 2;
  if (dayWidthValue < 30) return 4;
  return 10;
}

function getTaskBarLayout(task, dayWidthValue) {
  const gap = getBarGap(dayWidthValue);
  const left = task.start * dayWidthValue;
  const calculatedWidth = (task.duration * dayWidthValue) - gap;
  const width = Math.max(calculatedWidth, dayWidthValue);
  const right = left + width;
  return { left, width, right, gap };
}

function render() {
  const labelsList = document.getElementById('task-labels-list');
  const barsList = document.getElementById('task-bars-list');
  labelsList.innerHTML = '';
  barsList.innerHTML = '';

  const developerRows = getDeveloperRows();

  // Calculate per-developer lanes so overlapping tasks remain readable.
  const taskLayoutById = new Map();
  let yOffset = 0;
  developerRows.forEach((dev) => {
    const sortedTasks = [...dev.tasks].sort((a, b) => (a.start - b.start) || (a.id - b.id));
    const laneEndDays = [];

    sortedTasks.forEach((task) => {
      let lane = 0;
      while (lane < laneEndDays.length && task.start < laneEndDays[lane]) {
        lane += 1;
      }
      laneEndDays[lane] = task.start + task.duration;
      taskLayoutById.set(task.id, { lane });
    });

    dev.lanes = Math.max(laneEndDays.length, 1);
    dev.top = yOffset;
    dev.height = dev.lanes * ROW_HEIGHT;
    yOffset += dev.height;
  });

  const rowsHeight = Math.max(yOffset, ROW_HEIGHT);
  labelsList.style.height = rowsHeight + 'px';
  barsList.style.height = rowsHeight + 'px';
  document.getElementById('gantt-bars-container').style.minHeight = (rowsHeight + TIMELINE_HEADER_HEIGHT) + 'px';

  // Ensure we use the exact dayWidth for the current zoom level
  const config = ZOOM_SETTINGS[currentZoom];
  const _dayWidth = config.dayWidth;

  const taskCenterYById = new Map();

  developerRows.forEach((dev) => {
    const label = document.createElement('div');
    label.className = "px-6 border-b border-slate-100/50 dark:border-slate-800 flex items-center text-sm text-slate-600 dark:text-slate-300 bg-white/70 dark:bg-slate-900/60";
    label.style.height = `${dev.height}px`;
    const taskCountLabel = dev.tasks.length === 1 ? '1 task' : `${dev.tasks.length} tasks`;
    const initials = getDeveloperInitials(dev.name);
    label.innerHTML = `
      <div class="flex items-center gap-3 w-full min-w-0">
        <div class="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center justify-center shrink-0">${initials}</div>
        <div class="min-w-0">
          <div class="font-semibold truncate">${dev.name}</div>
          <div class="text-[11px] text-slate-400 dark:text-slate-500 truncate">${dev.role} • ${taskCountLabel}</div>
        </div>
      </div>
            `;
    labelsList.appendChild(label);
  });

  developerRows.forEach((dev) => {
    dev.tasks.forEach((task) => {
      const layout = taskLayoutById.get(task.id) || { lane: 0 };
      const rowTop = dev.top + (layout.lane * ROW_HEIGHT);

      // Render Bar
      const bar = document.createElement('div');

      // Dynamic Styling based on Zoom
      // If dayWidth is small (Week/Month view), use thinner cards to reduce clutter.
      let paddingClass = 'pl-4 pr-10';
      let showAvatar = true;
      let barHeight = 36;
      let barRadiusClass = 'rounded-xl';
      let nameSizeClass = 'text-xs';
      let editButtonSizeClass = 'w-6 h-6';
      let editIconSizeClass = 'text-[11px]';

      if (_dayWidth < 10) { // Month View (5px)
        paddingClass = 'pl-1 pr-5';
        showAvatar = false;
        barHeight = 18;
        barRadiusClass = 'rounded-md';
        nameSizeClass = 'text-[10px]';
        editButtonSizeClass = 'w-4 h-4';
        editIconSizeClass = 'text-[8px]';
      } else if (_dayWidth < 30) { // Week View (20px)
        paddingClass = 'pl-2 pr-7';
        showAvatar = false;
        barHeight = 26;
        barRadiusClass = 'rounded-lg';
        nameSizeClass = 'text-[11px]';
        editButtonSizeClass = 'w-5 h-5';
        editIconSizeClass = 'text-[9px]';
      }

      bar.className = `task-bar absolute ${barRadiusClass} ${task.color} text-white ${nameSizeClass} flex items-center ${paddingClass} shadow-md select-none ring-1 ring-white/20 z-10 group overflow-hidden`;
      bar.setAttribute('data-task-id', String(task.id));
      bar.style.height = `${barHeight}px`;

      // Add a glossy effect overlay
      // Conditionally render avatar/text based on space
      const avatarHTML = showAvatar ? `<img src="https://ui-avatars.com/api/?name=${task.assignee || task.name}&background=random&color=fff&size=32" class="w-6 h-6 rounded-full border-2 border-white/30 mr-2 shadow-sm relative z-10">` : '';

      bar.innerHTML = `
        <div class="absolute inset-0 bg-gradient-to-b from-white/20 to-transparent pointer-events-none"></div>
        ${avatarHTML}
        <span class="font-medium relative z-10 truncate">${task.name}</span>
        <button type="button" class="task-edit-btn absolute right-1 top-1/2 -translate-y-1/2 ${editButtonSizeClass} rounded-md bg-black/20 hover:bg-black/35 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <i class="fa-regular fa-pen-to-square ${editIconSizeClass}"></i>
        </button>
    `;

      // Use _dayWidth for calculations to guarantee freshness
      const barLayout = getTaskBarLayout(task, _dayWidth);
      bar.style.width = barLayout.width + 'px';
      bar.style.left = barLayout.left + 'px';
      bar.style.top = (rowTop + ((ROW_HEIGHT - barHeight) / 2)) + 'px';

      // MOUSE DRAG LOGIC
      // We pass the current _dayWidth to startDrag so it knows the scale
      bar.onmousedown = (e) => startDrag(e, task, _dayWidth);
      bar.onmouseenter = () => {
        hoveredTaskId = task.id;
        updateHoverEmphasis();
      };
      bar.onmouseleave = () => {
        if (hoveredTaskId === task.id) {
          hoveredTaskId = null;
          updateHoverEmphasis();
        }
      };

      const editBtn = bar.querySelector('.task-edit-btn');
      if (editBtn) {
        editBtn.onmousedown = (e) => {
          e.stopPropagation();
        };
        editBtn.onclick = (e) => {
          e.stopPropagation();
          editTask(task);
        };
      }

      barsList.appendChild(bar);
      taskCenterYById.set(task.id, rowTop + (ROW_HEIGHT / 2));
    });
  });

  // Removed dynamic JS background sizing as requested
  // The CSS min-height: 100% on lists handles vertical fill

  renderDependencies(taskCenterYById, rowsHeight);
  updateProjectStats();
  updateTodayLine();
}

function updateTodayLine() {
  const today = new Date();
  const diffDays = getOffsetDays(today);

  const line = document.getElementById('today-line');
  const label = document.getElementById('today-label');

  // Ensure we use the exact dayWidth for the current zoom level
  const config = ZOOM_SETTINGS[currentZoom];
  const _dayWidth = config.dayWidth;

  if (diffDays >= 0 && diffDays < 365) { // Show if within a year
    line.style.left = (diffDays * _dayWidth) + 'px';
    line.classList.remove('hidden');
    label.innerText = `Today, ${today.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  } else {
    line.classList.add('hidden');
  }
}

function rangesOverlap(minA, maxA, minB, maxB, margin = 0) {
  return minA <= (maxB + margin) && minB <= (maxA + margin);
}

function getDependencyPalette() {
  const isDark = document.documentElement.classList.contains('dark');
  return {
    base: isDark ? '#94a3b8' : '#64748b',
    active: isDark ? '#22d3ee' : '#2563eb'
  };
}

function getConnectedTaskIds(taskId) {
  const connected = new Set([taskId]);
  const task = tasks.find((t) => t.id === taskId);

  if (task && Array.isArray(task.deps)) {
    task.deps.forEach((depId) => connected.add(depId));
  }

  tasks.forEach((t) => {
    if (Array.isArray(t.deps) && t.deps.includes(taskId)) {
      connected.add(t.id);
    }
  });

  return connected;
}

function updateTaskHoverStyles() {
  const bars = Array.from(document.querySelectorAll('#task-bars-list .task-bar[data-task-id]'));
  const hasHover = Number.isInteger(hoveredTaskId);
  const connected = hasHover ? getConnectedTaskIds(hoveredTaskId) : null;

  bars.forEach((bar) => {
    if (!hasHover) {
      bar.classList.remove('task-bar-related', 'task-bar-dimmed');
      return;
    }

    const taskId = Number(bar.getAttribute('data-task-id'));
    if (connected.has(taskId)) {
      bar.classList.add('task-bar-related');
      bar.classList.remove('task-bar-dimmed');
    } else {
      bar.classList.remove('task-bar-related');
      bar.classList.add('task-bar-dimmed');
    }
  });
}

function updateHoverEmphasis() {
  updateDependencyLineStyles();
  updateTaskHoverStyles();
}

function updateDependencyLineStyles() {
  const svg = document.getElementById('dependency-lines');
  if (!svg) return;

  const { base, active } = getDependencyPalette();
  const hasHover = Number.isInteger(hoveredTaskId);
  const paths = Array.from(svg.querySelectorAll('path[id^="line-"]'));

  paths.forEach((path) => {
    const parentId = Number(path.getAttribute('data-parent-id'));
    const childId = Number(path.getAttribute('data-child-id'));
    const isConnected = hasHover && (parentId === hoveredTaskId || childId === hoveredTaskId);

    if (!hasHover) {
      path.setAttribute('stroke', base);
      path.setAttribute('stroke-width', '2.5');
      path.setAttribute('opacity', '0.9');
      return;
    }

    if (isConnected) {
      path.setAttribute('stroke', active);
      path.setAttribute('stroke-width', '3.4');
      path.setAttribute('opacity', '1');
    } else {
      path.setAttribute('stroke', base);
      path.setAttribute('stroke-width', '1.5');
      path.setAttribute('opacity', '0.2');
    }
  });
}

function buildRoundedPolylinePath(points, cornerRadius = 8) {
  const cleanPoints = [];
  points.forEach((point) => {
    const last = cleanPoints[cleanPoints.length - 1];
    if (!last || Math.abs(last.x - point.x) > 0.1 || Math.abs(last.y - point.y) > 0.1) {
      cleanPoints.push(point);
    }
  });

  if (cleanPoints.length === 0) return '';
  if (cleanPoints.length === 1) return `M ${cleanPoints[0].x} ${cleanPoints[0].y}`;

  let d = `M ${cleanPoints[0].x} ${cleanPoints[0].y}`;
  for (let i = 1; i < cleanPoints.length; i++) {
    const prev = cleanPoints[i - 1];
    const curr = cleanPoints[i];
    const next = cleanPoints[i + 1];

    if (!next) {
      d += ` L ${curr.x} ${curr.y}`;
      continue;
    }

    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);

    if (len1 < 0.01 || len2 < 0.01) {
      d += ` L ${curr.x} ${curr.y}`;
      continue;
    }

    const cross = (v1x * v2y) - (v1y * v2x);
    if (Math.abs(cross) < 0.01) {
      d += ` L ${curr.x} ${curr.y}`;
      continue;
    }

    const radius = Math.min(cornerRadius, len1 / 2, len2 / 2);
    if (radius < 0.5) {
      d += ` L ${curr.x} ${curr.y}`;
      continue;
    }

    const entryX = curr.x - (v1x / len1) * radius;
    const entryY = curr.y - (v1y / len1) * radius;
    const exitX = curr.x + (v2x / len2) * radius;
    const exitY = curr.y + (v2y / len2) * radius;

    d += ` L ${entryX} ${entryY} Q ${curr.x} ${curr.y}, ${exitX} ${exitY}`;
  }

  return d;
}


function renderDependencies(taskCenterYById = new Map(), chartHeight = null) {
  const svg = document.getElementById('dependency-lines');
  // Match dependency canvas to all task rows, not only visible viewport.
  const contentHeight = Math.max(chartHeight || 0, ROW_HEIGHT);
  svg.style.height = contentHeight + 'px';
  svg.style.top = TIMELINE_HEADER_HEIGHT + 'px';

  // Ensure we use the exact dayWidth for the current zoom level
  const config = ZOOM_SETTINGS[currentZoom];
  const _dayWidth = config.dayWidth;
  const { base: lineColor } = getDependencyPalette();

  const existingPaths = new Set();
  const taskById = new Map(tasks.map((task, index) => [task.id, { task, index }]));
  const edges = [];

  tasks.forEach((task) => {
    if (!task.deps || task.deps.length === 0) return;
    task.deps.forEach((parentId) => {
      const parentRef = taskById.get(parentId);
      const childRef = taskById.get(task.id);
      if (!parentRef || !childRef) return;

      const parent = parentRef.task;
      const parentBar = getTaskBarLayout(parent, _dayWidth);
      const childBar = getTaskBarLayout(task, _dayWidth);
      // Pull 1px inside bars so connectors visually touch task bodies with no gap.
      const startX = parentBar.right - 1;
      const endX = childBar.left + 1;
      const startY = taskCenterYById.get(parent.id) ?? ((parentRef.index * ROW_HEIGHT) + (ROW_HEIGHT / 2));
      const endY = taskCenterYById.get(task.id) ?? ((childRef.index * ROW_HEIGHT) + (ROW_HEIGHT / 2));

      edges.push({
        pathId: `line-${parentId}-${task.id}`,
        parentId,
        childId: task.id,
        startX,
        endX,
        startY,
        endY
      });
    });
  });

  const parentTotals = new Map();
  const childTotals = new Map();
  edges.forEach((edge) => {
    parentTotals.set(edge.parentId, (parentTotals.get(edge.parentId) || 0) + 1);
    childTotals.set(edge.childId, (childTotals.get(edge.childId) || 0) + 1);
  });

  const parentSlots = new Map();
  const childSlots = new Map();
  const channelOccupancy = [];
  const channelSpacing = 18;
  const verticalClearance = 10;
  const fanSpacing = 4;

  edges.sort((a, b) => {
    const aMinY = Math.min(a.startY, a.endY);
    const bMinY = Math.min(b.startY, b.endY);
    if (aMinY !== bMinY) return aMinY - bMinY;

    const aMinX = Math.min(a.startX, a.endX);
    const bMinX = Math.min(b.startX, b.endX);
    if (aMinX !== bMinX) return aMinX - bMinX;

    return a.pathId.localeCompare(b.pathId);
  });

  edges.forEach((edge) => {
    existingPaths.add(edge.pathId);

    const parentSlot = parentSlots.get(edge.parentId) || 0;
    parentSlots.set(edge.parentId, parentSlot + 1);
    const childSlot = childSlots.get(edge.childId) || 0;
    childSlots.set(edge.childId, childSlot + 1);

    const parentTotal = parentTotals.get(edge.parentId) || 1;
    const childTotal = childTotals.get(edge.childId) || 1;
    const startOffset = (parentSlot - ((parentTotal - 1) / 2)) * fanSpacing;
    const endOffset = (childSlot - ((childTotal - 1) / 2)) * fanSpacing;
    const routeStartY = edge.startY + startOffset;
    const routeEndY = edge.endY + endOffset;

    const verticalMin = Math.min(routeStartY, routeEndY);
    const verticalMax = Math.max(routeStartY, routeEndY);
    const forwardEnough = (edge.endX - edge.startX) >= 36;

    let channelX;
    if (forwardEnough) {
      const preferredForwardSpan = Math.max(28, Math.min((edge.endX - edge.startX) / 2, 120));
      channelX = edge.startX + preferredForwardSpan;
    } else {
      channelX = Math.max(edge.startX, edge.endX) + 34;
    }

    while (channelOccupancy.some((channel) =>
      Math.abs(channel.x - channelX) < channelSpacing &&
      rangesOverlap(verticalMin, verticalMax, channel.minY, channel.maxY, verticalClearance)
    )) {
      channelX += channelSpacing;
    }

    channelOccupancy.push({
      x: channelX,
      minY: verticalMin,
      maxY: verticalMax
    });

    const pathPoints = [
      { x: edge.startX, y: edge.startY },
      { x: edge.startX, y: routeStartY },
      { x: channelX, y: routeStartY },
      { x: channelX, y: routeEndY },
      { x: edge.endX, y: routeEndY },
      { x: edge.endX, y: edge.endY }
    ];

    const d = buildRoundedPolylinePath(pathPoints, 7);
    let path = document.getElementById(edge.pathId);
    if (!path) {
      path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.id = edge.pathId;
      path.setAttribute("stroke-width", "2.5");
      path.setAttribute("fill", "none");
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("stroke-dasharray", "none");
      path.style.pointerEvents = 'none';
      svg.appendChild(path);
    }
    path.setAttribute("d", d);
    path.setAttribute("stroke", lineColor);
    path.setAttribute("data-parent-id", String(edge.parentId));
    path.setAttribute("data-child-id", String(edge.childId));
    path.setAttribute("opacity", "0.9");
  });

  // Cleanup orphaned paths
  Array.from(svg.children).forEach((child) => {
    if (child.tagName === 'path' && !existingPaths.has(child.id)) {
      svg.removeChild(child);
    }
  });

  updateHoverEmphasis();
}


let baselineProjectEnd = 0;

function updateProjectStats() {
  const currentEnd = tasks.length > 0 ? Math.max(...tasks.map(t => t.start + t.duration)) : 0;
  document.getElementById('stat-duration').innerText = `${currentEnd} Days`;

  const impactEl = document.getElementById('stat-impact');
  if (baselineProjectEnd > 0 && currentEnd > baselineProjectEnd) {
    impactEl.innerText = `+${currentEnd - baselineProjectEnd} Days Delay`;
    impactEl.classList.remove('hidden');
  } else {
    impactEl.classList.add('hidden');
  }

  // Initialize baseline if not set
  if (baselineProjectEnd === 0 && tasks.length > 0) {
    baselineProjectEnd = currentEnd;
    // baseline set in memory only
  }
}

function clearData() {
  if (confirm('This will delete all tasks and reset progress. Continue?')) {
    tasks = JSON.parse(JSON.stringify(DEFAULT_TASKS));
    baselineProjectEnd = 0;
    render();
  }
}



let dragged = false;
let hoveredTaskId = null;

// Theme Logic
function toggleTheme() {
  if (document.documentElement.classList.contains('dark')) {
    document.documentElement.classList.remove('dark');
    localStorage.setItem('theme', 'light');
  } else {
    document.documentElement.classList.add('dark');
    localStorage.setItem('theme', 'dark');
  }
  updateHoverEmphasis();
}

// Init Theme
if (localStorage.getItem('theme') === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
  document.documentElement.classList.add('dark');
} else {
  document.documentElement.classList.remove('dark');
}

function startDrag(e, task, currentDayWidth) {
  dragged = false;
  hoveredTaskId = null;
  updateHoverEmphasis();
  let startX = e.clientX;
  let originalStart = task.start;

  // Use the dayWidth passed from render() which matches the current zoom level
  const effectiveDayWidth = currentDayWidth || ZOOM_SETTINGS[currentZoom].dayWidth;

  const onMouseMove = (e) => {
    let diffX = e.clientX - startX;
    if (Math.abs(diffX) > 5) dragged = true;

    let dayOffset = Math.round(diffX / effectiveDayWidth);
    let oldStart = task.start;
    task.start = originalStart + dayOffset;

    // Keep inside bounds
    if (task.start < 0) task.start = 0;

    // Move Dependents logic
    const delta = task.start - oldStart;
    if (delta !== 0) moveDependents(task.id, delta);

    render();
  };

  const onMouseUp = () => {
    document.removeEventListener('mousemove', onMouseMove);
    document.removeEventListener('mouseup', onMouseUp);
  };

  document.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mouseup', onMouseUp);
}

// CRUD FUNCTIONS
function addTask() {
  document.getElementById('modal-title').innerText = 'Add New Task';
  document.getElementById('task-id').value = '';
  document.getElementById('task-form').reset();

  // Default to Today
  document.getElementById('modal-task-start-date').value = formatDateForInput(new Date());

  const modal = document.getElementById('task-modal');
  modal.classList.remove('hidden');
  // Small timeout for transition
  setTimeout(() => {
    modal.classList.remove('opacity-0');
    document.getElementById('modal-content').classList.remove('scale-95');
    document.getElementById('modal-content').classList.add('scale-100');
  }, 10);
}

function editTask(task) {
  document.getElementById('modal-title').innerText = 'Edit Task';
  document.getElementById('task-id').value = task.id;
  document.getElementById('modal-task-name').value = task.name;

  // Convert offset to date string
  const taskDate = addDays(PROJECT_START_DATE, task.start);
  document.getElementById('modal-task-start-date').value = formatDateForInput(taskDate);

  document.getElementById('modal-task-duration').value = task.duration;
  document.getElementById('modal-task-deps').value = task.deps.join(', ');

  // Select Radio Button
  const radios = document.getElementsByName('color');
  for (const radio of radios) {
    if (radio.value === task.color) radio.checked = true;
  }

  const modal = document.getElementById('task-modal');
  modal.classList.remove('hidden');
  setTimeout(() => {
    modal.classList.remove('opacity-0');
    document.getElementById('modal-content').classList.remove('scale-95');
    document.getElementById('modal-content').classList.add('scale-100');
  }, 10);
}

function deleteTask(id) {
  if (confirm('Are you sure you want to delete this task?')) {
    tasks = tasks.filter(t => t.id !== id);
    render();
  }
}

function closeModal() {
  const modal = document.getElementById('task-modal');
  modal.classList.add('opacity-0');
  document.getElementById('modal-content').classList.add('scale-95');
  document.getElementById('modal-content').classList.remove('scale-100');

  setTimeout(() => {
    modal.classList.add('hidden');
  }, 300);
}

document.getElementById('task-form').onsubmit = (e) => {
  e.preventDefault();
  const id = document.getElementById('task-id').value;
  const name = document.getElementById('modal-task-name').value;

  // Convert date string back to offset using safe parser
  const dateVal = document.getElementById('modal-task-start-date').value; // YYYY-MM-DD
  const start = getOffsetDays(parseDateFromInput(dateVal));

  const duration = parseInt(document.getElementById('modal-task-duration').value);
  const deps = document.getElementById('modal-task-deps').value.split(',').map(d => parseInt(d.trim())).filter(d => !isNaN(d));
  // Get Checked Radio
  const color = document.querySelector('input[name="color"]:checked').value;

  if (id) {
    // Update
    const task = tasks.find(t => t.id == id);
    task.name = name;
    task.start = start;
    task.duration = duration;
    task.deps = deps;
    task.color = color;
  } else {
    // Create
    const newId = tasks.length > 0 ? Math.max(...tasks.map(t => t.id)) + 1 : 1;
    tasks.push({ id: newId, name, start, duration, deps, color });
  }

  render();
  closeModal();
};

// The Ripple Effect Logic
function moveDependents(parentId, delta) {
  tasks.forEach(t => {
    if (t.deps.includes(parentId)) {
      t.start += delta;
      // Recurse for deeper dependencies
      moveDependents(t.id, delta);
    }
  });
}

// Initialize Timeline Headers (Date Row)
function initTimeline() {
  const header = document.getElementById('timeline-header');
  header.innerHTML = ''; // Start fresh

  const config = ZOOM_SETTINGS[currentZoom];
  // Generate enough columns to cover a reasonable range (e.g., 60 units of whatever we are viewing)
  const units = 60;

  // Calculate cell width once provided it's constant per zoom level
  const cellWidth = config.dayWidth * config.step;

  for (let i = 0; i < units; i++) {
    const cell = document.createElement('div');

    cell.className = "flex-shrink-0 border-r border-slate-100/50 dark:border-slate-800 flex items-center justify-center text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase tracking-wider";
    cell.style.width = cellWidth + 'px';
    cell.innerText = config.label(i);
    header.appendChild(cell);
  }

  // Update Grid Background Scale
  const grid = document.getElementById('gantt-bars-container');
  // The current CSS has `linear-gradient(to right, ...)` which repeats.
  grid.style.backgroundSize = `${cellWidth}px 100%, 20px 20px`;
  // Ensure grid container covers the full timeline width
  grid.style.minWidth = (cellWidth * units) + 'px';
}

async function loadAppData() {
  initZoomInteractions();
  initTaskSearch();
  applyViewZoom();
  updateZoomControlState();
  await loadProjectInfo();
  await loadDevelopers();
  await loadTasks();
}

loadAppData();
