# AI Change Review Workbench — MVP 规格说明书 (`docs/mvp-spec.md`)

> 版本：v0.1 (M0 基线)  
> 适用范围：B 端既有业务详情页的局部变更评审工作台（离线单文件 HTML + 仓库级 Skill + 本地确定性校验/渲染器）

---

## 1. 产品定位与范围边界

### 1.1 目标
帮助未参与前置需求讨论的评审人（PM / 设计师 / 研发）快速看懂既有业务界面的局部变更：
1. **改了什么**（Before / After 同位对照 + 编号 `R-xx` 变更清单）
2. **为什么改**（证据来源、与旧规则的冲突、已确认的例外与决策）
3. **新行为是否跑得通**（单文件浏览器可交互的 After 模拟原型 + 角色/场景切换）

本工具是**既有页面增量变更评审工作台**，不是通用页面生成器。

### 1.2 支持的初始页面形态（Supported Shape）
MVP 阶段仅支持以下命名组件与状态模型：
- **页面族 (`page_family`)**：`b2b-detail-page`（单张 B 端业务单据详情页）
- **角色上限**：最多 **2 个角色**（`roles.length <= 2`），用于在评审页内模拟不同视角下的按钮可见性与操作权限
- **交互场景上限**：最多 **3 个交互场景**（`scenes.length <= 3`），如「已驳回详情」「编辑态」「重新提交后-待审批」
- **命名区域组件**：
  - 顶部单据标题与状态徽标（`header_status`）
  - 顶部提示条 / 规则横幅（`status_banner`）
  - 操作按钮栏（`action_bar`，含主操作与辅助操作锚点）
  - 审批进度条 / 流程节点（`approval_flow`）
  - 基础信息键值区（`meta_grid`，支持只读与局部可编辑字段）
  - 明细表格区（`items_table`，支持只读或行内数值编辑）
  - 历史审批/操作记录区（`review_history`）

**超范围处理规则（Scope Violation Rule）**：
当请求超出上述形态（例如要求多页面跳转、3 个以上角色、4 个以上状态场景、复杂自定义图表/拖拽画布、或要求真实后端权限校验/数据库落库）时：
- **必须明确指出不支持的部分**（写入 `changes.json` 的 `unsupported_requests` 并在评审前向需求方说明）；
- **禁止**静默丢弃需求、为单个案例编写临时专属 HTML 渲染器、或宣称交付成功。

### 1.3 明确排除范围（Out of Scope）
- 在线生成服务、Web 后端、数据库、RAG、插件系统
- 模型训练、多 Agent 编排
- 代码仓集成、真实审批流、真实权限鉴权（原型仅做前端产品规则模拟）
- QA 自动化流程、Spec 回写

---

## 2. 证据分离与决策规则

### 2.1 三类证据严格分离
在 `changes.json.evidence` 中必须将输入信息拆分为三类，且每条须引用具体文件名与有意义的区域/章节：

| 证据类别 | 字段 | 能证明什么 | 不能证明什么 |
| --- | --- | --- | --- |
| 视觉证据 | `visual` | 截图可见的布局、文案、状态徽标、字段值、可见控件（引用 `文件名 + 可见区域`） | 不可见的隐藏权限、点击后的后端动作、未截图的页面 |
| 文档证据 | `documented` | 业务规则文档或需求描述中明文写出的规则、流程节点、历史记录规则（引用 `文件名 + 章节/条目`） | 文档未提及的边界条件或默认分支 |
| 假设/待定项 | `assumptions` | 无法由输入直接证明、仅作展示性说明（illustrative）的视觉细节，或明确标注为未知的字段 | 不可用来静默补全关键业务规则 |

### 2.2 冲突识别与提问规则
1. **必须识别与旧规则的冲突**：将新需求与 `rules.md` 中的存量规则逐条比对，冲突写入 `changes.json.conflicts`。
2. **只问影响本次范围的关键问题**：
   - 缺失的**非关键视觉细节**（如按钮颜色、边距、占位文案）可标为 `illustrative`（示意性），不阻塞审批；
   - 缺失的**关键业务规则**（如权限边界、冲突处理方式、重新提交后的审批节点流向、删除后的兜底路径）必须记录为 `open_questions` 且 `blocking: true`，**在获得需求方明确回复前，受影响的变更项禁止进入 `approved` 状态，也禁止静默补全**。
