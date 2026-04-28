let currentExamId = null;
let examTimer = null;
let timeLeft = 0;
let initialTime = 0;
let currentPage = 'dashboard';
let cachedExams = null;
let cachedResults = null;
let cachedFavorites = null;
let currentUser = null;
let sessionId = null;
let cachedUsers = null;
let cachedPractices = null;
window.examCurrentPage = 1;
window.examTotalPages = 1;
window.resultCurrentPage = 1;
window.resultTotalPages = 1;
window.favoriteCurrentPage = 1;
window.favoriteTotalPages = 1;
window.userCurrentPage = 1;
window.userTotalPages = 1;
window.practiceCurrentPage = 1;
window.practiceTotalPages = 1;
window.browseCurrentPage = 1;
window.browseTotalPages = 1;
const API_BASE = '/exam';

const ROLES = {
  sys_admin: { name: '系统管理员', level: 3 },
  admin: { name: '管理员', level: 2 },
  student: { name: '考生', level: 1 }
};

function getAuthHeaders() {
  return {
    'Content-Type': 'application/json',
    'x-session-id': sessionId
  };
}

function checkLogin() {
  sessionId = sessionStorage.getItem('sessionId');
  const userStr = sessionStorage.getItem('user');
  
  if (!sessionId || !userStr) {
    window.location.href = '/exam/html/login.html';
    return false;
  }
  
  currentUser = JSON.parse(userStr);
  return true;
}

function logout() {
  fetch(API_BASE + '/api/logout', {
    headers: getAuthHeaders()
  }).finally(() => {
    sessionStorage.removeItem('sessionId');
    sessionStorage.removeItem('user');
    window.location.href = '/exam/html/login.html';
  });
}

function hasPermission(minLevel) {
  return ROLES[currentUser.role]?.level >= minLevel;
}

function updateNavigation() {
  const role = currentUser.role;
  
  document.querySelectorAll('nav button').forEach(btn => {
    const page = btn.dataset.page;
    btn.classList.remove('nav-hidden');
    
    if (page === 'users' && role !== 'sys_admin') {
      btn.classList.add('nav-hidden');
    }
    if (page === 'questions' && role === 'student') {
      btn.classList.add('nav-hidden');
    }
    if (page === 'exams' && role === 'student') {
      btn.classList.add('nav-hidden');
    }
    if (page === 'results' && role === 'student') {
      btn.classList.add('nav-hidden');
    }
    if (page === 'backup' && role === 'student') {
      btn.classList.add('nav-hidden');
    }
    if (page === 'practices' && role !== 'student') {
      btn.classList.add('nav-hidden');
    }
    if (page === 'favorites' && role !== 'student') {
      btn.classList.add('nav-hidden');
    }
if (page === 'browse' && role !== 'student') {
      btn.classList.add('nav-hidden');
    }
  });
}

function renderUserInfo() {
  const header = document.querySelector('header');
  const existingBar = header.querySelector('.user-info-bar');
  if (existingBar) existingBar.remove();
  
  const userBar = document.createElement('div');
  userBar.className = 'user-info-bar';
  userBar.innerHTML = `
    <span class="user-name">${currentUser.name || currentUser.username}</span>
    <span class="user-role ${currentUser.role}">${ROLES[currentUser.role].name}</span>
    <button class="logout-btn" onclick="logout()">退出登录</button>
  `;
  header.insertBefore(userBar, header.firstChild.nextSibling);
}

const questionCache = {
  data: null,
  timestamp: 0,
  ttl: 5 * 60 * 1000,
  
  isValid() {
    return this.data && (Date.now() - this.timestamp) < this.ttl;
  },
  
  set(questions) {
    this.data = questions;
    this.timestamp = Date.now();
    try {
      localStorage.setItem('questionCache', JSON.stringify({
        data: questions,
        timestamp: this.timestamp
      }));
    } catch (e) {}
  },
  
  get() {
    if (this.isValid()) return this.data;
    try {
      const cached = localStorage.getItem('questionCache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if ((Date.now() - parsed.timestamp) < this.ttl) {
          this.data = parsed.data;
          this.timestamp = parsed.timestamp;
          return this.data;
        }
      }
    } catch (e) {}
    return null;
  },
  
  invalidate() {
    this.data = null;
    this.timestamp = 0;
    try {
      localStorage.removeItem('questionCache');
    } catch (e) {}
  }
};

let currentLevelFilter = '';
let cachedQuestions = null;
let isLoading = false;

document.addEventListener('DOMContentLoaded', () => {
  if (!checkLogin()) return;
  renderUserInfo();
  initNavigation();
  updateNavigation();
  loadDashboard();
  preloadQuestions();
});

function preloadQuestions() {
  fetch(API_BASE + '/api/questions')
    .then(res => res.json())
    .then(data => {
      questionCache.set(data);
      cachedQuestions = data;
    })
    .catch(err => console.log('预加载失败:', err));
}

function initNavigation() {
  try {
    const savedPage = sessionStorage.getItem('currentPage') || 'dashboard';
    navigateTo(savedPage, false);
  } catch (e) {}

  document.querySelectorAll('nav button').forEach(btn => {
    btn.addEventListener('click', () => {
      const page = btn.dataset.page;
      navigateTo(page, true);
    });
  });
}

function navigateTo(page, save = true) {
  if (save) {
    try {
      sessionStorage.setItem('currentPage', page);
    } catch (e) {}
  }
  currentPage = page;

  document.querySelectorAll('nav button').forEach(b => {
    b.classList.toggle('active', b.dataset.page === page);
  });

  document.querySelectorAll('.page').forEach(p => {
    p.classList.toggle('active', p.id === `page-${page}`);
  });

  switch(page) {
    case 'dashboard': loadDashboard(); break;
    case 'questions': loadQuestions(); break;
    case 'favorites': loadFavorites(); break;
    case 'browse': loadBrowseQuestions(); break;
    case 'exams': loadExams(); break;
    case 'results': loadResults(); break;
    case 'practice': resetPracticePage(); break;
    case 'users': loadUsers(); break;
    case 'practices': loadPractices(); break;
    case 'backup': loadBackupPage(); break;
  }
}

async function loadDashboard() {
  try {
    const res = await fetch(API_BASE + '/api/stats');
    const data = await res.json();
    document.getElementById('stat-questions').textContent = data.questionCount;
    document.getElementById('stat-exams').textContent = data.examCount;
    document.getElementById('stat-total').textContent = data.totalExams;
    document.getElementById('stat-avg').textContent = data.avgScore + '%';
  } catch (err) {
    console.error('加载统计数据失败:', err);
  }
}

async function loadQuestions() {
  const list = document.getElementById('questionList');
  list.innerHTML = '<div class="loading" style="text-align:center;padding:40px;"><div style="font-size:20px;">加载中...</div></div>';
  
  try {
    const res = await fetch(API_BASE + '/api/questions');
    const questions = await res.json();
    
    cachedQuestions = questions;
    questionCache.set(questions);
    
    renderQuestionList(questions);
  } catch (err) {
    console.error('加载题库失败:', err);
    list.innerHTML = '<p class="export-hint">加载失败，请刷新重试</p>';
  }
}

function renderQuestionList(questions) {
  const list = document.getElementById('questionList');
  const typeMap = { single: '单选题', multiple: '多选题', truefalse: '判断题', fill: '填空题' };
  const levelColors = { A: '#e74c3c', B: '#f39c12', C: '#3498db' };
  const levelMap = { A: 'A级', B: 'B级', C: 'C级' };

  let filteredQuestions = questions;
  if (currentLevelFilter) {
    filteredQuestions = questions.filter(q => q.level === currentLevelFilter);
  }

  const levelStats = { A: 0, B: 0, C: 0 };
  questions.forEach(q => {
    if (levelStats[q.level] !== undefined) levelStats[q.level]++;
  });

  document.getElementById('count-all').textContent = questions.length;
  document.getElementById('count-A').textContent = levelStats.A;
  document.getElementById('count-B').textContent = levelStats.B;
  document.getElementById('count-C').textContent = levelStats.C;

  document.querySelectorAll('.level-tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.level === currentLevelFilter);
  });

  if (filteredQuestions.length === 0) {
    list.innerHTML = '<p class="export-hint">暂无题目，请添加或导入题目</p>';
    document.getElementById('paginationBar').style.display = 'none';
    return;
  }

  const pageSize = 50;
  const totalPages = Math.ceil(filteredQuestions.length / pageSize);
  window.currentPage = 1;
  window.totalPages = totalPages;

  function updatePagination() {
    const paginationBar = document.getElementById('paginationBar');
    const pageInfo = document.getElementById('pageInfo');
    const totalCount = document.getElementById('totalCount');
    const prevBtn = document.getElementById('prevPage');
    const nextBtn = document.getElementById('nextPage');
    const pageInput = document.getElementById('pageInput');
    
    if (totalPages > 1) {
      paginationBar.style.display = 'flex';
      pageInfo.textContent = `第 ${window.currentPage} / ${totalPages} 页`;
      totalCount.textContent = `共 ${filteredQuestions.length} 道题`;
      prevBtn.disabled = window.currentPage === 1;
      nextBtn.disabled = window.currentPage === totalPages;
      if (pageInput) pageInput.max = totalPages;
    } else {
      paginationBar.style.display = 'none';
    }
  }

  function renderPage(page) {
    const start = (page - 1) * pageSize;
    const end = start + pageSize;
    const pageQuestions = filteredQuestions.slice(start, end);

    list.innerHTML = pageQuestions.map(q => `
      <div class="question-item" id="q-${q.id}">
        <div class="question-meta">
          <span class="level-badge" style="background: ${levelColors[q.level] || '#3498db'}; color: white; padding: 2px 8px; border-radius: 3px; font-size: 12px;">${levelMap[q.level] || 'C级'}</span>
          <span>题号: ${q.question_no || '-'}</span>
          <span>题型: ${typeMap[q.type] || q.type}</span>
          <span>分值: ${q.score}分</span>
        </div>
        <h3>${escapeHtml(q.question)}</h3>
        ${q.options ? `<ul class="question-options">${formatOptions(q.options)}</ul>` : ''}
        <p><strong>答案:</strong> ${escapeHtml(q.answer)}</p>
        <div style="margin-top:10px; display:flex; gap:10px;">
          <button class="favorite-btn ${q.is_favorite ? 'favorited' : ''}" onclick="toggleFavorite(${q.id}, this)">
            ${q.is_favorite ? '★ 已收藏' : '☆ 收藏'}
          </button>
          <button class="btn btn-danger" onclick="deleteQuestion(${q.id})">删除</button>
        </div>
      </div>
    `).join('');

    updatePagination();
  }

  window.goToPage = function(page) {
    if (page < 1 || page > totalPages) return;
    window.currentPage = page;
    renderPage(window.currentPage);
    document.querySelector('.questions-content').scrollTop = 0;
  };

  window.goToPageInput = function() {
    const input = document.getElementById('pageInput');
    const page = parseInt(input.value);
    if (page && page >= 1 && page <= totalPages) {
      goToPage(page);
      input.value = window.currentPage;
    } else {
      input.value = window.currentPage;
    }
  };

  renderPage(1);
}

function filterByLevel(level) {
  if (currentLevelFilter === level) {
    currentLevelFilter = '';
  } else {
    currentLevelFilter = level;
  }
  
  document.querySelectorAll('.level-tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.level === currentLevelFilter);
  });
  
  if (cachedQuestions) {
    renderQuestionList(cachedQuestions);
  }
}

