# AI Change Review Workbench（AI 变更评审工作台）

> 面向既有 B 端业务详情页的**局部变更评审工作台**：输入现有页面截图、简短变更需求与（可选）业务规则，先通过仓库级 Skill 完成**证据拆解 → 冲突识别与最小阻塞提问 → 单次显式审批（SHA-256 绑定）**，再通过零依赖本地校验与通用模板渲染器，输出**单文件离线可打开的 HTML 评审页**（Before / After 同位对照 + 可交互模拟原型 + `R-xx` 双向锚点导航 + 内嵌 PRD）。

**本工具不是通用页面生成器**，而是为了帮助未参与前期需求讨论的 PM、设计师或研发，在浏览器里直接验证「改了什么、为什么改、新交互是否跑得通」。

---

## 1. 在线/本地直接打开演示页

无需后端、无需联网、无需安装依赖，直接用浏览器打开以下单文件 HTML：

- **主演示页（案例 1 · 采购申请驳回后原单修改重提）**：[`demo/review.html`](./demo/review.html)
  - 覆盖 `R-01`（新增「修改并重新提交」，仅原提交人在「已驳回」状态可见，Before 与审批人不可见）与 `R-02`（保存修改、重算金额、状态转「待审批」、保留原 3 条历史审批记录并从第 1 节点「直属主管审批」重跑）。
- **第二案例演示页（案例 2 · 差旅报销单撤回修改 + 删除旧按钮 + PRD-only 后台行为）**：[`examples/expense-withdraw-cleanup/review.html`](./examples/expense-withdraw-cleanup/review.html)
  - 使用**完全相同的通用渲染模板（零代码修改）**渲染，同时覆盖新增（`R-01`）、删除（`R-02` 锚定 Before 且在 After 彻底移除）与纯行为规则（`R-03` `prd_only`）。

> 提示：两套公开演示夹具使用明确标注为 `approval_mode: "test_fixture"` 的测试审批记录，并在页面顶部显式提示「测试夹具审批（非人工实时确认）」与「规则模拟原型 · 非真实系统鉴权」。

---

## 2. 快速开始与复现命令

> 环境要求：Node.js 20+（实测通过 Node `v20.10.0` 与 `v24.22.3`），**零第三方 npm 依赖**。

```bash
# 1. 运行 15 项正反确定性回归测试（审批缺失拦截、SHA-256 篡改失效、未决问题阻塞、
#    重复/未知/悬空 ID、超形态拦截、禁止任意 JS、删除项检验、XSS 转义、双案例渲染）
npm test

# 2. 重新校验并构建主演示页（demo/review.html）
npm run build:demo

# 3. 校验并构建第二个案例（不改模板代码）
node src/cli.mjs validate --dir examples/expense-withdraw-cleanup/fixture --inputs examples/expense-withdraw-cleanup/inputs
node src/cli.mjs render --dir examples/expense-withdraw-cleanup/fixture --inputs examples/expense-withdraw-cleanup/inputs --out examples/expense-withdraw-cleanup/review.html

# 4. 运行真实无头 Chrome CDP 浏览器交互验收（需本机安装 Chrome 或 Edge）
node tests/browser-acceptance.mjs
```

### 对新需求执行显式审批与渲染

```bash
# （仅在需求方显式确认草案后执行）生成 SHA-256 绑定的 approval.json
node src/cli.mjs approve --dir <caseDir> --inputs <inputsDir> --by "<确认人>" --mode live_user

# 确定性校验 + 渲染离线单文件 HTML
node src/cli.mjs validate --dir <caseDir> --inputs <inputsDir>
node src/cli.mjs render --dir <caseDir> --inputs <inputsDir> --out <outputHtml>
```

---

## 3. 产品范围与硬边界

- **支持形态（MVP v0.1）**：单张 B 端详情页（`b2b-detail-page`）、**1–2 个角色**、**1–3 个交互场景**、有限声明式动作白名单（`open_editor` / `submit_transition` / `cancel_edit` / `switch_scene` / `apply_patch` / `simulated_notice` / `reset`），禁止任何可执行 JS 注入。
- **超范围处理**：遇到多页面跳转、>2 角色、>3 场景或真实服务端鉴权/数据库/ERP 接口需求时，显式写入 `unsupported_requests` 并提示裁切，不静默丢弃、不为个案写专属渲染器。
- **明确不做（Out of Scope）**：在线生成服务、Web 后端、数据库、RAG、模型训练、插件、多 Agent 编排、代码仓集成、真实审批与系统权限鉴权、QA 自动化、Spec 回写。

---

## 4. 仓库结构

