// =============================================
// AmigosNearMe — Supabase Client (supabase-client.js)
// 모든 페이지에서 공통으로 사용하는 인증/DB 모듈
// =============================================

const SUPABASE_URL = 'https://itlcbqecqmenfolexkuj.supabase.co';
const SUPABASE_KEY = 'sb_publishable_2-VOhM33bU5T6F9eMNV7iw_GcVXyWPQ';

// Supabase JS v2 CDN 로드 후 초기화
let _supabase = null;

function getSupabase() {
  if (!_supabase) {
    _supabase = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  }
  return _supabase;
}

// =============================================
// AUTH — 회원가입
// =============================================
// user_type 허용값: 'business' | 'worker' | 'customer' | 'employer'
async function signUp({ email, password, userType, businessName, tradeName, phone, publicEmail, description, plan, categories, serviceArea, languages, paymentMethods, hours, preferredLang }) {
  const sb = getSupabase();
  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: {
      data: {
        user_type: userType,
        business_name: businessName || '',
        display_name: (userType === 'customer' || userType === 'employer') ? (businessName || '') : '',
        trade_name: tradeName || '',
        phone: phone || '',
        public_email: publicEmail || '',
        description: description || '',
        plan: plan || 'free',
        categories: categories || [],
        service_area: serviceArea || '',
        languages: languages || ['es'],
        payment_methods: paymentMethods || [],
        hours: hours || [],
        preferred_lang: preferredLang || 'es'
      }
    }
  });
  if (error) throw error;
  return data;
}