async function deleteQuestion(id) {
  if (!confirm('确定要删除这道题目吗?')) return;
  try {
    await fetch(API_BASE + `/api/questions/${id}`, { method: 'DELETE' });
    questionCache.invalidate();
    cachedQuestions = null;
    loadQuestions();
  } catch (err) {
    alert('删除失败');
  }
}

async function toggleFavorite(id, btn) {
  try {
    const res = await fetch(`/api/questions/${id}/favorite`, { method: 'POST' });
    const data = await res.json();
    
    if (btn) {
      if (data.is_favorite === 1) {
        btn.classList.add('favorited');
        btn.textContent = '★ 已收藏';
      } else {
        btn.classList.remove('favorited');
        btn.textContent = '☆ 收藏';
      }
    }
    
    if (cachedQuestions) {
      const q = cachedQuestions.find(q => q.id === id);
      if (q) q.is_favorite = data.is_favorite;
    }
    
    if (cachedFavorites) {
      if (data.is_favorite === 1) {
        const q = cachedQuestions ? cachedQuestions.find(q => q.id === id) : null;
        if (q && !cachedFavorites.find(f => f.id === id)) {
          cachedFavorites.push(q);
        }
      } else {
        const idx = cachedFavorites.findIndex(q => q.id === id);
        if (idx > -1) {
          cachedFavorites.splice(idx, 1);
        }
      }
    }
  } catch (err) {
    alert('操作失败');
  }
}

async function loadFavorites() {
  const list = document.getElementById('favoriteList');
  
  if (!cachedFavorites) {
    try {
      const res = await fetch(API_BASE + '/api/favorites', {
        headers: getAuthHeaders()
      });
      cachedFavorites = await res.json();
    } catch (err) {
      list.innerHTML = '<p class="export-hint">加载失败</p>';
      return;
    }
  }
  
  const favorites = cachedFavorites;
  
  if (favorites.length === 0) {
    list.innerHTML = '<p class="export-hint">暂无收藏题目，请在题库中收藏题目</p>';
    document.getElementById('favoritePaginationBar').style.display = 'none';
    return;
  }
  
  const pageSize = 20;
  const totalPages = Math.ceil(favorites.length / pageSize);
  window.favoriteTotalPages = totalPages;
  window.favoriteCurrentPage = 1;
  
  const levelColors = { A: '#e74c3c', B: '#f39c12', C: '#3498db' };
  const levelMap = { A: 'A级', B: 'B级', C: 'C级' };
  const typeMap = { single: '单选题', multiple: '多选题', truefalse: '判断题', fill: '填空题' };
  
function updateFavoritePagination() {
     const paginationBar = document.getElementById('favoritePaginationBar');
     const pageInfo = document.getElementById('favoritePageInfo');
     const totalCount = document.getElementById('favoriteTotalCount');
     const prevBtn = document.getElementById('favoritePrevPage');
     const nextBtn = document.getElementById('favoriteNextPage');
     const pageInput = document.getElementById('favoritePageInput');
     
     paginationBar.style.display = 'flex';
     pageInfo.textContent = `第 ${window.favoriteCurrentPage} / ${window.favoriteTotalPages} 页`;
     totalCount.textContent = `共 ${cachedFavorites.length} 道题`;
     prevBtn.disabled = window.favoriteCurrentPage === 1;
     nextBtn.disabled = window.favoriteCurrentPage === window.favoriteTotalPages;
     if (pageInput) pageInput.max = window.favoriteTotalPages;
   }
  
  function renderFavoritePage(page) {
    const start = (page - 1) * pageSize;
    const end = start + pageSize;
    const pageFavorites = cachedFavorites.slice(start, end);
    
    list.innerHTML = pageFavorites.map(q => `
      <div class="favorite-item" id="fav-${q.id}">
        <div class="question-meta">
          <span class="level-badge" style="background: ${levelColors[q.level] || '#3498db'}; color: white; padding: 2px 8px; border-radius: 3px; font-size: 12px;">${levelMap[q.level] || 'C级'}</span>
          <span>题号: ${q.question_no || '-'}</span>
          <span>题型: ${typeMap[q.type] || q.type}</span>
          <span>分值: ${q.score}分</span>
        </div>
        <h3>${escapeHtml(q.question)}</h3>
        ${q.options ? `<ul class="question-options">${formatOptions(q.options)}</ul>` : ''}
        <div class="question-footer">
          <span class="answer-text">答案: ${escapeHtml(q.answer)}</span>
          <button class="favorite-btn favorited" onclick="removeFromFavorites(${q.id}, this)">★ 取消收藏</button>
        </div>
      </div>
    `).join('');
    
    updateFavoritePagination();
  }
  
  window.goToFavoritePage = function(page) {
    if (page < 1 || page > window.favoriteTotalPages) return;
    window.favoriteCurrentPage = page;
    renderFavoritePage(window.favoriteCurrentPage);
    document.querySelector('.favorites-content').scrollTop = 0;
  };
  
  window.goToFavoritePageInput = function() {
    const input = document.getElementById('favoritePageInput');
    const page = parseInt(input.value);
    if (page && page >= 1 && page <= window.favoriteTotalPages) {
      goToFavoritePage(page);
      input.value = window.favoriteCurrentPage;
    } else {
      input.value = window.favoriteCurrentPage;
    }
  };
  
  window.removeFromFavorites = async function(id, btn) {
    try {
      const idx = cachedFavorites.findIndex(q => q.id === id);
      if (idx > -1) {
        cachedFavorites.splice(idx, 1);
      }
      
      await fetch(`/api/questions/${id}/favorite`, { method: 'POST' });
      
      if (cachedQuestions) {
        const q = cachedQuestions.find(q => q.id === id);
        if (q) q.is_favorite = 0;
      }
      
      if (cachedFavorites.length === 0) {
        list.innerHTML = '<p class="export-hint">暂无收藏题目，请在题库中收藏题目</p>';
        document.getElementById('favoritePaginationBar').style.display = 'none';
        return;
      }
      
      const newTotalPages = Math.ceil(cachedFavorites.length / pageSize);
      window.favoriteTotalPages = newTotalPages;
      
      if (window.favoriteCurrentPage > newTotalPages) {
        window.favoriteCurrentPage = newTotalPages || 1;
      }
      
      renderFavoritePage(window.favoriteCurrentPage);
    } catch (err) {
      console.error('取消收藏失败:', err);
    }
  };
  
  renderFavoritePage(1);
}

async function deleteExam(id) {
  if (!confirm('确定要删除这场考试吗?')) return;
  try {
    await fetch(API_BASE + `/api/exams/${id}`, { method: 'DELETE' });
    loadExams();
    loadDashboard();
  } catch (err) {
    alert('删除失败');
  }
}

async function deleteResult(id) {
  if (!confirm('确定要删除这条成绩记录吗?')) return;
  try {
    await fetch(API_BASE + `/api/results/${id}`, { method: 'DELETE' });
    loadResults();
  } catch (err) {
    alert('删除失败');
  }
}

function formatOptions(options) {
  try {
    const opts = typeof options === 'string' ? JSON.parse(options) : options;
    if (typeof opts === 'object' && !Array.isArray(opts)) {
      return Object.entries(opts).map(([key, val]) => `<li>${key}. ${escapeHtml(val)}</li>`).join('');
    }
    if (Array.isArray(opts)) {
      return opts.map((val, i) => `<li>${String.fromCharCode(65 + i)}. ${escapeHtml(val)}</li>`).join('');
    }
    return escapeHtml(String(opts));
  } catch {
    return escapeHtml(String(options));
  }
}

function showQuestionModal(question = null) {
  const modal = document.getElementById('modal');
  const body = document.getElementById('modal-body');

  body.innerHTML = `
    <h2>${question ? '编辑题目' : '添加题目'}</h2>
    <form onsubmit="saveQuestion(event, ${question ? question.id : 'null'})">
      <div class="form-group">
        <label>题型</label>
        <select name="type" required>
          <option value="single" ${question?.type === 'single' ? 'selected' : ''}>单选题</option>
          <option value="multiple" ${question?.type === 'multiple' ? 'selected' : ''}>多选题</option>
          <option value="truefalse" ${question?.type === 'truefalse' ? 'selected' : ''}>判断题</option>
          <option value="fill" ${question?.type === 'fill' ? 'selected' : ''}>填空题</option>
        </select>
      </div>
      <div class="form-group">
        <label>级别</label>
        <select name="level" required>
          <option value="A" ${question?.level === 'A' ? 'selected' : ''}>A级</option>
          <option value="B" ${question?.level === 'B' ? 'selected' : ''}>B级</option>
          <option value="C" ${question?.level === 'C' ? 'selected' : ''}>C级</option>
        </select>
      </div>
      <div class="form-group">
        <label>题目内容</label>
        <textarea name="question" required>${question?.question || ''}</textarea>
      </div>
      <div class="form-group">
        <label>选项 (JSON格式或换行分隔, 如: A.选项1\\nB.选项2)</label>
        <textarea name="options" placeholder='{"A":"选项1","B":"选项2","C":"选项3","D":"选项4"}'>${question?.options || ''}</textarea>
      </div>
      <div class="form-group">
        <label>答案</label>
        <input type="text" name="answer" value="${question?.answer || ''}" required placeholder="单选题填A/B/C/D, 多选题填AB/CD等">
      </div>
      <div class="form-group">
        <label>分值</label>
        <input type="number" name="score" value="${question?.score || 5}" min="1" required>
      </div>
      <button type="submit" class="btn btn-primary">保存</button>
    </form>
  `;

  modal.style.display = 'block';
}

