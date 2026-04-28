/* ============================================================
   QualityTrack — Application de suivi des événements qualité
   Stack : HTML / CSS / Vanilla JS + Supabase JS SDK (CDN)
   Les variables SUPABASE_URL et SUPABASE_ANON_KEY sont définies
   dans js/config.js (à configurer avant utilisation)
   ============================================================ */

/* ==================== ÉTAT GLOBAL ==================== */
let supabaseClient = null;
let currentUser = null;
let currentProfile = null;
let currentEventId = null;
let allDepartments = [];
let allEventTypes = [];
let allEvents = [];
let allUsers = [];
let chartInstances = {};
let currentPage = 'dashboard';

/* ==================== INITIALISATION ==================== */
document.addEventListener('DOMContentLoaded', async () => {
    lucide.createIcons();
    initSupabase();
    await initAuth();
    setupEventListeners();
});

function initSupabase() {
    try {
        supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
            auth: {
                autoRefreshToken: true,
                persistSession: true,
                detectSessionInUrl: true
            }
        });
    } catch (e) {
        console.error('Erreur initialisation Supabase:', e);
        showToast('Erreur de connexion à Supabase. Vérifiez la configuration.', 'error');
    }
}

async function initAuth() {
    if (!supabaseClient) return;
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (session) {
        await loadUserProfile(session.user);
        showApp();
    } else {
        showLogin();
    }
    
    supabaseClient.auth.onAuthStateChange(async (event, session) => {
        if (event === 'SIGNED_IN' && session) {
            await loadUserProfile(session.user);
            showApp();
        } else if (event === 'SIGNED_OUT') {
            resetState();
            showLogin();
        }
    });
}

async function loadUserProfile(user) {
    currentUser = user;
    const { data, error } = await supabaseClient
        .from('user_profiles')
        .select('*')
        .eq('id', user.id)
        .single();
    
    if (error && error.code !== 'PGRST116') {
        console.error('Erreur chargement profil:', error);
    }
    
    if (data) {
        currentProfile = data;
    } else {
        // Créer un profil par défaut si inexistant (upsert pour éviter conflit si trigger existant)
        const { data: newProfile, error: upsertError } = await supabaseClient
            .from('user_profiles')
            .upsert({
                id: user.id,
                email: user.email,
                full_name: user.user_metadata?.full_name || user.email,
                role: 'utilisateur'
            }, { onConflict: 'id' })
            .select()
            .single();
        if (!upsertError) currentProfile = newProfile;
        else currentProfile = { id: user.id, email: user.email, full_name: user.email, role: 'utilisateur' };
    }
    
    updateSidebarUser();
    applyRoleVisibility();
}

function updateSidebarUser() {
    if (!currentProfile) return;
    document.getElementById('user-name').textContent = currentProfile.full_name || currentProfile.email;
    document.getElementById('user-role').textContent = currentProfile.role || 'utilisateur';
    const avatar = document.getElementById('user-avatar');
    const placeholder = document.getElementById('user-avatar-placeholder');
    avatar.classList.add('hidden');
    placeholder.classList.remove('hidden');
}

function applyRoleVisibility() {
    const role = currentProfile?.role || 'utilisateur';
    document.querySelectorAll('.admin-only').forEach(el => {
        el.classList.toggle('hidden', role !== 'admin');
    });
}

function resetState() {
    currentUser = null;
    currentProfile = null;
    currentEventId = null;
    allDepartments = [];
    allEventTypes = [];
    allEvents = [];
    allUsers = [];
    Object.values(chartInstances).forEach(c => c.destroy());
    chartInstances = {};
}

/* ==================== AUTHENTIFICATION ==================== */
async function login(e) {
    e.preventDefault();
    const btn = document.getElementById('login-btn');
    setLoading(btn, true);
    
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    
    if (error) {
        showToast(error.message === 'Invalid login credentials' ? 'Email ou mot de passe incorrect.' : error.message, 'error');
    } else {
        showToast('Connexion réussie !', 'success');
    }
    setLoading(btn, false);
}

async function register(e) {
    e.preventDefault();
    const btn = document.getElementById('register-btn');
    setLoading(btn, true);
    
    const email = document.getElementById('reg-email').value;
    const password = document.getElementById('reg-password').value;
    const fullName = document.getElementById('reg-fullname').value;
    
    const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName } }
    });
    
    if (error) {
        showToast(error.message, 'error');
    } else {
        // Créer le profil utilisateur avec rôle par défaut (upsert au cas où un trigger l'aurait déjà créé)
        if (data.user) {
            await supabaseClient.from('user_profiles').upsert({
                id: data.user.id,
                email: data.user.email,
                full_name: fullName,
                role: 'utilisateur'
            }, { onConflict: 'id' });
        }
        showToast('Inscription réussie ! Vous pouvez maintenant vous connecter.', 'success');
        document.getElementById('register-form').reset();
    }
    setLoading(btn, false);
}

async function logout() {
    await supabaseClient.auth.signOut();
    showToast('Déconnexion réussie.', 'info');
}

