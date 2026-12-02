# 第 1 周周二、周三知识点总结

> 对应学习计划：周二"用 TS 脚本非流式调用模型"，周三"改为流式输出，打印每次调用的 token 用量"。
> 对应脚本：`scripts/week1-tue.ts`（非流式）、`scripts/week1-wed.ts`（流式）。

---

## 一、本周做了什么

| 天 | 目标 | 脚本 | 核心收获 |
| --- | --- | --- | --- |
| 周二 | 非流式调用，拿到完整回复和 usage | `week1-tue.ts` | 一次请求、一次返回，结构清晰 |
| 周三 | 流式调用，边生成边打印，最后打印 usage | `week1-wed.ts` | 响应是一连串数据块，需要自己拼装 |

两个脚本都调用的是 OpenAI 兼容接口（本次实际使用 DeepSeek 平台的 `deepseek-flash` 模型）。只要换掉 `LLM_BASE_URL` 和 `LLM_MODEL`，同一份代码就能调用其他兼容平台。

---

## 二、运行环境与配置（周二打下的基础）

### 1. 环境变量放在 `.env.local`

```
LLM_API_KEY=你的密钥
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini
LLM_PROXY=http://127.0.0.1:10808   # 可选
```

- **API Key 不写进代码**：代码会被提交到仓库、分享给别人，写死密钥容易泄露。
- `.env.local` 已在 `.gitignore` 中，不会被提交。
- 运行时用 `--env-file` 把它注入到 `process.env`：

```bash
node --env-file=.env.local --experimental-strip-types scripts/week1-tue.ts
```

### 2. 为什么用 `undici` 而不是内置 `fetch`

- Node 内置的 `fetch` **不会自动使用系统代理**。
- 因此需要显式创建 `ProxyAgent`，通过 `dispatcher` 参数传入：

```ts
import { ProxyAgent, fetch as undiciFetch } from "undici";

const dispatcher = proxy ? new ProxyAgent(proxy) : undefined;
await undiciFetch(url, { dispatcher, ... });
```

- 没有配置 `LLM_PROXY` 时，`dispatcher` 为 `undefined`，走普通直连。

### 3. `--experimental-strip-types`

- 需要 **Node 22.6+**。
- 它只是把 TypeScript 的类型标注删掉再运行，**不做类型检查**。
- 因此 `type`、`as`、`?` 等写法都可以用，但 `enum` 等需要编译的语法不支持。
- 运行时可能看到 `MODULE_TYPELESS_PACKAGE_JSON` 的警告，这只是提示 `package.json` 没有声明 `"type": "module"`，不影响运行。

---

## 三、第二天：非流式调用

### 1. 请求体的主要字段

```ts
body: JSON.stringify({
  model,                // 使用的模型名
  messages: [           // 对话历史，按角色排列
    { role: "system", content: "你是一个简洁的助手。" },
    { role: "user", content: "用一句话解释什么是 token。" },
  ],
  temperature: 0.7,     // 随机性，越高越多样
  max_tokens: 200,      // 最多输出多少 token
  stream: false,        // 非流式：一次性返回完整结果
}),
```

| 字段 | 作用 |
| --- | --- |
| `system` 消息 | 设定助手的角色和风格，通常只放一条，对整段对话生效 |
| `user` 消息 | 用户的实际输入 |
| `temperature` | 采样随机性，参见 `sampling-params.md` |
| `max_tokens` | 只限制输出长度，不影响输入 |

### 2. 响应体的主要字段

```json
{
  "model": "deepseek-flash",
  "choices": [
    {
      "message": { "role": "assistant", "content": "Token 是……" },
      "finish_reason": "stop"
    }
  ],
  "usage": {
    "prompt_tokens": 17,
    "completion_tokens": 17,
    "total_tokens": 34
  }
}
```

