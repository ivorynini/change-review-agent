# AI Change Review Workbench（AI 变更评审工作台）

> 面向既有 B 端业务详情页的**局部变更评审工作台**：输入现有页面截图、简短变更需求与（可选）业务规则，先通过仓库级 Skill 完成**证据拆解 → 冲突识别与最小阻塞提问 → 单次显式审批（SHA-256 绑定）**，再经由零依赖本地校验器（含**未申报差异拦截**）与通用模板渲染器，输出**单文件离线可打开的 HTML 评审页**。

---

## 快速体验入口（首屏直达）

> **一句话体验指引**：打开评审页后，先点顶部 **Before / After** 看同位差异，切换「角色视角」验证仅原提交人可见新入口，再点击页面或右侧 **R-01 / R-02** 体验原型与 PRD 双向定位及完整改单重提流程。

| 演示案例 | 离线体验（当前立即可用 · 下载后用浏览器直接打开） | 仓库 HTML 源文件（GitHub 仅显示源码，不可直接点交互） | 在线可执行链接（GitHub Pages · **尚未部署，待授权开启**） |
| --- | --- | --- | --- |
| **主演示：采购申请驳回后原单修改重提**（`PR-2026-0418`，`R-01` 多点联动 + `R-02` 重提重跑） | 本地直接双击 `demo/review.html` | [`demo/review.html`](./demo/review.html) | `https://ivorynini.github.io/change-review-agent/demo/review.html`（待部署） |
| **第二案例：差旅报销撤回 + 删除旧按钮 + PRD-only**（`EXP-2026-0912`，零模板改动） | 本地直接双击 `examples/expense-withdraw-cleanup/review.html` | [`examples/expense-withdraw-cleanup/review.html`](./examples/expense-withdraw-cleanup/review.html) | `https://ivorynini.github.io/change-review-agent/examples/expense-withdraw-cleanup/review.html`（待部署） |
| **作品集导航页（Pages 首页）** | 本地直接双击 `index.html` | [`index.html`](./index.html) | `https://ivorynini.github.io/change-review-agent/`（待部署） |

> **如何开启在线体验（GitHub Pages 已备妥配置）**：本仓库已准备 [`.github/workflows/pages.yml`](./.github/workflows/pages.yml) 与 [`index.html`](./index.html)。推送至 `main` 并在仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions** 后即可自动发布在线交互页。**当前尚未执行推送与开启设置，待仓库所有者授权后再发布并做线上点击验证。**
>
> **模拟声明**：两套公开演示夹具使用明确标注为 `approval_mode: "test_fixture"` 的测试审批记录，并在页面顶部显式提示「测试夹具审批（非人工实时确认）」与「规则模拟原型 · 非真实系统鉴权」。

---

## 1. 本地校验与复现命令

> 环境要求：Node.js 20+（实测通过 Node `v20.10.0` 与 `v24.22.3`），**零第三方 npm 依赖**。

```bash
# 1. 运行 18 项正反确定性回归测试（含未申报删除/横幅/文案/角色差异拦截、SHA-256 审批门禁、XSS 转义）
npm test

# 2. 重新校验并构建主演示页（demo/review.html）
npm run build:demo

# 3. 校验并构建第二个案例（零模板代码修改）
node src/cli.mjs validate --dir examples/expense-withdraw-cleanup/fixture --inputs examples/expense-withdraw-cleanup/inputs
node src/cli.mjs render --dir examples/expense-withdraw-cleanup/fixture --inputs examples/expense-withdraw-cleanup/inputs --out examples/expense-withdraw-cleanup/review.html

# 4. 运行真实无头 Chrome CDP 浏览器交互验收（需本机安装 Chrome 或 Edge）
node tests/browser-acceptance.mjs
```

### 对新需求执行显式审批与渲染

```bash
# （仅在需求方显式确认草案后执行）生成 SHA-256 绑定的 approval.json
node src/cli.mjs approve --dir <caseDir> --inputs <inputsDir> --by "<确认人>" --mode live_user

# 确定性校验（含基线 vs After 结构化差异覆盖检查）+ 渲染离线单文件 HTML
node src/cli.mjs validate --dir <caseDir> --inputs <inputsDir>
node src/cli.mjs render --dir <caseDir> --inputs <inputsDir> --out <outputHtml>
```

---

## 2. 产品范围与硬边界

- **支持形态（MVP v0.1）**：单张 B 端详情页（`b2b-detail-page`）、**1–2 个角色**、**1–3 个交互场景**、有限声明式动作白名单（`open_editor` / `submit_transition` / `cancel_edit` / `switch_scene` / `apply_patch` / `simulated_notice` / `reset`），禁止任何可执行 JS 注入。
- **结构化差异门禁（防止未申报改动漏检）**：对与基线处于同一可比业务状态的 After 场景，自动比对控件增删、文案、可见角色、样式、提示横幅、状态徽标与审批进度；任何未被 `changes.json` 的 `target` 或 `secondary_targets` 覆盖的差异直接报错，指明场景、控件与差异类型。支持同一条 `R-xx` 关联多处改动（PRD 跳主位置，每处原型标记均回跳同一条 PRD）。
- **明确不做（Out of Scope）**：在线生成服务、Web 后端、数据库、RAG、模型训练、插件、多 Agent 编排、代码仓集成、真实审批与系统权限鉴权、QA 自动化、Spec 回写。