async function saveQuestion(e, id) {
  e.preventDefault();
  const form = e.target;
  const data = {
    type: form.type.value,
    level: form.level.value,
    question: form.question.value,
    options: form.options.value,
    answer: form.answer.value,
    score: parseInt(form.score.value)
  };

  if (id) {
    await fetch(API_BASE + `/api/questions/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  } else {
    await fetch('/api/questions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  }

  closeModal();
  questionCache.invalidate();
  cachedQuestions = null;
  loadQuestions();
}

async function importQuestions(input) {
  if (!input.files[0]) return;

  const formData = new FormData();
  formData.append('file', input.files[0]);

  try {
    const res = await fetch(API_BASE + '/api/questions/import', {
      method: 'POST',
      body: formData
    });
    const data = await res.json();
    alert(data.message);
    questionCache.invalidate();
    cachedQuestions = null;
    loadQuestions();
    loadDashboard();
  } catch (err) {
    alert('导入失败: ' + err.message);
  }

  input.value = '';
}

async function exportQuestions(format) {
  try {
    const res = await fetch(API_BASE + '/api/questions');
    const questions = await res.json();
    
    if (questions.length === 0) {
      alert('没有题目可导出');
      return;
    }

    if (format === 'json') {
      const jsonData = questions.map(q => ({
        question_no: q.question_no,
        type: q.type,
        level: q.level,
        question: q.question,
        options: q.options,
        answer: q.answer,
        score: q.score
      }));
      downloadFile(JSON.stringify(jsonData, null, 2), 'questions.json', 'application/json');
    } else if (format === 'excel') {
      window.location.href = API_BASE + '/api/questions/export/excel';
    }
  } catch (err) {
    alert('导出失败: ' + err.message);
  }
}

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function clearAllQuestions() {
  if (!confirm('⚠️ 危险操作！\n\n确定要清空全部题库吗？\n此操作不可恢复，所有题目将被永久删除！')) {
    return;
  }
  if (!confirm('🔥 最后确认！\n\n您确定要清空全部题库吗？\n点击确定后将删除所有题目。')) {
    return;
  }
  try {
    await fetch(API_BASE + '/api/questions/clear', { method: 'DELETE' });
    questionCache.invalidate();
    cachedQuestions = null;
    loadQuestions();
    loadDashboard();
    alert('题库已清空');
  } catch (err) {
    alert('清空失败: ' + err.message);
  }
}

async function loadExams() {
  try {
    const res = await fetch(API_BASE + '/api/exams');
    const exams = await res.json();
    cachedExams = exams;
    
    const list = document.getElementById('examList');

    if (exams.length === 0) {
      list.innerHTML = '<p class="export-hint">暂无考试，请创建考试</p>';
      document.getElementById('examPaginationBar').style.display = 'none';
      return;
    }

    const pageSize = 10;
    const totalPages = Math.ceil(exams.length / pageSize);
    window.examTotalPages = totalPages;
    window.examCurrentPage = 1;

    function updateExamPagination() {
      const paginationBar = document.getElementById('examPaginationBar');
      const pageInfo = document.getElementById('examPageInfo');
      const totalCount = document.getElementById('examTotalCount');
      const prevBtn = document.getElementById('examPrevPage');
      const nextBtn = document.getElementById('examNextPage');
      const pageInput = document.getElementById('examPageInput');
      
      if (totalPages > 1) {
        paginationBar.style.display = 'flex';
        pageInfo.textContent = `第 ${window.examCurrentPage} / ${totalPages} 页`;
        totalCount.textContent = `共 ${exams.length} 个考试`;
        prevBtn.disabled = window.examCurrentPage === 1;
        nextBtn.disabled = window.examCurrentPage === totalPages;
        if (pageInput) pageInput.max = totalPages;
      } else {
        paginationBar.style.display = 'none';
      }
    }

    function renderExamPage(page) {
      const start = (page - 1) * pageSize;
      const end = start + pageSize;
      const pageExams = exams.slice(start, end);

      list.innerHTML = pageExams.map(e => `
        <div class="exam-item">
          <div class="exam-info">
            <h3>${escapeHtml(e.title)}</h3>
            <div class="exam-meta">
              <span>时长: ${e.duration}分钟</span> |
              <span>总分: ${e.total_score}分</span> |
              <span>题目: ${e.question_count}道</span>
            </div>
          </div>
          <div class="exam-actions">
            <button class="btn btn-primary btn-sm" onclick="startExam(${e.id})">参加考试</button>
            <button class="btn btn-danger btn-sm" onclick="deleteExam(${e.id})">删除</button>
          </div>
        </div>
      `).join('');

      updateExamPagination();
    }

    window.goToExamPage = function(page) {
      if (page < 1 || page > totalPages) return;
      window.examCurrentPage = page;
      renderExamPage(window.examCurrentPage);
      document.querySelector('.exams-content').scrollTop = 0;
    };

    window.goToExamPageInput = function() {
      const input = document.getElementById('examPageInput');
      const page = parseInt(input.value);
      if (page && page >= 1 && page <= totalPages) {
        goToExamPage(page);
        input.value = window.examCurrentPage;
      } else {
        input.value = window.examCurrentPage;
      }
    };

    renderExamPage(1);
  } catch (err) {
    console.error('加载考试列表失败:', err);
  }
}

async function showExamModal() {
  let questions = cachedQuestions;
  
  if (!questions) {
    questions = await fetch(API_BASE + '/api/questions').then(r => r.json());
    cachedQuestions = questions;
    questionCache.set(questions);
  }

  const modal = document.getElementById('modal');
  const body = document.getElementById('modal-body');

  const levelColors = { A: '#e74c3c', B: '#f39c12', C: '#3498db' };
  const levelMap = { A: 'A级', B: 'B级', C: 'C级' };

  body.innerHTML = `
    <h2>创建考试</h2>
    <form onsubmit="createExam(event)">
      <div class="form-group">
        <label>考试名称</label>
        <input type="text" name="title" placeholder="例如: 期末考试">
      </div>
      <div class="form-group">
        <label>考试时长 (分钟)</label>
        <input type="number" name="duration" value="60" min="5" required>
      </div>
      <div class="form-group">
        <label>题目级别筛选</label>
        <div style="display: flex; gap: 10px; margin-bottom: 10px;">
          <label style="display: flex; align-items: center; gap: 5px;">
            <input type="checkbox" checked onchange="toggleLevelFilter(this, 'A')"> 
            <span style="background: ${levelColors.A}; color: white; padding: 2px 8px; border-radius: 3px; font-size: 12px;">A级</span>
          </label>
          <label style="display: flex; align-items: center; gap: 5px;">
            <input type="checkbox" checked onchange="toggleLevelFilter(this, 'B')"> 
            <span style="background: ${levelColors.B}; color: white; padding: 2px 8px; border-radius: 3px; font-size: 12px;">B级</span>
          </label>
          <label style="display: flex; align-items: center; gap: 5px;">
            <input type="checkbox" checked onchange="toggleLevelFilter(this, 'C')"> 
            <span style="background: ${levelColors.C}; color: white; padding: 2px 8px; border-radius: 3px; font-size: 12px;">C级</span>
          </label>
          <button type="button" class="btn btn-secondary" onclick="selectAllQuestions()" style="padding: 5px 10px; font-size: 12px;">全选</button>
        </div>
        <div id="examQuestionList" style="max-height: 300px; overflow-y: auto; border: 1px solid #ddd; padding: 10px; border-radius: 5px;">
          ${renderExamQuestionList(questions)}
        </div>
      </div>
      <button type="submit" class="btn btn-primary">创建考试</button>
    </form>
  `;

  modal.style.display = 'block';
}

function renderExamQuestionList(questions) {
  const levelColors = { A: '#e74c3c', B: '#f39c12', C: '#3498db' };
  const levelMap = { A: 'A级', B: 'B级', C: 'C级' };
  
  return questions.map((q, i) => `
    <div class="question-checkbox" data-level="${q.level}">
      <div class="checkbox-group">
        <input type="checkbox" name="questions" value="${q.id}" id="eq${q.id}" class="question-check">
        <label for="eq${q.id}">
          <span style="background: ${levelColors[q.level] || '#3498db'}; color: white; padding: 1px 6px; border-radius: 3px; font-size: 10px;">${levelMap[q.level] || 'C级'}</span>
          ${escapeHtml(q.question.substring(0, 60))}${q.question.length > 60 ? '...' : ''}
        </label>
      </div>
    </div>
  `).join('');
}

function toggleLevelFilter(checkbox, level) {
  const items = document.querySelectorAll(`.question-checkbox[data-level="${level}"]`);
  items.forEach(item => {
    item.style.display = checkbox.checked ? 'block' : 'none';
  });
}

function selectAllQuestions() {
  document.querySelectorAll('.question-check:visible').forEach(cb => cb.checked = true);
}

async function createExam(e) {
  e.preventDefault();
  const form = e.target;
  const question_ids = Array.from(form.querySelectorAll('input[name="questions"]:checked'))
    .map(cb => parseInt(cb.value));

  const data = {
    title: form.title.value,
    duration: parseInt(form.duration.value),
    question_ids
  };

  try {
    await fetch(API_BASE + '/api/exams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    alert('考试创建成功!');
    closeModal();
    loadExams();
    loadDashboard();
  } catch (err) {
    alert('创建失败: ' + err.message);
  }
}

async function startExam(examId) {
  try {
    const res = await fetch(API_BASE + `/api/exams/${examId}`);
    if (!res.ok) throw new Error('考试不存在');

    const exam = await res.json();
    currentExamId = examId;
    timeLeft = exam.duration * 60;
    initialTime = exam.duration * 60;

    document.querySelectorAll('nav button').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById('page-exam').classList.add('active');
    document.getElementById('examTitle').textContent = exam.title;

    renderExam(exam);
    startTimer();
  } catch (err) {
    alert('加载考试失败: ' + err.message);
  }
}

function renderExam(exam) {
  const content = document.getElementById('examContent');

  let html = `
    <div class="exam-layout">
      <div class="exam-main">
        <div class="exam-header">
          <div class="exam-info">
            <span><strong>考试名称:</strong> ${escapeHtml(exam.title)}</span>
            <span><strong>时长:</strong> ${exam.duration}分钟</span>
            <span><strong>总分:</strong> ${exam.total_score}分</span>
            <span><strong>题目数:</strong> ${exam.questions.length}道</span>
          </div>
          <div class="timer" id="timer">${formatTime(timeLeft)}</div>
        </div>

        <div class="student-form">
          <div class="form-group">
            <label>姓名</label>
            <input type="text" id="studentName" placeholder="选填">
          </div>
          <div class="form-group">
            <label>学号</label>
            <input type="text" id="studentId" placeholder="选填">
          </div>
        </div>

        <div class="questions-scroll">
          <form id="examForm" onsubmit="submitExam(event)">
            ${exam.questions.map((q, i) => renderQuestion(q, i)).join('')}

            <div class="submit-exam">
              <button type="submit" class="btn btn-primary" style="padding: 15px 40px; font-size: 18px;">
                提交试卷
              </button>
            </div>
          </form>
        </div>
      </div>
      
      <div class="question-navigator" id="questionNavigator">
        <div class="navigator-header">
          <span>答题卡</span>
          <span class="navigator-stats" id="navigatorStats">已答: 0 / ${exam.questions.length}</span>
        </div>
        <div class="navigator-grid" id="navigatorGrid">
          ${exam.questions.map((q, i) => `
            <div class="nav-item" data-question-id="${q.id}" data-index="${i + 1}" onclick="scrollToQuestion(${q.id})">
              ${i + 1}
            </div>
          `).join('')}
        </div>
        <div class="navigator-legend">
          <span class="legend-item"><span class="legend-dot answered"></span> 已答</span>
          <span class="legend-item"><span class="legend-dot"></span> 未答</span>
        </div>
      </div>
    </div>
  `;

  content.innerHTML = html;
  initOptionHandlers();
}

function renderQuestion(q, index) {
  const typeMap = { single: '单选题', multiple: '多选题', truefalse: '判断题', fill: '填空题' };

  let optionsHtml = '';

  if (q.type === 'single' || q.type === 'multiple') {
    optionsHtml = `
      <div class="question-options" data-type="${q.type}" data-question-id="${q.id}">
        ${formatOptionsToLabels(q.options).map((opt, i) => `
          <label class="option-label" data-value="${opt.key}">
            <span class="option-checkbox"></span>
            <input type="checkbox" name="q_${q.id}" value="${opt.key}" style="display:none;">
            <span class="option-text">${opt.key}. ${escapeHtml(opt.value)}</span>
          </label>
        `).join('')}
      </div>
    `;
  } else if (q.type === 'truefalse') {
    optionsHtml = `
      <div class="question-options" data-type="truefalse" data-question-id="${q.id}">
        <label class="option-label" data-value="true">
          <span class="option-checkbox"></span>
          <input type="checkbox" name="q_${q.id}" value="true" style="display:none;">
          <span class="option-text">正确</span>
        </label>
        <label class="option-label" data-value="false">
          <span class="option-checkbox"></span>
          <input type="checkbox" name="q_${q.id}" value="false" style="display:none;">
          <span class="option-text">错误</span>
        </label>
      </div>
    `;
  } else if (q.type === 'fill') {
    optionsHtml = `
      <div class="question-options">
        <input type="text" name="q_${q.id}" placeholder="请输入答案" class="fill-input">
      </div>
    `;
  }

  return `
    <div class="question-card" id="question-${q.id}" data-question-index="${index + 1}">
      <div class="question-title">
        <span class="question-number">${index + 1}.</span>
        ${escapeHtml(q.question)}
        <span class="question-score">(${q.score}分)</span>
      </div>
      ${optionsHtml}
    </div>
  `;
}

function formatOptionsToLabels(options) {
  try {
    const opts = typeof options === 'string' ? JSON.parse(options) : options;
    if (typeof opts === 'object' && !Array.isArray(opts)) {
      return Object.entries(opts).map(([key, val]) => ({ key, value: val }));
    }
    if (Array.isArray(opts)) {
      return opts.map((val, i) => ({ key: String.fromCharCode(65 + i), value: val }));
    }
    return [];
  } catch {
    return [];
  }
}

function initOptionHandlers() {
  document.querySelectorAll('.option-label').forEach(label => {
    label.addEventListener('click', function(e) {
      const container = this.closest('.question-options');
      const type = container.dataset.type;
      const checkbox = this.querySelector('input[type="checkbox"]');
      const questionId = container.dataset.questionId;
      
      if (type === 'single' || type === 'truefalse') {
        container.querySelectorAll('.option-label').forEach(l => {
          l.classList.remove('selected');
          l.querySelector('input[type="checkbox"]').checked = false;
        });
        this.classList.add('selected');
        checkbox.checked = true;
      } else {
        this.classList.toggle('selected');
        checkbox.checked = !checkbox.checked;
      }
      
      updateNavigatorStatus(questionId);
      updateAnsweredCount();
    });
  });
  
  document.querySelectorAll('.fill-input').forEach(input => {
    input.addEventListener('input', function() {
      const card = this.closest('.question-card');
      const questionId = card.id.replace('question-', '');
      updateNavigatorStatus(questionId);
      updateAnsweredCount();
    });
  });
}

function updateNavigatorStatus(questionId) {
  const card = document.getElementById(`question-${questionId}`);
  const navItem = document.querySelector(`.nav-item[data-question-id="${questionId}"]`);
  
  if (!card || !navItem) return;
  
  const container = card.querySelector('.question-options');
  let isAnswered = false;
  
  if (container) {
    const checkedInputs = container.querySelectorAll('input[type="checkbox"]:checked');
    isAnswered = checkedInputs.length > 0;
  } else {
    const fillInput = card.querySelector('.fill-input');
    isAnswered = fillInput && fillInput.value.trim() !== '';
  }
  
  navItem.classList.toggle('answered', isAnswered);
}

function updateAnsweredCount() {
  const total = document.querySelectorAll('.nav-item').length;
  const answered = document.querySelectorAll('.nav-item.answered').length;
  const stats = document.getElementById('navigatorStats');
  if (stats) {
    stats.textContent = `已答: ${answered} / ${total}`;
  }
}

function scrollToQuestion(questionId) {
  const card = document.getElementById(`question-${questionId}`);
  const scrollContainer = document.querySelector('.questions-scroll');
  if (card && scrollContainer) {
    const containerRect = scrollContainer.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    const scrollTop = scrollContainer.scrollTop + cardRect.top - containerRect.top - 50;
    
    scrollContainer.scrollTo({
      top: scrollTop,
      behavior: 'smooth'
    });
    
    card.style.boxShadow = '0 0 0 3px #3498db';
    setTimeout(() => {
      card.style.boxShadow = '';
    }, 1500);
  }
}

function startTimer() {
  if (examTimer) clearInterval(examTimer);

  examTimer = setInterval(() => {
    timeLeft--;
    document.getElementById('timer').textContent = formatTime(timeLeft);

    if (timeLeft <= 0) {
      clearInterval(examTimer);
      alert('考试时间到，系统将自动提交!');
      document.getElementById('examForm').requestSubmit();
    }
  }, 1000);
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

async function submitExam(e) {
  e.preventDefault();

  const form = e.target;
  const answers = {};

  form.querySelectorAll('input[name^="q_"]').forEach(input => {
    const qId = input.name.replace('q_', '');
    if (input.type === 'checkbox') {
      if (!answers[qId]) answers[qId] = [];
      if (input.checked) answers[qId].push(input.value);
    } else {
      answers[qId] = input.value;
    }
  });

  const studentName = document.getElementById('studentName').value.trim();
  const studentId = document.getElementById('studentId').value.trim();
  const duration = initialTime - timeLeft;

  const data = {
    exam_id: currentExamId,
    student_name: studentName || '匿名考生',
    student_id: studentId || null,
    duration,
    answers
  };

  try {
    const res = await fetch(API_BASE + '/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });

    const result = await res.json();

    if (examTimer) clearInterval(examTimer);

    showResult(result);
  } catch (err) {
    alert('提交失败: ' + err.message);
  }
}

function showResult(result) {
  const content = document.getElementById('examContent');
  const percentage = result.percentage;
  let grade = '';
  let gradeColor = '';

  if (percentage >= 90) { grade = '优秀'; gradeColor = '#27ae60'; }
  else if (percentage >= 80) { grade = '良好'; gradeColor = '#2ecc71'; }
  else if (percentage >= 70) { grade = '中等'; gradeColor = '#f39c12'; }
  else if (percentage >= 60) { grade = '及格'; gradeColor = '#e67e22'; }
  else { grade = '不及格'; gradeColor = '#e74c3c'; }

  const typeMap = { single: '单选题', multiple: '多选题', truefalse: '判断题', fill: '填空题' };
  const correctCount = result.questionResults ? result.questionResults.filter(q => q.isCorrect).length : 0;
  const totalCount = result.questionResults ? result.questionResults.length : 0;

  let html = `
    <div class="result-summary" style="background: linear-gradient(135deg, ${gradeColor}, ${gradeColor}dd); color: #fff; padding: 30px; border-radius: 10px; margin-bottom: 20px; text-align: center;">
      <h2 style="margin: 0 0 15px 0;">考试完成!</h2>
      <div style="font-size: 48px; font-weight: bold;">${result.score} / ${result.total_score}</div>
      <div style="font-size: 24px; margin-top: 10px;">${percentage}% - ${grade}</div>
      <div style="margin-top: 15px; font-size: 16px; opacity: 0.9;">
        答对 ${correctCount} / ${totalCount} 题
      </div>
    </div>

    <div class="result-toolbar" style="display: flex; gap: 10px; margin-bottom: 20px; flex-wrap: wrap;">
      <button id="toggleDetails" class="btn btn-secondary" onclick="toggleResultDetails()">
        <span id="toggleIcon">▼</span> <span id="toggleText">展开详细答案</span>
      </button>
      <button class="btn btn-primary" onclick="location.reload()">
        返回首页
      </button>
    </div>

    <div id="resultDetails" class="result-details" style="display: none;">
  `;

  if (result.questionResults) {
    result.questionResults.forEach(q => {
      const statusColor = q.isCorrect ? '#27ae60' : '#e74c3c';
      const statusText = q.isCorrect ? '✓ 正确' : '✗ 错误';
      const earnedScore = q.isCorrect ? q.score : 0;
      
      let optionsHtml = '';
      if (q.options && (q.type === 'single' || q.type === 'multiple')) {
        optionsHtml = `<div class="q-options"><ul>`;
        for (const [key, val] of Object.entries(q.options)) {
          const isUserAns = q.userAnswer && q.userAnswer.toUpperCase().includes(key);
          const isCorrectAns = q.correctAnswer && q.correctAnswer.toUpperCase().includes(key);
          let style = '';
          if (isCorrectAns) style = 'background: #d4edda; border-color: #27ae60; font-weight: bold;';
          else if (isUserAns && !isCorrectAns) style = 'background: #f8d7da; border-color: #e74c3c;';
          optionsHtml += `<li style="padding: 8px; border-radius: 5px; margin: 5px 0; ${style}">${key}. ${escapeHtml(val)}</li>`;
        }
        optionsHtml += `</ul></div>`;
      }

      html += `
        <div class="result-item" style="background: #fff; border-radius: 8px; padding: 20px; margin-bottom: 15px; box-shadow: 0 2px 5px rgba(0,0,0,0.1);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <span style="font-weight: bold; color: #2c3e50;">第${q.index}题 <span style="font-size: 12px; color: #7f8c8d;">(${typeMap[q.type] || q.type})</span></span>
            <span style="color: ${statusColor}; font-weight: bold;">${statusText} (${earnedScore}/${q.score}分)</span>
          </div>
          <div style="color: #333; margin-bottom: 10px;">${escapeHtml(q.question)}</div>
          ${optionsHtml}
          <div style="display: flex; gap: 20px; margin-top: 10px; font-size: 14px;">
            <span style="color: ${q.isCorrect ? '#27ae60' : '#e74c3c'};">
              <strong>你的答案:</strong> ${escapeHtml(q.userAnswer)}
            </span>
            ${!q.isCorrect ? `
            <span style="color: #27ae60;">
              <strong>正确答案:</strong> ${escapeHtml(q.correctAnswer)}
            </span>` : ''}
          </div>
        </div>
      `;
    });
  }

  html += `
    </div>
  `;

  content.innerHTML = html;
}

function toggleResultDetails() {
  const details = document.getElementById('resultDetails');
  const icon = document.getElementById('toggleIcon');
  const text = document.getElementById('toggleText');
  const navigator = document.getElementById('resultNavigator');
  
  if (details.style.display === 'none') {
    details.style.display = 'block';
    details.style.animation = 'fadeIn 0.3s ease';
    icon.textContent = '▲';
    text.textContent = '收起详细答案';
    if (navigator) navigator.style.display = 'block';
  } else {
    details.style.display = 'none';
    icon.textContent = '▼';
    text.textContent = '展开详细答案';
    if (navigator) navigator.style.display = 'none';
  }
}

function scrollToResultQuestion(index) {
  const item = document.getElementById(`result-question-${index}`);
  const scrollContainer = document.querySelector('#resultDetails .questions-scroll');
  if (item && scrollContainer) {
    const containerRect = scrollContainer.getBoundingClientRect();
    const itemRect = item.getBoundingClientRect();
    const scrollTop = scrollContainer.scrollTop + itemRect.top - containerRect.top - 50;
    
    scrollContainer.scrollTo({
      top: scrollTop,
      behavior: 'smooth'
    });
    
    item.style.boxShadow = '0 0 0 3px #3498db';
    setTimeout(() => {
      item.style.boxShadow = '';
    }, 1500);
  }
}

async function loadResults() {
  try {
    const res = await fetch(API_BASE + '/api/results');
    const results = await res.json();
    cachedResults = results;
    
    const tbody = document.getElementById('resultsList');

    if (results.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;">暂无成绩记录</td></tr>';
      document.getElementById('resultPaginationBar').style.display = 'none';
      return;
    }

    const pageSize = 20;
    const totalPages = Math.ceil(results.length / pageSize);
    window.resultTotalPages = totalPages;
    window.resultCurrentPage = 1;

    function updateResultPagination() {
      const paginationBar = document.getElementById('resultPaginationBar');
      const pageInfo = document.getElementById('resultPageInfo');
      const totalCount = document.getElementById('resultTotalCount');
      const prevBtn = document.getElementById('resultPrevPage');
      const nextBtn = document.getElementById('resultNextPage');
      const pageInput = document.getElementById('resultPageInput');
      
      if (totalPages > 1) {
        paginationBar.style.display = 'flex';
        pageInfo.textContent = `第 ${window.resultCurrentPage} / ${totalPages} 页`;
        totalCount.textContent = `共 ${results.length} 条记录`;
        prevBtn.disabled = window.resultCurrentPage === 1;
        nextBtn.disabled = window.resultCurrentPage === totalPages;
        if (pageInput) pageInput.max = totalPages;
      } else {
        paginationBar.style.display = 'none';
      }
    }

    function renderResultPage(page) {
      const start = (page - 1) * pageSize;
      const end = start + pageSize;
      const pageResults = results.slice(start, end);

      tbody.innerHTML = pageResults.map(r => `
        <tr class="result-row">
          <td class="col-title" title="${escapeHtml(r.exam_title)}">${escapeHtml(r.exam_title)}</td>
          <td class="col-name">${escapeHtml(r.student_name)}</td>
          <td class="col-id">${escapeHtml(r.student_id || '-')}</td>
          <td class="col-score"><strong style="color: ${r.score / r.total_score >= 0.6 ? '#27ae60' : '#e74c3c'}">${r.score}</strong></td>
          <td class="col-total">${r.total_score}</td>
          <td class="col-duration">${formatDuration(r.duration)} / ${r.exam_duration ? r.exam_duration + '分钟' : '不限'}</td>
          <td class="col-time">${new Date(r.submitted_at).toLocaleString('zh-CN')}</td>
          <td class="col-action">
            <button class="btn btn-secondary btn-sm" onclick="viewResultDetail(${r.id})">查看</button>
            <button class="btn btn-danger btn-sm" onclick="deleteResult(${r.id})">删除</button>
          </td>
        </tr>
      `).join('');

      updateResultPagination();
    }

    window.goToResultPage = function(page) {
      if (page < 1 || page > totalPages) return;
      window.resultCurrentPage = page;
      renderResultPage(window.resultCurrentPage);
      document.querySelector('.results-content').scrollTop = 0;
    };

    window.goToResultPageInput = function() {
      const input = document.getElementById('resultPageInput');
      const page = parseInt(input.value);
      if (page && page >= 1 && page <= totalPages) {
        goToResultPage(page);
        input.value = window.resultCurrentPage;
      } else {
        input.value = window.resultCurrentPage;
      }
    };

    renderResultPage(1);
  } catch (err) {
    console.error('加载成绩失败:', err);
  }
}

function formatDuration(seconds) {
  if (!seconds && seconds !== 0) return '-';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return `${s}秒`;
  if (s === 0) return `${m}分钟`;
  return `${m}分${s}秒`;
}

async function viewResultDetail(resultId) {
  try {
    const res = await fetch(API_BASE + `/api/results/${resultId}`);
    if (!res.ok) throw new Error('成绩记录不存在');
    const result = await res.json();

    document.querySelectorAll('nav button').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById('page-exam').classList.add('active');
    document.getElementById('examTitle').textContent = '成绩详情 - ' + result.exam_title;

    showResultDetailPage(result);
  } catch (err) {
    alert('加载详情失败: ' + err.message);
  }
}

function showResultDetailPage(result) {
  const content = document.getElementById('examContent');
  const percentage = result.percentage;
  let grade = '';
  let gradeColor = '';

  if (percentage >= 90) { grade = '优秀'; gradeColor = '#27ae60'; }
  else if (percentage >= 80) { grade = '良好'; gradeColor = '#2ecc71'; }
  else if (percentage >= 70) { grade = '中等'; gradeColor = '#f39c12'; }
  else if (percentage >= 60) { grade = '及格'; gradeColor = '#e67e22'; }
  else { grade = '不及格'; gradeColor = '#e74c3c'; }

  const typeMap = { single: '单选题', multiple: '多选题', truefalse: '判断题', fill: '填空题' };
  const correctCount = result.questionResults ? result.questionResults.filter(q => q.isCorrect).length : 0;
  const totalCount = result.questionResults ? result.questionResults.length : 0;

  let questionsHtml = '';
  if (result.questionResults) {
    result.questionResults.forEach(q => {
      const statusColor = q.isCorrect ? '#27ae60' : '#e74c3c';
      const statusText = q.isCorrect ? '✓ 正确' : '✗ 错误';
      const earnedScore = q.isCorrect ? q.score : 0;
      
      let optionsHtml = '';
      if (q.options && (q.type === 'single' || q.type === 'multiple')) {
        optionsHtml = `<div class="q-options"><ul>`;
        for (const [key, val] of Object.entries(q.options)) {
          const isUserAns = q.userAnswer && q.userAnswer.toUpperCase().includes(key);
          const isCorrectAns = q.correctAnswer && q.correctAnswer.toUpperCase().includes(key);
          let style = '';
          if (isCorrectAns) style = 'background: #d4edda; border-color: #27ae60; font-weight: bold;';
          else if (isUserAns && !isCorrectAns) style = 'background: #f8d7da; border-color: #e74c3c;';
          optionsHtml += `<li style="padding: 8px; border-radius: 5px; margin: 5px 0; ${style}">${key}. ${escapeHtml(val)}</li>`;
        }
        optionsHtml += `</ul></div>`;
      }

      questionsHtml += `
        <div class="result-item" id="result-question-${q.index}" style="background: #fff; border-radius: 8px; padding: 20px; margin-bottom: 15px; box-shadow: 0 2px 5px rgba(0,0,0,0.1);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <span style="font-weight: bold; color: #2c3e50;">第${q.index}题 <span style="font-size: 12px; color: #7f8c8d;">(${typeMap[q.type] || q.type})</span></span>
            <span style="color: ${statusColor}; font-weight: bold;">${statusText} (${earnedScore}/${q.score}分)</span>
          </div>
          <div style="color: #333; margin-bottom: 10px;">${escapeHtml(q.question)}</div>
          ${optionsHtml}
          <div style="display: flex; gap: 20px; margin-top: 10px; font-size: 14px;">
            <span style="color: ${q.isCorrect ? '#27ae60' : '#e74c3c'};">
              <strong>你的答案:</strong> ${escapeHtml(q.userAnswer)}
            </span>
            ${!q.isCorrect ? `
            <span style="color: #27ae60;">
              <strong>正确答案:</strong> ${escapeHtml(q.correctAnswer)}
            </span>` : ''}
          </div>
        </div>
      `;
    });
  }

  let html = `
    <div class="result-layout">
      <div class="result-main">
        <div class="result-info-bar" style="background: #ecf0f1; padding: 15px; border-radius: 8px; margin-bottom: 20px;">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
            <div>
              <strong>考生:</strong> ${escapeHtml(result.student_name)} 
              ${result.student_id ? ` | <strong>学号:</strong> ${escapeHtml(result.student_id)}` : ''}
            </div>
            <div>
              <strong>交卷时间:</strong> ${new Date(result.submitted_at).toLocaleString('zh-CN')}
            </div>
          </div>
        </div>

        <div class="result-summary" style="background: linear-gradient(135deg, ${gradeColor}, ${gradeColor}dd); color: #fff; padding: 30px; border-radius: 10px; margin-bottom: 20px; text-align: center;">
          <h2 style="margin: 0 0 15px 0;">考试成绩</h2>
          <div style="font-size: 48px; font-weight: bold;">${result.score} / ${result.total_score}</div>
          <div style="font-size: 24px; margin-top: 10px;">${percentage}% - ${grade}</div>
          <div style="margin-top: 15px; font-size: 16px; opacity: 0.9;">
            答对 ${correctCount} / ${totalCount} 题
          </div>
        </div>

        <div class="result-toolbar" style="display: flex; gap: 10px; margin-bottom: 20px; flex-wrap: wrap;">
          <button id="toggleDetails" class="btn btn-secondary" onclick="toggleResultDetails()">
            <span id="toggleIcon">▼</span> <span id="toggleText">展开详细答案</span>
          </button>
          <button class="btn btn-primary" onclick="location.reload()">
            返回首页
          </button>
        </div>

        <div id="resultDetails" class="result-details" style="display: none;">
          <div class="questions-scroll">
            ${questionsHtml}
          </div>
        </div>
      </div>
      
      <div class="result-navigator" id="resultNavigator" style="display: none;">
        <div class="navigator-header">
          <span>答题卡</span>
          <span class="navigator-stats">正确: ${correctCount} / ${totalCount}</span>
        </div>
        <div class="navigator-grid">
          ${result.questionResults ? result.questionResults.map(q => `
            <div class="nav-item ${q.isCorrect ? 'correct' : 'wrong'}" onclick="scrollToResultQuestion(${q.index})">
              ${q.index}
            </div>
          `).join('') : ''}
        </div>
        <div class="navigator-legend">
          <span class="legend-item"><span class="legend-dot correct"></span> 正确</span>
          <span class="legend-item"><span class="legend-dot wrong"></span> 错误</span>
        </div>
      </div>
    </div>
  `;

  content.innerHTML = html;
}

function closeModal() {
  document.getElementById('modal').style.display = 'none';
}

window.onclick = function(e) {
  if (e.target.className === 'modal') {
    closeModal();
  }
};

const practiceConfig = {
  A: { count: 40, duration: 40, name: 'A级练习' },
  B: { count: 60, duration: 60, name: 'B级练习' },
  C: { count: 90, duration: 90, name: 'C级练习' }
};

let currentPracticeLevel = null;

function resetPracticePage() {
  document.querySelector('.practice-selector').style.display = 'block';
  document.getElementById('practiceContent').style.display = 'none';
  if (examTimer) {
    clearInterval(examTimer);
    examTimer = null;
  }
}

async function startPractice(level) {
  const config = practiceConfig[level];
  if (!config) return;

  currentPracticeLevel = level;
  
  document.querySelector('.practice-selector').style.display = 'none';
  const content = document.getElementById('practiceContent');
  content.style.display = 'block';
  content.innerHTML = '<div class="loading" style="text-align:center;padding:40px;"><div style="font-size:20px;">正在随机抽取题目...</div></div>';

  try {
    const res = await fetch(API_BASE + `/api/practice/${level}?count=${config.count}`);
    if (!res.ok) throw new Error('获取题目失败');
    
    const data = await res.json();
    
    if (data.questions.length === 0) {
      content.innerHTML = `<p class="export-hint">该级别题库中暂无题目，请先导入题目</p>
        <button class="btn btn-primary" onclick="resetPracticePage()">返回选择</button>`;
      return;
    }

    currentExamId = null;
    timeLeft = config.duration * 60;
    initialTime = config.duration * 60;

    document.querySelectorAll('nav button').forEach(b => b.classList.remove('active'));
    
    renderPractice(data.questions, level, config);
    startTimer();
  } catch (err) {
    content.innerHTML = `<p class="export-hint">加载失败: ${err.message}</p>
      <button class="btn btn-primary" onclick="resetPracticePage()">重试</button>`;
  }
}

function renderPractice(questions, level, config) {
  const content = document.getElementById('practiceContent');
  const levelColors = { A: '#e74c3c', B: '#f39c12', C: '#3498db' };

  let html = `
    <div class="exam-layout">
      <div class="exam-main">
        <div class="exam-header">
          <div class="exam-info">
            <span style="background: ${levelColors[level]}; color: white; padding: 4px 12px; border-radius: 4px; font-weight: bold;">${level}级</span>
            <span><strong>练习名称:</strong> ${config.name}</span>
            <span><strong>时长:</strong> ${config.duration}分钟</span>
            <span><strong>题目数:</strong> ${questions.length}道</span>
          </div>
          <div class="timer" id="timer">${formatTime(timeLeft)}</div>
        </div>

        <div class="student-form">
          <div class="form-group">
            <label>姓名</label>
            <input type="text" id="studentName" placeholder="选填">
          </div>
          <div class="form-group">
            <label>学号</label>
            <input type="text" id="studentId" placeholder="选填">
          </div>
        </div>

        <div class="questions-scroll">
          <form id="practiceForm" onsubmit="submitPractice(event, '${level}')">
            ${questions.map((q, i) => renderQuestion(q, i)).join('')}

            <div class="submit-exam">
              <button type="submit" class="btn btn-primary" style="padding: 15px 40px; font-size: 18px;">
                提交练习
              </button>
            </div>
          </form>
        </div>
      </div>
      
      <div class="question-navigator" id="questionNavigator">
        <div class="navigator-header">
          <span>答题卡</span>
          <span class="navigator-stats" id="navigatorStats">已答: 0 / ${questions.length}</span>
        </div>
        <div class="navigator-grid" id="navigatorGrid">
          ${questions.map((q, i) => `
            <div class="nav-item" data-question-id="${q.id}" data-index="${i + 1}" onclick="scrollToQuestion(${q.id})">
              ${i + 1}
            </div>
          `).join('')}
        </div>
        <div class="navigator-legend">
          <span class="legend-item"><span class="legend-dot answered"></span> 已答</span>
          <span class="legend-item"><span class="legend-dot"></span> 未答</span>
        </div>
      </div>
    </div>
  `;

  content.innerHTML = html;
  initOptionHandlers();
}

async function submitPractice(e, level) {
  e.preventDefault();

  const form = e.target;
  const answers = {};
  const questionIds = [];

  form.querySelectorAll('input[name^="q_"]').forEach(input => {
    const qId = input.name.replace('q_', '');
    if (!questionIds.includes(qId)) questionIds.push(qId);
    
    if (input.type === 'checkbox') {
      if (!answers[qId]) answers[qId] = [];
      if (input.checked) answers[qId].push(input.value);
    } else {
      if (!answers[qId]) answers[qId] = '';
      if (input.value.trim()) answers[qId] = input.value;
    }
  });

  const studentName = document.getElementById('studentName').value.trim();
  const studentId = document.getElementById('studentId').value.trim();
  const duration = initialTime - timeLeft;

  const practiceConfig = { A: { count: 40, duration: 40 }, B: { count: 60, duration: 60 }, C: { count: 90, duration: 90 } };
  const config = practiceConfig[level];
  const practiceTitle = `${level}级随机练习 - ${new Date().toLocaleString('zh-CN', {month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})}`;

  const data = {
    level,
    question_ids: questionIds,
    student_name: studentName || '匿名考生',
    student_id: studentId || null,
    duration,
    answers
  };

  try {
    const res = await fetch(API_BASE + '/api/practice/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });

    const result = await res.json();

    if (examTimer) clearInterval(examTimer);

    const saveData = {
      title: practiceTitle,
      level: level,
      question_ids: questionIds,
      duration: config.duration
    };
    
    fetch(API_BASE + '/api/practices', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(saveData)
    }).then(r => r.json()).then(saveResult => {
      if (saveResult.id) {
        result.savedPracticeId = saveResult.id;
        result.savedPracticeTitle = practiceTitle;
      }
      showPracticeResult(result, level, questionIds);
    }).catch(err => {
      showPracticeResult(result, level, questionIds);
    });
  } catch (err) {
    alert('提交失败: ' + err.message);
  }
}

function showPracticeResult(result, level, questionIds) {
  const content = document.getElementById('practiceContent');
  const percentage = result.percentage;
  const levelColors = { A: '#e74c3c', B: '#f39c12', C: '#3498db' };
  let grade = '';
  let gradeColor = '';

  if (percentage >= 90) { grade = '优秀'; gradeColor = '#27ae60'; }
  else if (percentage >= 80) { grade = '良好'; gradeColor = '#2ecc71'; }
  else if (percentage >= 70) { grade = '中等'; gradeColor = '#f39c12'; }
  else if (percentage >= 60) { grade = '及格'; gradeColor = '#e67e22'; }
  else { grade = '不及格'; gradeColor = '#e74c3c'; }

  const typeMap = { single: '单选题', multiple: '多选题', truefalse: '判断题', fill: '填空题' };
  const correctCount = result.questionResults ? result.questionResults.filter(q => q.isCorrect).length : 0;
  const totalCount = result.questionResults ? result.questionResults.length : 0;

  const savedInfo = result.savedPracticeId ? 
    `<div style="background: #d4edda; color: #155724; padding: 10px 15px; border-radius: 8px; margin-top: 10px;">
      ✓ 练习已保存：「${result.savedPracticeTitle}」可在「练习管理」中再次使用
    </div>` : '';

  let questionsHtml = '';
  if (result.questionResults) {
    result.questionResults.forEach(q => {
      const statusColor = q.isCorrect ? '#27ae60' : '#e74c3c';
      const statusText = q.isCorrect ? '✓ 正确' : '✗ 错误';
      const earnedScore = q.isCorrect ? q.score : 0;
      
      let optionsHtml = '';
      if (q.options && (q.type === 'single' || q.type === 'multiple')) {
        optionsHtml = `<div class="q-options"><ul>`;
        for (const [key, val] of Object.entries(q.options)) {
          const isUserAns = q.userAnswer && q.userAnswer.toUpperCase().includes(key);
          const isCorrectAns = q.correctAnswer && q.correctAnswer.toUpperCase().includes(key);
          let style = '';
          if (isCorrectAns) style = 'background: #d4edda; border-color: #27ae60; font-weight: bold;';
          else if (isUserAns && !isCorrectAns) style = 'background: #f8d7da; border-color: #e74c3c;';
          optionsHtml += `<li style="padding: 8px; border-radius: 5px; margin: 5px 0; ${style}">${key}. ${escapeHtml(val)}</li>`;
        }
        optionsHtml += `</ul></div>`;
      }

      questionsHtml += `
        <div class="result-item" id="result-question-${q.index}" style="background: #fff; border-radius: 8px; padding: 20px; margin-bottom: 15px; box-shadow: 0 2px 5px rgba(0,0,0,0.1);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <span style="font-weight: bold; color: #2c3e50;">第${q.index}题 <span style="font-size: 12px; color: #7f8c8d;">(${typeMap[q.type] || q.type})</span></span>
            <span style="color: ${statusColor}; font-weight: bold;">${statusText} (${earnedScore}/${q.score}分)</span>
          </div>
          <div style="color: #333; margin-bottom: 10px;">${escapeHtml(q.question)}</div>
          ${optionsHtml}
          <div style="display: flex; gap: 20px; margin-top: 10px; font-size: 14px;">
            <span style="color: ${q.isCorrect ? '#27ae60' : '#e74c3c'};">
              <strong>你的答案:</strong> ${escapeHtml(q.userAnswer)}
            </span>
            ${!q.isCorrect ? `
            <span style="color: #27ae60;">
              <strong>正确答案:</strong> ${escapeHtml(q.correctAnswer)}
            </span>` : ''}
          </div>
        </div>
      `;
    });
  }

  let html = `
    <div class="result-layout">
      <div class="result-main">
        <div class="result-summary" style="background: linear-gradient(135deg, ${gradeColor}, ${gradeColor}dd); color: #fff; padding: 30px; border-radius: 10px; margin-bottom: 20px; text-align: center;">
          <h2 style="margin: 0 0 15px 0;">练习完成!</h2>
          <div style="font-size: 48px; font-weight: bold;">${result.score} / ${result.total_score}</div>
          <div style="font-size: 24px; margin-top: 10px;">${percentage}% - ${grade}</div>
          <div style="margin-top: 15px; font-size: 16px; opacity: 0.9;">
            答对 ${correctCount} / ${totalCount} 题
          </div>
          <div style="margin-top: 10px; font-size: 14px; opacity: 0.8;">
            <span style="background: ${levelColors[level]}; padding: 2px 10px; border-radius: 4px;">${level}级练习</span>
          </div>
          ${savedInfo}
        </div>

        <div class="result-toolbar" style="display: flex; gap: 10px; margin-bottom: 20px; flex-wrap: wrap;">
          <button id="toggleDetails" class="btn btn-secondary" onclick="toggleResultDetails()">
            <span id="toggleIcon">▼</span> <span id="toggleText">展开详细答案</span>
          </button>
          <button class="btn btn-primary" onclick="location.reload()">
            返回首页
          </button>
        </div>

        <div id="resultDetails" class="result-details" style="display: none;">
          <div class="questions-scroll">
            ${questionsHtml}
          </div>
        </div>
      </div>
      
      <div class="result-navigator" id="resultNavigator" style="display: none;">
        <div class="navigator-header">
          <span>答题卡</span>
          <span class="navigator-stats">正确: ${correctCount} / ${totalCount}</span>
        </div>
        <div class="navigator-grid">
          ${result.questionResults ? result.questionResults.map(q => `
            <div class="nav-item ${q.isCorrect ? 'correct' : 'wrong'}" onclick="scrollToResultQuestion(${q.index})">
              ${q.index}
            </div>
          `).join('') : ''}
        </div>
        <div class="navigator-legend">
          <span class="legend-item"><span class="legend-dot correct"></span> 正确</span>
          <span class="legend-item"><span class="legend-dot wrong"></span> 错误</span>
        </div>
      </div>
    </div>
  `;

  content.innerHTML = html;
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  const div = document.createElement('div');
  div.textContent = String(str);
  return div.innerHTML;
}

async function loadUsers() {
  try {
    const res = await fetch(API_BASE + '/api/users', { headers: getAuthHeaders() });
    if (!res.ok) {
      const err = await res.json();
      if (err.error) {
        alert(err.error);
        navigateTo('dashboard');
        return;
      }
    }
    const users = await res.json();
    cachedUsers = users;
    
    const list = document.getElementById('userList');
    
    if (users.length === 0) {
      list.innerHTML = '<p class="export-hint">暂无用户</p>';
      return;
    }
    
    list.innerHTML = users.map(u => `
      <div class="user-item" style="background: #f8f9fa; padding: 15px; border-radius: 8px; border-left: 4px solid ${u.role === 'sys_admin' ? '#e74c3c' : u.role === 'admin' ? '#f39c12' : '#3498db'};">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div>
            <h3 style="color: #2c3e50; margin-bottom: 5px;">${escapeHtml(u.name || u.username)}</h3>
            <div style="color: #7f8c8d; font-size: 14px;">
              <span>用户名: ${escapeHtml(u.username)}</span> |
              <span class="user-role ${u.role}" style="padding: 2px 8px; border-radius: 4px; font-size: 12px;">${ROLES[u.role].name}</span>
            </div>
          </div>
          <div style="display: flex; gap: 10px;">
            <button class="btn btn-secondary btn-sm" onclick="editUser(${u.id})">编辑</button>
            ${u.id !== currentUser.id ? `<button class="btn btn-danger btn-sm" onclick="deleteUser(${u.id})">删除</button>` : ''}
          </div>
        </div>
      </div>
    `).join('');
  } catch (err) {
    console.error('加载用户失败:', err);
  }
}

async function showUserModal(user = null) {
  const modal = document.getElementById('modal');
  const body = document.getElementById('modal-body');

  body.innerHTML = `
    <h2>${user ? '编辑用户' : '添加用户'}</h2>
    <form onsubmit="saveUser(event, ${user ? user.id : 'null'})">
      <div class="form-group">
        <label>用户名</label>
        <input type="text" name="username" value="${user?.username || ''}" required ${user ? 'readonly' : ''}>
      </div>
      <div class="form-group">
        <label>密码 ${user ? '(留空则不修改)' : ''}</label>
        <input type="password" name="password" ${user ? '' : 'required'}>
      </div>
      <div class="form-group">
        <label>姓名</label>
        <input type="text" name="name" value="${user?.name || ''}">
      </div>
      <div class="form-group">
        <label>角色</label>
        <select name="role" required>
          <option value="sys_admin" ${user?.role === 'sys_admin' ? 'selected' : ''}>系统管理员</option>
          <option value="admin" ${user?.role === 'admin' ? 'selected' : ''}>管理员</option>
          <option value="student" ${user?.role === 'student' ? 'selected' : ''}>考生</option>
        </select>
      </div>
      <button type="submit" class="btn btn-primary">保存</button>
    </form>
  `;

  modal.style.display = 'block';
}

async function saveUser(e, userId) {
  e.preventDefault();
  const form = e.target;
  const data = {
    username: form.username.value.trim(),
    password: form.password.value,
    name: form.name.value.trim(),
    role: form.role.value
  };

  try {
    const url = userId ? `${API_BASE}/api/users/${userId}` : `${API_BASE}/api/users`;
    const res = await fetch(url, {
      method: userId ? 'PUT' : 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(data)
    });

    const result = await res.json();
    if (result.error) {
      alert(result.error);
      return;
    }

    closeModal();
    loadUsers();
    alert(result.message);
  } catch (err) {
    alert('操作失败: ' + err.message);
  }
}

async function editUser(userId) {
  const user = cachedUsers.find(u => u.id === userId);
  if (user) {
    showUserModal(user);
  }
}

async function deleteUser(userId) {
  if (!confirm('确定要删除这个用户吗？')) return;
  
  try {
    const res = await fetch(`${API_BASE}/api/users/${userId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });

    const result = await res.json();
    if (result.error) {
      alert(result.error);
      return;
    }

    loadUsers();
    alert(result.message);
  } catch (err) {
    alert('删除失败: ' + err.message);
  }
}

