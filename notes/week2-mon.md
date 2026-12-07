# 第 2 周周一：streamText 与 useChat

> 对应学习计划：第 2 周周一「学习 Vercel AI SDK 的 `streamText` 和 `useChat`，写笔记」。
> 建议时间：1–1.5 小时。今天以阅读和理解为主，不需要搭页面。
> 代码块都是**示意**，用来读懂结构。除文末可选实验外，不需要运行，也不要抄进 `src/`。

---

## 0. 今天的目标

学完以后，你应该能用自己的话讲清楚：

1. 聊天应用为什么要分成「页面」和「服务器」两段。
2. 一次发送，数据从页面走到模型，再流回页面，经过了哪几步。
3. 为什么页面上的消息和发给模型的消息格式不一样。
4. `streamText` 和 `useChat` 各自负责什么，常用参数是什么意思。
5. 为什么每次发送都要带上整段历史，它和 token 费用是什么关系。

产出：本笔记第 9 节的四道填空，以及第 10 节的自检题。

---

## 1. 先看全局：一次聊天走过哪几步

```
┌──────────── 浏览器 ────────────┐        ┌──────── 你的服务器（Next.js）────────┐        ┌── 模型 ──┐
│ useChat                        │  POST  │ /api/chat（route 文件）               │  HTTP  │ DeepSeek │
│ 显示消息、收集输入、发请求     │ ─────▶ │ 读取消息 → 调用 streamText            │ ─────▶ │          │
│                                │        │ 带上 API Key，转发给模型              │        │          │
│ 一片一片显示回复           ◀── │ ◀───── │ 把模型的流转成 UI 消息流返回          │ ◀───── │ 片段流   │
└────────────────────────────────┘        └──────────────────────────────────────┘        └──────────┘
```

按时间顺序：

1. 你在输入框打字，按发送。
2. `useChat` 把到目前为止的**全部对话**，POST 给 `/api/chat`。
3. 服务器收到后，用 `streamText` 去请求模型，并带上 API Key。
4. 模型每生成一小段文字，就返回一段。
5. 服务器把这些段落转成 UI 能读的格式，持续返回给浏览器。
6. 浏览器每收到一段，就把它接到同一条助手消息后面，页面上的文字越来越长。

这张图是今天最重要的东西。后面所有知识点，都是在解释图里的某一个箭头或某一个框。

---

## 2. 知识点一：为什么要分两段

### 2.1 第一周的做法

`scripts/week1-wed.ts` 是一个 Node 脚本，它自己完成全部工作：

- 从 `.env.local` 读取 `LLM_API_KEY`
- 直接请求 DeepSeek
- 拼接流式文字
- 打印到终端

脚本只在你自己的电脑上跑，密钥不会被别人看到。

### 2.2 为什么网页不能照搬

网页代码最终会下载到浏览器里运行。如果 `useChat` 所在的代码里有密钥，任何人打开开发者工具都能看到它。

所以要把「拿着密钥去问模型」这件事放到服务器上：

| 部分 | 跑在哪里 | 能看到密钥吗 | 负责什么 |
| --- | --- | --- | --- |
| `useChat` | 浏览器 | 不能 | 界面、输入、显示 |
| `streamText` | 服务器 | 能 | 请求模型、处理流 |

**一条硬规则：`LLM_API_KEY` 只出现在服务器代码里。** 浏览器只知道自己网站的 `/api/chat` 地址。

---

## 3. 知识点二：流式传输——从手写到 SDK

### 3.1 什么是流式

非流式：模型想完整一段话，然后一次返回。用户要等很久才看到东西。

流式：模型想到一点，就先返回一点。用户能边看边等。

第一周的 `week1-wed.ts` 里，流式返回的是一串这样的行：

```
data: {"choices":[{"delta":{"content":"Token"}}]}
data: {"choices":[{"delta":{"content":" 是"}}]}
data: [DONE]
```

每一行叫一个**片段**（chunk）。你要自己：

- 按行切开
- 去掉 `data: ` 前缀
- `JSON.parse`
- 取出 `delta.content` 拼起来

### 3.2 SDK 替你做了什么

| 第一周你手写的 | 这周由谁完成 |
| --- | --- |
| 设置 `stream: true` | 调用 `streamText` 就是流式 |
| 按行切 `data: ` 并解析 JSON | Provider（模型适配层）内部完成 |
| 拼接 `delta.content` | `result.textStream` 直接给你一片一片的文字 |
| 拼成完整回复 | `result.text`（等流结束后才完整） |
| 读取 `usage` | `result.usage` |
| 读取 `finish_reason` | `result.finishReason` |