---

## 3. 仓库结构

```text
change-review-agent/
  index.html                              # GitHub Pages 作品集导航入口页
  .github/workflows/pages.yml             # GitHub Pages 自动发布配置（待授权启用）
  README.md                               # 首屏体验入口、复现命令、真实验证记录与限制
  docs/mvp-spec.md                        # 决策规则、数据契约、多点关联与结构化差异门禁定义
  .agents/skills/change-review/SKILL.md   # 可复用的仓库级 Skill
  src/                                    # hash.mjs / validate.mjs / render.mjs / cli.mjs
  tests/                                  # 18 项确定性回归测试 + Chrome CDP 浏览器交互验收
  examples/
    rejection-resubmit/                   # 案例 1：采购申请驳回后原单修改重提（含隔离预期问答）
    expense-withdraw-cleanup/             # 案例 2：差旅报销单撤回修改 + 删除按钮 + PRD-only
    seal-application-expedite/            # 案例 3（真输入实跑）：新合成截图+短需求+规则缺口（停在人工澄清门禁，待用户确认）
  eval/                                   # 12 用例对比评测、原始落盘与拆分口径评测报告（results.md）
  demo/review.html                        # 开箱即用的离线主演示页
```

---

## 4. 真实验证记录（Observed Results）

| 验证项 | 执行命令 / 方式 | 实测结果 |
| --- | --- | --- |
| 确定性正反回归测试 | `node tests/validate-and-render.test.mjs`（Node `v24.22.3`） | **18/18 PASS**（~113ms）：新增验证了误删「导出单据」（`UNDECLARED_CONTROL_REMOVED`）、未申报横幅修改（`UNDECLARED_BANNER_CHANGED`）、未申报文案/角色/新增按钮修改（`UNDECLARED_CONTROL_MODIFIED` / `UNDECLARED_CONTROL_ADDED`），以及补齐 `secondary_targets` 标注后通过 |
| 真实浏览器交互验收（两套成品） | `node tests/browser-acceptance.mjs`（本地无头 Chrome CDP + 截图核查） | **PASS（0 Console Error / 0 Page Exception）**：<br/>• 案例 1（`demo/review.html`）：`R-01` 同时在「修改并重新提交」按钮与顶部提示横幅显示标记，点击任一标记均回跳同一张 `R-01` PRD 卡片；点击 PRD `R-01` 跳回主按钮；Before 无新按钮；切审批人按钮隐藏；关闭变更标记后仍可编辑并重提（金额 `¥18,600 → ¥13,700`、第 1 节点激活、保留原 3 条历史）；<br/>• 案例 2（`expense-withdraw-cleanup/review.html`）：`R-02` 删除项在 Before 可定位、After 消失；`R-01` 撤回重提与 `R-03` PRD-only 均无退化 |
| 新真输入跑 Skill（案例 3） | `examples/seal-application-expedite/`（新合成截图 `SEAL-2026-0309` + 短需求 + 简短规则，无预制 JSON/答案） | **真实停在澄清门禁（待用户确认）**：读图拆解视觉/文档/未知项，准确识别与 `SEAL-01` 的冲突并提出 2 个阻塞问题（`Q-01`/`Q-02`），`validate` 返回 `exit code 1` 阻断渲染；**未自签 `live_user`、未用测试夹具冒充**，详见 [`run-record.md`](./examples/seal-application-expedite/run-record.md) |
| M3 评测与口径修正 | [`eval/results.md`](./eval/results.md)（12 用例，保留原始 `v1`/`v2` 落盘与 `5/5/4 → 3/3/3` 追问收敛） | 拆分「业务一致与可运行（`B`）」与「项目 JSON/模板契约兼容（`K`）」：Direct 不因未用专用契约被判业务失败（其缺少可运行 HTML 产物的样本标 **未验证**）；同时用新结构化差异校验器复检历史 Workflow 样本，如实暴露原 `E05`/`E06`/`U02` 存在 `status_banner` 漏标 |

---

## 5. 明确未验证项与待确认事项

1. **原生 Codex CLI 全链路端到端：未验证** — 本机 `Get-Command codex` 为空（仅安装了 ChatGPT Desktop 应用，无独立 Codex CLI 运行时）；案例 3 的读图、证据拆解与阻塞提问是在 DeepSeek Harness 环境中按仓库 `SKILL.md` 实跑完成。
2. **案例 3（`seal-application-expedite`）人工确认与浏览器点验：待用户确认** — 已停在 `Q-01`/`Q-02` 澄清门禁，等待用户回复决策并显式确认变更清单后再生成 `live_user` 审批与 HTML。
3. **GitHub Pages 在线访问与点击验证：未部署（待授权）** — 已准备好 `.github/workflows/pages.yml` 与 `index.html`，尚未推送到远端或开启 GitHub Pages 设置；授权发布后需补做一次线上 URL 打开与交互验证。
4. **Direct 与 M3 单样本浏览器点验：未验证** — `eval/runs/v1/` 与 `v2/` 中的原始评估样本未逐案做浏览器点击验证（仅两套正式示例成品页完成了真实 Chrome CDP 验收），已在 [`eval/results.md`](./eval/results.md) 中逐项标明，未补造数据。
