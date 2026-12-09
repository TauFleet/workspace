# Shared-box plugin integration: review anchor

本文件定义这组 review 的目标、行为契约与验收边界，不是运行日志或生产就绪声明。

## 1. 目标与仓库范围

**隔离工程，独立上下文，按责任限制写入。**

一次 TAU run 是一个对外交付单元，其主 session、任务执行 child sessions 和独立评审 child sessions 可以在同一个 Fleet box、同一个工程 workspace 中协作：

```text
TAU run
  ├─ main DSH session
  ├─ native executor session(s)
  └─ native reviewer session(s)
             │ filesystem / subprocess tools
             ▼
       one Fleet box / workspace
```

DSH、模型交互和插件宿主代码仍在宿主运行；没有在 box 内嵌套另一套 DSH。Skill、会话、文件系统隔离和 TAU 交付不是同一种边界。独立上下文不要求复制整个工程；独立子 TAU 仍适用于明确的隔离实验或独立交付，但不是每次原生委派的默认替代品。

这组改动不修改 VeriPower 的 kernel、skills、适配器、评审要求或结果格式，不把芯片任务名、DAG、返工和工程 pass 判定写进 TauFleet。

| 仓库 | 本次职责 | 原 dev 基线 |
|---|---|---|
| [dsh-tau](<https://github.com/TauFleet/dsh-tau/tree/review/veripower-integration>) | 共享环境、插件资源装配、生命周期及必要测试 | `ebbabd4` |
| [tau](<https://github.com/TauFleet/tau/tree/review/veripower-integration>) | 只读旧目录的结果替换修复及回归测试；不改 wire/RPC 语义 | `08cba66` |
| [workspace](<https://github.com/TauFleet/workspace/tree/review/veripower-integration>) | 联合版本锁定、必要依赖锁文件及此锚点 | `4700494` |

三仓 review 分支同名。最终组合以 workspace 的子模块 gitlink 为准，不依赖浮动分支头；以上短 SHA 仅标识原始基线。本提交锁定 [dsh-tau `229ad99`](<https://github.com/TauFleet/dsh-tau/commit/229ad99b705a0ba62f97e467b807a9da12edc2ea>) 与 [tau `8c43840`](<https://github.com/TauFleet/tau/commit/8c438406a0ee15e593e0e0d531504f9ff622885e>)，fleet `5ad6ad9`、notes `6bdfad7` 保持原始组合不变。

## 2. 必要行为契约与 API 变化

- **根 run 与环境成员分离。** `ctx.tauRuns` 保留根 run 生命周期和 RPC 身份；内部 child 不产生独立 call/result 或 box。新增 `ctx.tauMembers` 认证、持久化和封口成员关系；`ctx.tauBoxes` 为 world/preset 提供共享环境 facade。自定义 Cordis 组合需要同步装配新 Host 插件，不能只开放 `subagent` 工具。
- **归属不是 cwd。** Fresh child 核对真实运行时 ownership 与实际 preset；cold continuation 重新核验原生 child catalog。仅有路径、header 或复制来的历史不能授予环境权限。文件 target 同样要核对调用者与目标所属 run，未授权操作不得回落宿主。
- **保留原生协作。** 使用独立 spawn 上下文、完成通知和后续消息；需要评审时不得用作者自审或 fork 父历史替代。现有 TAU preset 增加 scoped spawn/control/job 工具与 rc4 的 `wait_agent` 入口，默认委派深度为 4；这是默认能力变化，不只是内部重构。宿主工具 deny 边界保留。
- **先静止，再封口，再交付。** Main idle 可能是在等孩子。先等待 progressing child work、通知及主会话收取；核对 exact Agent 与 session sequence，关闭新工作准入并完成 scoped cleanup 后才 pack。未收取的 live job 或被 owner teardown 隐藏的后台工作不能冒充成功。
- **取消有作用域。** 单 child 的 interrupt 请求不等于退出回执；必须确认结算与进程清理，不误杀同伴。整 run 取消需关准入、处理所属 children/jobs，再回收 box。取消不是撤销已发生的副作用。
- **资源显式装配。** 宿主技能可见不等于脚本在 box 可执行。`resourceRoots` 声明管理员选择的最小文件树，在同绝对路径装配，保存每 run 的归档和 digest，重建用原快照。拒绝不安全路径、重叠、symlink、已存在目标及常见秘密文件名/依赖树；不搬运整个宿主目录。第三方运行依赖由执行环境提供。
- **保留原工程职责。** 执行者按任务 workdir 写入，原插件继续拥有调度、评审、证据和成果发布。TAU 正常结束或工具退出 0，不等于工程 pass。目录职责是协作契约，不天然形成每 Agent 的强制权限隔离。
- **只清理有权清理的目录。** Host 私有暂存清理不跟随 symlink 或修改实际工程输入；caller 已明确授权 whole replacement 的旧结果目录可含只读子目录，替换仍保留新输出模式及外部链接目标不变。

## 3. 审阅必须保留的限制

1. 精确兼容基线为 **DSH `0.2.1-rc.4` / Cordis `4.0.5`**；不据此宣称 rc5 或任意新版本兼容。新增 peers 与本 workspace 的联合锁文件同步；当前 dev 的 Fleet 子包尚未全部发布到 npm，完整安装请使用此联合工作区，而非假设 dsh-tau 单仓可独立解析所有依赖。
2. 只支持一个 backend 进程管理一个 DSH home。原子 rename 与进程内队列不是跨进程多写者锁。
3. 原生 child 在 active run 内继续会话，不等于整进程恢复。**DSH 进程重启后自动续跑未实现**：缺少 exact live root 时明确报中断，不把旧的等待回合判成功、不自动重放 prompt 或外部副作用。
4. 停止 box 与删除后重建不同；重建来自原始 call，不是工程最新检查点。显式导出、恢复工程需要另行验证，不能假装聊天恢复就是现场恢复。
5. 同 box 共享 root 信任域及 box 级 RPC 身份；不是 per-Agent 写权限或服务权限的强隔离。任意自行 daemonize 的 OS 进程不在 managed job 完整追踪保证内。
6. 插件直接调用宿主 Node API 不会自动进入 box。显式资源快照也不冻结任意宿主插件代码；活跃任务期间不升级或卸载插件。
7. 资源目录过滤不是秘密内容扫描器；POSIX staging 所有权检查不承诺 Windows、任意符号链接 home 或恶意同 UID 文件系统竞态兼容。Raw tar 不是一致、自动可恢复的检查点。

## 4. 最小验收矩阵

这些是发布分支必须核实的要点，不把开发期间的完整实验结果当作当前精简分支的测试结果。

| 需求 / 验收 ID | 必须可验证的行为 |
|---|---|
| R-01/02/03，AC-09 | 原插件不变；保留宿主 DSH + box world；无领域专用 scheduler 或嵌套 harness。 |
| R-04/05/07/08，AC-01/02 | 不同原生 session 同 box/文件视图，上下文独立；完成通知、消息及必要评审可用。 |
| R-06，AC-03 | 输入与各 workdir 的实际写入符合职责；明确哪些只是指令约束，不能虚称强制隔离。 |
| R-09，AC-04/05 | 父等待、孩子或进程工作时保活；通知收取、seq/identity 竞态、迟到工作与封口不提前交付。 |
| R-09，AC-06/07 | 单 child 与整 run 取消分别验证；退出与清理有证据，其他 run/同伴不受误杀。 |
| R-10，AC-08 | 成员持久化和 catalog 核验；box/Agent 丢失安全失败；不声称自动进程续跑。 |
| R-02/12，AC-10 | 伪造归属、跨 run target、preset 逃逸被拒绝；原独立子 TAU 不回归。 |
| R-11/12，AC-11/12 | 运行成功与工程结论分离；EDA 验收检查实际报告而非 exit 0；scope 外能力不冒称通过。 |
| 传输回归 | 只读嵌套 staging/旧结果可清理，外部 symlink 目标内容和权限不变。 |

### 精简分支的复现与实际结果

克隆 workspace 的 `review/veripower-integration` 并初始化钉定子模块；不要用 `submodule update --remote` 代替 gitlink。使用 Node 24、pnpm 12.6.0 和本机 Docker：

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @sleepymug/tau --filter @sleepymug/dsh-tau --filter @sleepymug/fleet-trace test
pnpm lint
```

默认环境相关 E2E 是 opt-in，不触发真实模型收费。准备自行取得且兼容的 VCS/UVM 镜像及原插件 checkout 后，四项机制 E2E 可显式启用（DOCKER_HOST 如需使用由本机配置）：

```bash
FLEET_TRACE_IMAGE=your-eda-image:tag \
VERIPOWER_ROOT=/absolute/path/to/veripower \
FLEET_TRACE_PLUGIN_E2E=1 FLEET_TRACE_NATIVE_E2E=1 \
FLEET_TRACE_CANCEL_E2E=1 \
pnpm --filter @sleepymug/tau --filter @sleepymug/dsh-tau --filter @sleepymug/fleet-trace test
```

本精简树在隔离联合工作区实际构建、全仓 lint 通过；上述三包共 **244项通过、失败0、取消0、跳过0**：tau 77、dsh-tau 150、fleet-trace 17。四项 opt-in E2E（原插件/VCS、native continuation、定向中断、整 run 取消）均实际执行，并非拿 skip 当通过。省略 opt-in 时应预期对应四项跳过，不得宣称真实环境验证已执行。

**既有上游测试限制：** 原 fleet dev 基线的 fake Docker terminal 测试在 Node 24 的单独20秒有界复测中未结束（pending promise）；开发实验树曾有独立测试补丁，但它不属于此集成，本分支未混入。因而本锚点只声明上述精确验证范围，不宣称根 `pnpm test` 的所有 Fleet 测试已通过，也不复用实验树的311项数字。该上游测试应另行提交。

## 5. 真实 Counter8 的历史验收摘要

开发期间另在完整实验树使用真实 `gpt-6.1-sol` 验证了固定 8 位同步使能计数器：同步复位优先、保持、模256回绕和边沿间稳定性，目标仅 simulation。该次核实了：

- 四项必需 proof（specification、simulation-plan、rtl-design、simulation）有效，kernel `DONE`，dispatch 全部收取；四类独立非 seeded reviewer 有真实执行证据。
- 原 UVM 完整编译和回归，两个 seed 各 **5/5 PASS**；原始 URG 的 DUT 完整 instance subtree 上 line/branch/toggle 各 **100%**，condition/FSM 为 N/A，未改成100%。
- 私有错误递增 mutation 编译成功、同一 UVM 验证环境五项 **FAIL**；不是用编译失败冒充检出，正确基线哈希未变。宿主和 box 中的原插件源码未修改（正常生成的缓存不计）。

该次经过预算中止后的显式工程接续、运行器修复及交付重试，不是单次无失败的无人干预运行；功能范围的 Agent 接受记录也不是人工签字或生产签核。

**本次最小提交不包含大实验运行器、私人测试资料、原始会话/请求/响应、授权信息或专有工具制品。** 此摘要是历史验证的脱敏记录，不是同行仅克隆当前分支便能一条命令独立重放的实验包。不能由它推导当前精简分支的测试数量、任意模块正确性、PPA/CDC/时序/流片、长期稳定性或多租户安全。
