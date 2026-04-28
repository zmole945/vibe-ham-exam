const API_BASE = '/exam';

function handleLogin(e) {
  e.preventDefault();
  
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;
  const errorDiv = document.getElementById('loginError');
  
  if (!username || !password) {
    showError('用户名和密码不能为空');
    return;
  }
  
  const loginBtn = document.querySelector('.login-btn');
  loginBtn.disabled = true;
  loginBtn.textContent = '登录中...';
  
  fetch(API_BASE + '/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password })
  })
  .then(res => res.json())
  .then(data => {
    if (data.error) {
      showError(data.error);
      loginBtn.disabled = false;
      loginBtn.textContent = '登录';
      return;
    }
    
    sessionStorage.setItem('sessionId', data.sessionId);
    sessionStorage.setItem('user', JSON.stringify(data.user));
    
    window.location.href = '/exam/html/index.html';
  })
  .catch(err => {
    showError('登录失败: ' + err.message);
    loginBtn.disabled = false;
    loginBtn.textContent = '登录';
  });
}

function showError(message) {
  const errorDiv = document.getElementById('loginError');
  errorDiv.textContent = message;
  errorDiv.style.display = 'block';
}

function checkSession() {
  const sessionId = sessionStorage.getItem('sessionId');
  if (sessionId) {
    fetch(API_BASE + '/api/me', {
      headers: { 'x-session-id': sessionId }
    })
    .then(res => res.json())
    .then(data => {
      if (!data.error) {
        window.location.href = '/exam/html/index.html';
      }
    })
    .catch(() => {});
  }
}

document.addEventListener('DOMContentLoaded', checkSession);