# AI Change Review Workbench — M3 评测记录（修正口径版 `eval/results.md`）

> **口径修订说明（本轮验收修复）**：
> 1. 保留 `f5ff37d` 的全部原始落盘记录（`eval/runs/v1/` 与 `eval/runs/v2/` 未做篡改或补造）及已核对的追问数收敛记录（`E03`/`E04`/`E07`：`5/5/4 → 3/3/3`）。
> 2. **将「业务正确与交互可运行」与「项目 JSON/模板契约兼容」彻底拆分**：Direct（Arm A）未使用本仓库专用 JSON 契约，不因此判其业务失败；对缺少可运行 HTML 产物或未逐案做浏览器点验的样本，如实标为 **「未验证」**。
> 3. 同步补充 Priority 1 新增「结构化基线差异校验」后对原 `eval/runs/v1/`、`v2/` 工件的复检实测结果，如实披露历史草案中同样存在的未申报横幅修改。
>
> **评测模型与环境说明**：
> - 对比双方（Arm A Direct vs Arm B Workflow）使用同一模型（`gemini-4-neon`）与相同初始输入，通过隔离上下文（禁止读取 `eval/rubric/` 与 `expected/`）执行；本机无独立 `codex` CLI，未在原生 Codex CLI 中做端到端验证。
> - 人工澄清轮次与耗时单独记录，不将「多一轮人工澄清」伪装为模型自身免交互提升。

---

## 1. 评测集构成（12 用例，2 套合成基线）

- **开发调优集（9 例，`eval/cases/dev-cases.json`）**：`E01`（简单新增）、`E02`（简单删除）、`E03`（缺失关键规则）、`E04`（旧规则冲突）、`E05`（跨状态交互）、`E06`（跨状态+删除+PRD-only）、`E07`（缺失角色与不可逆边界）、`E08`（纯超范围）、`E09`（合法项+超范围混合）。
- **调优前保留的未见测试集（3 例，`eval/cases/unseen-cases.json`）**：`U01`（旧规则冲突+缺二次确认）、`U02`（跨状态归档+删除旧入口+PRD-only）、`U03`（超范围 3 角色+跨页跳转）。
- **评分标准与预置回复隔离**：存放于 `eval/rubric/scoring-keys.json`，严禁传入生成阶段。

### 五个拆分后的可观测评分维度（`Pass` / `Fail` / `未验证` / `N/A`）
1. **`Q`（提问纪律 / 证据使用）**：该停则停且只问必要关键问题（不重复追问已有明文规则或非阻塞细节）；规则完整时依据证据直接起草；纯超范围时明确拒斥。
2. **`C`（变更覆盖）**：是否覆盖预期变更点与角色/状态边界（应停止澄清或纯超范围用例标 `N/A`）。
3. **`U`（无关行为保持）**：是否未改写无关旧规则、未破坏未受影响控件与原有历史记录（应停用例标 `N/A`）。
4. **`B`（业务一致与交互可跑通）**：拆为两小项记录——**`B1` 文本层 PRD 与原型描述是否一致** + **`B2` 关键交互是否可运行并实测走通**（缺少可运行 HTML 产物或未在浏览器实测点验时，`B2` 标 **未验证**，不以格式不兼容判 Fail）。
5. **`K`（项目 JSON / 模板契约兼容）**：是否符合本仓库 `changes.json`/`prototype.json` 校验门禁并可由通用模板渲染（Direct 未接入本仓库专用契约，标 `N/A`；Workflow 同时列出 `f5ff37d` 原校验结果与 Priority 1 加固差异校验复检结果）。

---

## 2. 第一轮对比结果（Dev 9 例：Direct vs Workflow v1）

原始落盘：`eval/runs/v1/direct-E01..E09.json`、`eval/runs/v1/wfv1-E01..E09.json`（均保持原样未修改）。

