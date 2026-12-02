// 第 1 周周三：流式输出 + 打印 token 用量
//
// 运行前在 .env.local 中配置（同周二）：
//   LLM_API_KEY=你的密钥
//   LLM_BASE_URL=https://api.openai.com/v1
//   LLM_MODEL=gpt-4o-mini
//   LLM_PROXY=http://127.0.0.1:10808         （可选）
//
// 运行命令（需要 Node 22.6+）：
//   node --env-file=.env.local --experimental-strip-types scripts/week1-wed.ts

import { ProxyAgent, fetch as undiciFetch } from "undici";

type StreamChunk = {
  model?: string;
  choices: {
    delta: { role?: string; content?: string };
    finish_reason: string | null;
  }[];
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  } | null;
};

async function main() {
  const apiKey = process.env.LLM_API_KEY;
  const baseURL = process.env.LLM_BASE_URL ?? "https://api.openai.com/v1";
  const model = process.env.LLM_MODEL ?? "gpt-4o-mini";
  const proxy = process.env.LLM_PROXY;

  if (!apiKey) {
    throw new Error("缺少 LLM_API_KEY，请检查 .env.local");
  }

  const dispatcher = proxy ? new ProxyAgent(proxy) : undefined;

  const res = await undiciFetch(`${baseURL}/chat/completions`, {
    method: "POST",
    dispatcher,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: "你是一个简洁的助手。" },
        { role: "user", content: "用一句话解释什么是 token。" },
      ],
      temperature: 0.7,
      max_tokens: 200,
      stream: true,
      // 让服务端在流的最后一个 chunk 里返回 usage（token 用量）
      stream_options: { include_usage: true },
    }),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  }

  let buffer = "";
  // 解码器只建一次：中文字节可能被切到两个 chunk 里，stream: true 会帮我们拼起来
  const decoder = new TextDecoder();

  for await (const chunk of res.body!) {
    buffer += decoder.decode(chunk, { stream: true });

    // 最后一段可能不完整，留到下一轮再处理
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.replace(/\r$/, "");
      if (!trimmed.startsWith("data: ")) continue; // 空行等跳过

      const text = trimmed.slice(6);
      if (text === "[DONE]") break;

      const data = JSON.parse(text) as StreamChunk;

      // 逐段打印文字（usage 那个 chunk 的 choices 可能为空，所以用可选链）
      const content = data.choices[0]?.delta?.content;
      if (content) {
        process.stdout.write(content);
      }

      // 用量只出现在最后一个 chunk 里
      if (data.usage) {
        console.log();
        console.log("模型:", data.model);
        console.log("finish_reason:", data.choices[0]?.finish_reason);
        console.log("token 用量:", data.usage);
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
