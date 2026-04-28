const http = require('http');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://localhost:3000/exam';

let testResults = [];
let adminSession = '';
let managerSession = '';
let studentSession = '';

function request(method, path, data = null, session = null, formData = null) {
  return new Promise((resolve, reject) => {
    const url = BASE_URL + path;
    const options = {
      method: method,
      headers: {}
    };
    
    if (session) {
      options.headers['x-session-id'] = session;
    }
    
    if (formData) {
      const FormData = require('form-data');
      const form = new FormData();
      for (const key in formData) {
        if (formData[key] && formData[key].path) {
          form.append(key, fs.createReadStream(formData[key].path));
        } else {
          form.append(key, formData[key]);
        }
      }
      options.headers = { ...options.headers, ...form.getHeaders() };
      
      const req = http.request(url, options, (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            resolve({ raw: body, status: res.statusCode });
          }
        });
      });
      req.on('error', reject);
      form.pipe(req);
    } else {
      if (data) {
        options.headers['Content-Type'] = 'application/json';
      }
      
      const req = http.request(url, options, (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            resolve({ raw: body, status: res.statusCode });
          }
        });
      });
      req.on('error', reject);
      if (data) {
        req.write(JSON.stringify(data));
      }
      req.end();
    }
  });
}

function logTest(category, name, passed, details = '') {
  const status = passed ? '✓ PASS' : '✗ FAIL';
  const result = { category, name, passed, details, time: new Date().toISOString() };
  testResults.push(result);
  console.log(`  ${status} | ${name}${details ? ` (${details})` : ''}`);
}

async function testServerStatus() {
  console.log('\n【1】服务器状态测试');
  
  try {
    const stats = await request('GET', '/api/stats');
    logTest('服务器', '服务器响应', true);
    logTest('服务器', '题库数量', stats.questionCount >= 0, `${stats.questionCount}道`);
    logTest('服务器', '考试数量', stats.examCount >= 0, `${stats.examCount}场`);
  } catch (e) {
    logTest('服务器', '服务器响应', false, e.message);
    return false;
  }
  return true;
}

async function testLogin() {
  console.log('\n【2】登录功能测试');
  
  const adminLogin = await request('POST', '/api/login', { username: 'admin', password: 'admin' });
  if (adminLogin.sessionId) {
    adminSession = adminLogin.sessionId;
    logTest('登录', '系统管理员登录', true, adminLogin.user.name);
    logTest('登录', '管理员角色验证', adminLogin.user.role === 'sys_admin', adminLogin.user.role);
  } else {
    logTest('登录', '系统管理员登录', false, adminLogin.error || '无sessionId');
    return false;
  }
  
  const wrongLogin = await request('POST', '/api/login', { username: 'admin', password: 'wrong' });
  logTest('登录', '错误密码拒绝', wrongLogin.error ? true : false, wrongLogin.error || '错误');
  
  const noUserLogin = await request('POST', '/api/login', { username: 'nobody', password: '123' });
  logTest('登录', '不存在用户拒绝', noUserLogin.error ? true : false, noUserLogin.error || '错误');
  
  return true;
}

async function testUserManagement() {
  console.log('\n【3】用户管理测试');
  
  const users = await request('GET', '/api/users', null, adminSession);
  if (!users.error) {
    logTest('用户管理', '获取用户列表', true, `${users.length}个用户`);
    
    const hasAdmin = users.some(u => u.username === 'admin' && u.role === 'sys_admin');
    logTest('用户管理', '默认管理员存在', hasAdmin);
  } else {
    logTest('用户管理', '获取用户列表', false, users.error);
  }
  
  const createManager = await request('POST', '/api/users', 
    { username: 'test_manager', password: '123456', role: 'admin', name: '测试管理员' }, 
    adminSession);
  logTest('用户管理', '创建管理员', !createManager.error, createManager.message || createManager.error);
  
  const createStudent = await request('POST', '/api/users',
    { username: 'test_student', password: '123456', role: 'student', name: '测试考生' },
    adminSession);
  logTest('用户管理', '创建考生', !createStudent.error, createStudent.message || createStudent.error);
  
  const dupUser = await request('POST', '/api/users',
    { username: 'test_manager', password: '123456', role: 'admin', name: '重复' },
    adminSession);
  logTest('用户管理', '重复用户名拒绝', dupUser.error ? true : false, dupUser.error || '应拒绝');
  
  const managerLogin = await request('POST', '/api/login', { username: 'test_manager', password: '123456' });
  if (managerLogin.sessionId) {
    managerSession = managerLogin.sessionId;
  }
  
  const studentLogin = await request('POST', '/api/login', { username: 'test_student', password: '123456' });
  if (studentLogin.sessionId) {
    studentSession = studentLogin.sessionId;
  }
}