3. **不改写存量规则**：新需求若构成旧规则的受限例外（例如「仅原提交人在已驳回状态可编辑重提」），应将新规则表述为「对旧规则的受限例外」，保留原始旧规则文本与引用。

### 2.3 显式审批与失效规则（Approval Gate）
1. 在生成正式 `review.html` 前，必须向需求方展示具体的变更清单草案（含 `R-xx` 编号、触发/动作/结果/例外、冲突及已确认决策）并等待**一次显式确认**。
2. **Agent 禁止自行审批自己的草案**。
3. 演示夹具（Fixture）可使用 `approval_mode: "test_fixture"` 并在记录与界面中显式标注「测试夹具预置审批，非真实人工实时确认」，不得冒充 live user approval。
4. `approval.json` 必须通过 Node.js `crypto` SHA-256 绑定四份工件摘要：
   - `baseline_sha256`（`baseline.json` 规范化 JSON 摘要）
   - `changes_sha256`（`changes.json` 规范化 JSON 摘要）
   - `prototype_sha256`（`prototype.json` 规范化 JSON 摘要）
   - `inputs_sha256`（输入目录中 `request.md`、`rules.md`、`screenshot.png` 等源文件的组合摘要）
5. 只要上述任一文件发生实质改动，原有 `approval.json` 立即失效，渲染器拒绝生成正式 `review.html`。

---

## 3. 数据契约（Data Contract）

所有 JSON 工件使用 UTF-8 编码，由 `src/validate.mjs` 进行确定性校验。

### 3.1 `baseline.json` — 现有页面结构化基线
```json
{
  "schema_version": "1.0",
  "case_id": "rejection-resubmit",
  "page_family": "b2b-detail-page",
  "page_title": "采购申请详情",
  "record_id": "PR-2026-0418",
  "subtitle": "研发部 · 办公与测试设备采购",
  "roles": [
    { "id": "submitter", "label": "原提交人（林舟）", "description": "单据发起人" },
    { "id": "approver", "label": "审批人（周明）", "description": "财务复核人 / 非提交人视角" }
  ],
  "initial_status": { "code": "rejected", "label": "已驳回", "tone": "danger" },
  "banner": {
    "anchor_id": "status_banner",
    "tone": "danger",
    "title": "该采购申请已驳回并锁定",
    "text": "当前规则下已驳回单据不可修改，如需继续采购请重新发起申请。"
  },
  "approval_flow": {
    "anchor_id": "approval_flow",
    "nodes": [
      { "id": "node_1", "name": "直属主管审批", "owner": "陈默", "status": "approved", "time": "2026-04-18 10:15" },
      { "id": "node_2", "name": "财务复核", "owner": "周明", "status": "rejected", "time": "2026-04-18 14:32" },
      { "id": "node_3", "name": "采购总监终审", "owner": "韩雪", "status": "pending", "time": "" }
    ]
  },
  "meta_fields": [
    { "key": "request_id", "label": "申请单号", "value": "PR-2026-0418", "readonly": true },
    { "key": "applicant", "label": "原提交人", "value": "林舟（研发部）", "readonly": true },
    { "key": "total_amount", "label": "申请总金额", "value": "¥18,600.00", "readonly": true },
    { "key": "budget_code", "label": "预算科目", "value": "RD-2026-Q2-EQ", "readonly": false },
    { "key": "reason", "label": "采购事由", "value": "补充自动化测试机柜与显示器，支撑新版本压测。", "readonly": false }
  ],
  "items": [
    { "id": "item_1", "name": "测试机柜 24U", "spec": "标准静音款", "qty": 1, "unit_price": 6800 },
    { "id": "item_2", "name": "27寸 4K 显示器", "spec": "IPS 专业版", "qty": 4, "unit_price": 2450 },
    { "id": "item_3", "name": "千兆测试交换机", "spec": "24口网管型", "qty": 1, "unit_price": 2000 }
  ],
  "review_history": [
    { "id": "hist_1", "time": "2026-04-18 09:40", "actor": "林舟", "node": "发起申请", "action": "提交", "note": "申请研发测试环境设备采购。" },
    { "id": "hist_2", "time": "2026-04-18 10:15", "actor": "陈默", "node": "直属主管审批", "action": "通过", "note": "业务需要明确，同意采购。" },
    { "id": "hist_3", "time": "2026-04-18 14:32", "actor": "周明", "node": "财务复核", "action": "驳回", "note": "请补充预算归属说明，并核对显示器采购数量是否超出 Q2 额度。" }
  ],
  "controls": [
    { "id": "btn_export", "anchor_id": "btn_export", "label": "导出单据", "style": "secondary", "visible_roles": ["submitter", "approver"], "simulated_notice": "模拟行为：触发导出 PDF（本次变更未修改此控件）。" },
    { "id": "btn_copy_new", "anchor_id": "btn_copy_new", "label": "复制为新申请", "style": "secondary", "visible_roles": ["submitter"], "simulated_notice": "模拟行为：以当前内容新建草稿单（旧版兜底入口）。" }
  ],
  "unknown_fields": []
}
```

