# 真输入运行记录：用印申请加急（`examples/seal-application-expedite/`）

## 1. 运行环境与诚实状态声明
- **原生 Codex CLI 运行时**：**未验证**（本机检查 `Get-Command codex` 为空，仅安装了 ChatGPT Desktop 应用，无可用的独立 Codex CLI 执行环境）。
- **本次实际执行方式**：在 DeepSeek Harness 会话中严格按 `.agents/skills/change-review/SKILL.md` 执行了真实输入的前半程——**读图（`read_image`）→ 读需求与规则 → 证据拆解 → 冲突识别与阻塞提问 → 生成未审批草案**，并在人工澄清与显式确认门禁处**真实停下**。
- **严守门禁（零冒充）**：
  - 未预喂任何 `baseline.json`、`changes.json` 或预置答案；
  - **未**自行签发 `approval_mode: "live_user"`，也**未**使用 `test_fixture` 冒充真实运行；
  - 尚未生成 `prototype.json`、`approval.json` 与正式 `review.html`；
  - 运行 `node src/cli.mjs validate --dir examples/seal-application-expedite/draft --inputs examples/seal-application-expedite/inputs` 实测返回 `exit code 1`（`MISSING_PROTOTYPE`），明确阻断渲染。

---

## 2. 原始输入文件（可检查）
1. `inputs/screenshot.png`（新合成的 1280×920「用印申请详情 `SEAL-2026-0309`」截图）
2. `inputs/request.md`（短需求：紧急签约场景下希望增加「申请加急用印」按钮，优先安排盖章）
3. `inputs/rules.md`（简短规则：三级审批、`SEAL-01` 顺序排队不支持跳过法务或插队、`SEAL-02` 历史留痕不可删除、双角色说明）

---

## 3. Step 1 读图与证据拆解产出
已落盘至 `draft/baseline.json` 与 `draft/changes.json`：
- **视觉证据（`screenshot.png`）**：单号 `SEAL-2026-0309`、状态「法务审核中」、右上仅「下载附件」「撤回申请」两个按钮、蓝色横幅引用 `SEAL-01` 提示按提交顺序排队、审批进度节点 2「法务合规审核（陆遥 · 排队第 9 位）」审批中、2 条历史记录。
- **文档证据（`rules.md` / `request.md`）**：三级串行节点、`SEAL-01` 排队与必审规则、`SEAL-02` 留痕规则（未受本次需求挑战，默认保留，不重复追问）。
- **明确标注的未知项（`unknown_fields`）**：后台排队排序算法、加急额度、通知通道，以及截图无法证明的后端按钮鉴权实现。

---

## 4. Step 2 冲突识别与阻塞追问（待用户确认）
- **识别冲突 `C-01`**：需求「优先安排盖章」与既有规则 `SEAL-01`（法务审核按提交顺序排队，不支持跳过法务或插队）直接冲突。
- **待用户回复的 2 个阻塞性问题**：
  1. **`Q-01`（加急语义与法务节点流转）**：点击「申请加急用印」后，是作为 `SEAL-01` 的受限例外**仅在法务队列内标记加急优先处理（仍须经过节点 2 法务合规审核）**，还是允许**跳过法务审核直接流转至节点 3「印章管理员盖章」**？
  2. **`Q-02`（角色边界与触发条件）**：哪些角色在「法务审核中」可见并点击「申请加急用印」（仅用印申请人郑言，还是法务审核人陆遥也可操作）？申请加急时是否必须填写「加急原因」且单据加急后禁用重复申请？

---

## 5. 待确认后的后续步骤（当前状态：**待确认 / 未验证**）
- [ ] 用户回复 `Q-01` / `Q-02`
- [ ] 更新 `draft/changes.json` 并起草 `draft/prototype.json`，向用户展示最终编号变更清单
- [ ] 用户显式确认变更清单后执行 `node src/cli.mjs approve --mode live_user` 与 `render`
- [ ] 使用真实无头 Chrome 执行浏览器点验并补充验收截图与结论