- **`choices[0].message.content`**：完整的回复文本。
- **`finish_reason`**：`stop` 表示模型自然结束；`length` 表示因为达到 `max_tokens` 被截断。
- **`usage`**：本次调用的 token 消耗，是**最准确的统计来源**。
- **`model`**：服务端实际使用的模型名，可能和请求里的写法略有不同。

### 3. 错误处理

```ts
if (!res.ok) {
  throw new Error(`HTTP ${res.status}: ${await res.text()}`);
}
```

HTTP 状态码不是 2xx 时，直接把状态码和服务端返回的错误信息抛出来。

### 4. 本次观察到的 token 数

- 输入消息是 `你是一个简洁的助手。` 加上 `用一句话解释什么是 token。`，合计约 24 个字符（其中 `token` 是英文单词）。
- `prompt_tokens` 为 17，比字符数少，但也不是一字一 token，说明常见词和标点会被合并，同时还有 system 消息和对话格式本身的开销。
- `completion_tokens` 为 17，对应一句较短的回答。

---

## 四、第三天：流式输出

### 1. 流式和非流式的区别

| 对比 | 非流式（周二） | 流式（周三） |
| --- | --- | --- |
| 请求 | `stream: false` | `stream: true` |
| 返回形式 | 一个完整的 JSON | 一连串 `data: {...}` 事件 |
| 文字字段 | `choices[0].message.content` | 每个事件里是 `choices[0].delta.content` |
| 用户体验 | 等全部生成完才显示 | 边生成边显示，首字更快 |
| usage | 在响应里直接给出 | 只在最后一个事件里给出（需要 `stream_options`） |

**关键点**：流式里每个事件的字段名是 `delta`，只包含**新增的一小段**，而不是完整回复。要自己把它们拼起来。

### 2. 请求里需要加的两个参数

```ts
stream: true,
stream_options: { include_usage: true },  // 让最后一个事件带上 usage
```

### 3. SSE（Server-Sent Events）格式

服务端按下面的格式发送数据：

```
data: {"choices":[{"delta":{"content":"Token"}}],"usage":null}

data: {"choices":[{"delta":{"content":"是"}}],"usage":null}

data: {"choices":[],"usage":{"prompt_tokens":17,"completion_tokens":19,"total_tokens":36}}

data: [DONE]
```

- 每个事件以 `data: ` 开头，后面跟一段 JSON。
- 两个事件之间有一个**空行**。
- 最后用 `data: [DONE]` 表示结束。

### 4. 读取响应流

```ts
let buffer = "";
const decoder = new TextDecoder();   // 只建一次

for await (const chunk of res.body!) {
  buffer += decoder.decode(chunk, { stream: true });

  const lines = buffer.split("\n");
  buffer = lines.pop() ?? "";        // 最后一段可能不完整，留到下一轮

  for (const line of lines) {
    const trimmed = line.replace(/\r$/, "");
    if (!trimmed.startsWith("data: ")) continue;  // 跳过空行

    const text = trimmed.slice(6);
    if (text === "[DONE]") break;

    const data = JSON.parse(text) as StreamChunk;
    // ...
  }
}
```

#### 为什么要 `buffer`

网络数据块的边界和 SSE 的行边界**没有对齐**。一个块的末尾可能只有半行，剩下的要等下一个块。`buffer` 保存未完成的部分，等后面的数据到了再一起处理。`lines.pop()` 取出的总是最后一段：如果以 `\n` 结尾，它是空字符串，没有影响；否则它就是未完成的半行，留给下一轮。

#### 为什么 `TextDecoder` 要放在循环外

中文在 UTF-8 中一个字占 3 个字节，可能被切到两个数据块里。`decoder.decode(chunk, { stream: true })` 会把不完整的字节保留下来，等下一个块来拼。如果每次都 `new TextDecoder()`，前半个字会被丢弃或变成乱码。

#### 为什么要跳过空行

SSE 用空行分隔两个事件。如果直接对空行 `JSON.parse`，会报 `Unexpected end of JSON input`。这是我们第一次运行时遇到的报错。

