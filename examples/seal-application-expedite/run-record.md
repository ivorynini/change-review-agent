# 真输入运行记录：用印申请加急（`examples/seal-application-expedite/`）

## 1. 运行环境与诚实状态声明
- **实际运行环境**：**DeepSeek Harness**（本机检查 `Get-Command codex` 为空，未安装独立 Codex CLI；**原生 Codex CLI 端到端未验证**，不写作原生 Codex 已验收）。
- **当前阶段状态**：**已完成全流程本地验收**（读图 → 证据拆解 → 冲突识别 → 用户实时澄清 `Q-01`/`Q-02` → 展示完整草案 → 用户显式批准 `R-01`/`R-02`/`R-03` → 写入 `live_user` 审批 `APR-SEAL-LIVE-001` → 校验渲染 `review.html` → 真实无头 Chrome CDP 逐项点验通过）。
- **门禁与发布边界**：
  - 严格区分「回答澄清问题」与「显式批准草案」，收到用户单独的显式批准指令后才写入 `approval_mode: "live_user"` 并渲染 HTML；
  - 未推送 GitHub，未开启 GitHub Pages。

---

## 2. 用户实时澄清决策记录
- **`Q-01`（加急流转与队列范围）**：保留法务审核，不跳过任何节点。成功申请加急后，单据仍为「法务审核中」，另显示「已加急」标记。PRD 说明法务队列内优先处理；本次原型不做队列页面。
- **`Q-02`（权限、必填与防重）**：仅原申请人可在「法务审核中」发起加急，且必须填写非空的加急原因。同一单据成功申请后不可重复申请。法务审核人可查看加急标记和原因，但不能代申请。

---

## 3. 完整待确认变更清单（状态均为 `pending`，待用户显式确认）
- **`R-01`（`add` · 主定位 `legal_review_after / btn_apply_expedite` + 联动 `status_banner`）**：法务审核中仅向原申请人开放「申请加急用印」入口并更新顶部提示横幅，点击进入填写态且强制校验「加急原因」非空（留空阻断提交）；Before 与法务审核人视角不可见。
- **`R-02`（`modify` · 主定位 `expedited / header_status` + 联动 `field_expedite_reason`、`review_history`）**：提交非空加急原因后，保留主状态「法务审核中」并新增「已加急」徽标，保留全部 3 个审批节点（不跳过法务审核），展示只读加急原因与新增历史记录（保留原 2 条记录），隐藏「申请加急用印」防止重复申请；法务审核人视角可查看「已加急」标记与原因但不可代申请。
- **`R-03`（`modify` · `prd_only`）**：法务待审队列内优先调度处理（PRD 规则说明，本次单详情页原型不做队列页面）。

---

## 4. 校验器实测记录
1. **结构与基线差异预校验（`--allow-unapproved`）**：`Validation PASSED (3 changes: R-01, R-02, R-03)`（exit code 0）。
2. **正式门禁拦截（未审批状态）**：运行 `node src/cli.mjs validate --dir examples/seal-application-expedite/draft --inputs examples/seal-application-expedite/inputs` 返回 `exit code 1`，报 `UNAPPROVED_CHANGE_ITEM`（`R-01`、`R-02`、`R-03`）与 `MISSING_APPROVAL`。
3. **独立复验「结构完整夹具 + 1 个未决阻塞问题」**：
   - 使用结构完整的临时副本（`baseline.json` + `changes.json` + `prototype.json` 全部齐全有效，仅将 `Q-01.status` 置为 `pending`）：
   - 运行 `node src/cli.mjs approve` → `exit code 1`，不写 `approval.json`，stderr 明确仅报 `UNRESOLVED_BLOCKING_QUESTION`；
   - 构造匹配 SHA-256 的 `approval.json` 后运行 `node src/cli.mjs render` → `exit code 1`，不写 HTML，stderr 明确仅报 `UNRESOLVED_BLOCKING_QUESTION`（不再出现 `MISSING_PROTOTYPE`）。
   - 该场景已固化为自动化回归测试第 19 项（`tests/validate-and-render.test.mjs`）。

---

## 5. 用户批准后的生成与浏览器点验记录（已完成）
- [x] 用户明确确认批准 `R-01` / `R-02` / `R-03` 变更清单
- [x] 写入 `draft/approval.json`（`approval_mode: "live_user"`, `approval_id: "APR-SEAL-LIVE-001"`）并渲染 `examples/seal-application-expedite/review.html`（76,467 字节）
- [x] 运行真实无头 Chrome CDP 浏览器验收（`node tests/browser-acceptance.mjs`）及人工核查 3 张实测截图，全部通过（0 Console Error / 0 Page Exception）：
  - **Before 视图**：无「申请加急用印」按钮，无「加急原因」字段；
  - **原因留空拦截**：原申请人点击「申请加急用印」后不填原因直接提交 → 停留在填写态，显示红色校验提示「请填写必填项：加急原因」，不修改状态、不写历史记录（实测过程中同时暴露并修复了编辑态临时丢弃历史记录列表展示的 `render.mjs` 缺陷，已同步重渲染全部 3 份 HTML 并复测通过）；
  - **非空提交后状态与节点**：主状态仍为「法务审核中」，旁侧显示「已加急」标记；全部 3 个审批节点保留（节点 1 已通过、节点 2 法务合规审核仍为审批中、节点 3 未开始，不跳过任何节点）；原 2 条历史记录完整保留并追加第 3 条加急记录；
  - **禁止重复申请**：提交成功后原申请人视角不再显示「申请加急用印」按钮；
  - **法务审核人视角**：未加急与已加急状态下均无「申请加急用印」按钮（不能代申请），已加急状态下可清晰查看「已加急」标记、加急原因与 3 条历史记录。
