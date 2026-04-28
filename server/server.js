const express = require('express');
const xlsx = require('xlsx');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');
const crypto = require('crypto');

const app = express();
const PORT = 3000;
const BASE_PATH = '/exam';

const DATA_DIR = path.join(__dirname, '../data');
const DB_FILE = path.join(DATA_DIR, 'exam.db');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });

let db = null;
let SQL = null;

// Session管理 (内存存储)
const sessions = {};
const SESSION_EXPIRE_TIME = 24 * 60 * 60 * 1000; // 24小时

// 权限角色定义
const ROLES = {
  sys_admin: { name: '系统管理员', level: 3 },
  admin: { name: '管理员', level: 2 },
  student: { name: '考生', level: 1 }
};

// 简单密码加密
function hashPassword(password) {
  return crypto.createHash('sha256').update(password).digest('hex');
}

// Session管理函数
function createSession(userId, username, role) {
  const sessionId = crypto.randomBytes(32).toString('hex');
  sessions[sessionId] = {
    userId,
    username,
    role,
    createdAt: Date.now()
  };
  return sessionId;
}

function getSession(sessionId) {
  const session = sessions[sessionId];
  if (!session) return null;
  if (Date.now() - session.createdAt > SESSION_EXPIRE_TIME) {
    delete sessions[sessionId];
    return null;
  }
  return session;
}

function deleteSession(sessionId) {
  delete sessions[sessionId];
}

// 权限检查中间件
function requireAuth(req, res, next) {
  const sessionId = req.headers['x-session-id'] || req.query.sessionId;
  const session = getSession(sessionId);
  if (!session) {
    return res.status(401).json({ error: '未登录或session已过期' });
  }
  req.session = session;
  next();
}

function requireRole(minLevel) {
  return (req, res, next) => {
    const session = req.session;
    if (!session) {
      return res.status(401).json({ error: '未登录' });
    }
    const roleLevel = ROLES[session.role]?.level || 0;
    if (roleLevel < minLevel) {
      return res.status(403).json({ error: '权限不足' });
    }
    next();
  };
}

async function initDatabase() {
  SQL = await initSqlJs();

  if (fs.existsSync(DB_FILE)) {
    const buffer = fs.readFileSync(DB_FILE);
    db = new SQL.Database(buffer);
  } else {
    db = new SQL.Database();
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question_no TEXT,
      type TEXT NOT NULL,
      question TEXT NOT NULL,
      options TEXT,
      answer TEXT NOT NULL,
      score INTEGER DEFAULT 5,
      level TEXT DEFAULT 'C',
      sort_order INTEGER DEFAULT 0,
      is_favorite INTEGER DEFAULT 0
    )
  `);
  
  try {
    db.run("ALTER TABLE questions ADD COLUMN question_no TEXT");
  } catch (e) {}
  try {
    db.run("ALTER TABLE questions ADD COLUMN sort_order INTEGER DEFAULT 0");
  } catch (e) {}
  try {
    db.run("ALTER TABLE questions ADD COLUMN level TEXT DEFAULT 'C'");
  } catch (e) {}
  try {
    db.run("ALTER TABLE questions ADD COLUMN is_favorite INTEGER DEFAULT 0");
  } catch (e) {}

  db.run(`
    CREATE TABLE IF NOT EXISTS exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      duration INTEGER DEFAULT 60,
      total_score INTEGER DEFAULT 100,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS exam_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER,
      question_id INTEGER
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER,
      student_name TEXT NOT NULL,
      student_id TEXT,
      user_id INTEGER,
      score INTEGER,
      total_score INTEGER,
      duration INTEGER,
      answers TEXT,
      submitted_at TEXT DEFAULT (datetime('now'))
    )
  `);

  try { db.run("ALTER TABLE results ADD COLUMN duration INTEGER"); } catch (e) {}
  try { db.run("ALTER TABLE results ADD COLUMN user_id INTEGER"); } catch (e) {}

  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student',
      name TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS practices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      level TEXT DEFAULT 'C',
      question_ids TEXT,
      duration INTEGER DEFAULT 60,
      created_at TEXT DEFAULT (datetime('now'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS practice_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      practice_id INTEGER,
      user_id INTEGER,
      score INTEGER,
      total_score INTEGER,
      duration INTEGER,
      answers TEXT,
      submitted_at TEXT DEFAULT (datetime('now'))
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS user_favorites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      question_id INTEGER NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(user_id, question_id)
    )
  `);

  const adminExists = db.exec("SELECT id FROM users WHERE username = 'admin'");
  if (adminExists.length === 0 || adminExists[0].values.length === 0) {
    db.run("INSERT INTO users (username, password, role, name) VALUES (?, ?, ?, ?)",
      ['admin', hashPassword('admin'), 'sys_admin', '系统管理员']);
    console.log('默认管理员账号已创建: admin/admin');
  }

  saveDb();
}

function saveDb() {
  if (db) {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(DB_FILE, buffer);
  }
}

function generateId(table) {
  const result = db.exec(`SELECT MAX(id) as max_id FROM ${table}`);
  const maxId = result.length > 0 && result[0].values[0][0] ? result[0].values[0][0] : 0;
  return maxId + 1;
}

app.use(express.json());
app.use(BASE_PATH, express.static(path.join(__dirname, '../public')));

if (!fs.existsSync('uploads')) fs.mkdirSync('uploads');
const upload = multer({ dest: 'uploads/' });

app.post(BASE_PATH + '/api/login', (req, res) => {
  const { username, password } = req.body;
  
  if (!username || !password) {
    return res.status(400).json({ error: '用户名和密码不能为空' });
  }
  
  const result = db.exec("SELECT * FROM users WHERE username = ?", [username]);
  const users = resultToObjects(result);
  
  if (users.length === 0) {
    return res.status(401).json({ error: '用户名不存在' });
  }
  
  const user = users[0];
  if (user.password !== hashPassword(password)) {
    return res.status(401).json({ error: '密码错误' });
  }
  
  const sessionId = createSession(user.id, user.username, user.role);
  
  res.json({
    sessionId,
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      name: user.name || user.username
    }
  });
});

app.post(BASE_PATH + '/api/logout', (req, res) => {
  const sessionId = req.headers['x-session-id'] || req.query.sessionId;
  if (sessionId) {
    deleteSession(sessionId);
  }
  res.json({ message: '已退出登录' });
});

app.get(BASE_PATH + '/api/me', requireAuth, (req, res) => {
  const result = db.exec("SELECT id, username, role, name, created_at FROM users WHERE id = ?", [req.session.userId]);
  const users = resultToObjects(result);
  if (users.length === 0) {
    return res.status(404).json({ error: '用户不存在' });
  }
  res.json(users[0]);
});

app.get(BASE_PATH + '/api/users', requireAuth, requireRole(3), (req, res) => {
  const result = db.exec("SELECT id, username, role, name, created_at FROM users ORDER BY id");
  res.json(resultToObjects(result));
});

