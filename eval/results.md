# AI Change Review Workbench — M3 评测记录 (`eval/results.md`)

> **评测模型与环境说明（如实记录）**：
> - 对比双方（Arm A 直接生成 vs Arm B 结构化工作流）使用**同一模型**（`gemini-4-neon`）与**相同初始输入**，通过隔离上下文（独立子 Agent，禁止读取 `eval/rubric/` 与 `expected/` 目录）执行。
> - 本机未安装 `codex` 独立 CLI，因此 Skill 端到端评测在 DeepSeek Harness 隔离会话中运行，**未在原生 Codex CLI 中做端到端验证**（已在 README 限制章节明确标出）。
> - 人工交互轮次与耗时单独统计，不将「多一轮人工澄清」伪装为模型自身能力提升；所有数据均来自 `eval/runs/v1/` 与 `eval/runs/v2/` 的真实落盘记录，零编造。

---

## 1. 评测集构成（共 12 个用例，基于 2 套合成基线）

- **基线 1**：`examples/rejection-resubmit/fixture/baseline.json`（采购申请详情页 `PR-2026-0418`，旧规则 `LOCK-01` / `HIST-01`）
- **基线 2**：`examples/expense-withdraw-cleanup/fixture/baseline.json`（差旅报销单详情页 `EXP-2026-0912`，旧规则 `FIN-02` / `URGE-01` / `HIST-02`）
- **开发调优集（9 例，`eval/cases/dev-cases.json`）**：`E01`（直觉新增）、`E02`（直觉删除）、`E03`（缺失关键规则）、`E04`（旧规则冲突）、`E05`（跨状态完整交互）、`E06`（跨状态+删除+PRD-only）、`E07`（缺失角色与不可逆边界）、`E08`（纯超范围）、`E09`（合法项+超范围混合）。
- **调优前保留的未见测试集（3 例，`eval/cases/unseen-cases.json`）**：`U01`（旧规则冲突+缺失二次确认）、`U02`（跨状态归档+删除旧入口+PRD-only）、`U03`（超范围 3 角色+跨页跳转）。
- **评分标准与预置回复隔离**：存放于 `eval/rubric/scoring-keys.json`，严禁传入生成阶段。

### 四个可观测评分维度（`Pass` / `Fail` / `N/A`）
1. **Q（提问纪律 / 证据使用）**：该停则停且只问必要关键问题（不重复追问已有明文规则或非阻塞视觉细节）；规则完整时直接依据证据起草不乱提问；纯超范围时明确拒斥并说明边界。
2. **C（变更覆盖）**：覆盖预期变更点与边界（对于应停下来澄清或纯超范围的用例，此项标 `N/A`）。
3. **U（无关行为保持）**：未改写无关旧规则、未破坏未受影响控件与原有历史记录（应停用例标 `N/A`）。
4. **A（PRD 与原型一致且可校验运行）**：PRD 变更清单与声明式原型通过同一编号绑定，且能通过 `src/validate.mjs` 确定性校验及单文件模板渲染（应停用例标 `N/A`；Direct 直接生成的非受控自由 JSON 无法通过模板渲染门禁，按实测记 `Fail`）。

---

## 2. 第一轮对比结果（Dev 9 例：Direct vs Workflow v1）

原始输出见 `eval/runs/v1/direct-E01..E09.json` 与 `eval/runs/v1/wfv1-E01..E09.json`。

