# Puppeteer AI

通过AI控制Puppeteer浏览器的自动化工具，支持自然语言和结构化命令两种方式。

## 功能特性

- 🤖 **AI解析指令** - 使用百度千帆AI将自然语言转换为浏览器操作
- 🌐 **远程浏览器** - 通过WebSocket连接远程无头浏览器
- 📝 **双模式支持** - 同时提供HTTP API和SDK两种使用方式
- 🔧 **丰富的操作** - 支持导航、点击、输入、截图、获取数据等
- 📊 **实时进度** - 流式响应实时显示执行进度
- 🛠️ **调试工具** - 内置可视化调试界面

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

复制 `.env.example` 为 `.env`：

```bash
cp .env.example .env
```

编辑 `.env` 文件：

```env
# 百度千帆AI配置
QIANFAN_API_KEY=your_api_key

# 浏览器WebSocket端点
BROWSER_WS_ENDPOINT=ws://localhost:9222

# HTTP服务端口
SERVER_PORT=3000
```

### 3. 启动Chrome调试模式

```bash
# Windows
chrome.exe --remote-debugging-port=9222

# macOS
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome --remote-debugging-port=9222

# Linux
google-chrome --remote-debugging-port=9222

# 无头模式（无界面）
chrome.exe --headless --remote-debugging-port=9222
```

### 4. 启动服务

```bash
npm run start
```

### 5. 使用调试工具

用浏览器打开项目根目录下的 `debug.html` 文件，即可使用可视化调试工具。

## 使用方式

### 方式一：SDK调用

```typescript
import { PuppeteerAI } from 'puppeteer-ai';

const ai = new PuppeteerAI({
  browser: { wsEndpoint: 'ws://localhost:9222' },
  qianfan: { apiKey: 'your_api_key' }
});

await ai.init();

// 自然语言指令
const result = await ai.execute('打开百度搜索Puppeteer');

// 结构化操作
await ai.execute([
  { type: 'navigate', url: 'https://baidu.com' },
  { type: 'type', selector: '#kw', text: 'Puppeteer' },
  { type: 'click', selector: '#su' },
  { type: 'screenshot' }
]);
```

### 方式二：HTTP API

#### 普通请求

```bash
# 自然语言指令
curl -X POST http://localhost:3000/api/execute \
  -H "Content-Type: application/json" \
  -d '{"command": "打开百度搜索Puppeteer"}'

# 结构化操作
curl -X POST http://localhost:3000/api/execute \
  -H "Content-Type: application/json" \
  -d '{"actions": [{"type": "navigate", "url": "https://github.com"}, {"type": "screenshot"}]}'
```

#### 流式请求（带实时进度）

```bash
curl -N -X POST http://localhost:3000/api/execute \
  -H "Content-Type: application/json" \
  -H "Accept: text/event-stream" \
  -d '{"command": "打开百度搜索Puppeteer"}'
```

响应示例：

```
data: {"type":"start","message":"开始处理请求"}
data: {"type":"step","message":"正在获取页面信息..."}
data: {"type":"step","message":"正在调用AI解析命令..."}
data: {"type":"step","message":"AI解析完成，将执行 3 个操作"}
data: {"type":"step","message":"执行第 1/3 个操作: navigate","step":1,"totalSteps":3}
data: {"type":"step","message":"执行第 2/3 个操作: wait","step":2,"totalSteps":3}
data: {"type":"step","message":"执行第 3/3 个操作: screenshot","step":3,"totalSteps":3}
data: {"type":"complete","message":"执行完成: 3/3 成功"}
data: {"type":"result","success":true,"results":[...],"executionTime":1234}
```

## API接口

### POST /api/execute

执行浏览器操作。

**请求体：**

```json
{
  "command": "自然语言指令"
}
```

或结构化操作：

```json
{
  "actions": [
    { "type": "navigate", "url": "https://example.com" }
  ]
}
```

**响应：**

```json
{
  "success": true,
  "results": [
    { "success": true, "data": { "url": "https://example.com", "title": "Example" } }
  ],
  "executionTime": 1234
}
```

### POST /api/auto

自动化执行 - 访问网站并让AI决定下一步操作。

**请求体：**

