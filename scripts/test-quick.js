const http = require('http');
const BASE_URL = 'http://localhost:3000/exam';

function request(method, path, data = null, session = null) {
  return new Promise((resolve, reject) => {
    const options = { method, headers: {} };
    if (session) options.headers['x-session-id'] = session;
    if (data) options.headers['Content-Type'] = 'application/json';
    
    const req = http.request(BASE_URL + path, options, res => {
      let body = '';
      res.on('data', c => body += c);
      res.on('end', () => resolve(JSON.parse(body)));
    });
    req.on('error', reject);
    if (data) req.write(JSON.stringify(data));
    req.end();
  });
}

async function quickTest() {
  console.log('快速测试...\n');
  
  const tests = [
    { name: '服务器', test: async () => {
      const s = await request('GET', '/api/stats');
      return s.questionCount >= 0;
    }},
    { name: '登录', test: async () => {
      const r = await request('POST', '/api/login', {username:'admin',password:'admin'});
      return r.sessionId && r.user.role === 'sys_admin';
    }},
    { name: '题库', test: async () => {
      const a = await request('GET', '/api/questions?level=A');
      const b = await request('GET', '/api/questions?level=B');
      const c = await request('GET', '/api/questions?level=C');
      return a.length > 0 && b.length > 0 && c.length > 0;
    }},
    { name: '级别正确', test: async () => {
      const a = await request('GET', '/api/questions?level=A');
      return a.every(q => q.level === 'A');
    }}
  ];
  
  let passed = 0;
  for (const t of tests) {
    try {
      const ok = await t.test();
      console.log(`${ok ? '✓' : '✗'} ${t.name}`);
      if (ok) passed++;
    } catch (e) {
      console.log(`✗ ${t.name} (${e.message})`);
    }
  }
  
  console.log(`\n${passed}/${tests.length} 通过`);
  process.exit(passed === tests.length ? 0 : 1);
}

quickTest();