# 第 2 周周五：消息持久化（localStorage）

> 对应学习计划：第 2 周周五「消息持久化（本地存储或 SQLite）」。
> 建议时间：1–1.5 小时，最后 20 分钟写第 7 节的本周小结。今天要动代码，对应文件：`src/app/page.tsx`、`src/app/page.module.css`。`src/app/api/chat/route.ts` 保持不动。
> 请用自己的话填写第 4、5、7 节，不要照抄概念。

---

## 0. 今天的目标

1. 刷新 `http://localhost:3000` 之后，上一轮对话还在。
2. 能在开发者工具里看到存下来的那条记录，并说清里面有哪些字段。
3. 点「清空对话」后再刷新，页面回到「还没有消息」。
4. 说得清：持久化发生在浏览器里；`/api/chat` 仍然只处理这一次 POST 带来的 `messages`。

周二笔记里写过：刷新后消息消失，是因为 `messages` 只在内存里。今天把这件事补上。

学习计划里的另一种做法是 SQLite：把对话存进服务器上的数据库，换浏览器也能读到。那需要建表和会话 id，超出今天这 1 小时。今天先完成「这个浏览器里刷新还在」。

---

## 1. 开始前检查

- [ ] 开发服务器在跑，用 `http://localhost:3000` 打开。
- [ ] 周四的停止和重新生成还能用：发一句比较长的话，中途点「停止」，半段文字留着；再点「重新生成」，能换一条回复。
- [ ] 先刷新一次，确认消息会消失。这是今天要改掉的现象。

---

## 2. 先搞懂两件事

### 2.1 存的是页面上的 `messages`，服务器不用新接口

现在每次发送，`useChat` 把内存里的整段历史 POST 给 `/api/chat`。模型自己不记得上一轮，所以历史必须在请求体里。刷新之后内存清空，历史没了，下一句也就接不上。

今天把同一份列表写进浏览器的 `localStorage`：

| 位置 | 谁在用 | 刷新之后 |
| --- | --- | --- |
| `useChat` 的 `messages` | 页面渲染、下一次发送 | 消失 |
| `localStorage` 的 `ai-auto:messages` | 只有这块页面读写 | 还在 |
| `/api/chat` 收到的 `messages` | 这一次模型调用 | 请求结束就没了 |

读回来用的是 `useChat()` 已经提供的 `setMessages`。它只改页面上的列表，不会自己发请求。下一次点发送，仍然把整段历史 POST 出去，和周三一样。

存下来的是 `UIMessage`：每条有 `id`、`role`，文字在 `parts` 里 `type === "text"` 的那一项。正常结束的助手消息上，还可能有周三透传的 `metadata.totalUsage`。这些字段会原样出现在开发者工具里。

这条记录只属于当前浏览器、当前站点（`http://localhost:3000`）。换一个浏览器、换一个域名、或清除这个站点的数据，记录就没了。容量大约几 MB，这周的对话够用。

对话文字在开发者工具里谁都能看到。`LLM_API_KEY` 不在 `messages` 里，也不要写进 `localStorage`。

### 2.2 在 `useEffect` 里读写，并用 `restored` 挡住第一次空列表

`page.tsx` 虽然标了 `"use client"`，第一次打开时 Next.js 仍会在服务器上先渲出一版 HTML，再到浏览器里注水。服务器上没有 `localStorage`。如果在渲染过程中直接读它，服务器那一版和浏览器这一版对不上。

所以读写都放进 `useEffect`：它只在浏览器里、画面出来之后运行。

还要防「还没读完就把空列表写回去」。组件第一次渲染时 `messages` 仍是 `[]`。保存的 effect 如果在这一轮就执行，会把 `localStorage` 先写成 `[]`。