async function testPermissionControl() {
  console.log('\n【4】权限控制测试');
  
  const mgrUsers = await request('GET', '/api/users', null, managerSession);
  logTest('权限', '管理员无用户管理权限', mgrUsers.error ? true : false, mgrUsers.error || '应拒绝');
  
  const stuUsers = await request('GET', '/api/users', null, studentSession);
  logTest('权限', '考生无用户管理权限', stuUsers.error ? true : false, stuUsers.error || '应拒绝');
  
  const mgrBackup = await request('POST', '/api/backup/questions', null, managerSession);
  logTest('权限', '管理员可备份题库', mgrBackup.message ? true : false, mgrBackup.message || mgrBackup.error);
  
  const stuBackup = await request('POST', '/api/backup/questions', null, studentSession);
  logTest('权限', '考生无备份权限', stuBackup.error ? true : false, stuBackup.error || '应拒绝');
  
  const stuQuestions = await request('GET', '/api/questions', null, studentSession);
  logTest('权限', '考生可访问题目列表', !stuQuestions.error, `${stuQuestions.length || 0}道`);
  
  const mgrQuestions = await request('GET', '/api/questions', null, managerSession);
  logTest('权限', '管理员可访问题目列表', !mgrQuestions.error, `${mgrQuestions.length || 0}道`);
}

async function testQuestionManagement() {
  console.log('\n【5】题库管理测试');
  
  const questionsA = await request('GET', '/api/questions?level=A');
  const questionsB = await request('GET', '/api/questions?level=B');
  const questionsC = await request('GET', '/api/questions?level=C');
  
  logTest('题库', 'A级题目数量', questionsA.length > 0, `${questionsA.length}道`);
  logTest('题库', 'B级题目数量', questionsB.length > 0, `${questionsB.length}道`);
  logTest('题库', 'C级题目数量', questionsC.length > 0, `${questionsC.length}道`);
  
  const aLevelsCorrect = questionsA.every(q => q.level === 'A');
  logTest('题库', 'A级题目级别正确', aLevelsCorrect, aLevelsCorrect ? '全部A' : '有非A级');
  
  const bLevelsCorrect = questionsB.every(q => q.level === 'B');
  logTest('题库', 'B级题目级别正确', bLevelsCorrect, bLevelsCorrect ? '全部B' : '有非B级');
  
  const cLevelsCorrect = questionsC.every(q => q.level === 'C');
  logTest('题库', 'C级题目级别正确', cLevelsCorrect, cLevelsCorrect ? '全部C' : '有非C级');
  
  if (questionsA.length > 0) {
    const q = questionsA[0];
    logTest('题库', '题目有题号', q.question_no ? true : false, q.question_no || '无');
    logTest('题库', '题目有答案', q.answer ? true : false, q.answer);
    logTest('题库', '题目有分值', q.score ? true : false, `${q.score}分`);
  }
}

async function testFavoriteFunction() {
  console.log('\n【6】收藏功能测试');
  
  if (!studentSession) {
    logTest('收藏', '考生未登录', false, '跳过测试');
    return;
  }
  
  const questionsWithFav = await request('GET', '/api/questions', null, studentSession);
  const firstQ = questionsWithFav[0];
  
  if (firstQ) {
    logTest('收藏', '题目含收藏状态', firstQ.hasOwnProperty('is_favorite'), `is_favorite=${firstQ.is_favorite}`);
    
    const favResult = await request('POST', `/api/questions/${firstQ.id}/favorite`, null, studentSession);
    logTest('收藏', '收藏题目', favResult.is_favorite === 1, favResult.message);
    
    const favs = await request('GET', '/api/favorites', null, studentSession);
    logTest('收藏', '获取收藏列表', !favs.error, `${favs.length || 0}道`);
    
    const inFavList = favs.some(f => f.id === firstQ.id);
    logTest('收藏', '收藏题目在列表中', inFavList);
    
    const unfavResult = await request('POST', `/api/questions/${firstQ.id}/favorite`, null, studentSession);
    logTest('收藏', '取消收藏', unfavResult.is_favorite === 0, unfavResult.message);
    
    const favs2 = await request('GET', '/api/favorites', null, studentSession);
    const notInFavList = !favs2.some(f => f.id === firstQ.id);
    logTest('收藏', '取消后不在列表中', notInFavList);
  }
}

async function testPracticeFunction() {
  console.log('\n【7】练习管理测试');
  
  if (!studentSession) {
    logTest('练习', '考生未登录', false, '跳过测试');
    return;
  }
  
  const practiceCreate = await request('POST', '/api/practices',
    { title: '自动化测试练习', level: 'C', duration: 30 },
    studentSession);
  logTest('练习', '创建练习', !practiceCreate.error, practiceCreate.message || practiceCreate.error);
  
  const practices = await request('GET', '/api/practices', null, studentSession);
  logTest('练习', '获取练习列表', !practices.error, `${practices.length || 0}个`);
  
  if (practices.length > 0) {
    const pId = practices[practices.length - 1].id;
    
    const practiceDetail = await request('GET', `/api/practices/${pId}`, null, studentSession);
    logTest('练习', '获取练习详情', !practiceDetail.error, practiceDetail.title || practiceDetail.error);
    
    const practiceDelete = await request('DELETE', `/api/practices/${pId}`, null, studentSession);
    logTest('练习', '删除练习', !practiceDelete.error, practiceDelete.message || practiceDelete.error);
  }
}

