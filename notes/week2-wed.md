# 第 2 周周三：接入流式输出，前端增量渲染消息

> 对应学习计划：第 2 周周三「接入流式输出，前端增量渲染消息」。
> 建议时间：1–1.5 小时。今天要动代码，对应文件：`src/app/api/chat/route.ts`（新建）、`src/app/page.tsx`（修改）。
> 请用自己的话填写，不要照抄概念。写不出来的地方记在第 4 节。

---

## 0. 今天的目标

1. 服务器新增 `/api/chat`：用 `streamText` 调用 DeepSeek，把流转成 UI 消息流返回。
2. 页面用 `useChat` 替换周二手写的 `messages` 状态，助手回复逐字出现在同一条消息里。
3. 能说清楚生成过程中 `status` 怎么变，发送按钮什么时候禁用。

---

## 1. 开始前检查

- [ ] `notes/week2-tue.md` 的 1–4 节还是空的，先用 10 分钟补上。
- [ ] `.env.local` 里有 `LLM_API_KEY`、`LLM_BASE_URL`、`LLM_MODEL`。
- [ ] （可选）`npm run week2:mon` 能跑通，说明密钥、地址和代理都没问题。跑不通先记到第 4 节。

---

## 2. 操作步骤

1. 安装依赖（只做一次）：
   ```bash
   npm install ai @ai-sdk/react @ai-sdk/openai-compatible
   ```
2. 阅读 `node_modules/next/dist/docs/` 里关于 Route Handlers（`route.ts`）的说明。这是 Next 16，写法可能和旧教程不同，按本地文档为准。
3. 新建 `src/app/api/chat/route.ts`，结构参照 `week2-mon.md` 第 5.5 节。注意 `LLM_API_KEY` 只出现在这个文件里。
4. 修改 `src/app/page.tsx`：
   - 删掉手写的 `messages` 和 `handleSubmit` 里的 `setMessages`。
   - 用 `useChat()` 拿到 `messages`、`sendMessage`、`status`。
   - 渲染时遍历 `m.parts`，只显示 `type === "text"` 的部分。
   - 生成期间（`status !== "ready"`）禁用发送按钮。
5. 手动测试：发一句话，观察助手回复是否一片一片出现；再发一句，确认对话里带上了上一轮。

---

## 3. 观察与记录

**终端日志里已确认的：**

- `POST /api/chat` 多次返回 `200`，整次请求耗时约 1.2s–2.3s（这是整段流结束的时间，不是第一片文字出现的时间）。
- 每次流结束时，`route.ts` 里 `messageMetadata` 的 `finish` 分支打印了一次 token 用量。其中一次：`inputTokens: 274`（其中 `noCacheTokens: 146`，`cacheReadTokens: 128`），`outputTokens: 8`，`totalTokens: 282`。
- 这次回复只有 8 个输出 token，说明短回复的用量很小；`cacheReadTokens` 不为 0，说明上游做了前缀缓存。
- 日志里出现过一段 `result DefaultStreamTextResult {...}` 的打印，是调试时留下的，当前 `route.ts` 里已经没有，记得删干净。
- 用 `http://172.20.202.231:3000` 访问时，终端报 "Blocked cross-origin request to Next.js dev resource"，要用 `localhost:3000` 或在 `next.config` 里配置 `allowedDevOrigins`。

**还需要在浏览器里观察（终端看不到）：**

- 第一片文字是什么时候出现的？
- `status` 依次经过了哪些值？（`submitted` → `streaming` → `ready`？）
- 如果把 `route.ts` 里的 `streamText` 换成 `await result.text`，页面表现有什么不同？

---

## 4. 今天没搞懂的地方（与排查记录）

1. **`src/app/api/chat/route.ts` 是做什么的？**
   - 它是 Next.js 的后端 Route Handler，对应 `POST /api/chat`。主要职责：在服务端保管 `LLM_API_KEY`（避免泄露到浏览器），把前端发来的 `UIMessage[]` 转成模型格式，用 `streamText` 调用大模型，再转成前端 `useChat` 可消费的流式响应。