按今天的代码，读取的 effect 写在保存的 effect 前面，所以它会先把旧记录放进 `messages`。紧接着的下一次渲染又会把这份内存里的列表写回 `localStorage`，刚才那一下 `[]` 会被盖回去。因此只删掉 `if (!restored) return` 再刷新一次，页面和记录经常看起来没变化。这个开关仍然要留着：它让空列表根本不会被写进去。如果把保存的 effect 挪到读取的 effect 上面，没有这句，历史会被 `[]` 盖掉，而且内存里已经没有旧记录，不会再写回来。

用一个 `restored` 开关把「读完」和「允许写」分开：

1. 第一次渲染：`restored` 为 `false`，保存的 effect 直接返回。
2. 读取的 effect：从 `localStorage` 取出数组，有内容就 `setMessages`，然后把 `restored` 设为 `true`。
3. 这之后 `messages` 每次变化都写回去。生成过程中的文字、点停止留下的半段、重新生成切掉旧回复，都会写进去。流正常结束只是其中一种变化。

刷新后的第一帧列表仍是空的，「还没有消息」可能闪一下，接着 effect 把记录填回去。今天接受这个闪动。

---

## 3. 操作步骤

1. `page.tsx` 补上导入，并在组件外面加上读取函数：

```ts
import { useEffect, useState } from "react";
import type { UIMessage } from "ai";

const STORAGE_KEY = "ai-auto:messages";

function readSavedMessages(): UIMessage[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as UIMessage[];
  } catch {
    return [];
  }
}
```

`readSavedMessages` 只能在 `useEffect` 里调用。渲染过程中不要调用它。

2. 从 `useChat()` 多拿出 `setMessages`。在它下面加上两段 effect：

```ts
const [restored, setRestored] = useState(false);

useEffect(() => {
  const saved = readSavedMessages();
  if (saved.length > 0) {
    setMessages(saved);
  }
  setRestored(true);
}, [setMessages]);

useEffect(() => {
  if (!restored) return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
}, [restored, messages]);
```

3. 标题栏右侧加「清空对话」。生成过程中不要显示，避免和还在进行的那次请求抢列表。

```tsx
<header className={styles.header}>
  <h1>个人 AI 助手</h1>
  {status === "ready" && messages.length > 0 && (
    <button
      className={styles.clear}
      type="button"
      onClick={() => setMessages([])}
    >
      清空对话
    </button>
  )}
</header>
```

`setMessages([])` 会让上面的保存 effect 把记录写成 `[]`。不用再单独 `removeItem`。

4. `page.module.css`：让标题和按钮排在一行，并加上按钮样式。`.header h1` 那条保持不动。

```css
.header {
  padding: 16px 20px;
  border-bottom: 1px solid #e5e5e5;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.clear {
  padding: 6px 12px;
  border: 1px solid #ccc;
  border-radius: 8px;
  background: #fff;
  color: #333;
  font-size: 13px;
  cursor: pointer;
}
```

5. 按第 4 节的四步在浏览器里各做一遍，把看到的现象写下来。第 4.4 步放在最后：拿掉保护再刷新，把页面和 Local Storage 里的值都看一眼。看完把 `if (!restored) return` 加回去。

---

## 4. 观察与记录

请按顺序做，每步用自己的话写现象。

打开开发者工具：F12 → Application → Local Storage → `http://localhost:3000`。要看的键名是 `ai-auto:messages`。

对照过当前代码：`page.tsx` 里两段 effect 和「清空对话」已经接上，`page.module.css` 的 `.header`、`.clear` 也在。`route.ts` 没有持久化逻辑。下面第 4 节的现象没有写下，批注按这份代码补预期。

**4.1 发一轮对话，等 `status` 回到 `ready`，再刷新。**

- 刷新后对话还在吗？空状态那句有没有闪一下？
  （未作答）
- 这条记录里，一条消息有哪些字段？文字在哪个字段里？
  （未作答）