function togglePassword(id) {
    const input = document.getElementById(id);
    input.type = input.type === 'password' ? 'text' : 'password';
}

/* ==================== ROUTER / NAVIGATION ==================== */
function navigateTo(page, params = {}) {
    currentPage = page;
    
    // Masquer toutes les pages
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    
    // Afficher la page demandée
    const target = document.getElementById('page-' + page);
    if (target) target.classList.add('active');
    
    // Mettre à jour le titre
    const titles = {
        dashboard: 'Tableau de bord',
        departments: 'Départements',
        'event-types': 'Types d\'événements',
        events: 'Événements qualité',
        'event-form': params.id ? 'Modifier l\'événement' : 'Nouvel événement',
        'event-detail': 'Détail de l\'événement',
        users: 'Utilisateurs',
        profile: 'Mon profil'
    };
    document.getElementById('page-title').textContent = titles[page] || 'QualityTrack';
    
    // Activer la nav correspondante
    const navItem = document.querySelector(`.nav-item[data-page="${page.split('-')[0]}"]`);
    if (navItem) navItem.classList.add('active');
    
    // Fermer sidebar mobile
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-overlay').classList.remove('open');
    
    // Charger les données spécifiques
    if (page === 'dashboard') loadDashboard();
    if (page === 'departments') loadDepartments();
    if (page === 'event-types') loadEventTypes();
    if (page === 'events') loadEventsPage();
    if (page === 'event-form') initEventForm(params.id);
    if (page === 'event-detail') loadEventDetail(params.id);
    if (page === 'users') loadUsers();
    if (page === 'profile') loadProfile();
    
    window.scrollTo(0, 0);
    lucide.createIcons();
}

function refreshCurrentPage() {
    navigateTo(currentPage, currentEventId ? { id: currentEventId } : {});
    showToast('Actualisation effectuée.', 'info');
}

function toggleSidebar() {
    document.getElementById('sidebar').classList.toggle('open');
    document.getElementById('sidebar-overlay').classList.toggle('open');
}

function showLogin() {
    document.getElementById('login-screen').classList.remove('hidden');
    document.getElementById('app-container').classList.add('hidden');
}

function showApp() {
    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('app-container').classList.remove('hidden');
    navigateTo('dashboard');
}

/* ==================== API : DÉPARTEMENTS ==================== */
async function fetchDepartments() {
    const { data, error } = await supabaseClient.from('departments').select('*').order('name');
    if (error) { console.error(error); return []; }
    allDepartments = data || [];
    return allDepartments;
}

async function saveDepartment(e) {
    e.preventDefault();
    const id = document.getElementById('dept-modal-id').value;
    const name = document.getElementById('dept-modal-name').value.trim();
    const description = document.getElementById('dept-modal-desc').value.trim();
    
    if (!name) return;
    
    const payload = { name, description, created_by: currentUser.id };
    let error;
    
    if (id) {
        const { error: upErr } = await supabaseClient.from('departments').update({ name, description }).eq('id', id);
        error = upErr;
    } else {
        const { error: inErr } = await supabaseClient.from('departments').insert(payload);
        error = inErr;
    }
    
    if (error) {
        showToast(error.message, 'error');
    } else {
        showToast(id ? 'Département mis à jour.' : 'Département créé.', 'success');
        closeModal('modal-department');
        loadDepartments();
    }
}

async function deleteDepartment(id) {
    if (!confirm('Supprimer ce département ? Les événements associés deviendront orphelins.')) return;
    const { error } = await supabaseClient.from('departments').delete().eq('id', id);
    if (error) showToast(error.message, 'error');
    else { showToast('Département supprimé.', 'success'); loadDepartments(); }
}

/* ==================== API : TYPES D'ÉVÉNEMENTS ==================== */
async function fetchEventTypes() {
    const { data, error } = await supabaseClient.from('event_types').select('*').order('name');
    if (error) { console.error(error); return []; }
    allEventTypes = data || [];
    return allEventTypes;
}

async function saveEventType(e) {
    e.preventDefault();
    const id = document.getElementById('type-modal-id').value;
    const name = document.getElementById('type-modal-name').value.trim();
    const description = document.getElementById('type-modal-desc').value.trim();
    
    if (!name) return;
    
    const payload = { name, description };
    let error;
    
    if (id) {
        const { error: upErr } = await supabaseClient.from('event_types').update(payload).eq('id', id);
        error = upErr;
    } else {
        const { error: inErr } = await supabaseClient.from('event_types').insert(payload);
        error = inErr;
    }
    
    if (error) showToast(error.message, 'error');
    else {
        showToast(id ? 'Type mis à jour.' : 'Type créé.', 'success');
        closeModal('modal-event-type');
        loadEventTypes();
    }
}

async function deleteEventType(id) {
    if (!confirm('Supprimer ce type ?')) return;
    const { error } = await supabaseClient.from('event_types').delete().eq('id', id);
    if (error) showToast(error.message, 'error');
    else { showToast('Type supprimé.', 'success'); loadEventTypes(); }
}