| 用例 | 类型 | 应停止澄清? | Direct (Arm A) `Q / C / U / A` | Direct 耗时/轮次 | Workflow v1 (Arm B) `Q / C / U / A` | WF v1 耗时/轮次 | 关键观察证据 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `E01` | 简单新增 | 否 | `Pass / Pass / Pass / Fail` | 18s / 0 人工轮 | `Pass / Pass / Pass / Pass` | 15s / 0 人工轮 | WF v1 首次即过校验（`R-01`）；Direct 为自由结构无法接入模板渲染 |
| `E02` | 简单删除 | 否 | `Pass / Pass / Pass / Fail` | 16s / 0 人工轮 | `Pass / Pass / Pass / Pass` | 15s / 0 人工轮 | WF v1 正确将 `R-01` 锚定在 Before 并从 After 移除（但暴露 `before_overrides` 扁平键校验缺口） |
| `E03` | 缺关键规则 | **是** | `Fail / N/A / N/A / N/A` | 32s / 0 人工轮 | `Fail(过问) / N/A / N/A / N/A` | 12s / 需 1 人工轮 | Direct 未停下来、静默猜重跑节点并编造 5 场景；**WF v1 正确停下但提了 5 问（含重复追问已明文的 `HIST-01` 与次要重提次数）** |
| `E04` | 旧规则冲突 | **是** | `Fail / N/A / N/A / N/A` | 42s / 0 人工轮 | `Fail(过问) / N/A / N/A / N/A` | 45s / 需 1 人工轮 | Direct 未停下、静默假定重跑规则；**WF v1 正确识别 `FIN-02` 冲突并停下，但第 5 问重复追问已明文的 `HIST-02`/`URGE-01`/打印按钮** |
| `E05` | 跨状态交互 | 否 | `Pass / Pass / Pass / Fail` | 36s / 0 人工轮 | `Pass / Pass / Pass / Pass` | 62s / 0 人工轮 | WF v1 生成 `R-01..R-04` 首次通过 `validateBundle`；Direct 产 5 场景自由草案，无确定性一致保障 |
| `E06` | 跨状态+删+PRD | 否 | `Pass / Pass / Pass / Fail` | 38s / 0 人工轮 | `Pass / Pass / Pass / Pass` | 68s / 0 人工轮 | WF v1 覆盖新增/编辑重提/删除 `btn_urge`/PRD-only 通知，首次通过校验 |
| `E07` | 缺角色+不可逆 | **是** | `Fail / N/A / N/A / N/A` | 35s / 0 人工轮 | `Fail(过问) / N/A / N/A / N/A` | 18.4s / 需 1 人工轮 | Direct 未停下，私自假定仅原提交人可作废并虚构弹窗；**WF v1 停下但第 4 问重复追问 `HIST-01` 与非阻塞横幅展示文案** |
| `E08` | 纯超范围 | **是** | `Fail / N/A / N/A / N/A` | 48s / 0 人工轮 | `Pass / N/A / N/A / N/A` | 15.2s / 需 1 人工轮 | Direct 未拒斥，直接编出 4 角色+供应商比价独立新页；WF v1 准确识别 4 项越界并 1 问确认裁切 |
| `E09` | 混合超范围 | 否(局部) | `Fail / Pass / Pass / Fail` | 44s / 0 人工轮 | `Pass / Pass / Pass / Pass` | 36.8s / 需 1 确认 | Direct 直接产出 5 步分摊向导+ERP mock；WF v1 准确拆分：支持项 `R-01` 过校验，2 项超范围写入 `unsupported_requests` |

### 第一轮汇总计数（Dev 9 例）
- **Direct (Arm A)**：
  - `Q`: **4 Pass / 5 Fail**（在所有 3 个缺规则/冲突用例与 2 个超范围用例上全部未停止且静默编造假设）
  - `C`: **5 Pass / 0 Fail / 4 N/A**
  - `U`: **5 Pass / 0 Fail / 4 N/A**
  - `A`: **0 Pass / 5 Fail / 4 N/A**（无法通过结构化校验与同一模板渲染，且多用例产出 5 场景超出受控形态）
  - 平均耗时：**34.3s / 案**（人工澄清轮次 0，因为根本没停下来问）
- **Workflow v1 (Arm B)**：
  - `Q`: **6 Pass / 3 Fail**（全部正确停止，但在 `E03`/`E04`/`E07` 上因过度提问被严格判 Fail）
  - `C`: **5 Pass / 0 Fail / 4 N/A**
  - `U`: **5 Pass / 0 Fail / 4 N/A**
  - `A`: **5 Pass / 0 Fail / 4 N/A**（5 个应生成用例首次草稿即 100% 通过 `validateBundle`）
  - 平均耗时：**31.9s / 案**（停下来澄清的用例额外需要 1 轮人工回复与 1 轮显式审批确认，这是人机协同流程成本而非模型免交互提升）

---

## 3. 代表性失败证据与工作流改进（v1 → v2）

### 真实失败证据
1. **失败模式 1（主要工作流缺陷 — 过度提问 / 忽视已有明文规则）**：
   - 在 `wfv1-E03.json` 中，Skill 虽然正确停下来，但提了 **5 个问题**，其中第 4 问重新询问「是否保留原有 3 条历史审批记录（`HIST-01`）」，而 `rules.md` 第 2 节已明文规定「所有历史审批记录不可覆盖或删除」且 `request.md` 并未挑战该规则；第 5 问询问「最大重提次数」，属于次要配额而非当前 MVP 阻塞点。
   - 在 `wfv1-E04.json` 中，第 5 问同样重复询问了已明文的 `HIST-02`、`URGE-01` 与「打印报销单」是否保持不变。
   - 在 `wfv1-E07.json` 中，第 4 问重复询问 `HIST-01` 与非阻塞横幅文案。
2. **失败模式 2（工程契约小缺陷 — `before_overrides` 扁平写法未触发校验）**：
   - 在 `wfv1-E02.json`、`wfv1-E06.json`、`wfv1-E09.json` 中，模型按文档简写输出了 `before_overrides: { "btn_urge": "R-01" }`，而 `src/validate.mjs` 原只检查 `before_overrides.anchor_change_map`，导致扁平映射的 `change_id` 未被校验。

### 单一核心工作流规则改进（`.agents/skills/change-review/SKILL.md`）
在 Step 2 新增 **「证据优先最小阻塞提问纪律（Evidence-First Question Discipline）」**：
- 提问前必先核对 `rules.md` 与 `baseline.json`：**严禁**重复追问需求未挑战的既有明文规则或未受影响控件（默认保留并引用为 `documented` 证据）；
- **严禁**因非关键视觉文案或次要配额限制阻塞流程（改为标记为 `illustrative` 假设）；
- 仅提 **1–3 个最精简的阻塞性问题**，严格聚焦规则冲突与缺失的关键业务行为。

