/**
 * HTTP API 使用示例
 *
 * 首先启动服务器:
 *   npm run start
 *
 * 然后运行此脚本或在其他工具(如Postman)中发送请求
 */

const BASE_URL = 'http://localhost:3000';

async function testAPI() {
  console.log('=== HTTP API 测试 ===\n');

  // 1. 健康检查
  console.log('1. 健康检查');
  const health = await fetch(`${BASE_URL}/health`);
  console.log('Health:', await health.json(), '\n');

  // 2. 自然语言指令
  console.log('2. 自然语言指令: 打开百度搜索Puppeteer');
  const naturalResult = await fetch(`${BASE_URL}/api/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      command: '打开百度搜索Puppeteer',
      keepContext: true,
    }),
  });
  console.log('Result:', JSON.stringify(await naturalResult.json(), null, 2), '\n');

  // 等待一下
  await new Promise(r => setTimeout(r, 2000));

  // 3. 结构化操作
  console.log('3. 结构化操作: 截图');
  const structuredResult = await fetch(`${BASE_URL}/api/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      actions: [
        { type: 'screenshot', fullPage: false },
      ],
    }),
  });
  console.log('Result:', JSON.stringify(await structuredResult.json(), null, 2), '\n');

  // 4. 获取页面信息
  console.log('4. 获取页面信息');
  const pageInfo = await fetch(`${BASE_URL}/api/page/info`);
  console.log('Page Info:', await pageInfo.json(), '\n');

  // 5. 截图API
  console.log('5. 直接截图');
  const screenshot = await fetch(`${BASE_URL}/api/screenshot?fullPage=false`);
  console.log('Screenshot result:', JSON.stringify(await screenshot.json(), null, 2), '\n');
}

testAPI().catch(console.error);