async function loadPractices() {
  try {
    const res = await fetch(API_BASE + '/api/practices', { headers: getAuthHeaders() });
    const practices = await res.json();
    cachedPractices = practices;
    
    const list = document.getElementById('practiceList');
    
    if (practices.length === 0) {
      list.innerHTML = '<p class="export-hint">暂无练习，请创建练习</p>';
      return;
    }
    
    list.innerHTML = practices.map(p => `
      <div class="practice-item" style="background: #f8f9fa; padding: 15px; border-radius: 8px; border-left: 4px solid ${p.level === 'A' ? '#e74c3c' : p.level === 'B' ? '#f39c12' : '#3498db'};">
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <div>
            <h3 style="color: #2c3e50; margin-bottom: 5px;">${escapeHtml(p.title)}</h3>
            <div style="color: #7f8c8d; font-size: 14px;">
              <span style="background: ${p.level === 'A' ? '#e74c3c' : p.level === 'B' ? '#f39c12' : '#3498db'}; color: white; padding: 2px 8px; border-radius: 4px;">${p.level}级</span> |
              <span>时长: ${p.duration}分钟</span> |
              <span>题目: ${p.question_ids?.length || 0}道</span>
            </div>
          </div>
          <div style="display: flex; gap: 10px;">
            <button class="btn btn-primary btn-sm" onclick="startSavedPractice(${p.id})">开始练习</button>
            <button class="btn btn-secondary btn-sm" onclick="editPractice(${p.id})">编辑</button>
            <button class="btn btn-danger btn-sm" onclick="deletePractice(${p.id})">删除</button>
          </div>
        </div>
      </div>
    `).join('');
  } catch (err) {
    console.error('加载练习失败:', err);
  }
}

