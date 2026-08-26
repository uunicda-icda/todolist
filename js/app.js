/* ==========================================================================
   TaskManager — Lógica de la aplicación
   HTML5 + CSS3 + JavaScript ES6+ + Bootstrap 5 + FullCalendar + localStorage
   ========================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------------------------
     1. CONSTANTES
     ------------------------------------------------------------------------ */
  const STORAGE_KEYS = {
    tasks: 'tm_tasks',
    categories: 'tm_categories',
    theme: 'tm_theme',
    viewMode: 'tm_viewMode',
    initialized: 'tm_initialized',
  };

  // Estados de las tareas
  const STATUS = {
    pending: { label: 'Pendiente', color: '#f59e0b', badge: 'badge-soft-pending', icon: 'bi-circle' },
    'in-progress': { label: 'En progreso', color: '#3b82f6', badge: 'badge-soft-inprogress', icon: 'bi-arrow-repeat' },
    completed: { label: 'Completada', color: '#22c55e', badge: 'badge-soft-completed', icon: 'bi-check-circle' },
    cancelled: { label: 'Cancelada', color: '#94a3b8', badge: 'badge-soft-cancelled', icon: 'bi-x-circle' },
  };

  // Prioridades de las tareas (weight = orden de importancia)
  const PRIORITY = {
    low: { label: 'Baja', color: '#22c55e', badge: 'badge-priority-low', weight: 1 },
    medium: { label: 'Media', color: '#3b82f6', badge: 'badge-priority-medium', weight: 2 },
    high: { label: 'Alta', color: '#f97316', badge: 'badge-priority-high', weight: 3 },
    urgent: { label: 'Urgente', color: '#ef4444', badge: 'badge-priority-urgent', weight: 4 },
  };

  // Categorías iniciales
  const DEFAULT_CATEGORIES = [
    { id: 'work', name: 'Trabajo', color: '#6366f1', icon: 'bi-briefcase' },
    { id: 'personal', name: 'Personal', color: '#ec4899', icon: 'bi-person' },
    { id: 'study', name: 'Estudios', color: '#0ea5e9', icon: 'bi-book' },
    { id: 'shopping', name: 'Compras', color: '#f59e0b', icon: 'bi-cart' },
    { id: 'finance', name: 'Finanzas', color: '#10b981', icon: 'bi-cash-coin' },
    { id: 'health', name: 'Salud', color: '#ef4444', icon: 'bi-heart-pulse' },
    { id: 'other', name: 'Otros', color: '#94a3b8', icon: 'bi-grid' },
  ];

  // Paleta de colores para categorías
  const CATEGORY_COLORS = [
    '#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899',
    '#8b5cf6', '#14b8a6', '#f97316', '#64748b', '#84cc16', '#06b6d4',
  ];

  /* ------------------------------------------------------------------------
     2. ESTADO GLOBAL DE LA APLICACIÓN
     ------------------------------------------------------------------------ */
  const state = {
    tasks: [],
    categories: [],
    theme: 'light',
    viewMode: 'list',
    currentView: 'dashboard',
    filters: { search: '', status: 'all', priority: 'all', category: 'all', date: 'all' },
    sortBy: 'dueDate-asc',
    editingId: null,
    editingCategoryId: null,
    detailsId: null,
    calendar: null,
  };

  // Etiquetas temporales del formulario (chips)
  let currentTags = [];
  // Callback del modal de confirmación
  let confirmCallback = null;

  /* ------------------------------------------------------------------------
     3. AYUDAS DE DOM
     ------------------------------------------------------------------------ */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ------------------------------------------------------------------------
     4. UTILIDADES
     ------------------------------------------------------------------------ */
  const uid = () => {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 't-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  };

  // Fecha actual en formato YYYY-MM-DD (zona horaria local)
  const todayISO = () => {
    const d = new Date();
    const offset = d.getTimezoneOffset();
    return new Date(d.getTime() - offset * 60000).toISOString().slice(0, 10);
  };

  // Suma/resta días a la fecha actual (YYYY-MM-DD)
  const addDays = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const offset = d.getTimezoneOffset();
    return new Date(d.getTime() - offset * 60000).toISOString().slice(0, 10);
  };

  const parseDate = (str) => {
    if (!str) return null;
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
  };

  const escapeHtml = (str) =>
    String(str ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));

  const formatDate = (dateStr, opts = {}) => {
    if (!dateStr) return '—';
    const d = parseDate(dateStr);
    if (!d || isNaN(d)) return '—';
    return d.toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'short',
      ...(opts.year ? { year: 'numeric' } : {}),
    });
  };

  const formatDateTime = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d)) return '—';
    return d.toLocaleString('es-ES', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  };

  // ¿La tarea está vencida? (fecha ya pasó y no está completada/cancelada)
  const isOverdue = (task) => {
    if (!task.dueDate) return false;
    if (task.status === 'completed' || task.status === 'cancelled') return false;
    const today = todayISO();
    if (task.dueDate < today) return true;
    if (task.dueDate === today && task.time) {
      const [h, m] = task.time.split(':').map(Number);
      const now = new Date();
      const due = new Date();
      due.setHours(h, m, 0, 0);
      return now > due;
    }
    return false;
  };

  const getCategory = (id) => state.categories.find((c) => c.id === id) || null;

  /* ------------------------------------------------------------------------
     5. PERSISTENCIA (localStorage)
     ------------------------------------------------------------------------ */
  function loadTasks() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.tasks);
      const parsed = raw ? JSON.parse(raw) : [];
      state.tasks = Array.isArray(parsed) ? parsed : [];
    } catch {
      state.tasks = [];
    }
  }

  function saveTasks() {
    localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(state.tasks));
  }

  function loadCategories() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.categories);
      const parsed = raw ? JSON.parse(raw) : null;
      state.categories = Array.isArray(parsed) ? parsed : DEFAULT_CATEGORIES.map((c) => ({ ...c }));
    } catch {
      state.categories = DEFAULT_CATEGORIES.map((c) => ({ ...c }));
    }
  }

  function saveCategories() {
    localStorage.setItem(STORAGE_KEYS.categories, JSON.stringify(state.categories));
  }

  function loadPrefs() {
    state.theme = localStorage.getItem(STORAGE_KEYS.theme) === 'dark' ? 'dark' : 'light';
    state.viewMode = localStorage.getItem(STORAGE_KEYS.viewMode) === 'cards' ? 'cards' : 'list';
  }

  const isFirstRun = () => localStorage.getItem(STORAGE_KEYS.initialized) === null;

  // Datos de demostración (con fechas relativas al día actual)
  function getDemoTasks() {
    const now = new Date().toISOString();
    return [
      {
        id: uid(), title: 'Preparar presentación', description: 'Preparar la presentación mensual para el equipo.',
        status: 'in-progress', priority: 'high', category: 'work',
        startDate: addDays(-1), dueDate: addDays(0), time: '14:00',
        tags: ['importante', 'proyecto'], notes: 'Incluir los resultados del trimestre.',
        completedAt: null, createdAt: now,
      },
      {
        id: uid(), title: 'Comprar materiales', description: 'Comprar materiales de oficina y papelería.',
        status: 'pending', priority: 'medium', category: 'shopping',
        startDate: '', dueDate: addDays(1), time: '',
        tags: ['compras'], notes: '', completedAt: null, createdAt: now,
      },
      {
        id: uid(), title: 'Reunión con cliente', description: 'Reunión de seguimiento con el cliente principal.',
        status: 'pending', priority: 'urgent', category: 'work',
        startDate: addDays(0), dueDate: addDays(2), time: '09:30',
        tags: ['cliente', 'reunión'], notes: '', completedAt: null, createdAt: now,
      },
      {
        id: uid(), title: 'Finalizar informe', description: 'Cerrar el informe financiero del mes.',
        status: 'completed', priority: 'high', category: 'finance',
        startDate: addDays(-5), dueDate: addDays(-2), time: '',
        tags: ['informe'], notes: '', completedAt: now, createdAt: now,
      },
      {
        id: uid(), title: 'Revisar correos', description: 'Responder los correos pendientes de la bandeja de entrada.',
        status: 'pending', priority: 'low', category: 'personal',
        startDate: '', dueDate: addDays(0), time: '',
        tags: [], notes: '', completedAt: null, createdAt: now,
      },
      {
        id: uid(), title: 'Pagar factura de luz', description: 'Pagar el recibo de electricidad antes del corte.',
        status: 'pending', priority: 'high', category: 'finance',
        startDate: '', dueDate: addDays(-1), time: '',
        tags: ['importante'], notes: '', completedAt: null, createdAt: now,
      },
    ];
  }

  function seedInitialData() {
    state.categories = DEFAULT_CATEGORIES.map((c) => ({ ...c }));
    state.tasks = getDemoTasks();
    saveTasks();
    saveCategories();
    localStorage.setItem(STORAGE_KEYS.initialized, '1');
  }

  /* ------------------------------------------------------------------------
     6. CRUD DE TAREAS
     ------------------------------------------------------------------------ */
  const getTaskById = (id) => state.tasks.find((t) => t.id === id) || null;

  function addTask(data) {
    const task = {
      id: uid(),
      title: data.title,
      description: data.description || '',
      status: data.status,
      priority: data.priority,
      category: data.category || '',
      startDate: data.startDate || '',
      dueDate: data.dueDate || '',
      time: data.time || '',
      tags: Array.isArray(data.tags) ? data.tags : [],
      notes: data.notes || '',
      completedAt: data.status === 'completed' ? new Date().toISOString() : null,
      createdAt: new Date().toISOString(),
    };
    state.tasks.push(task);
    saveTasks();
    return task;
  }

  function updateTask(id, data) {
    const task = getTaskById(id);
    if (!task) return null;
    const wasCompleted = task.status === 'completed';
    Object.assign(task, {
      title: data.title,
      description: data.description || '',
      status: data.status,
      priority: data.priority,
      category: data.category || '',
      startDate: data.startDate || '',
      dueDate: data.dueDate || '',
      time: data.time || '',
      tags: Array.isArray(data.tags) ? data.tags : [],
      notes: data.notes || '',
    });
    if (data.status === 'completed' && !wasCompleted) task.completedAt = new Date().toISOString();
    if (data.status !== 'completed') task.completedAt = null;
    saveTasks();
    return task;
  }

  function deleteTask(id) {
    const before = state.tasks.length;
    state.tasks = state.tasks.filter((t) => t.id !== id);
    if (state.tasks.length < before) saveTasks();
    return state.tasks.length < before;
  }

  // Cambia el estado de una tarea (registra la fecha de finalización al completar)
  function changeTaskStatus(id, status) {
    const task = getTaskById(id);
    if (!task || !STATUS[status]) return;
    task.status = status;
    task.completedAt = status === 'completed' ? new Date().toISOString() : null;
    saveTasks();
    refresh();
  }

  /* ------------------------------------------------------------------------
     7. VALIDACIÓN
     ------------------------------------------------------------------------ */
  function validateTask(data) {
    const errors = {};
    if (!data.title || !data.title.trim()) errors.title = 'El título es obligatorio.';
    if (!data.status || !STATUS[data.status]) errors.status = 'Selecciona un estado válido.';
    if (!data.priority || !PRIORITY[data.priority]) errors.priority = 'Selecciona una prioridad válida.';
    if (!data.dueDate) errors.dueDate = 'La fecha de vencimiento es obligatoria.';
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(data.dueDate)) errors.dueDate = 'La fecha no es válida.';
    if (data.startDate && data.dueDate && data.dueDate < data.startDate) {
      errors.dueDate = 'La fecha de vencimiento no puede ser anterior a la fecha de inicio.';
    }
    return { valid: Object.keys(errors).length === 0, errors };
  }

  const FIELD_MAP = {
    title: '#taskTitle', status: '#taskStatus', priority: '#taskPriority', dueDate: '#taskDueDate',
  };

  function showFormErrors(errors) {
    clearFormErrors($('#taskForm'));
    Object.entries(errors).forEach(([field, message]) => {
      const el = FIELD_MAP[field] ? $(FIELD_MAP[field]) : null;
      if (!el) return;
      el.classList.add('is-invalid');
      const feedback = el.parentElement.querySelector('.invalid-feedback');
      if (feedback) feedback.textContent = message;
    });
  }

  function clearFormErrors(form) {
    form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
  }

  /* ------------------------------------------------------------------------
     8. BÚSQUEDA, FILTROS Y ORDEN
     ------------------------------------------------------------------------ */
  // Búsqueda en título, descripción, categoría y etiquetas
  function searchTasks(task, query) {
    const q = (query || '').trim().toLowerCase();
    if (!q) return true;
    const cat = getCategory(task.category);
    const haystack = [task.title, task.description, cat ? cat.name : '', ...(task.tags || [])]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  }

  const inSameWeek = (dateStr) => {
    const target = parseDate(dateStr);
    if (!target) return false;
    const today = new Date();
    const day = (today.getDay() + 6) % 7; // lunes = 0
    const start = new Date(today);
    start.setDate(today.getDate() - day);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    end.setHours(23, 59, 59, 999);
    return target >= start && target <= end;
  };

  const matchesDateFilter = (task, filter) => {
    if (!task.dueDate) return false;
    const today = todayISO();
    switch (filter) {
      case 'today': return task.dueDate === today;
      case 'tomorrow': return task.dueDate === addDays(1);
      case 'overdue': return isOverdue(task);
      case 'week': return inSameWeek(task.dueDate);
      case 'month': return task.dueDate.slice(0, 7) === today.slice(0, 7);
      case 'next7':
        return task.dueDate >= today && task.dueDate <= addDays(7) && task.status !== 'completed' && task.status !== 'cancelled';
      default: return true;
    }
  };

  function sortTasks(list) {
    const [by, order] = state.sortBy.split('-');
    const sorted = [...list];
    const dueVal = (t) => t.dueDate || '9999-12-31';
    sorted.sort((a, b) => {
      switch (by) {
        case 'priority':
          return (PRIORITY[b.priority]?.weight ?? 0) - (PRIORITY[a.priority]?.weight ?? 0);
        case 'alpha':
          return a.title.localeCompare(b.title, 'es') * (order === 'desc' ? -1 : 1);
        case 'createdAt':
          return (b.createdAt || '').localeCompare(a.createdAt || '');
        case 'dueDate':
        default:
          return dueVal(a).localeCompare(dueVal(b)) * (order === 'desc' ? -1 : 1);
      }
    });
    return sorted;
  }

  // Aplica todos los filtros + búsqueda + orden
  function filterTasks() {
    const { search, status, priority, category, date } = state.filters;
    const list = state.tasks.filter((t) => {
      if (status === 'overdue') {
        if (!isOverdue(t)) return false;
      } else if (status !== 'all' && t.status !== status) {
        return false;
      }
      if (priority !== 'all' && t.priority !== priority) return false;
      if (category !== 'all' && t.category !== category) return false;
      if (date !== 'all' && !matchesDateFilter(t, date)) return false;
      if (search && !searchTasks(t, search)) return false;
      return true;
    });
    return sortTasks(list);
  }

  /* ------------------------------------------------------------------------
     9. BADGES Y FRAGMENTOS DE HTML
     ------------------------------------------------------------------------ */
  const statusBadge = (task) => {
    const s = STATUS[task.status] || STATUS.pending;
    return `<span class="badge ${s.badge}"><i class="bi ${s.icon}"></i>${s.label}</span>`;
  };

  const priorityBadge = (task) => {
    const p = PRIORITY[task.priority] || PRIORITY.low;
    return `<span class="badge ${p.badge}"><i class="bi bi-flag-fill"></i>${p.label}</span>`;
  };

  const categoryBadge = (task) => {
    const cat = getCategory(task.category);
    if (!cat) return '';
    return `<span class="badge badge-category"><span class="legend-dot" style="background:${cat.color}"></span>${escapeHtml(cat.name)}</span>`;
  };

  const tagBadge = (tag) => `<span class="badge badge-tag">#${escapeHtml(tag)}</span>`;

  // Color de acento / calendario según estado o prioridad
  const eventColor = (task) => (task.priority === 'urgent' ? PRIORITY.urgent.color : (STATUS[task.status] || STATUS.pending).color);

  const statusDropdownHTML = (task) => {
    const s = STATUS[task.status] || STATUS.pending;
    return `
      <div class="dropdown status-dropdown">
        <button class="status-dropdown-toggle dropdown-toggle" type="button" data-bs-toggle="dropdown" aria-expanded="false" aria-label="Cambiar estado" title="Cambiar estado">
          <span class="badge ${s.badge}"><i class="bi ${s.icon}"></i>${s.label}</span>
        </button>
        <ul class="dropdown-menu dropdown-menu-end">
          ${Object.entries(STATUS).map(([key, st]) => `
            <li><button type="button" class="dropdown-item ${key === task.status ? 'active' : ''}" data-action="change-status" data-id="${task.id}" data-status="${key}">
              <span class="legend-dot" style="background:${st.color}"></span>${st.label}
            </button></li>`).join('')}
        </ul>
      </div>`;
  };

  const emptyStateHTML = (icon = 'bi-inbox', title = 'No se encontraron tareas', text = 'Prueba a ajustar los filtros o crea una nueva tarea.') => `
    <div class="empty-state">
      <div class="empty-icon"><i class="bi ${icon}"></i></div>
      <h6>${title}</h6>
      <p>${text}</p>
      <button type="button" class="btn btn-primary" data-action="new-task"><i class="bi bi-plus-lg"></i> Nueva tarea</button>
    </div>`;

  const smallEmpty = (icon, title, text) => `
    <div class="empty-state" style="padding:2rem 1rem">
      <div class="empty-icon" style="width:64px;height:64px;font-size:1.6rem"><i class="bi ${icon}"></i></div>
      <h6>${title}</h6>
      <p>${text}</p>
    </div>`;

  /* ------------------------------------------------------------------------
     10. RENDERIZADO DE LA LISTA DE TAREAS
     ------------------------------------------------------------------------ */
  function taskRowHTML(task) {
    const done = task.status === 'completed';
    const overdue = isOverdue(task);
    return `
      <div class="task-row">
        <input class="form-check-input" type="checkbox" data-action="toggle-complete" data-id="${task.id}" ${done ? 'checked' : ''} aria-label="Marcar ${escapeHtml(task.title)} como completada" />
        <div class="task-row-main" data-action="view" data-id="${task.id}">
          <p class="task-row-title ${done ? 'is-done' : ''}">${escapeHtml(task.title)}</p>
          ${task.description ? `<p class="task-row-desc">${escapeHtml(task.description)}</p>` : ''}
          <div class="task-row-badges">
            ${priorityBadge(task)}
            ${categoryBadge(task)}
            ${(task.tags || []).map(tagBadge).join('')}
            ${overdue ? '<span class="badge badge-soft-overdue"><i class="bi bi-exclamation-triangle"></i> Vencida</span>' : ''}
          </div>
        </div>
        ${statusDropdownHTML(task)}
        <div class="task-row-meta">
          <span class="meta-date"><i class="bi bi-calendar3"></i> ${formatDate(task.dueDate)}</span>
          ${task.time ? `<span><i class="bi bi-clock"></i> ${escapeHtml(task.time)}</span>` : ''}
        </div>
        <div class="task-row-actions">
          <button class="btn btn-icon" type="button" data-action="view" data-id="${task.id}" aria-label="Ver tarea" title="Ver"><i class="bi bi-eye"></i></button>
          <button class="btn btn-icon" type="button" data-action="edit" data-id="${task.id}" aria-label="Editar tarea" title="Editar"><i class="bi bi-pencil"></i></button>
          <button class="btn btn-icon text-danger" type="button" data-action="delete" data-id="${task.id}" aria-label="Eliminar tarea" title="Eliminar"><i class="bi bi-trash"></i></button>
        </div>
      </div>`;
  }

  function taskCardHTML(task) {
    const done = task.status === 'completed';
    const overdue = isOverdue(task);
    return `
      <div class="task-card" style="--card-accent: ${eventColor(task)}">
        <div class="task-card-top">
          <h6 class="task-card-title ${done ? 'is-done' : ''}" data-action="view" data-id="${task.id}">${escapeHtml(task.title)}</h6>
          <input class="form-check-input" type="checkbox" data-action="toggle-complete" data-id="${task.id}" ${done ? 'checked' : ''} aria-label="Marcar ${escapeHtml(task.title)} como completada" />
        </div>
        <p class="task-card-desc">${task.description ? escapeHtml(task.description) : ''}</p>
        <div class="task-card-badges">
          ${statusDropdownHTML(task)}
          ${priorityBadge(task)}
          ${categoryBadge(task)}
          ${overdue ? '<span class="badge badge-soft-overdue"><i class="bi bi-exclamation-triangle"></i> Vencida</span>' : ''}
          ${(task.tags || []).map(tagBadge).join('')}
        </div>
        <div class="task-card-footer">
          <div class="task-card-meta">
            <span class="${overdue ? 'due-overdue' : ''}"><i class="bi bi-calendar3"></i> ${formatDate(task.dueDate)}</span>
            ${task.time ? `<span><i class="bi bi-clock"></i> ${escapeHtml(task.time)}</span>` : ''}
          </div>
          <div class="task-card-actions">
            <button class="btn btn-icon" type="button" data-action="view" data-id="${task.id}" aria-label="Ver tarea" title="Ver"><i class="bi bi-eye"></i></button>
            <button class="btn btn-icon" type="button" data-action="edit" data-id="${task.id}" aria-label="Editar tarea" title="Editar"><i class="bi bi-pencil"></i></button>
            <button class="btn btn-icon text-danger" type="button" data-action="delete" data-id="${task.id}" aria-label="Eliminar tarea" title="Eliminar"><i class="bi bi-trash"></i></button>
          </div>
        </div>
      </div>`;
  }

  function renderTasks() {
    const list = filterTasks();
    const container = $('#taskListContainer');
    const statusTitles = {
      all: 'Mis tareas', pending: 'Pendientes', 'in-progress': 'En progreso',
      completed: 'Completadas', cancelled: 'Canceladas', overdue: 'Vencidas',
    };
    $('#tasksTitle').textContent = statusTitles[state.filters.status] || 'Mis tareas';
    $('#taskCount').textContent = `${list.length} ${list.length === 1 ? 'tarea' : 'tareas'}`;

    if (list.length === 0) {
      container.innerHTML = emptyStateHTML();
      return;
    }
    container.innerHTML = state.viewMode === 'cards'
      ? `<div class="task-cards-grid">${list.map(taskCardHTML).join('')}</div>`
      : `<div class="task-list">${list.map(taskRowHTML).join('')}</div>`;
    initDropdowns();
  }

  // Inicializa los dropdowns de Bootstrap creados dinámicamente
  function initDropdowns() {
    if (typeof bootstrap === 'undefined' || !bootstrap.Dropdown) return;
    $$('.status-dropdown .dropdown-toggle').forEach((toggle) => {
      if (!bootstrap.Dropdown.getInstance(toggle)) new bootstrap.Dropdown(toggle);
    });
  }

  /* ------------------------------------------------------------------------
     11. DASHBOARD
     ------------------------------------------------------------------------ */
  function updateStatistics() {
    const counts = { pending: 0, 'in-progress': 0, completed: 0, cancelled: 0, overdue: 0 };
    state.tasks.forEach((t) => {
      if (counts[t.status] !== undefined) counts[t.status]++;
      if (isOverdue(t)) counts.overdue++;
    });

    $('#statTotal').textContent = state.tasks.length;
    $('#statPending').textContent = counts.pending;
    $('#statInProgress').textContent = counts['in-progress'];
    $('#statCompleted').textContent = counts.completed;
    $('#statOverdue').textContent = counts.overdue;

    setBadge('#badgePending', counts.pending);
    setBadge('#badgeInProgress', counts['in-progress']);
    setBadge('#badgeCompleted', counts.completed);
    setBadge('#badgeOverdue', counts.overdue);

    const pct = state.tasks.length ? Math.round((counts.completed / state.tasks.length) * 100) : 0;
    $('#sidebarProgressBar').style.width = `${pct}%`;
    $('#sidebarProgressPercent').textContent = `${pct}%`;
    $('#sidebarProgressWrap').setAttribute('aria-valuenow', pct);
  }

  function setBadge(sel, value) {
    const el = $(sel);
    if (!el) return;
    if (value > 0) {
      el.hidden = false;
      el.textContent = value;
    } else {
      el.hidden = true;
    }
  }

  function renderGreeting() {
    const now = new Date();
    const hour = now.getHours();
    const greeting = hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches';
    $('#dashboardGreeting').textContent = `${greeting}, Usuario 👋`;
    const dateStr = now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    $('#dashboardDate').textContent = dateStr;
    $('#topbarDate').textContent = now.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' });
  }

  const miniTaskHTML = (task) => {
    const done = task.status === 'completed';
    return `
      <div class="mini-task">
        <input class="form-check-input" type="checkbox" data-action="toggle-complete" data-id="${task.id}" ${done ? 'checked' : ''} aria-label="Marcar ${escapeHtml(task.title)} como completada" />
        <div class="mini-task-body" data-action="view" data-id="${task.id}">
          <p class="mini-task-title ${done ? 'is-done' : ''}">${escapeHtml(task.title)}</p>
          <div class="mini-task-meta">
            ${task.time ? `<span><i class="bi bi-clock"></i> ${escapeHtml(task.time)}</span>` : ''}
            ${priorityBadge(task)}
            ${categoryBadge(task)}
          </div>
        </div>
      </div>`;
  };

  function renderTodayTasks() {
    const container = $('#todayTasksContainer');
    const today = todayISO();
    const todays = state.tasks.filter((t) => t.dueDate === today);
    if (todays.length === 0) {
      container.innerHTML = smallEmpty('bi-sun', 'No hay tareas para hoy', 'Disfruta de un día despejado o crea una nueva tarea.');
      return;
    }
    const order = ['in-progress', 'pending', 'completed', 'cancelled'];
    container.innerHTML = order.map((status) => {
      const items = todays.filter((t) => t.status === status);
      if (!items.length) return '';
      return `
        <div class="today-group">
          <div class="today-group-label"><span class="legend-dot" style="background:${STATUS[status].color}"></span>${STATUS[status].label} (${items.length})</div>
          ${items.map(miniTaskHTML).join('')}
        </div>`;
    }).join('');
  }

  function renderUpcomingTasks() {
    const container = $('#upcomingTasksContainer');
    const today = todayISO();
    const upcoming = state.tasks
      .filter((t) => t.dueDate && t.dueDate >= today && t.status !== 'completed' && t.status !== 'cancelled')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    if (upcoming.length === 0) {
      container.innerHTML = smallEmpty('bi-calendar-check', 'No hay próximas tareas', 'Todas tus tareas están al día.');
      return;
    }
    container.innerHTML = upcoming.slice(0, 6).map((task) => `
      <div class="mini-task">
        <input class="form-check-input" type="checkbox" data-action="toggle-complete" data-id="${task.id}" aria-label="Marcar ${escapeHtml(task.title)} como completada" />
        <div class="mini-task-body" data-action="view" data-id="${task.id}">
          <p class="mini-task-title">${escapeHtml(task.title)}</p>
          <div class="mini-task-meta">
            <span><i class="bi bi-calendar3"></i> ${formatDate(task.dueDate)}</span>
            ${priorityBadge(task)}
            ${categoryBadge(task)}
          </div>
        </div>
      </div>`).join('');
  }

  const distRow = (label, color, count, pct) => `
    <div class="dist-row">
      <div class="dist-head">
        <span class="dist-name"><span class="legend-dot" style="background:${color}"></span>${label}</span>
        <span class="dist-count">${count} · ${pct}%</span>
      </div>
      <div class="dist-bar"><div class="dist-bar-fill" style="width:${pct}%;background:${color}"></div></div>
    </div>`;

  function renderDistributions() {
    const total = state.tasks.length || 1;
    const statusCounts = {};
    const priorityCounts = {};
    state.tasks.forEach((t) => {
      statusCounts[t.status] = (statusCounts[t.status] || 0) + 1;
      priorityCounts[t.priority] = (priorityCounts[t.priority] || 0) + 1;
    });
    $('#statusDistribution').innerHTML = Object.entries(STATUS).map(([key, s]) => {
      const n = statusCounts[key] || 0;
      return distRow(s.label, s.color, n, Math.round((n / total) * 100));
    }).join('');
    $('#priorityDistribution').innerHTML = Object.entries(PRIORITY).map(([key, p]) => {
      const n = priorityCounts[key] || 0;
      return distRow(p.label, p.color, n, Math.round((n / total) * 100));
    }).join('');
  }

  function renderDashboard() {
    updateStatistics();
    renderGreeting();
    renderTodayTasks();
    renderUpcomingTasks();
    renderDistributions();
  }

  /* ------------------------------------------------------------------------
     12. CATEGORÍAS
     ------------------------------------------------------------------------ */
  function populateCategorySelects() {
    const filterSel = $('#filterCategory');
    const taskSel = $('#taskCategory');
    const filterValue = filterSel.value;
    const taskValue = taskSel.value;
    const opts = state.categories.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    filterSel.innerHTML = '<option value="all">Categoría: Todas</option>' + opts;
    taskSel.innerHTML = '<option value="">Sin categoría</option>' + opts;
    if (Array.from(filterSel.options).some((o) => o.value === filterValue)) filterSel.value = filterValue;
    if (Array.from(taskSel.options).some((o) => o.value === taskValue)) taskSel.value = taskValue;
  }

  function renderCategories() {
    const grid = $('#categoriesGrid');
    const counts = {};
    state.tasks.forEach((t) => { counts[t.category] = (counts[t.category] || 0) + 1; });

    if (state.categories.length === 0) {
      grid.innerHTML = `<div class="col-12">${emptyStateHTML('bi-tags', 'No hay categorías', 'Crea tu primera categoría para organizar tus tareas.')}</div>`;
    } else {
      grid.innerHTML = state.categories.map((cat) => {
        const n = counts[cat.id] || 0;
        return `
          <div class="col-12 col-sm-6 col-xl-4">
            <div class="category-card">
              <div class="category-swatch" style="background:${cat.color}"><i class="bi ${cat.icon}"></i></div>
              <div class="category-info">
                <h6 class="category-name">${escapeHtml(cat.name)}</h6>
                <span class="category-count">${n} ${n === 1 ? 'tarea' : 'tareas'}</span>
              </div>
              <div class="category-actions">
                <button class="btn btn-icon" type="button" data-action="edit-category" data-id="${cat.id}" aria-label="Editar categoría" title="Editar"><i class="bi bi-pencil"></i></button>
                <button class="btn btn-icon text-danger" type="button" data-action="delete-category" data-id="${cat.id}" aria-label="Eliminar categoría" title="Eliminar"><i class="bi bi-trash"></i></button>
              </div>
            </div>
          </div>`;
      }).join('');
    }
    populateCategorySelects();
  }

  /* ------------------------------------------------------------------------
     13. CALENDARIO (FullCalendar)
     ------------------------------------------------------------------------ */
  function renderCalendar() {
    const el = $('#calendar');
    if (!el) return;
    if (typeof FullCalendar === 'undefined') {
      el.innerHTML = `<div class="empty-state">
        <div class="empty-icon"><i class="bi bi-wifi-off"></i></div>
        <h6>No se pudo cargar el calendario</h6>
        <p>Revisa tu conexión a internet para cargar FullCalendar desde el CDN.</p>
      </div>`;
      return;
    }

    const events = state.tasks
      .filter((t) => t.dueDate)
      .map((t) => ({
        id: t.id,
        title: t.title,
        start: t.time ? `${t.dueDate}T${t.time}` : t.dueDate,
        allDay: !t.time,
        backgroundColor: eventColor(t),
        borderColor: eventColor(t),
        textColor: '#ffffff',
      }));

    if (state.calendar) {
      state.calendar.removeAllEvents();
      // Elimina las fuentes anteriores para evitar acumular fuentes vacías
      state.calendar.getEventSources().forEach((src) => src.remove());
      state.calendar.addEventSource(events);
      state.calendar.updateSize();
      return;
    }

    state.calendar = new FullCalendar.Calendar(el, {
      locale: 'es',
      initialView: 'dayGridMonth',
      headerToolbar: {
        left: 'prev,next today',
        center: 'title',
        right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek',
      },
      buttonText: { today: 'Hoy', month: 'Mes', week: 'Semana', day: 'Día', list: 'Lista' },
      dayMaxEvents: true,
      height: 'auto',
      events,
      // Clic en un día (vacío) → nueva tarea con esa fecha
      dateClick: (info) => openTaskModal(null, { dueDate: info.dateStr }),
      // Clic en una tarea → ver/editar detalles
      eventClick: (info) => openTaskDetails(info.event.id),
    });
    state.calendar.render();
  }

  /* ------------------------------------------------------------------------
     14. MODALES
     ------------------------------------------------------------------------ */
  function openTaskModal(id = null, preset = {}) {
    const form = $('#taskForm');
    form.reset();
    clearFormErrors(form);
    state.editingId = id;
    currentTags = [];
    populateCategorySelects();

    if (id) {
      const task = getTaskById(id);
      if (!task) return;
      $('#taskModalLabel').innerHTML = '<i class="bi bi-pencil-square me-2"></i>Editar tarea';
      $('#taskTitle').value = task.title || '';
      $('#taskDescription').value = task.description || '';
      $('#taskStatus').value = task.status || 'pending';
      $('#taskPriority').value = task.priority || 'medium';
      $('#taskCategory').value = task.category || '';
      $('#taskStartDate').value = task.startDate || '';
      $('#taskDueDate').value = task.dueDate || '';
      $('#taskTime').value = task.time || '';
      $('#taskNotes').value = task.notes || '';
      currentTags = [...(task.tags || [])];
    } else {
      $('#taskModalLabel').innerHTML = '<i class="bi bi-plus-square me-2"></i>Nueva tarea';
      $('#taskStatus').value = 'pending';
      $('#taskPriority').value = 'medium';
      $('#taskCategory').value = '';
      $('#taskStartDate').value = preset.startDate || '';
      $('#taskDueDate').value = preset.dueDate || '';
      $('#taskTime').value = preset.time || '';
    }
    renderTagsChips();
    bootstrap.Modal.getOrCreateInstance('#taskModal').show();
    setTimeout(() => $('#taskTitle').focus(), 350);
  }

  // Abre el modal en modo edición (alias solicitado)
  const editTask = (id) => openTaskModal(id);

  function handleTaskFormSubmit(e) {
    e.preventDefault();
    const data = {
      title: $('#taskTitle').value.trim(),
      description: $('#taskDescription').value.trim(),
      status: $('#taskStatus').value,
      priority: $('#taskPriority').value,
      category: $('#taskCategory').value || '',
      startDate: $('#taskStartDate').value,
      dueDate: $('#taskDueDate').value,
      time: $('#taskTime').value,
      tags: [...currentTags],
      notes: $('#taskNotes').value.trim(),
    };
    const { valid, errors } = validateTask(data);
    showFormErrors(errors);
    if (!valid) {
      showToast('No se pudo guardar la tarea. Revisa los campos marcados.', 'error');
      return;
    }
    if (state.editingId) {
      updateTask(state.editingId, data);
      showToast('Tarea actualizada correctamente.', 'success');
    } else {
      addTask(data);
      showToast('Tarea creada correctamente.', 'success');
    }
    bootstrap.Modal.getOrCreateInstance('#taskModal').hide();
    refresh();
  }

  function openTaskDetails(id) {
    const task = getTaskById(id);
    if (!task) return;
    state.detailsId = id;
    $('#detailsBody').innerHTML = detailsHTML(task);
    bootstrap.Modal.getOrCreateInstance('#detailsModal').show();
  }

  function detailsHTML(task) {
    const cat = getCategory(task.category);
    const overdue = isOverdue(task);
    const rows = [
      ['Estado', statusBadge(task)],
      ['Prioridad', priorityBadge(task)],
      ['Categoría', cat ? categoryBadge(task) : '<span class="text-muted">Sin categoría</span>'],
      ['Fecha de creación', formatDateTime(task.createdAt)],
      ['Fecha de inicio', formatDate(task.startDate)],
      ['Fecha de vencimiento', overdue ? `<span class="text-danger">${formatDate(task.dueDate)} · vencida</span>` : formatDate(task.dueDate)],
      ['Hora', task.time ? escapeHtml(task.time) : '<span class="text-muted">Sin hora</span>'],
      ['Etiquetas', (task.tags || []).length ? task.tags.map(tagBadge).join(' ') : '<span class="text-muted">Sin etiquetas</span>'],
      ['Notas', task.notes ? escapeHtml(task.notes) : '<span class="text-muted">Sin notas</span>'],
    ];
    return `
      <h5 class="details-title mb-3">${escapeHtml(task.title)}</h5>
      ${task.description ? `<p class="details-desc">${escapeHtml(task.description)}</p>` : ''}
      ${rows.map(([label, value]) => `
        <div class="detail-item">
          <span class="detail-label">${label}</span>
          <span class="detail-value">${value}</span>
        </div>`).join('')}`;
  }

  function confirmDeleteTask(id) {
    const task = getTaskById(id);
    if (!task) return;
    showConfirm({
      title: 'Eliminar tarea',
      message: `¿Estás seguro de que deseas eliminar la tarea "<strong>${escapeHtml(task.title)}</strong>"? Esta acción no se puede deshacer.`,
      confirmText: 'Eliminar',
      danger: true,
      onConfirm: () => {
        deleteTask(id);
        showToast('Tarea eliminada.', 'info');
        refresh();
      },
    });
  }

  function showConfirm({ title, message, confirmText = 'Confirmar', danger = false, onConfirm }) {
    $('#confirmTitle').textContent = title;
    $('#confirmMessage').innerHTML = message;
    const btn = $('#confirmActionBtn');
    btn.innerHTML = `<i class="bi bi-check-lg"></i> ${confirmText}`;
    btn.classList.toggle('btn-danger', danger);
    btn.classList.toggle('btn-primary', !danger);
    confirmCallback = onConfirm;
    bootstrap.Modal.getOrCreateInstance('#confirmModal').show();
  }

  /* --- Modal de categoría --- */
  function openCategoryModal(id = null) {
    const form = $('#categoryForm');
    form.reset();
    $('#categoryName').classList.remove('is-invalid');
    state.editingCategoryId = id;
    if (id) {
      const cat = state.categories.find((c) => c.id === id);
      if (!cat) return;
      $('#categoryModalLabel').innerHTML = '<i class="bi bi-pencil-square me-2"></i>Editar categoría';
      $('#categoryName').value = cat.name;
      $('#categoryColor').value = cat.color;
      $('#categoryIcon').value = cat.icon;
    } else {
      $('#categoryModalLabel').innerHTML = '<i class="bi bi-tag me-2"></i>Nueva categoría';
      $('#categoryName').value = '';
      $('#categoryColor').value = CATEGORY_COLORS[0];
      $('#categoryIcon').value = 'bi-briefcase';
    }
    renderColorSwatches($('#categoryColor').value);
    bootstrap.Modal.getOrCreateInstance('#categoryModal').show();
    setTimeout(() => $('#categoryName').focus(), 350);
  }

  function renderColorSwatches(selected) {
    $('#colorSwatches').innerHTML = CATEGORY_COLORS.map((c) => `
      <button type="button" class="color-swatch ${c === selected ? 'is-selected' : ''}" data-color="${c}" style="background:${c}" aria-label="Color ${c}"></button>
    `).join('');
  }

  function handleCategoryFormSubmit(e) {
    e.preventDefault();
    const name = $('#categoryName').value.trim();
    const color = $('#categoryColor').value;
    const icon = $('#categoryIcon').value;
    if (!name) {
      $('#categoryName').classList.add('is-invalid');
      showToast('No se pudo guardar la categoría. El nombre es obligatorio.', 'error');
      return;
    }
    if (state.editingCategoryId) {
      const cat = state.categories.find((c) => c.id === state.editingCategoryId);
      if (cat) {
        cat.name = name;
        cat.color = color;
        cat.icon = icon;
      }
      showToast('Categoría actualizada correctamente.', 'success');
    } else {
      state.categories.push({ id: uid(), name, color, icon });
      showToast('Categoría creada correctamente.', 'success');
    }
    bootstrap.Modal.getOrCreateInstance('#categoryModal').hide();
    refresh();
  }

  function confirmDeleteCategory(id) {
    const cat = state.categories.find((c) => c.id === id);
    if (!cat) return;
    const fallback = state.categories.find((c) => c.id === 'other') || state.categories.find((c) => c.id !== id);
    const used = state.tasks.filter((t) => t.category === id).length;
    showConfirm({
      title: 'Eliminar categoría',
      message: `¿Estás seguro de que deseas eliminar la categoría "<strong>${escapeHtml(cat.name)}</strong>"?${
        used ? ` Las ${used} tareas asociadas se moverán a "${fallback ? escapeHtml(fallback.name) : 'Sin categoría'}".` : ''}`,
      confirmText: 'Eliminar',
      danger: true,
      onConfirm: () => {
        state.tasks.forEach((t) => { if (t.category === id) t.category = fallback ? fallback.id : ''; });
        state.categories = state.categories.filter((c) => c.id !== id);
        saveTasks();
        saveCategories();
        showToast('Categoría eliminada.', 'info');
        refresh();
      },
    });
  }

  /* ------------------------------------------------------------------------
     15. ETIQUETAS (chips del formulario)
     ------------------------------------------------------------------------ */
  function renderTagsChips() {
    $('#tagsChips').innerHTML = currentTags.map((tag) => `
      <span class="tag-chip">#${escapeHtml(tag)}
        <button type="button" class="tag-remove" data-tag-remove="${escapeHtml(tag)}" aria-label="Quitar etiqueta ${escapeHtml(tag)}"><i class="bi bi-x-lg"></i></button>
      </span>`).join('');
  }

  function addTag(raw) {
    const tag = String(raw ?? '').trim().replace(/^#+/, '').replace(/\s+/g, ' ');
    if (!tag) return;
    if (!currentTags.includes(tag)) currentTags.push(tag);
    $('#taskTagsInput').value = '';
    renderTagsChips();
  }

  function removeTag(tag) {
    currentTags = currentTags.filter((t) => t !== tag);
    renderTagsChips();
  }

  /* ------------------------------------------------------------------------
     16. TOASTS
     ------------------------------------------------------------------------ */
  function showToast(message, type = 'info') {
    const icons = {
      success: 'bi-check-circle-fill',
      error: 'bi-x-circle-fill',
      info: 'bi-info-circle-fill',
      warning: 'bi-exclamation-triangle-fill',
    };
    const el = document.createElement('div');
    el.className = `toast app-toast toast-${type}`;
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = `
      <div class="toast-body">
        <span class="toast-icon"><i class="bi ${icons[type] || icons.info}"></i></span>
        <span>${escapeHtml(message)}</span>
        <button type="button" class="btn-close ms-auto" data-bs-dismiss="toast" aria-label="Cerrar"></button>
      </div>`;
    $('#toastContainer').appendChild(el);
    const toast = new bootstrap.Toast(el, { delay: 3200 });
    el.addEventListener('hidden.bs.toast', () => el.remove());
    toast.show();
  }

  /* ------------------------------------------------------------------------
     17. TEMA Y MODO DE VISTA
     ------------------------------------------------------------------------ */
  function setTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute('data-bs-theme', theme);
    const icon = $('#themeToggle i');
    icon.className = theme === 'dark' ? 'bi bi-sun' : 'bi bi-moon-stars';
    $('#themeToggle').setAttribute('aria-label', theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro');
    localStorage.setItem(STORAGE_KEYS.theme, theme);
    const radio = document.querySelector(`input[name="settingTheme"][value="${theme}"]`);
    if (radio) radio.checked = true;
  }

  function toggleDarkMode() {
    const next = state.theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    showToast(next === 'dark' ? 'Modo oscuro activado.' : 'Modo claro activado.', 'info');
  }

  function setViewMode(mode) {
    state.viewMode = mode;
    localStorage.setItem(STORAGE_KEYS.viewMode, mode);
    $('#viewListBtn').classList.toggle('is-active', mode === 'list');
    $('#viewListBtn').setAttribute('aria-pressed', String(mode === 'list'));
    $('#viewCardsBtn').classList.toggle('is-active', mode === 'cards');
    $('#viewCardsBtn').setAttribute('aria-pressed', String(mode === 'cards'));
    const radio = document.querySelector(`input[name="settingView"][value="${mode}"]`);
    if (radio) radio.checked = true;
    renderTasks();
  }

  /* ------------------------------------------------------------------------
     18. NAVEGACIÓN
     ------------------------------------------------------------------------ */
  function setActiveSidebarLink() {
    $$('.sidebar-link').forEach((link) => {
      let active = false;
      if (state.currentView === 'tasks') {
        active = link.dataset.view === 'tasks' && (link.dataset.filterStatus || 'all') === state.filters.status;
      } else {
        active = link.dataset.view === state.currentView && !link.dataset.filterStatus;
      }
      link.classList.toggle('is-active', active);
    });
  }

  function resetFilters(overrides = {}) {
    state.filters = { search: '', status: 'all', priority: 'all', category: 'all', date: 'all', ...overrides };
    $('#taskSearch').value = state.filters.search;
    $('#globalSearch').value = state.filters.search;
    $('#filterStatus').value = state.filters.status;
    $('#filterPriority').value = state.filters.priority;
    $('#filterCategory').value = state.filters.category;
    $('#filterDate').value = state.filters.date;
  }

  function navigate(view, { status, date } = {}) {
    state.currentView = view;
    if (view === 'tasks') {
      if (status !== undefined) resetFilters({ status });
      else if (date !== undefined) resetFilters({ date });
    }
    $$('.view').forEach((v) => v.classList.toggle('is-active', v.dataset.view === view));
    setActiveSidebarLink();
    closeSidebar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (view === 'tasks') renderTasks();
    if (view === 'categories') renderCategories();
    if (view === 'calendar') {
      setTimeout(() => {
        renderCalendar();
        if (state.calendar) state.calendar.updateSize();
      }, 80);
    }
  }

  /* ------------------------------------------------------------------------
     19. SIDEBAR (responsive)
     ------------------------------------------------------------------------ */
  function toggleSidebar() {
    const open = document.body.classList.toggle('sidebar-open');
    $('#sidebarToggle').setAttribute('aria-expanded', String(open));
  }

  function closeSidebar() {
    document.body.classList.remove('sidebar-open');
    $('#sidebarToggle').setAttribute('aria-expanded', 'false');
  }

  /* ------------------------------------------------------------------------
     20. EVENTOS
     ------------------------------------------------------------------------ */
  function handleDocumentClick(e) {
    // Acciones con data-action
    const actionEl = e.target.closest('[data-action]');
    if (actionEl) {
      const action = actionEl.dataset.action;
      const id = actionEl.dataset.id;
      switch (action) {
        case 'new-task': openTaskModal(); break;
        case 'view': openTaskDetails(id); break;
        case 'edit': editTask(id); break;
        case 'delete': confirmDeleteTask(id); break;
        case 'change-status': changeTaskStatus(id, actionEl.dataset.status); showToast('Estado actualizado.', 'info'); break;
        case 'edit-category': openCategoryModal(id); break;
        case 'delete-category': confirmDeleteCategory(id); break;
      }
      return;
    }
    // Sugerencia de etiqueta
    const tagEl = e.target.closest('[data-tag]');
    if (tagEl) { addTag(tagEl.dataset.tag); return; }
    // Quitar etiqueta
    const removeEl = e.target.closest('[data-tag-remove]');
    if (removeEl) { removeTag(removeEl.dataset.tagRemove); return; }
    // Color de categoría
    const colorEl = e.target.closest('[data-color]');
    if (colorEl) {
      $('#categoryColor').value = colorEl.dataset.color;
      $$('#colorSwatches .color-swatch').forEach((s) => s.classList.toggle('is-selected', s.dataset.color === colorEl.dataset.color));
      return;
    }
    // Navegación (sidebar, tarjetas de estadísticas, "ver todas")
    const navEl = e.target.closest('[data-view]');
    if (navEl) {
      e.preventDefault();
      navigate(navEl.dataset.view, { status: navEl.dataset.filterStatus, date: navEl.dataset.filterDate });
      return;
    }
  }

  function handleDocumentChange(e) {
    const el = e.target.closest('[data-action="toggle-complete"]');
    if (!el) return;
    const task = getTaskById(el.dataset.id);
    if (!task) return;
    const target = el.checked ? 'completed' : 'pending';
    changeTaskStatus(task.id, target);
    if (el.checked) showToast('¡Tarea completada! 🎉', 'success');
    else showToast('Tarea marcada como pendiente.', 'info');
  }

  function bindEvents() {
    // Delegación
    document.addEventListener('click', handleDocumentClick);
    document.addEventListener('change', handleDocumentChange);

    // Sidebar
    $('#sidebarToggle').addEventListener('click', toggleSidebar);
    $('#sidebarBackdrop').addEventListener('click', closeSidebar);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSidebar(); });

    // Header
    $('#themeToggle').addEventListener('click', toggleDarkMode);
    $('#newTaskBtn').addEventListener('click', () => openTaskModal());
    $('#fabNewTask').addEventListener('click', () => openTaskModal());

    // Búsqueda
    $('#globalSearch').addEventListener('input', (e) => {
      const q = e.target.value;
      state.filters.search = q;
      $('#taskSearch').value = q;
      if (state.currentView !== 'tasks') navigate('tasks');
      else renderTasks();
    });
    $('#taskSearch').addEventListener('input', (e) => {
      state.filters.search = e.target.value;
      $('#globalSearch').value = e.target.value;
      renderTasks();
    });

    // Filtros y orden
    const onFilterChange = () => {
      state.filters.status = $('#filterStatus').value;
      state.filters.priority = $('#filterPriority').value;
      state.filters.category = $('#filterCategory').value;
      state.filters.date = $('#filterDate').value;
      renderTasks();
      setActiveSidebarLink();
    };
    $('#filterStatus').addEventListener('change', onFilterChange);
    $('#filterPriority').addEventListener('change', onFilterChange);
    $('#filterCategory').addEventListener('change', onFilterChange);
    $('#filterDate').addEventListener('change', onFilterChange);
    $('#sortBy').addEventListener('change', (e) => { state.sortBy = e.target.value; renderTasks(); });
    $('#clearFilters').addEventListener('click', () => { resetFilters(); renderTasks(); setActiveSidebarLink(); });

    // Modo de vista
    $('#viewListBtn').addEventListener('click', () => setViewMode('list'));
    $('#viewCardsBtn').addEventListener('click', () => setViewMode('cards'));

    // Formularios
    $('#taskForm').addEventListener('submit', handleTaskFormSubmit);
    $('#categoryForm').addEventListener('submit', handleCategoryFormSubmit);

    // Etiquetas
    const tagsInput = $('#taskTagsInput');
    tagsInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        addTag(e.target.value);
      } else if (e.key === 'Backspace' && !e.target.value && currentTags.length) {
        currentTags.pop();
        renderTagsChips();
      }
    });
    $('#tagsEditor').addEventListener('click', () => tagsInput.focus());

    // Categorías
    $('#newCategoryBtn').addEventListener('click', () => openCategoryModal());

    // Detalles
    $('#detailsEditBtn').addEventListener('click', () => {
      const id = state.detailsId;
      bootstrap.Modal.getOrCreateInstance('#detailsModal').hide();
      if (id) openTaskModal(id);
    });
    $('#detailsDeleteBtn').addEventListener('click', () => {
      const id = state.detailsId;
      bootstrap.Modal.getOrCreateInstance('#detailsModal').hide();
      if (id) confirmDeleteTask(id);
    });

    // Confirmación genérica
    $('#confirmActionBtn').addEventListener('click', () => {
      const cb = confirmCallback;
      confirmCallback = null;
      bootstrap.Modal.getOrCreateInstance('#confirmModal').hide();
      if (typeof cb === 'function') cb();
    });

    // Configuración
    $$('input[name="settingTheme"]').forEach((r) => r.addEventListener('change', (e) => {
      if (e.target.checked) setTheme(e.target.value);
    }));
    $$('input[name="settingView"]').forEach((r) => r.addEventListener('change', (e) => {
      if (e.target.checked) setViewMode(e.target.value);
    }));
    $('#resetDemoBtn').addEventListener('click', () => {
      showConfirm({
        title: 'Restaurar datos de ejemplo',
        message: 'Se reemplazarán todas tus tareas y categorías actuales por los datos de ejemplo. ¿Deseas continuar?',
        confirmText: 'Restaurar',
        danger: true,
        onConfirm: () => {
          state.categories = DEFAULT_CATEGORIES.map((c) => ({ ...c }));
          state.tasks = getDemoTasks();
          saveTasks();
          saveCategories();
          resetFilters();
          showToast('Datos de ejemplo restaurados.', 'success');
          refresh();
        },
      });
    });
    $('#clearDataBtn').addEventListener('click', () => {
      showConfirm({
        title: 'Eliminar todos los datos',
        message: 'Se eliminarán todas las tareas y se restaurarán las categorías por defecto. Esta acción no se puede deshacer.',
        confirmText: 'Eliminar todo',
        danger: true,
        onConfirm: () => {
          state.tasks = [];
          state.categories = DEFAULT_CATEGORIES.map((c) => ({ ...c }));
          saveTasks();
          saveCategories();
          resetFilters();
          showToast('Todos los datos han sido eliminados.', 'info');
          refresh();
        },
      });
    });
  }

  /* ------------------------------------------------------------------------
     21. REFRESCO GLOBAL
     ------------------------------------------------------------------------ */
  function refresh() {
    saveTasks();
    saveCategories();
    renderDashboard();
    renderTasks();
    renderCategories();
    renderCalendar();
  }

  /* ------------------------------------------------------------------------
     22. INICIALIZACIÓN
     ------------------------------------------------------------------------ */
  function initApp() {
    loadPrefs();
    if (isFirstRun()) {
      seedInitialData();
    } else {
      loadCategories();
      loadTasks();
    }
    setTheme(state.theme);
    setViewMode(state.viewMode);
    setActiveSidebarLink();
    renderDashboard();
    renderTasks();
    renderCategories();
    renderCalendar();
    bindEvents();
  }

  // Arranque (el script se carga al final del body, el DOM ya está listo)
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})();
