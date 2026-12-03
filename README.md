# ai-auto

个人 AI 助手项目，对应 AI 技能 8 周学习计划（见 `notes/study-plan.md`）。技术栈：TypeScript + Next.js。

## 目录结构

```
notes/     学习笔记、教程和每周总结
scripts/   各周的独立练习脚本（直接用 Node 运行）
src/app/   Next.js 应用（App Router）
public/    静态资源
```

## 环境准备

- Node.js 22.6+（脚本使用 `--experimental-strip-types` 直接运行 `.ts` 文件）
- 安装依赖：`npm install`

在项目根目录创建 `.env.local`（已被 `.gitignore` 忽略，不会提交）：

```bash
LLM_API_KEY=你的密钥
LLM_BASE_URL=https://api.openai.com/v1   # 可替换为其他 OpenAI 兼容平台
LLM_MODEL=gpt-4o-mini                    # 换成所用平台的模型名
LLM_PROXY=http://127.0.0.1:10808         # 可选：需要代理时配置
```

## 常用命令

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 启动开发服务器，访问 http://localhost:3000 |
| `npm run build` | 生产构建 |
| `npm run start` | 启动生产服务器 |
| `npm run lint` | 运行 ESLint |
| `npm run week1:tue` | 第 1 周周二：非流式调用模型 |
| `npm run week1:wed` | 第 1 周周三：流式输出并打印 token 用量 |

## 学习进度

- 第 1 周：基础认知 + 第一个调用，总结见 `notes/week1-summary.md`
