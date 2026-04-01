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
  });

  test('02 - 导航切换测试', async ({ page }) => {
    await page.click('button[data-page="questions"]');
    await expect(page.locator('#page-questions')).toBeVisible();

    await page.click('button[data-page="favorites"]');
    await expect(page.locator('#page-favorites')).toBeVisible();

    await page.click('button[data-page="exams"]');
    await expect(page.locator('#page-exams')).toBeVisible();

    await page.click('button[data-page="practice"]');
    await expect(page.locator('#page-practice')).toBeVisible();

    await page.click('button[data-page="results"]');
    await expect(page.locator('#page-results')).toBeVisible();

    await page.click('button[data-page="dashboard"]');
    await expect(page.locator('#page-dashboard')).toBeVisible();
  });

  test('03 - 收藏功能测试', async ({ page }) => {
    await page.click('button[data-page="questions"]');
    await page.waitForSelector('.question-item', { timeout: 5000 });
    
    const firstQuestion = page.locator('.question-item').first();
    await firstQuestion.scrollIntoViewIfNeeded();
    
    const firstFavoriteBtn = firstQuestion.locator('.favorite-btn');
    const initialText = await firstFavoriteBtn.textContent();
    
    await firstFavoriteBtn.click();
    await page.waitForTimeout(800);
    
    const newText = await firstFavoriteBtn.textContent();
    expect(newText).not.toBe(initialText);
    
    await page.click('button[data-page="favorites"]');
    await page.waitForTimeout(1000);
    
    const favoriteItems = await page.locator('.favorite-item').count();
    
    if (favoriteItems > 0) {
      const firstUnfavoriteBtn = page.locator('.favorite-item .favorite-btn').first();
      await firstUnfavoriteBtn.click();
      await page.waitForTimeout(800);
    }
  });

  test('04 - 随机练习页面显示测试', async ({ page }) => {
    await page.click('button[data-page="practice"]');
    
    await expect(page.locator('.practice-selector')).toBeVisible();
    await expect(page.locator('.level-card:has-text("A级练习")')).toBeVisible();
    await expect(page.locator('.level-card:has-text("B级练习")')).toBeVisible();
    await expect(page.locator('.level-card:has-text("C级练习")')).toBeVisible();
  });

  test('04 - A级随机练习完整流程', async ({ page }) => {
    await page.click('button[data-page="practice"]');
    await page.click('.level-card:has-text("A级练习")');
    
    await page.waitForSelector('#practiceForm', { timeout: 10000 });
    
    const timerText = await page.locator('#timer').textContent();
    expect(timerText).toContain('40:00');
    
    await page.fill('#studentName', 'A级练习测试用户');
    await page.fill('#studentId', 'PRACTICE_A001');
    
    const questionCards = await page.locator('.question-card').all();
    for (const card of questionCards) {
      const optionLabels = await card.locator('.option-label').all();
      if (optionLabels.length > 0) {
        await optionLabels[0].click();
        continue;
      }
      const textInput = await card.locator('.fill-input').all();
      if (textInput.length > 0) {
        await textInput[0].fill('测试答案');
      }
    }
    
    await page.click('button[type="submit"]:has-text("提交练习")');
    await page.waitForSelector('.result-summary', { timeout: 20000 });
    await expect(page.locator('.result-summary')).toContainText('练习完成');
  });

  test('05 - 题目级别筛选测试', async ({ page }) => {
    await page.click('button[data-page="questions"]');
    await page.waitForSelector('.question-item', { timeout: 5000 });
    
    await page.click('.level-tab[data-level="A"]');
    await page.waitForTimeout(300);
    await page.click('.level-tab[data-level="B"]');
    await page.waitForTimeout(300);
    await page.click('.level-tab[data-level="C"]');
    await page.waitForTimeout(300);
    await page.click('.level-tab[data-level=""]');
  });

  test('06 - 创建考试测试', async ({ page }) => {
    await page.click('button[data-page="exams"]');
    await page.click('button:has-text("创建考试")');
    
    await expect(page.locator('#modal')).toBeVisible();
    
    await page.fill('input[name="title"]', '自动化测试考试');
    await page.fill('input[name="duration"]', '30');
    
    const checkboxes = await page.locator('.question-check').all();
    for (let i = 0; i < Math.min(checkboxes.length, 3); i++) {
      await checkboxes[i].check();
    }
    
    await page.click('button[type="submit"]:has-text("创建考试")');
    await page.waitForSelector('#modal', { state: 'hidden', timeout: 10000 });
    
    await page.click('button[data-page="exams"]');
    await expect(page.locator('.exam-item:has-text("自动化测试考试")').first()).toBeVisible({ timeout: 5000 });
  });

  test('07 - 参加考试完整流程', async ({ page }) => {
    await page.click('button[data-page="exams"]');
    await page.waitForSelector('.exam-item', { timeout: 5000 });
    
    await page.click('.exam-item:first-child button:has-text("参加考试")');
    
    await expect(page.locator('#examTitle')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#timer')).toBeVisible();
    await expect(page.locator('#examForm')).toBeVisible();
    
    await page.fill('#studentName', '考试测试学生');
    await page.fill('#studentId', 'EXAM001');
    
    const questionCards = await page.locator('.question-card').all();
    for (const card of questionCards) {
      const optionLabels = await card.locator('.option-label').all();
      if (optionLabels.length > 0) {
        await optionLabels[0].click();
      }
    }
    
    await page.click('button[type="submit"]:has-text("提交试卷")');
    await expect(page.locator('.result-summary')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('.result-summary')).toContainText('考试完成');
  });

  test('08 - 成绩查询测试', async ({ page }) => {
    await page.click('button[data-page="results"]');
    await expect(page.locator('#resultsList')).toBeVisible();
    
    const resultRows = await page.locator('.result-row').count();
    expect(resultRows).toBeGreaterThan(0);
  });

  test('09 - 查看成绩详情', async ({ page }) => {
    await page.click('button[data-page="results"]');
    await page.waitForSelector('.result-row', { timeout: 5000 });
    
    await page.click('.result-row:first-child button:has-text("查看")');
    await expect(page.locator('.result-summary')).toBeVisible({ timeout: 5000 });
  });

  test('10 - 导出题库JSON测试', async ({ page }) => {
    await page.click('button[data-page="questions"]');
    await page.waitForSelector('.toolbar', { timeout: 5000 });
    
    const [jsonDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('button:has-text("导出JSON")')
    ]);
    
    expect(jsonDownload).toBeDefined();
  });

  test('11 - 导出题库Excel测试', async ({ page }) => {
    await page.click('button[data-page="questions"]');
    await page.waitForSelector('.toolbar', { timeout: 5000 });
    
    const [excelDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.click('button:has-text("导出Excel")')
    ]);
    
    expect(excelDownload).toBeDefined();
  });

  test('12 - 模态框打开关闭测试', async ({ page }) => {
    await page.click('button[data-page="questions"]');
    await page.click('button:has-text("添加题目")');
    
    await expect(page.locator('#modal')).toBeVisible();
    
    await page.click('.close');
    await expect(page.locator('#modal')).toBeHidden();
  });

  test('13 - 计时器倒计时测试', async ({ page }) => {
    await page.click('button[data-page="practice"]');
    await page.click('.level-card:has-text("A级练习")');
    
    await page.waitForSelector('#timer', { timeout: 10000 });
    
    const initialTime = await page.locator('#timer').textContent();
    await page.waitForTimeout(3000);
    const laterTime = await page.locator('#timer').textContent();
    
    expect(initialTime).not.toEqual(laterTime);
  });

  test('14 - API随机题目测试', async ({ page }) => {
    const response = await page.request.get('http://localhost:3000/api/practice/A?count=10');
    expect(response.status()).toBe(200);
    
    const data = await response.json();
    expect(data.questions).toBeDefined();
    expect(data.questions.length).toBeLessThanOrEqual(10);
    expect(data.level).toBe('A');
  });

  test('15 - API练习提交测试', async ({ page }) => {
    const practiceRes = await page.request.get('http://localhost:3000/api/practice/B?count=5');
    const practiceData = await practiceRes.json();
    
    const questionIds = practiceData.questions.map(q => q.id);
    const answers = {};
    practiceData.questions.forEach(q => {
      if (q.type === 'single') {
        answers[q.id] = 'A';
      } else if (q.type === 'multiple') {
        answers[q.id] = ['A', 'B'];
      }
    });
    
    const submitRes = await page.request.post('http://localhost:3000/api/practice/submit', {
      headers: { 'Content-Type': 'application/json' },
      data: JSON.stringify({
        level: 'B',
        question_ids: questionIds,
        student_name: 'API测试用户',
        student_id: 'API001',
        answers: answers
      })
    });
    
    expect(submitRes.status()).toBe(200);
    const result = await submitRes.json();
    expect(result.score).toBeDefined();
    expect(result.total_score).toBeDefined();
  });

  test('17 - 收藏页面分页功能测试', async ({ page }) => {
     await page.click('button[data-page="favorites"]');
     await page.waitForTimeout(500);
     
     const paginationBar = page.locator('#favoritePaginationBar');
     await expect(paginationBar).toBeVisible();
     
     await expect(page.locator('#favoritePageInfo')).toBeVisible();
     await expect(page.locator('#favoriteTotalCount')).toBeVisible();
     
     const prevBtn = page.locator('#favoritePrevPage');
     const nextBtn = page.locator('#favoriteNextPage');
     await expect(prevBtn).toBeVisible();
     await expect(nextBtn).toBeVisible();
     
     const pageInput = page.locator('#favoritePageInput');
     await expect(pageInput).toBeVisible();
     
     const favoritesContent = page.locator('.favorites-content');
     await expect(favoritesContent).toBeVisible();
     
     const favoriteList = page.locator('.favorite-list');
     await expect(favoriteList).toBeVisible();
   });

   test('18 - 收藏页面滚动测试', async ({ page }) => {
     await page.click('button[data-page="favorites"]');
     await page.waitForTimeout(500);
     
     const favoritesHeader = page.locator('.favorites-header');
     const headerBox = await favoritesHeader.boundingBox();
     
     const favoritesContent = page.locator('.favorites-content');
     const contentBox = await favoritesContent.boundingBox();
     
     expect(headerBox.y).toBeLessThan(contentBox.y);
     
     await favoritesContent.evaluate(el => {
       el.scrollTop = 100;
     });
     await page.waitForTimeout(300);
     
     const newScrollTop = await favoritesContent.evaluate(el => el.scrollTop);
     expect(newScrollTop).toBe(100);
     
     const headerBoxAfter = await favoritesHeader.boundingBox();
     expect(headerBoxAfter.y).toEqual(headerBox.y);
   });
});

test.describe('收藏页面分页专项测试', () => {
   test('分页栏显示测试', async ({ page }) => {
     await page.goto('/');
     await page.click('button[data-page="favorites"]');
     
     await page.waitForTimeout(1000);
     
     await expect(page.locator('#favoritePaginationBar')).toBeVisible();
     await expect(page.locator('#favoritePageInfo')).toContainText('第');
     await expect(page.locator('#favoriteTotalCount')).toContainText('共');
   });
});