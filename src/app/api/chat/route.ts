// Next.js Route Handler：对应 POST /api/chat
// 作用：作为后端代理，保管 LLM_API_KEY（不暴露给浏览器），调用大模型并将结果以流式方式返回给前端 useChat
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  type UIMessage,
} from "ai";
import { ProxyAgent, fetch as undiciFetch } from "undici";

function createProvider() {
  const apiKey = process.env.LLM_API_KEY;
  const baseURL = process.env.LLM_BASE_URL ?? "https://api.openai.com/v1";
  const proxy = process.env.LLM_PROXY;

  if (!apiKey) {
    throw new Error("缺少 LLM_API_KEY，请检查 .env.local");
  }

  const dispatcher = proxy ? new ProxyAgent(proxy) : undefined;

  return createOpenAICompatible({
    name: "llm",
    apiKey,
    baseURL,
    // 让兼容 OpenAI 协议的上游模型在流结束时返回 token 用量
    // 注意：仅开启此项不会自动把 usage 发给前端，还需要在下面的 messageMetadata 中透传
    includeUsage: true,
    fetch: dispatcher
      ? (url, init) =>
          undiciFetch(
            url as Parameters<typeof undiciFetch>[0],
            { ...(init as object), dispatcher } as Parameters<
              typeof undiciFetch
            >[1],
          ) as unknown as Promise<Response>
      : undefined,
  });
}

export async function POST(req: Request) {
  // useChat 每次发送都会把完整的历史消息（UIMessage[]）POST 到这里
  const { messages }: { messages: UIMessage[] } = await req.json();
  const modelId = process.env.LLM_MODEL ?? "gpt-4o-mini";
  const provider = createProvider();

  // streamText 立即返回一个流对象（DefaultStreamTextResult），不会等模型全部生成完
  // 此时直接 console.log(result) 看到的 _totalUsage 还是 pending 状态的 DelayedPromise
  const result = streamText({
    model: provider(modelId),
    instructions: "你是一个简洁的助手。",
    // 把前端的 UIMessage 转成模型能识别的 ModelMessage 格式
    messages: await convertToModelMessages(messages),
    abortSignal: req.signal,
    onAbort: () => {
      console.log("生成被中断");
    },
  });

  // 将模型流转换成前端 useChat 可消费的 UI 消息流响应
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      // 监听流事件：只在流结束（finish）时才能拿到完整的 totalUsage
      // 返回的对象会作为 message.metadata 传给前端，同时这里在服务端终端打印出来方便观察
      messageMetadata: ({ part }) => {
        if (part.type === "finish") {
          console.log("token 用量:", part.totalUsage);
          return { totalUsage: part.totalUsage };
        }
        return undefined;
      },
    }),
  });
}