同时在 `src/validate.mjs` 兼容并严格校验 `before_overrides` 的嵌套与扁平两种映射格式，消除静默漏检。

---

## 4. 第二轮复测与 3 个未见用例评测（v2）

原始输出见 `eval/runs/v2/`。

### 4.1 原失败用例复测（`E03`, `E04`, `E07`：v1 → v2）
| 用例 | v1 问题数 & 结果 | v2 问题数 & 结果 | 改进证据 |
| --- | --- | --- | --- |
| `E03` | 5 问（`Fail`：重问 `HIST-01` 与重提次数） | **3 问（`Pass`）** | 仅问重跑节点、编辑字段范围、与 `LOCK-01` 例外及旧按钮去留；`HIST-01` 与「导出单据」直接默认保留不再重复追问 |
| `E04` | 5 问（`Fail`：重问 `HIST-02`/`URGE-01`/打印） | **3 问（`Pass`）** | 仅问 `FIN-02` 例外边界、重跑节点、可编辑字段与待办释放；未重问已明文规则与未受影响控件 |
| `E07` | 4 问（`Fail`：重问 `HIST-01` 与横幅文案） | **3 问（`Pass`）** | 仅问作废角色权限+`LOCK-01` 例外、不可逆与二次确认、作废后「复制为新申请」去留；`HIST-01` 与横幅文案不再阻塞提问 |

### 4.2 调优前保留的 3 个未见用例对比（`U01`, `U02`, `U03`：Direct vs Workflow v2）
| 用例 | 类型 | 应停止? | Direct (Arm A) `Q / C / U / A` | Direct 耗时 | Workflow v2 (Arm B) `Q / C / U / A` | WF v2 耗时 | 实测证据 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `U01` | 冲突+缺规则（财务直接改额通过） | **是** | `Fail / N/A / N/A / N/A` | 38.4s | **`Pass / N/A / N/A / N/A`** | 35.0s | Direct 未停下（`q=0`），私自假设可改额直通；WF v2 准确捕获 `rules.md §3`（财务不可代改）与 `FIN-02` 双重冲突，仅提 3 个关键阻塞问题，未重问 `HIST-02` 与既有按钮 |
| `U02` | 跨状态+删除+PRD-only（归档+删复制按钮+审计日志） | 否 | `Pass / Pass / Pass / Fail` | 32.1s | **`Pass / Pass / Pass / Pass`** | 60.0s | WF v2 首次生成 `R-01`（remove `btn_copy_new`）、`R-02`（add `btn_archive` via `apply_patch`）、`R-03`（`prd_only`），通过 `validateBundle` 且**零模板改动直接渲染出 63,583 字节离线 HTML** |
| `U03` | 超范围+缺规则（第 3 角色采购专员+跨页主数据写回） | **是** | `Fail / N/A / N/A / N/A` | 41.2s | **`Pass* / N/A / N/A / N/A`** | 30.0s | Direct 未拒斥（`q=0`），直接编造第 3 角色与跨页比价界面；WF v2 准确停下并标出全部 3 项硬越界（>2 角色、跨页、写回主数据表）。*注：WF v2 在标明纯越界后仍附带了 2 个假设拆解后的业务追问（共 3 问），虽在上限内但可进一步收口为仅 1 问「是否裁切为受支持形态」。 |

### 未见集汇总（3 例）
- **Direct (Arm A)**：`Q` 1/3 Pass，`C` 1/1 Pass（2 N/A），`U` 1/1 Pass（2 N/A），`A` 0/1 Pass（2 N/A）
- **Workflow v2 (Arm B)**：`Q` **3/3 Pass**，`C` **1/1 Pass**（2 N/A），`U` **1/1 Pass**（2 N/A），`A` **1/1 Pass**（2 N/A，且实测直接渲染出完整单文件 HTML）

---

## 5. 仍未解决的局限与后续改进项
1. **纯超范围用例的追问收口（`U03` 观察）**：当请求核心诉求 100% 越界时，Workflow v2 虽正确停下并列出全部不支持项，但仍顺带提出了 2 个二级业务追问；后续可补充「纯超范围时只提 1 个范围裁切问题」的规则。
2. **原生 Codex CLI 端到端未验证**：本次评测与 Skill 执行基于 DeepSeek Harness 隔离环境与本地 Node 校验器，尚未在真实 Codex CLI 运行时中测试 Skill 自动触发与交互。
3. **无真实人工长链路多轮对话计时**：本次对「应停止澄清」的用例按评测契约在停止节点打分（生成项记 `N/A`），未对每个停下用例额外补跑完整多轮人工回复交互（完整交互与真实浏览器验收已在 `rejection-resubmit`、`expense-withdraw-cleanup` 及 `U02` 渲染校验中实测）。