- 刷新之后再发一句，网络面板里这次 `POST /api/chat` 的请求体，带没带上刷新前的历史？
  （未作答）
  > 批注：刷新后对话应还在，因为读取 effect 用 `setMessages` 把 `ai-auto:messages` 填回列表。空状态那句「还没有消息」可能闪一帧（第一帧 `messages` 仍是 `[]`），机器快时也可能看不清。
  >
  > 一条消息至少有 `id`、`role`（`user` 或 `assistant`）、`parts`。文字在 `parts` 里 `type` 为 `"text"` 的那一项的 `text`。这段文字的 `state` 可能是 `"streaming"` 或 `"done"`。正常结束的助手消息上，还可能有 `metadata.totalUsage`，那是 `route.ts` 在 `part.type === "finish"` 时返回的。
  >
  > 刷新后再发一句，请求体里要带上刷新前的历史。`sendMessage` 发的是当前 `messages`，而这份列表刚从 `localStorage` 填回来。服务器自己没有存过这些消息。

**4.2 回复写到大约一半时点「停止」，然后刷新。**

- 半段回复还在吗？
  （未作答）
- 生成过程中，Local Storage 里这条记录的值会不会跟着变长？
  （未作答）
  > 批注：半段回复会留下。停止只是不再追加，已经在 `messages` 里的文字还在；保存 effect 依赖 `messages`，列表一变就会写进 `localStorage`。刷新后读取 effect 再把它填回来。
  >
  > 生成过程中记录会变长。Application 面板里的值经常不自动刷新，要点一次键名 `ai-auto:messages` 才能看到新内容。

**4.3 对一条已经完成的回复点「重新生成」，在新回复还没写完时看一眼记录，再等它结束。**

- 旧回复从记录里消失，是立刻发生，还是等新回复结束？
  （未作答）
- 新回复和旧回复是否一字不差？
  （未作答）
  > 批注：旧回复是立刻从列表里拿掉的，和周四一样：`regenerate()` 在发请求之前就切掉最后一条助手消息。保存 effect 跟着这次 `messages` 变化写盘，所以记录里旧回复也是马上消失，不用等新回复结束。
  >
  > 新回复不一定一字不差。同一段历史再问一遍，采样结果可以不同，主要仍是第 1 周的 `temperature`。

**4.4 把 `if (!restored) return` 暂时删掉，保存，等页面重新编译，再整页刷新一次。**

- 历史还在吗？这条记录的值变成了什么？
  （未作答，现象写在第 5 节）
- 看完立刻把这行加回去。再发一句，确认刷新后又能留下。
  > 批注：按当前两段 effect 的顺序，刷新后历史还在、记录仍是原来的消息数组，是符合代码的。解释见第 5 节。检查时 `page.tsx` 里这行已经在，保护是加回去了的。

---

## 5. 今天没搞懂的地方

（用自己的话写。没有就写「没有」。）

4.4 把 if (!restored) return 暂时删掉，保存，等页面重新编译，再整页刷新一次。 这个好像没有任何变化？

> 批注：这个观察可以保留。笔记第 2.2 节原来把结果说重了，已经改成和这段代码一致的说法。
>
> 删掉那一句之后，第一次渲染时保存 effect 确实会把 `localStorage` 写成 `[]`。但读取 effect 写在它前面，同一轮里已经执行过 `setMessages(旧记录)`，内存里的列表不是空的。React 接着再渲染一次，保存 effect 又把这份列表写回去，所以等你去看页面或再点开那条记录时，它已经变回原来的对话。
>
> `if (!restored) return` 挡的是「读完之前那一次空写入」。有读取 effect 垫在前面时，这一次空写入会被马上盖回，刷新看起来就没有变化。保护仍然要留着。保存 effect 一旦挪到读取 effect 上面，内存里没有旧记录可写回来，历史就会真的变成 `[]`。

---

## 6. 自检题（合上笔记后回答）

1. 刷新后消息消失，是页面、`localStorage`、还是 `/api/chat` 把它们弄丢的？今天改的是哪一层？
页面 今天改的是页面层
   > 批注：方向对，再说完整一点。改之前消息只在页面内存的 `messages` 里，刷新会重新挂载组件，列表回到 `[]`。当时 `localStorage` 里还没有这份记录，`/api/chat` 也不会保存。今天改的就是页面这一层：`page.tsx` 负责读和写。`route.ts` 没动。