所以，`streamText` 可以理解为：**把 `week1-wed.ts` 里那段流式处理，收进一个函数里。**

### 3.3 再看一遍 usage 的位置

第一周你要设置 `stream_options: { include_usage: true }`，才能在流的最后拿到 token 用量。这周对应的配置是：

```ts
createOpenAICompatible({ ..., includeUsage: true })
```

含义相同：让服务器在流结束时也返回 token 用量。

---

## 4. 知识点三：两种消息格式

这是最容易混的地方，请慢慢读。

### 4.1 第一种：模型用的消息

第一周你写的 `messages` 就是这种格式：

```json
[
  { "role": "system", "content": "你是一个简洁的助手。" },
  { "role": "user", "content": "什么是 token？" }
]
```

每条只有三样：谁说的（`role`）、说了什么（`content`）、是字符串。模型只需要这些。

### 4.2 第二种：页面用的消息

`useChat` 管理的消息长这样：

```json
[
  {
    "id": "msg_1",
    "role": "user",
    "parts": [{ "type": "text", "text": "什么是 token？" }]
  },
  {
    "id": "msg_2",
    "role": "assistant",
    "parts": [{ "type": "text", "text": "Token 是模型处理文本的最小单位……" }]
  }
]
```

区别有三点：

- **有 `id`**：页面渲染列表时需要唯一标识。
- **文字放在 `parts` 里，而不是 `content`**：`parts` 是数组，可以放多种内容（文字、工具调用、推理过程）。第 4 周做工具调用时会用到。
- **有顺序**：`parts` 的顺序就是模型生成的顺序，页面按这个顺序显示。

### 4.3 两者怎么转换

服务器收到页面格式的消息后，要先转成模型格式，才能交给 `streamText`：

```ts
const modelMessages = await convertToModelMessages(messages);
```

作用是：去掉 `id` 等界面信息，把 `parts` 里的文字收成模型能读的 `content`。

**为什么不让页面直接发模型格式？** 可以，但页面就要自己维护 `id`，还要处理多种内容。让 SDK 统一管界面格式，页面代码会简单很多。

---

## 5. 知识点四：streamText 怎么用

### 5.1 最基本的形状

这是「脚本里调用」的写法，适合在终端里试：

```ts
import { streamText } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

const provider = createOpenAICompatible({
  name: "llm",
  apiKey: process.env.LLM_API_KEY,
  baseURL: process.env.LLM_BASE_URL, // 例如 https://api.deepseek.com/v1
  includeUsage: true,
});

const result = streamText({
  model: provider(process.env.LLM_MODEL!), // 例如 deepseek-flash
  instructions: "你是一个简洁的助手。",
  prompt: "用一句话解释什么是 token。",
  temperature: 0.7,
  maxOutputTokens: 200,
});

for await (const part of result.textStream) {
  process.stdout.write(part);
}

console.log("用量:", await result.usage);
console.log("结束原因:", await result.finishReason);
```

把它和 `week1-wed.ts` 对照读：`model` 对应 `LLM_MODEL`，`instructions` 对应 `system` 消息，`maxOutputTokens` 对应 `max_tokens`，`for await` 对应那个读流的循环。

### 5.2 常用参数

| 参数 | 含义 | 和第一周的关系 |
| --- | --- | --- |
| `model` | 用哪个模型 | 对应 `LLM_MODEL` |
| `instructions` | 系统提示，规定助手的角色和风格 | 对应 `system` 消息 |
| `prompt` | 单次输入（一段字符串） | 适合一问一答 |
| `messages` | 多轮对话的消息列表（模型格式） | 对应 `messages` 数组 |
| `temperature` | 随机性 | 同第一周 |
| `topP` | 核采样，截掉低概率长尾 | 同第一周，官方建议与 `temperature` 二选一 |
| `maxOutputTokens` | 最多输出多少 token | 对应 `max_tokens`，只限制输出 |
| `abortSignal` | 用来取消请求 | 周四「中断」会用到 |
| `maxRetries` | 失败后自动重试几次 | 默认 2，周末做错误处理时再看 |

**`prompt` 和 `messages` 二选一。** 单次问答用 `prompt`，多轮对话用 `messages`。

### 5.3 结果里有什么

| 字段 | 类型 | 含义 |
| --- | --- | --- |
| `textStream` | 流 | 一片一片的文字，给终端或页面用 |
| `text` | Promise | 完整文字，等流结束后才有 |
| `usage` | Promise | `inputTokens`、`outputTokens`、`totalTokens` |
| `finishReason` | Promise | `stop`（正常结束）或 `length`（撞上 `maxOutputTokens`） |

