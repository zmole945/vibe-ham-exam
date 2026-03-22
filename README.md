# 在线考试系统 - Windows 10 部署指南

## 系统要求

- Windows 10
- Node.js 18+ (LTS版本)
- 4GB+ RAM
- 1GB+ 可用磁盘空间

## 快速部署

### 1. 安装 Node.js

访问 https://nodejs.org/ 下载并安装 Node.js (LTS版本)

验证安装:
```cmd
node -v
npm -v
```

### 2. 部署项目

```cmd
cd exam-system
npm install
```

### 3. 启动服务

```cmd
npm start
```

### 4. 访问系统

打开浏览器访问: http://localhost:3000

## 功能说明

### 题库管理
- 单题添加：点击"添加题目"手动输入
- 批量导入：上传Excel文件（支持.xlsx和.xls格式）
- 支持题型：单选题、多选题、判断题、填空题

### Excel导入格式

| 题型 | 题目 | 选项 | 答案 | 分值 |
|------|------|------|------|------|
| 单选题 | 这是题目? | {"A":"选项A","B":"选项B","C":"选项C","D":"选项D"} | A | 5 |
| 多选题 | 这是多选? | {"A":"选项A","B":"选项B","C":"选项C","D":"选项D"} | AB | 5 |
| 判断题 | 判断对错? | | true | 5 |
| 填空题 | 填空____ | | 答案 | 5 |

### 考试管理
1. 创建考试，选择题目
2. 设置考试时长
3. 考生通过"参加考试"进入答题

### 成绩查询
- 查看所有考试成绩
- 显示分数和排名信息

## 项目结构

```
exam-system/
├── package.json          # 项目配置
├── server/
│   └── server.js         # 后端服务
├── public/
│   ├── html/
│   │   └── index.html    # 主页面
│   ├── css/
│   │   └── style.css     # 样式
│   └── js/
│       └── app.js        # 前端逻辑
├── data/
│   └── exam.db           # SQLite数据库(自动创建)
├── uploads/              # 上传文件临时目录
└── sample_questions.csv  # 示例题目
```

## 自定义配置

修改 `server/server.js` 中的配置:

```javascript
const PORT = 3000;  // 端口号
```

## 注意事项

1. 数据库文件 `exam.db` 会自动创建在 data 目录
2. 导入的Excel文件需要使用UTF-8编码
3. 考试过程中刷新页面会导致答题进度丢失
4. 建议使用Chrome/Firefox/Edge浏览器访问

## 停止服务

按 `Ctrl+C` 停止服务

## 常见问题

Q: npm install 失败?
A: 使用管理员权限打开cmd，或设置npm镜像

Q: 端口被占用?
A: 修改 server.js 中的 PORT 值

Q: 无法导入Excel?
A: 确保Excel文件格式正确，列名匹配