async function testBackupRestore() {
  console.log('\n【8】备份恢复测试');
  
  const backupQ = await request('POST', '/api/backup/questions', null, adminSession);
  logTest('备份', '题库备份', backupQ.message ? true : false, backupQ.message || backupQ.error);
  
  const backupE = await request('POST', '/api/backup/exams', null, adminSession);
  logTest('备份', '考试备份', backupE.message ? true : false, backupE.message || backupE.error);
  
  const backupR = await request('POST', '/api/backup/results', null, adminSession);
  logTest('备份', '成绩备份', backupR.message ? true : false, backupR.message || backupR.error);
  
  const backupP = await request('POST', '/api/backup/practices', null, adminSession);
  logTest('备份', '练习备份', backupP.message ? true : false, backupP.message || backupP.error);
  
  const backupFull = await request('POST', '/api/backup/full', null, adminSession);
  logTest('备份', '完整备份', backupFull.message ? true : false, backupFull.message || backupFull.error);
  
  const backups = await request('GET', '/api/backups', null, adminSession);
  logTest('备份', '获取备份列表', Array.isArray(backups), `${backups.length || 0}个备份文件`);
}

async function testLogout() {
  console.log('\n【9】注销功能测试');
  
  const logoutResult = await request('POST', '/api/logout', null, studentSession);
  logTest('注销', '注销请求', logoutResult.message ? true : false, logoutResult.message);
  
  const afterLogout = await request('GET', '/api/me', null, studentSession);
  logTest('注销', '注销后无权限', afterLogout.error ? true : false, afterLogout.error || '仍有权限');
}

async function testFrontendPages() {
  console.log('\n【10】前端页面测试');
  
  const loginPage = await request('GET', '/html/login.html');
  const hasLoginTitle = loginPage.raw && loginPage.raw.includes('在线考试系统');
  logTest('前端', '登录页面', hasLoginTitle);
  
  const indexPage = await request('GET', '/html/index.html');
  const hasIndexTitle = indexPage.raw && indexPage.raw.includes('在线考试系统');
  logTest('前端', '主页面', hasIndexTitle);
  
  const cssFile = await request('GET', '/css/style.css');
  const hasCss = cssFile.raw && cssFile.raw.includes('.container');
  logTest('前端', 'CSS样式', hasCss);
  
  const jsFile = await request('GET', '/js/app.js');
  const hasJs = jsFile.raw && jsFile.raw.includes('API_BASE');
  logTest('前端', '主JS文件', hasJs);
}

async function cleanup() {
  console.log('\n【清理】删除测试用户');
  
  const users = await request('GET', '/api/users', null, adminSession);
  for (const u of users) {
    if (u.username.startsWith('test_')) {
      await request('DELETE', `/api/users/${u.id}`, null, adminSession);
      console.log(`  删除用户: ${u.username}`);
    }
  }
}

function generateReport() {
  const passed = testResults.filter(r => r.passed).length;
  const failed = testResults.filter(r => !r.passed).length;
  const total = testResults.length;
  
  console.log('\n' + '='.repeat(60));
  console.log('           自动化测试报告');
  console.log('='.repeat(60));
  console.log(`\n总计: ${total} 个测试`);
  console.log(`通过: ${passed} 个 ✓`);
  console.log(`失败: ${failed} 个 ✗`);
  console.log(`成功率: ${Math.round(passed/total*100)}%`);
  
  if (failed > 0) {
    console.log('\n失败测试详情:');
    testResults.filter(r => !r.passed).forEach(r => {
      console.log(`  ✗ [${r.category}] ${r.name} - ${r.details}`);
    });
  }
  
  console.log('\n' + '='.repeat(60));
  
  const reportPath = path.join(__dirname, '../data/test-report.json');
  fs.writeFileSync(reportPath, JSON.stringify({
    time: new Date().toISOString(),
    total, passed, failed,
    results: testResults
  }, null, 2));
  console.log(`报告已保存: ${reportPath}`);
  
  return failed === 0;
}

async function main() {
  console.log('\n' + '='.repeat(60));
  console.log('        考试系统自动化测试');
  console.log('='.repeat(60));
  console.log(`时间: ${new Date().toLocaleString('zh-CN')}`);
  console.log(`服务器: ${BASE_URL}`);
  
  const serverOk = await testServerStatus();
  if (!serverOk) {
    console.log('\n服务器无法访问，测试终止');
    process.exit(1);
  }
  
  await testLogin();
  await testUserManagement();
  await testPermissionControl();
  await testQuestionManagement();
  await testFavoriteFunction();
  await testPracticeFunction();
  await testBackupRestore();
  await testLogout();
  await testFrontendPages();
  await cleanup();
  
  const allPassed = generateReport();
  
  process.exit(allPassed ? 0 : 1);
}

main().catch(err => {
  console.error('测试执行错误:', err);
  process.exit(1);
});