2. **为什么前端页面里看不到显式的 `fetch` 调用接口？怎么改接口路径？**
   - `useChat()` 内部已经封装了请求逻辑，默认向 `POST /api/chat` 发请求。
   - 如果以后要改接口路径（比如 `/api/my-chat`），从 `ai` 导入 `DefaultChatTransport`，传给 `useChat`：
     `useChat({ transport: new DefaultChatTransport({ api: "/api/my-chat" }) })`。
3. **`package.json` 里三个 AI SDK 包分别干什么？**
   - `ai`：核心库，提供服务端调用与流处理能力（`streamText`、`convertToModelMessages`、`toUIMessageStream`、`createUIMessageStreamResponse`、`DefaultChatTransport` 等）。
   - `@ai-sdk/react`：React 适配层，提供前端 Hook（如 `useChat`），负责维护消息列表、发请求、解析流、更新 `status`。
   - `@ai-sdk/openai-compatible`：模型 Provider 适配层，用于对接兼容 OpenAI 接口协议的模型服务（如 DeepSeek）。
4. **为什么 `includeUsage: true` 后接口返回的消息里没有 token 信息？怎么看到它？**
   - `includeUsage: true` 只是告诉上游模型「在流结束时把 token 用量返回给服务端」，AI SDK 默认不会把它直接塞进前端消息体。
   - 同时 `streamText()` 返回的是流对象，直接 `console.log(result)` 时流还没结束，里面的 `_totalUsage` 还是 pending 状态的 `DelayedPromise`。
   - 正确做法：在 `toUIMessageStream` 的 `messageMetadata` 回调里判断 `part.type === "finish"`，此时可以 `console.log(part.totalUsage)` 在终端查看，并 `return { totalUsage: part.totalUsage }` 透传到前端消息的 `metadata` 里。

---

## 5. 自检题（合上笔记后回答）

1. 页面上一条助手消息是怎么从「空」变成「完整回复」的？中间经过了哪几次更新？
先是在用户端的输入经过服务端的处理发送给ai,ai返回流经过服务端转化再更新到用户端
> 批注：方向对，但缺少具体的更新步骤。按顺序想一遍：发送后用户消息入列、`status` 变为 `submitted`；第一片数据到达，助手消息出现，`status` 变为 `streaming`；每片文字追加到同一条助手消息的 `text` 部分；流结束后 `status` 变回 `ready`。
2. 为什么 `useChat` 发送时要把整段历史带上？这一步在代码的哪里体现？
每次的回复要判断上下文 在用户端 useChat message中体现
> 批注：不完整。模型本身没有记忆，每次请求都是独立的，不带历史它就不知道上一轮说了什么。代码中有两处体现：`page.tsx` 里 `sendMessage` 把 `messages` 发给后端；`route.ts` 里 `req.json()` 拿到 `messages`，再经 `convertToModelMessages` 交给 `streamText`。
3. 生成到一半时，助手消息已经显示的那部分还会保留吗？如果用户点了停止，会发生什么（周四再验证）？
会保留 点了停止流结束吧我猜测
> 批注：「会保留」正确。「流结束」可以作为猜测保留，周四验证。注意页面目前还没有停止按钮，所以这一点只能先凭推测。
4. `status` 为 `submitted` 和 `streaming` 时，界面应该分别显示什么？
生成中
> 批注：没有区分两种状态。`submitted`：请求已发出，但还没有任何内容返回（代码中显示「思考中...」）；`streaming`：已开始接收，文字逐步增加。两种状态下发送按钮都应禁用。
5. 为什么 `LLM_API_KEY` 不能写进 `page.tsx`？如果误写了，应该怎么处理？
key是请求大模型的钥匙 写在页面上容易被暴露 误写换key
> 批注：核心理由正确。补充：只删代码不够，这个 key 已经暴露过，应该去模型服务商后台作废并重新生成，新 key 只放在 `.env.local` 里。
</contents>