app.post(BASE_PATH + '/api/users', requireAuth, requireRole(3), (req, res) => {
  const { username, password, role, name } = req.body;
  
  if (!username || !password || !role) {
    return res.status(400).json({ error: '用户名、密码和角色不能为空' });
  }
  
  if (!ROLES[role]) {
    return res.status(400).json({ error: '无效的角色类型' });
  }
  
  const existing = db.exec("SELECT id FROM users WHERE username = ?", [username]);
  if (existing.length > 0 && existing[0].values.length > 0) {
    return res.status(400).json({ error: '用户名已存在' });
  }
  
  const id = generateId('users');
  db.run("INSERT INTO users (id, username, password, role, name) VALUES (?, ?, ?, ?, ?)",
    [id, username, hashPassword(password), role, name || username]);
  saveDb();
  
  res.json({ id, message: '用户创建成功' });
});

app.put(BASE_PATH + '/api/users/:id', requireAuth, requireRole(3), (req, res) => {
  const userId = parseInt(req.params.id);
  const { username, password, role, name } = req.body;
  
  const existing = db.exec("SELECT * FROM users WHERE id = ?", [userId]);
  if (existing.length === 0 || existing[0].values.length === 0) {
    return res.status(404).json({ error: '用户不存在' });
  }
  
  if (role && !ROLES[role]) {
    return res.status(400).json({ error: '无效的角色类型' });
  }
  
  if (username) {
    const dupCheck = db.exec("SELECT id FROM users WHERE username = ? AND id != ?", [username, userId]);
    if (dupCheck.length > 0 && dupCheck[0].values.length > 0) {
      return res.status(400).json({ error: '用户名已存在' });
    }
  }
  
  const user = resultToObjects(existing)[0];
  const newUsername = username || user.username;
  const newPassword = password ? hashPassword(password) : user.password;
  const newRole = role || user.role;
  const newName = name || user.name;
  
  db.run("UPDATE users SET username = ?, password = ?, role = ?, name = ? WHERE id = ?",
    [newUsername, newPassword, newRole, newName, userId]);
  saveDb();
  
  res.json({ message: '用户更新成功' });
});

app.delete(BASE_PATH + '/api/users/:id', requireAuth, requireRole(3), (req, res) => {
  const userId = parseInt(req.params.id);
  
  if (userId === req.session.userId) {
    return res.status(400).json({ error: '不能删除当前登录的用户' });
  }
  
  db.run("DELETE FROM users WHERE id = ?", [userId]);
  saveDb();
  res.json({ message: '用户删除成功' });
});

app.get(BASE_PATH + '/api/practices', requireAuth, (req, res) => {
  const userId = req.session.userId;
  const role = req.session.role;
  
  let query = "SELECT * FROM practices";
  if (role === 'student') {
    query += " WHERE user_id = ?";
  }
  query += " ORDER BY created_at DESC";
  
  const result = role === 'student' ? db.exec(query, [userId]) : db.exec(query);
  const practices = resultToObjects(result);
  
  practices.forEach(p => {
    if (p.question_ids) {
      p.question_ids = JSON.parse(p.question_ids);
    }
  });
  
  res.json(practices);
});

app.post(BASE_PATH + '/api/practices', requireAuth, (req, res) => {
  const { title, level, question_ids, duration } = req.body;
  const userId = req.session.userId;
  
  if (!title) {
    return res.status(400).json({ error: '练习标题不能为空' });
  }
  
  const id = generateId('practices');
  const qIdsStr = question_ids ? JSON.stringify(question_ids) : null;
  
  db.run("INSERT INTO practices (id, user_id, title, level, question_ids, duration) VALUES (?, ?, ?, ?, ?, ?)",
    [id, userId, title, level || 'C', qIdsStr, duration || 60]);
  saveDb();
  
  res.json({ id, message: '练习创建成功' });
});

app.put(BASE_PATH + '/api/practices/:id', requireAuth, (req, res) => {
  const practiceId = parseInt(req.params.id);
  const { title, level, question_ids, duration } = req.body;
  const userId = req.session.userId;
  const role = req.session.role;
  
  const existing = db.exec("SELECT * FROM practices WHERE id = ?", [practiceId]);
  if (existing.length === 0 || existing[0].values.length === 0) {
    return res.status(404).json({ error: '练习不存在' });
  }
  
  const practice = resultToObjects(existing)[0];
  if (role === 'student' && practice.user_id !== userId) {
    return res.status(403).json({ error: '无权修改此练习' });
  }
  
  const qIdsStr = question_ids ? JSON.stringify(question_ids) : practice.question_ids;
  
  db.run("UPDATE practices SET title = ?, level = ?, question_ids = ?, duration = ? WHERE id = ?",
    [title || practice.title, level || practice.level, qIdsStr, duration || practice.duration, practiceId]);
  saveDb();
  
  res.json({ message: '练习更新成功' });
});

app.delete(BASE_PATH + '/api/practices/:id', requireAuth, (req, res) => {
  const practiceId = parseInt(req.params.id);
  const userId = req.session.userId;
  const role = req.session.role;
  
  const existing = db.exec("SELECT * FROM practices WHERE id = ?", [practiceId]);
  if (existing.length === 0 || existing[0].values.length === 0) {
    return res.status(404).json({ error: '练习不存在' });
  }
  
  const practice = resultToObjects(existing)[0];
  if (role === 'student' && practice.user_id !== userId) {
    return res.status(403).json({ error: '无权删除此练习' });
  }
  
  db.run("DELETE FROM practices WHERE id = ?", [practiceId]);
  db.run("DELETE FROM practice_results WHERE practice_id = ?", [practiceId]);
  saveDb();
  
  res.json({ message: '练习删除成功' });
});

app.get(BASE_PATH + '/api/practices/:id', requireAuth, (req, res) => {
  const practiceId = parseInt(req.params.id);
  
  const result = db.exec("SELECT * FROM practices WHERE id = ?", [practiceId]);
  const practices = resultToObjects(result);
  
  if (practices.length === 0) {
    return res.status(404).json({ error: '练习不存在' });
  }
  
  const practice = practices[0];
  if (practice.question_ids) {
    practice.question_ids = JSON.parse(practice.question_ids);
    
    if (practice.question_ids.length > 0) {
      const placeholders = practice.question_ids.map(() => '?').join(',');
      const qResult = db.exec(`SELECT * FROM questions WHERE id IN (${placeholders})`, practice.question_ids);
      practice.questions = resultToObjects(qResult);
      practice.questions.forEach(q => {
        if (q.options) {
          try {
            q.options = JSON.parse(q.options);
          } catch (e) {
            const opts = {};
            const lines = q.options.split('\n');
            lines.forEach(line => {
              const match = line.match(/^([A-D])\.\s*(.+)$/);
              if (match) opts[match[1]] = match[2].trim();
            });
            q.options = Object.keys(opts).length > 0 ? opts : null;
          }
        }
      });
    }
  }
  
  res.json(practice);
});