### 3.2 `changes.json` — 唯一权威变更清单
每条变更（`changes[]`）必须包含：
- `id`: 唯一编号（格式 `R-01`, `R-02`, ...），修订中保持稳定
- `kind`: `"add"` | `"modify"` | `"remove"`
- `title`: 简短标题
- `summary`: 一句话摘要
- `status`: `"approved"` | `"pending"`
- `evidence_refs`: 数组，引用 `filename` + `region` + `type` (`visual` | `documented` | `clarification`)
- `before_rule`: 变更前规则/现状
- `after_rule`: 变更后规则/目标行为
- `trigger`: 触发条件（角色 + 状态 + 动作）
- `action`: 系统/用户执行动作
- `result`: 变更后状态与界面/数据结果
- `exception`: 边界与例外说明（不改写无关旧规则）
- `scenarios`: 场景步骤数组
- `acceptance_criteria`: 可验证验收标准数组
- `target`: 主定位目标（PRD 卡片点击时默认跳转至此位置）
  - 可视化定位：`{ "mode": "visual", "view": "before" | "after" | "both", "scene_id": "<scene_id>", "anchor_id": "<anchor_id>", "role_id": "<optional role_id>" }`
    - `kind === "remove"` 时，`target.view` 必须为 `"before"`，且该 `anchor_id` 必须存在于 Before 基线控件/区域中、且在 After 对应场景中不存在！
  - 纯行为/无视觉锚点：`{ "mode": "prd_only", "reason": "<为什么无有效页面视觉锚点>" }`
- `secondary_targets`（可选数组）：当同一条 `R-xx` 同时修改多处界面元素（例如新增主按钮的同时更新了顶部提示横幅文案/样式）时，可在此声明附加可视化锚点 `[{ "view": "after", "scene_id": "...", "anchor_id": "status_banner", "role_id"?: "..." }]`；原型上每一处标记均会跳回同一条 PRD 卡片，而 PRD 卡片点击跳往 `target` 主位置。

顶层字段还包括：
- `schema_version`, `case_id`, `title`, `created_at`
- `input_refs`: `{ screenshot, rules, request }`
- `evidence`: `{ visual: [], documented: [], assumptions: [] }`
- `conflicts`: `[{ id, rule_ref, description, resolution_status }]`
- `open_questions`: `[{ id, question, blocking, status, affected_change_ids, answer, answered_by }]`
- `unsupported_requests`: `[{ description, reason }]`