2. 为什么读写 `localStorage` 要放在 `useEffect` 里，而不是放在组件函数体里、每次渲染都执行？
   （未作答）
   > 批注：`"use client"` 的组件第一次仍会在服务器上先渲一版 HTML。组件函数体在服务器和浏览器都会执行，服务器上没有 `localStorage`，写在函数体里会和浏览器那一版对不上。`useEffect` 只在浏览器把画面挂上之后运行，这时再读、再写。
3. `restored` 为 `false` 时，保存的 effect 为什么必须直接返回？
为了请求页面之前保存的内容
   > 批注：这句把两段 effect 弄反了。把旧记录读回来的是第一段 effect（`readSavedMessages` 然后 `setMessages`）。`restored === false` 表示这段还没跑完，此时 `messages` 仍是 `[]`。保存 effect 如果继续往下走，会把 `ai-auto:messages` 写成空数组。直接 `return` 是为了等读完再允许写。
4. 点「停止」后再刷新，半段回复还在。这说明保存依赖的是「`messages` 变了」，还是「模型流正常结束」？
依赖的是messages变了
   > 批注：正确。保存 effect 的依赖是 `restored` 和 `messages`。半段文字已经在列表里，列表一变就写盘，不用等到 `route.ts` 里那种 `finish`。
5. `setMessages([])` 之后，为什么刷新仍是空列表？这个空列表有没有发一次请求给 `/api/chat`？
没有
   > 批注：后半句对：`setMessages([])` 只改页面上的列表，不会 POST `/api/chat`。前半句没写。刷新仍是空的，是因为列表变成 `[]` 之后，保存 effect 把 `ai-auto:messages` 写成了 `[]`。下次打开读到空数组，`saved.length > 0` 不成立，页面就保持「还没有消息」。
6. 换一个浏览器打开同一地址，对话还在吗？SQLite 那种「存到服务器」要额外解决的是哪件事？
对话不在了 存到服务器就是要解决的这个问题
   > 批注：正确。`localStorage` 只在这一个浏览器、这个站点（`localhost:3000`）下面。换浏览器就没有这份记录。SQLite 要解决的是把对话放到服务器上，并有一个会话 id 能再查出来，这样换浏览器还能读到同一次对话。今天的 `/api/chat` 仍然不存。

---

## 7. 本周 20 分钟小结

用自己的话写，每条两三句。

1. 这周一次发送，从输入框到模型再回到气泡，经过了哪几步？
   （未作答）
   > 批注：参考：输入框提交后，`sendMessage` 把这句话放进 `messages`，并把整段历史 POST 到 `/api/chat`。`route.ts` 用 `convertToModelMessages` 转成模型消息，`streamText` 去调模型；`abortSignal: req.signal` 用来在点停止时让服务器也停。流转成 UI 消息流回到页面，文字追加到同一条助手消息上。`status` 从 `submitted` 到 `streaming`，结束回到 `ready`。重新生成是先拿掉要换的那条助手回复，再发一次同样的 POST。
2. 页面上的 `messages`、发给 `/api/chat` 的历史、`localStorage` 里的记录，三者各管什么？
   （未作答）
   > 批注：参考：`messages` 是页面正在显示、下一次发送也要带上的那份列表。POST 体是这一次交给服务器的副本，请求结束服务器不留。`localStorage` 的 `ai-auto:messages` 是这份列表在当前浏览器里的存档，刷新后靠它填回 `messages`。
3. 还有哪一件事没搞懂？周末的计划是补错误处理与重试，并录一段能跑起来的演示。
   （未作答）
   > 批注：第 5 节那个「删掉保护却看不出变化」已经在上面解释过。周末按计划补错误处理与重试，并录一段能跑起来的演示。第 7 节仍建议用自己的话写一遍，上面三段是对照用的。