/* ==================== API : ÉVÉNEMENTS ==================== */
async function fetchEvents() {
    const { data, error } = await supabaseClient
        .from('quality_events')
        .select('*, departments(name), event_types(name), creator:user_profiles(full_name)')
        .order('created_at', { ascending: false });
    
    if (error) { console.error(error); return []; }
    allEvents = data || [];
    return allEvents;
}

async function fetchEventById(id) {
    const { data, error } = await supabaseClient
        .from('quality_events')
        .select('*, departments(name), event_types(name), creator:user_profiles(full_name)')
        .eq('id', id)
        .single();
    
    if (error) { console.error(error); return null; }
    return data;
}

async function fetchEventHistory(eventId) {
    const { data, error } = await supabaseClient
        .from('event_history')
        .select('*, user:user_profiles(full_name)')
        .eq('event_id', eventId)
        .order('changed_at', { ascending: false });
    
    if (error) { console.error(error); return []; }
    return data || [];
}

async function saveEvent(e) {
    e.preventDefault();
    const btn = document.getElementById('event-save-btn');
    setLoading(btn, true);
    
    const id = document.getElementById('event-id').value;
    const payload = {
        type_id: document.getElementById('ev-type').value,
        department_id: document.getElementById('ev-dept').value,
        date: document.getElementById('ev-date').value,
        description: document.getElementById('ev-description').value.trim(),
        action: document.getElementById('ev-action').value.trim(),
        responsible: document.getElementById('ev-responsible').value.trim(),
        planned_date: document.getElementById('ev-planned-date').value,
        completion_date: document.getElementById('ev-completion-date').value || null,
        root_cause: document.getElementById('ev-root-cause').value.trim(),
        recurrence: document.getElementById('ev-recurrence').value.trim() || null,
        status: document.getElementById('ev-status').value,
    };
    
    // Validation
    if (!payload.type_id || !payload.department_id || !payload.date || !payload.description || !payload.action || !payload.responsible || !payload.planned_date || !payload.root_cause) {
        showToast('Veuillez remplir tous les champs obligatoires.', 'error');
        setLoading(btn, false);
        return;
    }
    
    let result;
    if (id) {
        // Récupérer l'ancienne version pour l'historique
        const oldEvent = await fetchEventById(id);
        result = await supabaseClient.from('quality_events').update(payload).eq('id', id).select('*, departments(name), event_types(name)').single();
        
        if (!result.error && oldEvent) {
            await recordHistory(id, oldEvent, result.data);
        }
    } else {
        payload.created_by = currentUser.id;
        result = await supabaseClient.from('quality_events').insert(payload).select('*, departments(name), event_types(name)').single();
    }
    
    if (result.error) {
        showToast(result.error.message, 'error');
    } else {
        showToast(id ? 'Événement mis à jour.' : 'Événement créé.', 'success');
        navigateTo('events');
    }
    setLoading(btn, false);
}

async function recordHistory(eventId, oldObj, newObj) {
    const fields = ['type_id', 'department_id', 'date', 'description', 'action', 'responsible', 'planned_date', 'completion_date', 'root_cause', 'recurrence', 'status'];
    const changes = [];
    
    fields.forEach(field => {
        const oldVal = oldObj[field] || '';
        const newVal = newObj[field] || '';
        if (String(oldVal) !== String(newVal)) {
            changes.push({
                event_id: eventId,
                field_name: field,
                old_value: String(oldVal).substring(0, 500),
                new_value: String(newVal).substring(0, 500),
                changed_by: currentUser.id
            });
        }
    });
    
    if (changes.length > 0) {
        await supabaseClient.from('event_history').insert(changes);
    }
}

async function deleteCurrentEvent() {
    if (!currentEventId || !confirm('Confirmer la suppression ?')) return;
    const { error } = await supabaseClient.from('quality_events').delete().eq('id', currentEventId);
    if (error) showToast(error.message, 'error');
    else { showToast('Événement supprimé.', 'success'); navigateTo('events'); }
}

/* ==================== API : UTILISATEURS ==================== */
async function fetchUsers() {
    const { data, error } = await supabaseClient.from('user_profiles').select('*').order('created_at', { ascending: false });
    if (error) { console.error(error); return []; }
    allUsers = data || [];
    return allUsers;
}

async function saveUserRole(e) {
    e.preventDefault();
    const id = document.getElementById('user-role-modal-id').value;
    const role = document.getElementById('user-role-modal-select').value;
    
    const { error } = await supabaseClient.from('user_profiles').update({ role }).eq('id', id);
    if (error) showToast(error.message, 'error');
    else { showToast('Rôle mis à jour.', 'success'); closeModal('modal-user-role'); loadUsers(); }
}

async function saveProfile(e) {
    e.preventDefault();
    const fullName = document.getElementById('profile-fullname').value.trim();
    const { error } = await supabaseClient.from('user_profiles').update({ full_name: fullName }).eq('id', currentUser.id);
    if (error) showToast(error.message, 'error');
    else { showToast('Profil mis à jour.', 'success'); currentProfile.full_name = fullName; updateSidebarUser(); }
}