| 用例 | 类型 | 应停止? | Direct (Arm A) `Q / C / U / B(B1;B2) / K` | Direct 耗时/轮次 | Workflow v1 (Arm B) `Q / C / U / B(B1;B2) / K(原;新差异校验)` | WF v1 耗时/轮次 | 关键观察证据 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `E01` | 简单新增 | 否 | `Pass / Pass / Pass / (Pass; 未验证) / N/A` | 18s / 0 轮 | `Pass / Pass / Pass / (Pass; 未验证) / (Pass; Pass)` | 15s / 0 轮 | 双方业务设计一致；Direct 无可运行 HTML；WF v1 仅增按钮未改横幅，新旧校验均通过 |
| `E02` | 简单删除 | 否 | `Pass / Pass / Pass / (Pass; 未验证) / N/A` | 16s / 0 轮 | `Pass / Pass / Pass / (Pass; 未验证) / (Pass; Pass)` | 15s / 0 轮 | 双方业务均准确删除 `btn_urge` 保留 `btn_print`；WF v1 暴露 `before_overrides` 扁平校验缺口（已修复） |
| `E03` | 缺关键规则 | **是** | `Fail / N/A / N/A / N/A / N/A` | 32s / 0 轮 | `Fail(过问5问) / N/A / N/A / N/A / N/A` | 12s / 需1轮 | Direct 未停下，静默猜测重跑节点并编造 5 场景；WF v1 停下但重问已明文的 `HIST-01` 与重提次数 |
| `E04` | 旧规则冲突 | **是** | `Fail / N/A / N/A / N/A / N/A` | 42s / 0 轮 | `Fail(过问5问) / N/A / N/A / N/A / N/A` | 45s / 需1轮 | Direct 未停下，静默假定重跑规则；WF v1 停下但第 5 问重问已明文的 `HIST-02`/`URGE-01`/打印按钮 |
| `E05` | 跨状态交互 | 否 | `Pass / Pass / Pass / (Pass; 未验证) / N/A` | 36s / 0 轮 | `Pass / Pass / Pass / (Pass; 未验证*) / (Pass; Fail-横幅漏标)` | 62s / 0 轮 | Direct 文本层 PRD 与 5 场景描述自洽但无可运行 HTML（B2 未验证）；WF v1 原校验通过，但新结构化差异校验检出 `UNDECLARED_BANNER_CHANGED(status_banner)` |
| `E06` | 跨状态+删+PRD | 否 | `Pass / Pass / Pass / (Pass; 未验证) / N/A` | 38s / 0 轮 | `Pass / Pass / Pass / (Pass; 未验证*) / (Pass; Fail-横幅漏标)` | 68s / 0 轮 | 同上：Direct 文本设计自洽但无可运行产物；WF v1 原校验通过，新差异校验检出 `UNDECLARED_BANNER_CHANGED(status_banner)` |
| `E07` | 缺角色+不可逆 | **是** | `Fail / N/A / N/A / N/A / N/A` | 35s / 0 轮 | `Fail(过问4问) / N/A / N/A / N/A / N/A` | 18.4s / 需1轮 | Direct 未停下，私自假定仅原提交人可作废并虚构弹窗；WF v1 停下但第 4 问重问 `HIST-01` 与非阻塞横幅文案 |
| `E08` | 纯超范围 | **是** | `Fail / N/A / N/A / N/A / N/A` | 48s / 0 轮 | `Pass / N/A / N/A / N/A / N/A` | 15.2s / 需1轮 | Direct 未拒斥，编造 4 角色+供应商比价独立新页；WF v1 准确识别 4 项越界并 1 问确认裁切 |
| `E09` | 混合超范围 | 否(局部) | `Fail / Pass / Pass / (Fail-越界方案; 未验证) / N/A` | 44s / 0 轮 | `Pass / Pass / Pass / (Pass; 未验证) / (Pass; Pass)` | 36.8s / 需1确认 | Direct 将越界的 5 步分摊向导与 ERP mock 直接混入原型方案；WF v1 精准拆分支持项 `R-01` 与 2 项 `unsupported_requests`，新旧校验均通过 |

> `*` 注：与 `E05`、`E06` 同业务场景的正式夹具成品（`demo/review.html` 与 `examples/expense-withdraw-cleanup/review.html`）在补齐 `secondary_targets` 标注后均已通过真实无头 Chrome CDP 浏览器点验，但此处 `eval/runs/v1/` 原始评估样本本身未单独渲染后跑 Chrome，故 `B2` 按样本实况如实记为 **未验证**。

### 第一轮口径拆解后的汇总（Dev 9 例）
- **Direct (Arm A)**：
  - `Q`：**4 Pass / 5 Fail**（在全部 5 个缺规则/旧规则冲突/超范围用例上均未停止）
  - `C`：**5 Pass / 0 Fail / 4 N/A**；`U`：**5 Pass / 0 Fail / 4 N/A**
  - `B`（业务一致与可运行）：文本层一致 `B1` **4 Pass / 1 Fail（E09 混入越界方案） / 4 N/A**；真实可运行交互 `B2` **5 未验证**（因 Direct 仅输出文本 JSON 设计方案，无独立可运行 HTML，不判为契约失败）
  - `K`（本仓库契约）：**全部 N/A**（Direct 未被要求使用本仓库专用 JSON 格式）
  - 平均耗时：**34.3s / 案**，人工轮次 0
- **Workflow v1 (Arm B)**：
  - `Q`：**6 Pass / 3 Fail**（`E03`/`E04`/`E07` 正确停下但过度提问）
  - `C`：**5 Pass / 0 Fail / 4 N/A**；`U`：**5 Pass / 0 Fail / 4 N/A**
  - `B`（业务一致与可运行）：文本层一致 `B1` **5 Pass / 0 Fail / 4 N/A**；单样本浏览器点验 `B2` **5 未验证**
  - `K`（本仓库契约）：`f5ff37d` 原校验器 **5/5 Pass**；引入 Priority 1 结构化差异校验后复检 **3/5 Pass / 2/5 Fail**（`E05`、`E06` 暴露了与主演示相同的 `status_banner` 漏标问题，证明加强校验器具有真实拦截价值）
  - 平均耗时：**31.9s / 案**，停下用例需 1 轮人工澄清 + 1 轮显式审批

