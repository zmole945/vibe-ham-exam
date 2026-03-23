const { test, expect } = require('@playwright/test');

test.describe('考试系统自动化测试', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('01 - 首页加载与统计显示', async ({ page }) => {
    await expect(page.locator('h1')).toContainText('在线考试系统');
    await expect(page.locator('#stat-questions')).toBeVisible();
    await expect(page.locator('#stat-exams')).toBeVisible();
    await expect(page.locator('#stat-total')).toBeVisible();
    await expect(page.locator('#stat-avg')).toBeVisible();
    await page.screenshot({ path: 'test-results/01-homepage.png' });
  });

  test('02 - 导航切换测试', async ({ page }) => {
    await page.click('button[data-page="questions"]');
    await expect(page.locator('#page-questions')).toBeVisible();
    await expect(page.locator('.questions-header h2')).toContainText('题库管理');

    await page.click('button[data-page="exams"]');
    await expect(page.locator('#page-exams')).toBeVisible();
    await expect(page.locator('#page-exams h2')).toContainText('考试管理');

    await page.click('button[data-page="results"]');
    await expect(page.locator('#page-results')).toBeVisible();
    await expect(page.locator('#page-results h2')).toContainText('成绩查询');

    await page.click('button[data-page="dashboard"]');
    await expect(page.locator('#page-dashboard')).toBeVisible();
  });

  test('03 - 添加题目测试', async ({ page }) => {
    await page.click('button[data-page="questions"]');
    await page.waitForLoadState('networkidle');
    await page.click('button:has-text("添加题目")');
    
    await expect(page.locator('#modal')).toBeVisible();
    
    await page.selectOption('select[name="type"]', 'single');
    await page.selectOption('select[name="level"]', 'A');
    await page.fill('textarea[name="question"]', '自动化测试题目：1+1等于多少？');
    await page.fill('textarea[name="options"]', '{"A":"1","B":"2","C":"3","D":"4"}');
    await page.fill('input[name="answer"]', 'B');
    await page.fill('input[name="score"]', '10');
    
    await page.click('button[type="submit"]:has-text("保存")');
    
    await page.waitForSelector('#modal', { state: 'hidden', timeout: 5000 });
    
    await page.waitForResponse(resp => resp.url().includes('/api/questions'));
    await page.reload();
    await page.waitForSelector('.question-item', { timeout: 5000 });
    
    const hasQuestion = await page.locator('.question-item:has-text("自动化测试题目")').count() > 0;
    expect(hasQuestion).toBeTruthy();
    await page.screenshot({ path: 'test-results/03-add-question.png' });
  });

test('04 - 添加多选题测试', async ({ page }) => {
    await page.click('button[data-page="questions"]');
    await page.waitForLoadState('networkidle');
    await page.click('button:has-text("添加题目")');
    
    await expect(page.locator('#modal')).toBeVisible();
    
    await page.selectOption('select[name="type"]', 'multiple');
    await page.selectOption('select[name="level"]', 'B');
    await page.fill('textarea[name="question"]', '自动化测试多选题：以下哪些是偶数？');
    await page.fill('textarea[name="options"]', '{"A":"1","B":"2","C":"3","D":"4"}');
    await page.fill('input[name="answer"]', 'BD');
    await page.fill('input[name="score"]', '15');
    
    await page.click('button[type="submit"]:has-text("保存")');
    await page.waitForSelector('#modal', { state: 'hidden', timeout: 5000 });
    
    await page.waitForResponse(resp => resp.url().includes('/api/questions'));
    await page.reload();
    await page.waitForSelector('.question-item', { timeout: 5000 });
    
    const hasQuestion = await page.locator('.question-item:has-text("自动化测试多选题")').count() > 0;
    expect(hasQuestion).toBeTruthy();
  });

test('05 - 添加判断题测试', async ({ page }) => {
    await page.click('button[data-page="questions"]');
    await page.waitForLoadState('networkidle');
    await page.click('button:has-text("添加题目")');
    
    await expect(page.locator('#modal')).toBeVisible();
    
    await page.selectOption('select[name="type"]', 'truefalse');
    await page.selectOption('select[name="level"]', 'C');
    await page.fill('textarea[name="question"]', '自动化测试判断题：地球是圆的');
    await page.fill('input[name="answer"]', 'true');
    await page.fill('input[name="score"]', '5');
    
    await page.click('button[type="submit"]:has-text("保存")');
    await page.waitForSelector('#modal', { state: 'hidden', timeout: 5000 });
    
    await page.waitForResponse(resp => resp.url().includes('/api/questions'));
    await page.reload();
    await page.waitForSelector('.question-item', { timeout: 5000 });
    
    const hasQuestion = await page.locator('.question-item:has-text("自动化测试判断题")').count() > 0;
    expect(hasQuestion).toBeTruthy();
  });

  test('06 - 题目级别筛选测试', async ({ page }) => {
    await page.click('button[data-page="questions"]');
    await page.waitForSelector('.question-item', { timeout: 5000 });
    
    const allCount = await page.locator('.level-tab[data-level=""]').getAttribute('class');
    
    await page.click('.level-tab[data-level="A"]');
    await page.waitForTimeout(500);
    
    const aLevelItems = await page.locator('.question-item:has(.level-badge:has-text("A级"))').count();
    
    await page.click('.level-tab[data-level="B"]');
    await page.waitForTimeout(500);
    
    await page.click('.level-tab[data-level="C"]');
    await page.waitForTimeout(500);
    
    await page.click('.level-tab[data-level=""]');
    await page.waitForTimeout(500);
    
    await page.screenshot({ path: 'test-results/06-level-filter.png' });
  });

  test('07 - 创建考试测试', async ({ page }) => {
    await page.click('button[data-page="exams"]');
    await page.click('button:has-text("创建考试")');
    
    await expect(page.locator('#modal')).toBeVisible();
    
    await page.fill('input[name="title"]', '自动化测试考试');
    await page.fill('input[name="duration"]', '30');
    
    await page.click('.question-check:first-of-type');
    await page.waitForTimeout(300);
    
    const checkboxes = await page.locator('.question-check').all();
    const checkCount = Math.min(checkboxes.length, 3);
    for (let i = 0; i < checkCount; i++) {
      await checkboxes[i].check();
    }
    
    await page.click('button[type="submit"]:has-text("创建考试")');
    
    page.on('dialog', async dialog => {
      await dialog.accept();
    });
    
    await page.waitForSelector('#modal', { state: 'hidden', timeout: 10000 });
    
    await page.click('button[data-page="exams"]');
    await expect(page.locator('.exam-item:has-text("自动化测试考试")')).toBeVisible({ timeout: 5000 });
    await page.screenshot({ path: 'test-results/07-create-exam.png' });
  });

  test('08 - 参加考试完整流程', async ({ page }) => {
    await page.click('button[data-page="exams"]');
    await page.waitForSelector('.exam-item', { timeout: 5000 });
    
    const examItems = await page.locator('.exam-item').count();
    expect(examItems).toBeGreaterThan(0);
    
    await page.click('.exam-item:first-child button:has-text("参加考试")');
    
    await expect(page.locator('#examTitle')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#timer')).toBeVisible();
    await expect(page.locator('#examForm')).toBeVisible();
    
    await page.fill('#studentName', '测试学生');
    await page.fill('#studentId', 'TEST001');
    
    const radioInputs = await page.locator('input[type="radio"][name^="q_"]').all();
    for (const radio of radioInputs) {
      await radio.check();
      break;
    }
    
    const checkboxInputs = await page.locator('input[type="checkbox"][name^="q_"]').all();
    for (const checkbox of checkboxInputs) {
      await checkbox.check();
    }
    
    const textInputs = await page.locator('input[type="text"][name^="q_"]').all();
    for (const textInput of textInputs) {
      await textInput.fill('测试答案');
    }
    
    await page.screenshot({ path: 'test-results/08-taking-exam.png' });
    
    await page.click('button[type="submit"]:has-text("提交试卷")');
    
    await expect(page.locator('.result-summary')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('.result-summary')).toContainText('考试完成');
    
    await page.screenshot({ path: 'test-results/08-exam-result.png' });
  });

  test('09 - 成绩查询测试', async ({ page }) => {
    await page.click('button[data-page="results"]');
    
    await expect(page.locator('#resultsList')).toBeVisible();
    
    const resultRows = await page.locator('.result-row').count();
    expect(resultRows).toBeGreaterThan(0);
    
    await page.screenshot({ path: 'test-results/09-results-list.png' });
  });

  test('10 - 查看成绩详情', async ({ page }) => {
    await page.click('button[data-page="results"]');
    await page.waitForSelector('.result-row', { timeout: 5000 });
    
    await page.click('.result-row:first-child button:has-text("查看")');
    
    await expect(page.locator('.result-summary')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#examTitle')).toContainText('成绩详情');
    
    await page.click('button:has-text("展开详细答案")');
    await page.waitForSelector('#resultDetails', { state: 'visible' });
    
    await page.screenshot({ path: 'test-results/10-result-detail.png' });
  });

  test('11 - 导出题库测试', async ({ page }) => {
    await page.click('button[data-page="questions"]');
    await page.waitForSelector('.toolbar', { timeout: 5000 });
    
    const [jsonDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('button:has-text("导出JSON")')
    ]);
    
    expect(jsonDownload).toBeDefined();
    const jsonPath = await jsonDownload.path();
    expect(jsonPath).toBeTruthy();
  });

  test('12 - 删除题目测试', async ({ page }) => {
    await page.click('button[data-page="questions"]');
    await page.waitForSelector('.question-item', { timeout: 5000 });
    
    const initialCount = await page.locator('.question-item').count();
    
    if (initialCount > 0) {
      page.once('dialog', async dialog => {
        await dialog.accept();
      });
      
      const firstDeleteBtn = page.locator('.question-item').first().locator('button:has-text("删除")');
      await firstDeleteBtn.click();
      
      await page.waitForResponse(resp => resp.url().includes('/api/questions') && resp.request().method() === 'DELETE');
      await page.waitForTimeout(1500);
      
      await page.reload();
      await page.waitForSelector('.question-item', { timeout: 5000 });
      
      const newCount = await page.locator('.question-item').count();
      expect(newCount).toBeLessThan(initialCount);
    }
    
    await page.screenshot({ path: 'test-results/12-delete-question.png' });
  });

  test('13 - 模态框打开关闭测试', async ({ page }) => {
    await page.click('button[data-page="questions"]');
    await page.click('button:has-text("添加题目")');
    
    await expect(page.locator('#modal')).toBeVisible();
    await expect(page.locator('.modal-content')).toBeVisible();
    
    await page.click('.close');
    
    await expect(page.locator('#modal')).toBeHidden();
  });

  test('14 - 计时器测试', async ({ page }) => {
    await page.click('button[data-page="exams"]');
    await page.waitForSelector('.exam-item', { timeout: 5000 });
    
    await page.click('.exam-item:first-child button:has-text("参加考试")');
    await page.waitForSelector('#timer', { timeout: 5000 });
    
    const initialTime = await page.locator('#timer').textContent();
    
    await page.waitForTimeout(2000);
    
    const laterTime = await page.locator('#timer').textContent();
    
    expect(initialTime).not.toEqual(laterTime);
  });

  test('15 - 完整用户流程', async ({ page }) => {
    await page.click('button[data-page="questions"]');
    await page.waitForSelector('.question-item', { timeout: 5000 });
    await page.screenshot({ path: 'test-results/15-step1-questions.png' });
    
    await page.click('button[data-page="exams"]');
    await page.waitForSelector('.exam-item', { timeout: 5000 });
    await page.screenshot({ path: 'test-results/15-step2-exams.png' });
    
    await page.click('.exam-item:first-child button:has-text("参加考试")');
    await page.waitForSelector('#examForm', { timeout: 5000 });
    
    await page.fill('#studentName', '完整流程测试用户');
    await page.fill('#studentId', 'FULLTEST001');
    
    const radios = await page.locator('input[type="radio"][name^="q_"]').all();
    for (let i = 0; i < Math.min(radios.length, 5); i++) {
      await radios[i].click();
      if (i < radios.length - 1) {
        break;
      }
    }
    
    await page.click('button[type="submit"]:has-text("提交试卷")');
    await page.waitForSelector('.result-summary', { timeout: 10000 });
    await page.screenshot({ path: 'test-results/15-step3-result.png' });
    
    await page.reload();
    await page.click('button[data-page="results"]');
    await page.waitForSelector('.result-row', { timeout: 5000 });
    
    const hasResult = await page.locator('.result-row:has-text("完整流程测试用户")').count() > 0;
    expect(hasResult).toBeTruthy();
    await page.screenshot({ path: 'test-results/15-step4-results.png' });
  });
});