async function showPracticeModal(practice = null) {
  let questions = cachedQuestions;
  if (!questions) {
    questions = await fetch(API_BASE + '/api/questions').then(r => r.json());
    cachedQuestions = questions;
  }

  const modal = document.getElementById('modal');
  const body = document.getElementById('modal-body');
  const levelColors = { A: '#e74c3c', B: '#f39c12', C: '#3498db' };

  body.innerHTML = `
    <h2>${practice ? '编辑练习' : '创建练习'}</h2>
    <form onsubmit="savePractice(event, ${practice ? practice.id : 'null'})">
      <div class="form-group">
        <label>练习标题</label>
        <input type="text" name="title" value="${practice?.title || ''}" placeholder="例如: A级强化练习" required>
      </div>
      <div class="form-group">
        <label>级别</label>
        <select name="level" required>
          <option value="A" ${practice?.level === 'A' ? 'selected' : ''}>A级</option>
          <option value="B" ${practice?.level === 'B' ? 'selected' : ''}>B级</option>
          <option value="C" ${practice?.level === 'C' ? 'selected' : ''}>C级</option>
        </select>
      </div>
      <div class="form-group">
        <label>时长 (分钟)</label>
        <input type="number" name="duration" value="${practice?.duration || 60}" min="5" required>
      </div>
      <div class="form-group">
        <label>选择题目</label>
        <div style="max-height: 300px; overflow-y: auto; border: 1px solid #ddd; padding: 10px; border-radius: 5px;">
          ${questions.filter(q => q.level === (practice?.level || 'C')).map(q => `
            <div class="checkbox-group" style="margin: 5px 0;">
              <input type="checkbox" name="questions" value="${q.id}" ${practice?.question_ids?.includes(q.id) ? 'checked' : ''}>
              <label style="font-size: 13px;">${escapeHtml(q.question.substring(0, 50))}${q.question.length > 50 ? '...' : ''}</label>
            </div>
          `).join('')}
        </div>
      </div>
      <button type="submit" class="btn btn-primary">保存</button>
    </form>
  `;

  modal.style.display = 'block';
}

