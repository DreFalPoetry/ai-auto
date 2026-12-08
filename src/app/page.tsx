"use client";

import { useState } from "react";
import styles from "./page.module.css";

type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
};

export default function Home() {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);

  // 周二只搭骨架：发送时只把用户消息加入列表，还没有调用模型（周三再接入）。
  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;

    setMessages((prev) => [
      ...prev,
      { id: crypto.randomUUID(), role: "user", text },
    ]);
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
              className={m.role === "user" ? styles.userRow : styles.assistantRow}
            >
              <div
                className={
                  m.role === "user" ? styles.userBubble : styles.assistantBubble
                }
              >
                {m.text}
              </div>
            </div>
          ))}
        </section>

        <form className={styles.form} onSubmit={handleSubmit}>
          <input
            className={styles.input}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="输入消息，按回车发送"
          />
          <button className={styles.send} type="submit" disabled={!input.trim()}>
            发送
          </button>
        </form>
      </main>
    </div>
  );
}
