// 第 1 周周二：非流式调用 OpenAI 兼容接口
//
// 运行前在 .env.local 中配置：
//   LLM_API_KEY=你的密钥
//   LLM_BASE_URL=https://api.openai.com/v1   （可替换为其他兼容平台的地址）
//   LLM_MODEL=gpt-4o-mini                    （换成所用平台的模型名）
//   LLM_PROXY=http://127.0.0.1:10808         （可选：需要代理时配置）
//
// 运行命令（需要 Node 22.6+）：
//   node --env-file=.env.local --experimental-strip-types scripts/week1-tue.ts

import { ProxyAgent, fetch as undiciFetch } from "undici";

type ChatResponse = {
  model: string;
  choices: {
    message: { role: string; content: string };
    finish_reason: string;
  }[];
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
};

async function main() {
  const apiKey = process.env.LLM_API_KEY;
  const baseURL = process.env.LLM_BASE_URL ?? "https://api.openai.com/v1";
  const model = process.env.LLM_MODEL ?? "gpt-4o-mini";
  const proxy = process.env.LLM_PROXY;

  if (!apiKey) {
    throw new Error("缺少 LLM_API_KEY，请检查 .env.local");
  }

  // Node 内置 fetch 不走系统代理，这里用 undici 显式指定代理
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
      stream: false,
    }),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  }

  const data = (await res.json()) as ChatResponse;
  const choice = data.choices[0];

  console.log("模型:", data.model);
  console.log("回复:", choice.message.content);
  console.log("finish_reason:", choice.finish_reason);
  console.log("token 用量:", data.usage);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