### 5.4 一个容易踩的坑：流只能读一次

`textStream`、`text`、`usage`、`finishReason` 都读的是同一条流。

- 读了 `text` 或 `usage`，流就被消费掉了。
- 之后再把 `result.stream` 返回给浏览器，浏览器拿到的可能是空的。

所以在服务器的 route 里，**只把流交出去，不要先读完再交**。这一点在第 6 节的路由代码里会看到。

### 5.5 服务器里的写法（示意）

这是 `src/app/api/chat/route.ts` 的样子，今天只看结构：

```ts
import {
  streamText,
  convertToModelMessages,
  createUIMessageStreamResponse,
  toUIMessageStream,
  type UIMessage,
} from "ai";

export async function POST(req: Request) {
  const { messages }: { messages: UIMessage[] } = await req.json();

  const result = streamText({
    model: provider(process.env.LLM_MODEL!),
    instructions: "你是一个简洁的助手。",
    messages: await convertToModelMessages(messages),
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
```

逐行读：

- `req.json()`：拿到页面发来的全部消息。
- `convertToModelMessages`：转成模型格式（第 4.3 节）。
- `streamText`：发请求给模型，立刻返回，不等模型说完。
- `toUIMessageStream`：把模型的流转成页面能读的格式。
- `createUIMessageStreamResponse`：包装成 HTTP 响应，返回给浏览器。

注意：这里没有 `await result.text`，流直接交出去了。

---

## 6. 知识点五：useChat 怎么用

### 6.1 最基本的形状

`useChat` 只能在客户端组件里用，所以文件第一行要写 `"use client"`：

```tsx
"use client";

import { useChat } from "@ai-sdk/react";
import { useState } from "react";

export default function Chat() {
  const [input, setInput] = useState("");
  const { messages, sendMessage, status } = useChat();

  return (
    <>
      {messages.map((m) => (
        <div key={m.id}>
          {m.role === "user" ? "你：" : "AI："}
          {m.parts.map((part, i) =>
            part.type === "text" ? <span key={i}>{part.text}</span> : null,
          )}
        </div>
      ))}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!input.trim()) return;
          sendMessage({ text: input });
          setInput("");
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={status !== "ready"}
        />
      </form>
    </>
  );
}
```

### 6.2 返回值

| 名字 | 作用 |
| --- | --- |
| `messages` | 当前对话，页面用它渲染列表 |
| `sendMessage({ text })` | 发送一条用户消息 |
| `status` | 当前进行到哪一步，见 6.3 |
| `stop()` | 中断正在生成的回复，周四用 |
| `regenerate()` | 重新生成最后一条回复，周四用 |
| `error` | 出错时的错误对象 |
| `setMessages` | 直接修改消息列表，周五做持久化时用 |

### 6.3 status 的四个值

| 值 | 含义 | 界面上可以怎么做 |
| --- | --- | --- |
| `submitted` | 请求已发出，还没收到第一片 | 显示加载中 |
| `streaming` | 正在收到片段 | 显示「停止」按钮 |
| `ready` | 本轮结束，可以再发 | 启用发送按钮 |
| `error` | 本轮失败 | 显示笼统的错误提示 |

生成期间把发送按钮关掉（`status !== "ready"`），防止同一轮被重复发送。用户仍可以先在输入框里打字，草稿保存在 `input` 里。

### 6.4 useChat 没有做的事

- 没有自己的输入框。输入框的值用 `useState` 管。
- 没有对话记录的持久化。刷新页面，消息会丢。周五再做。
- 没有调用模型。它只负责把消息发给 `/api/chat`。

默认地址就是 `/api/chat`，所以上面的写法不需要额外配置。

### 6.5 旧教程的写法

网上很多旧文章用的接口已经改名，看到下面这些要知道对应什么：

| 旧写法 | 现在的写法 |
| --- | --- |
| `handleSubmit` | 自己写 `onSubmit`，调用 `sendMessage` |
| `handleInputChange` / `input` | 自己用 `useState` 管输入 |
| `append({ role, content })` | `sendMessage({ text })` |
| `message.content` | 遍历 `message.parts`，取 `type === "text"` 的 `part.text` |
| `toDataStreamResponse()` | `createUIMessageStreamResponse` + `toUIMessageStream` |
| `maxTokens` | `maxOutputTokens` |

---

## 7. 知识点六：多轮对话与 token 增长

### 7.1 模型不记得上一轮

模型没有记忆。每次请求，它只看到你这一次发过去的内容。所以聊天应用要把历史一起发过去。

### 7.2 用例子看增长

假设一段对话只有两轮（数字为示意，不是实测值）：