app.post(BASE_PATH + '/api/backup/questions', requireAuth, requireRole(2), (req, res) => {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(BACKUP_DIR, `questions_${timestamp}.json`);
  
  const result = db.exec("SELECT * FROM questions");
  const questions = resultToObjects(result);
  
  fs.writeFileSync(backupFile, JSON.stringify(questions, null, 2));
  res.json({ message: '题库备份成功', file: backupFile, count: questions.length });
});

app.post(BASE_PATH + '/api/backup/exams', requireAuth, requireRole(2), (req, res) => {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(BACKUP_DIR, `exams_${timestamp}.json`);
  
  const examsResult = db.exec("SELECT * FROM exams");
  const exams = resultToObjects(examsResult);
  const eqResult = db.exec("SELECT * FROM exam_questions");
  const examQuestions = resultToObjects(eqResult);
  
  fs.writeFileSync(backupFile, JSON.stringify({ exams, examQuestions }, null, 2));
  res.json({ message: '考试备份成功', file: backupFile, count: exams.length });
});

app.post(BASE_PATH + '/api/backup/results', requireAuth, requireRole(2), (req, res) => {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(BACKUP_DIR, `results_${timestamp}.json`);
  
  const result = db.exec("SELECT * FROM results");
  const results = resultToObjects(result);
  
  fs.writeFileSync(backupFile, JSON.stringify(results, null, 2));
  res.json({ message: '成绩备份成功', file: backupFile, count: results.length });
});

app.post(BASE_PATH + '/api/backup/practices', requireAuth, (req, res) => {
  const userId = req.session.userId;
  const role = req.session.role;
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(BACKUP_DIR, `practices_${userId}_${timestamp}.json`);
  
  let query = "SELECT * FROM practices";
  let params = [];
  if (role === 'student') {
    query += " WHERE user_id = ?";
    params = [userId];
  }
  
  const result = db.exec(query, params.length > 0 ? params : []);
  const practices = resultToObjects(result);
  
  fs.writeFileSync(backupFile, JSON.stringify(practices, null, 2));
  res.json({ message: '练习备份成功', file: backupFile, count: practices.length });
});

app.post(BASE_PATH + '/api/backup/full', requireAuth, requireRole(3), (req, res) => {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = path.join(BACKUP_DIR, `full_backup_${timestamp}.json`);
  
  const fullBackup = {
    timestamp: new Date().toISOString(),
    questions: resultToObjects(db.exec("SELECT * FROM questions")),
    exams: resultToObjects(db.exec("SELECT * FROM exams")),
    exam_questions: resultToObjects(db.exec("SELECT * FROM exam_questions")),
    results: resultToObjects(db.exec("SELECT * FROM results")),
    users: resultToObjects(db.exec("SELECT id, username, role, name, created_at FROM users")),
    practices: resultToObjects(db.exec("SELECT * FROM practices")),
    practice_results: resultToObjects(db.exec("SELECT * FROM practice_results"))
  };
  
  fs.writeFileSync(backupFile, JSON.stringify(fullBackup, null, 2));
  res.json({ message: '完整备份成功', file: backupFile });
});

app.get(BASE_PATH + '/api/backups', requireAuth, requireRole(2), (req, res) => {
  const files = fs.readdirSync(BACKUP_DIR).filter(f => f.endsWith('.json')).sort().reverse();
  res.json(files.map(f => ({
    name: f,
    path: path.join(BACKUP_DIR, f),
    size: fs.statSync(path.join(BACKUP_DIR, f)).size,
    created: fs.statSync(path.join(BACKUP_DIR, f)).mtime
  })));
});