```json
{
  "url": "https://www.baidu.com",
  "command": "获取页面标题"
}
```

### POST /api/navigate

导航到指定URL并获取页面内容。

**请求体：**

```json
{
  "url": "https://example.com",
  "waitUntil": "networkidle2"
}
```

### GET /api/html

获取当前页面HTML内容。

### GET /api/screenshot

截取当前页面。

**参数：**
- `selector` - 元素选择器（可选）
- `fullPage` - 是否截取整个页面（可选）

### GET /api/page/info

获取当前页面信息（URL、标题）。

### POST /api/clear-context

清除AI对话上下文。

### POST /api/browser/reconnect

重新连接浏览器。

### GET /health

健康检查。

**响应：**

```json
{
  "status": "ok",
  "browser": { "connected": true },
  "timestamp": "2024-01-01T00:00:00.000Z"
}
```

## 支持的操作类型

| 操作 | 说明 | 参数 |
|------|------|------|
| `navigate` | 导航到URL | `url` |
| `click` | 点击元素 | `selector` |
| `type` | 输入文本 | `selector`, `text`, `delay?` |
| `screenshot` | 截图 | `selector?`, `fullPage?` |
| `getText` | 获取文本 | `selector?` |
| `getAttribute` | 获取属性 | `selector`, `attribute` |
| `wait` | 等待元素 | `selector?`, `timeout?`, `waitFor?` |
| `scroll` | 滚动页面 | `direction`, `distance?` |
| `hover` | 鼠标悬停 | `selector` |
| `select` | 选择下拉框 | `selector`, `value` |
| `evaluate` | 执行JS | `script` |
| `getUrl` | 获取当前URL | - |
| `getTitle` | 获取页面标题 | - |
| `getElements` | 获取多个元素 | `selector`, `limit?` |
| `goBack` | 后退 | - |
| `goForward` | 前进 | - |
| `refresh` | 刷新页面 | - |

## SDK快捷方法

```typescript
// 导航
await ai.navigate('https://example.com');

// 点击
await ai.click('#button');

// 输入
await ai.type('#input', 'hello', 50);  // 50ms延迟

// 截图
await ai.screenshot();
await ai.screenshot('#element');  // 元素截图
await ai.screenshot(undefined, true);  // 全页截图

// 获取文本
await ai.getText('#content');
await ai.getText();  // 获取body文本

// 等待
await ai.wait('.loading');
await ai.wait(undefined, 5000);  // 等待5秒

// 滚动
await ai.scroll('down', 500);

// 获取URL/标题
const url = await ai.getUrl();
const title = await ai.getTitle();

// 执行JS
await ai.evaluate('return document.title');

// 获取元素
const elements = await ai.getElements('a', 10);

// 保持上下文的多轮对话
ai.clearContext();
await ai.execute('打开百度', { keepContext: true });
await ai.execute('搜索Puppeteer', { keepContext: true });
```

## 开发

```bash
# 开发模式（热重载）
npm run dev

# 编译
npm run build

# 运行示例
npm run test

# 测试进度显示
npm run test:progress
```

## 项目结构

```
src/
├── index.ts                # SDK入口
├── progress.ts             # 进度事件管理
├── types/
│   └── index.ts            # 类型定义
├── browser/
│   └── connection.ts       # 浏览器连接管理
├── ai/
│   ├── qianfan.ts          # 百度千帆AI客户端
│   └── prompt.ts           # AI提示词模板
├── executor/
│   └── action-executor.ts  # 操作执行器
└── server/
    └── http-server.ts      # HTTP API服务

examples/
├── test.ts                 # SDK示例
└── progress-test.ts        # 进度测试

debug.html                  # 可视化调试工具
```

## 常见问题

### 浏览器连接失败

确保Chrome以调试模式启动：
```bash
chrome.exe --remote-debugging-port=9222
```

检查端口是否被占用：
```bash
# Windows
netstat -ano | findstr 9222

# Linux/Mac
lsof -i :9222
```

### AI调用超时

检查 `.env` 中的 `QIANFAN_API_KEY` 是否正确配置。

### 页面操作失败

确保目标页面已加载完成，可以使用 `wait` 操作等待元素出现。

## License

MIT
