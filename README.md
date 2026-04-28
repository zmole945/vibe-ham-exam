# 在线考试系统

BS架构在线考试系统，支持多角色管理、题库管理、在线考试、练习管理等功能。

## 系统要求

- Node.js 18+ (LTS版本)
- 4GB+ RAM
- 1GB+ 可用磁盘空间

## 快速部署

### 1. 安装依赖

```bash
cd exam-system
npm install
```

### 2. 导入题库（首次部署）

```bash
npm run import
```

### 3. 启动服务

```bash
npm start
```

### 4. 访问系统

打开浏览器访问: http://localhost:3000/exam/html/login.html

## 用户角色

| 角色 | 用户名 | 密码 | 权限 |
|------|--------|------|------|
| 系统管理员 | admin | admin | 用户管理、题库管理、考试管理、成绩管理、备份恢复 |
| 管理员 | 需创建 | - | 题库管理、考试管理、成绩管理、备份恢复 |
| 考生 | 需创建 | - | 题目浏览、收藏管理、练习管理、参加考试 |

## 功能说明

### 系统管理员功能
- **人员管理**: 添加、编辑、删除用户（管理员、考生）
- **题库管理**: 题目增删改查、导入导出
- **考试管理**: 创建、删除考试
- **成绩管理**: 查看、删除成绩记录
- **备份恢复**: 题库、考试、成绩、练习的备份与恢复

### 管理员功能
- **题库管理**: 题目增删改查
- **考试管理**: 创建、删除考试
- **成绩管理**: 查看成绩记录
- **备份恢复**: 题库、考试、成绩备份

### 考生功能
- **题目浏览**: 查看题库、按级别筛选
- **收藏管理**: 收藏题目、查看收藏列表
- **练习管理**: 创建练习、做练习题、保存练习记录
- **参加考试**: 进行考试答题

## 自动化测试

每次修改代码后，运行自动化测试验证功能：

```bash
# 完整测试 (49项)
npm test

# 快速测试 (4项核心功能)
npm run test:quick
```

测试覆盖:
- 服务器状态、登录功能
- 用户管理、权限控制
- 题库管理、收藏功能
- 练习管理、备份恢复
- 注销功能、前端页面

## 项目结构

```
exam-system/
├── package.json              # 项目配置
├── README.md                 # 说明文档
├── server/
│   └── server.js             # 后端服务
├── public/
│   ├── html/
│   │   ├── index.html        # 主页面
│   │   └── login.html        # 登录页面
│   ├── css/
│   │   └── style.css         # 样式文件
│   └── js/
│       ├── app.js            # 前端逻辑
│       └── login.js          # 登录逻辑
├── scripts/
│   ├── test-all.js           # 完整自动化测试
│   ├── test-quick.js         # 快速测试
│   └── import-pdf.js         # PDF题库导入
├── data/
│   ├── exam.db               # SQLite数据库
│   ├── backups/              # 备份文件目录
│   └── test-report.json      # 测试报告
├── uploads/                  # 上传临时目录
├── A类题库.pdf               # A级题库源文件
├── B类题库.pdf               # B级题库源文件
└── C类题库.pdf               # C级题库源文件
```

## 题库导入格式

支持格式: Excel(.xlsx/.xls)、PDF(.pdf)、TXT(.txt)、CSV(.csv)

PDF文件根据文件名自动分类:
- 包含"A类"或"A级" -> A级题目
- 包含"B类"或"B级" -> B级题目
- 包含"C类"或"C级" -> C级题目

Excel列名:
| 题型 | 题目 | 选项JSON | 答案 | 分值 | 级别 |
|------|------|----------|------|------|------|

## API接口

### 认证相关
- `POST /api/login` - 用户登录
- `POST /api/logout` - 用户注销
- `GET /api/me` - 获取当前用户信息

### 用户管理（系统管理员）
- `GET /api/users` - 获取用户列表
- `POST /api/users` - 创建用户
- `PUT /api/users/:id` - 更新用户
- `DELETE /api/users/:id` - 删除用户

### 题库管理
- `GET /api/questions` - 获取题目列表
- `POST /api/questions/:id/favorite` - 收藏/取消收藏
- `GET /api/favorites` - 获取收藏列表
- `POST /api/questions/import` - 导入题目

### 练习管理（考生）
- `GET /api/practices` - 获取练习列表
- `POST /api/practices` - 创建练习
- `GET /api/practices/:id` - 获取练习详情
- `DELETE /api/practices/:id` - 删除练习

### 备份恢复
- `POST /api/backup/questions` - 备份题库
- `POST /api/backup/exams` - 备份考试
- `POST /api/backup/results` - 备份成绩
- `POST /api/backup/practices` - 备份练习
- `POST /api/backup/full` - 完整备份
- `POST /api/restore/*` - 各类恢复接口

## 自定义配置

修改 `server/server.js`:

```javascript
const PORT = 3000;              // 服务端口
const SESSION_EXPIRE_TIME = 24 * 60 * 60 * 1000;  // Session过期时间
```

## 常见问题

**Q: 端口被占用?**
A: 修改 server.js 中的 PORT 值，或停止占用3000端口的进程

**Q: 无法登录?**
A: 确保使用默认账号 admin/admin，检查服务器是否正常运行

**Q: 题库为空?**
A: 运行 `npm run import` 导入PDF题库文件

**Q: 测试失败?**
A: 检查服务器是否运行，运行 `npm start` 后再测试

## 停止服务

按 `Ctrl+C` 或:
```bash
killall node
```