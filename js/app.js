/* ============================================================
   QualityTrack — Application de suivi des événements qualité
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
            auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true }
        });
    } catch (e) {
        console.error('Erreur initialisation Supabase:', e);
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
        if (event === 'SIGNED_IN' && session) { await loadUserProfile(session.user); showApp(); }
        else if (event === 'SIGNED_OUT') { resetState(); showLogin(); }
    });
}

async function loadUserProfile(user) {
    currentUser = user;
    const { data } = await supabaseClient.from('user_profiles').select('*').eq('id', user.id).single();
    currentProfile = data || { id: user.id, email: user.email, full_name: user.email, role: 'utilisateur' };
    updateSidebarUser();
}

function updateSidebarUser() {
    if (!currentProfile) return;
    document.getElementById('user-name').textContent = currentProfile.full_name || currentProfile.email;
    document.getElementById('user-role').textContent = currentProfile.role || 'utilisateur';
}

function resetState() {
    currentUser = null; currentProfile = null; allEvents = [];
    Object.values(chartInstances).forEach(c => c.destroy());
    chartInstances = {};
}

/* ==================== API : ÉVÉNEMENTS ==================== */
async function fetchEvents() {
    // Jointures LEFT pour ne rien perdre si un champ lié est vide
    const { data, error } = await supabaseClient
        .from('quality_events')
        .select(`
            *,
            departments!left(name),
            event_types!left(name),
            creator:user_profiles!left(full_name)
        `)
        .order('created_at', { ascending: false });
    
    if (error) { console.error("Erreur Fetch:", error); return []; }
    allEvents = data || [];
    console.log("Nombre d'événements chargés :", allEvents.length);
    return allEvents;
}

async function fetchEventById(id) {
    const { data } = await supabaseClient
        .from('quality_events')
        .select('*, departments!left(name), event_types!left(name), creator:user_profiles!left(full_name)')
        .eq('id', id)
        .single();
    return data;
}

/* ==================== RENDU DASHBOARD ==================== */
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
    
    // Mise à jour sécurisée des éléments DOM
    if(document.getElementById('kpi-total-events')) document.getElementById('kpi-total-events').textContent = total;
    if(document.getElementById('kpi-in-progress')) document.getElementById('kpi-in-progress').textContent = inProgress;
    if(document.getElementById('kpi-completed')) document.getElementById('kpi-completed').textContent = completed;
}

/* ==================== HELPERS ==================== */
function canWrite() {
    // Tous les utilisateurs ont le droit d'écriture (selon votre demande)
    return true; 
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ... (Gardez le reste de vos fonctions existantes : login, register, navigateTo, etc. inchangées)

// [Note : Assurez-vous de conserver toutes les autres fonctions de votre fichier original 
// (saveEvent, deleteEventById, renderEventsTable, etc.) à la suite de ce code.]