// =============================================
// AUTH — 로그인
// =============================================
async function signIn({ email, password }) {
  const sb = getSupabase();
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

// =============================================
// AUTH — 로그아웃
// =============================================
async function signOut() {
  const sb = getSupabase();
  const { error } = await sb.auth.signOut();
  if (error) throw error;
}

// =============================================
// AUTH — 현재 세션/유저 가져오기
// =============================================
async function getSession() {
  const sb = getSupabase();
  const { data: { session } } = await sb.auth.getSession();
  return session;
}

async function getCurrentUser() {
  const sb = getSupabase();
  const { data: { user }, error } = await sb.auth.getUser();
  if (user) return user;
  // getUser() 서버 요청 실패 시 로컬 세션으로 fallback
  const { data: { session } } = await sb.auth.getSession();
  return session?.user || null;
}

// =============================================
// AUTH — 세션 변경 리스너
// =============================================
function onAuthChange(callback) {
  const sb = getSupabase();
  sb.auth.onAuthStateChange((_event, session) => {
    callback(session);
  });
}

// =============================================
// DB — 업체 프로필 가져오기
// =============================================
async function getMyBusiness() {
  const sb = getSupabase();
  const user = await getCurrentUser();
  if (!user) return null;

  const { data, error } = await sb
    .from('businesses')
    .select('*')
    .eq('owner_id', user.id)
    .single();

  if (error && error.code !== 'PGRST116') throw error;
  return data;
}

// =============================================
// DB — 업체 프로필 생성
// =============================================
async function createBusiness({ businessName, tradeName, plan = 'free', pendingPlan = null, publicEmail, phone, description, descriptionEs, descriptionEn, categories, serviceArea, languages, paymentMethods, hours, businessType, insured, isWorker = false, staffingTypes = [], staffingAvailability = [], staffingTypeOther = '', categoryOther = '', preferredLang = 'es' }) {
  const sb = getSupabase();
  const user = await getCurrentUser();
  if (!user) throw new Error('Not authenticated');

  // 기존 레코드 확인
  const { data: existing } = await sb
    .from('businesses')
    .select('id')
    .eq('owner_id', user.id)
    .single();

  const bizData = {
    owner_id: user.id,
    business_name: businessName || '',
    trade_name: tradeName || '',
    plan: plan || 'free',
    public_email: publicEmail || '',
    whatsapp_phone: phone || '',
    description: description || '',
    categories: categories && categories.length > 0 ? categories : [],
    service_area: serviceArea || '',
    languages: languages && languages.length > 0 ? languages : ['es'],
    payment_methods: paymentMethods && paymentMethods.length > 0 ? paymentMethods : [],
    hours: hours && hours.length > 0 ? hours : [],
    description_es: descriptionEs || description || null,
    description_en: descriptionEn || null,
    business_type: businessType || null,
    insured: !!insured,
    is_worker: !!(isWorker),
    staffing_types: staffingTypes || [],
    staffing_availability: staffingAvailability || [],
    staffing_type_other: staffingTypeOther || '',
    category_other: categoryOther || '',
    preferred_lang: preferredLang || 'es',
    pending_plan: pendingPlan || null,
    account_status: 'active',
    contacts_used_month: 0,
    contacts_month_reset: new Date().toISOString().slice(0, 10)
  };

  let data, error;

  if (existing) {
    // 기존 레코드 업데이트
    const result = await sb
      .from('businesses')
      .update(bizData)
      .eq('owner_id', user.id)
      .select()
      .single();
    data = result.data;
    error = result.error;
  } else {
    // 신규 생성
    const result = await sb
      .from('businesses')
      .insert(bizData)
      .select()
      .single();
    data = result.data;
    error = result.error;
  }

  if (error) throw error;
  return data;
}

// =============================================
// DB — 업체 프로필 업데이트
// =============================================
async function updateBusiness(updates) {
  const sb = getSupabase();
  const user = await getCurrentUser();
  if (!user) throw new Error('Not authenticated');

  const { data, error } = await sb
    .from('businesses')
    .update(updates)
    .eq('owner_id', user.id)
    .select()
    .single();

  if (error) throw error;
  return data;
}

// =============================================
// DB — 비즈니스 목록 (검색용, 공개)
// =============================================
async function searchBusinesses({ category, query, isWorker = false, limit = 20 } = {}) {
  const sb = getSupabase();
  let q = sb
    .from(isWorker ? 'worker_public' : 'businesses')   // workers: view without contact details
    .select('*')
    .eq('account_status', 'active')   // 정지·삭제 업체 제외
    .eq('is_worker', isWorker)         // Business와 Worker 분리
    .eq('profile_visible', true)       // 비공개 프로필 제외
    .limit(limit);

  if (category) q = q.contains('categories', [category]);
  if (query) q = q.ilike('business_name', `%${query}%`);

  const { data, error } = await q;
  if (error) throw error;
  return data;
}

// =============================================
// EMAIL — Edge Function 호출 헬퍼
// =============================================
async function sendEmail(scenario, to, data, refId, lang) {
  try {
    const sb = getSupabase();
    const body = { scenario, to, data };
    if (refId) body.ref_id = refId;
    if (lang)  body.lang   = lang;
    const { error } = await sb.functions.invoke('send-email', { body });
    if (error) console.warn('[sendEmail] scenario:', scenario, error);
  } catch (e) {
    console.warn('[sendEmail] scenario:', scenario, e);
  }
}

// =============================================
// HELPER — userType 판별
// =============================================
async function getUserType() {
  const user = await getCurrentUser();
  if (!user) return null;
  return user.user_metadata?.user_type || 'customer';
}

// =============================================
// HELPER — 로그인 상태 확인 후 리디렉션
// =============================================
async function requireAuth(redirectTo = 'login.html') {
  const session = await getSession();
  if (!session) {
    window.location.href = redirectTo;
    return false;
  }
  return true;
}

async function redirectIfLoggedIn(redirectTo = 'dashboard.html') {
  const session = await getSession();
  if (session) {
    const userType = await getUserType();
    if (userType === 'business' || userType === 'worker') {
      window.location.href = 'dashboard.html';
    } else if (userType === 'employer') {
      window.location.href = 'employer-dashboard.html';
    } else {
      window.location.href = redirectTo;
    }
    return true;
  }
  return false;
}

// Permanently removes the signed-in worker's photos, profile and login.
async function deleteWorkerAccount(bizId) {
  const sb = getSupabase();
  const bucket = sb.storage.from('business-photos');
  const list = await bucket.list(bizId, { limit: 1000 });
  if (list.error) throw list.error;
  if (list.data.length) {
    const removed = await bucket.remove(list.data.map(f => bizId + '/' + f.name));
    if (removed.error) throw removed.error;
  }
  const { error } = await sb.rpc('delete_my_worker_account');
  if (error) throw error;
  await sb.auth.signOut({ scope: 'local' });
}