### 3.3 `prototype.json` — 声明式场景与有限动作集
禁止任何可执行 JS 字符串（校验器会拒绝含 `script`/`eval`/`function`/`onClick` 字符串等字段）。
顶层结构：
- `schema_version`, `case_id`, `page_family` (`"b2b-detail-page"`)
- `initial_view`: `"after"` | `"before"`
- `initial_role_id`: 必须在 `baseline.roles` 中
- `initial_scene_id`: 必须在 `scenes` 中
- `before_overrides`: 可选，用于在 Before 视图展示待删除项（`remove`）的变更标记锚点映射 `{ anchor_id -> change_id }`
- `scenes`: 数组（1..3 项），每项定义：
  - `id`, `label`, `description`
  - `status`: `{ code, label, tone }`
  - `banner`: `{ anchor_id, tone, title, text, change_ids? }`
  - `approval_flow`: `{ nodes: [...], change_ids? }`
  - `editable`: `boolean`（为 true 时，开放 `editable_fields` 表单输入与 `editable_items` 数量调整）
  - `editable_fields`: 可编辑字段 key 列表（如 `["budget_code", "reason"]`）
  - `editable_items`: `boolean`（是否允许编辑明细数量）
  - `controls`: 按钮列表，每项声明：
    - `id`, `anchor_id`, `label`, `style` (`primary` | `secondary` | `danger`), `visible_roles`, `change_ids?`, `action`
  - `anchors`: 额外锚点映射 `[{ anchor_id, change_id, label }]`
  - `preserve_history`: `boolean`
  - `append_history_on_enter`（通过 `submit_transition` 动作参数触发，不写 JS）

**有限声明式动作集（Finite Action Types）**：
1. `open_editor`: `{ "type": "open_editor", "target_scene_id": "editing", "change_id": "R-01" }` — 切换到编辑态场景，并将当前字段值载入草稿缓冲
2. `update_field`: 由编辑态输入框自动绑定到 `editable_fields`（仅允许修改 `baseline.meta_fields` 中声明且 `readonly: false` 的字段，以及 `editable_items: true` 时的明细数量）
3. `submit_transition`: `{ "type": "submit_transition", "target_scene_id": "resubmitted", "change_id": "R-02", "require_non_empty": ["budget_code", "reason"], "preserve_history": true, "append_history": { "actor_from_role": true, "node": "重新提交", "action": "修改并重提", "note_prefix": "修改后重新提交：" }, "toast": "..." }`
4. `cancel_edit`: `{ "type": "cancel_edit", "target_scene_id": "rejected_after" }` — 放弃未保存草稿，返回指定场景
5. `switch_scene`: `{ "type": "switch_scene", "target_scene_id": "...", "change_id?": "...", "toast?": "..." }`
6. `apply_patch`: `{ "type": "apply_patch", "target_scene_id": "...", "change_id": "...", "patch_meta": { ... }, "append_history": { ... }, "toast": "..." }` — 用于单步状态/字段变更（如撤回审批、作废、标记加急）
7. `simulated_notice`: `{ "type": "simulated_notice", "message": "..." }` — 用于未受本次变更影响的基线按钮提示
8. `reset`: 工具栏全局重置，将单据数据、场景、历史记录恢复到初始快照

### 3.4 `approval.json` — 审批记录与完整性绑定
```json
{
  "schema_version": "1.0",
  "case_id": "rejection-resubmit",
  "approval_id": "APR-DEMO-001",
  "approval_mode": "test_fixture",
  "is_live_user_approval": false,
  "notice": "此审批记录仅用于合成演示夹具的本地验证，不代表真实需求方实时确认。",
  "approved_by": "test-fixture-reviewer",
  "approved_at": "2026-12-31T16:30:00+08:00",
  "approved_change_ids": ["R-01", "R-02"],
  "digests": {
    "baseline_sha256": "...",
    "changes_sha256": "...",
    "prototype_sha256": "...",
    "inputs_sha256": "..."
  }
}
```

---

## 4. 校验器硬性门禁（Validation Rules）