async function savePractice(e, practiceId) {
  e.preventDefault();
  const form = e.target;
  const questionIds = Array.from(form.querySelectorAll('input[name="questions"]:checked')).map(cb => parseInt(cb.value));

  const data = {
    title: form.title.value.trim(),
    level: form.level.value,
    duration: parseInt(form.duration.value),
    question_ids: questionIds
  };

  try {
    const url = practiceId ? `${API_BASE}/api/practices/${practiceId}` : `${API_BASE}/api/practices`;
    const res = await fetch(url, {
      method: practiceId ? 'PUT' : 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(data)
    });

    const result = await res.json();
    if (result.error) {
      alert(result.error);
      return;
    }

    closeModal();
    loadPractices();
    alert(result.message);
  } catch (err) {
    alert('操作失败: ' + err.message);
  }
}

async function editPractice(practiceId) {
  const practice = cachedPractices.find(p => p.id === practiceId);
  if (practice) {
    showPracticeModal(practice);
  }
}

async function deletePractice(practiceId) {
  if (!confirm('确定要删除这个练习吗？')) return;
  
  try {
    const res = await fetch(`${API_BASE}/api/practices/${practiceId}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });

    const result = await res.json();
    if (result.error) {
      alert(result.error);
      return;
    }

    loadPractices();
    alert(result.message);
  } catch (err) {
    alert('删除失败: ' + err.message);
  }
}

async function startSavedPractice(practiceId) {
  try {
    const res = await fetch(`${API_BASE}/api/practices/${practiceId}`, { headers: getAuthHeaders() });
    const practice = await res.json();
    
    if (!practice.questions || practice.questions.length === 0) {
      alert('该练习中没有题目');
      return;
    }

    currentExamId = null;
    timeLeft = practice.duration * 60;
    initialTime = practice.duration * 60;

    document.querySelectorAll('nav button').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById('page-exam').classList.add('active');
    document.getElementById('examTitle').textContent = practice.title;

    renderExam({ 
      title: practice.title, 
      duration: practice.duration, 
      questions: practice.questions 
    });
    startTimer();
  } catch (err) {
    alert('加载练习失败: ' + err.message);
  }
}

function loadBackupPage() {
  const content = document.getElementById('backupContent');
  const isAdmin = hasPermission(2);
  const isSysAdmin = hasPermission(3);
  
  let html = `
    <div class="backup-section">
      <h3>数据备份</h3>
      <div class="backup-grid">
        ${isAdmin ? `
        <div class="backup-btn" onclick="backupQuestions()">
          <span class="icon">📚</span>
          <span class="label">备份题库</span>
        </div>
        <div class="backup-btn" onclick="backupExams()">
          <span class="icon">📝</span>
          <span class="label">备份考试</span>
        </div>
        <div class="backup-btn" onclick="backupResults()">
          <span class="icon">📊</span>
          <span class="label">备份成绩</span>
        </div>
        ` : ''}
        <div class="backup-btn" onclick="backupPractices()">
          <span class="icon">✏️</span>
          <span class="label">备份练习</span>
        </div>
        ${isSysAdmin ? `
        <div class="backup-btn" onclick="backupFull()">
          <span class="icon">💾</span>
          <span class="label">完整备份</span>
        </div>
        ` : ''}
      </div>
    </div>
    
    <div class="backup-section restore-section">
      <h3>数据恢复</h3>
      <div class="restore-grid">
        ${isAdmin ? `
        <label class="restore-btn">
          <span class="icon">📚</span>
          <span class="label">恢复题库</span>
          <input type="file" accept=".json" onchange="restoreQuestions(this)" hidden>
        </label>
        <label class="restore-btn">
          <span class="icon">📝</span>
          <span class="label">恢复考试</span>
          <input type="file" accept=".json" onchange="restoreExams(this)" hidden>
        </label>
        <label class="restore-btn">
          <span class="icon">📊</span>
          <span class="label">恢复成绩</span>
          <input type="file" accept=".json" onchange="restoreResults(this)" hidden>
        </label>
        ` : ''}
        <label class="restore-btn">
          <span class="icon">✏️</span>
          <span class="label">恢复练习</span>
          <input type="file" accept=".json" onchange="restorePractices(this)" hidden>
        </label>
        ${isSysAdmin ? `
        <label class="restore-btn">
          <span class="icon">💾</span>
          <span class="label">完整恢复</span>
          <input type="file" accept=".json" onchange="restoreFull(this)" hidden>
        </label>
        ` : ''}
      </div>
      <p style="color: #856404; margin-top: 15px; font-size: 13px;">⚠️ 恢复操作将覆盖现有数据，请谨慎操作</p>
    </div>
  `;
  
  content.innerHTML = html;
}

async function backupQuestions() {
  try {
    const res = await fetch(`${API_BASE}/api/backup/questions`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    const result = await res.json();
    alert(result.message + `\n备份文件: ${result.file}`);
  } catch (err) {
    alert('备份失败: ' + err.message);
  }
}

async function backupExams() {
  try {
    const res = await fetch(`${API_BASE}/api/backup/exams`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    const result = await res.json();
    alert(result.message + `\n备份文件: ${result.file}`);
  } catch (err) {
    alert('备份失败: ' + err.message);
  }
}

async function backupResults() {
  try {
    const res = await fetch(`${API_BASE}/api/backup/results`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    const result = await res.json();
    alert(result.message + `\n备份文件: ${result.file}`);
  } catch (err) {
    alert('备份失败: ' + err.message);
  }
}

async function backupPractices() {
  try {
    const res = await fetch(`${API_BASE}/api/backup/practices`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    const result = await res.json();
    alert(result.message + `\n备份文件: ${result.file}`);
  } catch (err) {
    alert('备份失败: ' + err.message);
  }
}

async function backupFull() {
  try {
    const res = await fetch(`${API_BASE}/api/backup/full`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    const result = await res.json();
    alert(result.message + `\n备份文件: ${result.file}`);
  } catch (err) {
    alert('备份失败: ' + err.message);
  }
}

async function restoreQuestions(input) {
  if (!input.files[0]) return;
  if (!confirm('确定要恢复题库吗？这将覆盖现有题库数据！')) return;
  
  const formData = new FormData();
  formData.append('file', input.files[0]);
  
  try {
    const res = await fetch(`${API_BASE}/api/restore/questions`, {
      method: 'POST',
      headers: { 'x-session-id': sessionId },
      body: formData
    });
    const result = await res.json();
    alert(result.message || result.error);
    if (result.message) {
      cachedQuestions = null;
      loadDashboard();
    }
  } catch (err) {
    alert('恢复失败: ' + err.message);
  }
  input.value = '';
}

async function restoreExams(input) {
  if (!input.files[0]) return;
  if (!confirm('确定要恢复考试吗？这将覆盖现有考试数据！')) return;
  
  const formData = new FormData();
  formData.append('file', input.files[0]);
  
  try {
    const res = await fetch(`${API_BASE}/api/restore/exams`, {
      method: 'POST',
      headers: { 'x-session-id': sessionId },
      body: formData
    });
    const result = await res.json();
    alert(result.message || result.error);
    if (result.message) {
      cachedExams = null;
      loadDashboard();
    }
  } catch (err) {
    alert('恢复失败: ' + err.message);
  }
  input.value = '';
}

async function restoreResults(input) {
  if (!input.files[0]) return;
  if (!confirm('确定要恢复成绩吗？这将覆盖现有成绩数据！')) return;
  
  const formData = new FormData();
  formData.append('file', input.files[0]);
  
  try {
    const res = await fetch(`${API_BASE}/api/restore/results`, {
      method: 'POST',
      headers: { 'x-session-id': sessionId },
      body: formData
    });
    const result = await res.json();
    alert(result.message || result.error);
    if (result.message) {
      cachedResults = null;
      loadDashboard();
    }
  } catch (err) {
    alert('恢复失败: ' + err.message);
  }
  input.value = '';
}

async function restorePractices(input) {
  if (!input.files[0]) return;
  if (!confirm('确定要恢复练习吗？这将覆盖现有练习数据！')) return;
  
  const formData = new FormData();
  formData.append('file', input.files[0]);
  
  try {
    const res = await fetch(`${API_BASE}/api/restore/practices`, {
      method: 'POST',
      headers: { 'x-session-id': sessionId },
      body: formData
    });
    const result = await res.json();
    alert(result.message || result.error);
    if (result.message) {
      cachedPractices = null;
      loadDashboard();
    }
  } catch (err) {
    alert('恢复失败: ' + err.message);
  }
  input.value = '';
}

async function restoreFull(input) {
  if (!input.files[0]) return;
  if (!confirm('⚠️ 危险操作！\n\n确定要完整恢复吗？这将覆盖所有数据（题库、考试、成绩、用户、练习）！\n此操作不可撤销！')) return;
  
  const formData = new FormData();
  formData.append('file', input.files[0]);
  
  try {
    const res = await fetch(`${API_BASE}/api/restore/full`, {
      method: 'POST',
      headers: { 'x-session-id': sessionId },
      body: formData
    });
    const result = await res.json();
    alert(result.message || result.error);
    if (result.message) {
      cachedQuestions = null;
      cachedExams = null;
      cachedResults = null;
      cachedPractices = null;
      loadDashboard();
    }
  } catch (err) {
    alert('恢复失败: ' + err.message);
  }
  input.value = '';
}

let currentBrowseLevelFilter = '';
let cachedBrowseQuestions = null;

async function loadBrowseQuestions() {
  const list = document.getElementById('browseList');
  list.innerHTML = '<div class="loading" style="text-align:center;padding:40px;"><div style="font-size:20px;">加载中...</div></div>';
  
  try {
    if (!cachedBrowseQuestions) {
      const res = await fetch(API_BASE + '/api/questions', {
        headers: getAuthHeaders()
      });
      cachedBrowseQuestions = await res.json();
    }
    
    const questions = cachedBrowseQuestions;
    renderBrowseQuestionList(questions);
  } catch (err) {
    console.error('加载题库失败:', err);
    list.innerHTML = '<p class="export-hint">加载失败，请刷新重试</p>';
  }
}

function renderBrowseQuestionList(questions) {
  const list = document.getElementById('browseList');
  const typeMap = { single: '单选题', multiple: '多选题', truefalse: '判断题', fill: '填空题' };
  const levelColors = { A: '#e74c3c', B: '#f39c12', C: '#3498db' };
  const levelMap = { A: 'A级', B: 'B级', C: 'C级' };

  let filteredQuestions = questions;
  if (currentBrowseLevelFilter) {
    filteredQuestions = questions.filter(q => q.level === currentBrowseLevelFilter);
  }

  const levelStats = { A: 0, B: 0, C: 0 };
  questions.forEach(q => {
    if (levelStats[q.level] !== undefined) levelStats[q.level]++;
  });

  document.getElementById('browse-count-all').textContent = questions.length;
  document.getElementById('browse-count-A').textContent = levelStats.A;
  document.getElementById('browse-count-B').textContent = levelStats.B;
  document.getElementById('browse-count-C').textContent = levelStats.C;

  document.querySelectorAll('#browseLevelTabs .level-tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.level === currentBrowseLevelFilter);
  });

  if (filteredQuestions.length === 0) {
    list.innerHTML = '<p class="export-hint">暂无题目</p>';
    document.getElementById('browsePaginationBar').style.display = 'none';
    return;
  }

  const pageSize = 30;
  const totalPages = Math.ceil(filteredQuestions.length / pageSize);
  window.browseTotalPages = totalPages;
  if (window.browseCurrentPage > totalPages) window.browseCurrentPage = 1;

  function updatePagination() {
    const paginationBar = document.getElementById('browsePaginationBar');
    const pageInfo = document.getElementById('browsePageInfo');
    const totalCount = document.getElementById('browseTotalCount');
    const prevBtn = document.getElementById('browsePrevPage');
    const nextBtn = document.getElementById('browseNextPage');
    const pageInput = document.getElementById('browsePageInput');
    
    if (totalPages > 1) {
      paginationBar.style.display = 'flex';
      pageInfo.textContent = `第 ${window.browseCurrentPage} / ${totalPages} 页`;
      totalCount.textContent = `共 ${filteredQuestions.length} 道题`;
      prevBtn.disabled = window.browseCurrentPage === 1;
      nextBtn.disabled = window.browseCurrentPage === totalPages;
      if (pageInput) pageInput.max = totalPages;
    } else {
      paginationBar.style.display = 'none';
    }
  }

  function renderPage(page) {
    const start = (page - 1) * pageSize;
    const end = start + pageSize;
    const pageQuestions = filteredQuestions.slice(start, end);

    list.innerHTML = pageQuestions.map(q => `
      <div class="browse-item" id="browse-${q.id}" style="background:#fff;border-radius:8px;padding:20px;margin-bottom:15px;box-shadow:0 2px 8px rgba(0,0,0,0.1);">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;">
          <div style="flex:1;">
            <div class="question-meta" style="margin-bottom:10px;">
              <span style="background:${levelColors[q.level]||'#3498db'};color:white;padding:3px 10px;border-radius:4px;font-size:12px;font-weight:bold;">${levelMap[q.level]||'C级'}</span>
              <span style="color:#7f8c8d;font-size:13px;">题号: ${q.question_no||'-'}</span>
              <span style="color:#7f8c8d;font-size:13px;">题型: ${typeMap[q.type]||q.type}</span>
              <span style="color:#7f8c8d;font-size:13px;">分值: ${q.score}分</span>
            </div>
            <h3 style="color:#2c3e50;font-size:16px;line-height:1.6;margin:0;">${escapeHtml(q.question)}</h3>
            ${q.options ? `<div style="margin-top:12px;color:#555;font-size:14px;">${formatBrowseOptions(q.options)}</div>` : ''}
            <div style="margin-top:15px;padding:10px;background:#f8f9fa;border-radius:6px;display:flex;align-items:center;gap:10px;">
              <span style="color:#27ae60;font-weight:bold;">答案:</span>
              <span style="color:#2c3e50;font-size:15px;">${escapeHtml(q.answer)}</span>
            </div>
          </div>
          <button class="favorite-btn ${q.is_favorite ? 'favorited' : ''}" onclick="toggleBrowseFavorite(${q.id}, this)" style="margin-left:15px;flex-shrink:0;">
            ${q.is_favorite ? '★ 已收藏' : '☆ 收藏'}
          </button>
        </div>
      </div>
    `).join('');

    updatePagination();
  }

  window.goToBrowsePage = function(page) {
    if (page < 1 || page > totalPages) return;
    window.browseCurrentPage = page;
    renderPage(window.browseCurrentPage);
    document.querySelector('.browse-content').scrollTop = 0;
  };

  window.goToBrowsePageInput = function() {
    const input = document.getElementById('browsePageInput');
    const page = parseInt(input.value);
    if (page && page >= 1 && page <= totalPages) {
      goToBrowsePage(page);
      input.value = window.browseCurrentPage;
    } else {
      input.value = window.browseCurrentPage;
    }
  };

  renderPage(window.browseCurrentPage);
}

function formatBrowseOptions(options) {
  try {
    const opts = typeof options === 'string' ? JSON.parse(options) : options;
    if (typeof opts === 'object' && !Array.isArray(opts)) {
      return Object.entries(opts).map(([key, val]) => 
        `<div style="padding:6px 0;">${key}. ${escapeHtml(val)}</div>`
      ).join('');
    }
    if (Array.isArray(opts)) {
      return opts.map((val, i) => 
        `<div style="padding:6px 0;">${String.fromCharCode(65 + i)}. ${escapeHtml(val)}</div>`
      ).join('');
    }
    return '';
  } catch {
    return '';
  }
}

function filterBrowseByLevel(level) {
  if (currentBrowseLevelFilter === level) {
    currentBrowseLevelFilter = '';
  } else {
    currentBrowseLevelFilter = level;
  }
  
  window.browseCurrentPage = 1;
  
  if (cachedBrowseQuestions) {
    renderBrowseQuestionList(cachedBrowseQuestions);
  }
}

async function toggleBrowseFavorite(id, btn) {
  try {
    const res = await fetch(API_BASE + `/api/questions/${id}/favorite`, {
      method: 'POST',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    
    if (data.error) {
      alert(data.error);
      return;
    }
    
    if (btn) {
      if (data.is_favorite === 1) {
        btn.classList.add('favorited');
        btn.textContent = '★ 已收藏';
      } else {
        btn.classList.remove('favorited');
        btn.textContent = '☆ 收藏';
      }
    }
    
    if (cachedBrowseQuestions) {
      const q = cachedBrowseQuestions.find(q => q.id === id);
      if (q) q.is_favorite = data.is_favorite;
    }
    
    cachedFavorites = null;
  } catch (err) {
    alert('操作失败: ' + err.message);
  }
}