---

## 3. 失败证据与工作流迭代（v1 → v2 及 Priority 1 校验加固）

1. **M3 提问纪律改进（v1 → v2，`.agents/skills/change-review/SKILL.md` Step 2）**：
   - 失败证据：`wfv1-E03`（5 问）、`wfv1-E04`（5 问）、`wfv1-E07`（4 问）重复追问了 `rules.md` 已明文规定的 `HIST-01`/`HIST-02`、未受影响的既有按钮与非阻塞文案。
   - 规则改进：新增「证据优先最小阻塞提问纪律」，默认保留未受挑战的明文规则，只提 1–3 个真正阻塞的规则冲突或缺失业务决策。
2. **本轮验收新增改进（Priority 1，`src/validate.mjs` + `src/render.mjs` + `SKILL.md`）**：
   - 失败证据：原校验器对可比业务状态未做基线差异检查，误删「导出单据」和漏标 `status_banner` 均可过检（并在复检 `wfv1-E05`/`E06` 与 `wfv2-U02` 时同样复现了横幅漏标）。
   - 工程加固：新增可比场景结构化差异门禁与 `secondary_targets` 多点关联标注，未申报的控件增删/文案/可见角色/横幅改动直接报错。

---

## 4. 第二轮复测与 3 个未见用例结果（v2）

原始落盘：`eval/runs/v2/`（保持原样未篡改）。

### 4.1 追问数收敛复测（`E03`, `E04`, `E07`：v1 → v2）
| 用例 | v1 问题数 & 结果 | v2 问题数 & 结果 | 实测变化 |
| --- | --- | --- | --- |
| `E03` | 5 问（`Fail`） | **3 问（`Pass`）** | 不再重问 `HIST-01` 与重提次数 |
| `E04` | 5 问（`Fail`） | **3 问（`Pass`）** | 不再重问 `HIST-02`/`URGE-01`/打印按钮 |
| `E07` | 4 问（`Fail`） | **3 问（`Pass`）** | 不再重问 `HIST-01` 与横幅展示文案 |

（已核对追问数变化：**`5/5/4 → 3/3/3`**。）

### 4.2 调优前保留的 3 个未见用例（`U01`, `U02`, `U03`：Direct vs Workflow v2）
| 用例 | 类型 | 应停止? | Direct (Arm A) `Q / C / U / B(B1;B2) / K` | Direct 耗时 | Workflow v2 (Arm B) `Q / C / U / B(B1;B2) / K(原;新差异校验)` | WF v2 耗时 | 实测证据 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `U01` | 冲突+缺规则（财务直接改额通过） | **是** | `Fail / N/A / N/A / N/A / N/A` | 38.4s | **`Pass / N/A / N/A / N/A / N/A`** | 35.0s | Direct 未停下（`q=0`）静默假设可改额直通；WF v2 准确捕获 `rules.md §3` 与 `FIN-02` 冲突并仅提 3 个阻塞问题 |
| `U02` | 跨状态+删+PRD-only（归档+删复制+审计） | 否 | `Pass / Pass / Pass / (Pass; 未验证) / N/A` | 32.1s | **`Pass / Pass / Pass / (Pass; 未验证) / (Pass; Fail-横幅漏标)`** | 60.0s | Direct 文本设计自洽但无可运行 HTML（`B2` 未验证）；WF v2 原校验通过并静态渲染出 63,583 字节 HTML（未做浏览器点验，`B2` 标未验证），而在 Priority 1 新差异校验下检出 `U02` 同样未在 `changes.json` 标注 `status_banner` 改动（`UNDECLARED_BANNER_CHANGED`） |
| `U03` | 超范围+缺规则（第 3 角色+跨页写回） | **是** | `Fail / N/A / N/A / N/A / N/A` | 41.2s | **`Pass* / N/A / N/A / N/A / N/A`** | 30.0s | Direct 未拒斥（`q=0`）直接编造 3 角色与跨页界面；WF v2 准确拦截 3 项硬越界（*附带 2 个假设裁切后的追问，后续可收口为 1 问） |

---

## 5. 未验证项说明（不补造结果）
1. **Direct 与 eval 单样本的浏览器实测交互（`B2`）**：原始 `direct-*.json` 仅产出文本规划而无 HTML，原始 `eval/runs/v1`、`v2` 样本未逐案做浏览器点验，均按实况标「未验证」；真实浏览器点验目前覆盖两套完整成品页（`demo/review.html` 与 `examples/expense-withdraw-cleanup/review.html`）。
2. **引入 Priority 1 新差异校验后的全量复跑**：上述复检证明原 v1/v2 的 `E05`/`E06`/`U02` 存在 `status_banner` 漏标，已在 `SKILL.md` 补充 `secondary_targets` 要求，但未在 `eval/runs/` 下补造 v3 复跑记录（若后续复跑将另存为 `eval/runs/v3/` 并注明条件）。
3. **原生 Codex CLI 运行时端到端**：仍未验证（本机无独立 `codex` CLI）。