`src/validate.mjs` 在渲染正式 `review.html` 前必须全部通过：
1. **审批门禁**：`approval.json` 必须存在；`approved_change_ids` 必须与 `changes.json` 中全部变更 ID 完全匹配；四项 SHA-256 摘要必须与当前文件内容严格一致。
2. **未决问题门禁**：`open_questions` 中任何 `blocking: true` 的问题若 `status !== "resolved"`，拒绝渲染。
3. **变更状态门禁**：所有变更项必须 `status === "approved"`；不允许重复 `R-xx` ID；ID 必须符合 `^R-\d{2,}$`。
4. **形态边界门禁**：`page_family === "b2b-detail-page"`；`roles.length` 在 `1..2`；`scenes.length` 在 `1..3`。
5. **引用完整性门禁**：
   - `prototype.json` 引用的所有 `change_id` 必须存在于 `changes.json`（禁止未知 ID）；
   - 每个 `changes.json` 中 `target.mode === "visual"` 的条目，其 `anchor_id` 与 `scene_id` 必须能在基线（Before）或原型场景（After）中被解析（禁止悬空锚点）；
   - `kind === "remove"` 的视觉目标必须位于 `before` 且在 `after` 对应场景中不存在；
   - `target.mode === "prd_only"` 必须提供非空 `reason`；
   - 所有受支持的 `changes.json` 变更 ID 必须在最终 HTML 产物中可追踪（source-to-output ID coverage）。
6. **结构化差异覆盖门禁（禁止未申报改动通过校验）**：对 `prototype.json` 中与 `baseline.json` 处于同一可比业务状态的场景（`initial_scene_id` 或与 `baseline.initial_status.code` 相同的非编辑态场景），逐项对比控件增删、控件文案（`label`）、可见角色（`visible_roles`）、按钮样式（`style`）、顶部提示横幅（`tone`/`title`/`text`）、状态徽标与审批进度；任何未被 `changes.json` 的 `target` 或 `secondary_targets` 覆盖的差异必须报错，明确指出场景 ID、控件/区域与差异类型；用户操作后流转出的新业务状态（如编辑态、重提后待审批态）不误报为未申报差异。
7. **安全性门禁**：禁止 `prototype.json` 中出现非白名单动作类型或可执行代码模式；渲染时对所有文本做 HTML 转义，嵌入 `<script type="application/json">` 时转义 `</` 防注入。

---

## 5. 评审页交互与验收标准（`review.html`）

1. **紧凑双栏布局**：左侧为交互原型工作区，右侧为变更清单与内嵌 PRD 面板；窄屏（`<= 960px`）自动上下堆叠。
2. **顶部控制栏**：
   - `Before（变更前）` / `After（变更后）` 视图切换
   - `显示变更标记` 开关（关闭标记仅隐藏高亮徽章，**不得禁用原型交互**）
   - 角色切换器（模拟不同角色视角，明确注明「模拟产品规则，非真实系统鉴权」）
   - 场景状态显示 + `重置初始场景` 按钮
3. **同位稳定性**：Before 与 After 中，相同单据信息（单号、总金额、采购明细、历史审批记录）与未受影响控件（如「导出单据」）保持在相同结构位置。
4. **双向导航**：
   - **PRD → 原型**：点击右侧 `R-01` / `R-02` 卡片，自动切换到该变更对应的 `Before/After` 视图、角色与场景，高亮并滚动到目标锚点（`prd_only` 项则在卡片上明确提示「纯行为规则，无独立视觉锚点」）；
   - **原型 → PRD**：点击左侧页面上的 `R-01` / `R-02` 标记徽章，自动激活、展开并滚动到右侧对应的 PRD 卡片。
5. **纯离线单文件**：零外部 `<link>` / `<script src>` / 远程字体 / 网络请求，直接双击或 `file://` 打开即可完整运行。

---

## 6. 里程碑退出验收（M0–M3）

- **M0**：范围清晰、`docs/mvp-spec.md` 与 `README.md` 齐备、首套虚构案例输入及独立的预期问题/答案/验收清单完成。
- **M1**：通用校验器、SHA-256 审批门禁、HTML 渲染器、`demo/review.html`、正反回归测试全部通过，并在真实浏览器中完成交互验收。
- **M2**：完成仓库级 `.agents/skills/change-review/SKILL.md`，不改渲染模板代码跑通第二个完全不同的 B 端详情页需求（含删除项与纯行为项），验证审批拦截与失败路径。
- **M3**：建立 10–12 个评测用例（保留 2–3 个未见用例用于调优后复测），真实对比直接生成与结构化工作流，记录真实失败案例、改进 1 条工作流规则并在未见用例上复测，更新 README 与完整验证记录。