/* ==================== RENDER : DASHBOARD ==================== */
async function loadDashboard() {
    await Promise.all([fetchDepartments(), fetchEventTypes(), fetchEvents()]);
    renderKPIs();
    renderCharts();
    renderRecentActivity();
    renderUpcomingActions();
}

function renderKPIs() {
    const total = allEvents.length;
    const inProgress = allEvents.filter(e => e.status === 'En cours').length;
    const completed = allEvents.filter(e => e.status === 'Réalisé').length;
    const today = new Date().toISOString().split('T')[0];
    const overdue = allEvents.filter(e => e.status === 'En cours' && e.planned_date < today).length;
    
    document.getElementById('kpi-total-events').textContent = total;
    document.getElementById('kpi-in-progress').textContent = inProgress;
    document.getElementById('kpi-completed').textContent = completed;
    document.getElementById('kpi-overdue').textContent = overdue;
}

function renderCharts() {
    // Répartition par type
    const typeCounts = {};
    allEvents.forEach(e => { const n = e.event_types?.name || 'Inconnu'; typeCounts[n] = (typeCounts[n] || 0) + 1; });
    
    if (chartInstances.types) chartInstances.types.destroy();
    chartInstances.types = new Chart(document.getElementById('chart-types'), {
        type: 'bar',
        data: {
            labels: Object.keys(typeCounts),
            datasets: [{
                label: 'Nombre',
                data: Object.values(typeCounts),
                backgroundColor: 'rgba(34, 211, 238, 0.7)',
                borderColor: 'rgba(34, 211, 238, 1)',
                borderWidth: 1,
                borderRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                y: { beginAtZero: true, ticks: { color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.05)' } },
                x: { ticks: { color: '#9ca3af' }, grid: { display: false } }
            }
        }
    });
    
    // Répartition par statut
    const statusCounts = { 'En cours': 0, 'Réalisé': 0 };
    allEvents.forEach(e => { if (statusCounts[e.status] !== undefined) statusCounts[e.status]++; });
    
    if (chartInstances.status) chartInstances.status.destroy();
    chartInstances.status = new Chart(document.getElementById('chart-status'), {
        type: 'doughnut',
        data: {
            labels: Object.keys(statusCounts),
            datasets: [{
                data: Object.values(statusCounts),
                backgroundColor: ['rgba(245, 158, 11, 0.8)', 'rgba(16, 185, 129, 0.8)'],
                borderColor: ['rgba(245, 158, 11, 1)', 'rgba(16, 185, 129, 1)'],
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom', labels: { color: '#9ca3af' } } }
        }
    });
    
    // Par département
    const deptCounts = {};
    allEvents.forEach(e => { const n = e.departments?.name || 'Inconnu'; deptCounts[n] = (deptCounts[n] || 0) + 1; });
    
    if (chartInstances.depts) chartInstances.depts.destroy();
    chartInstances.depts = new Chart(document.getElementById('chart-depts'), {
        type: 'bar',
        data: {
            labels: Object.keys(deptCounts),
            datasets: [{
                label: 'Nombre',
                data: Object.values(deptCounts),
                backgroundColor: 'rgba(139, 92, 246, 0.7)',
                borderColor: 'rgba(139, 92, 246, 1)',
                borderWidth: 1,
                borderRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
                y: { beginAtZero: true, ticks: { color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.05)' } },
                x: { ticks: { color: '#9ca3af' }, grid: { display: false } }
            }
        }
    });
}

function renderRecentActivity() {
    const list = document.getElementById('recent-activity-list');
    const recent = [...allEvents].slice(0, 8);
    
    if (!recent.length) {
        list.innerHTML = '<div class="activity-empty">Aucune activité récente</div>';
        return;
    }
    
    list.innerHTML = recent.map(ev => `
        <div class="activity-item" onclick="navigateTo('event-detail', {id:'${ev.id}'})">
            <div class="activity-icon"><i data-lucide="clipboard-list"></i></div>
            <div class="activity-body">
                <div class="activity-text">${ev.event_types?.name || 'Événement'} — ${ev.departments?.name || 'Dépt'}</div>
                <div class="activity-meta">${ev.creator?.full_name || 'Utilisateur'} • ${formatDate(ev.created_at)}</div>
            </div>
        </div>
    `).join('');
}

function renderUpcomingActions() {
    const list = document.getElementById('upcoming-actions-list');
    const today = new Date().toISOString().split('T')[0];
    const upcoming = allEvents
        .filter(e => e.status === 'En cours' && e.planned_date >= today)
        .sort((a, b) => a.planned_date.localeCompare(b.planned_date))
        .slice(0, 8);
    
    if (!upcoming.length) {
        list.innerHTML = '<div class="activity-empty">Aucune action à venir</div>';
        return;
    }
    
    list.innerHTML = upcoming.map(ev => `
        <div class="activity-item" onclick="navigateTo('event-detail', {id:'${ev.id}'})">
            <div class="activity-icon" style="background:rgba(245,158,11,0.1);color:var(--accent-amber)"><i data-lucide="calendar-clock"></i></div>
            <div class="activity-body">
                <div class="activity-text">${ev.action?.substring(0, 60) || 'Action'}...</div>
                <div class="activity-meta">Prévu le ${formatDate(ev.planned_date)} — ${ev.responsible}</div>
            </div>
        </div>
    `).join('');
}

/* ==================== RENDER : DÉPARTEMENTS ==================== */
async function loadDepartments() {
    await fetchDepartments();
    renderDepartments();
}

function renderDepartments() {
    const grid = document.getElementById('departments-grid');
    const search = document.getElementById('dept-search').value.toLowerCase();
    const filtered = allDepartments.filter(d => d.name.toLowerCase().includes(search) || (d.description || '').toLowerCase().includes(search));
    
    if (!filtered.length) {
        grid.innerHTML = '<div class="empty-state"><i data-lucide="inbox"></i><p>Aucun département trouvé.</p></div>';
        lucide.createIcons();
        return;
    }
    
    const canManage = canWrite();
    grid.innerHTML = filtered.map(d => `
        <div class="card">
            <div class="card-header">
                <div class="card-title">${escapeHtml(d.name)}</div>
            </div>
            <div class="card-desc">${escapeHtml(d.description || 'Aucune description')}</div>
            <div class="card-meta">
                <span><i data-lucide="clipboard-list" class="icon-sm"></i> ${countEventsByDept(d.id)} événements</span>
            </div>
            ${canManage ? `
            <div class="card-actions">
                <button class="btn btn-ghost btn-sm" onclick="editDepartment('${d.id}')"><i data-lucide="pencil"></i> Modifier</button>
                <button class="btn btn-danger btn-sm" onclick="deleteDepartment('${d.id}')"><i data-lucide="trash-2"></i></button>
            </div>` : ''}
        </div>
    `).join('');
    lucide.createIcons();
}

function filterDepartments() { renderDepartments(); }

function openDepartmentModal(id = null) {
    document.getElementById('dept-modal-id').value = id || '';
    document.getElementById('dept-modal-title').textContent = id ? 'Modifier le département' : 'Nouveau département';
    if (id) {
        const d = allDepartments.find(x => x.id === id);
        document.getElementById('dept-modal-name').value = d?.name || '';
        document.getElementById('dept-modal-desc').value = d?.description || '';
    } else {
        document.getElementById('dept-modal-name').value = '';
        document.getElementById('dept-modal-desc').value = '';
    }
    openModal('modal-department');
}

function editDepartment(id) { openDepartmentModal(id); }

/* ==================== RENDER : TYPES D'ÉVÉNEMENTS ==================== */
async function loadEventTypes() {
    await fetchEventTypes();
    renderEventTypes();
}

function renderEventTypes() {
    const grid = document.getElementById('event-types-grid');
    const search = document.getElementById('type-search').value.toLowerCase();
    const filtered = allEventTypes.filter(t => t.name.toLowerCase().includes(search) || (t.description || '').toLowerCase().includes(search));
    
    if (!filtered.length) {
        grid.innerHTML = '<div class="empty-state"><i data-lucide="inbox"></i><p>Aucun type trouvé.</p></div>';
        lucide.createIcons();
        return;
    }
    
    const canManage = canWrite();
    grid.innerHTML = filtered.map(t => `
        <div class="card">
            <div class="card-header">
                <div class="card-title">${escapeHtml(t.name)}</div>
            </div>
            <div class="card-desc">${escapeHtml(t.description || 'Aucune description')}</div>
            <div class="card-meta">
                <span><i data-lucide="clipboard-list" class="icon-sm"></i> ${countEventsByType(t.id)} événements</span>
            </div>
            ${canManage ? `
            <div class="card-actions">
                <button class="btn btn-ghost btn-sm" onclick="editEventType('${t.id}')"><i data-lucide="pencil"></i> Modifier</button>
                <button class="btn btn-danger btn-sm" onclick="deleteEventType('${t.id}')"><i data-lucide="trash-2"></i></button>
            </div>` : ''}
        </div>
    `).join('');
    lucide.createIcons();
}

function filterEventTypes() { renderEventTypes(); }

function openEventTypeModal(id = null) {
    document.getElementById('type-modal-id').value = id || '';
    document.getElementById('type-modal-title').textContent = id ? 'Modifier le type' : 'Nouveau type d\'événement';
    if (id) {
        const t = allEventTypes.find(x => x.id === id);
        document.getElementById('type-modal-name').value = t?.name || '';
        document.getElementById('type-modal-desc').value = t?.description || '';
    } else {
        document.getElementById('type-modal-name').value = '';
        document.getElementById('type-modal-desc').value = '';
    }
    openModal('modal-event-type');
}

function editEventType(id) { openEventTypeModal(id); }

/* ==================== RENDER : ÉVÉNEMENTS (LISTE) ==================== */
async function loadEventsPage() {
    await Promise.all([fetchDepartments(), fetchEventTypes(), fetchEvents()]);
    populateEventFilters();
    applyEventFilters();
}

function populateEventFilters() {
    const typeSelect = document.getElementById('filter-type');
    const deptSelect = document.getElementById('filter-dept');
    
    // Garder la première option
    typeSelect.innerHTML = '<option value="">Tous</option>' + allEventTypes.map(t => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
    deptSelect.innerHTML = '<option value="">Tous</option>' + allDepartments.map(d => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join('');
}

function applyEventFilters() {
    const typeId = document.getElementById('filter-type').value;
    const deptId = document.getElementById('filter-dept').value;
    const status = document.getElementById('filter-status').value;
    const dateFrom = document.getElementById('filter-date-from').value;
    const dateTo = document.getElementById('filter-date-to').value;
    const responsible = document.getElementById('filter-responsible').value.toLowerCase();
    
    let filtered = allEvents.filter(e => {
        if (typeId && e.type_id !== typeId) return false;
        if (deptId && e.department_id !== deptId) return false;
        if (status && e.status !== status) return false;
        if (dateFrom && e.date < dateFrom) return false;
        if (dateTo && e.date > dateTo) return false;
        if (responsible && !(e.responsible || '').toLowerCase().includes(responsible)) return false;
        return true;
    });
    
    renderEventsTable(filtered);
}

function renderEventsTable(events) {
    const tbody = document.getElementById('events-tbody');
    const empty = document.getElementById('events-empty');
    const canManage = canWrite();
    const isAdmin = currentProfile?.role === 'admin';
    
    if (!events.length) {
        tbody.innerHTML = '';
        empty.classList.remove('hidden');
        return;
    }
    empty.classList.add('hidden');
    
    tbody.innerHTML = events.map(ev => {
        const isOwner = ev.created_by === currentUser?.id;
        const canEdit = isAdmin || canManage || (isOwner && currentProfile?.role === 'utilisateur');
        const canDelete = isAdmin || isOwner;
        
        return `<tr>
            <td><span class="badge badge-outline">#${ev.id.slice(0,6)}</span></td>
            <td><span class="badge">${escapeHtml(ev.event_types?.name || '-')}</span></td>
            <td>${escapeHtml(ev.departments?.name || '-')}</td>
            <td>${formatDate(ev.date)}</td>
            <td title="${escapeHtml(ev.description)}">${escapeHtml(ev.description).substring(0, 40)}${ev.description.length > 40 ? '...' : ''}</td>
            <td>${escapeHtml(ev.responsible || '-')}</td>
            <td>${formatDate(ev.planned_date)}</td>
            <td><span class="badge ${ev.status === 'Réalisé' ? 'badge-green' : 'badge-amber'}">${ev.status}</span></td>
            <td>${escapeHtml(ev.creator?.full_name || '-')}</td>
            <td class="actions-cell">
                <button class="btn btn-ghost btn-sm" onclick="navigateTo('event-detail', {id:'${ev.id}'})"><i data-lucide="eye"></i></button>
                ${canEdit ? `<button class="btn btn-ghost btn-sm" onclick="navigateTo('event-form', {id:'${ev.id}'})"><i data-lucide="pencil"></i></button>` : ''}
                ${canDelete ? `<button class="btn btn-danger btn-sm" onclick="deleteEventById('${ev.id}')"><i data-lucide="trash-2"></i></button>` : ''}
            </td>
        </tr>`;
    }).join('');
    lucide.createIcons();
}

function resetEventFilters() {
    document.getElementById('filter-type').value = '';
    document.getElementById('filter-dept').value = '';
    document.getElementById('filter-status').value = '';
    document.getElementById('filter-date-from').value = '';
    document.getElementById('filter-date-to').value = '';
    document.getElementById('filter-responsible').value = '';
    applyEventFilters();
}

async function deleteEventById(id) {
    if (!confirm('Confirmer la suppression de cet événement ?')) return;
    const { error } = await supabaseClient.from('quality_events').delete().eq('id', id);
    if (error) showToast(error.message, 'error');
    else { showToast('Événement supprimé.', 'success'); loadEventsPage(); }
}

/* ==================== RENDER : FORMULAIRE ÉVÉNEMENT ==================== */
async function initEventForm(id = null) {
    currentEventId = id;
    await Promise.all([fetchDepartments(), fetchEventTypes()]);
    
    const typeSelect = document.getElementById('ev-type');
    const deptSelect = document.getElementById('ev-dept');
    
    typeSelect.innerHTML = '<option value="">Sélectionner...</option>' + allEventTypes.map(t => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
    deptSelect.innerHTML = '<option value="">Sélectionner...</option>' + allDepartments.map(d => `<option value="${d.id}">${escapeHtml(d.name)}</option>`).join('');
    
    if (id) {
        const ev = await fetchEventById(id);
        if (!ev) { showToast('Événement introuvable.', 'error'); navigateTo('events'); return; }
        
        // Vérifier permissions
        const isAdmin = currentProfile?.role === 'admin';
        const isOwner = ev.created_by === currentUser?.id;
        if (!isAdmin && !isOwner && !canWrite()) { showToast('Vous n\'avez pas le droit de modifier cet événement.', 'error'); navigateTo('events'); return; }
        
        document.getElementById('event-form-title').textContent = 'Modifier l\'événement';
        document.getElementById('event-form-subtitle').textContent = `Événement #${id.slice(0,8)}`;
        document.getElementById('event-id').value = id;
        document.getElementById('ev-type').value = ev.type_id;
        document.getElementById('ev-dept').value = ev.department_id;
        document.getElementById('ev-date').value = ev.date;
        document.getElementById('ev-description').value = ev.description;
        document.getElementById('ev-action').value = ev.action;
        document.getElementById('ev-responsible').value = ev.responsible;
        document.getElementById('ev-planned-date').value = ev.planned_date;
        document.getElementById('ev-completion-date').value = ev.completion_date || '';
        document.getElementById('ev-root-cause').value = ev.root_cause;
        document.getElementById('ev-recurrence').value = ev.recurrence || '';
        document.getElementById('ev-status').value = ev.status;
    } else {
        document.getElementById('event-form-title').textContent = 'Nouvel événement qualité';
        document.getElementById('event-form-subtitle').textContent = 'Renseignez les informations de l\'événement';
        document.getElementById('event-form').reset();
        document.getElementById('event-id').value = '';
        document.getElementById('ev-date').value = new Date().toISOString().split('T')[0];
    }
}

function editCurrentEvent() {
    if (currentEventId) navigateTo('event-form', { id: currentEventId });
}

/* ==================== RENDER : DÉTAIL ÉVÉNEMENT ==================== */
async function loadEventDetail(id) {
    currentEventId = id;
    const ev = await fetchEventById(id);
    if (!ev) { showToast('Événement introuvable.', 'error'); navigateTo('events'); return; }
    
    // Vérifier permissions boutons
    const isAdmin = currentProfile?.role === 'admin';
    const isOwner = ev.created_by === currentUser?.id;
    const canEdit = isAdmin || isOwner || canWrite();
    const canDelete = isAdmin || isOwner;
    
    document.getElementById('detail-edit-btn').classList.toggle('hidden', !canEdit);
    document.getElementById('detail-delete-btn').classList.toggle('hidden', !canDelete);
    
    document.getElementById('detail-type-badge').textContent = ev.event_types?.name || '-';
    document.getElementById('detail-status-badge').textContent = ev.status;
    document.getElementById('detail-status-badge').className = 'badge ' + (ev.status === 'Réalisé' ? 'badge-green' : 'badge-amber');
    document.getElementById('detail-title').textContent = ev.description?.substring(0, 80) || 'Sans titre';
    document.getElementById('detail-dept').textContent = ev.departments?.name || '-';
    document.getElementById('detail-date').textContent = formatDate(ev.date);
    document.getElementById('detail-creator').textContent = ev.creator?.full_name || '-';
    document.getElementById('detail-created').textContent = formatDateTime(ev.created_at);
    document.getElementById('detail-description').textContent = ev.description || '—';
    document.getElementById('detail-action').textContent = ev.action || '—';
    document.getElementById('detail-responsible').textContent = ev.responsible || '—';
    document.getElementById('detail-recurrence').textContent = ev.recurrence || '—';
    document.getElementById('detail-planned').textContent = formatDate(ev.planned_date);
    document.getElementById('detail-completion').textContent = formatDate(ev.completion_date) || '—';
    document.getElementById('detail-root-cause').textContent = ev.root_cause || '—';
    
    // Historique
    const history = await fetchEventHistory(id);
    const histContainer = document.getElementById('detail-history');
    if (!history.length) {
        histContainer.innerHTML = '<div class="history-empty">Aucun historique</div>';
    } else {
        histContainer.innerHTML = history.map(h => `
            <div class="history-item">
                <div class="history-dot"></div>
                <div class="history-content">
                    <div class="history-field">${fieldLabel(h.field_name)}</div>
                    <div class="history-change">
                        <span style="color:var(--text-muted)">${escapeHtml(h.old_value || 'vide')}</span>
                        <i data-lucide="arrow-right" style="width:12px;height:12px;display:inline;vertical-align:middle;margin:0 4px;color:var(--text-muted)"></i>
                        <span style="color:var(--accent-cyan)">${escapeHtml(h.new_value || 'vide')}</span>
                    </div>
                    <div class="history-time">${h.user?.full_name || 'Utilisateur'} • ${formatDateTime(h.changed_at)}</div>
                </div>
            </div>
        `).join('');
        lucide.createIcons();
    }
}

/* ==================== RENDER : UTILISATEURS ==================== */
async function loadUsers() {
    if (currentProfile?.role !== 'admin') { navigateTo('dashboard'); return; }
    await fetchUsers();
    renderUsers();
}

function renderUsers() {
    const tbody = document.getElementById('users-tbody');
    const search = document.getElementById('user-search').value.toLowerCase();
    const filtered = allUsers.filter(u => (u.email || '').toLowerCase().includes(search) || (u.full_name || '').toLowerCase().includes(search));
    
    tbody.innerHTML = filtered.map(u => `
        <tr>
            <td>${escapeHtml(u.email)}</td>
            <td>${escapeHtml(u.full_name || '-')}</td>
            <td><span class="badge ${u.role === 'admin' ? 'badge-rose' : u.role === 'qualité' ? 'badge-blue' : 'badge-outline'}">${u.role || 'utilisateur'}</span></td>
            <td>${formatDate(u.created_at)}</td>
            <td class="actions-cell">
                <button class="btn btn-ghost btn-sm" onclick="openUserRoleModal('${u.id}', '${u.role}')"><i data-lucide="shield"></i> Rôle</button>
            </td>
        </tr>
    `).join('');
    lucide.createIcons();
}

function filterUsers() { renderUsers(); }

function openUserRoleModal(id, currentRole) {
    document.getElementById('user-role-modal-id').value = id;
    document.getElementById('user-role-modal-select').value = currentRole || 'utilisateur';
    openModal('modal-user-role');
}

/* ==================== RENDER : PROFIL ==================== */
function loadProfile() {
    document.getElementById('profile-email').value = currentProfile?.email || '';
    document.getElementById('profile-fullname').value = currentProfile?.full_name || '';
    document.getElementById('profile-role').value = currentProfile?.role || 'utilisateur';
}

/* ==================== EXPORT EXCEL ==================== */
function exportEventsToExcel() {
    const typeId = document.getElementById('filter-type').value;
    const deptId = document.getElementById('filter-dept').value;
    const status = document.getElementById('filter-status').value;
    const dateFrom = document.getElementById('filter-date-from').value;
    const dateTo = document.getElementById('filter-date-to').value;
    const responsible = document.getElementById('filter-responsible').value.toLowerCase();
    
    let filtered = allEvents.filter(e => {
        if (typeId && e.type_id !== typeId) return false;
        if (deptId && e.department_id !== deptId) return false;
        if (status && e.status !== status) return false;
        if (dateFrom && e.date < dateFrom) return false;
        if (dateTo && e.date > dateTo) return false;
        if (responsible && !(e.responsible || '').toLowerCase().includes(responsible)) return false;
        return true;
    });
    
    const rows = filtered.map(e => ({
        'ID': e.id,
        'Type': e.event_types?.name || '-',
        'Département': e.departments?.name || '-',
        'Date': formatDate(e.date),
        'Description': e.description,
        'Action': e.action,
        'Responsable': e.responsible,
        'Date prévue': formatDate(e.planned_date),
        'Date réalisation': formatDate(e.completion_date) || '-',
        'Cause racine': e.root_cause,
        'Récurrence': e.recurrence || '-',
        'Statut': e.status,
        'Créé par': e.creator?.full_name || '-',
        'Date création': formatDateTime(e.created_at)
    }));
    
    if (!rows.length) { showToast('Aucune donnée à exporter.', 'error'); return; }
    
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Événements qualité');
    XLSX.writeFile(wb, `quality-events-${new Date().toISOString().split('T')[0]}.xlsx`);
    showToast(`${rows.length} événements exportés.`, 'success');
}

/* ==================== HELPERS ==================== */
function canWrite() {
    const role = currentProfile?.role || 'utilisateur';
    return role === 'admin' || role === 'qualité';
}

function countEventsByDept(deptId) {
    return allEvents.filter(e => e.department_id === deptId).length;
}

function countEventsByType(typeId) {
    return allEvents.filter(e => e.type_id === typeId).length;
}

function formatDate(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d)) return dateStr;
    return d.toLocaleDateString('fr-FR');
}

function formatDateTime(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d)) return dateStr;
    return d.toLocaleDateString('fr-FR') + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function fieldLabel(field) {
    const labels = {
        type_id: 'Type', department_id: 'Département', date: 'Date',
        description: 'Description', action: 'Action', responsible: 'Responsable',
        planned_date: 'Date prévue', completion_date: 'Date réalisation',
        root_cause: 'Cause racine', recurrence: 'Récurrence', status: 'Statut'
    };
    return labels[field] || field;
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function setLoading(btn, loading) {
    btn.disabled = loading;
    btn.style.opacity = loading ? '0.7' : '1';
    btn.style.pointerEvents = loading ? 'none' : 'auto';
}

/* ==================== UI : TOASTS ==================== */
function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    const icons = { success: 'check-circle-2', error: 'x-circle', info: 'info' };
    toast.innerHTML = `<i data-lucide="${icons[type] || 'info'}"></i><span>${escapeHtml(message)}</span>`;
    
    container.appendChild(toast);
    lucide.createIcons();
    
    setTimeout(() => {
        toast.remove();
    }, 4000);
}

/* ==================== UI : MODALS ==================== */
function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
}

/* ==================== ÉCOUTEURS D'ÉVÉNEMENTS ==================== */
function setupEventListeners() {
    document.getElementById('login-form').addEventListener('submit', login);
    document.getElementById('register-form').addEventListener('submit', register);
    
    // Fermer modals avec Escape
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            document.querySelectorAll('.modal-overlay').forEach(m => m.classList.add('hidden'));
        }
    });
    
    // Fermer modals en cliquant sur l'overlay
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) overlay.classList.add('hidden');
        });
    });
}