```text
change-review-agent/
  README.md                               # 项目说明、复现命令、真实验证记录与限制
  docs/mvp-spec.md                        # 完整 MVP 规则、数据契约与门禁定义
  .agents/skills/change-review/SKILL.md   # 可复用的仓库级 Skill（含 M3 迭代后的最小阻塞提问规则）
  src/
    hash.mjs                              # 规范化 JSON 与输入目录 SHA-256 摘要
    validate.mjs                          # 确定性校验器与审批/形态/锚点/安全门禁
    render.mjs                            # 零网络依赖的单文件 HTML 通用模板渲染器
    cli.mjs                               # validate / approve / render CLI
  tests/
    validate-and-render.test.mjs          # 15 项正反确定性回归测试
    browser-acceptance.mjs                # 基于 Chrome CDP 的真实浏览器交互验收脚本
  examples/
    rejection-resubmit/                   # 案例 1：采购申请驳回后原单修改重提（含隔离的预期问答）
    expense-withdraw-cleanup/             # 案例 2：差旅报销单撤回修改 + 删除按钮 + PRD-only
  eval/
    cases/                                # 9 个开发用例 + 3 个调优前保留的未见用例（纯输入）
    rubric/scoring-keys.json              # 隔离存放的评分标准与预置澄清回复
    runs/v1/ & eval/runs/v2/              # Direct vs Workflow v1/v2 真实原始落盘结果
    results.md                            # 完整评测对比、失败证据、规则改进与未见集复测记录
  demo/review.html                        # 开箱即用的离线演示页
```

---

## 5. 真实验证记录（Observed Results）

| 验证项 | 执行命令 / 方式 | 实测结果 |
| --- | --- | --- |
| 确定性正反回归测试 | `node tests/validate-and-render.test.mjs`（Node `v24.22.3` 与 `v20.10.0` 双版本实测） | **15/15 PASS**（~90–125ms），覆盖审批缺失、改动 `changes`/`baseline`/`inputs` 导致 SHA-256 失效、未决阻塞问题、重复/未知/悬空 ID、超形态、非法 JS、删除项残留、XSS 转义、PRD-only 与双案例渲染 |
| 真实浏览器交互验收（案例 1） | `node tests/browser-acceptance.mjs`（本地无头 Chrome CDP + 截图人工核查） | **PASS**（0 Console Error / 0 Page Exception）：Before 无编辑入口；After 仅原提交人可见、审批人隐藏；关闭「显示变更标记」后仍可完整编辑与重提；修改事由与数量（`4 → 2`）提交后总金额更新为 `¥13,700.00`、状态变「待审批」、第 1 节点激活、单号 `PR-2026-0418` 与原 3 条历史记录完整保留；双向跳转与重置均通过 |
| 真实浏览器交互验收（案例 2） | `node tests/browser-acceptance.mjs`（不改模板代码） | **PASS**（0 Console Error / 0 Page Exception）：`R-02` 删除按钮「加急催办」在 Before 可定位、在 After 彻底消失；`R-01` 仅申请人可撤回修改并从主管节点重跑；`R-03` 展示为 `PRD-only`；视觉检查发现并修复了右侧 PRD 卡片 `flex-shrink: 0` 高度裁切问题 |
| 失败拦截路径实测 | `examples/expense-withdraw-cleanup/` 在 `Q-01` 未解决且无 `approval.json` 时运行 `approve`/`render` | **PASS**：准确抛出 `UNRESOLVED_BLOCKING_QUESTION`、`UNAPPROVED_CHANGE_ITEM`、`MISSING_APPROVAL`，拒绝输出 HTML |
| AI 评测对比与迭代（M3） | 12 用例（9 开发 + 3 未见保留），同模型（`gemini-4-neon`）隔离对比 Direct vs Workflow v1/v2，详情见 [`eval/results.md`](./eval/results.md) | **Dev 9 例**：Direct 在 5/5 缺规则/冲突/超范围用例上全部未停止并静默编造，且 0/5 通过确定性契约；Workflow v1 全部正确停止且 5/5 首次通过校验，但暴露 `E03`/`E04`/`E07` 过度追问已明文规则（4–5 问）与 `before_overrides` 扁平校验缺口。<br/>**改进后（Workflow v2）**：`E03`/`E04`/`E07` 收敛为 3 问且零重问明文规则；**3 个未见用例（`U01–U03`）** `Q` 3/3 Pass、`U02` 首次草稿即过校验并零模板修改渲染出 63.5KB 离线 HTML（Direct `Q` 1/3 Pass、`A` 0/1 Pass） |

---

## 6. 明确未验证项与已知限制

1. **原生 Codex CLI 端到端未验证**：本机未安装 `codex` CLI，`.agents/skills/change-review/SKILL.md` 已按仓库级 Skill 规范编写并在 DeepSeek Harness 同模型隔离环境中完成多案例实测，但**未在原生 Codex CLI 运行时中直接触发验证**。
2. **仅模拟前端产品规则**：评审页的角色切换与状态流转均为浏览器本地状态模拟，不代表真实后端权限控制、并发锁或数据库落库；本工具也不能阻止拥有本地文件写入权限的人手工伪造 `approval.json`（SHA-256 门禁旨在防止受支持工作流中的漏审与陈旧渲染）。
3. **纯超范围用例的追问收口**：在未见用例 `U03` 中，Workflow v2 正确拦截并列出了全部 3 项硬越界，但顺带多问了 2 个假设裁切后的业务追问，后续可进一步约束「100% 越界时仅提 1 个范围裁切问题」。
4. **仅含合成演示数据**：仓库内所有单据、截图、规则与角色均为虚构合成素材，不含任何公司内部资产。
