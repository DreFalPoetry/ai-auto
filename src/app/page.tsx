"use client";

import { useChat } from "@ai-sdk/react";
import { useState } from "react";
import styles from "./page.module.css";

export default function Home() {
  const [input, setInput] = useState("");
  // useChat 内部封装了网络请求，默认自动向 POST /api/chat 发送请求，所以页面里不需要手写 fetch
  // 如需修改接口路径，可传入：useChat({ transport: new DefaultChatTransport({ api: "/api/my-chat" }) })
  const { messages, sendMessage, status, error, stop, regenerate } = useChat();

  // submitted：已发送，等待首字返回；streaming：正在流式接收回复；ready：空闲可发送
  const isBusy = status === "submitted" || status === "streaming";
  // 只有空闲且已经有对话时才允许重做上一条回复
  const canRegenerate = status === "ready" && messages.length > 0;

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = input.trim();
    if (!text || isBusy) return;

    // sendMessage 会把当前输入追加到 messages，并自动携带整段历史消息发给后端
    sendMessage({ text });
    setInput("");
  }

  return (
    <div className={styles.page}>
      <main className={styles.chat}>
        <header className={styles.header}>
          <h1>个人 AI 助手</h1>
        </header>

        <section className={styles.messages}>
          {messages.length === 0 && (
            <p className={styles.empty}>还没有消息，在下面输入一句话试试。</p>
          )}
          {messages.map((m) => (
            <div
              key={m.id}
              className={
                m.role === "user" ? styles.userRow : styles.assistantRow
              }
            >
              <div
                className={
                  m.role === "user" ? styles.userBubble : styles.assistantBubble
                }
              >
                {m.parts.map((part, i) =>
                  part.type === "text" ? (
                    <span key={i}>{part.text}</span>
                  ) : null,
                )}
              </div>
            </div>
          ))}
          {status === "submitted" && (
            <div className={styles.assistantRow}>
              <div className={styles.assistantBubble}>思考中...</div>
            </div>
          )}
          {error && (
            <div className={styles.assistantRow}>
              <div className={styles.assistantBubble}>
                请求失败，请检查配置后重试。
              </div>
            </div>
          )}
          {canRegenerate && (
            <div className={styles.regenerateRow}>
              <button
                className={styles.regenerate}
                type="button"
                onClick={() => void regenerate()}
              >
                重新生成
              </button>
            </div>
          )}
        </section>

        <form className={styles.form} onSubmit={handleSubmit}>
          <input
            className={styles.input}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="输入消息，按回车发送"
          />
          {isBusy ? (
            <button
              className={styles.stop}
              type="button"
              onClick={() => void stop()}
            >
              停止
            </button>
          ) : (
            <button
              className={styles.send}
              type="submit"
              disabled={!input.trim()}
            >
              发送
            </button>
          )}
        </form>
      </main>
    </div>
  );
}