#### 行尾的 `\r`

有些服务端使用 `\r\n` 作为换行，所以要先去掉行尾的 `\r` 再判断前缀。

### 5. 解析事件，打印文字

```ts
const content = data.choices[0]?.delta?.content;
if (content) {
  process.stdout.write(content);
}
```

- **`process.stdout.write`** 不会自动加换行，适合逐段拼接输出；`console.log` 每次都会换行，会把文字拆成很多行。
- **可选链 `?.`**：最后一个 usage 事件里 `choices` 可能是空数组，`data.choices[0]` 为 `undefined`，直接访问 `.delta` 会报错。

### 6. 打印 usage

```ts
if (data.usage) {
  console.log();
  console.log("模型:", data.model);
  console.log("finish_reason:", data.choices[0]?.finish_reason);
  console.log("token 用量:", data.usage);
}
```

- 不同平台的 usage 位置可能不同。本次 DeepSeek 的做法是：最后一个带内容的事件里，`finish_reason: "stop"` 和 `usage` 同时出现。
- 所以判断应该基于 `data.usage` 是否存在，而不是基于某个固定位置。

---

## 五、本周的两次 token 统计对比

| 项目 | 周二（非流式） | 周三（流式，一次运行） |
| --- | --- | --- |
| prompt_tokens | 17 | 17 |
| completion_tokens | 17 | 19 |
| total_tokens | 34 | 36 |

- **输入 token 相同**：消息内容没变，分词结果也一样。
- **输出 token 不同**：`temperature=0.7` 让模型的措辞有随机性，每次回答长度会波动。
- **流式和非流式的计费逻辑一样**：流式不会多消耗 token，变化来自模型输出本身。

验证方法：把 `temperature` 改成 `0`，连续运行几次，观察 `completion_tokens` 是否更稳定（注意：`temperature=0` 也不保证完全一致）。

---

## 六、本周踩过的坑

| 问题 | 现象 | 原因 | 解决 |
| --- | --- | --- | --- |
| 中文乱码 | 文字偶尔出现 `�` | 每个块都新建 `TextDecoder`，多字节字符被切断 | 解码器放到循环外，并用 `{ stream: true }` |
| JSON 解析失败 | `Unexpected end of JSON input` | 空行被当成 `data:` 行解析 | 先判断 `startsWith("data: ")` |
| 访问 `undefined` 报错 | `Cannot read properties of undefined` | usage 事件的 `choices` 为空数组 | 使用可选链 `?.` |
| 文字被拆成很多行 | 每段都换行 | `console.log` 自动换行 | 使用 `process.stdout.write` |
| 数据丢失或截断 | JSON 不完整 | 没有处理跨块的半行 | 使用 `buffer` 暂存未完成的行 |

---

## 七、自检题

合上文档后回答，答不上来就回到对应章节。

1. 请求里的 `system` 和 `user` 消息各起什么作用？
2. 为什么 API Key 要放在 `.env.local`，而不是直接写在代码里？
3. `finish_reason: stop` 和 `length` 分别表示什么？
4. 非流式和流式，用户体验上最大的区别是什么？
5. 流式事件中的 `delta` 和非流式的 `message` 有什么区别？
6. 为什么 `TextDecoder` 要放在循环外面？
7. `buffer` 中的 `lines.pop()` 取出的是什么？如果它不是空字符串，说明了什么？
8. 为什么 usage 的判断要用 `if (data.usage)`，而不是假设它在某个固定位置？
9. 为什么流式里 `completion_tokens` 每次可能不一样，而 `prompt_tokens` 一样？

---

## 八、下一步

- 把 `temperature` 改成 0，连续运行，观察 `completion_tokens` 的变化。
- 尝试把 `max_tokens` 改成 5，观察 `finish_reason` 变成 `length`。
- 按学习计划，周四要整理"适合 / 不适合用 AI"的场景清单。