第 1 轮发送的消息：

```
[ user: "什么是 token？" ]
```

第 2 轮发送的消息：

```
[ user:      "什么是 token？"
  assistant: "Token 是模型处理文本的最小单位……"
  user:      "那中文通常怎么切？" ]
```

第 2 轮比第 1 轮多发了上一轮的问题和回答，所以输入 token 更多。

### 7.3 和费用、上下文窗口的关系

- 对话越长，每一轮的输入 token 越多，费用越高。
- 上下文窗口是输入加输出的总上限。对话太长会超出上限。
- `maxOutputTokens` 只限制输出，不能让模型读更长的输入。

这正是第 1 周周一笔记第 3 题的内容，只是这次你能在实际应用里看到它。

---

## 8. 接入你现有的 DeepSeek 配置

官方文档默认示例用的是 Vercel AI Gateway，密钥和模型写法和你不同。你已经有 `.env.local` 里的三个变量，所以这里改用 OpenAI 兼容接口：

```ts
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

const provider = createOpenAICompatible({
  name: "llm",
  apiKey: process.env.LLM_API_KEY,
  baseURL: process.env.LLM_BASE_URL,
  includeUsage: true,
});
```

三点要注意：

1. **`baseURL` 要带 `/v1`**，例如 `https://api.deepseek.com/v1`。这和第一周拼出的 `${baseURL}/chat/completions` 是同一个地址。
2. **DeepSeek 官方专用包的 `baseURL` 不带 `/v1`**，默认是 `https://api.deepseek.com`。如果混用，地址会拼错。本周先用兼容包，保持和现有配置一致。
3. **需要代理时**，Node 内置的 `fetch` 不会自动走系统代理，要像第一周那样用 `undici` 的 `ProxyAgent`，通过 `fetch` 选项传进去。没有代理就不用管这一条。

---

## 9. 用自己的话填写

写不出来的，留到第 4 题，不要为了填满去改上面的原文。

### 1. 为什么 `LLM_API_KEY` 不能出现在 `useChat` 所在的代码里？

### 2. 第一周的 `week1-wed.ts` 里，哪几段代码在 `streamText` 里被替你做掉了？

### 3. 为什么页面上的消息要用 `parts`，而发给模型之前还要 `convertToModelMessages`？

### 4. 今天没搞懂的地方

（1–3 个问题，写清楚卡在哪一步。）

---

## 10. 自检题（合上笔记后回答）

1. 一次发送，请求依次经过哪三个地方？每个地方负责什么？
2. `instructions` 和 `messages` 里的 `user` 消息，分别是谁决定的？为什么系统提示不交给浏览器传？
3. 在 route 里先 `await result.text`，再返回流式响应，页面可能出现什么问题？为什么？
4. `status` 为 `streaming` 时，页面上助手的那条消息是「还没出现」，还是「正在变长」？
5. `maxOutputTokens` 设成 50，`finishReason` 可能是什么？
6. 第 2 轮的 `inputTokens` 为什么通常比第 1 轮大？它和第一周的上下文窗口是什么关系？
7. 旧教程里的 `message.content`，现在对应哪个写法？

---

## 11. 可选实验（只做这一项，不做页面）

目的：亲眼看到 `streamText` 的 `textStream` 和 `usage`。如果不想装包，就跳过，读懂 5.1 即可。

1. 在项目根目录安装两个包（只做一次）：

   ```bash
   npm install ai @ai-sdk/openai-compatible
   ```

2. 新建 `scripts/week2-mon.ts`，内容就是第 5.1 节的代码。

3. 在 `package.json` 的 `scripts` 里加一行（仿照 `week1:wed`）：

   ```json
   "week2:mon": "node --env-file=.env.local --experimental-strip-types scripts/week2-mon.ts"
   ```

4. 运行 `npm run week2:mon`。看到文字一片一片出来，结尾打印出 `usage` 和 `finishReason`，就说明实验成功。

如果报错，先把错误信息记到第 9 节第 4 题，周二再看。这个实验和周二的页面没有依赖关系。

---

## 12. 参考资料

官方文档写得比较完整，但它是「从零搭项目」的教程，今天只需要看概念部分：

- [streamText 参考](https://ai-sdk.dev/docs/reference/ai-sdk-core/stream-text)：看参数和返回值
- [Chatbot / useChat](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot)：看 `status`、消息结构
- [OpenAI 兼容 Provider](https://ai-sdk.dev/providers/openai-compatible-providers)：看 `baseURL` 和 `includeUsage`

搜到的旧文章如果出现 `handleSubmit`、`append`、`message.content`，以第 6.5 节的对照为准。