app.post(BASE_PATH + '/api/restore/questions', requireAuth, requireRole(2), upload.single('file'), (req, res) => {
  try {
    const data = JSON.parse(fs.readFileSync(req.file.path, 'utf8'));
    
    db.run("DELETE FROM questions");
    db.run("DELETE FROM exam_questions");
    
    data.forEach(q => {
      db.run("INSERT INTO questions (id, question_no, type, question, options, answer, score, level, sort_order, is_favorite) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [q.id, q.question_no, q.type, q.question, q.options, q.answer, q.score, q.level, q.sort_order || 0, q.is_favorite || 0]);
    });
    
    saveDb();
    fs.unlinkSync(req.file.path);
    res.json({ message: '题库恢复成功', count: data.length });
  } catch (err) {
    res.status(500).json({ error: '恢复失败: ' + err.message });
  }
});

app.post(BASE_PATH + '/api/restore/exams', requireAuth, requireRole(2), upload.single('file'), (req, res) => {
  try {
    const data = JSON.parse(fs.readFileSync(req.file.path, 'utf8'));
    
    db.run("DELETE FROM exams");
    db.run("DELETE FROM exam_questions");
    
    data.exams.forEach(e => {
      db.run("INSERT INTO exams (id, title, duration, total_score, created_at) VALUES (?, ?, ?, ?, ?)",
        [e.id, e.title, e.duration, e.total_score, e.created_at]);
    });
    
    data.examQuestions.forEach(eq => {
      db.run("INSERT INTO exam_questions (id, exam_id, question_id) VALUES (?, ?, ?)",
        [eq.id, eq.exam_id, eq.question_id]);
    });
    
    saveDb();
    fs.unlinkSync(req.file.path);
    res.json({ message: '考试恢复成功', count: data.exams.length });
  } catch (err) {
    res.status(500).json({ error: '恢复失败: ' + err.message });
  }
});

app.post(BASE_PATH + '/api/restore/results', requireAuth, requireRole(2), upload.single('file'), (req, res) => {
  try {
    const data = JSON.parse(fs.readFileSync(req.file.path, 'utf8'));
    
    db.run("DELETE FROM results");
    
    data.forEach(r => {
      db.run("INSERT INTO results (id, exam_id, student_name, student_id, user_id, score, total_score, duration, answers, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [r.id, r.exam_id, r.student_name, r.student_id, r.user_id, r.score, r.total_score, r.duration, r.answers, r.submitted_at]);
    });
    
    saveDb();
    fs.unlinkSync(req.file.path);
    res.json({ message: '成绩恢复成功', count: data.length });
  } catch (err) {
    res.status(500).json({ error: '恢复失败: ' + err.message });
  }
});

app.post(BASE_PATH + '/api/restore/practices', requireAuth, upload.single('file'), (req, res) => {
  try {
    const userId = req.session.userId;
    const role = req.session.role;
    const data = JSON.parse(fs.readFileSync(req.file.path, 'utf8'));
    
    if (role === 'student') {
      db.run("DELETE FROM practices WHERE user_id = ?", [userId]);
      data.forEach(p => {
        const id = generateId('practices');
        db.run("INSERT INTO practices (id, user_id, title, level, question_ids, duration, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
          [id, userId, p.title, p.level, p.question_ids, p.duration, p.created_at]);
      });
    } else {
      db.run("DELETE FROM practices");
      data.forEach(p => {
        db.run("INSERT INTO practices (id, user_id, title, level, question_ids, duration, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
          [p.id, p.user_id, p.title, p.level, p.question_ids, p.duration, p.created_at]);
      });
    }
    
    saveDb();
    fs.unlinkSync(req.file.path);
    res.json({ message: '练习恢复成功', count: data.length });
  } catch (err) {
    res.status(500).json({ error: '恢复失败: ' + err.message });
  }
});

app.post(BASE_PATH + '/api/restore/full', requireAuth, requireRole(3), upload.single('file'), (req, res) => {
  try {
    const data = JSON.parse(fs.readFileSync(req.file.path, 'utf8'));
    
    if (data.questions) {
      db.run("DELETE FROM questions");
      data.questions.forEach(q => {
        db.run("INSERT INTO questions (id, question_no, type, question, options, answer, score, level, sort_order, is_favorite) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          [q.id, q.question_no, q.type, q.question, q.options, q.answer, q.score, q.level, q.sort_order || 0, q.is_favorite || 0]);
      });
    }
    
    if (data.exams) {
      db.run("DELETE FROM exams");
      data.exams.forEach(e => {
        db.run("INSERT INTO exams (id, title, duration, total_score, created_at) VALUES (?, ?, ?, ?, ?)",
          [e.id, e.title, e.duration, e.total_score, e.created_at]);
      });
    }
    
    if (data.exam_questions) {
      db.run("DELETE FROM exam_questions");
      data.exam_questions.forEach(eq => {
        db.run("INSERT INTO exam_questions (id, exam_id, question_id) VALUES (?, ?, ?)",
          [eq.id, eq.exam_id, eq.question_id]);
      });
    }
    
    if (data.results) {
      db.run("DELETE FROM results");
      data.results.forEach(r => {
        db.run("INSERT INTO results (id, exam_id, student_name, student_id, user_id, score, total_score, duration, answers, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          [r.id, r.exam_id, r.student_name, r.student_id, r.user_id, r.score, r.total_score, r.duration, r.answers, r.submitted_at]);
      });
    }
    
    if (data.practices) {
      db.run("DELETE FROM practices");
      data.practices.forEach(p => {
        db.run("INSERT INTO practices (id, user_id, title, level, question_ids, duration, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
          [p.id, p.user_id, p.title, p.level, p.question_ids, p.duration, p.created_at]);
      });
    }
    
    if (data.practice_results) {
      db.run("DELETE FROM practice_results");
      data.practice_results.forEach(pr => {
        db.run("INSERT INTO practice_results (id, practice_id, user_id, score, total_score, duration, answers, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          [pr.id, pr.practice_id, pr.user_id, pr.score, pr.total_score, pr.duration, pr.answers, pr.submitted_at]);
      });
    }
    
    saveDb();
    fs.unlinkSync(req.file.path);
    res.json({ message: '完整恢复成功' });
  } catch (err) {
    res.status(500).json({ error: '恢复失败: ' + err.message });
  }
});

app.get(BASE_PATH + '/api/questions', (req, res) => {
  const sessionId = req.headers['x-session-id'] || req.query.sessionId;
  const session = getSession(sessionId);
  const userId = session ? session.userId : null;
  
  let query = 'SELECT * FROM questions';
  if (req.query.level) {
    const level = req.query.level;
    const levelChinese = level + '级';
    query += ` WHERE (level = '${level}' OR level = '${levelChinese}')`;
  }
  query += ' ORDER BY sort_order ASC';
  const result = db.exec(query);
  const questions = resultToObjects(result);
  
  let userFavorites = [];
  if (userId) {
    const favResult = db.exec('SELECT question_id FROM user_favorites WHERE user_id = ?', [userId]);
    userFavorites = favResult.length > 0 ? favResult[0].values.map(v => v[0]) : [];
  }
  
  questions.forEach(q => {
    q.is_favorite = userId ? (userFavorites.includes(q.id) ? 1 : 0) : (q.is_favorite || 0);
    
    if (q.level === 'A级') q.level = 'A';
    else if (q.level === 'B级') q.level = 'B';
    else if (q.level === 'C级') q.level = 'C';
    
    if (q.options) {
      try {
        q.options = JSON.parse(q.options);
      } catch (e) {
        const opts = {};
        const lines = q.options.split('\n');
        lines.forEach(line => {
          const match = line.match(/^([A-D])\.\s*(.+)$/);
          if (match) opts[match[1]] = match[2].trim();
        });
        q.options = Object.keys(opts).length > 0 ? opts : null;
      }
    } else {
      q.options = null;
    }
  });
  res.json(questions);
});

app.delete(BASE_PATH + '/api/questions/clear', (req, res) => {
  try {
    db.run('DELETE FROM questions');
    db.run('DELETE FROM exam_questions');
    saveDb();
    res.json({ message: '题库已清空' });
  } catch (err) {
    res.status(500).json({ error: '清空失败' });
  }
});

app.delete(BASE_PATH + '/api/questions/:id', (req, res) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) {
    return res.status(400).json({ error: '无效的题目ID' });
  }
  db.run('DELETE FROM questions WHERE id = ?', [id]);
  db.run('DELETE FROM exam_questions WHERE question_id = ?', [id]);
  saveDb();
  res.json({ message: '题目删除成功' });
});

app.post(BASE_PATH + '/api/questions/:id/favorite', requireAuth, (req, res) => {
  const questionId = parseInt(req.params.id);
  const userId = req.session.userId;
  
  if (isNaN(questionId)) {
    return res.status(400).json({ error: '无效的题目ID' });
  }
  
  const qCheck = db.exec('SELECT id FROM questions WHERE id = ?', [questionId]);
  if (qCheck.length === 0 || qCheck[0].values.length === 0) {
    return res.status(404).json({ error: '题目不存在' });
  }
  
  const favCheck = db.exec('SELECT id FROM user_favorites WHERE user_id = ? AND question_id = ?', [userId, questionId]);
  const isFavorited = favCheck.length > 0 && favCheck[0].values.length > 0;
  
  if (isFavorited) {
    db.run('DELETE FROM user_favorites WHERE user_id = ? AND question_id = ?', [userId, questionId]);
    saveDb();
    res.json({ id: questionId, is_favorite: 0, message: '已取消收藏' });
  } else {
    db.run('INSERT INTO user_favorites (user_id, question_id) VALUES (?, ?)', [userId, questionId]);
    saveDb();
    res.json({ id: questionId, is_favorite: 1, message: '已收藏' });
  }
});

app.get(BASE_PATH + '/api/favorites', requireAuth, (req, res) => {
  const userId = req.session.userId;
  
  const favResult = db.exec('SELECT question_id FROM user_favorites WHERE user_id = ? ORDER BY created_at DESC', [userId]);
  const favIds = favResult.length > 0 ? favResult[0].values.map(v => v[0]) : [];
  
  if (favIds.length === 0) {
    return res.json([]);
  }
  
  const placeholders = favIds.map(() => '?').join(',');
  const qResult = db.exec(`SELECT * FROM questions WHERE id IN (${placeholders})`, favIds);
  const questions = resultToObjects(qResult);
  
  questions.forEach(q => {
    q.is_favorite = 1;
    if (q.level === 'A级') q.level = 'A';
    else if (q.level === 'B级') q.level = 'B';
    else if (q.level === 'C级') q.level = 'C';
    
    if (q.options) {
      try {
        q.options = JSON.parse(q.options);
      } catch (e) {
        const opts = {};
        const lines = q.options.split('\n');
        lines.forEach(line => {
          const match = line.match(/^([A-D])\.\s*(.+)$/);
          if (match) opts[match[1]] = match[2].trim();
        });
        q.options = Object.keys(opts).length > 0 ? opts : null;
      }
    } else {
      q.options = null;
    }
  });
  
  const favOrder = {};
  favIds.forEach((id, i) => favOrder[id] = i);
  questions.sort((a, b) => favOrder[a.id] - favOrder[b.id]);
  
  res.json(questions);
});

app.post(BASE_PATH + '/api/questions/import', upload.single('file'), async (req, res) => {
  try {
    const ext = path.extname(req.file.originalname).toLowerCase();
    const filename = req.file.originalname;
    let fileLevel = 'C';
    if (filename.includes('A类') || filename.includes('A级')) fileLevel = 'A';
    else if (filename.includes('B类') || filename.includes('B级')) fileLevel = 'B';
    else if (filename.includes('C类') || filename.includes('C级')) fileLevel = 'C';
    let count = 0;

    if (ext === '.pdf') {
      const pdfParse = require('pdf-parse');
      const dataBuffer = fs.readFileSync(req.file.path);
      const pdfData = await pdfParse(dataBuffer);
      const text = pdfData.text;
      const questions = parsePdfQuestions(text);
      questions.forEach(q => {
        const id = generateId('questions');
        const optionsStr = q.options ? JSON.stringify(q.options) : null;
        const level = fileLevel;
        db.run('INSERT INTO questions (id, question_no, type, question, options, answer, score, level, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [id, q.question_no, q.type, q.question, optionsStr, q.answer, q.score, level, q.sort_order]);
        count++;
      });
    } else if (ext === '.xlsx' || ext === '.xls') {
      const workbook = xlsx.readFile(req.file.path);
      const sheetName = workbook.SheetNames[0];
      const data = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);

      data.forEach(row => {
        const type = row['题型'] || row['type'] || 'single';
        const question = row['题目'] || row['question'];
        let options = row['选项JSON'] || row['选项'] || row['options'];
        const answer = row['答案'] || row['answer'];
        const score = row['分值'] || row['score'] || 5;
        let level = row['级别'] || row['level'] || 'C';
        if (level.startsWith('A级')) level = 'A';
        else if (level.startsWith('B级')) level = 'B';
        else if (level.startsWith('C级')) level = 'C';

        if (question && answer) {
          const id = generateId('questions');
          let formattedOptions = null;
          if (options) {
            if (typeof options === 'string') {
              options = options.trim();
              if (options.startsWith('{')) {
                formattedOptions = options;
              } else {
                const opts = {};
                const lines = options.split('\n');
                lines.forEach(line => {
                  const match = line.match(/^([A-D])\.\s*(.+)$/);
                  if (match) opts[match[1]] = match[2].trim();
                });
                formattedOptions = JSON.stringify(opts);
              }
            } else {
              formattedOptions = JSON.stringify(options);
            }
          }
          db.run('INSERT INTO questions (id, type, question, options, answer, score, level) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [id, type, question, formattedOptions, String(answer), score, level]);
          count++;
        }
      });
    } else if (ext === '.txt' || ext === '.csv') {
      const text = fs.readFileSync(req.file.path, 'utf8');
      const questions = parseTextQuestions(text);
      questions.forEach(q => {
        const id = generateId('questions');
        const optionsStr = q.options ? JSON.stringify(q.options) : null;
        db.run('INSERT INTO questions (id, type, question, options, answer, score, level) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [id, q.type, q.question, optionsStr, q.answer, q.score, q.level || 'C']);
        count++;
      });
    } else if (ext === '.json') {
      const jsonContent = fs.readFileSync(req.file.path, 'utf8');
      const questions = JSON.parse(jsonContent);
      
      questions.forEach(row => {
        const type = row.type || 'single';
        const question = row.question;
        const options = row.options;
        const answer = row.answer;
        const score = row.score || 5;
        let level = row.level || 'C';
        if (level.startsWith('A级')) level = 'A';
        else if (level.startsWith('B级')) level = 'B';
        else if (level.startsWith('C级')) level = 'C';

        if (question && answer) {
          const id = generateId('questions');
          let formattedOptions = null;
          if (options) {
            formattedOptions = typeof options === 'string' ? options : JSON.stringify(options);
          }
          db.run('INSERT INTO questions (id, question_no, type, question, options, answer, score, level) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [id, row.question_no || null, type, question, formattedOptions, String(answer), score, level]);
          count++;
        }
      });
    }

    saveDb();
    fs.unlinkSync(req.file.path);
    res.json({ message: `成功导入 ${count} 道题目`, count });
  } catch (error) {
    console.error('导入错误:', error);
    res.status(500).json({ error: error.message });
  }
});

app.get(BASE_PATH + '/api/questions/export/excel', (req, res) => {
  try {
    const result = db.exec('SELECT id, question_no, type, level, question, options, answer, score FROM questions ORDER BY id');
    const questions = resultToObjects(result);
    
    const exportData = questions.map(q => {
      let optionsStr = '';
      if (q.options) {
        try {
          const opts = JSON.parse(q.options);
          if (typeof opts === 'object' && !Array.isArray(opts)) {
            optionsStr = q.options;
          } else if (Array.isArray(opts)) {
            const obj = {};
            opts.forEach((v, i) => { obj[String.fromCharCode(65 + i)] = v; });
            optionsStr = JSON.stringify(obj);
          }
        } catch (e) {
          optionsStr = q.options;
        }
      }
      return {
        '题号': q.question_no || '',
        '题型': q.type === 'single' ? '单选题' : q.type === 'multiple' ? '多选题' : q.type === 'truefalse' ? '判断题' : '填空题',
        '级别': q.level === 'A' ? 'A级' : q.level === 'B' ? 'B级' : 'C级',
        '题目': q.question,
        '选项JSON': optionsStr,
        '答案': q.answer,
        '分值': q.score
      };
    });

    const worksheet = xlsx.utils.json_to_sheet(exportData);
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, worksheet, '题库');
    
    const colWidths = [
      { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 50 }, { wch: 40 }, { wch: 15 }, { wch: 8 }
    ];
    worksheet['!cols'] = colWidths;
    
    const buffer = xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=questions.xlsx');
    res.send(buffer);
  } catch (error) {
    console.error('导出错误:', error);
    res.status(500).json({ error: error.message });
  }
});

function parsePdfQuestions(text) {
  const questions = [];
  let sortOrder = 0;
  
  const normalizedText = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const sections = normalizedText.split(/\[J\]/);
  
  for (const section of sections) {
    if (!section.trim()) continue;
    
    let questionNo = '', level = 'C', question = '', options = {}, answer = '', type = 'single';
    
    const lines = section.split('\n').map(l => l.trim()).filter(l => l);
    
    for (const line of lines) {
      if (line.startsWith('[J]')) {
        questionNo = line.substring(3).trim();
      } else if (line.startsWith('[I]')) {
        questionNo = line.substring(3).trim();
      } else if (line.startsWith('[P]')) {
        const pMatch = line.match(/\[P\]([\d.]+)/);
        if (pMatch) {
          const levelNum = pMatch[1].split('.')[0];
          if (levelNum === '1') level = 'A';
          else if (levelNum === '2') level = 'B';
          else level = 'C';
        }
      } else if (line.startsWith('[Q]')) {
        question = line.substring(3).trim();
      } else if (line.startsWith('[T]')) {
        const ansStr = line.substring(3).trim();
        if (/^[A-D]{2,}$/i.test(ansStr)) {
          type = 'multiple';
          answer = ansStr.toUpperCase();
        } else if (/^[A-D]$/i.test(ansStr)) {
          type = 'single';
          answer = ansStr.toUpperCase();
        }
      } else if (/^\[([A-D])\]/.test(line)) {
        const match = line.match(/^\[([A-D])\](.*)/);
        if (match && match[2]) {
          options[match[1]] = match[2].trim();
        }
      }
    }
    
    if (question && answer) {
      sortOrder++;
      questions.push({
        question_no: questionNo || String(sortOrder),
        type,
        question: question.replace(/\s+/g, ' ').trim(),
        options: Object.keys(options).length > 0 ? options : null,
        answer,
        score: 5,
        level,
        sort_order: sortOrder
      });
    }
  }
  return questions;
}

function parseTextQuestions(text) {
  const questions = [];
  const lines = text.split('\n');
  let currentType = 'single', currentQuestion = '', options = {}, answer = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.includes('多选题') || trimmed.includes('多选')) currentType = 'multiple';
    else if (trimmed.includes('判断题') || trimmed.includes('判断')) currentType = 'truefalse';
    else if (trimmed.match(/^\d+[.、]/)) {
      if (currentQuestion) {
        questions.push({ type: currentType, question: currentQuestion, options: Object.keys(options).length > 0 ? options : null, answer: answer || 'A', score: 5 });
      }
      currentQuestion = trimmed.replace(/^\d+[.、]\s*/, '');
      options = {};
      answer = null;
    } else if (trimmed.match(/^[答案答][：:]/) || trimmed.startsWith('答:')) {
      answer = trimmed.replace(/^(答案|答)[：:]\s*/, '').toUpperCase();
    }
  }
  if (currentQuestion) {
    questions.push({ type: currentType, question: currentQuestion, options: Object.keys(options).length > 0 ? options : null, answer: answer || 'A', score: 5 });
  }
  return questions;
}

function resultToObjects(result) {
  if (!result || result.length === 0) return [];
  const columns = result[0].columns;
  return result[0].values.map(row => {
    const obj = {};
    columns.forEach((col, i) => obj[col] = row[i]);
    return obj;
  });
}

app.get(BASE_PATH + '/api/exams', (req, res) => {
  const result = db.exec(`
    SELECT e.*, COUNT(eq.id) as question_count 
    FROM exams e 
    LEFT JOIN exam_questions eq ON e.id = eq.exam_id 
    GROUP BY e.id
  `);
  res.json(resultToObjects(result));
});

app.post(BASE_PATH + '/api/exams', (req, res) => {
  const { title, duration, question_ids, total_score } = req.body;
  const id = generateId('exams');
  const examTitle = (title && title.trim()) ? title : `考试${id}`;
  const examDuration = duration || 60;
  const examTotalScore = total_score || 100;
  db.run('INSERT INTO exams (id, title, duration, total_score) VALUES (?, ?, ?, ?)',
    [id, examTitle, examDuration, examTotalScore]);

  if (question_ids && question_ids.length > 0) {
    question_ids.forEach(qid => {
      db.run('INSERT INTO exam_questions (exam_id, question_id) VALUES (?, ?)', [id, qid]);
    });
  }

  saveDb();
  res.json({ id, message: '考试创建成功' });
});

app.get(BASE_PATH + '/api/exams/:id', (req, res) => {
  const examId = parseInt(req.params.id);
  const examResult = db.exec('SELECT * FROM exams WHERE id = ?', [examId]);
  const exam = resultToObjects(examResult)[0];
  if (!exam) return res.status(404).json({ error: '考试不存在' });

  const qResult = db.exec(`
    SELECT q.* FROM questions q
    JOIN exam_questions eq ON q.id = eq.question_id
    WHERE eq.exam_id = ?
  `, [examId]);
  const questions = resultToObjects(qResult);
  questions.forEach(q => q.options = q.options ? JSON.parse(q.options) : null);

  res.json({ ...exam, questions });
});

app.post(BASE_PATH + '/api/submit', (req, res) => {
  const { exam_id, student_name, student_id, answers, duration } = req.body;
  const examId = parseInt(exam_id);

  const examResult = db.exec('SELECT * FROM exams WHERE id = ?', [examId]);
  const exam = resultToObjects(examResult)[0];
  if (!exam) return res.status(404).json({ error: '考试不存在' });

  const qResult = db.exec(`
    SELECT q.* FROM questions q
    JOIN exam_questions eq ON q.id = eq.question_id
    WHERE eq.exam_id = ?
  `, [examId]);
  const questions = resultToObjects(qResult);

  let score = 0, totalScore = 0;
  const questionResults = [];

  questions.forEach((q, index) => {
    totalScore += q.score;
    const userAnswer = answers[q.id];
    let isCorrect = false, userAnswerDisplay = '', correctAnswerDisplay = '';

    if (q.type === 'single' || q.type === 'multiple') {
      correctAnswerDisplay = String(q.answer).toUpperCase();
      if (q.type === 'multiple') {
        let uaArray = Array.isArray(userAnswer) ? userAnswer.map(a => String(a).toUpperCase()).sort() : String(userAnswer).toUpperCase().split('').sort();
        let qaArray = String(q.answer).toUpperCase().split('');
        isCorrect = uaArray.length === qaArray.length && uaArray.every((v, i) => v === qaArray[i]);
        userAnswerDisplay = Array.isArray(userAnswer) ? userAnswer.map(a => String(a).toUpperCase()).join('') : String(userAnswer).toUpperCase();
      } else {
        isCorrect = String(userAnswer).toUpperCase().trim() === String(q.answer).toUpperCase().trim();
        userAnswerDisplay = String(userAnswer).toUpperCase();
      }
    } else if (q.type === 'truefalse') {
      correctAnswerDisplay = q.answer.toLowerCase() === 'true' ? '正确' : '错误';
      const ua = String(userAnswer).toLowerCase();
      isCorrect = (ua === q.answer.toLowerCase()) || (q.answer.toLowerCase() === 'true' && (ua === '1' || ua === 'true')) || (q.answer.toLowerCase() === 'false' && (ua === '0' || ua === 'false'));
      userAnswerDisplay = (ua === 'true' || ua === '1') ? '正确' : '错误';
    } else if (q.type === 'fill') {
      correctAnswerDisplay = q.answer;
      isCorrect = String(userAnswer).trim().toLowerCase() === String(q.answer).trim().toLowerCase();
      userAnswerDisplay = String(userAnswer);
    }

    if (userAnswer === undefined) userAnswerDisplay = '未作答';

    if (isCorrect) score += q.score;

    questionResults.push({
      index: index + 1,
      questionId: q.id,
      question: q.question,
      type: q.type,
      options: q.options ? JSON.parse(q.options) : null,
      userAnswer: userAnswerDisplay,
      correctAnswer: correctAnswerDisplay,
      isCorrect,
      score: q.score,
      earnedScore: isCorrect ? q.score : 0
    });
  });

  const resultId = generateId('results');
  db.run('INSERT INTO results (id, exam_id, student_name, student_id, score, total_score, duration, answers) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [resultId, examId, student_name, student_id, score, totalScore, duration || null, JSON.stringify(answers)]);
  saveDb();

  res.json({
    id: resultId,
    score,
    total_score: totalScore,
    duration: duration || null,
    percentage: totalScore > 0 ? Math.round(score / totalScore * 100) : 0,
    questionResults,
    message: '提交成功'
  });
});

app.get(BASE_PATH + '/api/results', (req, res) => {
  const result = db.exec(`
    SELECT r.*, e.title as exam_title, e.duration as exam_duration 
    FROM results r 
    JOIN exams e ON r.exam_id = e.id 
    ORDER BY r.submitted_at DESC
  `);
  const results = resultToObjects(result);
  results.forEach(r => r.answers = JSON.parse(r.answers || '{}'));
  res.json(results);
});

app.get(BASE_PATH + '/api/results/:id', (req, res) => {
  const resultId = parseInt(req.params.id);
  const result = db.exec('SELECT * FROM results WHERE id = ?', [resultId]);
  const record = resultToObjects(result)[0];
  if (!record) return res.status(404).json({ error: '成绩记录不存在' });

  const examResult = db.exec('SELECT * FROM exams WHERE id = ?', [record.exam_id]);
  const exam = resultToObjects(examResult)[0];
  if (!exam) return res.status(404).json({ error: '考试不存在' });

  const qResult = db.exec(`
    SELECT q.* FROM questions q
    JOIN exam_questions eq ON q.id = eq.question_id
    WHERE eq.exam_id = ?
  `, [record.exam_id]);
  const questions = resultToObjects(qResult);
  const userAnswers = JSON.parse(record.answers || '{}');

  const questionResults = [];
  questions.forEach((q, index) => {
    const userAnswer = userAnswers[q.id];
    let isCorrect = false, userAnswerDisplay = '', correctAnswerDisplay = '';

    if (q.type === 'single' || q.type === 'multiple') {
      correctAnswerDisplay = String(q.answer).toUpperCase();
      if (q.type === 'multiple') {
        let uaArray = Array.isArray(userAnswer) ? userAnswer.map(a => String(a).toUpperCase()).sort() : String(userAnswer).toUpperCase().split('').sort();
        let qaArray = String(q.answer).toUpperCase().split('');
        isCorrect = uaArray.length === qaArray.length && uaArray.every((v, i) => v === qaArray[i]);
        userAnswerDisplay = Array.isArray(userAnswer) ? userAnswer.map(a => String(a).toUpperCase()).join('') : String(userAnswer).toUpperCase();
      } else {
        isCorrect = String(userAnswer).toUpperCase().trim() === String(q.answer).toUpperCase().trim();
        userAnswerDisplay = String(userAnswer).toUpperCase();
      }
    } else if (q.type === 'truefalse') {
      correctAnswerDisplay = q.answer.toLowerCase() === 'true' ? '正确' : '错误';
      const ua = String(userAnswer).toLowerCase();
      isCorrect = (ua === q.answer.toLowerCase()) || (q.answer.toLowerCase() === 'true' && (ua === '1' || ua === 'true')) || (q.answer.toLowerCase() === 'false' && (ua === '0' || ua === 'false'));
      userAnswerDisplay = (ua === 'true' || ua === '1') ? '正确' : '错误';
    } else if (q.type === 'fill') {
      correctAnswerDisplay = q.answer;
      isCorrect = String(userAnswer).trim().toLowerCase() === String(q.answer).trim().toLowerCase();
      userAnswerDisplay = String(userAnswer);
    }

    if (userAnswer === undefined) userAnswerDisplay = '未作答';

    questionResults.push({
      index: index + 1,
      questionId: q.id,
      question: q.question,
      type: q.type,
      options: q.options ? JSON.parse(q.options) : null,
      userAnswer: userAnswerDisplay,
      correctAnswer: correctAnswerDisplay,
      isCorrect,
      score: q.score,
      earnedScore: isCorrect ? q.score : 0
    });
  });

  res.json({
    id: record.id,
    exam_id: record.exam_id,
    exam_title: exam.title,
    student_name: record.student_name,
    student_id: record.student_id,
    score: record.score,
    total_score: record.total_score,
    percentage: record.total_score > 0 ? Math.round(record.score / record.total_score * 100) : 0,
    submitted_at: record.submitted_at,
    questionResults
  });
});

app.delete(BASE_PATH + '/api/exams/:id', (req, res) => {
  const examId = parseInt(req.params.id);
  try {
    db.run('DELETE FROM exam_questions WHERE exam_id = ?', [examId]);
    db.run('DELETE FROM exams WHERE id = ?', [examId]);
    res.json({ message: '考试删除成功' });
  } catch (err) {
    res.status(500).json({ error: '删除失败' });
  }
});

app.delete(BASE_PATH + '/api/results/:id', (req, res) => {
  const resultId = parseInt(req.params.id);
  try {
    db.run('DELETE FROM results WHERE id = ?', [resultId]);
    res.json({ message: '成绩记录删除成功' });
  } catch (err) {
    res.status(500).json({ error: '删除失败' });
  }
});

app.get(BASE_PATH + '/api/stats', (req, res) => {
  const qCount = db.exec('SELECT COUNT(*) as count FROM questions');
  const eCount = db.exec('SELECT COUNT(*) as count FROM exams');
  const rStats = db.exec('SELECT COUNT(*) as count, AVG(score * 100.0 / total_score) as avg_score FROM results');
  
  res.json({
    questionCount: qCount[0]?.values[0][0] || 0,
    examCount: eCount[0]?.values[0][0] || 0,
    totalExams: rStats[0]?.values[0][0] || 0,
    avgScore: rStats[0]?.values[0][1] ? Number(rStats[0].values[0][1]).toFixed(1) : 0
  });
});

app.get(BASE_PATH + '/api/practice/:level', (req, res) => {
  const level = req.params.level.toUpperCase();
  const count = parseInt(req.query.count) || 40;
  
  const validLevels = ['A', 'B', 'C'];
  if (!validLevels.includes(level)) {
    return res.status(400).json({ error: '无效的级别' });
  }
  
  const result = db.exec(`SELECT * FROM questions WHERE level = ? ORDER BY RANDOM() LIMIT ?`, [level, count]);
  const questions = resultToObjects(result);
  
  questions.forEach(q => {
    if (q.options) {
      try {
        q.options = JSON.parse(q.options);
      } catch (e) {
        const opts = {};
        const lines = q.options.split('\n');
        lines.forEach(line => {
          const match = line.match(/^([A-D])\.\s*(.+)$/);
          if (match) opts[match[1]] = match[2].trim();
        });
        q.options = Object.keys(opts).length > 0 ? opts : null;
      }
    } else {
      q.options = null;
    }
  });
  
  res.json({ questions, level, count: questions.length });
});

app.post(BASE_PATH + '/api/practice/submit', (req, res) => {
  const { level, question_ids, student_name, student_id, answers, duration } = req.body;
  
  const practiceNames = { A: 'A级练习', B: 'B级练习', C: 'C级练习' };
  const practiceTitle = practiceNames[level] || `${level}级练习`;
  
  const placeholders = question_ids.map(() => '?').join(',');
  const qResult = db.exec(`SELECT * FROM questions WHERE id IN (${placeholders})`, question_ids);
  const questions = resultToObjects(qResult);
  
  const questionMap = {};
  questions.forEach(q => {
    questionMap[q.id] = q;
  });
  
  const orderedQuestions = question_ids.map(id => questionMap[id]).filter(q => q);
  
  let score = 0, totalScore = 0;
  const questionResults = [];
  
  orderedQuestions.forEach((q, index) => {
    totalScore += q.score;
    const userAnswer = answers[q.id];
    let isCorrect = false, userAnswerDisplay = '', correctAnswerDisplay = '';
    
    if (q.type === 'single' || q.type === 'multiple') {
      correctAnswerDisplay = String(q.answer).toUpperCase();
      if (q.type === 'multiple') {
        let uaArray = Array.isArray(userAnswer) ? userAnswer.map(a => String(a).toUpperCase()).sort() : String(userAnswer).toUpperCase().split('').sort();
        let qaArray = String(q.answer).toUpperCase().split('');
        isCorrect = uaArray.length === qaArray.length && uaArray.every((v, i) => v === qaArray[i]);
        userAnswerDisplay = Array.isArray(userAnswer) ? userAnswer.map(a => String(a).toUpperCase()).join('') : String(userAnswer).toUpperCase();
      } else {
        isCorrect = String(userAnswer).toUpperCase().trim() === String(q.answer).toUpperCase().trim();
        userAnswerDisplay = String(userAnswer).toUpperCase();
      }
    } else if (q.type === 'truefalse') {
      correctAnswerDisplay = q.answer.toLowerCase() === 'true' ? '正确' : '错误';
      const ua = String(userAnswer).toLowerCase();
      isCorrect = (ua === q.answer.toLowerCase()) || (q.answer.toLowerCase() === 'true' && (ua === '1' || ua === 'true')) || (q.answer.toLowerCase() === 'false' && (ua === '0' || ua === 'false'));
      userAnswerDisplay = (ua === 'true' || ua === '1') ? '正确' : '错误';
    } else if (q.type === 'fill') {
      correctAnswerDisplay = q.answer;
      isCorrect = String(userAnswer).trim().toLowerCase() === String(q.answer).trim().toLowerCase();
      userAnswerDisplay = String(userAnswer);
    }
    
    if (userAnswer === undefined || userAnswer === null || userAnswer === '') userAnswerDisplay = '未作答';
    
    if (isCorrect) score += q.score;
    
    questionResults.push({
      index: index + 1,
      questionId: q.id,
      question: q.question,
      type: q.type,
      options: q.options ? (typeof q.options === 'string' ? JSON.parse(q.options) : q.options) : null,
      userAnswer: userAnswerDisplay,
      correctAnswer: correctAnswerDisplay,
      isCorrect,
      score: q.score,
      earnedScore: isCorrect ? q.score : 0
    });
  });
  
  const examId = generateId('exams');
  db.run('INSERT INTO exams (id, title, duration, total_score) VALUES (?, ?, ?, ?)',
    [examId, practiceTitle, 0, totalScore]);
  
  orderedQuestions.forEach(q => {
    db.run('INSERT INTO exam_questions (exam_id, question_id) VALUES (?, ?)', [examId, q.id]);
  });
  
  const resultId = generateId('results');
  db.run('INSERT INTO results (id, exam_id, student_name, student_id, score, total_score, duration, answers) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [resultId, examId, student_name, student_id, score, totalScore, duration || null, JSON.stringify(answers)]);
  
  saveDb();
  
  res.json({
    id: resultId,
    exam_id: examId,
    score,
    total_score: totalScore,
    duration: duration || null,
    percentage: totalScore > 0 ? Math.round(score / totalScore * 100) : 0,
    questionResults,
    message: '提交成功'
  });
});

app.get(BASE_PATH, (req, res) => {
  res.redirect(BASE_PATH + '/html/login.html');
});

app.get(BASE_PATH + '/html/index.html', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/html/index.html'));
});

app.get('/', (req, res) => {
  res.redirect(BASE_PATH + '/html/login.html');
});

initDatabase().then(() => {
  console.log(`考试系统已启动，请访问 http://localhost:${PORT}${BASE_PATH}`);
  console.log(`默认管理员账号: admin / admin`);
  console.log(`支持导入格式: Excel(.xlsx/.xls), PDF(.pdf), TXT(.txt), CSV(.csv)`);
  app.listen(PORT);
}).catch(err => {
  console.error('数据库初始化失败:', err);
  process.exit(1);
});
