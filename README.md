# AIS 知识管理 · 本地 Demo

基于 Vue 3、TypeScript 和 Vite 的知识管理演示项目。可以导入文档、管理版本、配置知识加工流程，并切换角色体验检索、智能体问答、知识治理和后台管理。

项目无需后端服务或 API Key。文档解析、模型回答和第三方调用均使用本地样例，不会向外部系统发送请求或通知。

## 快速启动

需要 Node.js 24.x（见 [`.nvmrc`](.nvmrc)）和 npm 11。首次安装依赖需要联网。

```sh
git clone https://github.com/terrencebupt/ais-knowledge-demo.git
cd ais-knowledge-demo
npm ci
npm run dev
```

打开 [本地首页](http://127.0.0.1:5173/home)，在右上角切换演示身份。数据保存在浏览器的 IndexedDB 中，不同端口的数据相互独立。在「演示工作区」执行复位会清除当前站点下所有演示身份的修改。

如只需体验，可从 [GitHub Releases](https://github.com/terrencebupt/ais-knowledge-demo/releases) 下载 Apple Silicon Mac 离线包。解压后双击 `启动.command`，使用 Chrome 打开本地页面。

## 开发与测试

| 命令 | 用途 |
| --- | --- |
| `npm run typecheck` | 检查 TypeScript 类型 |
| `npm run lint` | 检查代码规范 |
| `npm run test:unit` | 运行单元测试 |
| `npm run build` | 构建生产版本到 `dist/` |
| `npm run preview` | 构建后在 [本机 4173 端口](http://127.0.0.1:4173/home) 预览 |

## 代码导航

- [`src/app/`](src/app/) 与 [`src/features/`](src/features/)：路由、导航和各模块页面。
- [`src/application/`](src/application/) 与 [`src/domain/`](src/domain/)：业务流程、领域规则与权限判断。
- [`src/infra/`](src/infra/)：本地数据存储等基础设施。
- [`tests/`](tests/)：单元测试与 Playwright 浏览器测试。各模块的测试命令见 [`package.json`](package.json)。

相关文档：[技术方案](docs/03-技术方案文档.md) · [数据与状态约定](docs/02I-全站数据与状态约定.md) · [演示手册](docs/05-演示说明.md)

## 协作与授权

提交时请说明改动范围和验证方法。示例数据请使用虚构内容，不要提交真实凭据或未脱敏资料。

本项目参考 TorchV AIS 界面，与相关厂商无官方关联。第三方名称、标识和素材归各自权利人所有。项目未授予开源许可，公开分发或商用前需另行确认授权。
