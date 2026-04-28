const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');
const pdfParse = require('pdf-parse');

const DATA_DIR = path.join(__dirname, '../data');
const DB_FILE = path.join(DATA_DIR, 'exam.db');

function parsePdfQuestions(text) {
  const questions = [];
  let sortOrder = 0;
  
  const normalizedText = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const sections = normalizedText.split(/\[J\]/);
  
  for (const section of sections) {
    if (!section.trim()) continue;
    
    let questionNo = '', question = '', options = {}, answer = '', type = 'single';
    
    const lines = section.split('\n').map(l => l.trim()).filter(l => l);
    
    for (const line of lines) {
      if (line.startsWith('[J]')) {
        questionNo = line.substring(3).trim();
      } else if (line.startsWith('[I]')) {
        questionNo = line.substring(3).trim();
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
        sort_order: sortOrder
      });
    }
  }
  return questions;
}

async function importPdf(pdfPath, level, db, startId) {
  console.log(`解析 ${pdfPath}...`);
  const dataBuffer = fs.readFileSync(pdfPath);
  const pdfData = await pdfParse(dataBuffer);
  const questions = parsePdfQuestions(pdfData.text);
  
  console.log(`找到 ${questions.length} 道题目，级别设为 ${level}`);
  
  let count = 0;
  let currentId = startId;
  for (const q of questions) {
    const optionsStr = q.options ? JSON.stringify(q.options) : null;
    db.run('INSERT INTO questions (id, question_no, type, question, options, answer, score, level, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [currentId, q.question_no, q.type, q.question, optionsStr, q.answer, q.score, level, q.sort_order]);
    currentId++;
    count++;
  }
  
  return { count, nextId: currentId };
}

async function main() {
  const SQL = await initSqlJs();
  
  // 删除旧数据库
  if (fs.existsSync(DB_FILE)) {
    fs.unlinkSync(DB_FILE);
  }
  
  const db = new SQL.Database();
  
  // 创建表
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
  
  // 创建默认管理员
  const crypto = require('crypto');
  const hashPassword = (pwd) => crypto.createHash('sha256').update(pwd).digest('hex');
  db.run("INSERT INTO users (username, password, role, name) VALUES (?, ?, ?, ?)",
    ['admin', hashPassword('admin'), 'sys_admin', '系统管理员']);
  
  // 导入PDF
  const pdfs = [
    { path: path.join(__dirname, '../A类题库.pdf'), level: 'A' },
    { path: path.join(__dirname, '../B类题库.pdf'), level: 'B' },
    { path: path.join(__dirname, '../C类题库.pdf'), level: 'C' }
  ];
  
  let total = 0;
  let currentId = 1;
  for (const pdf of pdfs) {
    if (fs.existsSync(pdf.path)) {
      const result = await importPdf(pdf.path, pdf.level, db, currentId);
      total += result.count;
      currentId = result.nextId;
    }
  }
  
  // 保存数据库
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(DB_FILE, buffer);
  
  console.log(`\n导入完成！总计 ${total} 道题目`);
  
  // 验证
  const resultA = db.exec("SELECT COUNT(*) FROM questions WHERE level = 'A'");
  const resultB = db.exec("SELECT COUNT(*) FROM questions WHERE level = 'B'");
  const resultC = db.exec("SELECT COUNT(*) FROM questions WHERE level = 'C'");
  
  console.log(`A级: ${resultA[0].values[0][0]} 道`);
  console.log(`B级: ${resultB[0].values[0][0]} 道`);
  console.log(`C级: ${resultC[0].values[0][0]} 道`);
}

main().catch(console.error);